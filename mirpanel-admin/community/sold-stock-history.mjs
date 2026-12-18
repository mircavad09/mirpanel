import {deliveryLines} from './order-delivery.mjs';

const S='mirpanel_community.';
const mask=email=>typeof email==='string'&&email.includes('@')?email.slice(0,1)+'•••@•••':null;
const identity=value=>String(value??'').trim().normalize('NFKC').toLowerCase();
export function summarizeSoldMatches(rows){
 const buyers=new Map(),seen=new Set(),results=[];
 for(const row of [...rows].sort((a,b)=>new Date(b.soldAt)-new Date(a.soldAt)||
  String(a.eventId??'').localeCompare(String(b.eventId??'')))){
  const {kind,id,eventId,saleKey,productId,product,email,room,orderCode,plan,soldAt,customer,memberNumber,customerKey,type,oldAccount}=row;
  const key=identity(email)||id;
  const group=buyers.get(key)||new Set();if(customerKey)group.add(customerKey);buyers.set(key,group);
  const event=eventId&&[type,id,eventId].join(':');
  if(event&&seen.has(event))continue;if(event)seen.add(event);
  results.push({kind,id,eventId,saleKey,productId,product,email,room,orderCode,plan,soldAt,customer,memberNumber,customerId:customerKey,type,oldAccount});
 }
 return {results,customerCount:Math.max(0,...[...buyers.values()].map(group=>group.size))};
}
function decode(security,cipher,id){
 if(!cipher)return null;
 try{const data=JSON.parse(security.decryptSecret(cipher));return data.id===id?data:null;}catch{return null;}
}

