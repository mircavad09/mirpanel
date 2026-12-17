import {durationOptions} from '../payment-order-duration.mjs';

// The first-page path returns IDs and distinct filter values. The existing order projection and
// authorization still load and format the selected rows.
export async function adminOrderPage(pool,filters){
 const {tab,search,productId,durationMonths,dateFrom,dateTo,methodId,sort,page,pageSize,countOnly}=filters;
 if(search||productId||durationMonths||methodId||!['all','today','renewals'].includes(tab)||(tab!=='today'&&(dateFrom||dateTo)))return null;
 const direction=sort==='oldest'?'asc':'desc';
 const todayScope=tab==='today'?`with scoped as (
  select id from public.payment_orders where completed_at >= ($3::date::timestamp at time zone 'Asia/Baku')
  union select order_id from mirpanel_community.customer_order_deliveries where delivered_at >= ($3::date::timestamp at time zone 'Asia/Baku')
  union select id from public.payment_orders where fulfillment_cancellation is not null
 ),`: 'with';
 const scope=(key)=>tab==='today'?'join scoped s on s.id='+key:'';
 const paid="(o.payment_confirmed is true or o.status in ('approved','completed'))";
 const matching=tab==='renewals'? `
   select o.id,o.completed_at as stamp from public.payment_orders o
   where o.payment_confirmed is true and o.status in('approved','reviewing','completed','new_receipt_requested')
   and coalesce(o.checkout_snapshot#>>'{epointPayment,providerStatus}','')<>'returned'
   and (o.checkout_snapshot @> '{"items":[{"renewalKind":"existing"}]}' or
     o.checkout_snapshot @> '{"items":[{"renewalKind":"new-account"}]}' or
     o.checkout_snapshot @> '{"items":[{"renewalKind":"netflix-new","netflixPurchase":true}]}' or
     (o.checkout_snapshot @> '{"recoveredRenewal":{"version":1}}' and nullif(o.checkout_snapshot#>>'{recoveredRenewal,sourceId}','') is not null))
 `:`
   ${todayScope} units as (
    select order_id,line_index,sum(quantity) delivered,max(delivered_at) last_delivery
    from mirpanel_community.customer_order_deliveries ${scope('order_id')} group by order_id,line_index
   ), deliveries as (
    select order_id,max(last_delivery) last_delivery,jsonb_object_agg(line_index,delivered) counts from units group by order_id
   ), candidates as (
    select o.id,o.completed_at,o.status,d.last_delivery,
      (o.payment_confirmed is true and u.order_id is not null) as tracked,
      case when d.last_delivery is null then false
        when o.fulfillment_cancellation is not null then not coalesce((o.fulfillment_cancellation->>'full')::boolean,false)
        when coalesce(o.checkout_snapshot#>>'{epointPayment,state}','')='awaiting_payment' then o.status='completed'
        when coalesce(o.checkout_snapshot->>'tokenPurchaseCount','0') not in ('0','false','') then true
        else not exists(
         select 1 from jsonb_array_elements(case when o.checkout_snapshot->>'cartVersion'='2'
          and jsonb_typeof(o.checkout_snapshot->'items')='array' and o.checkout_snapshot->'items'<>'[]'::jsonb
          then o.checkout_snapshot->'items'
          else jsonb_build_array(jsonb_build_object('quantity',coalesce(nullif(o.quantity,0)::text,nullif(o.checkout_snapshot->>'quantity','0'),'1'))) end)
          with ordinality l(item,n)
         where coalesce((d.counts->>((l.n-1)::text))::numeric,0)<coalesce((l.item->>'quantity')::numeric,1)
        ) end delivered,
      (o.fulfillment_cancellation->>'at')::timestamptz cancelled_at
    from public.payment_orders o ${scope('o.id')} left join deliveries d on d.order_id=o.id
    left join mirpanel_community.community_order_owners u on u.order_id=o.id
    where ${paid} and o.status in('approved','reviewing','completed','new_receipt_requested')
   )
   select id,case when delivered then coalesce(cancelled_at,last_delivery) else completed_at end stamp
   from candidates
   where delivered or (status in('approved','completed') and completed_at is not null
     and (status='completed' or (not tracked and last_delivery is null)))
 `;
 if(countOnly && tab==='all'){
  const {rows:[{total}]}=await pool.query(`select count(*)::int as total from (${matching}) eligible`);
  return {total};
 }
 const dates=tab==='today'?[dateFrom||filters.today,dateTo||filters.today]:[];
 const params=[pageSize,(page-1)*pageSize,...dates];
 const {rows}=await pool.query(`with eligible as materialized (${matching}), filtered as materialized (
  select * from eligible ${dates.length?"where stamp >= ($3::date::timestamp at time zone 'Asia/Baku') and stamp < (($4::date+1)::timestamp at time zone 'Asia/Baku')":''}
 ), slice as (
  select id,stamp from filtered order by stamp ${direction} nulls last,id ${direction} limit $1 offset $2
 )
 select (select count(*)::int from filtered) total,
 coalesce((select jsonb_agg(to_jsonb(plan)) from (select distinct o.duration_months,o.plan_name
   from filtered f join public.payment_orders o on o.id=f.id) plan),'[]'::jsonb) plans,
  coalesce((select jsonb_agg(id order by stamp ${direction} nulls last,id ${direction}) from slice),'[]'::jsonb) ids`,params);
 const {ids,total,plans}=rows[0];
 return {ids,total,durations:durationOptions(plans)};
}

export async function buildAdminListIndexes(pool,signal){
 const indexes=[
  'create index concurrently if not exists admin_order_deliveries_date_idx on mirpanel_community.customer_order_deliveries(delivered_at,order_id)',
  'create index concurrently if not exists admin_orders_completion_date_idx on public.payment_orders(completed_at,id) where completed_at is not null',
  'create index concurrently if not exists admin_directory_created_idx on mirpanel_community."user"("createdAt" desc,id)'
 ];
 for(const sql of indexes){
  if(signal?.aborted)return;
  await pool.query(sql);
 }
}
