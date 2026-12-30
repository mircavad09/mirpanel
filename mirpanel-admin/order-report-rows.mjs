// BR-1 (C10-C13): the order report reads its range with one query. The accepted terms (`orderConsent`, about 7.5 KB in
// every order) stay in the database: the report never uses them, and reading them three times was most of its transfer.
import {customerStatus} from './community/order-delivery.mjs';
import {liveDeliverySQL} from './community/delivery-credentials.mjs';

const D='mirpanel_community.customer_order_deliveries';
// Columns are only ever added, so a "yes" stays true for the life of the process.
const planStops=new WeakSet();
async function planStopColumns(pool){
 if(planStops.has(pool))return true;
 const {rows:[found]}=await pool.query("select count(*)=3 ready from pg_attribute where attrelid=to_regclass('public.payment_orders') and attname in ('plan_stop_snapshot','plan_stopped_at','recognized_amount') and not attisdropped");
 if(found.ready)planStops.add(pool);
 return found.ready;
}

// One row per order, in the shape PostgREST gives (numbers and ISO dates), with its delivery facts beside it.
export async function reportOrderRows(pool,{since=null,until=null,statuses,cancelled=false,search='',methodId=''}){
 const stops=await planStopColumns(pool),args=[statuses],value=x=>'$'+args.push(x);
 const where=['o.status=any($1::text[])',cancelled?"(o.status in ('approved','completed','cancelled') or o.payment_confirmed is true)":"(o.status in ('approved','completed') or o.payment_confirmed is true)"];
 if(search)where.push('o.order_code ilike '+value('%'+search+'%'));
 if(methodId)where.push('o.method_id='+value(methodId)+'::uuid');
 let inRange='true';
 if(since){
  const from=value(since)+'::timestamptz',to=until&&value(until)+'::timestamptz';
  inRange=to
   ?`(o.completed_at>=${from} and o.completed_at<${to} or o.completed_at>=${to} and o.status='cancelled' or o.completed_at is null and o.created_at>=${from} and o.created_at<${to})`
   :`(o.completed_at>=${from} or o.completed_at is null and o.created_at>=${from})`;
  // Approved before the range, delivered or cancelled inside it.
  where.push(`(${inRange} or recent.last_delivery>=${from} or (o.fulfillment_cancellation->>'at')::timestamptz>=${from})`);
 }
 const stopped="(o.plan_stopped_at is not null or o.plan_stop_snapshot->>'kind'='netflix_monthly_conversion')";
 const {rows}=await pool.query(`select to_jsonb(x) as row from (
  select o.id,o.order_code,o.product_id,o.product_title,o.plan_id,o.canonical_plan_id,o.plan_name,o.duration_months,o.status,o.completed_at,o.created_at,o.approved_at,
   o.payment_confirmed,o.amount,o.sale_price_snapshot,o.cost_price_snapshot,o.profit_snapshot,o.quantity,o.currency,o.payment_source,o.cost_source,o.cost_lines_snapshot,
   o.fulfillment_cancellation,o.method_id,o.method_name_snapshot,o.method_last4_snapshot,
   case when jsonb_typeof(o.checkout_snapshot)='object' then o.checkout_snapshot-'orderConsent' else o.checkout_snapshot end as checkout_snapshot,
   ${stops?`case when ${stopped} then o.plan_stop_snapshot end as plan_stop_snapshot,case when ${stopped} then to_jsonb(o.plan_stopped_at) end as plan_stopped_at,case when ${stopped} then o.recognized_amount::text end as recognized_amount,`:''}
   coalesce(${inRange},false) as in_range,recent.last_delivery,
   (select jsonb_agg(jsonb_build_object('line_index',d.line_index,'quantity',d.quantity)) from ${D} d where d.order_id=o.id and ${liveDeliverySQL('d')}) as deliveries
  from public.payment_orders o
  left join (select d.order_id,max(d.delivered_at) as last_delivery from ${D} d group by d.order_id) recent on recent.order_id=o.id
  where ${where.join(' and ')}) x`,args);
 const completions=new Map(),kept=[];
 for(const {row:{in_range,last_delivery,deliveries,...order}} of rows){
  // The same rule as adminDeliveryCompletions, on the rows already read.
  const done=last_delivery&&customerStatus(order,deliveries||[])==='completed';
  if(done)completions.set(order.id,new Date(order.fulfillment_cancellation?.at||last_delivery).toISOString());
  if(!in_range&&!done)continue;
  kept.push({...order,cart_items:order.checkout_snapshot?.items??null,snapshot_product:order.checkout_snapshot?.productId??null});
 }
 return {rows:kept,completions};
}
