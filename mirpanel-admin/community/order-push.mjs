import {createHash,randomUUID} from 'node:crypto';
import webpush from 'web-push';
import {ensureSchema} from './schema-setup.mjs';
import {pushErrorCode,validatePushSubscription} from '../admin-push.mjs';
import {customerOrderConfirmed} from '../customer-order-eligibility.mjs';
import {orderCancellationInfo} from '../order-cancellation-info.mjs';
import {customerStatus,deliveryRecords} from './order-delivery.mjs';

const S='mirpanel_community.',D=S+'customer_push_devices',J=S+'customer_push_jobs';
const hash=value=>createHash('sha256').update(value).digest('hex'),fail=(status,message)=>Object.assign(Error(message),{status});
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i,deviceLimit=20;
// Devices of this table were switched on in the profile by the customer. The
// support-only consent given in the chat lives in support_push_devices.
export const orderPushSchema=`create table if not exists ${D}(
 endpoint_hash text primary key,user_id text not null,session_id text not null,subscription_cipher text not null,
 enabled_at timestamptz not null default now(),updated_at timestamptz not null default now());
create index if not exists customer_push_devices_user on ${D}(user_id);
create table if not exists ${J}(
 id uuid primary key,event_key text not null,endpoint_hash text not null,user_id text not null,order_id uuid not null,order_code text not null,
 kind text not null check(kind in ('delivered','cancelled')),state text not null default 'queued',attempts integer not null default 0,
 next_at timestamptz not null default now(),created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(event_key,endpoint_hash));
create index if not exists customer_push_jobs_queue on ${J}(next_at) where state='queued';
alter table ${D} enable row level security;
alter table ${J} enable row level security;
revoke all on ${D},${J} from public,anon,authenticated;`;
export const ensureOrderPush=pool=>ensureSchema(pool,'customer-order-push',orderPushSchema);
export const orderPushText=(kind,code)=>(kind==='delivered'?'Sifarişiniz hazırdır':'Sifarişiniz ləğv edildi')+' · № '+code;

