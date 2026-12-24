import {retryableSheetReason,sheetIssue,sheetReason} from './netflix-sheet-errors.mjs';
import {sheetTransaction,withSheetLease} from './netflix-sheet-lease.mjs';

// Discover only server-confirmed renewals carrying the checkout marker. The
// checkpoint holds no credentials and retries independently of order completion.
const table='mirpanel_community.netflix_renewal_sheet_sync';
const paidRenewal=`from mirpanel_community.subscription_renewals v
 join public.payment_orders o on o.id=v.order_id and o.payment_confirmed is true
 join mirpanel_community.community_order_owners u on u.order_id=o.id and u.user_id=v.user_id
 cross join lateral (select o.checkout_snapshot->'items'->v.line_index item) payload
 where item->>'renewalRoomSheet'='true' and item->>'renewalKind'='existing'
  and item->>'productId'='netflix' and item->>'renewalSourceId'=v.source_id::text
  and o.status not in ('cancelled','rejected','expired') and to_jsonb(o)->>'fulfillment_cancellation' is null`;

export async function ensureRenewalSheetSync(pool){
 await pool.query(`
  create table if not exists ${table}(
   order_id uuid not null, line_index integer not null, target text not null,
   state text not null check(state in ('done','pending','blocked')), reason text,
   attempts integer not null, next_at timestamptz not null,
   primary key(order_id,line_index),
   foreign key(order_id,line_index) references mirpanel_community.subscription_renewals(order_id,line_index) on delete cascade
  );
  alter table ${table} enable row level security;
  revoke all on ${table} from public,anon,authenticated;`);
}

export function paidRoomRenewalExists(source,user){
 return `exists(select 1 ${paidRenewal} and v.source_id=${source} and v.user_id=${user})`;
}

const latest=`select distinct on(v.source_id,v.user_id)
 v.order_id,v.line_index,v.source_id,v.user_id,o.order_code,item
 ${paidRenewal} order by v.source_id,v.user_id,v.base_expires_on desc,o.created_at desc,o.id desc`;

async function installed(pool){
 return (await pool.query('select to_regclass($1) installed',[table])).rows[0].installed;
}
export async function renewalSheetIssues(pool){
 if(!await installed(pool))return [];
 const {rows}=await pool.query(`select p.order_id,p.line_index,p.order_code,s.state,s.reason,s.attempts,s.next_at
  from (${latest}) p left join ${table} s using(order_id,line_index)
  where s.state is distinct from 'done' order by p.order_code desc limit 100`);
 return rows.map(r=>({renewalOrderId:r.order_id,renewalLine:r.line_index,orderCode:r.order_code,
  state:r.state||'pending',attempts:r.attempts||0,nextAt:r.next_at,...sheetIssue(r.reason,r.state)}));
}
export async function retryRenewalSheet(pool,order,line){
 if(!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(order??'')||!Number.isSafeInteger(line)||line<0)
  throw Object.assign(Error('Yeniləmə qeydi düzgün deyil.'),{status:400});
 const {rowCount}=await pool.query(`update ${table} set state='pending',next_at=now()
  where order_id=$1 and line_index=$2 and state<>'done'`,[order,line]);
 if(!rowCount&&!(await pool.query(`select 1 from (${latest}) p left join ${table} s using(order_id,line_index)
  where p.order_id=$1 and p.line_index=$2 and s.state is null`,[order,line])).rowCount)
  throw Object.assign(Error('Təkrar yoxlanacaq yeniləmə tapılmadı.'),{status:409});
}

