// "Netflix hesabları" registry: one Gmail = one stock group (latest group per account_key).
// Rooms stay in the existing ready-stock tables; nothing here touches payments or the cart.
import {profileSettingsInstalled,remindersOff,reminderAllowedSql} from './profile-settings.mjs';
import crypto from 'node:crypto';
import {bakuDate,shiftCalendarDays} from '../payment-order-lifecycle.mjs';
import {endsTomorrowMail} from './reminder-mail.mjs';
import {reminderDetails} from './subscription-reminders.mjs';
import {subscriptionReminderEntries} from './subscriptions.mjs';

const S='mirpanel_community.',G=S+'netflix_room_groups',U=S+'netflix_room_units',LOG=S+'netflix_reminder_log';
const fail=(status,message)=>Object.assign(Error(message),{status});
const digest=(secret,value)=>crypto.createHmac('sha256',secret).update(JSON.stringify(value)).digest('hex');
export const netflixAccountKey=(secret,email)=>digest(secret,['netflix-room-account',email.trim().toLowerCase()]);
const accountKey=netflixAccountKey;
const emailPattern=/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
const uuid=x=>typeof x==='string'&&/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(x);
const isoDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const R=S+'netflix_account_renewals';
const MANUAL_SOURCE='owner_manual_backfill';
const STOCK_HISTORY_SOURCE='stock_history_backfill';
const ensureRenewalsTable=c=>c.query(`create table if not exists ${R}(
  id uuid primary key,account_key text not null,renewed_on date not null,new_end_on date not null,
  actor_label text not null,actor_role text not null,source text not null check(source='stock'),
  created_at timestamptz not null default clock_timestamp()
 )`);
export async function renewRegistryFromStock(c,key,actor,requestId){
 const schema=await c.query(`select to_regclass('${R}') renewals,to_regclass('${S}team_accounts') accounts,to_regclass('${S}team_profiles') profiles`);
 const tables=schema.rows[0];
 if(!tables.renewals)await ensureRenewalsTable(c);
 const member=/^team-(seller|staff):([a-f0-9-]{36})$/i.exec(actor);
 const role=member?.[1]??'owner';
 let label=role==='owner'?'Admin':role==='staff'?'İşçi':'Satıcı';
 if(member&&tables.accounts){
  const {rows:[account]}=await c.query(`select ${tables.profiles?"nullif(trim(concat_ws(' ',p.first_name,p.last_name)),''),":''} a.login from ${S}team_accounts a
   ${tables.profiles?`left join ${S}team_profiles p on p.account_id=a.id`:''} where a.id=$1`,[member[2]]);
  if(account)label=Object.values(account).find(Boolean)??label;
 }
 return recordRegistryRenewal(c,{key,requestId,label,role});
}
async function recordRegistryRenewal(c,{key,requestId,label,role,renewedOn=null}){
 const {rows:[event]}=await c.query(`insert into ${R}(id,account_key,renewed_on,new_end_on,actor_label,actor_role,source)
  select $1,$2,coalesce($5::date,public.payment_baku_date()),coalesce($5::date,public.payment_baku_date())+30,$3,$4,'stock'
  where exists(select 1 from ${G} where account_key=$2 and created_by not like 'synthetic:%')
  on conflict(id) do nothing returning renewed_on::text,new_end_on::text`,[requestId,key,label,role,renewedOn]);
 if(!event)return;
 await c.query(`update ${G} set starts_on=least(starts_on,$3::date),ends_on=$2 where account_key=$1 and created_by not like 'synthetic:%'`,[key,event.new_end_on,event.renewed_on]);
 // Only dates used to offer free stock are moved. Bound subscriptions and their
 // reminders keep the original service_expires_on; do not call bindRoomExpiry.
 await c.query(`update ${U} r set stock_ends_on=$2 from ${G} g where r.group_id=g.id and r.account_key=$1
  and g.created_by not like 'synthetic:%' and r.deleted_at is null and r.delivery_id is null
  and r.legacy_assignment_id is null and r.sale_reservation_id is null`,[key,event.new_end_on]);
 return event;
}
export const NETFLIX_PRODUCT_URL='https://mirpanel.com/mehsul/netflix-sexsi';
export const NETFLIX_WARRANTY_TEXT='Zəmanət: minimum 27 gün (hesablar 27–30 gün işləyir)';

