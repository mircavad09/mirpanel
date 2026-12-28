import {bakuDate,safeCalendarDate} from '../payment-order-lifecycle.mjs';
import {subscriptionReminderEntries} from './subscriptions.mjs';
import {remindersOff} from './profile-settings.mjs';

const queue='mirpanel_community.customer_order_mail';
const prefix='subscription-reminder:';
const dueDays=new Set([5,3,2,1]);
// Netflix rooms have their own reminders (netflix-registry.mjs).
const isDue=(entry,today)=>!entry.planStopped&&(entry.productId!=='netflix'||entry.convertedMonthly)&&dueDays.has(entry.days)&&(!entry.startsOn||entry.startsOn<=today);
const keyFor=entry=>prefix+entry.id+':'+entry.expiresOn+':'+entry.days;
export const paidRenewalStatesSQL="('paid_waiting','awaiting_delivery','delivered')";
async function suppressPaidRenewals(db,entries){
 if(!entries.length||!(await db.query("select to_regclass('mirpanel_community.scheduled_renewals') present")).rows[0]?.present)return entries;
 const {rows}=await db.query(`select source_id,user_id,base_expires_on::text from mirpanel_community.scheduled_renewals
  where source_id=any($1::uuid[]) and state in ${paidRenewalStatesSQL}`,[entries.map(e=>e.id)]);
 const paid=new Set(rows.map(r=>r.user_id+':'+r.source_id+':'+r.base_expires_on));
 return entries.filter(e=>!paid.has(e.userId+':'+e.id+':'+e.expiresOn));
}

export async function queueSubscriptionReminders(pool,today=bakuDate()){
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
  const due=await suppressPaidRenewals(pool,entries.filter(entry=>isDue(entry,today)));
  if(due.length)await pool.query(`insert into ${queue}(event_key,order_id)
   select * from unnest($1::text[],$2::uuid[]) on conflict(event_key) do nothing`,
   [due.map(keyFor),due.map(entry=>entry.orderId)]);
  if(rows.length<100)return;
  after=rows.at(-1).id;
 }
}

export async function resolveSubscriptionReminder(pool,job,today=bakuDate()){
 const match=/^subscription-reminder:([0-9a-f-]{36}):(\d{4}-\d{2}-\d{2}):([1235])$/i.exec(job.event_key);
 if(!match||!safeCalendarDate(match[2]))return null;
 const [,source,expiresOn,days]=match;
 const {rows}=await pool.query(`select u.id,u.name,u.email from mirpanel_community.community_order_owners l
  join mirpanel_community."user" u on u.id=l.user_id where l.order_id=$1 and u."emailVerified" and u.email<>''`,[job.order_id]);
 if(!rows.length)return null;
 const entries=await subscriptionReminderEntries(pool,rows.map(row=>row.id),source,today);
 const [entry]=await suppressPaidRenewals(pool,entries.filter(item=>item.orderId===job.order_id&&item.expiresOn===expiresOn&&item.days===Number(days)&&isDue(item,today)));
 if(!entry)return null;
 // Checked again at sending time: a waiting mail stops as soon as it is switched off.
 if((await remindersOff(pool,[entry.userId])).has(entry.userId))return null;
 return {entry,account:rows.find(row=>row.id===entry.userId)};
}

export function isSubscriptionReminder(job){return job.event_key.startsWith(prefix);}
