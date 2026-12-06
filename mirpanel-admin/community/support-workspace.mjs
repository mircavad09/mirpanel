import {randomBytes,createHash} from 'node:crypto';
import {deliveryLines,customerStatus,paid} from './order-delivery.mjs';
import {ensurePrivateSupport} from './private-support.mjs';
import {ensureStaffReaders} from './staff-readonly.mjs';

const S='mirpanel_community.';
const fail=(status,message)=>Object.assign(new Error(message),{status});
const keys=['users','orders','support','topups','preview'];
const hash=token=>createHash('sha256').update(token).digest('hex');
const safePermissions=value=>Object.fromEntries(keys.map(key=>[key,value?.[key]===true]));

export async function workspaceAccess(pool,actor){
 if(!actor)throw fail(401,'İşçi hesabınızla daxil olun.');
 await ensureStaffReaders(pool);
 const row=(await pool.query(`select active,workspace from ${S}customer_read_staff where user_id=$1`,[actor])).rows[0];
 if(!row?.active||!row.workspace)throw fail(403,'Dəstək işçisi icazəsi bağlıdır.');
 return safePermissions(row.workspace);
}

export async function inviteSupport(pool,owner,input){
 await ensureStaffReaders(pool);
 const email=String(input?.email||'').trim().toLowerCase();
 if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw fail(400,'Düzgün e-poçt ünvanı yazın.');
 const token=randomBytes(32).toString('hex'), permissions=safePermissions(input.permissions);
 if(!Object.values(permissions).some(Boolean))throw fail(400,'Ən azı bir bölmə icazəsi seçin.');
 await pool.query(`insert into ${S}support_workspace_invites(email,token_hash,permissions,owner_id,expires_at)
 values($1,$2,$3,$4,now()+interval '7 days') on conflict(email) do update set token_hash=excluded.token_hash,permissions=excluded.permissions,owner_id=excluded.owner_id,expires_at=excluded.expires_at`,[email,hash(token),permissions,owner]);
 return {url:'https://mirpanel.com/destek-isci#invite='+token};
}