// Migration v2. v1 ran inside ensureSchema: it held the shared setup lock (92700991) while
// waiting for ACCESS EXCLUSIVE on netflix_room_units (ALTER + CREATE TRIGGER), so other modules'
// schema setup and payment queries hit 55P03. v2 never holds that shared lock, never alters the
// hot tables, and builds its index CONCURRENTLY outside a transaction:
//  - lock-free version check: an applied migration is skipped without taking any lock;
//  - removes v1 leftovers (trigger, function, an invalid half-built index) if present;
//  - at most 3 attempts per process (1, 5, 15 min apart); the failure is logged once.
export const REGISTRY_MIGRATION='netflix-registry-v2';
const logTableSql=`create table if not exists ${LOG}(
 stage text not null constraint netflix_reminder_stage_v2 check(stage in ('5d','3d','1d','after')),
 delivery_id uuid not null,
 order_id uuid not null,
 expires_on date not null,
 sent_at timestamptz,
 created_at timestamptz not null default clock_timestamp(),
 primary key(stage,delivery_id)
)`;
const migrationStates=new WeakMap(),RETRY_MS=[60000,300000,900000],MAX_ATTEMPTS=3;
export async function registryMigrated(pool){
 // Two plain reads (a missing table cannot be referenced even inside CASE); no lock is requested.
 if(!(await pool.query("select to_regclass('mirpanel_community.runtime_schema_versions') is not null as ok")).rows[0].ok)return false;
 return (await pool.query('select version from mirpanel_community.runtime_schema_versions where name=$1',[REGISTRY_MIGRATION])).rows[0]?.version==='done';
}
async function migrateRegistry(pool){
 const c=await pool.connect();let broken;
 try{
  await c.query("set lock_timeout='1500ms'");await c.query("set statement_timeout='60s'");
  if(!(await c.query('select pg_try_advisory_lock(714025002) as ok')).rows[0].ok)throw Object.assign(Error('registry migration busy'),{code:'BUSY'});
  try{
   if((await c.query("select 1 from pg_trigger where tgname='netflix_room_bind_expiry' and tgrelid=to_regclass($1)",[U])).rowCount)
    await c.query(`drop trigger if exists netflix_room_bind_expiry on ${U}`);
   await c.query(`drop function if exists ${S}netflix_room_bind_expiry()`);
   if((await c.query(`select 1 from pg_index i where i.indexrelid=to_regclass('${S}netflix_room_groups_account_key_ends') and not i.indisvalid`)).rowCount)
    await c.query(`drop index concurrently if exists ${S}netflix_room_groups_account_key_ends`);
   await c.query(`create index concurrently if not exists netflix_room_groups_account_key_ends on ${G}(account_key,ends_on desc)`);
   if(!(await c.query('select to_regclass($1) is not null as ok',[LOG])).rows[0].ok){
    await c.query('begin');
    await c.query(logTableSql);await c.query(`alter table ${LOG} enable row level security`);await c.query(`revoke all on ${LOG} from public,anon,authenticated`);
    await c.query('commit');
   }
   await c.query('create table if not exists mirpanel_community.runtime_schema_versions(name text primary key,version text not null,applied_at timestamptz not null default clock_timestamp())');
   await c.query(`insert into mirpanel_community.runtime_schema_versions(name,version) values($1,'done') on conflict(name) do update set version='done',applied_at=clock_timestamp()`,[REGISTRY_MIGRATION]);
  }finally{await c.query('select pg_advisory_unlock(714025002)').catch(()=>{});}
 }catch(error){try{await c.query('rollback');}catch{}broken=error.code==='BUSY'?undefined:error;throw error;}
 finally{try{await c.query('reset lock_timeout;reset statement_timeout');}catch{broken=broken||true;}c.release(broken?true:undefined);}
}
// Resolves true when the registry tables are ready, false otherwise. Never throws.
export function ensureNetflixRegistry(pool,{now=Date.now}={}){
 let st=migrationStates.get(pool);if(!st){st={done:false,attempts:0,retryAt:0,logged:false,promise:null};migrationStates.set(pool,st);}
 if(st.done)return Promise.resolve(true);if(st.promise)return st.promise;
 st.promise=(async()=>{
  try{if(await registryMigrated(pool)){st.done=true;return true;}}catch{return false;}
  if(st.attempts>=MAX_ATTEMPTS||now()<st.retryAt)return false;
  st.attempts++;
  try{await migrateRegistry(pool);st.done=true;return true;}
  catch(error){
   if(!st.logged){st.logged=true;console.error('NETFLIX_REGISTRY_MIGRATION',error?.code||'',String(error?.message||error).slice(0,120));}
   st.retryAt=now()+RETRY_MS[Math.min(st.attempts,RETRY_MS.length)-1];return false;
  }
 })().finally(()=>{st.promise=null;});
 return st.promise;
}

// "gmail, şifrə, dd.mm.yyyy" per line. The password may contain commas: first field is the
// e-mail, last field the date, everything between is the password.
export function parseRegistryText(text){
 const rows=new Map(),errors=[];
 String(text??'').replace(/^﻿/,'').split(/\r\n|\r|\n/).forEach((raw,i)=>{
  const line=raw.trim();if(!line)return;
  const parts=line.split(/\s*[,;\t]\s*/);
  const email=(parts.shift()||'').toLowerCase();
  // The date is optional: without one the account ends one month after the day it is added.
  if(parts.length>1&&!parts[parts.length-1])parts.pop();
  const last=parts[parts.length-1]||'',m=/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(last);
  const dated=parts.length>1&&/^\d{1,2}\.\d{1,2}\.\d{2,4}$/.test(last);
  if(dated)parts.pop();
  const password=parts.join(',').trim();
  const endsOn=m?`${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`:null;
  const reason=!emailPattern.test(email)?'Gmail ünvanı düzgün deyil':!password?'Şifrə yazılmayıb':password.length>512?'Şifrə çox uzundur':dated&&!isoDate(endsOn)?'Bitmə tarixi dd.mm.yyyy formatında olmalıdır':null;
  if(reason)errors.push({line:i+1,reason});else rows.set(email,{email,password,endsOn,line:i+1});
 });
 return {rows:[...rows.values()],errors};
}

