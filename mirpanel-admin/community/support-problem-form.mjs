import {subscriptionReminderEntries} from './subscriptions.mjs';
import {subscriptionExpired} from './subscription-expiry.mjs';
import {createHash} from 'node:crypto';
import {problemProducts} from '../team/order-problem-product.mjs';
import {bakuDate} from '../payment-order-lifecycle.mjs';
import {liveDeliverySQL} from './delivery-credentials.mjs';
import {assignedAccounts} from './support-customer-orders.mjs';
const S='mirpanel_community.';
const fail=(status,message)=>Object.assign(Error(message),{status});
export {supportProblemPrompt as problemPrompt} from './public/support-staff-display.js';
export {supportProblemConfirmation as problemThanks} from './public/support-staff-display.js';
import {supportProblemConfirmation as problemThanks} from './public/support-staff-display.js';
export const problemId=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x);
export function activeProblemChoices(subscriptions){
 return subscriptions.filter(x=>!x.expired&&!subscriptionExpired({expiresOn:x.expiresOn,expiresAt:x.netflixDueAt||x.expiresAt})&&x.expiresOn&&x.orderId&&x.sourceLine>0&&x.sourceUnit>0)
  .map(x=>({id:x.id,orderId:x.orderId,orderCode:x.orderCode,productId:x.productId,title:x.title,
   plan:x.plan,image:x.currentImage||x.image,expiresOn:x.expiresOn,productLineId:x.orderId+':'+(x.sourceLine-1)+':'+(x.sourceUnit-1)}));
}
export function validateProblemInput(body){
 const text=typeof body.description==='string'?body.description.trim():'';
 const ids=body.files;
 if(!Array.isArray(ids)||!ids.length)throw fail(400,'Ən azı 1 ekran şəkli əlavə edin');
 if(ids.length>5||!ids.every(problemId)||new Set(ids).size!==ids.length)throw fail(400,'Maksimum 5 ekran şəkli əlavə edin.');
 if(!text||text.length>2000)throw fail(400,'Problemi izah edin.');
 if(!problemId(body.clientId)||!problemId(body.promptId)||!problemId(body.subscriptionId))throw fail(400,'Problem sorğusu düzgün deyil.');
 return {text,ids};
}
// Accounts bound by the admin have no payment order: the choice points at the binding itself.
async function assignedChoices(c,user,orderCodes){
 const today=bakuDate();
 return (await assignedAccounts(c,user)).filter(x=>x.bucket==='active'||x.bucket==='ended'&&!x.released).filter(x=>!orderCodes.has(x.code)).map(x=>({
  id:x.id,orderId:x.id,orderCode:x.code||'',productId:x.productId,title:x.title,plan:x.plan,image:x.image,productLineId:x.id+':0:0',expiresOn:x.until,
  days:x.until?Math.round((Date.parse(x.until)-Date.parse(today))/86400000):null,state:x.bucket==='active'?'active':'expired',assignment:{id:x.id,kind:x.kind}}));
}
export async function problemChoices(c,user,loadCatalog){
 if(!user)return [];
 const {rows}=await c.query(`select o.id,o.order_code,o.status,o.fulfillment_cancellation,o.product_id,o.product_title,o.plan_name,o.quantity,
  o.service_expires_on::text, o.completed_at, jsonb_build_object('cartVersion',o.checkout_snapshot->'cartVersion',
  'image',o.checkout_snapshot->'image','items',(select jsonb_agg(jsonb_build_object(
   'title',i->'title','planName',i->'planName','quantity',i->'quantity','productId',i->'productId',
   'renewalKind',i->'renewalKind','image',i->'image') order by n)
   from jsonb_array_elements(case when jsonb_typeof(o.checkout_snapshot->'items')='array' then o.checkout_snapshot->'items' else '[]'::jsonb end) with ordinality t(i,n))) checkout_snapshot,
  coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'line',d.line_index,'quantity',d.quantity,
   'usable',${liveDeliverySQL('d')}) order by d.delivered_at,d.id) from ${S}customer_order_deliveries d where d.order_id=o.id),'[]') deliveries
 from public.payment_orders o join ${S}community_order_owners l on l.order_id=o.id
 where l.user_id=$1 and (o.payment_confirmed or o.status in ('approved','completed'))
 and (o.checkout_snapshot#>>'{epointPayment,state}') is distinct from 'awaiting_payment'
 and (o.payment_confirmed or coalesce(o.checkout_snapshot#>>'{epointPayment,providerStatus}','') not in ('failed','error','returned'))
 and o.status not in ('cancelled','canceled','rejected','expired','failed','refunded','returned') order by o.created_at desc,o.id desc`,[user]);
 const assigned=await assignedChoices(c,user,new Set(rows.map(x=>String(x.order_code))));
 if(!rows.length&&!assigned.length)return [];
 const subscriptions=rows.some(o=>o.deliveries.length||o.completed_at)?await subscriptionReminderEntries(c,[user],null,undefined,true):[];
 const periods=new Map(subscriptions.filter(x=>x.orderId).map(x=>[x.orderId+':'+(x.sourceLine-1)+':'+(x.sourceUnit-1),x]));
 const today=bakuDate();
 const allowed=rows.flatMap(order=>{
  const cancel=order.fulfillment_cancellation;if(cancel?.full)return [];
  const units=problemProducts(order);
  return units.flatMap(unit=>{
   const {index,unit:ordinal}=unit,line=order.checkout_snapshot?.items?.[index];
   if(line?.renewalKind==='existing'&&(order.deliveries.some(d=>d.line===index&&d.usable)||order.completed_at||order.status==='completed'))return [];
   if(Array.isArray(cancel?.units)?cancel.units.some(x=>x.index===index&&x.ordinal===ordinal):
    ordinal>=units.filter(x=>x.index===index).length-Number(cancel?.lines?.find(x=>x.index===index)?.quantity||0))return [];
   const period=periods.get(unit.id);
   let n=ordinal,delivery;
   for(const d of order.deliveries.filter(d=>d.line===index)){if(n<d.quantity){delivery=d;break;}n-=d.quantity;}
   const delivered=delivery?.usable||(!order.deliveries.length&&order.status==='completed');
   const expiresOn=delivered?(period?.expiresOn||null):null;
   const days=expiresOn?Math.round((Date.parse(expiresOn)-Date.parse(today))/86400000):null;
   const state=!delivered?'preparing':subscriptionExpired({expiresOn,expiresAt:period?.netflixDueAt||period?.expiresAt})?'expired':expiresOn?'active':'delivered';
   const id=period?.id||createHash('md5').update(unit.id).digest('hex').replace(/^(........)(....)(....)(....)/,'$1-$2-$3-$4-');
   return [{id,orderId:order.id,orderCode:String(order.order_code),productId:line?.productId||order.product_id,
    title:unit.title,plan:period?.plan||unit.plan,image:period?.currentImage||unit.image,productLineId:unit.id,expiresOn,days,state}];
  });
 });
 allowed.push(...assigned);
 if(!loadCatalog||!allowed.length)return allowed;
 const catalog=await Promise.resolve().then(loadCatalog).catch(()=>null);
 const images=new Map((catalog?.products||[]).map(product=>[product.id,product.image]));
 return allowed.map(choice=>({...choice,image:images.get(choice.productId)||choice.image}));
}
export async function requireProblemPrompt(c,thread,id){
 if(!problemId(id)||(await c.query(`select 1 from ${S}support_messages where id=$1 and thread_id=$2 and sender='staff' and problem_payload->>'kind'='prompt' and deleted_at is null`,[id,thread.id])).rowCount!==1)
  throw fail(404,'Problem formu tapılmadı.');
}
export async function saveProblemReport(c,thread,body,send,loadCatalog){
 const {text,ids}=validateProblemInput(body);
 const prior=(await c.query(`select message_id,description,files,subscription_id,prompt_id from ${S}support_problem_reports where thread_id=$1 and request_id=$2`,[thread.id,body.clientId])).rows[0];
 if(prior){if(prior.description!==text||prior.subscription_id!==body.subscriptionId||prior.prompt_id!==body.promptId||JSON.stringify(prior.files)!==JSON.stringify(ids))throw fail(409,'Sorğu açarı artıq istifadə olunub.');return {replayed:true};}
 await requireProblemPrompt(c,thread,body.promptId);
 const choice=(await problemChoices(c,thread.user_id,loadCatalog)).find(x=>x.id===body.subscriptionId);
 if(!choice)throw fail(409,'Sifariş seçin.');
 const files=(await c.query(`select id,name,mime,octet_length(bytes) size from ${S}support_files where id=any($1::uuid[]) and thread_id=$2 and uploader='customer' and mime in ('image/jpeg','image/png','image/webp') and octet_length(bytes)<=5242880`,[ids,thread.id])).rows;
 if(files.length!==ids.length)throw fail(400,'Ekran şəkilləri düzgün deyil.');
 const delivery=choice.assignment?null:(await c.query(`select id from (select id,quantity,sum(quantity) over(order by delivered_at,id) last_unit from ${S}customer_order_deliveries d where order_id=$1 and line_index=$2) d where last_unit >= $3 and last_unit-quantity < $3 limit 1`,[choice.orderId,Number(choice.productLineId.split(':')[1]),Number(choice.productLineId.split(':')[2])+1])).rows[0];
 const saved=await send('customer','🛠 Problem bildirişi · '+choice.title+(choice.orderCode?' · №'+choice.orderCode:''),body.clientId);
 let replacementSource=null;
 if(delivery?.id&&!['preparing','expired'].includes(choice.state)){
  const room=choice.productId==='netflix',table=room?'netflix_room_units':'ready_stock_units';
  if((await c.query('select to_regclass($1) present',[S+table])).rows[0]?.present){
   const unit=(await c.query(`select id from ${S}${table} where delivery_id=$1 limit 1`,[delivery.id])).rows[0];
   if(unit)replacementSource={id:unit.id,kind:room?'room':'account',productId:choice.productId};
   if((await c.query("select to_regclass('mirpanel_community.problem_stock_deliveries') present")).rows[0]?.present){
    const latest=(await c.query(`select id,coalesce(new_unit_id,old_unit_id) unit_id from ${S}problem_stock_deliveries where delivery_id=$1 and order_id=$2 and user_id=$3 order by created_at desc,id desc limit 1`,[delivery.id,choice.orderId,thread.user_id])).rows[0];
    if(latest?.unit_id)replacementSource={id:latest.unit_id,eventId:latest.id,kind:room?'room':'account',productId:choice.productId};
   }
  }
 }
 const payload={kind:'report',...choice,description:text,files:ids.map(id=>files.find(f=>f.id===id)),deliveryId:delivery?.id||null,replacementSource};
 await c.query(`update ${S}support_messages set problem_payload=$2 where id=$1`,[saved.id,payload]);
 await c.query(`insert into ${S}support_problem_reports(thread_id,request_id,message_id,prompt_id,subscription_id,user_id,order_id,product_line_id,delivery_id,description,files,product,order_code)
 values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,[thread.id,body.clientId,saved.id,body.promptId,choice.id,thread.user_id,choice.orderId,choice.productLineId,delivery?.id||null,text,JSON.stringify(ids),choice.title,choice.orderCode]);
 // Attach to the existing order problem history without replacing another open request.
 if(!choice.assignment&&!['preparing','expired'].includes(choice.state)&&(await c.query("select to_regclass('mirpanel_community.order_info_requests') present")).rows[0]?.present){
  await c.query(`insert into ${S}order_info_requests(id,order_id,user_id,reason,note,status,requested_by,requested_role,problem_requested_at,customer_responded_at,product_line_id)
   values($1,$2,$3,'other',$4,'customer_updated','support','owner',clock_timestamp(),clock_timestamp(),$5) on conflict do nothing`,[saved.id,choice.orderId,thread.user_id,text.slice(0,500),choice.productLineId]);
 }
 await send('system',problemThanks);
 await c.query(`update ${S}support_threads set mode=case when assigned_to is null then 'waiting' else 'agent' end,status=case when assigned_to is null then 'waiting' else 'in_progress' end,updated_at=clock_timestamp() where id=$1`,[thread.id]);
 return {ok:true};
}
export async function reconcileProblemReports(c){
 if(!(await c.query("select to_regclass('mirpanel_community.problem_stock_deliveries') present")).rows[0]?.present)return;
 await c.query(`update ${S}support_problem_reports p set resolved_at=r.created_at,resolved_by=r.actor
 from ${S}problem_stock_deliveries r
 where p.resolved_at is null and p.order_id=r.order_id and p.user_id=r.user_id and p.delivery_id=r.delivery_id and r.created_at>=p.created_at
 and r.id=(select x.id from ${S}problem_stock_deliveries x where x.delivery_id=p.delivery_id and x.order_id=p.order_id and x.user_id=p.user_id and x.created_at>=p.created_at order by x.created_at,x.id limit 1)`);
 await resolveLinkedHistory(c);
}
async function resolveLinkedHistory(c){
 if((await c.query("select to_regclass('mirpanel_community.order_info_requests') present")).rows[0]?.present)
  await c.query(`update ${S}order_info_requests r set status='resolved',updated_at=clock_timestamp()
   from ${S}support_problem_reports p where r.id=p.message_id and p.resolved_at is not null and r.status<>'resolved'`);
}
export async function resolveProblemReports(c,thread,actor){
 await c.query(`update ${S}support_problem_reports set resolved_at=clock_timestamp(),resolved_by=$2 where thread_id=$1 and resolved_at is null`,[thread.id,actor]);
 await resolveLinkedHistory(c);
 await c.query("select pg_notify('mirpanel_support_live',$1)",[JSON.stringify({thread:thread.id})]);
}

// Caller owns the swap transaction: the new account and the closed report commit together.
export async function closeSwappedProblems(c,{orderId,deliveryId=null,userId,actor}){
 if(!(await c.query("select to_regclass('mirpanel_community.support_problem_reports') present")).rows[0]?.present)return 0;
 const {rows}=await c.query(`update ${S}support_problem_reports set resolved_at=clock_timestamp(),resolved_by=$4
  where order_id=$1 and delivery_id is not distinct from $2::uuid and user_id=$3 and resolved_at is null returning message_id,thread_id`,[orderId,deliveryId,userId,actor]);
 if(rows.length&&deliveryId)await resolveLinkedHistory(c);
 for(const thread of new Set(rows.map(row=>row.thread_id)))await c.query("select pg_notify('mirpanel_support_live',$1)",[JSON.stringify({thread})]);
 return rows.length;
}
// Caller owns the refund transaction: the money and the closed report commit together.
export async function closeRefundedProblems(c,{orderId,deliveryIds,actor}){
 const {rows:[tables]}=await c.query(`select to_regclass('${S}support_problem_reports') reports,to_regclass('${S}order_info_requests') requests`);
 if(!tables.reports||!deliveryIds.length)return 0;
 const {rows}=await c.query(`update ${S}support_problem_reports set resolved_at=clock_timestamp(),resolved_by=$3
  where order_id=$1 and delivery_id=any($2::uuid[]) and resolved_at is null returning message_id,thread_id`,[orderId,deliveryIds,actor]);
 if(!rows.length)return 0;
 if(tables.requests)await c.query(`update ${S}order_info_requests set status='resolved',updated_at=clock_timestamp()
  where id=any($1::uuid[]) and status<>'resolved'`,[rows.map(row=>row.message_id)]);
 for(const thread of new Set(rows.map(row=>row.thread_id)))
  await c.query("select pg_notify('mirpanel_support_live',$1)",[JSON.stringify({thread})]);
 return rows.length;
}
// The stock page knows the binding but not the conversation: take the one with the open report, else the latest.
async function bindingThread(c,assignmentId,actor){
 const {rows:[t]}=await c.query(`select to_regclass('${S}netflix_room_legacy') rooms,to_regclass('${S}ready_stock_management') accounts`);
 const owners=[t.rooms&&`select user_id from ${S}netflix_room_legacy where id=$1`,t.accounts&&`select user_id from ${S}ready_stock_management where assignment_id=$1`].filter(Boolean);
 return owners.length?(await c.query(`select t.id from ${S}support_threads t where t.user_id in (${owners.join(' union ')}) and t.status<>'closed' and (t.assigned_to is null or t.assigned_to=$2)
  order by exists(select 1 from ${S}support_problem_reports p where p.thread_id=t.id and p.order_id=$1 and p.resolved_at is null) desc,t.updated_at desc,t.id limit 1`,[assignmentId,actor])).rows[0]?.id:null;
}
async function assignmentThread(c,threadId,assignmentId,actor){
 threadId??=await bindingThread(c,assignmentId,actor);
 const thread=(await c.query(`select id,user_id from ${S}support_threads where id=$1 and status<>'closed' and (assigned_to is null or assigned_to=$2) for update`,[threadId,actor])).rows[0];
 return thread&&(await assignedAccounts(c,thread.user_id)).some(x=>x.id===assignmentId)?thread:null;
}
export async function resolveWorkingAccount(c,actor,{threadId,orderId,deliveryId,assignmentId},teamId=null){
 if(assignmentId!=null){
  if(!problemId(assignmentId)||threadId!=null&&!problemId(threadId))throw fail(400,'Sifarişi və təhvil verilən hesabı seçin.');
  orderId=assignmentId;deliveryId=null;
 }else if(!problemId(orderId)||!problemId(deliveryId)||(threadId!=null&&!problemId(threadId)))
  throw fail(400,'Sifarişi və təhvil verilən hesabı seçin.');
 const params=[orderId,deliveryId,threadId||null,actor];
 const thread=assignmentId?await assignmentThread(c,threadId,assignmentId,actor):(await c.query(`select t.id,t.user_id from ${S}support_threads t
  join ${S}community_order_owners o on o.user_id=t.user_id and o.order_id=$1
  join ${S}customer_order_deliveries d on d.order_id=o.order_id and d.id=$2
  where ($3::uuid is null or t.id=$3) and t.status<>'closed'
    and (t.assigned_to is null or t.assigned_to=$4)
  order by exists(select 1 from ${S}support_problem_reports p
   where p.thread_id=t.id and p.order_id=$1 and p.delivery_id=$2 and p.resolved_at is null) desc,
   t.updated_at desc,t.id limit 1 for update of t`,params)).rows[0];
 if(!thread)throw fail(404,'Cavab yazıla bilən müştəri söhbəti tapılmadı.');
 const {rows}=await c.query(`update ${S}support_problem_reports set resolved_at=clock_timestamp(),resolved_by=$4
  where thread_id=$1 and order_id=$2 and delivery_id is not distinct from $3::uuid and resolved_at is null returning message_id`,
 [thread.id,orderId,deliveryId,teamId||actor]);
 const reportIds=rows.map(r=>r.message_id);
 if(reportIds.length&&deliveryId)await c.query(`update ${S}order_info_requests set status='resolved',updated_at=clock_timestamp()
    where id=any($1::uuid[]) and status<>'resolved'`,[reportIds]);
 await c.query(`insert into ${S}community_audit(actor_id,action,target_id,reason,details)
  select $1,'working-account',$2,'Hesab işləyir',jsonb_build_object('orderId',$3::uuid,'orderCode',
   (select order_code from public.payment_orders where id=$3),'deliveryId',$4::uuid,'threadId',$5::uuid,'teamActorId',$6::text)
  where $7::boolean or not exists(select 1 from ${S}community_audit where action='working-account'
   and details->>'threadId'=$5::uuid::text and details->>'orderId'=$3::uuid::text and details->>'deliveryId' is not distinct from $4::uuid::text)`,
 [actor,thread.user_id,orderId,deliveryId,thread.id,teamId,reportIds.length>0]);
 if(reportIds.length){
  await c.query("select pg_notify('mirpanel_support_live',$1)",[JSON.stringify({thread:thread.id})]);
 }
 return {threadId:thread.id,resolved:rows.length};
}