export async function acceptSupport(pool,actor,token){
 if(!actor)throw fail(401,'Dəvət edilən hesabla daxil olun.');
 if(!/^[a-f0-9]{64}$/.test(token||''))throw fail(400,'Dəvət açarı düzgün deyil.');
 await ensureStaffReaders(pool);
 const c=await pool.connect();
 try{
  await c.query('begin');
  const invite=(await c.query(`select i.* from ${S}support_workspace_invites i join ${S}"user" u on lower(u.email)=i.email and u."emailVerified"
  join ${S}owner_identity o on o.id and o.user_id=i.owner_id where u.id=$1 and u.id<>o.user_id and i.token_hash=$2 and i.expires_at>now() for update of i`,[actor,hash(token)])).rows[0];
  if(!invite)throw fail(403,'Dəvət bitib və ya bu hesaba aid deyil.');
  const permissions=safePermissions(invite.permissions);
  await c.query(`insert into ${S}customer_read_staff(user_id,active,updated_by,support,workspace)
    values($1,true,$2,$3,$4) on conflict(user_id) do update set active=true,updated_by=excluded.updated_by,support=excluded.support,
    workspace=excluded.workspace,replacement=false,credentials=false,updated_at=now()`,[actor,invite.owner_id,permissions.support,permissions]);
  await c.query(`delete from ${S}support_workspace_invites where email=$1`,[invite.email]);
  await c.query(`insert into ${S}community_audit(actor_id,action,target_id,reason,details) values($1,'support-invite-accepted',$1,'Dəstək işçisi dəvəti qəbul edildi',$2)`,[actor,{owner:invite.owner_id,permissions}]);
  await c.query('commit');
  return {ok:true};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}

export async function workspaceRead(pool,actor,path,query){
 const permissions=await workspaceAccess(pool,actor);
 if(path==='/session')return {permissions};
 if(!permissions[path.slice(1)])throw fail(403,'Bu bölmənin icazəsi bağlıdır.');
 const term=(query.get('q')||'').trim(),user=query.get('user')||null,page=Number(query.get('page')||1);
 if(term.length>100||user?.length>128||!Number.isSafeInteger(page)||page<1||page>10000)throw fail(400,'Axtarış düzgün deyil.');
 const offset=(page-1)*20;
 const customerJoin=`join ${S}"user" u on u.id=l.user_id left join ${S}community_profiles p on p.user_id=u.id left join ${S}community_member_numbers n on n.user_id=u.id`;
 const name="coalesce(nullif(p.display_name,''),u.name)";
 const search=`concat_ws(' ',${name},u.name,u.email,n.member_number::text,u.id)`;
 let rows;
 if(path==='/users'){
  rows=(await pool.query(`select u.id,${name} name,u.email,n.member_number::text number from ${S}"user" u
  left join ${S}community_profiles p on p.user_id=u.id left join ${S}community_member_numbers n on n.user_id=u.id
  where u.id<>'mirpanel-system-bot-v1' and position(lower($1) in lower(${search}))>0 order by u."createdAt" desc,u.id limit 21 offset $2`,[term,offset])).rows;
  for(const customer of rows)customer.recent=(await pool.query(`select o.order_code::text number,o.product_title product,o.plan_name package,o.status
   from ${S}community_order_owners l join public.payment_orders o on o.id=l.order_id where l.user_id=$1 order by o.created_at desc,o.id limit 3`,[customer.id])).rows;
 }else if(path==='/orders'){
  if(permissions.support)await ensurePrivateSupport(pool);
  const thread=permissions.support?`(select t.id from ${S}support_threads t where t.user_id=u.id and (t.assigned_to is null or t.assigned_to=$4)
   order by (t.status<>'closed') desc,t.updated_at desc limit 1)`:'nullif($4::text,$4::text)';
  const matches=(await pool.query(`select o.*,${name} as customer,u.id as customer_id,${thread} as thread from public.payment_orders o
   join ${S}community_order_owners l on l.order_id=o.id ${customerJoin}
   where ($3::text is null or u.id=$3) and position(lower($1) in lower(${search}||' '||o.order_code::text))>0
   order by o.created_at desc,o.id limit 21 offset $2`,[term,offset,user,actor])).rows;
  rows=[];
  for(const o of matches){
   const deliveries=(await pool.query(`select quantity,line_index,delivered_at from ${S}customer_order_deliveries where order_id=$1`,[o.id])).rows;
   rows.push({number:String(o.order_code),customer:o.customer,thread:o.thread,lines:deliveryLines(o).map((line,index)=>({
    product:line.title,package:line.planName,quantity:line.quantity,delivered:deliveries.filter(d=>d.line_index===index).reduce((sum,d)=>sum+d.quantity,0)
   })),status:customerStatus(o,deliveries),paid:paid(o)});
  }
 }else if(path==='/topups'){
  const numbered=(await pool.query("select to_regclass('mirpanel_community.balance_operation_numbers') as name")).rows[0].name;
  const number=numbered?'bn.number::text':'null::text';
  rows=(await pool.query(`select coalesce(${number},t.id::text) number,${name} customer,t.requested_cents::text cents,t.status,t.created_at date
   from ${S}wallet_topups t join ${S}"user" u on u.id=t.user_id left join ${S}community_profiles p on p.user_id=u.id
   left join ${S}community_member_numbers n on n.user_id=u.id
   ${numbered?`left join ${S}balance_operation_numbers bn on bn.source='card-to-card' and bn.operation_id=t.id`:''}
   where t.status<>'draft' and position(lower($1) in lower(concat_ws(' ',${search},${number},t.id::text)))>0 order by t.created_at desc,t.id limit 21 offset $2`,[term,offset])).rows;
 }else throw fail(404,'Bölmə tapılmadı.');
 return {rows:rows.slice(0,20),more:rows.length>20};
}
