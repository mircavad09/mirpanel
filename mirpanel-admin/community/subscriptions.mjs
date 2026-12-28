import {renewalDueAt,renewedSubscriptionTerm} from './renewal-contract.mjs';
import {exactExpiry} from './renewal-timing.mjs';
import {readyDeliverySnapshot} from './ready-stock-availability.mjs';
import {bakuDate,safeCalendarDate,shiftCalendarDays,addCalendarMonthsMinusDay,structuredDurationMonths} from '../payment-order-lifecycle.mjs';
import {parseMoneyCents,planKey} from '../payment-profit.mjs';
import {userPriceSignature} from './user-price-key.mjs';
import {inventoryAvailability} from '../../inventory-availability.mjs';
import {draftUuid} from '../cart-drafts.mjs';
import {readyAssignmentSubscriptions} from './ready-stock-management.mjs';
import {legacySubscriptions,presentLegacySubscription} from './netflix-room-legacy.mjs';
import {productSeoSlug} from '../product-pages.mjs';
import {netflixAppleRenewal} from './netflix-apple-renewal.mjs';
import {subscriptionExpired} from './subscription-expiry.mjs';

const R='mirpanel_community.subscription_renewals';
// The customer left this bank attempt; it is no longer an open renewal.
const closedAttempt=o=>`coalesce(${o}.payment_confirmed is not true and ${o}.checkout_snapshot->'epointPayment'->>'abandonReason'='customer_closed',false)`;
const fail=(status,message)=>Object.assign(Error(message),{status});
const whole=(value,max)=>Number.isInteger(Number(value))&&Number(value)>=1&&Number(value)<=max?Number(value):null;
const same=(a,b)=>String(a??'').normalize('NFC').trim().toLocaleLowerCase('az')===String(b??'').normalize('NFC').trim().toLocaleLowerCase('az');
const dayDiff=(start,end)=>Math.round((Date.parse(end)-Date.parse(start))/86400000);
const legacyOrder=code=>/^LEG[a-f0-9]{32}$/i.test(code);
const detachedRoom=()=>Object.assign(fail(409,'Bu otaq artıq abunəliyə bağlı deyil. Netflix Şəxsi paketini yenidən alın.'),{code:'NETFLIX_ROOM_DETACHED'});

