// Team accounts (staff / seller): new tables only, no ALTER/TRIGGER on existing tables.
import crypto from 'node:crypto';
import {promisify} from 'node:util';
import {ensureSchema} from '../community/schema-setup.mjs';
import {readTeamActivity,recordTeamActivity,ensureTeamActivity} from './team-activity.mjs';
import {recordTeamOnline} from './team-online.mjs';
import {withDatabaseTransaction} from '../database-pool.mjs';
import {passwordWork} from '../password-work.mjs';
const derive=promisify(crypto.scrypt),scrypt=(password,salt,size)=>passwordWork('team',()=>derive(password,salt,size));
export const ROLES=['staff','seller'];
export const MAX_FAILED=5,LOCK_MS=15*60000;
const ACCOUNT_MAX_FAILED=20,ACCOUNT_LOCK_MS=60*60000;
const fail=(status,message,code)=>Object.assign(Error(message),{status,...(code?{code}:{})});
const schema=`
create table if not exists mirpanel_community.team_accounts(
 id uuid primary key,
 login text not null unique check(login ~ '^[a-z0-9._-]{3,40}$'),
 password_hash text not null,
 gmail text check(gmail is null or char_length(gmail)<=200),
 role text not null check(role in ('staff','seller')),
 blocked boolean not null default false,
 session_version integer not null default 1,
 failed_attempts integer not null default 0,
 locked_until timestamptz,
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp());
create table if not exists mirpanel_community.team_product_access(
 account_id uuid not null references mirpanel_community.team_accounts(id) on delete cascade,
 product_id text not null check(char_length(product_id) between 1 and 100),
 primary key(account_id,product_id));
create table if not exists mirpanel_community.team_audit_log(
 id bigserial primary key,
 actor_id uuid,
 actor_login text not null,
 actor_role text not null,
 action text not null,
 target text,
 detail jsonb not null default '{}'::jsonb,
 idempotency_key text unique,
 created_at timestamptz not null default clock_timestamp());
create index if not exists team_audit_log_actor_time on mirpanel_community.team_audit_log(actor_login,created_at desc);
alter table mirpanel_community.team_accounts enable row level security;
alter table mirpanel_community.team_product_access enable row level security;
alter table mirpanel_community.team_audit_log enable row level security;
revoke all on mirpanel_community.team_accounts,mirpanel_community.team_product_access,mirpanel_community.team_audit_log from public;`;
const loginLimits=`
create table if not exists mirpanel_community.team_login_attempts(
 account_id uuid not null references mirpanel_community.team_accounts(id) on delete cascade,
 ip_key text not null, failures integer not null,
 expires_at timestamptz not null, locked_until timestamptz,
 primary key(account_id,ip_key));
revoke all on mirpanel_community.team_login_attempts from public;`;
const accountLoginLimits=`
create table if not exists mirpanel_community.team_account_login_limits(
 account_id uuid primary key references mirpanel_community.team_accounts(id) on delete cascade,
 failed_at timestamptz[] not null,
 locked_until timestamptz);
revoke all on mirpanel_community.team_account_login_limits from public;`;
// Sign-ins ended with "Çıxış": only a hash of the sign-in's identity, one row per sign-out.
const signOuts=`create table if not exists mirpanel_community.team_signed_out_sessions(session_hash text primary key,ended_at timestamptz not null default clock_timestamp());
revoke all on mirpanel_community.team_signed_out_sessions from public;`;
const archiveTable='mirpanel_community.team_account_archive';
const archiveSchema=`create table if not exists ${archiveTable}(account_id uuid primary key references mirpanel_community.team_accounts(id),archived_at timestamptz not null default clock_timestamp()); revoke all on ${archiveTable} from public,anon,authenticated;`;
const loginLocked=minutes=>Object.assign(fail(429,'Çox sayda səhv cəhd. '+minutes+' dəqiqə sonra yenidən yoxlayın və ya rəhbərə müraciət edin.','TEAM_LOCKED'),{retryMinutes:minutes});

