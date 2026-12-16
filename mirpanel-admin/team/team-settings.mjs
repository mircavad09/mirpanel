import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {hashTeamPassword,verifyTeamPassword} from './team-store.mjs';
import {ensureSchema} from '../community/schema-setup.mjs';

const S='mirpanel_community.',P=S+'team_notify_settings',L=S+'team_notify_log';
export const OWNER_NOTIFY_ID='00000000-0000-0000-0000-000000000001';
export const notificationFlags={order:'notify_order',stock:'notify_stock',expiry:'notify_expiry',daily:'notify_daily'};
export const disabledNotice=kind=>'NOTIFY_SKIPPED_DISABLED kind='+kind;
const fail=(status,code)=>Object.assign(new Error(code),{status,code});
const digest=v=>createHash('sha256').update(v).digest('hex');
export const teamNotifySchema=`
create table if not exists ${P}(
 account_id uuid primary key,email text,email_verified_at timestamptz,verify_token_hash text unique,verify_sent_at timestamptz,
 notify_order boolean not null default false,notify_stock boolean not null default false,notify_expiry boolean not null default false,
 notify_daily boolean not null default false,stock_threshold integer not null default 3 check(stock_threshold between 1 and 100),
 sound_order boolean not null default false,sound_chat boolean not null default false,
 status text not null default 'online' check(status in ('online','busy','offline')),
 second_currency text check(second_currency in ('INR','PKR','none')),updated_at timestamptz not null default clock_timestamp()
);
create table if not exists ${L}(
 account_id uuid not null,kind text not null,ref text not null,sent_at timestamptz not null default clock_timestamp(),
 unique(account_id,kind,ref)
);`;
const fields=['notify_order','notify_stock','notify_expiry','notify_daily','sound_order','sound_chat'];
const mailFlags=new Map([['stock','notify_stock'],['expiry','notify_expiry'],['daily','notify_daily']]);
const projection='email,email_verified_at,notify_order,notify_stock,notify_expiry,notify_daily,stock_threshold,sound_order,sound_chat,status,second_currency';
const fallback={email:null,email_verified_at:null,stock_threshold:3,status:'online',second_currency:null,...Object.fromEntries(fields.map(k=>[k,false]))};
const clean=value=>String(value??'').replace(/[\r\n]/g,' ').replace(/\S+@\S+/g,'[redacted]').slice(0,160);
const masked=email=>String(email??'').replace(/^(.).*?(@[^@]+)$/,'$1***$2');
const safeDate=v=>/^\d{4}-\d\d-\d\d$/.test(v||'')?v:'—';
const usd=v=>Number.isFinite(v)?'$'+v.toFixed(2):'—';
export function teamNotice(kind,event,english,origin){
 const label={
  stock:['Hazır stok azalır','Ready stock is low'],
  expiry:['Netflix hesabının müddəti','Netflix account expiry'],daily:['Gündəlik xülasə','Daily summary'],test:['Sınaq bildirişi','Test notification']
 }[kind][english?1:0];
 const lines={
  stock:()=>[clean(event.product)+' · '+Number(event.count)+' '+(english?'ready':'hazır')],
  expiry:()=>[masked(event.account)+' · '+safeDate(event.endsOn)],
  daily:()=>[(english?'Orders: ':'Sifarişlər: ')+Number(event.orders),...(event.sales==null?[]:[
   (english?'Sales: ':'Satış: ')+usd(event.sales),(english?'Cost: ':'Maya: ')+usd(event.cost),(english?'Profit: ':'Mənfəət: ')+usd(event.profit)])],
  test:()=>[label]
 }[kind]();
 return {subject:'MirPanel · '+label,textBody:[...lines,origin+'/team'].join('\n')};
}
export function createTeamSettings({getPool,send,enqueueTest,origin,now=Date.now,log=console.warn}){
 origin=new URL(origin).origin;
 let ready;
 async function tx(fn){
  const pool=await getPool(),c=await pool.connect();
  try{await c.query('begin');await c.query("set local lock_timeout='3s'");const result=await fn(c);await c.query('commit');return result;}
  catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}
 }
 async function pool(){
  ready??=getPool().then(db=>ensureSchema(db,'team-notify-settings-v1',teamNotifySchema)).catch(e=>{ready=null;throw e;});
  await ready;return getPool();
 }
 const scope=(s,target)=>{if(!s?.id||!['owner','staff','seller'].includes(s.role)||target!=null&&target!==s.id)throw fail(403,'TEAM_SETTINGS_FORBIDDEN');return s.id;};
 const lock=async(c,id)=>c.query('select pg_advisory_xact_lock(hashtextextended($1,0))',['team-settings:'+id]);
 async function quota(c,id,kind,max,ms){
  const since=new Date(now()-ms);
  const n=(await c.query(`select count(*)::int n from ${L} where account_id=$1 and kind=$2 and sent_at>$3`,[id,kind,since])).rows[0].n;
  if(n>=max)throw fail(429,'TEAM_SETTINGS_RATE_LIMIT');
 }
 const mark=(c,id,kind,ref=randomUUID())=>c.query(`insert into ${L}(account_id,kind,ref,sent_at) values($1,$2,$3,$4) on conflict do nothing`,[id,kind,ref,new Date(now())]);
 const language=async(c,id)=>{
  const exists=(await c.query("select to_regclass('mirpanel_community.team_profiles') t")).rows[0].t;
  return !!exists&&['en','ur','hi'].includes((await c.query(`select lang from ${S}team_profiles where account_id=$1`,[id])).rows[0]?.lang);
 };
 async function mail(email,content,key){
  try{if(!send)throw Error();await send('order',{...content,user:{email},idempotencyKey:'team-notify:'+key});return true;}
  catch{log('team_notify_failed');return false;}
 }
 async function get(s,target){
  const id=scope(s,target),db=await pool();
  const preferences=(await db.query(`select ${projection} from ${P} where account_id=$1`,[id])).rows[0]??{...fallback};
  if(s.role==='owner'){
   const owner=(await db.query(`select verified_email from ${S}owner_identity where id=true`)).rows[0];
   return {...preferences,email:owner?.verified_email??null};
  }
  return preferences;
 }
 async function statuses(){
  const db=await pool();
  const {rows}=await db.query(`select s.account_id,s.status from ${P} s join ${S}team_accounts a on a.id=s.account_id where not a.blocked`);
  return Object.fromEntries(rows.map(r=>[r.account_id,r.status]));
 }
 async function save(s,input){
  const id=scope(s,input?.accountId);
  const values=Object.entries(input??{}).filter(([k])=>k!=='accountId');
  if(!values.length||values.some(([k,v])=>!(fields.includes(k)&&typeof v==='boolean'||k==='status'&&['online','busy','offline'].includes(v)||k==='second_currency'&&['INR','PKR','none'].includes(v)||k==='stock_threshold'&&Number.isInteger(v)&&v>=1&&v<=100)))throw fail(400,'TEAM_SETTINGS_INVALID');
  const db=await pool();
  await db.query(`insert into ${P}(account_id,${values.map(([k])=>k).join(',')}) values($1,${values.map((_,i)=>'$'+(i+2)).join(',')})
   on conflict(account_id) do update set ${values.map(([k])=>k+'=excluded.'+k).join(',')},updated_at=clock_timestamp()`,[id,...values.map(([,v])=>v)]);
  return get(s);
 }
 async function verifySend(s,input){
  const id=scope(s,input?.accountId),email=String(input?.email??'').trim().toLowerCase();
  if(email.length>200||!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(email))throw fail(400,'TEAM_SETTINGS_INVALID_EMAIL');
  await pool();
  const token=randomBytes(32).toString('base64url');
  const english=await tx(async c=>{
   await lock(c,id);await quota(c,id,'verify',3,3600000);
   await mark(c,id,'verify');
   await c.query(`insert into ${P}(account_id,email,verify_token_hash,verify_sent_at) values($1,$2,$3,$4)
    on conflict(account_id) do update set email=excluded.email,email_verified_at=case when ${P}.email=excluded.email then ${P}.email_verified_at end,
     verify_token_hash=excluded.verify_token_hash,verify_sent_at=excluded.verify_sent_at,updated_at=clock_timestamp()`,[id,email,digest(token),new Date(now())]);
   return language(c,id);
  });
  const url=origin+'/team#verify-email='+token;
  if(!await mail(email,{subject:english?'MirPanel · Verify your email':'MirPanel · E-poçtu təsdiqləyin',
   textBody:(english?'Confirm this address within 24 hours: ':'Bu ünvanı 24 saat ərzində təsdiqləyin: ')+url},digest(token)))throw fail(503,'TEAM_SETTINGS_MAIL_FAILED');
  return {ok:true};
 }
 async function verify(s,token){
  const id=scope(s);
  if(typeof token!=='string'||!/^[a-z\d_-]{43}$/i.test(token))throw fail(400,'TEAM_SETTINGS_VERIFY_INVALID');
  const db=await pool(),when=new Date(now());
  const applied=await db.query(`update ${P} set email_verified_at=$3,verify_token_hash=null,updated_at=clock_timestamp()
   where account_id=$1 and verify_token_hash=$2 and verify_sent_at>$4 and verify_sent_at<=$3`,[id,digest(token),when,new Date(+when-86400000)]);
  if(!applied.rowCount)throw fail(400,'TEAM_SETTINGS_VERIFY_INVALID');
  return {ok:true};
 }
 async function sendTest(s,target){
  const id=scope(s,target);await pool();
  const result=await tx(async c=>{
   await lock(c,id);await quota(c,id,'test',3,3600000);
   const b=(await c.query(`select email from ${P} where account_id=$1 and email_verified_at is not null`,[id])).rows[0];
   if(!b)throw fail(403,'TEAM_SETTINGS_NOT_VERIFIED');
   const ref=randomUUID();await mark(c,id,'test',ref);return {...b,ref,english:enqueueTest?false:await language(c,id)};
  });
  if(enqueueTest){
   if(!(await enqueueTest(id,result.ref))?.ok)throw fail(503,'TEAM_SETTINGS_MAIL_FAILED');
   return {ok:true,queued:true};
  }
  if(!await mail(result.email,teamNotice('test',{},result.english,origin),result.ref))throw fail(503,'TEAM_SETTINGS_MAIL_FAILED');
  return {ok:true};
 }
 async function notify(id,kind,ref,event){
  // Paid-order seller email is owned by seller-notifications, not this worker.
  const flag=mailFlags.get(kind);if(!flag)return false;
  try{
   await pool();
   const result=await tx(async c=>{
    await lock(c,id);
    const b=(await c.query(`select s.${flag} enabled,s.stock_threshold,
     case when s.account_id=$2 then o.verified_email
     when not a.blocked and s.email_verified_at is not null
      and (a.role<>'seller' or (lower(trim(s.email)) is distinct from lower(trim(o.verified_email))
       and lower(trim(a.gmail)) is distinct from lower(trim(o.verified_email))
       and not exists(select 1 from ${S}team_accounts t where t.id<>a.id and lower(trim(t.gmail))=lower(trim(s.email)))
       and not exists(select 1 from ${P} t where t.account_id<>a.id and t.email_verified_at is not null and lower(trim(t.email))=lower(trim(s.email))))) then s.email end email
     from ${P} s left join ${S}team_accounts a on a.id=s.account_id
     left join ${S}owner_identity o on o.id=true where s.account_id=$1`,[id,OWNER_NOTIFY_ID])).rows[0];
    if(!b?.enabled){log(disabledNotice(kind));return null;}
    if(kind==='stock'&&event.count>b.stock_threshold)return null;
    if(!b.email||!(await mark(c,id,kind,ref)).rowCount)return null;
    return {...b,english:await language(c,id)};
   });
   if(!result)return false;
   const db=await pool();
   const latest=(await db.query(`select ${flag} enabled from ${P} where account_id=$1`,[id])).rows[0];
   if(!latest?.enabled){log(disabledNotice(kind));return false;}
   return mail(result.email,teamNotice(kind,event,result.english,origin),digest([id,kind,ref].join(':')));
  }catch{log('team_notify_failed');return false;}
 }
 async function security(s,action,input={}){
  const id=scope(s,input.accountId);await pool();
  const change=action==='password';
  if(change&&(typeof input.newPassword!=='string'||input.newPassword.length<10||input.newPassword.length>200))throw fail(400,'TEAM_SETTINGS_INVALID_PASSWORD');
  const result=await tx(async c=>{
   await lock(c,id);
   const {rows:[a]}=await c.query(`select password_hash,session_version,blocked from ${S}team_accounts where id=$1 for update`,[id]);
   if(!a||a.blocked||a.session_version!==s.version)throw fail(401,'TEAM_SESSION_REQUIRED');
   if(change){
    await quota(c,id,'password_failed',5,900000);
    if(!await verifyTeamPassword(input.currentPassword,a.password_hash)){await mark(c,id,'password_failed');return null;}
   }
   const {rows:[updated]}=await c.query(`update ${S}team_accounts set session_version=session_version+1,
    password_hash=coalesce($2,password_hash),updated_at=clock_timestamp() where id=$1 returning session_version`,[id,change?await hashTeamPassword(input.newPassword):null]);
   await c.query(`insert into ${S}team_audit_log(actor_id,actor_login,actor_role,action,target) values($1,$2,$3,$4,$2)`,[id,s.login,s.role,change?'team.password_change':'team.signout_others']);
   if(change)await c.query(`delete from ${L} where account_id=$1 and kind='password_failed'`,[id]);
   return {...s,version:updated.session_version};
  });
  if(!result)throw fail(403,'TEAM_SETTINGS_WRONG_PASSWORD');return result;
 }
 return {get,save,verifySend,verify,sendTest,notify,security,statuses,pool};
}