async function tx(pool,fn){const c=await pool.connect();try{await c.query('begin');const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}}
// One operation for both the owner card and an explicitly verified backfill.
export async function renewRegistryManuallyInTransaction(c,input,source=MANUAL_SOURCE,{skipExistingDate=false}={}){
 const {id,renewedOn}=input||{};
 const today=(await c.query('select public.payment_baku_date()::text today')).rows[0].today;
 if(!uuid(id)||!isoDate(renewedOn)||renewedOn>today)throw fail(400,'Hesabı və gələcəkdə olmayan yenilənmə tarixini seçin.');
 await c.query('select pg_advisory_xact_lock(714025001)');
 const {rows:[group]}=await c.query(`select account_key from ${G} where id=$1 and created_by not like 'synthetic:%'`,[id]);
 if(!group)throw fail(404,'Hesab tapılmadı.');
 const key=group.account_key,endsOn=shiftCalendarDays(renewedOn,30);
 // The existing source column only accepts 'stock'. Preserve its constraint and
 // carry the manual source in actor_label and the dedicated team audit record.
 const manualId=crypto.createHash('sha256').update(JSON.stringify([source,key,renewedOn])).digest('hex').slice(0,32);
 const ready=(await c.query('select to_regclass($1) present',[R])).rows[0].present;
 if(skipExistingDate&&ready&&(await c.query(`select 1 from ${R} where account_key=$1 and renewed_on=$2::date limit 1`,[key,renewedOn])).rowCount)return {renewedOn,endsOn,replayed:true};
 if(ready&&(await c.query(`select 1 from ${R} where id=$1`,[manualId])).rowCount)return {renewedOn,endsOn,replayed:true};
 const {rows:[old]}=await c.query(`select max(ends_on)::text ends_on from ${G} where account_key=$1 and created_by not like 'synthetic:%'`,[key]);
 if(input.expectedEndsOn!==undefined&&old.ends_on!==input.expectedEndsOn)throw fail(409,'Hesabın bitmə tarixi dəyişib. Yenidən yoxlayın.');
 if(old.ends_on!=='infinity'&&old.ends_on>endsOn)throw fail(409,'Bu tarix hesabın daha yeni bitmə tarixini geri çəkir.');
 if(!ready)await ensureRenewalsTable(c);
 const event=await recordRegistryRenewal(c,{key,requestId:manualId,label:source,role:'owner',renewedOn});
 if(!event)throw fail(409,'Yenilənməni saxlamaq mümkün olmadı.');
 await c.query(`insert into ${S}team_audit_log(actor_login,actor_role,action,target,detail,idempotency_key)
  values('owner','owner','netflix.registry_manual_renewal',$1,$2,$3) on conflict(idempotency_key) do nothing`,[id,{source,renewedOn,endsOn},'netflix-manual-renewal:'+manualId]);
 return {renewedOn,endsOn,replayed:false};
}
export const renewRegistryManually=(pool,input)=>tx(pool,c=>renewRegistryManuallyInTransaction(c,input));
const DECEMBER_FIX=[
 ['mirpanel53','2026-12-10'],['mirpanel14','2026-12-10'],
 ['mirpanel09','2026-12-13'],['mirpanel52','2026-12-13'],['mirpanel65','2026-12-13']
];
export async function registryDecemberFix(db,security,{targets=DECEMBER_FIX}={}){
 const {accounts}=await registryAccounts(db,security);
 const haveHistory=(await db.query('select to_regclass($1) present',[R])).rows[0].present;
 const normalized=v=>String(v||'').trim().toLowerCase();
 const proposals=[];
 for(const [login,renewedOn] of targets){
  const endsOn=shiftCalendarDays(renewedOn,30);
  const matched=accounts.filter(a=>normalized(normalized(a.email).split('@')[0])===normalized(login));
  if(matched.length!==1){proposals.push({login,renewedOn,endsOn,status:matched.length?'ambiguous':'missing'});continue;}
  const a=matched[0];
  const existing=haveHistory&&(await db.query(`select 1 from ${R} r join ${G} g on g.account_key=r.account_key
   where g.id=$1 and r.renewed_on=$2::date limit 1`,[a.id,renewedOn])).rowCount>0;
  proposals.push({id:a.id,login,renewedOn,endsOn,currentEndsOn:a.endsOn,status:existing?'already':a.endsOn!=='infinity'&&a.endsOn>endsOn?'newer':'ready'});
 }
 return {proposals};
}
export const applyRegistryDecemberFix=(pool,security,input,options)=>tx(pool,async c=>{
 if(input?.confirm!==true||!Array.isArray(input.reviewed)||input.reviewed.length>5||
    input.reviewed.some(p=>!uuid(p?.id)||(p.currentEndsOn!=='infinity'&&!isoDate(p.currentEndsOn)))||
    new Set(input.reviewed.map(p=>p.id)).size!==input.reviewed.length)throw fail(400,'Əməliyyatı təsdiqləyin.');
 const reviewed=new Map(input.reviewed.map(p=>[p.id,p.currentEndsOn]));
 const {proposals}=await registryDecemberFix(c,security,options),result={applied:0,already:0,missing:0,skipped:0};
 for(const p of proposals){
  if(p.status==='already'){result.already++;continue;}
  if(p.status==='missing'||p.status==='ambiguous'){result.missing++;continue;}
  if(p.status==='newer'){result.skipped++;continue;}
  if(reviewed.get(p.id)!==p.currentEndsOn)throw fail(409,'Önizləmə dəyişib. Siyahını yenidən açın.');
  const saved=await renewRegistryManuallyInTransaction(c,{id:p.id,renewedOn:p.renewedOn,expectedEndsOn:p.currentEndsOn},MANUAL_SOURCE,{skipExistingDate:true});
  if(saved.replayed)result.already++;else result.applied++;
 }
 return result;
});

