import {omittedCancellationText,reasonOmitted} from '../order-cancellation-info.mjs';
import {waitingCustomer,WAITING_CUSTOMER} from '../team/order-info-state.mjs';
import {retainedDeliverySQL} from './completed-refund-units.mjs';
import {liveDeliverySQL,readUsableDelivery,deliveryCredentialError} from './delivery-credentials.mjs';
import {recordedProblemProduct} from '../team/order-problem-product.mjs';
import {passwordCorrectionMail} from './password-correction.mjs';
import {customerNotice,problemMailMessage,reasonLabels} from '../team/team-v2.mjs';
import {waitingInfo} from './order-info-chat.mjs';
import {problemStockMail} from './problem-stock.mjs';
import {noReplacementHold} from './replacement-stock-hold.mjs';
import {createHmac} from 'node:crypto';
import {bindRoomExpiry} from './netflix-room-expiry.mjs';
import {renewalPresentation,renewalPresentations,finalizeExistingRenewal} from './renewal-contract.mjs';
import {manualCostEvidence,sameManualCost} from './manual-cost-evidence.mjs';
import {validVoucherCodes,voucherInstructions} from './voucher-content.mjs';
import {customerOrderConfirmed} from '../customer-order-eligibility.mjs';
import {epinbyProgress} from './epinby-progress.mjs';
import {queueManualSheetCustomerId} from './netflix-sheet-customer-id.mjs';
import {roomCredentialData,roomPasswordMail} from './netflix-room-password.mjs';
import {bakuDate} from '../payment-order-lifecycle.mjs';
import {isSubscriptionReminder,queueSubscriptionReminders,resolveSubscriptionReminder} from './subscription-reminders.mjs';
import {adminTopupMail} from './admin-topup-mail.mjs';
import {topupMail} from './topup-mail.mjs';
import {readProductMessages} from './ready-stock-product-messages.mjs';
import {orderLines} from '../order-lines.mjs';
import {bindNetflixRoom} from './netflix-room-stock.mjs';
import {sellerAccountFields,updatedSellerAccount} from '../team/seller-order-account.mjs';
import {isWaitMail,resolveWaitMail,spotifyWaitMail} from '../team/spotify-wait.mjs';
import {epointDeliveryAccess} from './epoint-delivery-access.mjs';
import {manualDeliverySafety} from './manual-delivery.mjs';
import {cancellationNoticeReason} from '../cancellation-presentation.mjs';
import {readOrderRefundEvidence,orderRefundView} from '../order-refund-view.mjs';
import {legacyCustomerOrder} from './netflix-room-legacy.mjs';
import {recordCompletedSellerSale} from '../team/seller-sale-hook.mjs';