export async function hashTeamPassword(password){
 if(typeof password!=='string'||password.length<8||password.length>200)throw fail(400,'Şifrə 8–200 simvol olmalıdır.');
 const salt=crypto.randomBytes(16).toString('hex');
 return `scrypt:${salt}:${Buffer.from(await scrypt(password,salt,64)).toString('hex')}`;
}
export async function verifyTeamPassword(password,hash){
 if(typeof password!=='string'||password.length>200)return false;
 const [kind,salt,hex]=String(hash).split(':');
 if(kind!=='scrypt'||!/^[a-f0-9]{32}$/.test(salt)||!/^[a-f0-9]{128}$/.test(hex))return false;
 return crypto.timingSafeEqual(Buffer.from(await scrypt(password,salt,64)),Buffer.from(hex,'hex'));
}
const login=v=>{const s=String(v??'').trim().toLowerCase();if(!/^[a-z0-9._-]{3,40}$/.test(s))throw fail(400,'Ad 3–40 simvol: kiçik hərf, rəqəm, nöqtə, defis.');return s;};
const gmail=v=>{if(v==null||v==='')return null;const s=String(v).trim();if(s.length>200||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))throw fail(400,'Gmail ünvanı düzgün deyil.');return s;};
const role=v=>{if(!ROLES.includes(v))throw fail(400,'Rol düzgün deyil.');return v;};
const uuid=v=>{if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v||''))throw fail(400,'Hesab ID-si düzgün deyil.');return v;};
const products=v=>{if(!Array.isArray(v))return [];const out=[...new Set(v.map(String))];if(out.length>200||out.some(p=>!p||p.length>100))throw fail(400,'Məhsul siyahısı düzgün deyil.');return out;};
const publicAccount=(a,access=[])=>({id:a.id,login:a.login,gmail:a.gmail,role:a.role,blocked:a.blocked,lockedUntil:a.locked_until,createdAt:a.created_at,products:access});