export async function registryStockHistoryPreview(db,security){
 const {rows}=await db.query(`with groups as materialized (
  select id,account_key,account_cipher,ends_on,created_at from ${G} where created_by not like 'synthetic:%'
 ), current_account as (
  select distinct on (account_key) id,account_key,account_cipher,ends_on from groups
  order by account_key,ends_on desc,created_at desc,id
 ), counts as (
  select r.account_key,count(*) filter(where r.deleted_at is null)::int rooms
  from ${U} r join groups g on g.id=r.group_id group by r.account_key
 ), stock_audit as materialized (
  select action, entity_id, metadata, created_at from public.payment_audit_log
  where action in ('netflix.account_restock_confirmed','netflix.room_restocked','netflix.direct_stock_saved')
 ), events as (
  select g.account_key,g.created_at from groups g where exists(select 1 from ${U} r where r.group_id=g.id)
  union all
  select g.account_key,a.created_at from stock_audit a join groups g on g.id::text=
   case when a.action='netflix.room_restocked' then a.metadata->>'accountId' else a.entity_id end
   where a.action in ('netflix.account_restock_confirmed','netflix.room_restocked')
  union all
  select g.account_key,a.created_at from stock_audit a
  cross join lateral jsonb_array_elements_text(case when jsonb_typeof(a.metadata#>'{result,groupIds}')='array'
    then a.metadata#>'{result,groupIds}' else '[]'::jsonb end) group_ref(id)
  join groups g on g.id::text=group_ref.id
  where a.action='netflix.direct_stock_saved' and (
    coalesce(a.metadata#>>'{result,added}','0') ~ '^[1-9][0-9]*$'
    or coalesce(a.metadata#>>'{result,released}','0') ~ '^[1-9][0-9]*$'
    or coalesce(a.metadata#>>'{result,updated}','0') ~ '^[1-9][0-9]*$')
 ), recent as (select account_key,(max(created_at) at time zone 'Asia/Baku')::date stock_on
   from events where (created_at at time zone 'Asia/Baku')::date<=public.payment_baku_date() group by account_key)
 select a.id,a.account_key,a.account_cipher,a.ends_on::text,coalesce(c.rooms,0) rooms,
  s.stock_on::text,public.payment_baku_date()::text today
 from current_account a left join counts c using(account_key) left join recent s using(account_key)
 where a.ends_on<>'infinity'`);
 // Some historical Netflix entries used the generic ready-stock table. Only
 // accept structured credentials verified against the unit ID and scope.
 const latestByEmail=new Map();
 const available=(await db.query("select to_regclass('mirpanel_community.ready_stock_units') present")).rows[0].present;
 if(available){
  const legacy=(await db.query(`select id,message_cipher,(created_at at time zone 'Asia/Baku')::date::text stock_on
   from ${S}ready_stock_units where product_id='netflix' and (created_at at time zone 'Asia/Baku')::date<=public.payment_baku_date()`)).rows;
  for(const row of legacy)try{
   const data=JSON.parse(security.decryptSecret(row.message_cipher));
   const email=data.id===row.id&&data.scope?.[0]==='netflix'&&typeof data.account?.email==='string'?data.account.email.trim().toLowerCase():null;
   if(emailPattern.test(email||'')&&(!latestByEmail.has(email)||latestByEmail.get(email)<row.stock_on))latestByEmail.set(email,row.stock_on);
  }catch{}
 }
 const proposals=[];
 for(const r of rows)try{
  const account=JSON.parse(security.decryptSecret(r.account_cipher));
  if(account.id!==r.id||typeof account.email!=='string'||!emailPattern.test(account.email.trim()))continue;
  const email=account.email.trim().toLowerCase(),stockOn=[r.stock_on,latestByEmail.get(email)].filter(Boolean).sort().at(-1);
  // Do not mistake ordinary stock added during the previous period for a renewal.
  if(!stockOn||stockOn<r.ends_on)continue;
  const newEndsOn=shiftCalendarDays(stockOn,30);
  if(newEndsOn<=r.ends_on)continue;
  proposals.push({id:r.id,localPart:email.split('@')[0],endsOn:r.ends_on,stockOn,newEndsOn,rooms:r.rooms});
 }catch{}
 return {proposals:proposals.sort((a,b)=>a.endsOn.localeCompare(b.endsOn)||a.localPart.localeCompare(b.localPart)||a.id.localeCompare(b.id))};
}

export const applyRegistryStockHistory=(pool,security,input)=>tx(pool,async c=>{
 const selected=input?.selected;
 if(!Array.isArray(selected)||!selected.length||selected.length>1000||selected.some(s=>!uuid(s?.id)||!isoDate(s.endsOn)||!isoDate(s.stockOn))||
   new Set(selected.map(s=>s.id)).size!==selected.length)throw fail(400,'Yenilənəcək hesabları seçin.');
 await c.query('select pg_advisory_xact_lock(714025001)');
 const current=new Map((await registryStockHistoryPreview(c,security)).proposals.map(p=>[p.id,p]));
 let applied=0,skipped=0;
 for(const s of selected){
  const p=current.get(s.id);
  if(!p){skipped++;continue;}
  if(p.endsOn!==s.endsOn||p.stockOn!==s.stockOn)throw fail(409,'Stok tarixçəsi dəyişib. Siyahını yenidən açın.');
  const result=await renewRegistryManuallyInTransaction(c,{id:p.id,renewedOn:p.stockOn,expectedEndsOn:p.endsOn},STOCK_HISTORY_SOURCE);
  if(result.replayed)skipped++;else applied++;
 }
 return {applied,skipped};
});
const audit=(c,actor,action,entity,metadata)=>c.query(`insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata) values('admin',$1,$2,'netflix_account',$3,$4)`,[actor,action,entity,metadata]);

