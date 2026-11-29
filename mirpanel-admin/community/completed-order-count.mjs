import {customerStatus} from './order-delivery.mjs';
// Read-only public aggregate. Reuse the customer completion rule, not paid units
// or approved-payment counts. Never load credentials, messages or customer IDs.
export async function completedOrderCount(pool){
 const {rows}=await pool.query(`select o.status,o.payment_confirmed,o.quantity,
 case when o.fulfillment_cancellation is null then null else jsonb_build_object('full',o.fulfillment_cancellation->'full') end fulfillment_cancellation,
 jsonb_build_object('cartVersion',o.checkout_snapshot->'cartVersion',
 'items',case when jsonb_typeof(o.checkout_snapshot->'items')='array' then (select jsonb_agg(jsonb_build_object('quantity',x->'quantity')) from jsonb_array_elements(o.checkout_snapshot->'items') x) else null end,
 'quantity',o.checkout_snapshot->'quantity','tokenPurchaseCount',o.checkout_snapshot->'tokenPurchaseCount',
 'epointPayment',jsonb_build_object('state',o.checkout_snapshot->'epointPayment'->'state','attemptAbandoned',o.checkout_snapshot->'epointPayment'->'attemptAbandoned','providerStatus',o.checkout_snapshot->'epointPayment'->'providerStatus','cancelled',o.checkout_snapshot->'epointPayment'->'cancelled')) checkout_snapshot,
 coalesce(d.records,'[]'::jsonb) records
 from public.payment_orders o left join lateral (select jsonb_agg(jsonb_build_object('line_index',line_index,'quantity',quantity)) records from mirpanel_community.customer_order_deliveries where order_id=o.id) d on true
 where o.status in ('approved','completed') or o.payment_confirmed is true`);
 return rows.filter(o=>customerStatus(o,o.records)==='completed').length;
}