async function netflixAssignments(pool,user,entries){
 const ids=entries.filter(x=>x.productId==='netflix').map(x=>x.id);
 if(!ids.length)return new Map();
 const {rows:[schema]}=await pool.query(`select to_regclass('mirpanel_community.netflix_room_units') units,
  to_regclass('mirpanel_community.netflix_room_assignment_history') history`);
 if(!schema.units)return new Map();
 const {rows}=await pool.query(`
  with sources as (
   select unnest($1::uuid[]) id
  ), deliveries as (
   select d.id,s.id source_id
   from sources s
   join mirpanel_community.community_order_owners ow on ow.user_id=$2
   join public.payment_orders o on o.id=ow.order_id
   join mirpanel_community.customer_order_deliveries d on d.order_id=o.id
   where o.payment_confirmed and to_jsonb(o)->>'fulfillment_cancellation' is null
    and o.status not in ('cancelled','canceled','rejected','expired','failed','refunded','returned')
    and o.checkout_snapshot->'items'->d.line_index->>'restockHistoricalSourceId'=s.id::text
   union
   select id,id from sources
  ), current_rooms as (
   select d.source_id,r.id room_id,to_jsonb(r)->>'deleted_at' is not null closed
   from deliveries d join mirpanel_community.netflix_room_units r on r.delivery_id=d.id
   union
   select s.id,r.id,to_jsonb(r)->>'deleted_at' is not null
   from sources s join mirpanel_community.netflix_room_units r on to_jsonb(r)->>'legacy_assignment_id'=s.id::text
  ), previous_rooms as (
   ${schema.history?`select distinct d.source_id from deliveries d
    join mirpanel_community.netflix_room_assignment_history h on h.delivery_id=d.id`:'select id source_id from sources where false'}
  )
  select s.id,coalesce(array_agg(distinct r.room_id) filter(where not r.closed), '{}') rooms,
   bool_or(r.closed) is true or p.source_id is not null detached
  from sources s left join current_rooms r on r.source_id=s.id
  left join previous_rooms p on p.source_id=s.id group by s.id,p.source_id
 `,[ids,user]);
 return new Map(rows.map(r=>[r.id,r]));
}
function netflixRoomState(entry,assignments){
 const state=assignments.get(entry.id);
 if(state?.rooms.length===1)return {roomId:state.rooms[0],detached:false};
 return {roomId:null,detached:!!(state?.detached||state?.rooms.length||entry.roomStock||legacyOrder(entry.orderCode))};
}
export function subscriptionPeriod(plan){
 const days=whole(plan?.durationDays??plan?.days,3650);
 if(days)return {unit:'days',count:days};
 // Older order snapshots sometimes stored a day count in durationMonths.
 const match=String(plan?.label??plan?.name??'').trim().match(/^(\d{1,3})\s*(?:günlük|gün)(?=$|\s*[(·–—-])/iu);
 if(match&&whole(match[1],3650))return {unit:'days',count:Number(match[1])};
 const months=structuredDurationMonths(plan);
 return months?{unit:'months',count:months}:null;
}
function expiration(start,period){
 if(!start||!period)return null;
 return (period.unit==='days'?shiftCalendarDays(start,period.count):addCalendarMonthsMinusDay(start,period.count))||null;
}
function savedUnitCents(line,total=null,quantity=1){
 const cents=line?.unitCents;
 if(cents!=null&&/^\d+$/.test(String(cents))&&Number.isSafeInteger(Number(cents)))return Number(cents);
 try{
  const unit=parseMoneyCents(line?.unitPrice);
  if(unit!==null)return unit;
  const sum=parseMoneyCents(total);
  const count=whole(quantity,Number.MAX_SAFE_INTEGER);
  return sum!==null&&count&&sum%count===0?sum/count:null;
 }catch{return null;}
}
async function readBases(pool,users,source=null,today=bakuDate(),history=false){
 const rows=(await pool.query(`
  select l.user_id,o.id as order_id,o.order_code,o.product_id,o.product_title,o.plan_name,o.checkout_snapshot,o.amount::text,o.currency,o.quantity,
   o.service_expires_on::text, to_jsonb(o)->'plan_stop_snapshot' as plan_stop, o.duration_months,o.completed_at,d.line_index,d.delivered_at,
   coalesce(to_jsonb(d)->>'service_expires_at',to_jsonb(o)->>'service_expires_at') exact_expiry,
   case when d.quantity>1 then md5(d.id::text||':'||unit.n)::uuid else coalesce(d.id,o.id) end as id,
   unit.n+coalesce((select sum(prior.quantity)::int from mirpanel_community.customer_order_deliveries prior
    where prior.order_id=d.order_id and prior.line_index=d.line_index and (prior.delivered_at,prior.id)<(d.delivered_at,d.id)),0) as unit
  from mirpanel_community.community_order_owners l join public.payment_orders o on o.id=l.order_id
  left join mirpanel_community.customer_order_deliveries d on d.order_id=o.id
  cross join lateral generate_series(1,coalesce(d.quantity,1)) as unit(n)
  where l.user_id=any($1::text[]) and (o.payment_confirmed or o.status in ('approved','completed'))
   and o.status not in ('rejected','cancelled','expired')
   and (d.id is not null or (o.status='completed' and o.service_expires_on is not null and coalesce(o.quantity,1)=1))
   and ($2::uuid is null or case when d.quantity>1 then md5(d.id::text||':'||unit.n)::uuid else coalesce(d.id,o.id) end=$2)
   and ($3::boolean or not exists(select 1 from ${R} r where r.order_id=o.id and r.line_index=coalesce(d.line_index,0)))
 `,[users,source,history])).rows;
 const entries=rows.flatMap(r=>{
  const items=r.checkout_snapshot?.items;
  const line=Array.isArray(items)?items[r.line_index??0]:null;
  if(Array.isArray(items)&&!line||line?.renewalKind==='existing')return [];
  const productId=line?.productId??r.product_id;
  if(!productId||productId==='__cart__')return [];
  const label=line?.planName??r.plan_name;
  const saved=line??r.checkout_snapshot;
  const period=subscriptionPeriod({
   durationDays:saved?.durationDays,durationMonths:saved?.durationMonths??r.duration_months,label
  });
  const startsOn=(r.delivered_at||r.completed_at)?bakuDate(r.delivered_at||r.completed_at):null;
  const stored=(!items||items.length===1)&&Number(line?.quantity??1)===1?safeCalendarDate(r.service_expires_on):'';
  const lastPurchaseCents=r.currency==='AZN'?savedUnitCents(line??r.checkout_snapshot,line&&items.length!==1?null:r.amount,line?.quantity??r.quantity??1):null;
  const expiresOn=stored||expiration(startsOn,period),explicitAt=r.exact_expiry||saved?.serviceExpiresAt;
  const deliveredAt=r.delivered_at?.toISOString?.()||r.delivered_at;
  const conversion=r.plan_stop?.kind==='netflix_monthly_conversion';
  const stop=conversion&&Number(r.line_index??0)!==r.plan_stop.index?null:r.plan_stop;
  const timing=stop?.cutoffAt?{at:stop.cutoffAt,source:'plan-stop'}:exactExpiry({expiresOn,explicitAt,deliveredAt,period});
  // The ordinary Netflix calendar rule stores the last covered day, while
  // the full paid interval from delivery ends on the following date.
  const netflixDueAt=productId==='netflix'&&(timing.at||!explicitAt&&deliveredAt&&period?.unit==='months'&&
   expiresOn===expiration(bakuDate(deliveredAt),period)&&
   exactExpiry({expiresOn:shiftCalendarDays(expiresOn,1),deliveredAt,period}).at)||null;
  return [{id:r.id,userId:r.user_id,orderId:r.order_id,orderCode:String(r.order_code),sourceLine:(r.line_index??0)+1,sourceUnit:r.unit,productId,title:line?.title??r.product_title,plan:label,
   roomStock:saved?.roomStock===true,image:line?.image??r.checkout_snapshot?.image??'',planKey:line?.sourcePlanKey??r.checkout_snapshot?.sourcePlanKey??null,lastPurchaseCents,
   expiresOn:stop?.expiresOn??expiresOn,planStopped:!!stop?.cutoffAt&&!conversion,convertedMonthly:!!stop?.cutoffAt&&conversion,expiresAt:timing.at,netflixDueAt:stop?.cutoffAt??netflixDueAt,expiryTimeSource:timing.source,estimated:!stored&&!!period&&!!startsOn,startsOn}];
 });
 entries.push(...await legacySubscriptions(pool,users,source),...await readyAssignmentSubscriptions(pool,users,source));
 if(!entries.length)return entries;
 const events=(await pool.query(`
  select r.user_id,r.source_id,r.base_expires_on::text,r.expires_on::text,
   (o.checkout_snapshot->'items'->r.line_index) as plan, g.state,g.expires_at,o.status,o.payment_confirmed,
   g.created_at,r.checkout_id,o.order_code,case when g.mode='epoint' then g.input->>'epointMethod' end method,
   ${closedAttempt('o')} closed
  from ${R} r join mirpanel_community.shop_checkouts g on g.id=r.checkout_id
  left join public.payment_orders o on o.id=coalesce(r.order_id,g.order_id)
  where r.user_id=any($1::text[]) and r.source_id=any($2::uuid[])
  order by g.created_at desc
 `,[users,entries.map(x=>x.id)])).rows;
 const netflixSources=new Set(entries.filter(x=>x.productId==='netflix').map(x=>x.userId+':'+x.id));
 const bankRenewals=events.filter(e=>e.method&&e.state==='submitted'&&netflixSources.has(e.user_id+':'+e.source_id));
 if(bankRenewals.length){
  const {rows}=await pool.query(`select p.id purchase_id,p.user_id,p.paid_at bank_paid_at,
   q.id bank_request_id,q.state bank_state,q.result_status bank_result,q.candidate_transaction bank_transaction
   from mirpanel_community.epoint_purchases p left join mirpanel_community.epoint_checkout_requests q
   on q.id=p.id and q.user_id=p.user_id and q.purpose='purchase'
   where p.id=any($1::uuid[]) and p.user_id=any($2::text[])`,[[...new Set(bankRenewals.map(e=>e.checkout_id))],users]);
  const evidence=new Map(rows.map(x=>[x.user_id+':'+x.purchase_id,x]));
  for(const e of bankRenewals)Object.assign(e,evidence.get(e.user_id+':'+e.checkout_id));
 }
 const purchases=(await pool.query(`select l.snapshot->>'previousSubscriptionId' source_id,${closedAttempt('o')} closed,g.id checkout_id,g.mode,g.state,g.expires_at,o.order_code,o.status,o.payment_confirmed,
  o.checkout_snapshot->'epointPayment'->>'providerStatus' provider_status,
  case when l.snapshot->'netflixPurchase'->>'dueAt' is not null then
   coalesce((select item->>'renewalDueAt' from jsonb_array_elements(coalesce(o.checkout_snapshot->'items','[]'::jsonb)) item
    where item->>'lineId'=l.snapshot->>'lineId' limit 1),'review') end due_at,
  to_jsonb(o)->'fulfillment_cancellation' fulfillment_cancellation,
  exists(select 1 from mirpanel_community.customer_order_deliveries d where d.order_id=o.id) delivered
  from mirpanel_community.shop_lines l join mirpanel_community.shop_checkouts g on g.id=l.checkout_id left join public.payment_orders o on o.id=g.order_id
  where g.user_id=any($1::text[]) and l.snapshot->>'previousSubscriptionId'=any($2::text[]) order by g.created_at desc`,[users,entries.map(x=>x.id)])).rows;
 const bySource=new Map();
 for(const event of events){
  const key=event.user_id+':'+event.source_id;
  if(!bySource.has(key))bySource.set(key,[]);
  bySource.get(key).push(event);
 }
 return entries.map(entry=>{
  if(entry.planStopped){entry.days=dayDiff(today,entry.expiresOn);return entry;}
  const attempts=bySource.get(entry.userId+':'+entry.id)||[];
  const applied=attempts.filter(e=>e.expires_on&&!['cancelled','rejected','expired'].includes(e.status)).sort((a,b)=>b.expires_on.localeCompare(a.expires_on))[0];
  if(applied&&(!history||applied.plan?.renewalKind==='existing')){
   entry.expiresOn=applied.expires_on;entry.expiresAt=null;entry.netflixDueAt=null;entry.expiryTimeSource='renewed-date-only';entry.estimated=false;
   if(applied.plan){entry.convertedMonthly=false;entry.plan=applied.plan.planName??entry.plan;entry.planKey=applied.plan.sourcePlanKey??null;entry.lastPurchaseCents=savedUnitCents(applied.plan);}
  }
  const current=attempts.filter(e=>e.base_expires_on===entry.expiresOn&&!e.expires_on);
  const expired=subscriptionExpired({expiresOn:entry.expiresOn,expiresAt:entry.netflixDueAt||entry.expiresAt});
  const recovery=e=>netflixAppleRenewal(entry.productId,e,{expired});
  const pending=(expired&&current.find(e=>recovery(e)==='paid'))||current.find(e=>!e.closed&&(recovery(e)?recovery(e)!=='retry':e.state==='reserved'&&Date.parse(e.expires_at)>Date.now()||e.state==='submitted'&&!['cancelled','rejected','expired'].includes(e.status)));
  const failed=current.find(e=>e.closed||['cancelled','rejected','expired'].includes(e.status)||e.state==='cancelled'||e.state==='expired'||e.state==='reserved'&&Date.parse(e.expires_at)<=Date.now());
  const settled=pending&&(recovery(pending)?recovery(pending)==='paid':pending.payment_confirmed||['approved','completed'].includes(pending.status));
  const latestBank=pending?recovery(pending)&&pending:current.find(e=>recovery(e)==='retry');
  if(latestBank){
   const state=recovery(latestBank);
   if(latestBank.method==='apple-pay')entry.appleRenewalPayment={id:latestBank.checkout_id,state};
   if(expired&&state==='pending')entry.expiredRenewalPaymentId=latestBank.checkout_id;
  }
  if(pending)entry.openRenewal={id:pending.checkout_id,orderCode:pending.order_code,paid:!!settled,...(!settled&&pending.method&&pending.state==='submitted'?{unpaidAttempt:true}:{})};
  entry.renewalStatus=pending?(pending.state==='reserved'?'reserved':settled?entry.expiresAt&&Date.parse(entry.expiresAt)<=Date.now()?'preparing':'renewal_waiting':'pending'):history&&applied&&applied.plan?.renewalKind!=='existing'?'renewed':failed||latestBank?'failed':null;
  const purchase=purchases.find(p=>p.source_id===entry.id&&!p.closed&&!p.fulfillment_cancellation&&
   (p.state==='reserved'&&Date.parse(p.expires_at)>Date.now()||p.state==='submitted'&&
    !['cancelled','rejected','expired'].includes(p.status)&&(p.payment_confirmed||!['failed','error','returned'].includes(p.provider_status))));
  if(purchase?.payment_confirmed||purchase&&!pending){
   entry.openRenewal={id:purchase.checkout_id,orderCode:purchase.order_code,paid:!!purchase.payment_confirmed,...(!purchase.payment_confirmed&&purchase.mode==='epoint'&&purchase.state==='submitted'?{unpaidAttempt:true}:{})};
   entry.renewalStatus=purchase.delivered?'renewed':purchase.payment_confirmed?
    (purchase.due_at==='review'||purchase.due_at&&Date.parse(purchase.due_at)>Date.now()?'renewal_waiting':'preparing'):
    purchase.state==='reserved'?'reserved':'pending';
   if(!purchase.payment_confirmed&&purchase.state==='submitted'&&purchase.mode==='epoint')entry.expiredRenewalPaymentId=purchase.checkout_id;
  }
  entry.days=entry.expiresOn?dayDiff(today,entry.expiresOn):null;
  entry.progress=entry.startsOn&&entry.days!==null?Math.min(100,Math.max(0,(entry.days+1)*100/Math.max(1,dayDiff(entry.startsOn,entry.expiresOn)+1))):null;
  return entry;
 });
}
async function bases(pool,user,source=null,history=false){
 return (await readBases(pool,[user],source,bakuDate(),history)).map(({userId,orderId,...entry})=>entry);
}
export async function assertNetflixRenewalRoom(pool,user,id){
 const x=(await bases(pool,user,id,true))[0];
 if(!x||x.productId!=='netflix'||netflixRoomState(x,await netflixAssignments(pool,user,[x])).detached)throw detachedRoom();
}

// The reminder worker uses the same saved dates, duration fallback and
// fulfilled renewals as the profile, without loading prices or inventory.
export const subscriptionReminderEntries=readBases;

// Existing subscription terms, without storefront/catalog pricing.
export async function supportSubscriptionTerms(pool,user){
 const installed=(await pool.query("select to_regclass('mirpanel_community.subscription_renewals') is not null ok")).rows[0]?.ok;
 if(!installed)return [];
 const entries=await readBases(pool,[user],null,bakuDate(),true);
 if(!entries.length)return entries;
 const scheduled=await scheduledTerms(pool,user,entries);
 for(const entry of entries){
  const renewal=scheduled.find(r=>r.source_id===entry.id);
  applyDeliveredTerm(entry,renewal);
 }
 return entries;
}
// The remaining days of one order's delivered units, from the same entries the
// customer sees in Abunəliklərim. A period that is not exactly known (extended,
// stopped, converted, expired or without an end date) is never guessed.
export async function orderSubscriptionTerms(pool,user,orderId){
 return (await supportSubscriptionTerms(pool,user)).flatMap(entry=>{
  const exact=entry.expiryTimeSource!=='renewed-date-only'&&entry.renewalStatus!=='renewed'&&entry.expired===undefined&&
   !entry.planStopped&&!entry.convertedMonthly&&entry.startsOn&&entry.expiresOn&&entry.days!==null;
  if(entry.orderId!==orderId||!entry.sourceLine||!entry.sourceUnit||!exact||
   subscriptionExpired({expiresOn:entry.expiresOn,expiresAt:entry.netflixDueAt||entry.expiresAt}))return [];
  const totalDays=dayDiff(entry.startsOn,entry.expiresOn),remainingDays=Math.max(0,entry.days);
  return totalDays>0&&remainingDays<=totalDays?[{index:entry.sourceLine-1,ordinal:entry.sourceUnit-1,remainingDays,totalDays}]:[];
 });
}
export async function verifyRenewal(pool,user,id,productId,expected,{existing=false,lock=false}={}){
 if(!user||!draftUuid(id))throw fail(404,'Abunəlik tapılmadı.');
 if(lock&&productId==='netflix')await pool.query('select pg_advisory_xact_lock(714025001)');
 if(lock)await pool.query('select pg_advisory_xact_lock(hashtextextended($1,0))',['renew-existing:'+user+':'+id]);
 const x=(await bases(pool,user,id))[0];
 if(!x||x.productId!==productId)throw fail(404,'Abunəlik tapılmadı.');
 if(x.planStopped)throw fail(409,'Plan dayandırılıb.');
 let roomId=null;
 if(productId==='netflix'){
  const state=netflixRoomState(x,await netflixAssignments(pool,user,[x]));
  if(state.detached)throw detachedRoom();
  if(existing)roomId=state.roomId;
 }
 if(x.days===null||!existing&&x.days<0||expected&&x.expiresOn!==expected)throw fail(409,'Abunəliyin müddəti dəyişib. Siyahını yeniləyin.');
 if((await pool.query("select to_regclass('mirpanel_community.scheduled_renewals') present")).rows[0].present&&(await pool.query("select 1 from mirpanel_community.scheduled_renewals where source_id=$1 and (state in ('paid_waiting','awaiting_delivery','authorized','needs_funds','blocked') or base_expires_on=$2 and state<>'cancelled')",[id,x.expiresOn])).rowCount)throw fail(409,'Bu abunə üçün yeniləmə artıq ödənilib.');
 if(['preparing','renewal_waiting','pending','reserved'].includes(x.renewalStatus))throw fail(409,'Bu abunəlik üçün yeniləmə artıq davam edir.');
 return {...(roomId?{roomId}:{}),id:x.id,expiresOn:x.expiresOn,orderCode:x.orderCode,sourceLine:x.sourceLine,sourceUnit:x.sourceUnit,...(existing?{kind:'existing',dueAt:renewalDueAt(x.expiresAt),timingVersion:1,timeSource:x.expiryTimeSource||'date-only-expiry'}:{})};
}
// Optional current sales information must never hold saved service history hostage.
const optionalSource=(read,timeoutMs)=>new Promise(resolve=>{
 let done=false;const finish=value=>{if(done)return;done=true;clearTimeout(timer);resolve(value);};
 const timer=setTimeout(()=>finish(null),timeoutMs);
 Promise.resolve().then(read).then(finish,()=>finish(null));
});
export async function subscriptionSources(catalog,snapshot,timeoutMs=4000){
 const [data,stock]=await Promise.all([optionalSource(catalog,timeoutMs),optionalSource(snapshot,timeoutMs)]);
 return {data,stock};
}
async function scheduledTerms(pool,user,visible){
 return (await pool.query("select to_regclass('mirpanel_community.scheduled_renewals') present")).rows[0].present?
  (await pool.query(`select source_id,state,method,base_expires_on::text,expires_at,delivered_at,
   (due_at at time zone 'Asia/Baku')::date::text planned_starts_on,
   ((due_at at time zone 'Asia/Baku')+case when period_unit='days' then make_interval(days=>period_count)
    else make_interval(months=>period_count) end-interval '1 day')::date::text planned_ends_on
   from mirpanel_community.scheduled_renewals where user_id=$1 and source_id=any($2::uuid[])
   and state<>'cancelled' order by created_at desc`,[user,visible.map(x=>x.id)])).rows:[];
}
function applyDeliveredTerm(entry,renewal){
 if(!renewal||!['paid_waiting','awaiting_delivery','delivered'].includes(renewal.state))return null;
 const term=renewedSubscriptionTerm(entry,renewal);
 if(renewal.state==='delivered'&&renewal.method!=='new_account'&&term.expiresOn&&renewal.expires_at){
  Object.assign(entry,term,{expired:Date.parse(renewal.expires_at)<=Date.now()});
 }
 return term;
}
export async function customerSubscriptions(pool,user,catalog,snapshot,sources=null){
 const visible=await bases(pool,user,null,true);
 if(!visible.length)return {accountId:user,subscriptions:[]};
 const scheduled=await scheduledTerms(pool,user,visible);
 // Expiry data remains useful if catalog or inventory is temporarily unavailable.
 const [{data,stock},special]=await Promise.all([
  sources||subscriptionSources(catalog,snapshot),
  sources?.light?null:pool.query('select product_id,plan_key,plan_signature,cents from mirpanel_community.user_special_prices where user_id=$1 and exists(select 1 from mirpanel_community.user_controls_release where id and enabled) and exists(select 1 from mirpanel_community.user_seller_settings where user_id=$1 and enabled)',[user]).catch(()=>null)
 ]);
 const products=new Map((data?.products||[]).map(p=>[p.id,p])),inventory=new Map((stock||[]).map(r=>[r.productId,r]));
 for(const x of visible)if(x.legacy)presentLegacySubscription(x,products.get('netflix'));
 const prices=new Map((special?.rows||[]).map(p=>[JSON.stringify([p.product_id,p.plan_key,p.plan_signature]),Number(p.cents)]));
 const instant=data&&!sources?.light?await readyDeliverySnapshot(pool,data).catch(()=>new Map()):new Map();
 const options=new Map();
 for(const x of visible){
  const p=products.get(x.productId);
  if(!options.has(x.productId)){
   const availability=p&&stock&&special&&inventoryAvailability(p,inventory.get(p.id));
   options.set(x.productId,availability?(p.plans||[]).flatMap((plan,index)=>{
    // A future renewal may wait for replenishment; today's ready-stock count is
    // not a reason to hide an otherwise active term package.
    if(p.active===false||availability.salesDisabled||!availability.plans[index]?.active)return [];
    let price;try{price=parseMoneyCents(plan.price,{allowEmpty:false});}catch{return [];}
    const key=planKey(plan,index),cents=prices.get(JSON.stringify([p.id,key,userPriceSignature(plan)]))??price;
    if(cents<=0)return [];
    const period=subscriptionPeriod(plan);
    const supply=availability.plans[index],ready=instant.get(p.id)?.[index];let oldCents=null;try{oldCents=parseMoneyCents(plan.regularPrice);}catch{}
    return [{index,key,label:plan.label||plan.name||(plan.months?plan.months+' aylıq':'Plan'),cents,oldCents:oldCents>cents?oldCents:null,bestValue:plan.bestValue===true,instant:ready?.automatic===true&&ready.ready>0&&supply.canOrder,available:supply.available,canOrder:supply.canOrder,canRenew:!!period,...(p.id==='netflix'&&period?.unit==='months'?{renewalMonths:period.count}:{})}];
   }):[]);
  }
  x.optionsUnavailable=!data||!stock||!special;x.options=options.get(x.productId);x.currentTitle=p?.title||x.title;x.currentImage=p?.image||x.image||'';x.image||=p?.image||'';
  const exact=x.options.filter(a=>a.canRenew&&same(a.label,x.plan));
  const stable=x.planKey!=null&&!/^\d+$/.test(String(x.planKey));
  const matched=x.convertedMonthly?x.options.find(a=>a.canRenew&&a.renewalMonths===1):stable?x.options.find(a=>a.canRenew&&a.key===String(x.planKey)):exact.find(a=>a.key===String(x.planKey))||(exact.length===1?exact[0]:null);
  if(x.convertedMonthly){x.planKey=matched?.key??null;}
  x.renewalCents=matched?.cents??null;
  x.expired=x.accessEnded===true||subscriptionExpired({expiresOn:x.expiresOn,expiresAt:x.netflixDueAt||x.expiresAt});
  if(!x.expired&&x.netflixDueAt&&x.days<0)x.days=0;
  if(x.expired)x.days=0;
  x.renewUrl=p?.active!==false&&x.options.some(o=>o.canRenew)?'/mehsul/'+encodeURIComponent(productSeoSlug(p)||p.id):null;
  x.renewalUnavailable=x.renewUrl?null:data&&stock&&special?'Məhsulun satışı hazırda bağlıdır.':'Satış məlumatı hazırda alınmır. Yenidən yoxlayın.';
  const renewal=scheduled.find(r=>r.source_id===x.id);if(renewal){x.renewalBlocked=true;x.renewalMessage=({paid_waiting:'Ödənilib — yenilənmə gözlənilir',awaiting_delivery:'Ödənilib — təhvil gözlənilir',delivered:'Yenilənib',needs_funds:'Yenilənmə qeydə alınıb — balans çatmır',blocked:'Yenilənmə yoxlanılır',authorized:'Yenilənmə planlaşdırılıb'})[renewal.state]||'Yenilənmə qeydə alınıb';}
  const term=applyDeliveredTerm(x,renewal);
  if(term){
   x.paidRenewal={method:renewal.method,state:renewal.state,...term,expiresAt:renewal.state==='delivered'?renewal.expires_at:null,
    ...(renewal.state==='paid_waiting'?{plannedStartsOn:renewal.planned_starts_on,plannedEndsOn:renewal.planned_ends_on}:{})};
  }
 }
 return {accountId:user,subscriptions:visible.sort((a,b)=>Number(a.expired)-Number(b.expired)||(a.expired?String(b.expiresOn).localeCompare(String(a.expiresOn)):(a.days??Infinity)-(b.days??Infinity))||a.title.localeCompare(b.title,'az'))};
}
export async function reserveRenewals(c,user,checkout,items){
 for(const [line,item] of items.entries())if(item.renewal){
  const {id,expiresOn,period}=item.renewal;
  await c.query(`insert into ${R}(checkout_id,source_id,user_id,line_index,base_expires_on,period_unit,period_count) values($1,$2,$3,$4,$5,$6,$7)`,[checkout,id,user,line,expiresOn,period.unit,period.count]);
 }
}
export async function linkRenewals(c,checkout,order){await c.query(`update ${R} set order_id=$2 where checkout_id=$1`,[checkout,order]);}

export async function verifySubscriptionPurchase(c,user,id,productId,expected,{lock=false,allowPending=false,previousPayment=null}={}){
 if(!user||!draftUuid(id))throw fail(404,'Abunəlik tapılmadı.');
 if(lock)await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))',['subscription-purchase:'+user+':'+id]);
 const x=(await bases(c,user,id,true))[0];
 if(!x||x.productId!==productId)throw fail(404,'Abunəlik tapılmadı.');
 if(!x.expiresOn||x.days===null||x.days>=0||expected&&x.expiresOn!==expected)throw fail(409,'Abunəliyin vəziyyəti dəyişib. Paketləri yenidən açın.');
 if(x.renewalStatus==='renewed')throw fail(409,'Bu abunəlik artıq yenilənib. Cari abunəlikdən davam edin.');
 if(x.openRenewal?.paid)throw fail(409,'Bu abunəlik üçün ödənilmiş yeniləmə mövcuddur. Sifarişlərim bölməsində müraciətə baxın.');
 if((await c.query("select to_regclass('mirpanel_community.scheduled_renewals') present")).rows[0].present&&(await c.query("select 1 from mirpanel_community.scheduled_renewals where user_id=$1 and source_id=$2 and base_expires_on=$3 and state<>'cancelled'",[user,id,x.expiresOn])).rowCount)throw fail(409,'Bu müddət üçün yenilənmə artıq planlaşdırılıb.');
 const existing=(await c.query(`select 1 from mirpanel_community.shop_lines l join mirpanel_community.shop_checkouts g on g.id=l.checkout_id left join public.payment_orders o on o.id=g.order_id
  where g.user_id=$1 and l.snapshot->>'previousSubscriptionId'=$2 and not(g.id::text=coalesce($3,'') and g.mode='epoint' and o.payment_confirmed=false and o.checkout_snapshot->'epointPayment'->>'attemptAbandoned'='true') and not ${closedAttempt('o')} and (g.state='reserved' and g.expires_at>now() or g.state='submitted' and coalesce(o.status,'reviewing') not in('cancelled','rejected','expired')) limit 1`,[user,id,previousPayment])).rowCount;
 if(existing&&!allowPending)throw fail(409,'Bu abunəlik üçün alış artıq davam edir və ya tamamlanıb. Sifarişlərim bölməsini yoxlayın.');
 return {kind:'repurchase',id:x.id,expiresOn:x.expiresOn,orderCode:x.orderCode,sourceLine:x.sourceLine,sourceUnit:x.sourceUnit};
}

