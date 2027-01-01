import {customerOrderConfirmed} from '../customer-order-eligibility.mjs';
import {problemStockChatCards} from './problem-stock.mjs';
import {cancellationNoticeReason} from '../cancellation-presentation.mjs';
import {omittedCancellationText,orderCancellationInfo,reasonOmitted} from '../order-cancellation-info.mjs';
import {readOrderRefundEvidence} from '../order-refund-view.mjs';
import {customerStatus,deliveryLines} from './order-delivery.mjs';
import {liveDeliverySQL} from './delivery-credentials.mjs';
import {CARDS_SINCE,chatNoticeCards,isChatNotice,noticeReads,readChatNotices,refundCards,seen} from './chat-notices.mjs';
import {waitTeamText} from '../team/spotify-wait-text.mjs';
import {infoChatCards,infoListText,infoTeamCards} from './order-info-chat.mjs';

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const orderCodePattern=/^[A-Z0-9-]{1,40}$/i;
// Do not open the chat for old notifications on rollout.
const autoOpenSince=CARDS_SINCE;
const table='mirpanel_community.order_chat_events',ready=new WeakMap();
const itemTable='mirpanel_community.order_chat_item_events';
const stillOwned='exists(select 1 from mirpanel_community.community_order_owners own where own.order_id=e.order_id and own.user_id=e.user_id)';
function ensure(pool){
 if(!ready.has(pool))ready.set(pool,pool.query(`create table if not exists ${table} (
  order_id uuid not null, kind text not null check(kind in('paid','completed')),user_id text not null,
  event_at timestamptz not null,card jsonb not null,opened_at timestamptz,
  primary key(order_id,kind));
  alter table ${table} add column if not exists read_at timestamptz;
  create index if not exists order_chat_customer_history on ${table}(user_id,event_at desc,order_id,kind);
  create index if not exists order_chat_customer_new on ${table}(user_id,event_at,order_id,kind) where opened_at is null;
  create table if not exists ${itemTable} (
   order_id uuid not null,item_index integer not null,user_id text not null,event_at timestamptz not null,card jsonb not null,
   primary key(order_id,item_index));
  create index if not exists order_chat_item_customer_history on ${itemTable}(user_id,event_at desc,order_id,item_index)`).catch(e=>{ready.delete(pool);throw e;}));
 return ready.get(pool);
}
const iso=value=>value!=null&&Number.isFinite(Date.parse(value))?new Date(value).toISOString():null;
const label=(value,max=250)=>typeof value==='string'?value.trim().slice(0,max):'';
const deliveryFacts=`jsonb_agg(jsonb_build_object('line',d.line_index,'quantity',d.quantity,'at',d.delivered_at))`;
export function orderChatCards(order){
 if(!customerOrderConfirmed(order)||order.checkout_snapshot?.epointPayment?.excessPayment||!orderCodePattern.test(String(order.order_code)))return [];
 const amount=order.amount==null||order.amount===''?null:Math.round(Number(order.amount)*100);
 if(!Number.isSafeInteger(amount)||amount<0)return [];
 const snapshot=order.checkout_snapshot||{},saved=snapshot.orderConsent,lines=deliveryLines(order);
 const hasTerms=saved?.format===1&&!!iso(saved.acceptedAt)&&Array.isArray(saved.policy?.sections)&&Array.isArray(saved.items);
 const common={orderCode:String(order.order_code),amount,currency:label(order.currency,8)||'AZN',lines:lines.map((x,itemIndex)=>({itemIndex,title:label(x.title),plan:label(x.planName),quantity:x.quantity}))};
 const at=iso(order.payment_source==='epoint'?order.provider_paid_at:order.payment_source==='wallet'?order.created_at:order.approved_at);
 const cards=at?[{...common,kind:'paid',at,hasTerms,warranties:hasTerms?[...new Set(saved.items.map(x=>label(x?.warranty)).filter(Boolean))]:[]}]:[];
 const records=(order.delivery_records||[]).map(record=>({...record,at:iso(record.at)}))
  .filter(record=>lines[record.line]&&record.at&&Number(record.quantity)>0)
  .sort((a,b)=>a.at.localeCompare(b.at)||a.line-b.line);
 const delivered=lines.map(()=>0);
 let ready=0;
 for(const {line,quantity,at:deliveredAt} of records){
  if(delivered[line]>=lines[line].quantity)continue;
  delivered[line]+=Number(quantity);
  if(delivered[line]<lines[line].quantity)continue;
  ready++;
  cards.push({...common,kind:'completed',itemIndex:line,at:deliveredAt,progress:{ready,total:lines.length,
   states:lines.map((item,i)=>i===line?'delivered':delivered[i]>=item.quantity?'earlier':'preparing')}});
 }
 const tokenAt=snapshot.tokenPurchaseCount&&!ready?iso(order.completed_at):null;
 if(tokenAt)cards.push({...common,kind:'completed',at:tokenAt});
 return cards;
}
// Wallet money is named only when its ledger entry exists; read just for reasonless ones.
async function provenRefunds(db,user,orders){
 const ids=orders.filter(order=>reasonOmitted(order.fulfillment_cancellation)).map(order=>order.id);
 return ids.length?readOrderRefundEvidence(db,user,ids):new Map();
}
function cancellationCard(order,refunds){
 const orderCode=String(order.order_code),cancellation=order.fulfillment_cancellation;
 if(!orderCodePattern.test(orderCode)||order.checkout_snapshot?.epointPayment?.excessPayment||
    !cancellation&&!['cancelled','canceled'].includes(order.status))return null;
 const info=orderCancellationInfo(order,'cancelled');
 const at=iso(cancellation?.at||info?.at||order.rejected_at);
 if(!at)return null;
 const omitted=reasonOmitted(cancellation);
 const reason=omitted?omittedCancellationText(cancellation,refunds.get(order.id)?.walletRefundCents):cancellation?cancellationNoticeReason(order):info?.source==='recorded-order-reason'?info.reason:null;
 return {kind:'cancelled',at,orderCode,partial:cancellation?.full===false,reason,...(omitted?{reasonOmitted:true}:{}),
  ...(!omitted&&cancellation?.refundStatus==='wallet_refunded'&&cancellation.refundCents>0?{refundCents:cancellation.refundCents}:{}),
  lines:deliveryLines(order).map(x=>({title:label(x.title),plan:label(x.planName),quantity:x.quantity}))};
}
const cancelledOrders="(o.status in ('cancelled','canceled') or o.fulfillment_cancellation is not null)";
async function customerCancellations(db,user,{orderId=null,page=0}={}){
 const {rows}=await db.query(`select o.id,o.order_code,o.product_id,o.product_title,o.plan_name,o.quantity,o.amount,o.currency,o.status,o.checkout_snapshot,
  o.fulfillment_cancellation,to_jsonb(o)->>'rejected_at' rejected_at,to_jsonb(o)->>'rejection_reason' rejection_reason
  from mirpanel_community.community_order_owners l join public.payment_orders o on o.id=l.order_id
  where l.user_id=$1 and ${cancelledOrders} and ($2::uuid is null or o.id=$2)
  order by o.updated_at desc,o.id limit 26 offset $3`,[user,orderId,page*25]);
 const refunds=await provenRefunds(db,user,rows),reads=await noticeReads(db,user);
 return {items:rows.slice(0,25).flatMap(order=>{
  const card=cancellationCard(order,refunds);
  return card?[{...card,reason:card.reasonOmitted?card.reason:cancellationNoticeReason(order),id:order.id+':cancelled',customerRead:seen(reads,order.id+':cancelled',card.at)}]:[];
 }),more:rows.length>25};
}
export async function resolveOrderChatReply(db,user,id){
 if(typeof id==='string'&&id.startsWith('notice:'))return isChatNotice(id)?(await chatNoticeCards(db,user,{id:id.slice(7)}))[0]||null:null;
 const [order,kind,item,...extra]=typeof id==='string'?id.split(':'):[];
 if(extra.length||!uuid.test(order||''))return null;
 if(kind==='info'&&item==null)return (await infoChatCards(db,user,{id:order})).find(event=>event.id===id)||null;
 if(kind==='refund'&&item==null)return (await refundCards(db,user)).find(event=>event.id===id)||null;
 if(kind==='replacement'&&item==null)return (await problemStockChatCards(db,user,{noticeId:order})).find(event=>event.id===id)||null;
 const fallback=async()=> (await adminOrderChatTimeline(db,user,{orderId:order})).find(event=>event.id===id)||null;
 if(kind==='preparing'&&item==null)return fallback();
 if(!['paid','completed','cancelled'].includes(kind))return null;
 if(item!=null){
  if(kind!=='completed'||!/^\d{1,5}$/.test(item))return null;
  const {rows:[{events}]}=await db.query(`select to_regclass('${itemTable}') events`);
  if(!events)return fallback();
  const {rows:[row]}=await db.query(`select order_id,'completed' kind,card,item_index from ${itemTable} e
   where order_id=$1 and item_index=$2 and user_id=$3 and ${stillOwned}`,[order,Number(item),user]);
  return row?publicEvent(row):fallback();
 }
 if(kind==='cancelled')return (await customerCancellations(db,user,{orderId:order})).items[0]||null;
 const {rows:[{events}]}=await db.query("select to_regclass('mirpanel_community.order_chat_events') events");
 if(!events)return fallback();
 const {rows:[row]}=await db.query(`select order_id,kind,card,opened_at from ${table} e
  where order_id=$1 and kind=$2 and user_id=$3 and ${stillOwned}`,[order,kind,user]);
 return row?publicEvent((await resolveLegacyCards(db,[row]))[0]):fallback();
}
// Admin reads the existing notification stream without claiming or creating events.
export async function adminOrderChatTimeline(client,user,{orderId=null}={}){
 const {rows:[tables]}=await client.query(`select to_regclass('${table}') events,to_regclass('${itemTable}') item_events,
  to_regclass('mirpanel_community.epoint_purchases') purchases`);
 const saved=tables.events?(await client.query(`select e.order_id,e.kind,e.card,e.opened_at,to_jsonb(e)->>'read_at' read_at from ${table} e
  where e.user_id=$1 and ($2::uuid is null or e.order_id=$2) and ${stillOwned} order by e.event_at desc,e.order_id,e.kind limit 100`,[user,orderId])).rows:[];
 if(tables.item_events)saved.push(...(await client.query(`select e.order_id,'completed' kind,e.card,e.item_index,e.card->>'readAt' read_at from ${itemTable} e
  where e.user_id=$1 and ($2::uuid is null or e.order_id=$2) and ${stillOwned} order by e.event_at desc,e.order_id,e.item_index limit 100`,[user,orderId])).rows);
 const paidAt=tables.purchases?`(select min(p.paid_at) from mirpanel_community.epoint_purchases p
  where p.order_id=o.id and p.user_id=$1)`:'null::timestamptz';
 const {rows}=await client.query(`with recent as (
  select o.id,o.order_code,o.product_id,o.product_title,o.plan_name,o.quantity,o.amount,o.currency,o.status,
   o.created_at,o.approved_at,o.completed_at,o.payment_source,o.payment_confirmed,o.checkout_snapshot,
   o.fulfillment_cancellation,to_jsonb(o)->>'rejected_at' rejected_at,to_jsonb(o)->>'rejection_reason' rejection_reason
  from mirpanel_community.community_order_owners l join public.payment_orders o on o.id=l.order_id
  where l.user_id=$1 and ($2::uuid is null or o.id=$2) and (o.payment_confirmed or o.status in ('approved','completed','cancelled','canceled') or o.fulfillment_cancellation is not null)
  order by o.updated_at desc,o.id limit 50
 )
 select o.id,o.order_code,o.product_id,o.product_title,o.plan_name,o.quantity,o.amount,o.currency,o.status,
  o.created_at,o.approved_at,o.completed_at,o.payment_source,o.payment_confirmed,o.checkout_snapshot,o.fulfillment_cancellation,o.rejected_at,o.rejection_reason,
  ${paidAt} provider_paid_at, coalesce(del.records,'[]'::jsonb) delivery_records from recent o
 left join lateral (select ${deliveryFacts} records
  from mirpanel_community.customer_order_deliveries d where d.order_id=o.id and ${liveDeliverySQL()}) del on true`,[user,orderId]);
 const cards=new Map(),refunds=await provenRefunds(client,user,rows);
 for(const order of rows){
  const add=card=>{const id=eventId(order.id,card.kind,partialItem(card));cards.set(id,{...card,id,orderId:order.id});};
  const shared=orderChatCards(order);
  for(const card of shared)add(card);
  const orderCode=String(order.order_code);
  if(!orderCodePattern.test(orderCode)||order.checkout_snapshot?.epointPayment?.excessPayment)continue;
  const records=order.delivery_records.map(({line,quantity})=>({line_index:line,quantity}));
  const payment=shared.find(card=>card.kind==='paid');
  if(payment&&!order.checkout_snapshot?.epointPayment?.fulfillmentHold&&customerStatus(order,records)==='preparing'){
   add({...payment,kind:'preparing',hasTerms:false,warranties:[]});
  }
  const cancellation=cancellationCard(order,refunds);if(cancellation)add(cancellation);
 }
 // A stored card is exactly the snapshot the buyer sees, even after later edits.
 for(const row of await resolveLegacyCards(client,saved)){const event=publicEvent(row);cards.set(event.id,{...event,orderId:row.order_id,customerRead:!!row.read_at});}
 if(!orderId)for(const card of [...await problemStockChatCards(client,user),...await chatNoticeCards(client,user),...await refundCards(client,user),...await infoTeamCards(client,user)])cards.set(card.id,card);
 const reads=await noticeReads(client,user);
 for(const card of cards.values()){
  if(card.kind==='cancelled'||card.kind==='replacement'&&card.orderId)card.customerRead=seen(reads,card.id,card.at);
  else if(card.kind==='preparing')card.customerRead=cards.get(eventId(card.orderId,'paid'))?.customerRead===true;
 }
 const rank={paid:0,preparing:1,completed:2,cancelled:3,replacement:4,refund:5,balance:6,info:7,wait:8};
 return [...cards.values()].sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)||rank[a.kind]-rank[b.kind]);
}
const partialItem=card=>card.progress&&card.progress.ready<card.progress.total?card.itemIndex:null;
const eventId=(order,kind,item)=>order+':'+kind+(item==null?'':':'+item);
function publicEvent(row){const {readAt,...card}=row.card;return {...card,id:eventId(row.order_id,row.kind,row.item_index),opened:!!row.opened_at};}
export async function latestOrderReceipts(client,users){
 if(!users.length)return new Map();
 const {rows:[tables]}=await client.query(`select to_regclass('${table}') events,to_regclass('${itemTable}') items`);
 if(!tables.events)return new Map();
 const {rows}=await client.query(`select users.id,receipt.event_at,receipt.read,receipt.kind
  from unnest($1::text[]) users(id) cross join lateral (
   select event_at,read,kind from (
    (select e.event_at,(to_jsonb(e)->>'read_at') is not null read,e.kind from ${table} e
     where e.user_id=users.id and ${stillOwned} order by e.event_at desc limit 1)
    ${tables.items?`union all (select e.event_at,e.card?'readAt' read,'completed' kind from ${itemTable} e
     where e.user_id=users.id and ${stillOwned} order by e.event_at desc limit 1)`:''}
   ) as receipts order by event_at desc limit 1
  ) receipt`,[users]);
 return new Map(rows.map(row=>[row.id,row]));
}
const azn=cents=>(Number(cents)/100).toFixed(2).replace('.',',')+' ₼';
export function noticeText(kind,{cents=0,product='',partial=false,...card}={}){
 return {paid:()=>'Ödəniş qəbul edildi',completed:()=>'Sifariş tamamlandı',
  cancelled:()=>(partial?'Sifariş qismən ləğv edildi':'Sifariş ləğv edildi')+(cents>0?' · '+azn(cents)+' qaytarıldı':''),
  replacement:()=>'Hesabınız dəyişdirildi'+(product?' · '+product:''),refund:()=>'Geri ödəniş · '+azn(cents),info:()=>infoListText(card),wait:()=>card.endsOn?waitTeamText(card.endsOn):'Vaxtını gözləyir',
  balance:()=>cents<0?'Balansdan '+azn(-cents)+' çıxıldı':'Balansa '+azn(cents)+' əlavə edildi'}[kind]?.()||null;
}
// Words for the events of one list page. The refunded amount comes only from the customer's own ledger.
export async function noticeTexts(db,rows){
 const refs=kind=>rows.filter(row=>row.event_kind===kind&&(kind!=='replacement'||!row.event_card?.product)).map(row=>row.event_ref);
 const facts=new Map(),cancelled=refs('cancelled'),replaced=refs('replacement');
 if(cancelled.length)for(const row of (await db.query(`select o.id,o.fulfillment_cancellation->>'full'='false' partial,
   coalesce((select sum(w.cents) from mirpanel_community.wallet_ledger w where w.user_id=l.user_id and w.kind='purchase_refund' and (w.request_id=o.id
    or coalesce(o.fulfillment_cancellation->'events','[]'::jsonb) @> jsonb_build_array(jsonb_build_object('requestId',w.request_id::text)))),0)::text cents
   from public.payment_orders o join mirpanel_community.community_order_owners l on l.order_id=o.id where o.id=any($1::uuid[])`,[cancelled])).rows)facts.set(row.id,{...row,cents:Number(row.cents)});
 if(replaced.length)for(const row of (await db.query(`select p.id,coalesce(o.checkout_snapshot->'items'->d.line_index->>'title',o.product_title) product
   from mirpanel_community.problem_stock_deliveries p join public.payment_orders o on o.id=p.order_id
   left join mirpanel_community.customer_order_deliveries d on d.id=p.delivery_id where p.id=any($1::uuid[])`,[replaced])).rows)facts.set(row.id,row);
 return new Map(rows.filter(row=>row.event_kind).map(row=>[row.id,noticeText(row.event_kind,{...facts.get(row.event_ref),...(row.event_card||{})})]));
}
export async function orderReceiptChanges(client,user){
 const {rows:[tables]}=await client.query(`select to_regclass('${table}') events,to_regclass('${itemTable}') items`);
 if(!tables.events)return [];
 const notices=[...(await chatNoticeCards(client,user)).filter(card=>card.customerRead).map(card=>card.id),...[...await noticeReads(client,user)].map(([id,at])=>id+'|'+new Date(at).toISOString())];
 const {rows}=await client.query(`(select e.order_id,e.kind,null::integer item_index from ${table} e
  where e.user_id=$1 and e.read_at is not null and ${stillOwned} order by e.event_at desc limit 100)
  ${tables.items?`union all (select e.order_id,'completed',e.item_index from ${itemTable} e
  where e.user_id=$1 and e.card?'readAt' and ${stillOwned} order by e.event_at desc limit 100)`:''}`,[user]);
 return [...rows.map(r=>eventId(r.order_id,r.kind,r.item_index)),...notices];
}
async function resolveLegacyCards(db,rows){
 const legacy=rows.filter(row=>row.kind==='completed'&&!row.card.progress);
 if(!legacy.length)return rows;
 const {rows:orders}=await db.query(`select o.id,o.order_code,o.product_id,o.product_title,o.plan_name,o.quantity,o.amount,o.currency,
  o.status,o.payment_confirmed,o.payment_source,o.checkout_snapshot,coalesce(del.records,'[]'::jsonb) delivery_records
 from public.payment_orders o left join lateral (select ${deliveryFacts} records from mirpanel_community.customer_order_deliveries d
  where d.order_id=o.id and ${liveDeliverySQL()}) del on true where o.id=any($1::uuid[])`,[[...new Set(legacy.map(row=>row.order_id))]]);
 const resolved=new Map(orders.map(order=>[order.id,orderChatCards(order).find(card=>card.progress&&partialItem(card)==null)]));
 return rows.map(row=>{
  const current=row.kind==='completed'&&!row.card.progress&&resolved.get(row.order_id);
  return current&&current.at===iso(row.card.at)?{...row,card:{...row.card,lines:current.lines,itemIndex:current.itemIndex,progress:current.progress}}:row;
 });
}
export async function orderChatHistory(pool,user,{page=0,focus=null,includeCancellations=false,loadCatalog=null}={}){
 await ensure(pool);
 if(page===0){
  const {rows:[schema]}=await pool.query("select to_regclass('mirpanel_community.epoint_purchases') purchases");
  const paid=schema.purchases?'(select min(p.paid_at) from mirpanel_community.epoint_purchases p where p.order_id=o.id and p.user_id=l.user_id)':'null::timestamptz';
  const {rows}=await pool.query(`select o.id,o.order_code,o.product_id,o.product_title,o.plan_name,o.quantity,o.amount,o.currency,o.status,
   o.created_at,o.approved_at,o.completed_at,o.payment_source,o.payment_confirmed,o.checkout_snapshot,
   ${paid} provider_paid_at,coalesce(d.records,'[]'::jsonb) delivery_records
   from mirpanel_community.community_order_owners l join public.payment_orders o on o.id=l.order_id
   left join lateral (select max(d.delivered_at) last_at,${deliveryFacts} records
   from mirpanel_community.customer_order_deliveries d where d.order_id=o.id and ${liveDeliverySQL()}) d on true
   where l.user_id=$1 and (o.payment_confirmed is true or (coalesce(o.payment_source,'') not in ('epoint','wallet') and o.status in ('approved','completed')))
   and ((greatest(o.approved_at,o.completed_at,o.created_at,d.last_at,${paid})>=$2 and (
     not exists(select 1 from ${table} n where n.order_id=o.id and n.kind='paid')
     or (d.last_at is not null or o.checkout_snapshot ? 'tokenPurchaseCount') and
       not exists(select 1 from ${table} n where n.order_id=o.id and n.kind='completed')))
     or o.order_code::text=$3)
   order by (o.order_code::text=$3) desc nulls last,greatest(o.approved_at,o.completed_at,o.created_at,d.last_at,${paid}) asc
   limit 80`,[user,autoOpenSince,orderCodePattern.test(focus||'')?focus:null]);
  const generated=rows.flatMap(row=>orderChatCards(row).map(card=>({order_id:row.id,kind:card.kind,event_at:card.at,item_index:partialItem(card),card})));
  const items=generated.filter(row=>row.item_index!=null);
  if(items.length)await pool.query(`insert into ${itemTable}(order_id,item_index,user_id,event_at,card)
   select order_id,item_index,$1,event_at,card from jsonb_to_recordset($2::jsonb) as r(order_id uuid,item_index integer,event_at timestamptz,card jsonb)
   on conflict(order_id,item_index) do nothing`,[user,JSON.stringify(items)]);
  const cards=generated.filter(row=>row.item_index==null);
  if(cards.length)await pool.query(`insert into ${table}(order_id,kind,user_id,event_at,card)
   select order_id,kind,$1,event_at,card from jsonb_to_recordset($2::jsonb) as r(order_id uuid,kind text,event_at timestamptz,card jsonb)
   on conflict(order_id,kind) do nothing`,[user,JSON.stringify(cards)]);
 }
 const {rows}=await pool.query(`select order_id,kind,card,opened_at,item_index from (
  select order_id,kind,card,opened_at,event_at,null::integer item_index from ${table} e where user_id=$1 and ${stillOwned}
  union all
  select order_id,'completed' kind,card,null::timestamptz opened_at,event_at,item_index from ${itemTable} e where user_id=$1 and ${stillOwned}
 ) history order by event_at desc,kind desc,order_id desc,item_index desc nulls first limit 26 offset $2`,[user,page*25]);
 const pending=page===0?(await pool.query(`select order_id,kind,card,opened_at from ${table} e where user_id=$1 and opened_at is null and event_at>=$2 and ${stillOwned}
  order by (card->>'orderCode'=$3) desc nulls last,event_at asc,kind desc,order_id limit 12`,[user,autoOpenSince,orderCodePattern.test(focus||'')?focus:null])).rows:[];
 const cancelled=includeCancellations?await customerCancellations(pool,user,{page}):{items:[],more:false};
 const replacements=await problemStockChatCards(pool,user,{page}),notices=await chatNoticeCards(pool,user,{page}),reads=await noticeReads(pool,user);
 for(const card of replacements)card.customerRead=seen(reads,card.id,card.at);
 if(!page)notices.push(...await refundCards(pool,user));
 const info=page?[]:await infoChatCards(pool,user,{loadCatalog});
 const visible=rows.slice(0,25);
 const enriched=await resolveLegacyCards(pool,[...visible,...pending]);
 return {items:[...enriched.slice(0,visible.length).map(publicEvent).reverse(),...cancelled.items,...replacements,...notices,...info],
  pending:enriched.slice(visible.length).map(publicEvent),nextPage:rows.length>25||cancelled.more||replacements.length===25||notices.length>=25?page+1:null};
}
export async function claimOrderChatEvent(pool,user,id){
 const [order,kind,...extra]=typeof id==='string'?id.split(':'):[];
 if(extra.length||!uuid.test(order||'')||!['paid','completed'].includes(kind))throw Object.assign(Error('Bildiriş düzgün deyil.'),{status:400});
 await ensure(pool);
 const {rows}=await pool.query(`update ${table} e set opened_at=clock_timestamp() where order_id=$1 and kind=$2 and user_id=$3 and opened_at is null and event_at>=$4 and ${stillOwned}
 returning order_id,kind,card,opened_at`,[order,kind,user,autoOpenSince]);
 return {event:rows[0]?publicEvent((await resolveLegacyCards(pool,rows))[0]):null};
}
// The bell names a cancelled order through its payment entry, so opening it shows the cancellation.
async function cancelledOrder(pool,user,order){
 return uuid.test(order)&&(await pool.query(`select 1 from public.payment_orders o join mirpanel_community.community_order_owners l on l.order_id=o.id where o.id=$1 and l.user_id=$2 and o.status='cancelled'`,[order,user])).rowCount>0;
}
export async function orderBellItems(pool,user){
 await orderChatHistory(pool,user);
 const {rows}=await pool.query(`select e.order_id,e.kind,e.event_at,e.read_at,e.card,o.status,
  exists(select 1 from ${table} c where c.order_id=e.order_id and c.kind='completed') completed,
  o.checkout_snapshot->'epointPayment'->>'fulfillmentHold' hold,
  count(*) filter(where e.read_at is null) over() unread
  from ${table} e join public.payment_orders o on o.id=e.order_id
  where e.user_id=$1 and ($2::uuid is null or e.order_id=$2) and ${stillOwned} order by e.event_at desc,e.kind asc limit 50`,[user]);
 return {unread:Number(rows[0]?.unread||0),items:rows.map(r=>({messageId:'order:'+r.order_id+':'+r.kind,createdAt:r.event_at,readAt:r.read_at,
  kind:r.kind==='completed'?'completed':r.status==='cancelled'?'cancelled':r.completed||r.hold==='true'?'payment':'preparing',
  text:r.kind==='completed'?'Sifariş tamamlandı':r.status==='cancelled'?'Sifariş ləğv edildi':r.completed||r.hold==='true'?'Ödəniş qəbul edildi':'Sifarişiniz hazırlanır',
  product:r.card.lines.map(x=>x.title).join(' · '),href:'/profil?tab=sifarislerim&order='+encodeURIComponent(r.card.orderCode)}))};
}
// One id is a click in the bell above the page; a list is what the open chat really showed.
export async function readOrderBell(pool,user,id){
 const shown=(Array.isArray(id)?id.slice(0,100):[id]).map(value=>String(value).replace(/^order:/,''));
 await readChatNotices(pool,user,[...shown.filter(isChatNotice),...(!Array.isArray(id)&&shown[0].endsWith(':paid')&&(await cancelledOrder(pool,user,shown[0].slice(0,-5)))?[shown[0].slice(0,-5)+':cancelled']:[])]);
 const items=(Array.isArray(id)?id.slice(0,100):[id]).flatMap(value=>{
  const [prefix,order,kind,item,...extra]=String(value).split(':');
  return prefix==='order'&&!extra.length&&uuid.test(order||'')&&['paid','completed'].includes(kind)&&
   (item===undefined||kind==='completed'&&/^\d{1,4}$/.test(item))?[{order,kind,item:item==null?null:Number(item)}]:[];
 });
 if(!items.length)return;
 await ensure(pool);
 const {rows:[schema]}=await pool.query("select to_regclass('mirpanel_community.support_threads') is not null threads");
 await pool.query(`with wanted as (select "order",kind,item from jsonb_to_recordset($2::jsonb) as x("order" uuid,kind text,item int)),
 changed as (
  update ${table} e set read_at=clock_timestamp()
  from wanted where e.order_id=wanted."order" and e.kind=wanted.kind and wanted.item is null and e.user_id=$1
   and e.read_at is null and ${stillOwned} returning e.user_id
 ), changed_items as (
  update ${itemTable} e set card=jsonb_set(e.card,'{readAt}',to_jsonb(clock_timestamp()))
  from wanted where e.order_id=wanted."order" and e.item_index=wanted.item and e.user_id=$1
   and not(e.card?'readAt') and ${stillOwned} returning e.user_id
 )${schema.threads?`, latest as (
  select id from mirpanel_community.support_threads t
  where t.user_id=$1 and (exists(select 1 from changed) or exists(select 1 from changed_items))
  order by (t.status<>'closed') desc,t.updated_at desc limit 1
 )
 select pg_notify('mirpanel_support_live',json_build_object('thread',id)::text) from latest`:' select 1'}`,[user,JSON.stringify(items)]);
}
