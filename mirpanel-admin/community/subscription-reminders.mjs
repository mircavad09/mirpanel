import {bakuDate,safeCalendarDate} from '../payment-order-lifecycle.mjs';
import {subscriptionReminderEntries} from './subscriptions.mjs';
import {remindersOff} from './profile-settings.mjs';
import {ensureNoticePush,queueNoticePush} from './notice-push-store.mjs';

const queue='mirpanel_community.customer_order_mail';
const prefix='subscription-reminder:';
// One letter, one day before the end. What an older version queued for 5, 3 or 2 days is never sent.
const endsTomorrow=(entry,today)=>!entry.planStopped&&!entry.openRenewal?.paid&&entry.days===1&&(!entry.startsOn||entry.startsOn<=today);
// Netflix rooms have their own letters (netflix-registry.mjs).
const isDue=(entry,today)=>(entry.productId!=='netflix'||entry.convertedMonthly)&&endsTomorrow(entry,today);
const keyFor=entry=>prefix+entry.id+':'+entry.expiresOn+':'+entry.days;
export const paidRenewalStatesSQL="('paid_waiting','awaiting_delivery','delivered')";
async function suppressPaidRenewals(db,entries){
 if(!entries.length||!(await db.query("select to_regclass('mirpanel_community.scheduled_renewals') present")).rows[0]?.present)return entries;
 const {rows}=await db.query(`select source_id,user_id,base_expires_on::text from mirpanel_community.scheduled_renewals
  where source_id=any($1::uuid[]) and state in ${paidRenewalStatesSQL}`,[entries.map(e=>e.id)]);
 const paid=new Set(rows.map(r=>r.user_id+':'+r.source_id+':'+r.base_expires_on));
 return entries.filter(e=>!paid.has(e.userId+':'+e.id+':'+e.expiresOn));
}

// When each order was bought, and the other order of the same product that still runs (the one that ends last).
// An end date that is only calculated from the package, or an order of another customer, is never shown.
export async function reminderDetails(pool,entry,today=bakuDate(),entries=null){
 const own=(entries??await subscriptionReminderEntries(pool,[entry.userId],null,today)).filter(row=>row.userId===entry.userId);
 const other=own.filter(row=>row.productId===entry.productId&&row.orderId!==entry.orderId&&!row.planStopped&&!row.estimated&&safeCalendarDate(row.expiresOn)&&row.days>=0)
  .sort((a,b)=>b.expiresOn.localeCompare(a.expiresOn)||String(b.orderCode).localeCompare(String(a.orderCode)))[0];
 const bought=new Map((await pool.query(`select id,(created_at at time zone 'Asia/Baku')::date::text as bought from public.payment_orders where id=any($1::uuid[])`,
  [[entry.orderId,...(other?[other.orderId]:[])]])).rows.map(row=>[row.id,row.bought]));
 const date=row=>bought.get(row.orderId)||row.startsOn||null;
 return {boughtOn:date(entry),other:other?{orderCode:other.orderCode,boughtOn:date(other),expiresOn:other.expiresOn}:null};
}
// Phone notices leave after 10:00 in Baku, once per subscription, and only to devices switched on in the profile.
const daytime=at=>(at.getUTCHours()+4)%24>=10;
async function queuePushes(pool,entries){
 await ensureNoticePush(pool);
 for(const entry of entries){
  const ref={subscription:entry.id,orderId:entry.orderId,expiresOn:entry.expiresOn};
  await queueNoticePush(pool,{userId:entry.userId,key:'subscription-push:'+entry.id+':'+entry.expiresOn,kind:'reminder',orderCode:entry.orderCode,ref});
 }
}
// Asked again right before the notice leaves and once more before the phone shows it.
export async function dueReminderPush(pool,userId,ref,at=new Date()){
 const today=bakuDate(at);if(!daytime(at))return null;
 const entries=await subscriptionReminderEntries(pool,[userId],null,today);
 const [entry]=await suppressPaidRenewals(pool,entries.filter(row=>row.id===ref.subscription&&row.orderId===ref.orderId&&row.expiresOn===ref.expiresOn&&endsTomorrow(row,today)));
 if(!entry||(await remindersOff(pool,[userId])).has(userId))return null;
 return {...entry,...await reminderDetails(pool,entry,today,entries)};
}
export async function queueSubscriptionReminders(pool,today=bakuDate(),at=new Date()){
 let after=null;
 while(true){
  const {rows}=await pool.query(`select u.id from mirpanel_community."user" u
   where ($1::text is null or u.id>$1) and u."emailVerified" and u.email<>''
    and exists (select 1 from mirpanel_community.community_order_owners l where l.user_id=u.id)
   order by u.id limit 100`,[after]);
  if(!rows.length)return;
  // Customers who switched the reminder off get nothing queued.
  const off=await remindersOff(pool,rows.map(row=>row.id)),wanted=rows.map(row=>row.id).filter(id=>!off.has(id));
  const entries=wanted.length?await subscriptionReminderEntries(pool,wanted,null,today):[];
  const ending=await suppressPaidRenewals(pool,entries.filter(entry=>endsTomorrow(entry,today))),due=ending.filter(entry=>isDue(entry,today));
  if(due.length)await pool.query(`insert into ${queue}(event_key,order_id)
   select * from unnest($1::text[],$2::uuid[]) on conflict(event_key) do nothing`,
   [due.map(keyFor),due.map(entry=>entry.orderId)]);
  if(ending.length&&bakuDate(at)===today&&daytime(at))await queuePushes(pool,ending);
  if(rows.length<100)return;
  after=rows.at(-1).id;
 }
}

export async function resolveSubscriptionReminder(pool,job,today=bakuDate()){
 const match=/^subscription-reminder:([0-9a-f-]{36}):(\d{4}-\d{2}-\d{2}):(1)$/i.exec(job.event_key);
 if(!match||!safeCalendarDate(match[2]))return null;
 const [,source,expiresOn,days]=match;
 const {rows}=await pool.query(`select u.id,u.name,u.email from mirpanel_community.community_order_owners l
  join mirpanel_community."user" u on u.id=l.user_id where l.order_id=$1 and u."emailVerified" and u.email<>''`,[job.order_id]);
 if(!rows.length)return null;
 const entries=await subscriptionReminderEntries(pool,rows.map(row=>row.id),null,today);
 const [entry]=await suppressPaidRenewals(pool,entries.filter(item=>item.id===source&&item.orderId===job.order_id&&item.expiresOn===expiresOn&&item.days===Number(days)&&isDue(item,today)));
 if(!entry)return null;
 // Checked again at sending time: a waiting mail stops as soon as it is switched off.
 if((await remindersOff(pool,[entry.userId])).has(entry.userId))return null;
 return {entry,...await reminderDetails(pool,entry,today,entries),account:rows.find(row=>row.id===entry.userId)};
}

export function isSubscriptionReminder(job){return job.event_key.startsWith(prefix);}
