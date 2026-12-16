import {ensureSchema} from './schema-setup.mjs';
import {deliveryLines,ownerCodes,customerStatus} from './order-delivery.mjs';
import {invalidDeliveryPrefix,liveDeliverySQL,readUsableDelivery} from './delivery-credentials.mjs';

// Do not reopen expired subscriptions, terminal/partially refunded purchases,
// or units managed by an external fulfillment/replacement workflow.
export async function scanUnreadableDeliveries(pool,security,log=console){
 const changed=[];
 await ensureSchema(pool,'recover-unreadable-deliveries','select 1 -- recover unreadable paid deliveries after retained JSON null fix',{seed:async c=>{
  const candidates=(await c.query(`select o.*,o.updated_at::text recovery_revision,l.user_id from public.payment_orders o
   join mirpanel_community.community_order_owners l on l.order_id=o.id
   where o.status in ('approved','completed') and o.payment_confirmed
    and jsonb_typeof(to_jsonb(o)->'fulfillment_cancellation') is distinct from 'object'
    and coalesce(o.service_expires_on, (o.created_at at time zone 'Asia/Baku')::date+30)>= (now() at time zone 'Asia/Baku')::date
    and o.checkout_snapshot->>'tokenPurchaseCount' is null
    and (o.product_id='netflix' or o.checkout_snapshot @> '{"readyStock":true}' or o.checkout_snapshot @> '{"deliveryType":"ready_account"}'
     or o.checkout_snapshot->'items' @> '[{"productId":"netflix"}]' or o.checkout_snapshot->'items' @> '[{"readyStock":true}]'
     or o.checkout_snapshot->'items' @> '[{"deliveryType":"ready_account"}]')
    and coalesce(o.checkout_snapshot->'epointPayment'->>'fulfillmentHold','false')='false'
   order by o.id`)).rows;
  const relations=(await c.query(`select to_regclass('mirpanel_community.netflix_room_units') rooms,
   to_regclass('mirpanel_community.seller_balance_ledger') seller,to_regclass('mirpanel_community.api_dispatches') supplier,
   to_regclass('mirpanel_community.subscription_renewals') renewals`)).rows[0];
  for(const order of candidates){
   const lines=deliveryLines(order);
   if(order.checkout_snapshot?.items?.some(x=>x.renewalKind==='existing')||
    relations.seller&&(await c.query("select 1 from mirpanel_community.seller_balance_ledger where order_id=$1 and kind in ('netflix','order') limit 1",[order.id])).rowCount||
    relations.supplier&&(await c.query('select 1 from mirpanel_community.api_dispatches where order_id=$1 limit 1',[order.id])).rowCount)continue;
   const records=(await c.query(`select id,line_index,quantity from mirpanel_community.customer_order_deliveries d
    where order_id=$1 and ${liveDeliverySQL('d')} order by delivered_at,id`,[order.id])).rows;
   if(customerStatus(order,records)!=='completed'&&order.status!=='completed')continue;
   const invalid=[];
   for(const d of records){
    const line=lines[d.line_index],snap=order.checkout_snapshot?.items?.[d.line_index]??order.checkout_snapshot;
    const requiresAccount=line?.productId==='netflix'||snap?.readyStock||snap?.roomStock||snap?.deliveryType==='ready_account';
    if(!requiresAccount)continue; // Historical services/codes may have been fulfilled outside the cabinet.
    const [row]=await ownerCodes(c,order.user_id,d.id);
    if(!readUsableDelivery(security,row,{room:line.productId==='netflix',requiresAccount:true,legacyMessage:true}))invalid.push(d.id);
   }
   if(!invalid.length&&(records.length||order.status!=='completed'||!lines.every(x=>x.productId==='netflix')))continue;
   if(relations.renewals&&invalid.length&&(await c.query(`select 1 from mirpanel_community.subscription_renewals r join public.payment_orders o on o.id=r.order_id
    where r.source_id=any($1::uuid[]) and o.payment_confirmed and o.status not in ('rejected','cancelled','expired') limit 1`,[invalid])).rowCount)continue;
   if(!(await c.query(`select 1 from public.payment_orders o where id=$1 and status=$2 and updated_at is not distinct from $3
    and jsonb_typeof(to_jsonb(o)->'fulfillment_cancellation') is distinct from 'object' for update nowait`,[order.id,order.status,order.recovery_revision])).rowCount)continue;
   const locked=(await c.query(`select id from mirpanel_community.customer_order_deliveries d where order_id=$1
    and ${liveDeliverySQL('d')} order by delivered_at,id for update nowait`,[order.id])).rows;
   if(locked.map(x=>x.id).join()!==records.map(x=>x.id).join())continue;
   // Existing delivery IDs remain available for audit/FKs, but cannot
   // count as completed or be returned by the customer credential API.
   if(invalid.length)await c.query(`update mirpanel_community.customer_order_deliveries d set actor=$2||actor
    where id=any($1::uuid[]) and ${liveDeliverySQL('d')}`,[invalid,invalidDeliveryPrefix]);
   if(relations.rooms&&invalid.length)await c.query("update mirpanel_community.netflix_room_units set availability='review' where delivery_id=any($1::uuid[])",[invalid]);
   await c.query(`update public.payment_orders set status='approved',completed_at=null,
    checkout_snapshot=coalesce(checkout_snapshot,'{}'::jsonb)||'{"deliveryCredentialRecovery":true}'::jsonb,updated_at=clock_timestamp() where id=$1`,[order.id]);
   changed.push(order.order_code);
  }
 }});
 if(changed.length)log.info('DELIVERY_CREDENTIAL_RECOVERY',JSON.stringify({count:changed.length,orderCodes:changed}));
 return changed;
}
