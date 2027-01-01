import {subscriptionReminderEntries} from './subscriptions.mjs';
import {bakuDate,shiftCalendarDays} from '../payment-order-lifecycle.mjs';
const table='mirpanel_community.subscription_bell_events',initialized=new WeakMap(),refreshes=new Map();
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
async function ensure(pool){
 if(!initialized.has(pool))initialized.set(pool,pool.query(`create table if not exists ${table}(
 user_id text not null, source_id uuid not null, expires_on date not null, days int not null constraint subscription_bell_days_v2 check(days between 0 and 3),
 title text not null, event_at timestamptz not null, read_at timestamptz,
 primary key(user_id,source_id,expires_on,days));
 do $$begin if exists(select 1 from pg_constraint where conrelid='${table}'::regclass and conname='subscription_bell_events_days_check') then
 alter table ${table} drop constraint subscription_bell_events_days_check,add constraint subscription_bell_days_v2 check(days between 0 and 3);
 end if;end$$;
 alter table ${table} add column if not exists order_code text,add column if not exists image text;`).catch(e=>{initialized.delete(pool);throw e;}));
 return initialized.get(pool);
}
export function subscriptionBellSeeds(entries,today,now=Date.now()){
 return entries.flatMap(row=>{
  if(row.planStopped||!uuid.test(row.id||'')||row.estimated||!row.expiresOn||!row.startsOn||row.openRenewal?.paid)return [];
  const exact=typeof row.expiresAt==='string'&&Number.isFinite(Date.parse(row.expiresAt))?row.expiresAt:null;
  const ended=exact?Date.parse(exact)<=now:row.expiresOn<today;
  if(ended&&shiftCalendarDays(row.expiresOn,30)<today)return [];
  return (ended?[0]:[1]).flatMap(days=>{const date=days===0?(exact?row.expiresOn:shiftCalendarDays(row.expiresOn,1)):shiftCalendarDays(row.expiresOn,-days);return date<=today&&date>=row.startsOn?
   [{source_id:row.id,expires_on:row.expiresOn,days,title:String(row.title||'Abunəlik').slice(0,180),order_code:row.orderCode==null?null:String(row.orderCode).slice(0,40),image:String(row.image||'').slice(0,500)||null,event_at:days===0&&exact?exact:date+'T00:00:00+04:00'}]:[];});
 });
}
// Rows for 3 and 2 days stay in the table from earlier; they are neither shown nor counted.
function when(row,today){
 const gone=Math.round((Date.parse(today)-Date.parse(row.expires_on))/86400000);
 return row.days===0?(gone<1?'bu gün bitib':gone+' gün əvvəl bitib'):gone===0?'bu gün bitir':'sabah bitir';
}
export async function subscriptionBellItems(pool,user){
 await ensure(pool);const today=bakuDate(),key=user+':'+today;
 if(!refreshes.has(key)||Date.now()-refreshes.get(key)>60000){
  const seeds=subscriptionBellSeeds(await subscriptionReminderEntries(pool,[user],null,today,true),today);
  if(seeds.length)await pool.query(`insert into ${table}(user_id,source_id,expires_on,days,title,event_at,order_code,image)
   select $1,source_id,expires_on,days,title,event_at,order_code,image from jsonb_to_recordset($2::jsonb)
   as r(source_id uuid,expires_on date,days int,title text,event_at timestamptz,order_code text,image text)
   on conflict(user_id,source_id,expires_on,days) do update set order_code=excluded.order_code,image=excluded.image where ${table}.order_code is null`,[user,JSON.stringify(seeds)]);
  if(refreshes.size>1500)refreshes.delete(refreshes.keys().next().value);refreshes.set(key,Date.now());
 }
 const {rows}=await pool.query(`select source_id,expires_on::text,days,title,event_at,read_at,order_code,image,count(*) filter(where read_at is null) over() unread
  from ${table} where user_id=$1 and event_at>now()-interval '30 days' and (days=0 or days=1 and expires_on>=$2::date) order by event_at desc,source_id limit 50`,[user,today]);
 return {unread:Number(rows[0]?.unread||0),items:rows.map(r=>({messageId:'subscription:'+r.source_id+':'+r.expires_on+':'+r.days,
  createdAt:r.event_at,readAt:r.read_at,kind:r.days===0?'expired':'subscription',
  text:r.title,...(r.image?{image:r.image}:{}),product:(r.order_code?'Sifariş № '+r.order_code+' · ':'')+when(r,today),
  href:'/profil?tab=abuneliklerim&subscription='+encodeURIComponent(r.source_id)+(r.days===0?'&ended=1':'')}))};
}
export async function readSubscriptionBell(pool,user,id){
 const [,source,date,days,...extra]=String(id).split(':');
 if(extra.length||!uuid.test(source||'')||!/^\d{4}-\d{2}-\d{2}$/.test(date||'')||!['0','1','2','3'].includes(days))return;
 await ensure(pool);
 await pool.query(`update ${table} set read_at=coalesce(read_at,clock_timestamp()) where user_id=$1 and source_id=$2 and expires_on::text=$3 and days=$4`,[user,source,date,Number(days)]);
}
