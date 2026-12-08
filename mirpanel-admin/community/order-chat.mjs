import {customerOrderConfirmed} from '../customer-order-eligibility.mjs';
import {deliveryLines} from './order-delivery.mjs';

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const orderCodePattern=/^[A-Z0-9-]{1,40}$/i;
// Do not open the chat for old notifications on rollout.
const autoOpenSince='2026-12-08T22:39:34.000Z';
const table='mirpanel_community.order_chat_events',ready=new WeakMap();
const stillOwned='exists(select 1 from mirpanel_community.community_order_owners own where own.order_id=e.order_id and own.user_id=e.user_id)';
function ensure(pool){
 if(!ready.has(pool))ready.set(pool,pool.query(`create table if not exists ${table} (
  order_id uuid not null, kind text not null check(kind in('paid','completed')),user_id text not null,
  event_at timestamptz not null,card jsonb not null,opened_at timestamptz,
  primary key(order_id,kind));
  alter table ${table} add column if not exists read_at timestamptz;
  create index if not exists order_chat_customer_history on ${table}(user_id,event_at desc,order_id,kind);
  create index if not exists order_chat_customer_new on ${table}(user_id,event_at,order_id,kind) where opened_at is null`).catch(e=>{ready.delete(pool);throw e;}));
 return ready.get(pool);
}
const iso=value=>value!=null&&Number.isFinite(Date.parse(value))?new Date(value).toISOString():null;
const label=(value,max=250)=>typeof value==='string'?value.trim().slice(0,max):'';
export function orderChatCards(order){
 if(!customerOrderConfirmed(order)||order.checkout_snapshot?.epointPayment?.excessPayment||!orderCodePattern.test(String(order.order_code)))return [];
 const amount=order.amount==null||order.amount===''?null:Math.round(Number(order.amount)*100);
 if(!Number.isSafeInteger(amount)||amount<0)return [];
 const snapshot=order.checkout_snapshot||{},saved=snapshot.orderConsent,lines=deliveryLines(order);
 const hasTerms=saved?.format===1&&!!iso(saved.acceptedAt)&&Array.isArray(saved.policy?.sections)&&Array.isArray(saved.items);
 const common={orderCode:String(order.order_code),amount,currency:label(order.currency,8)||'AZN',lines:lines.map(x=>({title:label(x.title),plan:label(x.planName),quantity:x.quantity}))};
 const at=iso(order.payment_source==='epoint'?order.provider_paid_at:order.payment_source==='wallet'?order.created_at:order.approved_at);
 const cards=at?[{...common,kind:'paid',at,hasTerms,warranties:hasTerms?[...new Set(saved.items.map(x=>label(x?.warranty)).filter(Boolean))]:[]}]:[];
 const records=order.delivery_records||[];
 const fullyDelivered=lines.length>0&&lines.every((line,index)=>records.filter(x=>x.line===index).reduce((n,x)=>n+x.quantity,0)>=line.quantity);
 const completedAt=fullyDelivered?records.map(x=>iso(x.at)).filter(Boolean).sort().at(-1):snapshot.tokenPurchaseCount?iso(order.completed_at):null;
 if(completedAt)cards.push({...common,kind:'completed',at:completedAt});
 return cards;
}
function publicEvent(row){return {...row.card,id:row.order_id+':'+row.kind,opened:!!row.opened_at};}
export async function orderChatHistory(pool,user,{page=0,focus=null}={}){
 await ensure(pool);
 if(page===0){
  const {rows:[schema]}=await pool.query("select to_regclass('mirpanel_community.epoint_purchases') purchases");
  const paid=schema.purchases?'(select min(p.paid_at) from mirpanel_community.epoint_purchases p where p.order_id=o.id and p.user_id=l.user_id)':'null::timestamptz';
  const {rows}=await pool.query(`select o.id,o.order_code,o.product_id,o.product_title,o.plan_name,o.quantity,o.amount,o.currency,o.status,
   o.created_at,o.approved_at,o.completed_at,o.payment_source,o.payment_confirmed,o.checkout_snapshot,
   ${paid} provider_paid_at,coalesce(d.records,'[]'::jsonb) delivery_records
   from mirpanel_community.community_order_owners l join public.payment_orders o on o.id=l.order_id
   left join lateral (select max(d.delivered_at) last_at,jsonb_agg(jsonb_build_object('line',d.line_index,'quantity',d.quantity,'at',d.delivered_at)) records
   from mirpanel_community.customer_order_deliveries d where d.order_id=o.id) d on true
   where l.user_id=$1 and (o.payment_confirmed is true or (coalesce(o.payment_source,'') not in ('epoint','wallet') and o.status in ('approved','completed')))
   and ((greatest(o.approved_at,o.completed_at,o.created_at,d.last_at,${paid})>=$2 and (
     not exists(select 1 from ${table} n where n.order_id=o.id and n.kind='paid')
     or (d.last_at is not null or o.checkout_snapshot ? 'tokenPurchaseCount') and
       not exists(select 1 from ${table} n where n.order_id=o.id and n.kind='completed')))
     or o.order_code::text=$3)
   order by (o.order_code::text=$3) desc nulls last,greatest(o.approved_at,o.completed_at,o.created_at,d.last_at,${paid}) asc
   limit 80`,[user,autoOpenSince,orderCodePattern.test(focus||'')?focus:null]);
  const cards=rows.flatMap(row=>orderChatCards(row).map(card=>({order_id:row.id,kind:card.kind,event_at:card.at,card})));
  if(cards.length)await pool.query(`insert into ${table}(order_id,kind,user_id,event_at,card)
   select order_id,kind,$1,event_at,card from jsonb_to_recordset($2::jsonb) as r(order_id uuid,kind text,event_at timestamptz,card jsonb)
   on conflict(order_id,kind) do nothing`,[user,JSON.stringify(cards)]);
 }
 const {rows}=await pool.query(`select order_id,kind,card,opened_at from ${table} e where user_id=$1 and ${stillOwned}
  order by event_at desc,kind desc,order_id desc limit 26 offset $2`,[user,page*25]);
 const pending=page===0?(await pool.query(`select order_id,kind,card,opened_at from ${table} e where user_id=$1 and opened_at is null and event_at>=$2 and ${stillOwned}
  order by (card->>'orderCode'=$3) desc nulls last,event_at asc,kind desc,order_id limit 12`,[user,autoOpenSince,orderCodePattern.test(focus||'')?focus:null])).rows:[];
 return {items:rows.slice(0,25).map(publicEvent).reverse(),pending:pending.map(publicEvent),nextPage:rows.length>25?page+1:null};
}
export async function claimOrderChatEvent(pool,user,id){
 const [order,kind,...extra]=typeof id==='string'?id.split(':'):[];
 if(extra.length||!uuid.test(order||'')||!['paid','completed'].includes(kind))throw Object.assign(Error('Bildiriş düzgün deyil.'),{status:400});
 await ensure(pool);
 const {rows}=await pool.query(`update ${table} e set opened_at=clock_timestamp() where order_id=$1 and kind=$2 and user_id=$3 and opened_at is null and event_at>=$4 and ${stillOwned}
 returning order_id,kind,card,opened_at`,[order,kind,user,autoOpenSince]);
 return {event:rows[0]?publicEvent(rows[0]):null};
}
export async function orderBellItems(pool,user){
 await orderChatHistory(pool,user);
 const {rows}=await pool.query(`select e.order_id,e.kind,e.event_at,e.read_at,e.card,o.status,
  exists(select 1 from ${table} c where c.order_id=e.order_id and c.kind='completed') completed,
  o.checkout_snapshot->'epointPayment'->>'fulfillmentHold' hold,
  count(*) filter(where e.read_at is null) over() unread
  from ${table} e join public.payment_orders o on o.id=e.order_id
  where e.user_id=$1 and ${stillOwned} order by e.event_at desc,e.kind asc limit 50`,[user]);
 return {unread:Number(rows[0]?.unread||0),items:rows.map(r=>({messageId:'order:'+r.order_id+':'+r.kind,createdAt:r.event_at,readAt:r.read_at,
  kind:r.kind==='completed'?'completed':r.status==='cancelled'?'cancelled':r.completed||r.hold==='true'?'payment':'preparing',
  text:r.kind==='completed'?'Sifariş tamamlandı':r.status==='cancelled'?'Sifariş ləğv edildi':r.completed||r.hold==='true'?'Ödəniş qəbul edildi':'Sifarişiniz hazırlanır',
  product:r.card.lines.map(x=>x.title).join(' · '),href:'/profil?tab=sifarislerim&order='+encodeURIComponent(r.card.orderCode)}))};
}
export async function readOrderBell(pool,user,id){
 const [prefix,order,kind,...extra]=String(id).split(':');
 if(prefix!=='order'||extra.length||!uuid.test(order||'')||!['paid','completed'].includes(kind))return;
 await ensure(pool);
 await pool.query(`update ${table} e set read_at=coalesce(read_at,clock_timestamp())
  where order_id=$1 and kind=$2 and user_id=$3 and ${stillOwned}`,[order,kind,user]);
}