const invalid=()=>Error('ROOM_SHEET_DATA');
const plain=(security,cipher)=>{try{return JSON.parse(security.decryptSecret(cipher));}catch{throw invalid();}};
async function renewalIdentity(c,security,job){
 const {item,source_id,user_id}=job;
 const legacy=/^LEG[a-f0-9]{32}$/i.test(item.renewalOrderCode);
 const owner=(await c.query(`select n.member_number::text,coalesce(nullif(btrim(ct.name),''),nullif(btrim(o.customer_name),''),person.name) customer_name,
   d.message_cipher,d.order_id,d.line_index
   from mirpanel_community."user" person
   join mirpanel_community.community_member_numbers n on n.user_id=person.id
   left join mirpanel_community.customer_order_deliveries d on not $3 and d.id=$1
   left join public.payment_orders o on o.id=d.order_id
   left join mirpanel_community.customer_order_contacts ct on ct.order_id=o.id
   where person.id=$2 and (case when $3 then exists(select 1 from mirpanel_community.netflix_room_legacy a where a.id=$1 and a.user_id=person.id)
     else o.order_code=$4 and exists(select 1 from mirpanel_community.community_order_owners u where u.order_id=d.order_id and u.user_id=person.id)
      and coalesce(o.checkout_snapshot->'items'->d.line_index->>'productId',o.checkout_snapshot->>'productId',o.product_id)='netflix' end)`,
  [source_id,user_id,legacy,item.renewalOrderCode])).rows[0];
 if(!owner)throw invalid();
 const member={memberNumber:owner.member_number,customerName:owner.customer_name};
 if(!item.renewalRoomId){
  if(legacy)throw invalid();
  const delivery=plain(security,owner.message_cipher);
  if(delivery.id!==source_id||delivery.order!==owner.order_id||delivery.line!==owner.line_index)throw invalid();
  return {...member,email:delivery.email,roomName:delivery.roomName,roomCode:delivery.roomCode};
 }
 const {rows}=await c.query(`select r.id,r.group_id,r.room_name,r.pin_cipher,g.account_cipher
  from mirpanel_community.netflix_room_units r join mirpanel_community.netflix_room_groups g on g.id=r.group_id
  where r.${legacy?'legacy_assignment_id':'delivery_id'}=$1 and to_jsonb(r)->>'deleted_at' is null for share of r,g`,[source_id]);
 if(rows.length!==1||rows[0].id!==item.renewalRoomId)throw Error('ROOM_SHEET_IDENTITY_CONFLICT');
 const room=rows[0],account=plain(security,room.account_cipher),pin=plain(security,room.pin_cipher);
 if(account.id!==room.group_id||pin.id!==room.id||!/^\d{4}$/.test(pin.pin))throw invalid();
 return {...member,roomId:room.id,groupId:room.group_id,email:account.email,roomName:room.room_name,roomCode:pin.pin};
}

export async function writeNextRenewalRoom(pool,security,target,client,{leased=false}={}){
 if(leased)return withSheetLease(pool,false,renew=>writeRenewalJob(pool,security,target,client,renew));
 return writeRenewalJob(pool,security,target,client);
}
async function writeRenewalJob(pool,security,target,client,renew){
 const c=sheetTransaction(pool,renew);
 try{
  await c.start();
  if(!(await c.query('select pg_try_advisory_xact_lock(926110213) locked')).rows[0].locked){await c.commit();return false;}
  const {rows:[job]}=await c.query(`select p.*,coalesce(s.attempts,0) attempts
    from (${latest}) p left join ${table} s on s.order_id=p.order_id and s.line_index=p.line_index and s.target=$1
    where s.state is null or (s.state='pending' and s.next_at<=now()) order by s.next_at nulls first,p.order_code limit 1`,[target]);
  if(!job){await c.commit();return false;}
  // Lock and recheck the paid order while resolving the current room assignment.
  const paid=await c.query(`select 1 from public.payment_orders o where id=$1 and payment_confirmed
   and status not in ('cancelled','rejected','expired') and to_jsonb(o)->>'fulfillment_cancellation' is null for share`,[job.order_id]);
  if(!paid.rowCount){await c.commit();return false;}
  let state='done',reason=null;
  try{
   const identity=await renewalIdentity(c,security,job);
   const previous=(await c.query(`select item->>'detailsCipher' cipher ${paidRenewal}
    and v.source_id=$1 and v.user_id=$2 and v.order_id<>$3
    and exists(select 1 from ${table} s where s.order_id=v.order_id and s.line_index=v.line_index and s.target=$4 and s.state='done')
    order by v.base_expires_on desc,o.created_at desc limit 1`,[job.source_id,job.user_id,job.order_id,target])).rows[0];
   if(previous?.cipher)identity.previous=plain(security,previous.cipher);
   await c.remote(()=>client.writeRenewalRoom(identity,plain(security,job.item.detailsCipher)));
  }catch(error){
   reason=sheetReason(error);
   if(reason==='missing')reason='renewalRoomMissing';
   state=retryableSheetReason(reason)?'pending':'blocked';
  }
  await c.query(`insert into ${table}(order_id,line_index,target,state,reason,attempts,next_at)
   values($1,$2,$3,$4,$5,$6+1,now()+make_interval(secs=>$7))
   on conflict(order_id,line_index) do update set target=excluded.target,state=excluded.state,reason=excluded.reason,
    attempts=excluded.attempts,next_at=excluded.next_at`,
  [job.order_id,job.line_index,target,state,reason,job.attempts,Math.min(3600,30*2**Math.min(job.attempts,7))]);
  await c.commit();
  return true;
 }catch(error){await c.rollback();throw error;}
}