// Read-only projection. The stock records and their allocation flags stay authoritative.
export async function soldStockHistory(db,security,{productId=null,search=null,events:includeEvents=false}={}){
 const {rows:[tables]}=await db.query(`select
 to_regclass('${S}problem_stock_deliveries') replacement,to_regclass('${S}netflix_room_assignment_history') rooms,
 to_regclass('${S}assigned_stock_events') assigned,to_regclass('${S}netflix_room_units') netflix,
 to_regclass('${S}netflix_room_legacy') legacy,to_regclass('${S}ready_stock_management') management`);
 const sources=[];
 if(tables.replacement)sources.push(`select old_unit_id unit_id,order_id,delivery_id,user_id,created_at,id event_id,cipher,
  (select count(distinct order_id)::int from ${S}problem_stock_deliveries same where same.request_id=p.request_id) order_count,
  null::text stored_code, null::uuid assignment_id,null::uuid new_unit_id, 1 priority from ${S}problem_stock_deliveries p`);
 if(includeEvents&&tables.replacement)sources.push(`select coalesce(new_unit_id,old_unit_id),order_id,delivery_id,user_id,created_at,id,cipher,
  null::int,null::text,null::uuid,new_unit_id,5 from ${S}problem_stock_deliveries`);
 if(includeEvents&&tables.assigned)sources.push(`select e.new_unit_id,e.order_id,d.id,e.user_id,e.created_at,e.id,e.previous_cipher,
  null::int,e.order_code,e.assignment_id,e.old_unit_id,6 from ${S}assigned_stock_events e
  left join ${S}customer_order_deliveries d on d.id=e.assignment_id where e.old_unit_id<>e.new_unit_id`);
 if(includeEvents){
  for(const [relation,filter] of [['ready_stock_units','u.product_id=$1'],...(tables.netflix?[['netflix_room_units',"$1='netflix'"]]:[])]){
   sources.push(`select u.id,d.order_id,d.id,own.user_id,d.delivered_at,d.id,d.message_cipher,null::int,null::text,null::uuid,null::uuid,7
    from ${S}${relation} u join ${S}customer_order_deliveries d on d.id=u.delivery_id
    left join ${S}community_order_owners own on own.order_id=d.order_id where ($1::text is null or ${filter})
    ${tables.replacement?`and not exists(select 1 from ${S}problem_stock_deliveries p where p.new_unit_id=u.id and p.delivery_id=d.id)`:''}
    ${tables.assigned?`and not exists(select 1 from ${S}assigned_stock_events e where e.new_unit_id=u.id and e.assignment_id=d.id and e.old_unit_id<>e.new_unit_id)`:''}`);
  }
  if(tables.management)sources.push(`select u.id,null::uuid,null::uuid,m.user_id,m.assigned_at,m.assignment_id,m.message_cipher,
   null::int,'RGA'||replace(m.assignment_id::text,'-',''),m.assignment_id,null::uuid,7
   from ${S}ready_stock_management m join ${S}ready_stock_units u on u.id=m.unit_id
   where m.assignment_id is not null and ($1::text is null or u.product_id=$1)
   ${tables.assigned?`and not exists(select 1 from ${S}assigned_stock_events e where e.new_unit_id=u.id and e.assignment_id=m.assignment_id and e.old_unit_id<>e.new_unit_id)`:''}`);
  if(tables.legacy&&tables.netflix)sources.push(`select r.id,null::uuid,null::uuid,a.user_id,a.created_at,a.id,a.message_cipher,
   null::int,coalesce(to_jsonb(a)->>'order_number','LEG'||replace(a.id::text,'-','')),a.id,null::uuid,7
   from ${S}netflix_room_legacy a join ${S}netflix_room_units r on (to_jsonb(r)->>'legacy_assignment_id')=a.id::text
   where ($1::text is null or $1='netflix')
   ${tables.assigned?`and not exists(select 1 from ${S}assigned_stock_events e where e.new_unit_id=r.id and e.assignment_id=a.id and e.old_unit_id<>e.new_unit_id)`:''}`);
 }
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
 select ${includeEvents?'':'distinct on (unit_id,coalesce(delivery_id::text,order_id::text,stored_code))'} *
 from events where order_id is not null or stored_code is not null
 order by unit_id,coalesce(delivery_id::text,order_id::text,stored_code),priority,created_at desc,event_id desc
 )
 select h.*,coalesce(o.order_code::text,h.stored_code) order_code,
  o.checkout_snapshot,coalesce(o.plan_name,${tables.management?"m.plan_snapshot->>'planName',":''}${tables.legacy?"to_jsonb(legacy)->>'plan_name',":''}null) plan_name,
  o.product_id order_product,o.product_title,o.amount,o.quantity,d.line_index,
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
 const archived=includeEvents?new Set(rows.filter(row=>row.priority===1).map(row=>row.unit_id+':'+row.delivery_id)):null;
 return rows.flatMap(row=>{
  const change=[1,5].includes(row.priority)?decode(security,row.cipher,row.event_id):null;
  const audit=change?.deliveryId===row.delivery_id&&change?.orderId===row.order_id&&change?.userId===row.user_id?change:null;
  let previous;
  if([3,6].includes(row.priority)&&row.cipher){
   try{previous=JSON.parse(security.decryptSecret(row.cipher));}catch{}
  }
  const stock=decode(security,(row.priority===3?previous?.stock:null)||row.stock_cipher,row.unit_id);
  const room=audit?.credentialAudit?.fields?.roomName?.previous||(row.priority===3?previous?.name:null)||row.room_name;
  const pin=audit?.credentialAudit?.fields?.roomCode?.previous||decode(security,previous?.pin||row.pin_cipher,row.unit_id)?.pin;
  const account=stock?.account||decode(security,(row.priority===3?previous?.account:null)||row.account_cipher,row.group_id);
  const delivered=row.priority===7?decode(security,row.cipher,row.event_id):null;
  const email=(row.priority===5?audit?.credentials?.email:audit?.oldEmail||audit?.credentialAudit?.fields?.email?.previous)
   ||delivered?.email||account?.email||'';
  const destination=audit?.credentials?.email||decode(security,row.next_stock_cipher,row.new_unit_id)?.account?.email
   ||decode(security,row.next_account_cipher,row.next_group_id)?.email;
  if(!row.product_id||!row.order_code)return [];
  const item=deliveryLines({...row,product_id:row.order_product})[row.line_index??0];
  const kind=row.product_id==='netflix'?'room':'account',saleKey=String(row.delivery_id||row.order_id||row.order_code);
  const result={kind,id:row.unit_id,saleKey,productId:row.product_id,email,room,orderCode:row.order_code,
   plan:item?.planName||row.plan_name||null,soldAt:row.sold_at,customer:row.customer,memberNumber:row.member_number,
   ...(row.priority===4?{problemPending:true,pendingDeliveryId:row.delivery_id}:{}),
   ...([1,3].includes(row.priority)?{replacement:{at:row.created_at,orders:row.order_count},destination:mask(destination)}:{})};
  if(includeEvents){
   if(row.priority===5&&!audit)return [];
   if(row.priority===4||row.priority===2&&archived.has(row.unit_id+':'+row.delivery_id))return [];
   const type=[5,6].includes(row.priority)?'replacement':row.priority===7?'sale':'replaced';
   if(search&&!search([email,account?.username,account?.login,row.unit_id,row.group_id,room,row.order_code,row.member_number,row.customer]))return [];
   return [{...result,eventId:row.event_id,type,customerKey:row.user_id,product:item?.title||row.product_title||row.product_id,
    soldAt:row.created_at||row.sold_at,...(type==='replacement'?{oldAccount:audit?.oldEmail||
     audit?.credentialAudit?.fields?.email?.previous||decode(security,previous?.stock,row.new_unit_id)?.account?.email||
     destination||null}:{}),...(row.priority===5?{room:audit.credentials?.roomName}: {})}];
  }
  if(search&&!search([email,room,pin,row.order_code]))return [];
  return [result];
 });
}
