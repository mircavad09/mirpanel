import {subscriptionReminderEntries} from './subscriptions.mjs';
import {bakuDate,shiftCalendarDays} from '../payment-order-lifecycle.mjs';
const table='mirpanel_community.subscription_bell_events',initialized=new WeakMap(),refreshes=new Map();
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
async function ensure(pool){
 if(!initialized.has(pool))initialized.set(pool,pool.query(`create table if not exists ${table}(
 user_id text not null, source_id uuid not null, expires_on date not null, days int not null check(days between 1 and 3),
 title text not null, event_at timestamptz not null, read_at timestamptz,
 primary key(user_id,source_id,expires_on,days));`).catch(e=>{initialized.delete(pool);throw e;}));
 return initialized.get(pool);
}
export function subscriptionBellSeeds(entries,today){
 return entries.flatMap(row=>{
  if(!uuid.test(row.id||'')||row.estimated||!row.expiresOn||!row.startsOn||row.expiresOn<=today||row.openRenewal?.paid)return [];
  return [3,2,1].flatMap(days=>{const date=shiftCalendarDays(row.expiresOn,-days);return date<=today&&date>=row.startsOn?
   [{source_id:row.id,expires_on:row.expiresOn,days,title:String(row.title||'Abunəlik').slice(0,180),event_at:date+'T00:00:00+04:00'}]:[];});
 });
}
export async function subscriptionBellItems(pool,user){
 await ensure(pool);const today=bakuDate(),key=user+':'+today;
 if(!refreshes.has(key)||Date.now()-refreshes.get(key)>60000){
  const seeds=subscriptionBellSeeds(await subscriptionReminderEntries(pool,[user],null,today,true),today);
  if(seeds.length)await pool.query(`insert into ${table}(user_id,source_id,expires_on,days,title,event_at)
   select $1,source_id,expires_on,days,title,event_at from jsonb_to_recordset($2::jsonb)
   as r(source_id uuid,expires_on date,days int,title text,event_at timestamptz) on conflict do nothing`,[user,JSON.stringify(seeds)]);
  if(refreshes.size>1500)refreshes.delete(refreshes.keys().next().value);refreshes.set(key,Date.now());
 }
 const {rows}=await pool.query(`select source_id,expires_on::text,days,title,event_at,read_at,count(*) filter(where read_at is null) over() unread
  from ${table} where user_id=$1 order by event_at desc,source_id limit 50`,[user]);
 return {unread:Number(rows[0]?.unread||0),items:rows.map(r=>({messageId:'subscription:'+r.source_id+':'+r.expires_on+':'+r.days,
  createdAt:r.event_at,readAt:r.read_at,product:r.title,text:'Müddətin bitməsinə '+r.days+' gün qalıb',
  href:'/profil?tab=abuneliklerim&subscription='+encodeURIComponent(r.source_id)}))};
}
export async function readSubscriptionBell(pool,user,id){
 const [,source,date,days,...extra]=String(id).split(':');
 if(extra.length||!uuid.test(source||'')||!/^\d{4}-\d{2}-\d{2}$/.test(date||'')||!['1','2','3'].includes(days))return;
 await ensure(pool);
 await pool.query(`update ${table} set read_at=coalesce(read_at,clock_timestamp()) where user_id=$1 and source_id=$2 and expires_on::text=$3 and days=$4`,[user,source,date,Number(days)]);
}