const D='mirpanel_community.customer_order_deliveries', M='mirpanel_community.customer_order_mail';
const O='mirpanel_community.community_order_owners';
const fail=(status,msg)=>Object.assign(Error(msg),{status});
const securityForRoomKey=(secret,email)=>createHmac('sha256',secret).update(JSON.stringify(['netflix-room-account',email])).digest('hex');
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
export const orderCodeValid=v=>typeof v==='string'&&/^[A-Za-z0-9-]{1,40}$/.test(v);
export const paid=o=>o.checkout_snapshot?.epointPayment?.state!=='awaiting_payment'&&!['rejected','cancelled','expired'].includes(o.status)&&(o.payment_confirmed===true||['approved','completed'].includes(o.status));
export function deliveryLines(o){
 const lines=orderLines(o.checkout_snapshot);
 return lines.length?lines.map((line,i)=>({...line,image:o.checkout_snapshot.items[i].image||''})):
  [{title:o.product_title,planName:o.plan_name,productId:o.product_id,image:o.checkout_snapshot?.image||'',quantity:Number(o.quantity||o.checkout_snapshot?.quantity||1),unitCents:Math.round(Number(o.amount)*100)/Number(o.quantity||o.checkout_snapshot?.quantity||1)}];
}
// One rule for a payment that never arrived: abandoned, refused by the bank or still unpaid at Epoint.
// The order card, the support window's counts and the customer's profile all read it.
export function unpaidOutcome(o){
 if(o.payment_confirmed)return null;
 const payment=o.checkout_snapshot?.epointPayment;
 if(payment?.attemptAbandoned)return 'rejected';
 if(['failed','error','returned'].includes(payment?.providerStatus))return payment.cancelled?'cancelled':'rejected';
 return payment?.state==='awaiting_payment'?'unpaid':null;
}
export function customerStatus(o,records){
 if(['rejected','cancelled','expired'].includes(o.status))return o.status;
 if(o.fulfillment_cancellation){
  const cancellation=o.fulfillment_cancellation;
  if(cancellation.full)return 'cancelled';
  if(cancellation.mode==='completed_refund'&&Array.isArray(cancellation.units))
   return deliveryLines(o).every((line,i)=>records.filter(r=>r.line_index===i).reduce((sum,r)=>sum+Number(r.quantity),0)>=
    line.quantity-cancellation.units.filter(unit=>unit.index===i).length)?'completed':'preparing';
  return 'completed';
 }
 const unpaid=unpaidOutcome(o);if(unpaid&&unpaid!=='unpaid')return unpaid;
 if(!paid(o))return o.status;
 if(o.checkout_snapshot?.tokenPurchaseCount)return 'completed';
 const renewals=renewalPresentations(o.checkout_snapshot);if(renewals.length===deliveryLines(o).length&&renewals.length&&renewals.every(r=>!r.due)&&!records.length)return 'renewal_waiting';
 return deliveryLines(o).every((x,i)=>records.filter(r=>r.line_index===i).reduce((n,r)=>n+r.quantity,0)>=x.quantity)?'completed':'preparing';
}
const totals=rows=>Object.fromEntries([...new Set(rows.map(r=>r.line_index))].map(i=>[i,rows.filter(r=>r.line_index===i).reduce((n,r)=>n+r.quantity,0)]));
export async function deliveryRecords(pool,ids){
 if(!ids.length)return [];
 const {rows:[schema]}=await pool.query("select exists(select 1 from pg_attribute where attrelid=to_regclass($1) and attname='replacement_at' and not attisdropped) replaced,to_regclass('mirpanel_community.problem_stock_deliveries') present",[D]);
 const rows=(await pool.query(`select id,order_id,line_index,quantity,delivered_at,${schema.replaced?'d.replacement_at::text':'null::text'} as replaced_at,(actor in ('wallet:auto','card:auto','stock:auto')) as automatic from ${D} d where order_id=any($1::uuid[]) and ${liveDeliverySQL('d')} order by delivered_at,id`,[ids])).rows;
 if(rows.length&&schema.present){
  const replacements=(await pool.query('select delivery_id,max(created_at) at from mirpanel_community.problem_stock_deliveries where delivery_id=any($1::uuid[]) group by delivery_id',[rows.map(row=>row.id)])).rows;
  const byId=new Map(replacements.map(row=>[row.delivery_id,row.at]));
  for(const row of rows){const at=byId.get(row.id);if(at)row.replaced_at=at;}
 }
 return rows;
}
export async function ownerCodes(pool,user,id){
 const where=id?'and d.id=$2::uuid':'';
 const rows=(await pool.query(`select d.id,d.order_id,d.line_index,d.quantity,d.delivered_at,${id?'d.message_cipher,':''}o.order_code,o.product_id,o.product_title,o.plan_name,o.checkout_snapshot,o.amount,o.quantity as order_quantity,o.created_at
  from ${D} d join ${O} l on l.order_id=d.order_id join public.payment_orders o on o.id=d.order_id
  where l.user_id=$1 and ${liveDeliverySQL('d')} and (to_jsonb(o)->'fulfillment_cancellation'->>'mode' is distinct from 'completed_refund' or ${retainedDeliverySQL('o','d')}) and o.status not in ('rejected','cancelled','expired') and (o.payment_confirmed is true or o.status in ('approved','completed')) ${where}
  order by d.delivered_at desc,d.id desc`,id?[user,id]:[user])).rows;
 if(id&&rows[0])Object.assign(rows[0],await roomCredentialData(pool,id,user));
 return rows;
}
export async function recordDelivery(c,security,actor,orderId,id,line,quantity,message,credentials={}){
 const {email,password,roomName,roomCode,codes,instructions,credentialAudit,verifiedService}=credentials;
 const cipher=security.encryptSecret(JSON.stringify({id,order:orderId,line,message,...(verifiedService?{kind:'service'}:{}),...(validVoucherCodes(codes)?{kind:'voucher',codes,instructions:voucherInstructions(instructions)}:{}),...(email?{email}:{}),...(password?{password}:{}),...(roomName&&roomCode?{roomName,roomCode}:{}),...(credentialAudit?{credentialAudit}:{})}));
 // Delivery and durable notification job are a single atomic database write.
 const record=(await c.query(`with delivered as (
  insert into ${D}(id,order_id,line_index,quantity,message_cipher,actor) values($1,$2,$3,$4,$5,$6) returning id,order_id,line_index,quantity
 ), queued as (insert into ${M}(event_key,order_id,delivery_id) select 'delivery:'||id,order_id,id from delivered)
 select id,line_index,quantity from delivered`,[id,orderId,line,quantity,cipher,actor])).rows[0];
 return record;
}
// Read the persisted ciphertext through the same customer projection before
// accepting completion. Run inside the caller's delivery transaction.
export async function assertCustomerDelivery(c,security,order,record,options={}){
 const owner=(await c.query(`select user_id from ${O} where order_id=$1`,[order.id])).rows[0];
 const [row]=owner?await ownerCodes(c,owner.user_id,record.id):[];
 if(!readUsableDelivery(security,row,{legacyMessage:true,...options}))throw deliveryCredentialError(order.order_code);
}
export async function adminPendingDeliveries(pool,ids,{progress=false,allPending=false,confirmedOnly=false}={}){
 if(ids && !ids.length)return [];
 const schema=(await pool.query(`select to_regclass('mirpanel_community.customer_order_deliveries') as name,
  to_regclass('mirpanel_community.order_info_requests') as info,
  exists(select 1 from pg_attribute where attrelid=to_regclass('public.payment_orders') and attname='fulfillment_cancellation' and not attisdropped) cancellation,
  exists(select 1 from pg_attribute where attrelid=to_regclass('public.payment_orders') and attname='fulfillment_hold' and not attisdropped) hold`)).rows[0];
 if(!schema?.name)throw fail(503,'Təhvil məlumatı hazırda əlçatan deyil.');
 // Legacy card approval filled completed_at without tracking customer delivery.
 // A payment email alone cannot put those historical orders back in the queue.
 // Explicit payment confirmation or delivery records opt the order into tracking.
 const snapshot=progress?'o.checkout_snapshot':`jsonb_build_object(
  'cartVersion',o.checkout_snapshot->'cartVersion','quantity',o.checkout_snapshot->'quantity',
  'scheduledRenewalDueAt',o.checkout_snapshot->'scheduledRenewalDueAt',
  'scheduledRenewalQueueState',o.checkout_snapshot->'scheduledRenewalQueueState',
  'recoveredRenewal',o.checkout_snapshot->'recoveredRenewal',
  'items',(select jsonb_agg(jsonb_object_agg_keys order by n) from (
    select n,(select jsonb_object_agg(k,x->k) from unnest(array['quantity','renewalKind','netflixPurchase','previousSubscriptionId',
     'previousOrderCode','renewalSourceId','renewalOrderCode','renewalBaseExpiresOn','renewalExpiresOn','renewalTimeSource',
     'renewalDueAt','renewalTimingVersion','renewalScheduleId']) k where x ? k) jsonb_object_agg_keys
    from jsonb_array_elements(case when jsonb_typeof(o.checkout_snapshot->'items')='array'
     then o.checkout_snapshot->'items' else '[]'::jsonb end) with ordinality i(x,n)
  ) slim_items))`;
 let orders=(await pool.query(`select o.id,o.status,o.payment_source,o.currency,o.payment_confirmed,o.product_title,o.plan_name,o.product_id,${snapshot} as checkout_snapshot,o.amount,o.quantity,
   (select jsonb_object_agg(units.line_index,units.delivered) from (
     select line_index,sum(quantity) as delivered from ${D} d where order_id=o.id and ${liveDeliverySQL('d')} group by line_index
   ) units) as delivered_units
   ${progress&&schema.info?`,(select min(coalesce((to_jsonb(r)->>'problem_requested_at')::timestamptz,r.created_at))
     from mirpanel_community.order_info_requests r where r.order_id=o.id and r.status='waiting_customer') as waiting_since`:''}
   from public.payment_orders o join ${O} u on u.order_id=o.id
   where o.status in ('approved','reviewing','new_receipt_requested')
   ${schema.cancellation?"and (o.fulfillment_cancellation is null or o.fulfillment_cancellation='null'::jsonb)":''}
   and (o.payment_confirmed is true or o.status='approved')
   ${confirmedOnly?'and o.payment_confirmed is true':''}
   ${allPending||!schema.hold?'':"and o.fulfillment_hold is distinct from 'renewal_scheduled'"}
   ${ids?'and o.id=any($1::uuid[])':''}
   and (o.payment_confirmed is true
     or (o.completed_at is null and exists(select 1 from ${M} m where m.event_key='payment:'||o.id::text))
     or exists(select 1 from ${D} d where d.order_id=o.id))
   order by o.created_at,o.id`,ids?[ids]:[])).rows;
 const pendingLine=(o,r)=>!r||r.due||deliveryLines(o).length===1&&r.needsReview&&/conflict|changed/.test(r.timeSource||'');
 if(!allPending)orders=orders.filter(o=>deliveryLines(o).some((line,i)=>{const r=renewalPresentations(o.checkout_snapshot).find(x=>x.line===i);return pendingLine(o,r)&&line.quantity>Number(o.delivered_units?.[i]||0);}));
 const supplierProgress=progress?await epinbyProgress(pool,orders.map(o=>o.id),{admin:true}):new Map();
 const remaining=(await Promise.all(orders.map(async o=>{
  const done=o.delivered_units||{};
  const deliveryAccess=progress?await epointDeliveryAccess(pool,o,{done}):null;
  return {id:o.id,...(o.waiting_since?{waitingSince:o.waiting_since}:{}),supplierProgress:supplierProgress.get(o.id),...(deliveryAccess?{deliveryAccess}:{}),remaining:deliveryLines(o).map((line,i)=>{const r=renewalPresentations(o.checkout_snapshot).find(x=>x.line===i);return !allPending&&!pendingLine(o,r)?0:Math.max(0,line.quantity-(done[i]||0));})};
 }))).filter(o=>o.remaining.some(n=>n>0));
 return progress?remaining:remaining.map(o=>o.id);
}
// A paid order is completed when its final unit is delivered.
export async function adminDeliveryCompletions(pool,{since,until,ids}){
 if(ids&&!ids.length)return [];
 const installed=(await pool.query("select exists(select 1 from pg_attribute where attrelid=to_regclass('public.payment_orders') and attname='fulfillment_cancellation' and not attisdropped) installed")).rows[0].installed;
 const cancel=installed?'o.fulfillment_cancellation':'null::jsonb';
 // `until` cuts on the same moment that is returned below, so a past month never reads the months after it.
 const condition=ids?'o.id=any($1::uuid[])':`(recent.last_delivery >= $1 or (${cancel}->>'at')::timestamptz >= $1)${until?` and coalesce((${cancel}->>'at')::timestamptz,recent.last_delivery) < $2`:''}`;
 const {rows}=await pool.query(`select o.id,o.status,o.payment_confirmed,o.checkout_snapshot,o.quantity,o.product_id,o.product_title,o.plan_name,o.amount,${cancel} as fulfillment_cancellation,recent.last_delivery from public.payment_orders o
  join (select d.order_id,max(d.delivered_at) as last_delivery from ${D} d
    group by d.order_id) recent on recent.order_id=o.id where ${condition}`,ids?[ids]:until?[since,until]:[since]);
 const records=await deliveryRecords(pool,rows.map(o=>o.id));
 const grouped=new Map();
 for(const record of records){
  if(!grouped.has(record.order_id))grouped.set(record.order_id,[]);
  grouped.get(record.order_id).push(record);
 }
 return rows.filter(o=>customerStatus(o,grouped.get(o.id)||[])==='completed')
  .map(o=>({id:o.id,completedAt:new Date(o.fulfillment_cancellation?.at || o.last_delivery).toISOString()}));
}
export async function adminOrderCustomers(pool,ids){
 if(!ids.length)return [];
 return (await pool.query(`select o.id,l.user_id as "userId",coalesce(nullif(trim(ct.name),''),nullif(trim(o.customer_name),''),u.name) as name,n.member_number as "memberNumber"
   from public.payment_orders o left join ${O} l on l.order_id=o.id
   left join mirpanel_community."user" u on u.id=l.user_id
   left join mirpanel_community.community_member_numbers n on n.user_id=l.user_id
   left join mirpanel_community.customer_order_contacts ct on ct.order_id=o.id
   where o.id=any($1::uuid[])`,[ids])).rows;
}
export async function adminDelivery(pool,security,actor,id,input,{productMessage=false,roomStockSecret,onTiming,transaction,manualOverride=false,confirmedNetflixRestock=false,adoptNetflixRoom=null,sellerCatalog}={}){
 const started=performance.now(),timing={};let mark=started,queries=0;
 const stage=name=>{const now=performance.now();timing[name]=now-mark;mark=now;};
 const c=transaction||await pool.connect();
 stage('connection');
 const db={query:(...args)=>{queries++;return c.query(...args);}};
 try{
  if(!transaction)await db.query(input?'begin; select pg_advisory_xact_lock(714025001)':'begin isolation level repeatable read read only');
  stage('lock');
  // Read the order, delivery progress and idempotency record in one round trip,
  // after the shared fulfillment/cancellation lock has been acquired.
  const o=(await db.query(`select o.*,
   coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'order_id',d.order_id,'line_index',d.line_index,'quantity',d.quantity,'delivered_at',d.delivered_at)) from ${D} d where d.order_id=o.id and ${liveDeliverySQL('d')}),'[]'::jsonb) as delivery_records,
   (select to_jsonb(d) from ${D} d where d.id=$2::uuid and ${liveDeliverySQL('d')}) as previous_delivery,
   to_regclass('mirpanel_community.api_dispatches') as dispatch_table,
   to_regclass('mirpanel_community.netflix_room_units') is not null as room_table,
   to_regclass('mirpanel_community.netflix_room_sale_state') is not null as room_sale_table,
   to_regclass('mirpanel_community.netflix_sheet_customer_ids') is not null as sheet_queue
   from public.payment_orders o where o.id=$1 and exists(select 1 from ${O} where order_id=o.id)${input?' for update of o':''}`,[id,uuid(input?.requestId)?input.requestId:null])).rows[0];
  if(!o)throw fail(404,'Hesaba bağlı sifariş tapılmadı.');
  if(!paid(o))throw fail(409,'Əvvəl ödəniş təsdiqlənməlidir.');
  if(input&&o.fulfillment_hold==='renewal_scheduled')throw fail(409,'Yeniləmənin icra vaxtı hələ çatmayıb.');
  if(input&&!o.previous_delivery&&await waitingCustomer(db,id))throw fail(409,WAITING_CUSTOMER);
  const lines=deliveryLines(o),records=o.delivery_records,done=totals(records);
  const freshNetflix=i=>o.checkout_snapshot?.items?.[i]?.netflixPurchase===true&&lines[i]?.productId==='netflix';
  const waiting=renewalPresentations(o.checkout_snapshot);
  if(input&&o.checkout_snapshot?.items?.[input.line]?.previousSubscriptionId&&!freshNetflix(input.line)&&o.checkout_snapshot.items[input.line].renewalKind!=='existing'&&!o.previous_delivery)throw fail(409,'Köhnə Yenilə əlaqəsi yoxlanmalıdır. Yeni hesab/otaq ayırmayın.');
  if(input&&o.checkout_snapshot?.items?.[input.line]?.renewalKind==='existing'&&input.completeRenewal!==true)throw fail(400,'Yeniləməni ayrıca tamamlayın.');
  if(input&&o.checkout_snapshot?.items?.[input.line]?.renewalKind==='new-account'&&!renewalPresentations(o.checkout_snapshot).some(r=>r.line===input.line&&r.due))
   throw fail(409,'Yeniləmənin icra vaxtı hələ çatmayıb.');
  if(input&&o.checkout_snapshot?.items?.[input.line]?.renewalKind==='existing'&&!o.previous_delivery){const r=renewalPresentations(o.checkout_snapshot).find(r=>r.line===input.line);if(!r?.due&&!(confirmedNetflixRestock&&transaction&&input.completeRenewal===true&&o.payment_confirmed===true&&lines[input.line]?.productId==='netflix'&&o.checkout_snapshot.items[input.line].renewalRoomId))throw fail(409,r?.needsReview?'Bitmə saatı dəqiqləşdirilməlidir':'Yeniləmənin icra vaxtı hələ çatmayıb.');}
  if(input?.completeRenewal===true){
   const item=o.checkout_snapshot?.items?.[input.line];
   if(item?.renewalKind!=='existing'||!item.renewalOrderCode||input.renewalApplied!==true)throw fail(400,'Mövcud abunəliyin faktiki uzadılmasını təsdiqləyin.');
   manualOverride=false;productMessage=false;input={requestId:input.requestId,line:input.line,quantity:1,renewalApplied:true,message:'Mövcud abunəliyin uzadılması admin tərəfindən təsdiqləndi.'};
  }
  if(input&&o.checkout_snapshot?.items?.[input.line]?.renewalKind==='existing'&&input.renewalApplied!==true)throw fail(400,'Yeniləməni ayrıca təsdiqləyin.');
  const deliveryAccess=await epointDeliveryAccess(db,o,{actor,done,externalManual:manualOverride});
  if(deliveryAccess&&!deliveryAccess.allowed&&!o.previous_delivery&&(!manualOverride||input))throw fail(409,deliveryAccess.reason);
  const manualLines=lines.map((x,i)=>({...x,...(o.checkout_snapshot?.items?.[i]||{}),requiresStock:deliveryAccess?.lines?.find(l=>l.index===i)?.requiresStock}));
  const manual=manualOverride?await manualDeliverySafety(db,o,manualLines,done):null;
  if(manual)manual.forEach((x,i)=>{if(x.requiresStock)manualLines[i].requiresStock=true;});
  stage('snapshot');
  const renewalCode=i=>o.checkout_snapshot?.items?.[i]?.renewalKind==='new-account'?null:o.checkout_snapshot?.items?.[i]?.renewalOrderCode;
  const templates=productMessage&&!input?await readProductMessages(c,security,[...new Set(lines.map(x=>x.productId).filter(Boolean))]):new Map();
  const netflixRoom=i=>{
   if(input||freshNetflix(i)||lines[i].productId!=='netflix')return {};
   const snapshot=o.checkout_snapshot||{};
   const item=snapshot.cartVersion===2?snapshot.items?.[i]:snapshot;
   const values=item?.detailsCipher?JSON.parse(security.decryptSecret(item.detailsCipher)):{};
   return {netflixRoom:{name:typeof values.name==='string'?values.name:'',
    code:typeof values.code_4==='string'?values.code_4:''}};
  };
  const updatedAccount=!input?await updatedSellerAccount(db,id,security):null;
  const prefill=i=>{
   if(input)return {};
   return {customerAccount:sellerAccountFields(o,lines[i],i,sellerCatalog,security,updatedAccount)};
  };
  const view=()=>({lines:lines.map((x,i)=>({index:i,productId:x.productId,image:x.image||sellerCatalog?.products?.find(p=>p.id===x.productId)?.image||'',title:x.title,plan:x.planName,...(deliveryAccess?{deliveryAllowed:deliveryAccess.lines.find(l=>l.index===i)?.allowed===true,deliveryReason:deliveryAccess.lines.find(l=>l.index===i)?.reason||deliveryAccess.reason}:{}),...(manual?{deliveryAllowed:manual[i].allowed&&(!deliveryAccess||deliveryAccess.lines.find(l=>l.index===i)?.allowed===true),deliveryReason:manual[i].reason||deliveryAccess?.lines.find(l=>l.index===i)?.reason||(!deliveryAccess?.allowed?deliveryAccess?.reason:null),mode:manual[i].mode==='credentials'&&['code','voucher','gift_code'].includes(manualLines[i].deliveryType)?'voucher':manual[i].mode,supplier:manual[i].supplier,costPolicy:manual[i].costPolicy,serviceAllowed:!manualLines[i].requiresStock&&!manualLines[i].readyStock&&!manualLines[i].roomStock&&manualLines[i].deliveryType!=='ready_account'&&x.productId!=='netflix'}:{}),remaining:o.fulfillment_cancellation?0:Math.max(0,x.quantity-(done[i]||0)),...netflixRoom(i),...prefill(i),...(productMessage&&!input?{message:templates.get(x.productId)??''}:{}),...(freshNetflix(i)?{netflixStockDelivery:true,...(waiting.some(r=>r.line===i&&!r.due)?{deliveryAllowed:false,deliveryReason:'Mövcud abunəliyin bitməsi gözlənilir.'}:{})}:{}),...(renewalCode(i)?{renewalOrderCode:renewalCode(i),renewalSourceLine:o.checkout_snapshot.items[i].renewalSourceLine,renewalSourceUnit:o.checkout_snapshot.items[i].renewalSourceUnit}:{})})),status:customerStatus(o,records)});
  if(!input){const result=view();stage('validation');if(!transaction)await db.query('commit');stage('commit');return result;}
  const {requestId,line,quantity}=input;
  if(freshNetflix(line)){
   if(!manualOverride||input.mode!=='netflix-stock'||!uuid(requestId)||quantity!==1)
    throw fail(400,'Netflix hesabını hazır stokdan təhvil verin.');
   if(o.previous_delivery){
    if(o.previous_delivery.order_id!==id||o.previous_delivery.line_index!==line||o.previous_delivery.quantity!==1)
     throw fail(409,'Əvvəlki təhvil sorğusu uyğun deyil.');
    if(!transaction)await db.query('commit');
    return {...view(),replayed:true};
   }
   if(waiting.some(r=>r.line===line&&!r.due))throw fail(409,'Mövcud abunəliyin bitməsi gözlənilir.');
   if(o.fulfillment_cancellation||done[line]||!manual[line]?.allowed||deliveryAccess?.lines.find(x=>x.index===line)?.allowed===false)
    throw fail(409,'Sifariş hazırda təhvil üçün açıq deyil.');
   if(manual[line].supplier)throw fail(409,'Təchizatçı əməliyyatı yoxlanmalıdır.');
   const item=o.checkout_snapshot.items[line],source=item.previousSubscriptionId;
   const old=(await db.query(`select coalesce(d.message_cipher,a.message_cipher) cipher,
    array(select distinct r.account_key from mirpanel_community.netflix_room_units r
     where r.delivery_id=$1 or to_jsonb(r)->>'legacy_assignment_id'=($1::uuid)::text
     or exists(select 1 from mirpanel_community.netflix_room_assignment_history h where h.room_id=r.id and h.delivery_id=$1)) account_keys
    from (select $1::uuid id) identity
    left join ${D} d on d.id=identity.id
    left join mirpanel_community.netflix_room_legacy a on a.id=identity.id`,[source])).rows[0];
   const oldValues=old?.cipher?JSON.parse(security.decryptSecret(old.cipher)):{};
   const oldEmail=String(oldValues.email||String(oldValues.message||'').match(/(?:^|\n)(?:e[- ]?poçt|email|gmail)\s*:\s*([^\s]+)/iu)?.[1]||'').trim().toLowerCase();
   const oldKey=oldEmail&&roomStockSecret?securityForRoomKey(roomStockSecret,oldEmail):null;
   const excluded=[...(old?.account_keys||[]),...(oldKey?[oldKey]:[])];
   const stock=(await db.query(`select r.id,r.room_name,r.pin_cipher,g.id group_id,g.account_cipher
    from mirpanel_community.netflix_room_sellable v
    join mirpanel_community.netflix_room_units r on r.id=v.id
    join mirpanel_community.netflix_room_groups g on g.id=r.group_id
    where not(r.account_key=any($1::text[])) ${noReplacementHold('r')} order by g.created_at,r.room_key,r.id limit 1 for update of r`,[excluded])).rows[0];
   if(!stock)throw fail(409,'Fərqli Netflix hesabında təhvilə hazır otaq yoxdur.');
   const account=JSON.parse(security.decryptSecret(stock.account_cipher)),pin=JSON.parse(security.decryptSecret(stock.pin_cipher));
   if(account.id!==stock.group_id||pin.id!==stock.id||!account.email||!/^[0-9]{4}$/.test(pin.pin)||oldEmail===account.email.trim().toLowerCase())
    throw fail(409,'Stok hesabının təhvil məlumatı təsdiqlənmədi.');
   const message=(await readProductMessages(db,security,['netflix'])).get('netflix')||'Netflix giriş məlumatlarınız hazırdır.';
   const record=await recordDelivery(db,security,actor,id,requestId,line,1,message,
    {email:account.email,password:account.password,roomName:stock.room_name,roomCode:pin.pin});
   await db.query('update mirpanel_community.netflix_room_units set delivery_id=$2,sale_reservation_id=null where id=$1',[stock.id,record.id]);await bindRoomExpiry(db,record.id);
   await assertCustomerDelivery(db,security,o,record,{room:true});
   await queueManualSheetCustomerId(db,record.id,{installed:o.sheet_queue});
   records.push(record);done[line]=1;
   await recordCompletedSellerSale(db,o,records,sellerCatalog);
   if(!transaction)await db.query('commit');
   return view();
  }
  if(lines[line]?.productId?.startsWith('panel_')&&actor!=='supplier:auto')throw fail(409,'Panel xidmətinin nəticəsi provayder statusu ilə təsdiqlənməlidir.');
  let {message}=input;
  const codes=input.codes;
  if(codes!==undefined){
   if(!validVoucherCodes(codes)||input.email||input.password||input.roomName||input.roomCode||input.mode==='service')throw fail(400,'Kod məlumatları düzgün deyil. Hesab məlumatları ilə qarışdırmayın.');
   if(input.instructions!=null&&(typeof input.instructions!=='string'||input.instructions.length>8000))throw fail(400,'Təlimat çox uzundur.');
   message=codes.join('\n')+(input.instructions?'\n\n'+input.instructions:'');
  }
  if(manualOverride){
   if(!['credentials','service'].includes(input.mode))throw fail(400,'Təhvil üsulunu seçin.');
   if(input.mode==='service'){
    if(input.provided!==true||!view().lines[line]?.serviceAllowed)throw fail(400,'Xidmətin həqiqətən təqdim edildiyini təsdiqləyin.');
    message='Müştəriyə xidmətin təqdim edildiyi admin tərəfindən təsdiqləndi.';
   }
   else if(!String(message||'').trim()&&(input.email||input.password))message='Təhvil məlumatları sifarişə əlavə edildi.';
  }
  if(!uuid(requestId)||!Number.isInteger(line)||!lines[line]||!Number.isInteger(quantity)||quantity<1||((!productMessage||manualOverride)&&(typeof message!=='string'||!message.trim()||message.length>8000)))throw fail(400,'Təhvil məlumatları düzgün deyil.');
  const {email='',password=''}=input;
  const edited=input.editedCredentials??[];
  const spotify=lines[line].productId==='spotify',optionalPassword=!spotify&&lines[line].productId!=='netflix';
  if(manualOverride&&actor!=='supplier:auto'&&spotify&&input.mode==='credentials'&&!codes&&!renewalCode(line)&&!String(password??'').trim())throw fail(400,'Spotify üçün şifrə lazımdır');
  if(!Array.isArray(edited)||edited.some(key=>!['email','password'].includes(key)||typeof input[key]!=='string'||!input[key].trim()&&!(key==='password'&&optionalPassword&&input[key]==='')))
   throw fail(400,'Dəyişdirilən e-poçt və şifrə boş ola bilməz.');
  if(typeof email!=='string'||email.length>254||(email&&!/^\S+@\S+\.\S+$/.test(email))||typeof password!=='string'||password.length>512||/[\r\n\0]/.test(password))throw fail(400,'E-poçt və ya şifrə düzgün deyil.');
  const {roomName='',roomCode=''}=input;
  if(typeof roomName!=='string'||typeof roomCode!=='string'||roomName.length>400||/[\x00-\x1f\x7f]/.test(roomName)||
     ((roomName||roomCode)&&(lines[line].productId!=='netflix'||!roomName.trim()||!/^\d{4}$/.test(roomCode))))
   throw fail(400,'Otaq adını və 4 rəqəmli otaq kodunu düzgün daxil edin.');
  if((email||password||roomName)&&quantity!==1)throw fail(400,'E-poçt və şifrəni hər vahid üçün ayrıca göndərin.');
  if(renewalCode(line)&&input.renewalApplied!==true)throw fail(400,'Əvvəl mövcud abunəliyin həqiqətən uzadıldığını təsdiqləyin.');
  const policy=manual?.[line]?.costPolicy;
  if(manualOverride&&input.cost&&!policy)throw fail(400,'Bu məhsulda əvvəlcədən saxlanmış maya istifadə olunur.');
  let costInput=input.cost;
  if(manualOverride&&costInput?.sameSavedQuote===true){
   const q=policy?.savedQuote;
   if(!q)throw fail(409,'Uyğun saxlanmış Epinby mayası yoxdur. Faktiki mayanı ayrıca təsdiqləyin.');
   costInput={confirmed:costInput.confirmed,purchaseSource:'epinby_manual',amount:q.amount,currency:q.currency,exchangeRate:q.exchangeRate,purchasedAt:o.previous_delivery?.cost_evidence?.purchasedAt||new Date().toISOString(),note:'Saxlanmış Epinby mayası ilə eyni alış təsdiqləndi.'};
  }
  const cost=manualOverride?manualCostEvidence(costInput,actor):null;
  if(cost&&input.cost?.sameSavedQuote===true){
   // Confirmation time is known; the separate manual purchase date is not.
   cost.purchasedAt=null;cost.confirmedAt=o.previous_delivery?.cost_evidence?.confirmedAt||cost.enteredAt;
   cost.quoteEvidence={source:policy.savedQuote.source,productId:policy.savedQuote.productId,checkedAt:policy.savedQuote.checkedAt||null};
  }
  const previous=o.previous_delivery;
  if(previous){
   if(!sameManualCost(previous.cost_evidence,cost))throw fail(409,'Təkrar sorğunun maya məlumatı əvvəlkindən fərqlidir.');
   const saved=JSON.parse(security.decryptSecret(previous.message_cipher));
   const legacyCodeReplay=actor==='supplier:auto'&&!saved.codes&&!saved.email&&!saved.password&&validVoucherCodes(codes)&&(saved.message===codes.join('\n')||saved.message?.startsWith(codes.join('\n')+'\n\n'));
   if(previous.order_id!==id||previous.line_index!==line||previous.quantity!==quantity||(!productMessage&&!legacyCodeReplay&&saved.message!==message)||(saved.email||'')!==email||(saved.password||'')!==password||(saved.roomName||'')!==roomName||(saved.roomCode||'')!==roomCode||!legacyCodeReplay&&JSON.stringify(saved.codes||null)!==JSON.stringify(codes||null))throw fail(409,'Əvvəlki sorğunun məlumatı fərqlidir.');
   stage('validation');if(!transaction)await db.query('commit');stage('commit');return {...view(),replayed:true};
  }
  if(cost&&(o.cost_lines_snapshot?.[line]?.unitCost!=null&&o.cost_lines_snapshot[line].source!=='estimate'||!o.cost_lines_snapshot&&o.cost_price_snapshot!=null&&o.cost_source!=='backfilled_current_cost'))throw fail(409,'Sifarişin mövcud təsdiqlənmiş maya qeydi qorunur. Yeni maya hissəsini boş saxlayın.');
  if(o.fulfillment_cancellation)throw fail(409,'Qalan məhsullar ləğv edilib.');
  if(deliveryAccess&&deliveryAccess.lines.find(x=>x.index===line)?.allowed!==true)throw fail(409,deliveryAccess.lines.find(x=>x.index===line)?.reason||'Bu məhsul hazırda təhvil üçün əlçatan deyil.');
  if((await db.query("select to_regclass('mirpanel_community.seller_tasks') present")).rows[0].present){
   const assigned=(await db.query("select seller_id,state from mirpanel_community.seller_tasks where order_id=$1 and line_index=$2 and state in('claimed','needs_review')",[id,line])).rows[0];
   if(assigned&&(assigned.state!=='claimed'||actor!=='seller:'+assigned.seller_id))throw fail(409,'Məhsul satıcının öhdəliyindədir. Əvvəl Satıcılar bölməsində yoxlayın.');
  }
  if(!manualOverride&&actor!=='supplier:auto' && o.dispatch_table){
   const busy=await db.query("select 1 from mirpanel_community.api_dispatches where order_id=$1 and line_index=$2 and (state in ('checking','succeeded','waiting_balance') or state='queued' and settings->>'provider'='epinby')",[id,line]);
   if(busy.rowCount)throw fail(409,'Təchizatçı bu məhsulun sifarişini yoxlayır.');
  }
  if(quantity>lines[line].quantity-(done[line]||0))throw fail(409,'Bu sayda təhvil verilməmiş məhsul qalmayıb.');
  if(manualOverride){
   if(manual[line]?.supplier?.willStop&&input.stopAutomatic!==true)throw fail(400,'Göndərilməmiş avtomatik alışın dayandırılmasını təsdiqləyin.');
   await manualDeliverySafety(db,o,manualLines,done,{write:true,line,actor,requestId});
  }
  if(productMessage&&!manualOverride){
   message=(await readProductMessages(db,security,[lines[line].productId])).get(lines[line].productId);
   if(!message)throw fail(409,'Əvvəl Hazır hesab stoku bölməsində məhsul mesajını saxlayın.');
   if(input.message!==message)throw fail(409,'Hazır mesaj dəyişib. Təhvil pəncərəsini yenidən açın.');
  }
  stage('validation');
  let credentialAudit;
  if(edited.length||manualOverride&&productMessage&&(email||password)){
   const updated=await updatedSellerAccount(db,id,security);
   const original=sellerAccountFields(o,lines[line],line,sellerCatalog,security,updated);
   const changes=Object.fromEntries(['email','password'].filter(key=>(input[key]||edited.includes(key))&&original[key]&&input[key]!==original[key]).map(key=>[key,{previous:original[key]}]));
   if(Object.keys(changes).length)credentialAudit={actor,fields:changes};
  }
  const record=await recordDelivery(db,security,actor,id,requestId,line,quantity,message,{email,password,roomName,roomCode,codes,instructions:input.instructions,credentialAudit,verifiedService:input.mode==='service'&&input.provided===true||input.renewalApplied===true&&lines[line].productId!=='netflix'});
  if(adoptNetflixRoom){
   const item=o.checkout_snapshot?.items?.[line];
   if(!transaction||!confirmedNetflixRestock||!o.payment_confirmed||item?.productId!=='netflix'||item.renewalKind!=='existing'||item.renewalRoomId!==adoptNetflixRoom||
    !item.restockHistoricalSourceId||item.restockHistoricalSourceId!==item.renewalSourceId||
    !(await db.query(`update mirpanel_community.netflix_room_units set delivery_id=$2
      where id=$1 and availability='review' and delivery_id is null and legacy_assignment_id is null and sale_reservation_id is null
      and to_jsonb(netflix_room_units)->>'deleted_at' is null ${noReplacementHold('netflix_room_units')} returning id`,[adoptNetflixRoom,record.id])).rowCount)
    throw fail(409,'Tarixi sifarişin otaq əlaqəsi dəyişib.');
  }
  await finalizeExistingRenewal(db,o,line,actor);
  if(cost)await db.query(`update ${D} set cost_evidence=$2 where id=$1 and cost_evidence is null`,[record.id,cost]);
  if(manualOverride)await db.query("insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata) values('admin',$1,'order.manual_delivery','order',$2,$3)",[actor,id,{requestId,line,productId:lines[line].productId,quantity,mode:input.mode,supplierStopped:!!manual[line].supplier?.willStop,costKnown:!!cost,...(cost?{costEvidence:cost}:{})}]);
  if(lines[line].productId==='netflix'&&!renewalCode(line)){
   await bindNetflixRoom(db,security,roomStockSecret,record.id,{email,password,roomName,roomCode},{installed:o.room_table,sales:o.room_sale_table});
   await queueManualSheetCustomerId(db,record.id,{installed:o.sheet_queue});
  }
  await assertCustomerDelivery(db,security,o,record,{room:lines[line].productId==='netflix',requiresAccount:!!manualLines[line].requiresStock&&lines[line].productId!=='netflix'&&!validVoucherCodes(codes)});
  records.push(record);done[line]=(done[line]||0)+quantity;
  await recordCompletedSellerSale(db,o,records,sellerCatalog);
  stage('persist');if(!transaction)await db.query('commit');stage('commit');return view();
 }catch(e){if(!transaction)await db.query('rollback');throw e;}finally{if(!transaction)c.release();onTiming?.({...timing,total:performance.now()-started,queries});}
}

