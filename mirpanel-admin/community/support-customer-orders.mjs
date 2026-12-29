// One book of a customer's orders for support: paid orders plus accounts the admin bound from the stock.
// The chat header, the orders window, the profile and the problem form all read it, so their numbers agree.
import {bakuDate} from '../payment-order-lifecycle.mjs';
import {liveDeliverySQL} from './delivery-credentials.mjs';
import {legacyCustomerOrder,legacyOrders} from './netflix-room-legacy.mjs';
import {readyAssignments} from './ready-stock-management.mjs';
import {unpaidOutcome} from './order-delivery.mjs';
import {supportCurrentTerms} from './support-order-facts.mjs';
const S='mirpanel_community.';
// LEG… and RGA… are internal references, never an order number to show.
export const publicOrderCode=code=>/^(?:LEG|RGA)/i.test(String(code??''))?null:code==null||code===''?null:String(code);

export async function assignedAccounts(c,user,{terms=null,activeIds=null}={}){
 if(!user)return [];
 const legacy=await legacyOrders(c,user,{limit:1000}),ready=await readyAssignments(c,user,{all:true});
 if(!legacy.length&&!ready.length)return [];
 if(!terms)({terms,activeIds}=await supportCurrentTerms(c,user));
 const bound=new Set(legacy.length?(await c.query(`select legacy_assignment_id id from ${S}netflix_room_units where legacy_assignment_id=any($1::uuid[])`,[legacy.map(x=>x.id)])).rows.map(x=>x.id):[]);
 const known=new Map(terms.filter(x=>x.orderId).map(x=>[x.orderId,x])),running=new Set(activeIds),today=bakuDate();
 return [...legacy.map(x=>({kind:'room',row:legacyCustomerOrder(x,null)})),...ready.map(x=>({kind:'account',row:x}))].map(({kind,row})=>{
  const until=known.get(row.id)?.expiresOn||row.paid_until||row.service_expires_on||null;
  const refunded=Number(row.legacy_refund_cents)>0,released=kind==='room'&&(!bound.has(row.id)||row.access_ended===true);
  const active=!refunded&&!released&&(known.has(row.id)?running.has(row.id):!!until&&until>=today);
  return {id:row.id,kind,row,code:publicOrderCode(row.order_code),title:row.product_title,plan:row.plan_name||'',productId:row.product_id,
   image:row.checkout_snapshot?.items?.[0]?.image||row.image||null,at:row.created_at,until,released,bucket:refunded?'cancelled':active?'active':'ended'};
 });
}
export async function customerOrderBook(c,user){
 const {terms,activeIds}=await supportCurrentTerms(c,user);
 const orders=(await c.query(`select o.id,o.order_code::text code,o.created_at at,o.payment_confirmed,
   case when o.payment_confirmed is not true then jsonb_build_object('epointPayment',o.checkout_snapshot->'epointPayment') end checkout_snapshot,case
    when o.status in ('cancelled','canceled','rejected','expired','failed','refunded','returned') or o.fulfillment_cancellation->>'full'='true' then 'cancelled'
    when not(o.id=any($2::uuid[])) and (o.status='completed' or o.completed_at is not null or
     (o.payment_confirmed and o.status in ('approved','reviewing') and
      (select coalesce(sum(d.quantity),0) from ${S}customer_order_deliveries d where d.order_id=o.id and ${liveDeliverySQL('d')})>=coalesce(o.quantity,1))) then 'ended'
    else 'active' end bucket from public.payment_orders o
    join ${S}community_order_owners l on l.order_id=o.id where l.user_id=$1`,[user,activeIds])).rows
  // A payment that was left halfway or refused is nobody's active order.
  .map(({payment_confirmed,checkout_snapshot,...x})=>x.bucket==='active'&&unpaidOutcome({payment_confirmed,checkout_snapshot})?{...x,bucket:'cancelled'}:x);
 // A binding that carries the number of the customer's own paid order is that order, not a second one.
 const codes=new Set(orders.map(x=>x.code)),ids=new Set(orders.map(x=>x.id));
 const assigned=(await assignedAccounts(c,user,{terms,activeIds})).filter(x=>!codes.has(x.code)&&!ids.has(x.id));
 const running=new Set(activeIds);
 const entries=[...orders.map(x=>({...x,running:running.has(x.id)})),...assigned.map(x=>({id:x.id,code:x.code,at:x.at,bucket:x.bucket,running:x.bucket==='active',assigned:x}))]
  .sort((a,b)=>b.running-a.running||new Date(b.at)-new Date(a.at)||(b.id>a.id?1:-1));
 const counts={all:entries.length,active:0,ended:0,cancelled:0};
 for(const entry of entries)counts[entry.bucket]++;
 return {entries,counts,terms,activeIds};
}
