// A sold Netflix room ends when its Gmail account ends. Called in the same transaction that
// binds the room to a delivery (replaces the netflix_room_bind_expiry trigger from registry v1).
// Only single-item, single-quantity, non-renewal orders take the account date.
export async function bindRoomExpiry(db,deliveryId){
 if(!deliveryId)return;
 await db.query(`update public.payment_orders o set service_expires_on=coalesce(u.stock_ends_on,g.ends_on)
  from mirpanel_community.customer_order_deliveries d
  join mirpanel_community.netflix_room_units u on u.delivery_id=d.id
  join mirpanel_community.netflix_room_groups g on g.id=u.group_id
  where d.id=$1 and o.id=d.order_id and to_jsonb(o)->>'plan_stopped_at' is null
   and (to_jsonb(o)->'plan_stop_snapshot'->>'kind') is distinct from 'netflix_monthly_conversion' and coalesce(o.quantity,1)=1 and coalesce(d.quantity,1)=1
   and (jsonb_typeof(o.checkout_snapshot->'items') is distinct from 'array' or jsonb_array_length(o.checkout_snapshot->'items')=1)
   and coalesce(o.checkout_snapshot->'items'->0->>'renewalKind','')<>'existing'
   and o.service_expires_on is distinct from coalesce(u.stock_ends_on,g.ends_on)`,[deliveryId]);
}