export async function saveRegistryAccounts(pool,security,secret,actor,input){
 const {rows,errors}=typeof input?.text==='string'?parseRegistryText(input.text):parseRegistryText([input?.email,input?.password,input?.endsOn].join(', '));
 if(!rows.length)return {added:0,updated:0,errors};
 return tx(pool,async c=>{
  let added=0,updated=0;
  for(const row of rows){
   const key=accountKey(secret,row.email);
   const groups=(await c.query(`select id,account_cipher,starts_on::text,ends_on::text from ${G} where account_key=$1 order by ends_on desc,created_at desc,id for update`,[key])).rows;
   if(!groups.length){
    const id=crypto.randomUUID();
    // No end date given: the day it is added + 1 month (9 Dec -> 9 Jan, 31 Jan -> 28/29 Feb).
    await c.query(`insert into ${G}(id,fingerprint,account_key,account_cipher,starts_on,ends_on,created_by)
     values($1,$2,$3,$4,coalesce($5::date,public.payment_baku_date()),coalesce($6::date,(public.payment_baku_date()+interval '1 month')::date),$7)`,
     [id,digest(secret,['netflix-registry',id]),key,security.encryptSecret(JSON.stringify({id,email:row.email,password:row.password})),row.endsOn?shiftCalendarDays(row.endsOn,-30):null,row.endsOn,actor]);
    added++;continue;
   }
   // Every group of one Gmail must carry the same password (restock checks this).
   for(const g of groups){const a=JSON.parse(security.decryptSecret(g.account_cipher));if(a.id!==g.id)throw Error('ROOM_ACCOUNT_REFERENCE_MISMATCH');
    if(a.password!==row.password)await c.query(`update ${G} set account_cipher=$2 where id=$1`,[g.id,security.encryptSecret(JSON.stringify({...a,password:row.password}))]);}
   const latest=groups[0];
   if(!row.endsOn){updated++;continue;}
   await c.query(`update ${G} set ends_on=$2::date,starts_on=least(starts_on,$2::date-1) where id=$1`,[latest.id,row.endsOn]);
   await c.query(`update ${U} set stock_ends_on=$2 where group_id=$1 and deleted_at is null`,[latest.id,row.endsOn]);
   updated++;
  }
  await audit(c,actor,'netflix.registry_saved','bulk',{added,updated,errors:errors.length});
  return {added,updated,errors};
 });
}

export async function registryAccounts(pool,security,{today=bakuDate()}={}){
 const {rows}=await pool.query(`select distinct on (g.account_key) g.id,g.account_key,g.account_cipher,g.ends_on::text ends_on,
   case when g.ends_on='infinity' then ((g.created_at at time zone 'Asia/Baku')::date+interval '1 month')::date::text end display_ends_on,
   (select count(*) from ${U} r where r.account_key=g.account_key and r.deleted_at is null)::int rooms,
   (select count(*) from ${U} r where r.account_key=g.account_key and r.deleted_at is null and (r.delivery_id is not null or r.legacy_assignment_id is not null))::int sold
  from ${G} g where g.created_by not like 'synthetic:%' order by g.account_key,g.ends_on desc,g.created_at desc,g.id`);
 const tomorrow=shiftCalendarDays(today,1);
 const accounts=rows.map(r=>{const a=JSON.parse(security.decryptSecret(r.account_cipher));
  // Display only: an open-ended (infinity) group shows created_at + 1 month; the row is never changed.
  return {id:r.id,email:a.email,endsOn:r.ends_on,displayEndsOn:r.display_ends_on||r.ends_on,rooms:r.rooms,sold:r.sold,status:r.ends_on<today?'expired':r.ends_on===today?'today':'active'};
 }).sort((a,b)=>a.endsOn.localeCompare(b.endsOn)||a.email.localeCompare(b.email));
 return {today,accounts,endingToday:accounts.filter(a=>a.endsOn===today).length,endingTomorrow:accounts.filter(a=>a.endsOn===tomorrow).length};
}

// Authorized read-only registry with room credentials and current assignment.
export async function registryTable(pool,security,{today=bakuDate()}={}){
 const base=await registryAccounts(pool,security,{today}),ids=base.accounts.map(a=>a.id);
 const groups=(await pool.query(`select id,account_key,account_cipher from ${G} where id=any($1::uuid[])`,[ids])).rows,byKey=new Map(groups.map(g=>[g.account_key,g]));
 const {rows:[rel]}=await pool.query(`select to_regclass('${R}') renewals,to_regclass('${S}netflix_room_sellable') sellable,
  to_regclass('${S}netflix_room_legacy') legacy,to_regclass('${S}community_member_numbers') numbers`);
 const latest=rel.renewals?(await pool.query(`select distinct on(account_key) account_key,renewed_on::text "renewedOn",actor_label "actorLabel",actor_role "actorRole"
  from ${R} where account_key=any($1::text[]) order by account_key,created_at desc,id desc`,[[...byKey.keys()]])).rows:[];
 const renewals=new Map(latest.map(x=>{const special=[MANUAL_SOURCE,STOCK_HISTORY_SOURCE].includes(x.actorLabel);return [x.account_key,{renewedOn:x.renewedOn,actorLabel:special?'Admin':x.actorLabel,actorRole:x.actorRole,...(special?{source:x.actorLabel}:{})}];}));
 const userKey=rel.legacy?'coalesce(a.user_id,l.user_id)':'l.user_id';
 const units=(await pool.query(`select r.id,r.room_name,r.pin_cipher,r.account_key,${rel.sellable?'s.id is not null':'false'} sellable,
  ${rel.numbers?`coalesce(n.member_number::text,${userKey})`:userKey} customer_id,u.name customer_name
  from ${U} r ${rel.sellable?`left join ${S}netflix_room_sellable s on s.id=r.id`:''}
  left join ${S}customer_order_deliveries d on d.id=r.delivery_id
  left join ${S}community_order_owners l on l.order_id=d.order_id
  ${rel.legacy?`left join ${S}netflix_room_legacy a on a.id=r.legacy_assignment_id`:''}
  ${rel.numbers?`left join ${S}community_member_numbers n on n.user_id=${userKey}`:''}
  left join ${S}"user" u on u.id=${userKey}
  where r.deleted_at is null and r.account_key=any($1::text[])`,[[...byKey.keys()]])).rows;
 const rooms=new Map();
 for(const u of units){let pin='';try{const v=JSON.parse(security.decryptSecret(u.pin_cipher));if(/^\d{4}$/.test(v.pin))pin=v.pin;}catch{}
  const list=rooms.get(u.account_key)||[];list.push({id:u.id,name:u.room_name,pin,sellable:u.sellable,customerId:u.customer_id??null,customerName:u.customer_name??null});rooms.set(u.account_key,list);}
 const order=new Intl.Collator('az',{numeric:true});
 const accounts=base.accounts.map(a=>{const g=groups.find(x=>x.id===a.id);let password='';try{password=String(JSON.parse(security.decryptSecret(g.account_cipher)).password||'');}catch{}
  return {...a,password,lastRenewal:renewals.get(g?.account_key)??null,roomList:(rooms.get(g?.account_key)||[]).sort((x,y)=>order.compare(x.name,y.name))};});
 return {...base,accounts};
}
export async function registryPassword(pool,security,actor,id){
 if(!uuid(id))throw fail(400,'Hesab seçin.');
 const {rows:[g]}=await pool.query(`select id,account_cipher from ${G} where id=$1`,[id]);if(!g)throw fail(404,'Hesab tapılmadı.');
 const a=JSON.parse(security.decryptSecret(g.account_cipher));if(a.id!==g.id)throw Error('ROOM_ACCOUNT_REFERENCE_MISMATCH');
 await pool.query(`insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata) values('admin',$1,'netflix.registry_password_viewed','netflix_account',$2,'{}')`,[actor,id]);
 return {password:a.password};
}

