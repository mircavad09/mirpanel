import {retainedDeliverySQL} from './completed-refund-units.mjs';
import {exactExpiry} from './renewal-timing.mjs';
import {roomPaidPeriod} from './netflix-room-paid-period.mjs';
import {legacyInstalled} from './netflix-room-legacy.mjs';
import {roomSalesInstalled} from './netflix-room-sale.mjs';
import {replacementHeld} from './replacement-stock-hold.mjs';
export async function roomStates(db,{groupId=null,roomId=null,deliveryId=null,deliveryIds=null,roomIds=null,lock=false,allowReplacementHold=false}={}){
 const legacy=await legacyInstalled(db);
 const managed=await roomSalesInstalled(db);
 const {rows}=await db.query(`select r.*,r.stock_ends_on::text stock_end,g.account_cipher,g.ends_on::text group_end,g.created_at stock_created_at,
  ${legacy?"a.paid_until::text legacy_paid_until,a.created_at bound_at,to_jsonb(a)->>'order_number' legacy_order_number,to_jsonb(a)->>'plan_name' legacy_plan_name,to_jsonb(a)->>'duration_months' legacy_months,":''}
  ${managed?'s.unexpired,s.synthetic,s.held,s.assigned,(v.id is not null) sellable,':''}
  d.line_index,d.delivered_at,d.message_cipher,d.quantity delivery_quantity,o.quantity order_quantity,o.service_expires_on::text,to_jsonb(o)->'plan_stop_snapshot' plan_stop,
  coalesce(to_jsonb(d)->>'service_expires_at',case when o.quantity=1 and
   (jsonb_typeof(o.checkout_snapshot->'items') is distinct from 'array' or jsonb_array_length(o.checkout_snapshot->'items')=1)
   then to_jsonb(o)->>'service_expires_at' end) exact_expiry,
  o.product_id,o.checkout_snapshot,o.duration_months,o.plan_name,o.order_code::text order_code,
  hist.source_id::text historical_source_id,hist.expires_on::text historical_paid_until,origin.order_code::text historical_order_code,
  ${legacy?'coalesce(a.user_id,l.user_id)':'l.user_id'} user_id,n.member_number::text,customer.name customer_name,public.payment_baku_date()::text today,
  (o.status not in ('cancelled','canceled','rejected','expired','refunded','returned','failed') and ${retainedDeliverySQL('o','d')} and
   (o.payment_confirmed or o.status in ('approved','completed'))) purchase_paid,
  coalesce((select jsonb_agg(jsonb_build_object('base',v.base_expires_on,'orderId',v.order_id,'expiresOn',v.expires_on,
   'paidOn',(case when exists(select 1 from jsonb_array_elements(coalesce(ro.checkout_snapshot->'items','[]'::jsonb)) item where item->>'renewalKind'='existing') then (select max(rd.delivered_at) from mirpanel_community.customer_order_deliveries rd where rd.order_id=ro.id) else coalesce(ro.completed_at,ro.created_at) end at time zone 'Asia/Baku')::date,
   'months',case when v.period_unit='months' then v.period_count end,'confirmed',true)
   order by v.base_expires_on,v.order_id)
   from mirpanel_community.subscription_renewals v join public.payment_orders ro on ro.id=v.order_id
   where (not exists(select 1 from jsonb_array_elements(coalesce(ro.checkout_snapshot->'items','[]'::jsonb)) item where item->>'renewalKind'='existing') or v.expires_on is not null) and v.source_id=r.delivery_id and v.user_id=l.user_id and ro.status not in ('cancelled','canceled','rejected','expired','refunded','returned','failed')
    and to_jsonb(ro)->>'fulfillment_cancellation' is null
    and (ro.payment_confirmed or ro.status in ('approved','completed'))),'[]') renewals
  from mirpanel_community.netflix_room_units r join mirpanel_community.netflix_room_groups g on g.id=r.group_id
  left join mirpanel_community.customer_order_deliveries d on d.id=r.delivery_id
  left join public.payment_orders o on o.id=d.order_id
  left join mirpanel_community.community_order_owners l on l.order_id=o.id
  left join lateral (select v.source_id,max(v.expires_on)::date expires_on
    from mirpanel_community.subscription_renewals v
    join public.payment_orders p on p.id=v.order_id
    join mirpanel_community.community_order_owners po on po.order_id=p.id and po.user_id=v.user_id
    where v.source_id::text=o.checkout_snapshot->'items'->d.line_index->>'restockHistoricalSourceId'
     and o.payment_confirmed and to_jsonb(o)->>'fulfillment_cancellation' is null
     and v.user_id=l.user_id and v.expires_on is not null and p.payment_confirmed
     and p.status not in ('cancelled','canceled','expired','returned','refunded','failed','rejected')
     and to_jsonb(p)->>'fulfillment_cancellation' is null group by v.source_id) hist on true
  left join public.payment_orders origin on origin.id=hist.source_id
  ${legacy?'left join mirpanel_community.netflix_room_legacy a on a.id=r.legacy_assignment_id':''}
  left join mirpanel_community.community_member_numbers n on n.user_id=${legacy?'coalesce(a.user_id,l.user_id)':'l.user_id'}
  left join mirpanel_community."user" customer on customer.id=${legacy?'coalesce(a.user_id,l.user_id)':'l.user_id'}
  ${managed?'join mirpanel_community.netflix_room_sale_state s on s.id=r.id left join mirpanel_community.netflix_room_sellable v on v.id=r.id':''}
  where ($1::uuid is null or r.group_id=$1) and ($2::uuid is null or r.id=$2)
   and ($3::uuid is null or r.delivery_id=$3) and ($4::uuid[] is null or r.delivery_id=any($4))
   and ($5::uuid[] is null or r.id=any($5))
  order by r.group_id,r.room_key,r.id ${lock?'for update of r':''}`,[groupId,roomId,deliveryId,deliveryIds,roomIds]);
 return rows.map(room=>{
  if(room.historical_source_id)room.order_code=room.historical_order_code;
  const conversion=room.plan_stop?.kind==='netflix_monthly_conversion';
  const period=room.plan_stop?.expiresOn&&!conversion?{expiresOn:room.plan_stop.expiresOn,months:room.plan_stop.used}:room.legacy_paid_until||room.historical_paid_until?{expiresOn:room.legacy_paid_until||room.historical_paid_until,renewed:!!room.historical_paid_until}:room.purchase_paid&&room.user_id?roomPaidPeriod(room):null;
  const line=room.checkout_snapshot?.items?.[room.line_index];
  const paidUntilAt=period&&!room.legacy_paid_until
   ?((!conversion||room.plan_stop.index===Number(room.line_index??0)&&period.expiresOn===room.plan_stop.expiresOn?room.plan_stop?.cutoffAt:null)||exactExpiry({expiresOn:period.expiresOn,explicitAt:room.exact_expiry||line?.serviceExpiresAt}).at):null;
  const active=!!period&&(room.today<period.expiresOn||room.today===period.expiresOn&&
   (!paidUntilAt||Date.parse(paidUntilAt)>Date.now()));
  room.paidUntilAt=paidUntilAt;
  if(!allowReplacementHold&&replacementHeld(room)&&!room.delivery_id&&!room.legacy_assignment_id)
   return {...room,period,active,held:true,sellable:false,state:'reserved'};
  if(room.legacy_paid_until)return {...room,period,active,state:active?'paid':'expired'};
  if(managed&&!room.assigned){
   const state=room.synthetic?'synthetic':room.held?'reserved':!room.unexpired?'expired':room.sellable?'free':'review';
   return {...room,period,active,state};
  }
  const review=room.delivery_id?!period:room.availability==='review';
  const state=review?'review':!room.delivery_id?'free':!active?'expired':period.months>1||period.renewed?'paid':'sold';
  return {...room,period,active,state};
 });
}
export const roomStateLabels={review:'Yoxlama tələb olunur',free:'Satılmayıb',reserved:'Rezerv edilib',synthetic:'Sınaq — satışdan kənar',sold:'Satılıb / yenilənmə gözlənilir',paid:'Ödəniş edib, ödənilmiş müddəti davam edir',expired:'Müddəti bitib, yenilənməyib'};
