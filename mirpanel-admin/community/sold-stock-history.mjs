import {bakuDate} from '../payment-order-lifecycle.mjs';
import {subscriptionReminderEntries} from './subscriptions.mjs';
import {deliveryLines} from './order-delivery.mjs';

const S='mirpanel_community.';
const mask=email=>typeof email==='string'&&email.includes('@')?email.slice(0,1)+'•••@•••':null;
const identity=value=>String(value??'').trim().normalize('NFKC').toLowerCase();
export function summarizeSoldMatches(rows){
 const buyers=new Map(),seen=new Set(),results=[],accounts=new Map();
 // A sale that still runs on this e-mail (a new password or another room) is not a broken account.
 const place=row=>JSON.stringify([identity(row.email)||row.id,String(row.saleKey||row.orderCode||row.eventId||row.id)]);
 const working=new Set(rows.filter(row=>row.type==='replacement'&&!row.chain?.after&&!row.problemPending).map(place));
 for(const row of [...rows].sort((a,b)=>new Date(b.soldAt)-new Date(a.soldAt)||
  String(a.eventId??'').localeCompare(String(b.eventId??'')))){
  const {kind,id,eventId,saleKey,productId,product,email,room,orderCode,plan,soldAt,replacedAt,expiresOn,customer,memberNumber,customerKey,type,oldAccount,chain,problemPending,pendingDeliveryId,replacementEventId,active,shared}=row;
  const account=identity(email)||id;
  const group=buyers.get(account)||{customers:new Set(),sales:new Set(),replacements:new Set(),orderCodes:new Set(),email,shared};
  buyers.set(account,group);
  const sale=String(saleKey||orderCode||eventId||id);
  if(type==='sale'||['replaced','pending'].includes(type)&&!chain?.before){
   if(customerKey)group.customers.add(customerKey);
   group.sales.add(sale);if(orderCode)group.orderCodes.add(String(orderCode));
  }
  if(type==='replacement'||chain?.before)group.replacements.add(sale);
  const event=eventId&&[type,id,eventId].join(':');
  if(event&&seen.has(event))continue;if(event)seen.add(event);
  const summary=accounts.get(account)||{email,sales:0,problem:0,active:0,replacements:0,seen:new Set()};
  accounts.set(account,summary);
  if(!summary.seen.has(sale)){
   summary.seen.add(sale);summary.sales++;
   if(!working.has(place(row))&&(type==='replaced'||chain?.after||problemPending))summary.problem++;
   else if(active!==false)summary.active++;
   if(type==='replacement'||chain?.before)summary.replacements++;
  }
  results.push({kind,id,eventId,saleKey,productId,product,email,room,orderCode,plan,soldAt,replacedAt,expiresOn,customer,memberNumber,customerId:customerKey,type,oldAccount,chain,problemPending,pendingDeliveryId,replacementEventId,active,shared});
 }
 const warnings=[...buyers.values()].flatMap(({customers,sales,replacements,orderCodes,email,shared})=>{
  if(shared)return [{kind:'shared',email,...shared}];
  return customers.size>1?[{kind:'duplicate',email,customers:customers.size,sales:sales.size,replacements:replacements.size,orderCodes:[...orderCodes].sort()}]:[];
 });
 return {results,accountSummary:[...accounts.values()].map(({seen,...value})=>value),customerCount:Math.max(0,...[...buyers.values()].map(group=>group.customers.size)),warnings};
}

// Follow a delivery's recorded transitions in order. A room or stock unit
// alone is not an identity: a shared login can belong to different buyers.
export function replacementChain(edges,entry){
 let index=edges.findIndex(edge=>edge.eventId===entry.eventId && entry.type==='replaced');
 if(index<0)index=edges.findIndex(edge=>edge.fromId===entry.id&&identity(edge.from)===identity(entry.email));
 let before=index>0?edges[index-1]:null,after=index<0?null:edges[index];
 if(!after)before=edges.findLast(edge=>edge.toId===entry.id&&identity(edge.to)===identity(entry.email));
 if(before&&identity(before.to)!==identity(entry.email))before=null;
 const flow=edges.map(({from,to,at,orderCode,customer,memberNumber})=>({from,to,at,orderCode,customer,memberNumber}));
 if(!before&&!after)return null;
 const step=edge=>({from:edge.from,to:edge.to,at:edge.at,orderCode:edge.orderCode});
 return {before:before&&step(before),after:after&&step(after),flow};
}
function decode(security,cipher,id){
 if(!cipher)return null;
 try{const data=JSON.parse(security.decryptSecret(cipher));return data.id===id?data:null;}catch{return null;}
}