export const adminUnifiedDelivery=(pool,security,actor,id,input,options={})=>adminDelivery(pool,security,actor,id,input,{...options,manualOverride:true});
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const amount=(v,currency='AZN')=>Number(v).toFixed(2).replace('.',',')+' '+(currency==='AZN'?'₼':currency);
const mailTable='role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="table-layout:fixed;border-collapse:collapse"';
export function queueReceiptReview(c,orderId){
 return c.query(`insert into ${M}(event_key,order_id) values('receipt:'||$1::uuid,$1) on conflict do nothing`,[orderId]);
}
export function queueFulfillmentCancellation(c,orderId){
 return c.query(`insert into ${M}(event_key,order_id) values('cancellation:'||$1::uuid,$1) on conflict do nothing`,[orderId]);
}
const orderDate=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',year:'numeric',month:'2-digit',day:'2-digit'});
async function cancellationMail(job,o,origin,pool){
 const code=String(o.order_code);if(!orderCodeValid(code))throw Error('INVALID_ORDER_CODE');
 const savedCancellation=o.fulfillment_cancellation,event=savedCancellation?.events?.find(e=>job.event_key.endsWith(':'+e.previewToken));
 const cancellation=event?{...savedCancellation,...event}:savedCancellation;
 const url=new URL('/profil?tab=sifarislerim&order='+encodeURIComponent(code)+'&reason=1',origin).href;
 const omitted=reasonOmitted(cancellation),happened=omittedCancellationText(cancellation);
 const title=omitted?happened.slice(0,-1):cancellation.full?'Sifarişiniz ləğv olundu':'Sifarişiniz qismən ləğv olundu';
 const date=orderDate.format(new Date(o.created_at)).replaceAll('/','.');
 const greeting='Salam'+(o.account_name?', '+o.account_name:'')+'!';
 const intro=omitted?happened+' Sifariş № '+code+' · '+date:date+' tarixində verdiyiniz № '+code+(cancellation.full?' sifariş ləğv olundu.':' sifarişin bir hissəsi ləğv olundu.');
 const reason=omitted?'':'Səbəb — '+cancellationNoticeReason({...o,fulfillment_cancellation:cancellation});
 const orderItems=deliveryLines(o);
 const cancelled=cancellation.full?[]:cancellation.lines.map(({index,quantity})=>{
  const item=orderItems[index];
  return [item.title,item.planName,quantity+' ədəd'].filter(Boolean).join(' · ');
 });
 const evidence=await readOrderRefundEvidence(pool,o.owner_user_id,[o.id]),view=orderRefundView(o,evidence.get(o.id));
 const refund=view.state==='wallet_refunded'?amount((event?Math.min(event.refundCents,view.cents):view.cents)/100,o.currency)+(omitted?' balansınıza qaytarıldı.':' MirPanel balansınıza qaytarılıb.'):view.message;
 const details='Təfərrüatlara “Sifarişlərim” bölməsindən baxa bilərsiniz.';
 const label='Sifarişlərimə bax';
 return {user:{email:o.email},subject:'MirPanel — '+title,idempotencyKey:job.event_key,
  textBody:[greeting,intro,reason,cancelled.length?'Ləğv olunan məhsullar\n'+cancelled.join('\n'):'',refund,details,label+': '+url].filter(Boolean).join('\n\n'),
  htmlBody:`<div lang="az" style="max-width:560px;margin:auto;padding:16px;color:#202124;font:15px/1.5 Arial,sans-serif;overflow-wrap:anywhere">
  <h1 style="font-size:23px">${esc(title)}</h1><p>${esc(greeting)}</p><p>${esc(intro)}</p>
  ${reason?`<p>${esc(reason).replace(/\r\n|\r|\n/g,'<br>')}</p>`:''}
  ${cancelled.length?'<h2 style="font-size:17px">Ləğv olunan məhsullar</h2><ul>'+cancelled.map(item=>'<li>'+esc(item)+'</li>').join('')+'</ul>':''}
  <p>${esc(refund)}</p><p>${esc(details)}</p>
  <p><a href="${esc(url)}" style="display:inline-block;background:#ffcf33;color:#222;padding:11px 18px;border-radius:8px;text-decoration:none;font-weight:bold">${label}</a></p></div>`};
}
function receiptReviewMail(o,origin){
 const code=String(o.order_code);if(!orderCodeValid(code))throw Error('INVALID_ORDER_CODE');
 const url=new URL('/profil?tab=sifarislerim&order='+encodeURIComponent(code),origin).href;
 const title='Çekiniz qəbul edildi',detail='№'+code+' sifarişinizin çeki yoxlama üçün qəbul edildi. Bu bildiriş ödəniş təsdiqi deyil. Sifarişin cari statusuna hesabınızda baxa bilərsiniz.';
 return {user:{email:o.email},subject:title+' — Sifariş №'+code,textBody:title+'\n\n'+detail+'\n\nSifarişə bax: '+url,
  htmlBody:`<div lang="az" style="font:15px/1.5 Arial,sans-serif"><h1>${title}</h1><p>${esc(detail)}</p><p><a href="${esc(url)}">Sifarişə bax</a></p><p>MirPanel komandası</p></div>`};
}
export function orderMail(o,origin,{records=[],catalog}={}){
 const code=String(o.order_code);if(!orderCodeValid(code))throw Error('INVALID_ORDER_CODE');
 const url=new URL('/profil?tab=sifarislerim&order='+encodeURIComponent(code),origin).href;
 const ready=!!o.delivery_id, lines=deliveryLines(o), chosen=ready?[{...lines[o.line_index],quantity:o.delivered_quantity}]:lines;
 const title=ready?'Sifarişiniz hazırdır':'Sifarişiniz təsdiqləndi',subject=title+' — Sifariş №'+code;
 const name=o.customer_name||o.name||'',phone=o.customer_phone||o.phone;
 const intro=ready?'№'+code+' sifarişiniz üzrə aşağıdakı məhsullar istifadəyə hazırdır və hesabınıza əlavə edilib.':'№'+code+' sifarişinizin ödənişi təsdiqləndi.';
 const meta=[['Sifariş nömrəsi','№'+code],...(ready?[['İstifadəyə hazır məhsulların sayı',o.delivered_quantity]]:[['Sifarişçi',name],['Telefon',phone],['E-poçt',o.contact_email||o.email]])].filter(([,v])=>v);
 const label='Sifarişə bax',currency=o.currency||'AZN',total=ready?'':'Ümumi məbləğ: '+amount(o.amount,currency);
 const footer=ready?'Təhvil məlumatına baxmaq üçün hesabınıza daxil olun və sifarişinizi açın.':
  customerStatus(o,records)==='completed'?'Sifarişiniz təhvil verilib. Məlumatları hesabınızda görə bilərsiniz.':
  records.length?'Hazır məhsullar hesabınıza əlavə edilib. Sifarişin qalan hissəsi hazırlanır.':'Sifarişiniz hazırlanır. Təhvil məlumatı hesabınızda göstəriləcək.';
 const facts=x=>[x.quantity+' ədəd',...(!ready&&x.unitCents!=null?[amount(x.unitCents/100,currency)+' / vahid','Cəm '+amount(x.unitCents*x.quantity/100,currency)]:[])].join(' · ');
 const image=x=>{try{const src=x.image||catalog?.products?.find(p=>p.id===x.productId)?.image,u=new URL(src,origin);return src&&u.origin===origin&&u.protocol==='https:'?'<img width="48" alt="" src="'+esc(u.href)+'" style="display:block;width:auto;height:auto;max-width:48px;max-height:48px;border:0;margin:auto">':'';}catch{return '';}};
 const greeting='Salam'+(name?', '+name:'')+'!';
 return {user:{email:o.email},subject,textBody:[greeting,intro,meta.map(([k,v])=>k+': '+v).join('\n'),chosen.map(x=>[x.title,x.planName,facts(x)].filter(Boolean).join(' · ')).join('\n'),total,footer,label+': '+url,'MirPanel komandası'].filter(Boolean).join('\n\n'),
  htmlBody:`<div lang="az" style="max-width:560px;margin:0 auto;padding:16px 10px;color:#202124;font:15px/1.5 Arial,sans-serif;overflow-wrap:anywhere">
  <p style="margin:0;color:#665014;font-size:13px;font-weight:bold">MIRPANEL</p><h1 style="margin:4px 0 12px;font-size:23px;line-height:1.25">${title}</h1><p>${esc(greeting)}<br>${esc(intro)}</p>
  <h2 style="margin:20px 0 8px;font-size:17px">${ready?'Təhvil detalları':'Sifariş detalları'}</h2>
  <div style="background:#f6f5f2;padding:10px 12px;border-radius:8px">${meta.map(([k,v])=>'<div><strong>'+esc(k)+':</strong> '+esc(v)+'</div>').join('')}</div>
  <h2 style="margin:20px 0 8px;font-size:17px">${ready?'İstifadəyə hazır məhsullar':'Məhsullar'}</h2>
  <table ${mailTable}>${chosen.map(x=>`<tr><td width="60" valign="top" style="width:60px;border-bottom:1px solid #ece8df;padding:10px 0"><div style="width:48px;height:48px;background:#f6f5f2;border-radius:6px">${image(x)}</div></td><td valign="top" style="padding:9px 0;border-bottom:1px solid #ece8df;overflow-wrap:anywhere;word-wrap:break-word"><strong>${esc(x.title)}</strong><br><span style="color:#50545b">${esc(x.planName)}</span><br><span style="font-size:13px">${esc(facts(x))}</span></td></tr>`).join('')}</table>
  ${total?'<p><strong>'+esc(total)+'</strong></p>':''}<p>${esc(footer)}</p>
  <p><a href="${esc(url)}" style="display:inline-block;background:#ffcf33;color:#222;padding:11px 18px;border-radius:8px;text-decoration:none;font-weight:bold">${label}</a></p><p style="color:#50545b">MirPanel komandası</p></div>`};
}
export function subscriptionReminderMail(job,{entry,account},origin){
 const {title,plan,days,expiresOn}=entry;
 const [year,month,day]=expiresOn.split('-'),date=day+'.'+month+'.'+year;
 const variants={
  5:{subject:title+' — abunəliyinizin bitməsinə 5 gün qalıb',heading:'Abunəliyiniz 5 gün sonra bitir',color:'#9A6700',background:'#FFF7DB',
   intro:title+' abunəliyinizin bitməsinə <strong>5 gün qalıb</strong>.',
   guidance:'İstifadənizin davam etməsi üçün yeniləməni indidən planlaşdırın. Son günə saxlamayın.',
   action:'<strong>Abunəliklərim</strong> bölməsini açın və məhsulun yanındakı <strong>“Yenilə”</strong> düyməsinə basaraq uyğun paketi seçin.'},
  3:{subject:title+' — abunəliyinizin bitməsinə 3 gün qalıb',heading:'Abunəliyiniz 3 gün sonra bitir',color:'#B54708',background:'#FFF1E6',
   intro:title+' abunəliyinizin bitməsinə <strong>3 gün qalıb</strong>.',guidance:'İstifadəyə fasilə verməmək üçün abunəliyinizi vaxtında yeniləyin.',
   action:'<strong>Abunəliklərim</strong> bölməsində <strong>“Yenilə”</strong> düyməsinə basın.'},
  2:{subject:'Vaxtında yeniləyin — '+title+' abunəliyiniz 2 gün sonra bitir',heading:'Cəmi 2 gün qalıb',color:'#B54708',background:'#FFF1E6',
   intro:title+' abunəliyiniz <strong>2 gün sonra bitir</strong>.',
   guidance:'<strong>Yeniləməni gecikdirməyin.</strong> Müddət bitdikdən sonra xidmətə girişiniz dayana bilər. İstifadəyə fasilə verməmək üçün abunəliyinizi vaxtında yeniləyin.',
   action:'Aşağıdakı düymə ilə <strong>Abunəliklərim</strong> bölməsinə keçin və <strong>“Yenilə”</strong> seçin.'},
  1:{subject:'Son xatırlatma — '+title+' abunəliyiniz sabah bitir',heading:'Abunəliyiniz sabah bitir — bu gün yeniləyin',color:'#B42318',background:'#FFF0EE',
   intro:title+' abunəliyinizin bitməsinə <strong>1 gün qalıb</strong>.',
   guidance:'<strong>Xidmətin davam etməsi üçün yeniləməni bu gün tamamlayın.</strong>',
   action:'<strong>Abunəliklərim</strong> bölməsinə keçin, məhsulun yanındakı <strong>“Yenilə”</strong> düyməsinə basın və ödənişi tamamlayın.'}
 };
 const v=variants[days];if(!v)throw Error('INVALID_REMINDER_DAYS');
 const greeting=account.name?'Salam, '+account.name+'!':'Salam!';
 const url=new URL('/profil?tab=abuneliklerim'+(uuid(entry.id)?'&renewSource='+encodeURIComponent(entry.id):''),origin).href,label='Yenilə';
 const warning='Müddət bitdikdən sonra xidmətə girişiniz dayana bilər. Yeniləməni son ana saxlamayın.';
 // Escape catalog text before adding the fixed emphasis markup.
 const intro=v.intro.replace(title,()=>esc(title));
 const plain=text=>text.replace(/<\/?strong>/g,'');
 const facts=[['Məhsul',title],['Paket',plan],['Bitmə tarixi',date]].filter(([,value])=>value);
 return {user:{email:account.email},subject:v.subject,idempotencyKey:job.event_key,
  textBody:[v.heading,greeting,plain(v.intro),plain(v.guidance),days===1?warning:'',facts.map(([k,value])=>k+' — '+value).join('\n'),plain(v.action),label+': '+url].filter(Boolean).join('\n\n'),
  htmlBody:`<!doctype html><html lang="az"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
  <body style="margin:0;padding:0;background:#F3F4F6;color:#202124;font-family:Arial,Helvetica,sans-serif">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td align="center" style="padding:20px 8px">
  <table role="presentation" width="560" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:560px;background:#FFFFFF;border:1px solid #D9DEE5;border-radius:16px;table-layout:fixed">
  <tr><td style="padding:24px 20px;font-size:16px;line-height:1.6;overflow-wrap:anywhere;word-break:break-word">
  <p style="margin:0 0 14px;font-size:13px;letter-spacing:2px;font-weight:700;color:#50545B">MIRPANEL</p>
  <h1 style="margin:0 0 20px;font-size:27px;line-height:1.25;font-weight:800;color:#15171A">${esc(v.heading)}</h1>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:${v.background};border:1px solid ${v.color};border-radius:10px">
  <tr><td align="center" style="padding:16px;color:${v.color}"><div style="font-size:44px;line-height:1.1;font-weight:800">${days}</div><div style="font-size:16px;font-weight:700">gün qalıb</div></td></tr></table>
  <p style="margin:22px 0 12px">${esc(greeting)}</p><p style="margin:0 0 14px">${intro}</p>
  <p style="margin:0 0 18px">${v.guidance}</p>
  ${days===1?'<p style="margin:0 0 18px;padding:14px;border:2px solid #B42318;border-radius:8px;background:#FFF0EE;color:#8F1D14;font-weight:700">'+warning+'</p>':''}
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border:1px solid #D9DEE5;border-radius:10px;background:#F8F9FB;table-layout:fixed">
  ${facts.map(([k,value])=>'<tr><td style="padding:10px 14px;border-bottom:1px solid #E5E7EB"><div style="color:#50545B;font-size:13px">'+esc(k)+'</div><div style="font-size:16px;font-weight:700;overflow-wrap:anywhere;word-break:break-word">'+esc(value)+'</div></td></tr>').join('')}</table>
  <p style="margin:20px 0">${v.action}</p>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td align="center" bgcolor="#FF9800" style="border-radius:8px">
  <a href="${esc(url)}" style="display:block;padding:15px 10px;background:#FF9800;border:1px solid #E98900;border-radius:8px;color:#0A0805;font-size:16px;line-height:1.4;font-weight:800;text-decoration:none"><span aria-hidden="true">📅</span> ${label}</a>
  </td></tr></table><p style="margin:20px 0 0;color:#50545B;font-size:13px">MirPanel komandası</p>
  </td></tr></table></td></tr></table></body></html>`};
}
// An admin-bound Netflix sale mails like a delivered single-item order.
async function legacyMailOrder(pool,id,loadCatalog){
 const row=(await pool.query(`select a.id,coalesce(to_jsonb(a)->>'order_number','LEG'||replace(a.id::text,'-','')) order_code,a.product_title,a.image,a.created_at,a.paid_until::text paid_until,
  (to_jsonb(a)->>'plan_index')::int plan_index,to_jsonb(a)->>'plan_name' stored_plan_name,(to_jsonb(a)->>'duration_months')::int duration_months,(to_jsonb(a)->>'amount')::numeric stored_amount,
  u.name,u.email,u."emailVerified" from mirpanel_community.netflix_room_legacy a join mirpanel_community."user" u on u.id=a.user_id where a.id=$1`,[id])).rows[0];
 if(!row)return null;
 const catalog=loadCatalog?await Promise.resolve().then(loadCatalog).catch(()=>null):null;
 const o=legacyCustomerOrder(row,catalog?.products?.find(p=>p.id==='netflix'));
 return {...o,product_id:'netflix',quantity:1,currency:'AZN',status:'completed',payment_confirmed:true,delivery_id:row.id,line_index:0,delivered_quantity:1};
}
export function createCustomerOrderMailer(pool,send,origin,{pollMs=10000,loadCatalog,adminOrigin=origin,topupPreview,passwordSecurity,replacementSend=send,requireDeliveryNotice=false,subscriptionReminders=false,historicalReview=false,now=()=>new Date()}={}){
 let timer,running,nextReminderScan=0,recoveredRateLimits=false,lastRunAt=null,lastSuccessAt=null,lastErrorAt=null;
 const report=(id,state,reason)=>console.warn('CUSTOMER_ORDER_MAIL',id,state,reason);
 async function drain(){
  if(!recoveredRateLimits){
   // These rows were explicit provider rejections, never accepted submissions.
   await pool.query(`update ${M} set state='queued',next_at=now(),updated_at=now() where state='failed' and reason='SEND_RATE_LIMITED' and provider_id is null`);
   recoveredRateLimits=true;
  }
  const current=now();
  if(subscriptionReminders&&current.getTime()>=nextReminderScan){
   nextReminderScan=current.getTime()+15*60*1000;
   try{await queueSubscriptionReminders(pool,bakuDate(current));console.info('SUBSCRIPTION_REMINDER_SCAN_OK','design-20261110');}
   catch{console.warn('SUBSCRIPTION_REMINDER_SCAN_ERROR');}
  }
  const stale=await pool.query(`update ${M} set state='uncertain',reason='STALE_SENDING',updated_at=now() where state='sending' and updated_at<now()-interval '2 minutes' returning event_key`);
  for(const row of stale.rows)report(row.event_key,'uncertain','STALE_SENDING');
  // A quota reset must not send a historical backlog to real customers. Keep
  // every record for individual review; never guess a missing creation date.
  if(historicalReview)await pool.query(`update ${M} set state='failed',reason='HISTORICAL_REVIEW_REQUIRED',updated_at=now()
   where state='queued' and provider_id is null and (created_at is null or created_at<now()-interval '24 hours')
   and (reviewed_at is null or reviewed_at<now()-interval '24 hours')`);
  for(let i=0;i<4;i++){
   if(await send.deferQueued?.('customer_order_mail'))return;
   // A delivery can be committed with its payment in one transaction. Queue
   // ordering alone (including SKIP LOCKED) cannot express this dependency.
   const {rows:[job]}=await pool.query(`with next as (select j.event_key from ${M} j where j.state='queued' and j.next_at<=now()
    and (j.topup_id is null or j.event_key like 'topup-admin:%' or j.event_key like 'topup-received:%' or j.event_key like 'topup-rejected:%' or exists(
      select 1 from ${M} prior where prior.event_key='topup-received:'||j.topup_id
       and prior.state='accepted' and prior.provider_id is not null
       and (not $1::boolean or prior.reason='RESEND_DELIVERED')))
    and (j.delivery_id is null or j.event_key like 'replacement:%' or exists(select 1 from ${M} p where p.event_key='payment:'||j.order_id and p.order_id=j.order_id and p.delivery_id is null and p.state='accepted' and p.provider_id is not null and (not $1::boolean or p.reason='RESEND_DELIVERED')))
    order by j.next_at,j.event_key for update of j skip locked limit 1)
   update ${M} m set state='sending',attempts=attempts+1,updated_at=now() from next where next.event_key=m.event_key returning m.*`,[requireDeliveryNotice]);
   if(!job)return;
   let state='failed',reason='ACCOUNT_NOT_VERIFIED',provider=null,delay=0,notSent=false;
   const adminTopup=job.event_key.startsWith('topup-admin:');
   if(job.topup_id&&(await pool.query("select to_regclass('mirpanel_community.balance_operation_numbers') present")).rows[0].present){
    const number=(await pool.query("select number::text from mirpanel_community.balance_operation_numbers where source='card-to-card' and operation_id=$1",[job.topup_id])).rows[0]?.number;
    if(number)job.topup_snapshot={...job.topup_snapshot,number};
   }
   const reminder=isSubscriptionReminder(job);
   let active=null;
   if(reminder){
    try{active=await resolveSubscriptionReminder(pool,job,bakuDate(now()));}
    catch{
     // Validation failed before transport was called, so retrying is safe.
     const state=job.attempts<3?'queued':'failed';
     await pool.query(`update ${M} set state=$2,reason='SUBSCRIPTION_REMINDER_READ_FAILED',
      next_at=now()+interval '30 seconds',updated_at=now() where event_key=$1 and state='sending'`,[job.event_key,state]);
     if(state==='failed')report(job.event_key,state,'SUBSCRIPTION_REMINDER_READ_FAILED');
     continue;
    }
   }
   const o=reminder||adminTopup?null:job.legacy_id?await legacyMailOrder(pool,job.legacy_id,loadCatalog):job.topup_id?(await pool.query(`select u.name,u.email,u."emailVerified"
    from mirpanel_community.wallet_topups t join mirpanel_community."user" u on u.id=t.user_id where t.id=$1`,[job.topup_id])).rows[0]:(await pool.query(`select o.*,l.user_id as owner_user_id,d.id as delivery_id,d.line_index,d.quantity as delivered_quantity,coalesce(ct.name,u.name) as name,u.name as account_name,u.email,u."emailVerified",ct.email as contact_email,ct.phone
   from public.payment_orders o join ${O} l on l.order_id=o.id join mirpanel_community."user" u on u.id=l.user_id left join mirpanel_community.customer_order_contacts ct on ct.order_id=o.id left join ${D} d on d.id=$2
   where o.id=$1 and ($2::uuid is null or d.id is not null and ${liveDeliverySQL('d')})`,[job.order_id,job.delivery_id])).rows[0];
   const correction=job.event_key.startsWith('password-correction:')||job.event_key.startsWith('order-problem:');
   const receipt=job.event_key.startsWith('receipt:');
   const cancellation=job.event_key.startsWith('cancellation:');
   const passwordNotice=job.event_key.startsWith('netflix-password:');
   const renewalItem=o?.checkout_snapshot?.items?.[o.line_index];
   const netflixRenewalNotice=!!job.delivery_id&&renewalItem?.productId==='netflix'&&
    renewalItem.renewalKind==='existing'&&!!renewalItem.renewalRoomId;
   if(reminder&&!active)reason='SUBSCRIPTION_REMINDER_STALE';
   // The one-time reminder of an old request: answered, delivered or cancelled since then, so nothing is sent.
   const staleRequest=correction&&job.event_key.endsWith(':reminder')&&!(await waitingInfo(pool,[job.event_key.split(':')[1]])).size;
   if(staleRequest)reason='ORDER_INFO_REMINDER_STALE';
   // Another date, a delivery or a cancellation came first: the letter about the old date stays unsent.
   const waitNotice=isWaitMail(job),wait=waitNotice?await resolveWaitMail(pool,job,now().getTime()):null,staleWait=waitNotice&&!wait;
   if(staleWait)reason='SPOTIFY_WAIT_STALE';
   if(!staleRequest&&!staleWait&&(adminTopup||active||correction&&o?.emailVerified||o?.emailVerified&&(cancellation?!!o.fulfillment_cancellation?.reason||reasonOmitted(o.fulfillment_cancellation):job.topup_id||receipt||customerOrderConfirmed(o)&&paid(o)))){
    try{
     if(job.delivery_id&&passwordSecurity&&!job.legacy_id&&!cancellation&&!correction){
      const line=deliveryLines(o)[o.line_index],snap=o.checkout_snapshot?.items?.[o.line_index]??o.checkout_snapshot;
      if(line?.productId==='netflix'||snap?.readyStock||snap?.roomStock||snap?.deliveryType==='ready_account'){
       const [row]=await ownerCodes(pool,o.owner_user_id,job.delivery_id);
       if(!readUsableDelivery(passwordSecurity,row,{room:line.productId==='netflix',requiresAccount:true,legacyMessage:true}))
        throw Object.assign(deliveryCredentialError(o.order_code),{deliveryDisposition:'failed',providerNotCalled:true});
      }
     }
     const records=correction||reminder||job.topup_id||job.legacy_id||receipt||cancellation||job.delivery_id?[]:await deliveryRecords(pool,[job.order_id]);
     const catalog=!correction&&!reminder&&!job.topup_id&&!receipt&&!cancellation&&loadCatalog&&deliveryLines(o).some(x=>!x.image)?await Promise.resolve().then(loadCatalog).catch(()=>null):null;
     let adminMessage;
     if(adminTopup){
      const {rows:[topup]}=await pool.query('select receipt,receipt_deleted_at from mirpanel_community.wallet_topups where id=$1',[job.topup_id]);
      let preview;
      if(topup?.receipt?.path&&!topup.receipt_deleted_at&&topupPreview){
       try{preview=await topupPreview(topup.receipt.path,topup.receipt.mimeType);}
       catch{
        if(job.attempts<3)throw Object.assign(Error('Preview unavailable'),{deliveryDisposition:'retry',deliveryCode:'TOPUP_PREVIEW_UNAVAILABLE'});
        console.warn('TOPUP_MAIL_PREVIEW_UNAVAILABLE');
       }
      }
      adminMessage=adminTopupMail(job,adminOrigin,preview,{test:job.topup_snapshot.test===true});
     }
     const replacementNotice=job.event_key.startsWith('replacement:');
     const replacementMessage=replacementNotice?{user:{email:o.email},subject:'Hesabınız əvəzləndi — Sifariş № '+o.order_code,textBody:'Hesabınız əvəzləndi. Yeni hesab və əvəzləmə tarixi Sifarişlərim bölməsində göstərilir. Mövcud xidmət müddəti və zəmanət dəyişməyib. '+origin+'/profil?tab=sifarislerim&order='+encodeURIComponent(o.order_code)}:null;
     let correctionMessage;
     if(correction){
      const lookup=await pool.query(`select reason,note,product_line_id from mirpanel_community.order_info_requests r where id=$1 and order_id=$2 and (user_id is null or user_id=$3)`,[job.event_key.split(':')[1],job.order_id,o.owner_user_id])
       .catch(()=>{throw Object.assign(Error('Password correction lookup failed'),{deliveryDisposition:'retry',providerNotCalled:true});});
      if(!lookup.rowCount)throw Object.assign(Error('Password correction unavailable'),{deliveryDisposition:'failed'});
      const selected=recordedProblemProduct(o,lookup.rows[0].product_line_id);
      const mailOrder=selected?{...o,product_title:selected.title,plan_name:selected.plan}:o;
      const {reason,note}=lookup.rows[0];
      correctionMessage=reason==='password'?passwordCorrectionMail(mailOrder,origin,{note,security:passwordSecurity}):{user:{email:o.email},...problemMailMessage({orderCode:o.order_code,product:mailOrder.product_title,reason:reasonLabels(reason,note).az,notice:customerNotice(reason,{product:mailOrder.product_title}),link:origin+'/sifarislerim?order='+encodeURIComponent(o.order_code)})};
     }
     const problemReplacement=job.event_key.startsWith('replacement:problem:');
     const message=wait?spotifyWaitMail(job,wait,o.email,origin):problemReplacement?await problemStockMail(pool,passwordSecurity,o,job,origin):correctionMessage??replacementMessage??adminMessage??(active?subscriptionReminderMail(job,active,origin):job.topup_id?topupMail(job,o,origin):cancellation?await cancellationMail(job,o,origin,pool):receipt?receiptReviewMail(o,origin):passwordNotice||netflixRenewalNotice?roomPasswordMail(job,o,origin):orderMail(o,origin,{records,catalog}));
     const transport=problemReplacement?replacementSend:send;
     const result=await transport('order',{...message,idempotencyKey:job.event_key});
     if(typeof result?.id!=='string'||!result.id)throw Error('Missing provider receipt');
     state='accepted';reason=requireDeliveryNotice&&!reminder&&!job.legacy_id&&(job.topup_id||!receipt&&!cancellation&&!passwordNotice&&!job.delivery_id)?'RESEND_AWAITING_DELIVERY':null;provider=result.id;
    }catch(e){
     notSent=e.providerNotCalled===true;
     const providerPaused=e.deliveryDisposition==='retry'&&['SEND_RATE_LIMITED','SEND_DAILY_QUOTA','SEND_MONTHLY_QUOTA'].includes(e.deliveryCode);
     const retry=e.deliveryDisposition==='retry'&&(providerPaused||job.attempts<3);
     state=retry?'queued':['retry','failed'].includes(e.deliveryDisposition)?'failed':'uncertain';
     reason=['TOKEN_TEMPORARY','TOKEN_REJECTED','AUTH_CONFIGURATION','SEND_RATE_LIMITED','SEND_DAILY_QUOTA','SEND_MONTHLY_QUOTA','SEND_REJECTED','TOPUP_PREVIEW_UNAVAILABLE'].includes(e.deliveryCode)?e.deliveryCode:'SEND_RESULT_UNKNOWN';
     delay=Math.max(Number(e.retryAfterMs)||0,providerPaused?Math.min(300000,30000*2**Math.min(job.attempts-1,4)):job.attempts*30000);
    }
   }else if(o?.emailVerified&&!staleRequest&&!staleWait){reason='PAYMENT_NOT_CONFIRMED';}
   await pool.query(`update ${M} set state=$2,reason=$3,provider_id=$4,next_at=now()+$5*interval '1 millisecond',updated_at=now(),attempts=attempts-case when $6 then 1 else 0 end,accepted_at=case when $2='accepted' then coalesce(accepted_at,now()) else accepted_at end where event_key=$1 and state='sending'`,[job.event_key,state,reason,provider,delay,notSent]);
   if(correction)console.info('CUSTOMER_ORDER_MAIL',job.event_key,state);
   else if(['uncertain','failed'].includes(state)&&!['SUBSCRIPTION_REMINDER_STALE','SPOTIFY_WAIT_STALE'].includes(reason))report(job.event_key,state,reason);
  }
 }
 const wake=()=>running??=(Promise.resolve().then(()=>{lastRunAt=new Date().toISOString();return drain();}).then(()=>{lastSuccessAt=new Date().toISOString();}).catch(()=>{lastErrorAt=new Date().toISOString();console.warn('CUSTOMER_ORDER_MAIL_DATABASE_ERROR');}).finally(()=>{running=null;}));
 async function notice({providerId,code,reason,topup=false}){
  // All customer-mail kinds share the same signed, provider-ID-bound result.
  // No address/subject matching, no resend and no financial operation here.
  const applied=await pool.query(`update ${M} set reason=$2,updated_at=now()
   where state='accepted' and provider_id=$1 and reason is distinct from $2
   and reason is distinct from 'RESEND_DELIVERED'
   and ($2<>'RESEND_DELIVERY_DELAYED' or coalesce(reason,'') in ('','RESEND_AWAITING_DELIVERY')) returning event_key`,[providerId,reason]);
  if(applied.rowCount){if(reason==='RESEND_DELIVERED')void Promise.resolve(running).then(wake);return true;}
  if((await pool.query(`select 1 from ${M} where provider_id=$1 and state='accepted'`,[providerId])).rowCount)return true;
  if(!topup&&!code)return !(await pool.query(`select 1 from ${M} where state='sending' limit 1`)).rowCount;
  if(topup){
   const {rowCount}=await pool.query(`update ${M} set reason=$2,updated_at=now()
    where topup_id is not null and state='accepted' and provider_id=$1
      and reason is distinct from 'RESEND_DELIVERED'`,[providerId,reason]);
   if(rowCount){if(reason==='RESEND_DELIVERED')void Promise.resolve(running).then(wake);return true;}
   const pending=await pool.query(`select 1 from ${M} where topup_id is not null and state='sending'`);
   return !pending.rowCount;
  }
  const {rows}=await pool.query(`update ${M} m set reason=$3,updated_at=now() from public.payment_orders o
    where m.order_id=o.id and o.order_code::text=$2 and m.event_key='payment:'||o.id
    and m.delivery_id is null and m.state='accepted' and m.provider_id=$1
    and m.reason is distinct from $3 and m.reason is distinct from 'RESEND_DELIVERED'
    and ($3<>'RESEND_DELIVERY_DELAYED' or coalesce(m.reason,'') in ('','RESEND_AWAITING_DELIVERY')) returning m.event_key`,[providerId,code,reason]);
  if(rows.length){
   if(reason==='RESEND_DELIVERED')void Promise.resolve(running).then(wake);else report(rows[0].event_key,'accepted',reason);
   return true;
  }
  // The signed webhook can arrive before the send response's provider ID is committed.
  // Ask Resend to retry rather than discarding a notice for this in-flight payment.
  const pending=await pool.query(`select 1 from ${M} m join public.payment_orders o on o.id=m.order_id
    where o.order_code::text=$2 and m.event_key='payment:'||o.id and m.delivery_id is null
    and (m.state='sending' or (m.state='accepted' and m.provider_id=$1 and m.reason is distinct from $3
    and m.reason is distinct from 'RESEND_DELIVERED' and ($3<>'RESEND_DELIVERY_DELAYED' or coalesce(m.reason,'') in ('','RESEND_AWAITING_DELIVERY'))))`,[providerId,code,reason]);
  return !pending.rowCount;
 }
 return {wake,notice,status:()=>({started:!!timer,running:!!running,lastRunAt,lastSuccessAt,lastErrorAt,pollMs}),start(){timer??=setInterval(wake,pollMs);timer.unref?.();void wake();},stop(){clearInterval(timer);timer=null;return running;}};
}