// Milliseconds matter: Date.parse(date object) would round down to the second.
const time=value=>{const at=value==null?NaN:new Date(value).getTime();return Number.isFinite(at)?at:null;};
// Only two things are ever announced: everything delivered, or the whole order cancelled.
export function orderPushEvent(order,records){
 if(!customerOrderConfirmed(order)||order.fulfillment_hold==='renewal_scheduled'||order.checkout_snapshot?.epointPayment?.excessPayment)return null;
 const cancellation=order.fulfillment_cancellation;
 if(cancellation?.full||!cancellation&&['cancelled','canceled'].includes(order.status)){
  const at=time(cancellation?.at||orderCancellationInfo(order,'cancelled')?.at||order.rejected_at);
  return at===null?null:{kind:'cancelled',at};
 }
 const handed=!records.length&&order.status==='completed';
 if(!handed&&customerStatus(order,records)!=='completed')return null;
 const at=handed||!records.length?time(order.completed_at):Math.max(...records.map(row=>time(row.delivered_at)??0));
 return at?{kind:'delivered',at}:null;
}
export function createOrderPush({pool,security,keys,send=webpush.sendNotification,intervalMs=15000}){
 let running,timer;const rates=new Map();
 function limit(user){
  const now=Date.now();for(const [key,value] of rates)if(value.until<now)rates.delete(key);
  const row=rates.get(user)||{n:0,until:now+60000};if(++row.n>30||rates.size>5000)throw fail(429,'Bir qədər gözləyib yenidən cəhd edin.');rates.set(user,row);
 }
 const endpointOf=value=>{if(typeof value!=='string'||!value||value.length>2048)throw fail(400,'Bildiriş ünvanı düzgün deyil.');return hash(value);};
 const dropSupport=(db,endpoint,user)=>db.query(`delete from ${S}support_push_devices where endpoint_hash=$1 and owner_key=$2`,[endpoint,'u:'+user]);
 async function state(user,session,body){
  const endpoint=endpointOf(body?.endpoint);
  const row=(await pool.query(`select exists(select 1 from ${D} where endpoint_hash=$1 and user_id=$2 and session_id=$3) enabled,
   exists(select 1 from ${S}support_push_devices where endpoint_hash=$1 and owner_key='u:'||$2) support`,[endpoint,user,session])).rows[0];
  return {enabled:row.enabled,supportOnly:row.support&&!row.enabled};
 }
 async function handle({user,session},action,body={},query={}){
  await ensureOrderPush(pool);
  if(action==='config')return {publicKey:(await keys()).publicKey};
  if(action==='state')return state(user,session,body);
  if(action==='check'){
   // The service worker asks before showing: another account sees nothing.
   if(!uuid.test(query.event||''))return {allowed:false};
   const row=(await pool.query(`select j.kind,j.order_code from ${J} j join ${D} d on d.endpoint_hash=j.endpoint_hash and d.user_id=j.user_id
    where j.id=$1 and j.user_id=$2 and d.session_id=$3`,[query.event,user,session])).rows[0];
   return row?{allowed:true,order:row.order_code,text:orderPushText(row.kind,row.order_code)}:{allowed:false};
  }
  limit(user);
  if(action==='disable'){
   const endpoint=endpointOf(body.endpoint);
   await pool.query(`delete from ${D} where endpoint_hash=$1 and user_id=$2`,[endpoint,user]);await dropSupport(pool,endpoint,user);
   return {enabled:false,supportOnly:false};
  }
  if(action!=='enable')throw fail(404,'Əməliyyat tapılmadı.');
  const subscription=validatePushSubscription(body.subscription),endpoint=hash(subscription.endpoint);await keys();
  const c=await pool.connect();
  try{
   await c.query('begin');
   // This browser now belongs to the signed-in account only.
   await c.query(`delete from ${S}support_push_devices where endpoint_hash=$1 and owner_key<>$2`,[endpoint,'u:'+user]);
   await c.query(`insert into ${D}(endpoint_hash,user_id,session_id,subscription_cipher) values($1,$2,$3,$4)
    on conflict(endpoint_hash) do update set enabled_at=case when ${D.split('.')[1]}.user_id=excluded.user_id and ${D.split('.')[1]}.session_id=excluded.session_id then ${D.split('.')[1]}.enabled_at else now() end,
    user_id=excluded.user_id,session_id=excluded.session_id,subscription_cipher=excluded.subscription_cipher,updated_at=now()`,[endpoint,user,session,security.encryptSecret(JSON.stringify(subscription))]);
   await c.query(`delete from ${D} where endpoint_hash in (select endpoint_hash from ${D} where user_id=$1 order by updated_at desc offset ${deviceLimit})`,[user]);
   await c.query('commit');
  }catch(e){await c.query('rollback');throw e;}finally{c.release();}
  await syncSupport();
  return {enabled:true,supportOnly:false};
 }
 // Sign-out removes the session: its devices stop at once, for orders and replies.
 async function dropSignedOut(){
  await pool.query(`with gone as (delete from ${D} d where not exists(select 1 from ${S}session s where s.id=d.session_id and s."userId"=d.user_id and s."expiresAt">now()) returning endpoint_hash,user_id)
   delete from ${S}support_push_devices x using gone where x.endpoint_hash=gone.endpoint_hash and x.owner_key='u:'||gone.user_id`);
 }
 // Replies follow the customer's own conversation once there is one. Nothing is
 // created in the operator's panel for a customer without a conversation.
 async function syncSupport(){
  await pool.query(`insert into ${S}support_push_devices as x(endpoint_hash,owner_key,thread_id,subscription_cipher,created_at)
   select d.endpoint_hash,'u:'||d.user_id,t.id,d.subscription_cipher,d.enabled_at from ${D} d
   join lateral (select id from ${S}support_threads where user_id=d.user_id order by (status<>'closed') desc,updated_at desc limit 1) t on true
   where not exists(select 1 from ${S}support_push_devices old where old.endpoint_hash=d.endpoint_hash and old.owner_key='u:'||d.user_id and old.thread_id=t.id)
   on conflict(endpoint_hash) do update set owner_key=excluded.owner_key,thread_id=excluded.thread_id,subscription_cipher=excluded.subscription_cipher,updated_at=now()`);
 }
 async function queue(){
  const {rows}=await pool.query(`select distinct o.id,o.order_code::text,o.product_id,o.product_title,o.plan_name,o.quantity,o.amount,o.currency,o.status,o.created_at,o.completed_at,
   to_jsonb(o)->>'payment_source' payment_source,(to_jsonb(o)->>'payment_confirmed')::boolean payment_confirmed,to_jsonb(o)->>'fulfillment_hold' fulfillment_hold,
   to_jsonb(o)->>'rejected_at' rejected_at,to_jsonb(o)->>'rejection_reason' rejection_reason,o.checkout_snapshot#-'{orderConsent}' checkout_snapshot,o.fulfillment_cancellation,l.user_id
   from (select user_id,min(enabled_at) since from ${D} group by user_id) d
   join ${S}community_order_owners l on l.user_id=d.user_id join public.payment_orders o on o.id=l.order_id
   where o.updated_at>greatest(d.since,now()-interval '1 day') or exists(select 1 from ${S}customer_order_deliveries x where x.order_id=o.id and x.delivered_at>greatest(d.since,now()-interval '1 day'))
   limit 500`);
  if(!rows.length)return;
  const records=await deliveryRecords(pool,rows.map(row=>row.id)),events=[];
  for(const order of rows){
   const event=orderPushEvent(order,records.filter(record=>record.order_id===order.id));
   if(event&&event.at>Date.now()-86400000)events.push({id:randomUUID(),key:event.kind+':'+order.id,order_id:order.id,order_code:order.order_code,kind:event.kind,at:new Date(event.at).toISOString(),user_id:order.user_id});
  }
  // One notice per event and device, and only for what happened after the switch.
  if(events.length)await pool.query(`insert into ${J}(id,event_key,endpoint_hash,user_id,order_id,order_code,kind)
   select gen_random_uuid(),e.key,d.endpoint_hash,e.user_id,e.order_id,e.order_code,e.kind
   from jsonb_to_recordset($1::jsonb) e(key text,order_id uuid,order_code text,kind text,at timestamptz,user_id text)
   join ${D} d on d.user_id=e.user_id and e.at>d.enabled_at on conflict(event_key,endpoint_hash) do nothing`,[JSON.stringify(events)]);
 }
 async function drain(){
  await ensureOrderPush(pool);
  if(!(await pool.query(`select 1 from ${D} limit 1`)).rowCount)return;
  await dropSignedOut();await syncSupport();await queue();
  await pool.query(`update ${J} set state='uncertain' where state='sending' and updated_at<now()-interval '2 minutes'`);
  for(let n=0;n<20;n++){
   const job=(await pool.query(`with pick as(select id from ${J} where state='queued' and next_at<=now() order by next_at for update skip locked limit 1)
    update ${J} j set state='sending',attempts=attempts+1,updated_at=now() from pick where j.id=pick.id returning j.*`)).rows[0];
   if(!job)return;
   const device=(await pool.query(`select d.subscription_cipher from ${D} d join ${S}session s on s.id=d.session_id and s."userId"=d.user_id and s."expiresAt">now()
    where d.endpoint_hash=$1 and d.user_id=$2`,[job.endpoint_hash,job.user_id])).rows[0];
   let next='skipped';
   if(device)try{
    const pair=await keys();
    await send(JSON.parse(security.decryptSecret(device.subscription_cipher)),JSON.stringify({kind:'order',id:job.id}),{TTL:86400,timeout:10000,vapidDetails:{subject:'https://mirpanel.com/elaqe',publicKey:pair.publicKey,privateKey:pair.privateKey}});
    next='sent';
   }catch(error){
    if([404,410].includes(error.statusCode)){next='expired';await pool.query(`delete from ${D} where endpoint_hash=$1`,[job.endpoint_hash]);await dropSupport(pool,job.endpoint_hash,job.user_id);}
    else next=[429,503].includes(error.statusCode)&&job.attempts<4?'queued':'uncertain';
   }
   await pool.query(`update ${J} set state=$2,updated_at=now(),next_at=now()+interval '5 minutes' where id=$1`,[job.id,next]);
  }
 }
 const wake=()=>running??=drain().catch(error=>console.warn('ORDER_PUSH_RETRY_PENDING',pushErrorCode(error))).finally(()=>{running=null;});
 return {handle,drain,wake,start(){if(!timer){timer=setInterval(wake,intervalMs);timer.unref?.();void wake();}},stop(){clearInterval(timer);timer=null;return running;}};
}