// "Sıfırla və satışa çıxar": one transaction closes the old rooms and their customers,
// sets the new password and date, and puts five new rooms on sale.
export async function resetRegistryAccount(pool,security,secret,actor,input){
 const {id,password}=input||{};const today=bakuDate(),endsOn=input?.endsOn||shiftCalendarDays(today,30);
 if(!uuid(id))throw fail(400,'Hesab seçin.');
 if(typeof password!=='string'||!password.trim()||password.length>512||/[\r\n\0]/.test(password))throw fail(400,'Yeni şifrəni yazın.');
 if(!isoDate(endsOn)||endsOn<=today)throw fail(400,'Bitmə tarixi gələcək tarix olmalıdır.');
 const rooms=Array.isArray(input?.rooms)?input.rooms.map(r=>({name:String(r?.name??'').trim().normalize('NFC'),pin:String(r?.pin??'')})):[];
 if(rooms.length!==5||rooms.some(r=>!r.name||r.name.length>50||/[\x00-\x1f\x7f]/.test(r.name)||!/^\d{4}$/.test(r.pin))||new Set(rooms.map(r=>r.name.toLowerCase())).size!==5)
  throw fail(400,'5 otaq yazın: hər birinin adı və 4 rəqəmli PIN-i.');
 return tx(pool,async c=>{
  await c.query('select pg_advisory_xact_lock(714025001)');
  const {rows:[g]}=await c.query(`select id,account_key,account_cipher from ${G} where id=$1 for update`,[id]);
  if(!g)throw fail(404,'Hesab tapılmadı.');
  const a=JSON.parse(security.decryptSecret(g.account_cipher));if(a.id!==g.id)throw Error('ROOM_ACCOUNT_REFERENCE_MISMATCH');
  const sale=(await c.query("select to_regclass('mirpanel_community.netflix_room_sale_state') present")).rows[0].present;
  const old=(await c.query(`select r.id,r.delivery_id,r.legacy_assignment_id${sale?',coalesce(s.held,false) held':',false held'}
   from ${U} r ${sale?'left join '+S+'netflix_room_sale_state s on s.id=r.id':''} where r.account_key=$1 and r.deleted_at is null for update of r`,[g.account_key])).rows;
  if(old.some(r=>r.held))throw fail(409,'Bu hesabın otağı aktiv sifariş üçün rezervdədir. Sifariş bitəndən sonra sıfırlayın.');
  const yesterday=shiftCalendarDays(today,-1);let closed=0;
  for(const r of old){
   if(r.delivery_id){
    await c.query(`insert into ${S}netflix_room_assignment_history(id,room_id,delivery_id,actor,ends_on) values($1,$2,$3,$4,$5)`,[crypto.randomUUID(),r.id,r.delivery_id,actor,yesterday]);
    await c.query(`update public.payment_orders o set service_expires_on=$2 from ${S}customer_order_deliveries d where d.id=$1 and o.id=d.order_id and (o.service_expires_on is null or o.service_expires_on>$2)`,[r.delivery_id,yesterday]);
    closed++;
   }
   if(r.legacy_assignment_id){await c.query(`update ${S}netflix_room_legacy set paid_until=least(paid_until,$2::date) where id=$1`,[r.legacy_assignment_id,yesterday]);closed++;}
   await c.query(`update ${U} set delivery_id=null,legacy_assignment_id=null,sale_reservation_id=null,deleted_at=now() where id=$1`,[r.id]);
  }
  for(const other of (await c.query(`select id,account_cipher from ${G} where account_key=$1 and id<>$2`,[g.account_key,g.id])).rows){
   const x=JSON.parse(security.decryptSecret(other.account_cipher));
   await c.query(`update ${G} set account_cipher=$2 where id=$1`,[other.id,security.encryptSecret(JSON.stringify({...x,password}))]);
  }
  await c.query(`update ${G} set account_cipher=$2,starts_on=$3,ends_on=$4 where id=$1`,[g.id,security.encryptSecret(JSON.stringify({...a,password})),today,endsOn]);
  for(const room of rooms){const rid=crypto.randomUUID();
   await c.query(`insert into ${U}(id,group_id,account_key,room_name,room_key,pin_cipher,stock_ends_on,availability) values($1,$2,$3,$4,$5,$6,$7,'available')`,
    [rid,g.id,g.account_key,room.name,room.name.toLowerCase(),security.encryptSecret(JSON.stringify({id:rid,pin:room.pin})),endsOn]);}
  await audit(c,actor,'netflix.registry_reset',g.id,{released:5,closed,endsOn});
  return {released:5,closed,endsOn,message:`5 otaq satışa çıxdı, ${closed} köhnə abunəlik bağlandı`};
 });
}