// Source identity guards payment deduplication. It never assigns the old room
// or changes the prior subscription's period.
export async function verifyNetflixPurchase(c,user,id,expected,{previousPayment=null}={}){
 if(!user||!draftUuid(id))throw fail(404,'Abunəlik tapılmadı.');
 await c.query('select pg_advisory_xact_lock(714025001)');
 const x=(await bases(c,user,id,true))[0];
 if(x?.productId!=='netflix'||!x.expiresOn)throw fail(404,'Netflix Şəxsi abunəliyi tapılmadı.');
 if(x.planStopped)throw fail(409,'Plan dayandırılıb.');
 if(expected!==x.expiresOn)throw fail(409,'Abunəliyin müddəti dəyişib. Paketləri yenidən açın.');
 if((await c.query("select 1 from mirpanel_community.scheduled_renewals where user_id=$1 and source_id=$2 and state<>'cancelled'",[user,id])).rowCount)
  throw fail(409,'Bu abunə üçün yeniləmə artıq ödənilib.');
 const replacedAttempt=x.openRenewal?.id===previousPayment&&!x.openRenewal?.paid;
 if(!replacedAttempt&&(x.openRenewal||['pending','reserved','preparing','renewal_waiting','renewed'].includes(x.renewalStatus)))
  throw fail(409,'Bu abunəlik üçün sifariş artıq mövcuddur. Sifarişlərim bölməsində vəziyyətə baxın.');
 const dueAt=renewalDueAt(x.netflixDueAt||x.expiresAt);
 const expired=dueAt?Date.parse(dueAt)<=Date.now():x.days<0;
 return {kind:'netflix-new',id,expiresOn:x.expiresOn,orderCode:x.orderCode,sourceLine:x.sourceLine,sourceUnit:x.sourceUnit,
  dueAt:expired?null:dueAt||'review'};
}
