import {deliveryLines} from './order-delivery.mjs';

const S='mirpanel_community.';
const mask=email=>typeof email==='string'&&email.includes('@')?email.slice(0,1)+'•••@•••':null;
function decode(security,cipher,id){
 if(!cipher)return null;
 try{const data=JSON.parse(security.decryptSecret(cipher));return data.id===id?data:null;}catch{return null;}
}

// Read-only projection. The stock records and their allocation flags stay authoritative.
export async function soldStockHistory(db,security,{productId=null,search=null}={}){
 const {rows:[tables]}=await db.query(`select
 to_regclass('${S}problem_stock_deliveries') replacement,to_regclass('${S}netflix_room_assignment_history') rooms,
 to_regclass('${S}assigned_stock_events') assigned,to_regclass('${S}netflix_room_units') netflix,
 to_regclass('${S}netflix_room_legacy') legacy,to_regclass('${S}ready_stock_management') management`);
 const sources=[];
 if(tables.replacement)sources.push(`select old_unit_id unit_id,order_id,delivery_id,user_id,created_at,id event_id,cipher,
  (select count(distinct order_id)::int from ${S}problem_stock_deliveries same where same.request_id=p.request_id) order_count,
  null::text stored_code, null::uuid assignment_id,null::uuid new_unit_id, 1 priority from ${S}problem_stock_deliveries p`);
 if(tables.rooms)sources.push(`select h.room_id unit_id,d.order_id,h.delivery_id,own.user_id,h.created_at,h.id event_id,null::text cipher,null::int order_count,null::text stored_code,null::uuid assignment_id,null::uuid new_unit_id,2 priority
  from ${S}netflix_room_assignment_history h join ${S}customer_order_deliveries d on d.id=h.delivery_id
  left join ${S}community_order_owners own on own.order_id=d.order_id`);
 if(tables.assigned)sources.push(`select e.old_unit_id unit_id,e.order_id,d.id delivery_id,e.user_id,e.created_at,e.id event_id,e.previous_cipher cipher,1 order_count,e.order_code stored_code,e.assignment_id,e.new_unit_id,3 priority
  from ${S}assigned_stock_events e left join ${S}customer_order_deliveries d on d.id=e.assignment_id
  where e.old_unit_id<>e.new_unit_id`);
 // Quarantine can retain the delivery link for buyers who still use the original credentials.
 if(tables.management)sources.push(`select u.id,d.order_id,d.id,own.user_id,d.delivered_at,d.id,null::text,null::int,
  null::text,null::uuid,null::uuid,4
  from ${S}ready_stock_management m join ${S}ready_stock_units u on u.id=m.unit_id
  join ${S}customer_order_deliveries d on d.id=u.delivery_id
  left join ${S}community_order_owners own on own.order_id=d.order_id
  where m.deleted_at is not null and m.actor_ref like 'problem-stock:%' and ($1::text is null or u.product_id=$1)`);
 if(tables.netflix&&tables.replacement)sources.push(`select r.id,d.order_id,d.id,own.user_id,d.delivered_at,d.id,null::text,null::int,
  null::text,null::uuid,null::uuid,4
  from ${S}netflix_room_units r join ${S}customer_order_deliveries d on d.id=r.delivery_id
  left join ${S}community_order_owners own on own.order_id=d.order_id
  where ($1::text is null or $1='netflix') and r.availability='review' and exists(
   select 1 from ${S}netflix_room_units old_room join ${S}problem_stock_deliveries p on p.old_unit_id=old_room.id
   where old_room.group_id=r.group_id)`);
 if(!sources.length)return [];
 const {rows}=await db.query(`with events as (${sources.join(' union all ')}), history as (
 select distinct on (unit_id,coalesce(delivery_id::text,order_id::text,stored_code)) *
 from events where order_id is not null or stored_code is not null
 order by unit_id,coalesce(delivery_id::text,order_id::text,stored_code),priority,created_at desc,event_id desc
 )
 select h.*,coalesce(o.order_code::text,h.stored_code) order_code,
  o.checkout_snapshot,o.plan_name,o.product_id order_product,o.amount,o.quantity,d.line_index,
  coalesce(d.delivered_at,${tables.management?'m.assigned_at,':''}${tables.legacy?'legacy.created_at,':''}o.created_at) sold_at,
  person.name customer,n.member_number::text member_number,
  coalesce(u.product_id,${tables.netflix?"case when r.id is not null then 'netflix' end,":''}o.product_id) product_id,
  u.message_cipher stock_cipher,next_unit.message_cipher next_stock_cipher,
  ${tables.netflix?'next_group.account_cipher next_account_cipher,next_group.id next_group_id':'null next_account_cipher,null next_group_id'},${tables.netflix?'r.room_name,r.pin_cipher,g.account_cipher,g.id group_id':'null room_name,null pin_cipher,null account_cipher,null group_id'}
 from history h left join ${S}ready_stock_units u on u.id=h.unit_id
 left join ${S}ready_stock_units next_unit on next_unit.id=h.new_unit_id
 ${tables.management?`left join ${S}ready_stock_management m on m.unit_id=u.id and m.assignment_id=h.assignment_id`:''}
 ${tables.netflix?`left join ${S}netflix_room_units r on r.id=h.unit_id left join ${S}netflix_room_groups g on g.id=r.group_id
 left join ${S}netflix_room_units next_room on next_room.id=h.new_unit_id
 left join ${S}netflix_room_groups next_group on next_group.id=next_room.group_id`:''}
 ${tables.legacy?`left join ${S}netflix_room_legacy legacy on legacy.id=h.assignment_id`:''}
 left join public.payment_orders o on o.id=h.order_id
 left join ${S}customer_order_deliveries d on d.id=h.delivery_id
 left join ${S}"user" person on person.id=h.user_id
 left join ${S}community_member_numbers n on n.user_id=h.user_id
 where ($1::text is null or coalesce(u.product_id,${tables.netflix?"case when r.id is not null then 'netflix' end,":''}o.product_id)=$1)
 order by h.created_at desc,h.unit_id,order_code nulls last`,[productId]);
 return rows.flatMap(row=>{
  const change=row.priority===1?decode(security,row.cipher,row.event_id):null;
  const audit=change?.deliveryId===row.delivery_id&&change?.orderId===row.order_id?change:null;
  let previous;
  if(row.priority===3&&row.cipher){
   try{previous=JSON.parse(security.decryptSecret(row.cipher));}catch{}
  }
  const stock=decode(security,previous?.stock||row.stock_cipher,row.unit_id);
  const room=audit?.credentialAudit?.fields?.roomName?.previous||previous?.name||row.room_name;
  const pin=audit?.credentialAudit?.fields?.roomCode?.previous||decode(security,previous?.pin||row.pin_cipher,row.unit_id)?.pin;
  const email=audit?.oldEmail||stock?.account?.email||decode(security,previous?.account||row.account_cipher,row.group_id)?.email||'';
  const destination=audit?.credentials?.email||decode(security,row.next_stock_cipher,row.new_unit_id)?.account?.email
   ||decode(security,row.next_account_cipher,row.next_group_id)?.email;
  if(!row.product_id||!row.order_code)return [];
  const item=deliveryLines({...row,product_id:row.order_product})[row.line_index??0];
  const kind=row.product_id==='netflix'?'room':'account',saleKey=String(row.delivery_id||row.order_id||row.order_code);
  const result={kind,id:row.unit_id,saleKey,productId:row.product_id,email,room,orderCode:row.order_code,
   plan:item?.planName||row.plan_name||null,soldAt:row.sold_at,customer:row.customer,memberNumber:row.member_number,
   ...(row.priority===4?{problemPending:true,pendingDeliveryId:row.delivery_id}:{}),
   ...([1,3].includes(row.priority)?{replacement:{at:row.created_at,orders:row.order_count},destination:mask(destination)}:{})};
  if(search&&!search([email,room,pin,row.order_code]))return [];
  return [result];
 });
}