// ---- Customer reminders -------------------------------------------------------------
const fmt=d=>d.slice(8)+'.'+d.slice(5,7)+'.'+d.slice(0,4);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
export const REMINDER_STAGES={
 // One day before the end: the letter of reminder-mail.mjs. Its own stage, so the old 5 day letter does not replace it.
 '1d':{offset:1},
 '3d':{offset:3,subject:'Netflix otağınızın zəmanət müddəti bitdi',title:'Zəmanət müddəti bitdi',button:'Yeni otaq al',
  text:d=>['Salam! Netflix otağınızın 27 günlük zəmanət müddəti başa çatdı. Hesab ',d,' tarixinədək işləməyə davam edə bilər, amma bu müddətdə bağlanarsa, zəmanət artıq qüvvədə deyil. Hesablar 27–30 gün işləyir.']},
 'after':{offset:-1,subject:'Netflix otağınızın vaxtı bitdi',title:'Netflix otağınızın vaxtı bitdi',button:'mirpanel.com-da yeni otaq al',
  text:()=>['Salam! Netflix Şəxsi otağınızın vaxtı başa çatdı. Yenidən əldə etmək istəyirsinizsə, saytımıza daxil olun.']}
};
export function netflixReminderMail(stage,email,expiresOn){
 const s=REMINDER_STAGES[stage],date=fmt(expiresOn),[a,b,c]=s.text(date),footer='MirPanel · Canlı dəstək: https://mirpanel.com/elaqe';
 const textBody=[[a,b,c].filter(x=>x!==undefined).join(''),s.button+': '+NETFLIX_PRODUCT_URL,footer].join('\n\n');
 const body=b===undefined?esc(a):esc(a)+'<strong style="color:#ffd400">'+esc(b)+'</strong>'+esc(c);
 const htmlBody=`<div style="background:#0b0b0b;padding:24px 12px;font-family:Arial,sans-serif"><div style="max-width:520px;margin:0 auto;background:#161616;border-radius:14px;padding:28px;color:#eee">
<div style="font-size:22px;font-weight:bold;color:#ffd400">MIRPANEL</div><h2 style="color:#fff">${esc(s.title)}</h2>
<p style="line-height:1.55">${body}</p>
<p><a href="${NETFLIX_PRODUCT_URL}" style="display:inline-block;background:#ffd400;color:#000;border-radius:10px;padding:12px 22px;font-weight:bold;text-decoration:none">${esc(s.button)}</a></p>
<p style="font-size:12px;color:#888">${esc(footer)}</p></div></div>`;
 return {user:{email},subject:s.subject,textBody,htmlBody};
}

// Tables of the previous version know only three stages; the list of allowed words grows, no row changes.
const stageReady=new WeakMap();
const allowDayStage=pool=>{
 if(!stageReady.has(pool))stageReady.set(pool,pool.query(`do $$declare old text;begin
  if exists(select 1 from pg_constraint where conrelid='${LOG}'::regclass and conname='netflix_reminder_stage_v2') then return;end if;
  select conname into old from pg_constraint where conrelid='${LOG}'::regclass and contype='c' and pg_get_constraintdef(oid) like '%stage%' limit 1;
  perform set_config('lock_timeout','3000',true);
  execute 'alter table ${LOG} '||coalesce('drop constraint '||quote_ident(old)||',','')||' add constraint netflix_reminder_stage_v2 check(stage in (''5d'',''3d'',''1d'',''after''))';
 end$$`).catch(e=>{stageReady.delete(pool);throw e;}));
 return stageReady.get(pool);
};
async function roomReminderMail(pool,r,today,origin='https://mirpanel.com'){
 const entries=await subscriptionReminderEntries(pool,[r.user_id],null,today),found=entries.find(e=>e.orderId===r.order_id&&e.productId==='netflix'&&e.id===r.delivery_id)||entries.find(e=>e.orderId===r.order_id&&e.productId==='netflix');
 const entry=found||{id:r.delivery_id,userId:r.user_id,orderId:r.order_id,productId:'netflix',title:r.title,plan:r.plan,orderCode:r.order_code,startsOn:null};
 // Renewed by another paid order: nothing is due.
 if(found?.openRenewal?.paid)return null;
 const more=await reminderDetails(pool,entry,today,entries);
 return endsTomorrowMail({email:r.email,name:r.name,title:entry.title||'Netflix',plan:entry.plan,productId:'netflix',image:entry.image,orderCode:entry.orderCode,boughtOn:more.boughtOn,expiresOn:r.expires_on,id:entry.id,other:more.other},origin);
}