export function createTeamStore(getPool,{now=Date.now}={}){
 let initializing;
 const ready=()=>initializing??=(async()=>{
  const pool=await getPool();await ensureSchema(pool,'team-panels-v1',schema);await ensureSchema(pool,'team-login-attempts-v1',loginLimits);await ensureSchema(pool,'team-account-login-limits-v1',accountLoginLimits);await ensureTeamActivity(pool);await ensureSchema(pool,'team-account-archive',archiveSchema);await ensureSchema(pool,'team-signed-out-sessions-v1',signOuts);return pool;
 })().catch(error=>{initializing=null;throw error;});
 async function tx(fn){return withDatabaseTransaction(await ready(),fn,{settings:"set local lock_timeout='3s'"});}
 async function accessOf(q,ids){if(!ids.length)return new Map();const {rows}=await q.query('select account_id,product_id from mirpanel_community.team_product_access where account_id=any($1::uuid[]) order by product_id',[ids]);const m=new Map();for(const r of rows){if(!m.has(r.account_id))m.set(r.account_id,[]);m.get(r.account_id).push(r.product_id);}return m;}
 const audit=(q,actor,action,target,detail={},key=null)=>q.query('insert into mirpanel_community.team_audit_log(actor_id,actor_login,actor_role,action,target,detail,idempotency_key) values($1,$2,$3,$4,$5,$6,$7) on conflict(idempotency_key) do nothing returning id',[actor.id||null,actor.login,actor.role,action,target||null,JSON.stringify(detail),key]);
 async function clearLoginLimits(c,id){
  await c.query('delete from mirpanel_community.team_login_attempts where account_id=$1',[id]);
  await c.query('delete from mirpanel_community.team_account_login_limits where account_id=$1',[id]);
 }
 return {
  ready,
  async recordLogin(id){return recordTeamActivity(await ready(),id,now());},
  async heartbeat(id,seconds,page){return recordTeamActivity(await ready(),id,now(),seconds,page);},
  async online(member,input){return recordTeamOnline(await ready(),member,now(),input);},
  async activity(){return readTeamActivity(await ready(),now());},
  async list(){const pool=await ready();const {rows}=await pool.query(`select a.id,a.login,a.gmail,a.role,a.blocked,a.created_at, greatest((select max(t.locked_until) from mirpanel_community.team_login_attempts t
   where t.account_id=a.id and t.locked_until>clock_timestamp()),g.locked_until) as login_lock from mirpanel_community.team_accounts a
   left join mirpanel_community.team_account_login_limits g on g.account_id=a.id and g.locked_until>clock_timestamp()
   where not exists(select 1 from ${archiveTable} x where x.account_id=a.id)
   order by a.created_at`);const acc=await accessOf(pool,rows.map(r=>r.id));return rows.map(r=>publicAccount({...r,locked_until:r.login_lock},acc.get(r.id)||[]));},
  async create(actor,input){
   const a={id:crypto.randomUUID(),login:login(input.login),role:role(input.role),gmail:gmail(input.gmail),hash:await hashTeamPassword(input.password)},list=a.role==='seller'?products(input.products):[];
   return tx(async c=>{
    await c.query('select pg_advisory_xact_lock(hashtextextended($1,417337))',[a.login]);
    if((await c.query('select 1 from mirpanel_community.team_accounts where lower(btrim(login))=$1',[a.login])).rowCount)throw fail(409,'Bu adla hesab artıq var.');
    try{await c.query('insert into mirpanel_community.team_accounts(id,login,password_hash,gmail,role) values($1,$2,$3,$4,$5)',[a.id,a.login,a.hash,a.gmail,a.role]);}
    catch(e){if(e.code==='23505')throw fail(409,'Bu adla hesab artıq var.');throw e;}
    for(const p of list)await c.query('insert into mirpanel_community.team_product_access(account_id,product_id) values($1,$2)',[a.id,p]);
    await audit(c,actor,'team.create',a.login,{role:a.role,products:list});
    return {id:a.id};
   });
  },
  async update(actor,id,input){
   uuid(id);
   return tx(async c=>{
    const a=(await c.query(`select login,role from mirpanel_community.team_accounts a where id=$1 and not exists(select 1 from ${archiveTable} x where x.account_id=a.id) for update`,[id])).rows[0];if(!a)throw fail(404,'Hesab tapılmadı.');
    if(input.password!==undefined){await c.query('update mirpanel_community.team_accounts set password_hash=$2,session_version=session_version+1,failed_attempts=0,locked_until=null,updated_at=clock_timestamp() where id=$1',[id,await hashTeamPassword(input.password)]);await clearLoginLimits(c,id);await audit(c,actor,'team.password',a.login);}
    if(input.blocked!==undefined){const b=input.blocked===true;await c.query('update mirpanel_community.team_accounts set blocked=$2,session_version=session_version+1,updated_at=clock_timestamp() where id=$1',[id,b]);if(!b)await clearLoginLimits(c,id);await audit(c,actor,b?'team.block':'team.unblock',a.login);}
    if(input.gmail!==undefined){await c.query('update mirpanel_community.team_accounts set gmail=$2,updated_at=clock_timestamp() where id=$1',[id,gmail(input.gmail)]);await audit(c,actor,'team.gmail',a.login);}
    if(input.products!==undefined){if(a.role!=='seller')throw fail(400,'Məhsul yalnız satıcıya təyin edilir.');const list=products(input.products);await c.query('delete from mirpanel_community.team_product_access where account_id=$1',[id]);for(const p of list)await c.query('insert into mirpanel_community.team_product_access(account_id,product_id) values($1,$2)',[id,p]);await c.query('update mirpanel_community.team_accounts set session_version=session_version+1 where id=$1',[id]);await audit(c,actor,'team.products',a.login,{products:list});}
    return {ok:true};
   });
  },
  async remove(actor,id){uuid(id);return tx(async c=>{
   const a=(await c.query('select login from mirpanel_community.team_accounts where id=$1 for update',[id])).rows[0];if(!a)throw fail(404,'Hesab tapılmadı.');
   if(!(await c.query(`insert into ${archiveTable}(account_id) values($1) on conflict do nothing`,[id])).rowCount)return {ok:true};
   await c.query('update mirpanel_community.team_accounts set blocked=true,session_version=session_version+1 where id=$1',[id]);
   await audit(c,actor,'team.delete',a.login,{archived:true});return {ok:true};
  });},
  async resetLoginLock(actor,id){
   if(actor?.role!=='owner')throw fail(403,'Bu əməliyyat yalnız sahibə açıqdır.');
   return tx(async c=>{
    const a=(await c.query('select id from mirpanel_community.team_accounts where id=$1 for update',[uuid(id)])).rows[0];
    if(!a)throw fail(404,'Hesab tapılmadı.');
    await clearLoginLimits(c,id);
    await c.query('update mirpanel_community.team_accounts set failed_attempts=0,locked_until=null where id=$1',[id]);
    await audit(c,actor,'team.login_unlocked',id);return {ok:true};
   });
  },
  // The account row serializes this IP bucket with owner unlock and password reset.
  async authenticate(loginName,password,ipKey='local'){
   let name;try{name=login(loginName);}catch{throw fail(401,'Ad və ya şifrə yanlışdır.','INVALID_CREDENTIALS');}
   return tx(async c=>{
    const matches=(await c.query('select * from mirpanel_community.team_accounts where lower(btrim(login))=$1 limit 2 for update',[name])).rows;
    const a=matches.length===1?matches[0]:null;
    if(!a){await verifyTeamPassword(String(password),'scrypt:'+'0'.repeat(32)+':'+'0'.repeat(128));throw fail(401,'Ad və ya şifrə yanlışdır.','INVALID_CREDENTIALS');}
    const timestamp=now(),key=[a.id,ipKey],expiry=new Date(timestamp+LOCK_MS);
    const accountLimit=(await c.query('select failed_at,locked_until from mirpanel_community.team_account_login_limits where account_id=$1',[a.id])).rows[0];
    if(accountLimit?.locked_until&&Date.parse(accountLimit.locked_until)>timestamp)throw loginLocked(Math.ceil((Date.parse(accountLimit.locked_until)-timestamp)/60000));
    await c.query('delete from mirpanel_community.team_login_attempts where account_id=$1 and expires_at<=$2',[a.id,new Date(timestamp)]);
    const t=(await c.query('select failures,locked_until from mirpanel_community.team_login_attempts where account_id=$1 and ip_key=$2',key)).rows[0];
    if(t?.locked_until&&Date.parse(t.locked_until)>timestamp)throw loginLocked(Math.ceil((Date.parse(t.locked_until)-timestamp)/60000));
    if(!await verifyTeamPassword(password,a.password_hash)){
     const n=(t?.failures||0)+1,lock=n>=MAX_FAILED;
     await c.query(`insert into mirpanel_community.team_login_attempts(account_id,ip_key,failures,expires_at,locked_until) values($1,$2,$3,$4,$5)
      on conflict(account_id,ip_key) do update set failures=excluded.failures,expires_at=excluded.expires_at,locked_until=excluded.locked_until`,[...key,n,expiry,lock?expiry:null]);
     const recent=(accountLimit?.failed_at||[]).filter(at=>+new Date(at)>timestamp-ACCOUNT_LOCK_MS);
     recent.push(new Date(timestamp));
     const accountLocked=recent.length>=ACCOUNT_MAX_FAILED;
     await c.query(`insert into mirpanel_community.team_account_login_limits(account_id,failed_at,locked_until) values($1,$2,$3)
      on conflict(account_id) do update set failed_at=excluded.failed_at,locked_until=excluded.locked_until`,[a.id,recent,accountLocked?new Date(timestamp+ACCOUNT_LOCK_MS):null]);
     if(accountLocked||lock){await audit(c,{id:a.id,login:'team-account',role:a.role},accountLocked?'team.account_login_locked':'team.locked',a.id);return {lockedMinutes:accountLocked?60:15};}
     return {invalid:true};
    }
    if(a.blocked)throw fail(403,'Hesab bloklanıb.','TEAM_BLOCKED');
    await c.query('delete from mirpanel_community.team_login_attempts where account_id=$1 and ip_key=$2',key);
    return {account:{id:a.id,login:a.login,role:a.role,version:a.session_version}};
   }).then(r=>{if(r.lockedMinutes)throw loginLocked(r.lockedMinutes);if(r.invalid)throw fail(401,'Ad və ya şifrə yanlışdır.','INVALID_CREDENTIALS');return r.account;});
  },
  // Every request re-reads the account: blocked / password change / version bump kills old cookies.
  async resolve(id,version,sessionHash=null){
   const pool=await ready();const a=(await pool.query(`select a.id,a.login,a.role,a.blocked,a.session_version,case when a.role='seller' then array(select p.product_id from mirpanel_community.team_product_access p where p.account_id=a.id order by p.product_id) else '{}'::text[] end products,exists(select 1 from mirpanel_community.team_signed_out_sessions x where x.session_hash=$2) signed_out from mirpanel_community.team_accounts a where a.id=$1`,[id,sessionHash])).rows[0];
   if(!a||a.blocked||a.signed_out||a.session_version!==version)return null;
   return {id:a.id,login:a.login,role:a.role,version:a.session_version,products:a.products};
  },
  async revoke(sessionHash){await (await ready()).query('insert into mirpanel_community.team_signed_out_sessions(session_hash) values($1) on conflict do nothing',[sessionHash]);},
  async audit(actor,action,target,detail,key){const pool=await ready();const r=await audit(pool,actor,action,target,detail,key);return r.rowCount>0;},
  async auditList({actor,from,to,category,before,limit=50}={}){
   const pool=await ready();
   const match={orders:'order.',messages:'support.',balance:'seller.balance_',accounts:'team.'};
   const size=Math.min(Math.max(Number(limit)||50,1),100);
   const {rows}=await pool.query(`select id::text,actor_id,actor_login,actor_role,action,target,detail->>'actorName' actor_name,detail->>'reason' reason,detail->>'orderCode' order_code,created_at
    from mirpanel_community.team_audit_log where ($1::text is null or actor_login=$1 or action like 'team.%' and target=$1)
    and ($2::timestamptz is null or created_at>=$2) and ($3::timestamptz is null or created_at<$3)
    and ($5::text is null or starts_with(action,$5))
    and ($6::bigint is null or (created_at,id)<(select created_at,id from mirpanel_community.team_audit_log where id=$6))
    order by created_at desc,id desc limit $4`,[actor||null,from||null,to||null,size+1,match[category]||null,/^\d{1,18}$/.test(before||'')?before:null]);
   const rel=(await pool.query(`select to_regclass('mirpanel_community.team_profiles') profiles,to_regclass('mirpanel_community.support_threads') threads,to_regclass('mirpanel_community.community_order_owners') owners,to_regclass('public.payment_orders') orders,to_regclass('mirpanel_community."user"') users`)).rows[0];
   const ids=rows.slice(0,size),isUUID=x=>/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(x||'');
   const memberRows=(await pool.query(`select a.id,a.login,${rel.profiles?"nullif(trim(concat_ws(' ',p.first_name,p.last_name)),'')":"null"} name from mirpanel_community.team_accounts a ${rel.profiles?'left join mirpanel_community.team_profiles p on p.account_id=a.id':''} where a.id=any($1::uuid[]) or a.login=any($2::text[])`,[ids.flatMap(r=>[r.actor_id,r.target]).filter(isUUID),ids.flatMap(r=>[r.actor_login,r.target]).filter(Boolean)])).rows;
   const members=new Map(memberRows.flatMap(r=>[[r.id,r.name||r.login],[r.login,r.name||r.login]]));
   const orders=rel.orders?(await pool.query(`select o.id,o.order_code,o.product_title,${rel.owners?'l.user_id':'null'} user_id from public.payment_orders o ${rel.owners?'left join mirpanel_community.community_order_owners l on l.order_id=o.id':''} where o.id=any($1::uuid[])`,[ids.filter(r=>r.action.startsWith('order.')).map(r=>r.target).filter(isUUID)])).rows:[];
   const threads=rel.threads?(await pool.query('select id,user_id from mirpanel_community.support_threads where id=any($1::uuid[])',[ids.filter(r=>r.action.startsWith('support.')).map(r=>r.target).filter(isUUID)])).rows:[];
   const customers=rel.users?(await pool.query(`select id,name from mirpanel_community."user" where id=any($1::text[])`,[[...orders,...threads].map(r=>r.user_id).filter(Boolean)])).rows:[];
   const entries=ids.map(r=>{const order=orders.find(o=>o.id===r.target),thread=threads.find(t=>t.id===r.target),customer=customers.find(u=>u.id===(order||thread)?.user_id);
    return {id:r.id,actor_login:r.actor_login,actorName:r.actor_role==='owner'?(r.actor_name||'Admin'):members.get(r.actor_id)||members.get(r.actor_login)||(isUUID(r.actor_login)?'Əməkdaş':r.actor_login),action:r.action,created_at:r.created_at,
     memberName:!order&&!thread?members.get(r.target):null,customer:customer?.name,customerId:customer?.id,orderCode:order?.order_code||r.order_code,product:order?.product_title,thread:thread?.id,reason:r.action.startsWith('seller.balance_')?r.reason:null};});
   return {entries,next:rows.length>size?ids.at(-1).id:null};
  },
  async walletCents(userId){const pool=await ready();const r=(await pool.query('select coalesce((select cents from mirpanel_community.wallet_accounts where user_id=$1),0)::text cents',[userId])).rows[0];return r?.cents??null;},
  async topupStatus(id){const pool=await ready();return (await pool.query('select status,user_id from mirpanel_community.wallet_topups where id=$1',[id])).rows[0]||null;}
 };
}