// Read-only projection. The stock records and their allocation flags stay authoritative.
export async function soldStockHistory(db,security,{productId=null,search=null,events:includeEvents=false,relatedResults=null}={}){
 const {rows:[tables]}=await db.query(`select
 to_regclass('${S}problem_stock_deliveries') replacement,to_regclass('${S}netflix_room_assignment_history') rooms,
 to_regclass('${S}assigned_stock_events') assigned,to_regclass('${S}netflix_room_units') netflix,
 to_regclass('${S}netflix_room_legacy') legacy,to_regclass('${S}ready_stock_management') management`);
 const sources=[];
 if(tables.replacement)sources.push(`select old_unit_id unit_id,order_id,delivery_id,user_id,created_at,id event_id,cipher,
  (select count(distinct order_id)::int from ${S}problem_stock_deliveries same where same.request_id=p.request_id) order_count,
  null::text stored_code, null::uuid assignment_id,new_unit_id, 1 priority from ${S}problem_stock_deliveries p`);
 if(tables.replacement)sources.push(`select coalesce(new_unit_id,old_unit_id),order_id,delivery_id,user_id,created_at,id,cipher,
  null::int,null::text,null::uuid,new_unit_id,5 from ${S}problem_stock_deliveries`);
 if(tables.assigned)sources.push(`select e.new_unit_id,e.order_id,d.id,e.user_id,e.created_at,e.id,e.previous_cipher,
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
    or (r.id=a.room_id and exists(select 1 from public.payment_audit_log q
     where q.entity_id=a.id::text and q.action='order.netflix_legacy_monthly' and q.metadata->>'release'='true'))
   where ($1::text is null or $1='netflix')
   ${tables.assigned?`and not exists(select 1 from ${S}assigned_stock_events e where e.new_unit_id=r.id and e.assignment_id=a.id and e.old_unit_id<>e.new_unit_id)`:''}`);
 }
 if(tables.rooms)sources.push(`select h.room_id unit_id,d.order_id,h.delivery_id,own.user_id,h.created_at,h.id event_id,null::text cipher,null::int order_count,null::text stored_code,null::uuid assignment_id,null::uuid new_unit_id,2 priority
  from ${S}netflix_room_assignment_history h join ${S}customer_order_deliveries d on d.id=h.delivery_id
  left join ${S}community_order_owners own on own.order_id=d.order_id
  where coalesce(to_jsonb(h)->>'actor','') not like 'cancelled:%'`);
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
  where ($1::text is null or $1='netflix') and r.availability='review' and (exists(
   select 1 from ${S}netflix_room_units old_room join ${S}problem_stock_deliveries p on p.old_unit_id=old_room.id
   where old_room.group_id=r.group_id) or exists(select 1 from public.payment_audit_log a
    where a.entity_id::text=d.order_id::text and a.action='order.stock_problem_pending' and a.metadata->>'deliveryId'=d.id::text and a.metadata->>'currentEvent' is null))`);
 if(!sources.length)return [];
 const {rows}=await db.query(`with events(unit_id,order_id,delivery_id,user_id,created_at,event_id,cipher,order_count,stored_code,assignment_id,new_unit_id,priority) as (${sources.join(' union all ')}), history as (
 select *
 from events where order_id is not null or stored_code is not null
 order by unit_id,coalesce(delivery_id::text,order_id::text,stored_code),priority,created_at desc,event_id desc
 )
 select h.*,coalesce(o.order_code::text,h.stored_code) order_code,
  o.checkout_snapshot,coalesce(o.plan_name,${tables.management?"m.plan_snapshot->>'planName',":''}${tables.legacy?"to_jsonb(legacy)->>'plan_name',":''}null) plan_name,
  o.product_id order_product,o.product_title,o.amount,o.quantity,d.line_index,o.status order_status,
  ${tables.legacy?'coalesce(o.service_expires_on,legacy.paid_until)':'o.service_expires_on'}::text service_expires_on,
  ${tables.legacy?"exists(select 1 from public.payment_audit_log q where q.entity_id=legacy.id::text and q.action='order.netflix_legacy_monthly' and q.metadata->>'release'='true')":"false"} legacy_access_ended,
  (h.priority=5 and exists(select 1 from public.payment_audit_log a where a.entity_id::text=h.order_id::text and a.action='order.stock_problem_pending' and a.metadata->>'deliveryId'=h.delivery_id::text and a.metadata->>'currentEvent'=h.event_id::text)) room_problem,
  coalesce(d.delivered_at,${tables.management?'m.assigned_at,':''}${tables.legacy?'legacy.created_at,':''}o.created_at) sold_at,
  person.name customer,n.member_number::text member_number,
  coalesce(u.product_id,${tables.netflix?"case when r.id is not null then 'netflix' end,":''}o.product_id) product_id,
  u.message_cipher stock_cipher,next_unit.message_cipher next_stock_cipher,${tables.management?"problem_mark.actor_ref problem_actor": "null problem_actor"},
  ${tables.netflix?"room_stats.occupied,room_stats.capacity":"null occupied,null capacity"},
  ${tables.netflix?'next_group.account_cipher next_account_cipher,next_group.id next_group_id':'null next_account_cipher,null next_group_id'},${tables.netflix?'r.room_name,r.pin_cipher,g.account_cipher,g.id group_id':'null room_name,null pin_cipher,null account_cipher,null group_id'}
 from history h left join ${S}ready_stock_units u on u.id=h.unit_id
 left join ${S}ready_stock_units next_unit on next_unit.id=h.new_unit_id
 ${tables.management?`left join ${S}ready_stock_management m on m.unit_id=u.id and m.assignment_id=h.assignment_id left join ${S}ready_stock_management problem_mark on problem_mark.unit_id=h.unit_id`:''}
 ${tables.netflix?`left join ${S}netflix_room_units r on r.id=h.unit_id left join ${S}netflix_room_groups g on g.id=r.group_id
 left join ${S}netflix_room_units next_room on next_room.id=h.new_unit_id
 left join ${S}netflix_room_groups next_group on next_group.id=next_room.group_id
 left join (
  select group_id,count(*)::int capacity,
   count(*) filter(where x.delivery_id is not null or to_jsonb(x)->>'legacy_assignment_id' is not null)::int occupied
  from ${S}netflix_room_units x where to_jsonb(x)->>'deleted_at' is null group by group_id
 ) room_stats on room_stats.group_id=r.group_id`:''}
 ${tables.legacy?`left join ${S}netflix_room_legacy legacy on legacy.id=h.assignment_id`:''}
 left join public.payment_orders o on o.id=h.order_id
 left join ${S}customer_order_deliveries d on d.id=h.delivery_id
 left join ${S}"user" person on person.id=h.user_id
 left join ${S}community_member_numbers n on n.user_id=h.user_id
 where ($1::text is null or coalesce(u.product_id,${tables.netflix?"case when r.id is not null then 'netflix' end,":''}o.product_id)=$1)
 order by h.created_at desc,h.unit_id,order_code nulls last`,[productId]);
 const archived=new Set(rows.filter(row=>row.priority===1).map(row=>row.unit_id+':'+row.delivery_id));
 const projected=rows.flatMap(row=>{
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
   plan:item?.planName||row.plan_name||null,soldAt:row.priority===5?row.created_at:row.sold_at,expiresOn:row.service_expires_on,active:!row.legacy_access_ended&&!["cancelled","canceled","rejected","expired","refunded","returned","failed"].includes(row.order_status)&&(!row.service_expires_on||row.service_expires_on>=bakuDate()),customer:row.customer,memberNumber:row.member_number,
   ...(row.priority===4||row.priority===5&&(row.room_problem||String(row.problem_actor||'').endsWith(':current:'+row.event_id))?{problemPending:true,pendingDeliveryId:row.delivery_id}:{}),
   ...([1,3].includes(row.priority)?{replacement:{at:row.created_at,orders:row.order_count},destination:mask(destination)}:{})};
  if(row.priority===5&&!audit || [2,4].includes(row.priority)&&archived.has(row.unit_id+':'+row.delivery_id))return [];
  const type=[5,6].includes(row.priority)?'replacement':row.priority===7?'sale':row.priority===4?'pending':'replaced';
  const previousEmail=audit?.oldEmail||audit?.credentialAudit?.fields?.email?.previous||
    decode(security,previous?.stock,row.new_unit_id)?.account?.email||destination||null;
  const currentEmail=row.priority===5?audit?.credentials?.email:email;
  const edge=[1,3].includes(row.priority)&&email&&destination?{eventId:row.event_id,fromId:row.unit_id,
   toId:row.new_unit_id||row.unit_id,from:email,to:destination,at:row.created_at,orderCode:row.order_code,customer:row.customer,memberNumber:row.member_number}:null;
  return [{...result,email:currentEmail,room:row.priority===5?audit?.credentials?.roomName||room:room,
   eventId:row.event_id,type,customerKey:row.user_id,customerId:row.user_id,priority:row.priority,
   ...(type==='replaced'?{replacedAt:row.created_at}:{}),
   product:item?.title||row.product_title||row.product_id,
   ...(Number(row.capacity)>1?{shared:{occupied:Number(row.occupied),limit:Number(row.capacity)}}:{}),
   ...(type==='replacement'?{oldAccount:previousEmail,replacementEventId:row.priority===5?row.event_id:null}:{}),
   edge,searchFields:[currentEmail,account?.username,account?.login,row.unit_id,row.group_id,
    row.priority===5?audit?.credentials?.roomName||room:room,row.priority===5?audit?.credentials?.roomCode:pin,
    row.order_code,row.member_number,row.customer]}];
 });
 // The same e-mail with new login data is one account that goes on, not a step to another account.
 const renewed=edge=>identity(edge.from)===identity(edge.to);
 for(let i=projected.length-1;i>=0;i--){
  const {edge,type,kind}=projected[i];
  if(type==='replaced'&&edge&&renewed(edge)&&(kind==='account'||edge.fromId===edge.toId))projected.splice(i,1);
 }
 const bySale=new Map();
 for(const row of projected){
  if(!row.edge||renewed(row.edge))continue;
  const edges=bySale.get(row.saleKey)||[];
  edges.push(row.edge);bySale.set(row.saleKey,edges);
 }
 for(const edges of bySale.values())edges.sort((a,b)=>new Date(a.at)-new Date(b.at)||String(a.eventId).localeCompare(String(b.eventId)));
 const seen=new Set();
 const output=[];
 // Include the rest of matching order cards without changing exact-match counts or warnings.
 const matched=relatedResults&&search?new Set(projected.filter(row=>search(row.searchFields)).map(row=>row.orderCode)):null;
 const relatedKeys=new Set();
 for(const {edge,searchFields,priority,...row} of projected.sort((a,b)=>a.priority-b.priority||new Date(b.soldAt)-new Date(a.soldAt))){
  const key=JSON.stringify([row.kind,row.id,row.saleKey,identity(row.email)]);
  if(search&&!search(searchFields)){
   if(matched?.has(row.orderCode)&&!relatedKeys.has(key)){
    relatedKeys.add(key);
    relatedResults.push({...row,chain:replacementChain(bySale.get(row.saleKey)||[],row)});
   }
   continue;
  }
  if(seen.has(key))continue;seen.add(key);
  const chain=replacementChain(bySale.get(row.saleKey)||[],row);
  output.push({...row,chain});
 }
 if(includeEvents&&search){
  const candidates=[...output,...(relatedResults||[])].filter(row=>!row.chain?.after&&!row.problemPending&&row.customerKey);
  const users=[...new Set(candidates.map(row=>row.customerKey))];
  if(users.length){
   const terms=await subscriptionReminderEntries(db,users,null,bakuDate(),true);
   const active=new Map(terms.map(term=>[term.userId+':'+term.id,term]));
   for(const row of candidates){
    const term=active.get(row.customerKey+':'+row.saleKey);
    if(term){
     row.active=!!term.expiresOn&&(term.expiresAt?Date.parse(term.expiresAt)>Date.now():term.expiresOn>=bakuDate());
     row.expiresOn=term.expiresOn||row.expiresOn;
    }
   }
  }
 }
 if(relatedResults)for(let i=relatedResults.length-1;i>=0;i--){
  const row=relatedResults[i];
  if(seen.has(JSON.stringify([row.kind,row.id,row.saleKey,identity(row.email)])))relatedResults.splice(i,1);
 }
 return output;
}