// Sold Netflix rooms whose expiry (= Gmail date) is 1 day ahead, 3 days ahead or 1 day past.
// The log row is the idempotency record: each stage goes once per customer room (delivery).
export async function sendNetflixReminders(pool,send,today=bakuDate()){
 await allowDayStage(pool);
 const due=Object.entries(REMINDER_STAGES).map(([stage,s])=>[stage,shiftCalendarDays(today,s.offset)]);
 const scheduled=(await pool.query("select to_regclass('mirpanel_community.scheduled_renewals') present")).rows[0]?.present;
 // Switched off in the profile: nothing is claimed or logged, so the day simply passes.
 const choices=await profileSettingsInstalled(pool);
 const {rows}=await pool.query(`select x.stage,d.id delivery_id,l.user_id,o.id order_id,o.service_expires_on::text expires_on,u.email,u.name,o.order_code::text order_code,
   coalesce(o.checkout_snapshot->'items'->d.line_index->>'title',o.product_title) title,coalesce(o.checkout_snapshot->'items'->d.line_index->>'planName',o.plan_name) plan
  from unnest($1::text[],$2::date[]) x(stage,day)
  join public.payment_orders o on o.service_expires_on=x.day and to_jsonb(o)->>'plan_stopped_at' is null
   and (to_jsonb(o)->'plan_stop_snapshot'->>'kind') is distinct from 'netflix_monthly_conversion'
  join ${S}customer_order_deliveries d on d.order_id=o.id
  join ${S}community_order_owners l on l.order_id=o.id
  join ${S}"user" u on u.id=l.user_id and u."emailVerified" and u.email<>''
  where coalesce(o.checkout_snapshot->'items'->d.line_index->>'productId',o.product_id)='netflix'
   and (o.payment_confirmed or o.status in ('approved','completed'))
   and o.status not in ('cancelled','canceled','rejected','expired','failed','refunded','returned')
   and to_jsonb(o)->>'fulfillment_cancellation' is null
   ${choices?'and '+reminderAllowedSql('l.user_id'):''}
   and not exists(select 1 from ${LOG} g where g.stage=x.stage and g.delivery_id=d.id)`,[due.map(x=>x[0]),due.map(x=>x[1])]);
 let sent=0;
 for(const r of rows){
  const claimed=await pool.query(`insert into ${LOG}(stage,delivery_id,order_id,expires_on)
   select $1,$2,$3,$4 ${scheduled?`where not exists(select 1 from ${S}scheduled_renewals x
    join ${S}community_order_owners u on u.user_id=x.user_id and u.order_id=$3
    where x.source_id=$2 and x.base_expires_on=$4 and x.state in ('paid_waiting','awaiting_delivery','delivered'))`:''}
   on conflict do nothing`,[r.stage,r.delivery_id,r.order_id,r.expires_on]);
  if(!claimed.rowCount)continue;
  if((await remindersOff(pool,[r.user_id])).has(r.user_id)){await pool.query(`delete from ${LOG} where stage=$1 and delivery_id=$2 and sent_at is null`,[r.stage,r.delivery_id]);continue;}
  try{
   const mail=r.stage==='1d'?await roomReminderMail(pool,r,today):netflixReminderMail(r.stage,r.email,r.expires_on);
   if(!mail){await pool.query(`delete from ${LOG} where stage=$1 and delivery_id=$2 and sent_at is null`,[r.stage,r.delivery_id]);continue;}
   await send('order',{...mail,idempotencyKey:'netflix-reminder:'+r.stage+':'+r.delivery_id});
   await pool.query(`update ${LOG} set sent_at=now() where stage=$1 and delivery_id=$2`,[r.stage,r.delivery_id]);
   console.info('NETFLIX_REMINDER',JSON.stringify({stage:r.stage,orderId:r.order_id}));sent++;
  }catch{
   // Not sent: release the claim so the next hourly run retries.
   await pool.query(`delete from ${LOG} where stage=$1 and delivery_id=$2 and sent_at is null`,[r.stage,r.delivery_id]);
   console.warn('NETFLIX_REMINDER_FAILED',JSON.stringify({stage:r.stage,orderId:r.order_id}));
  }
 }
 return {sent};
}
export function startNetflixReminders(pool,send,{intervalMs=3600000}={}){
 // A new tick waits for the previous one: a slow scan never overlaps the next.
 let busy=null;
 const run=()=>busy??=ensureNetflixRegistry(pool).then(ok=>ok?sendNetflixReminders(pool,send):null).catch(()=>console.warn('NETFLIX_REMINDER_RUN_FAILED')).finally(()=>{busy=null;});
 const first=setTimeout(run,60000),timer=setInterval(run,intervalMs);first.unref?.();timer.unref?.();
 return {run,stop(){clearTimeout(first);clearInterval(timer);}};
}

// The admin screen does not depend on the migration (it only reads existing stock tables).
// Database errors are never shown raw: the list answers {preparing:true}, actions a short notice.
const PREPARING='Hazırlanır… bir az sonra yenidən cəhd edin.';
export async function netflixRegistry(pool,security,secret,actor,input){
 void ensureNetflixRegistry(pool);
 try{
  switch(input?.action){
   case 'list':return await registryAccounts(pool,security);
   case 'save':return await saveRegistryAccounts(pool,security,secret,actor,input);
   case 'password':return await registryPassword(pool,security,actor,input.id);
   case 'reset':return await resetRegistryAccount(pool,security,secret,actor,input);
   default:throw fail(400,'Əməliyyat seçin.');
  }
 }catch(error){
  if(error?.status)throw error;
  console.error('NETFLIX_REGISTRY_FAILED',input?.action||'',error?.code||'');
  if(input?.action==='list')return {preparing:true,accounts:[],today:bakuDate(),endingToday:0,endingTomorrow:0};
  throw fail(503,PREPARING);
 }
}
