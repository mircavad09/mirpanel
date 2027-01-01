import {activeWaits} from './team/spotify-wait.mjs';
import {waitOrderText} from './team/spotify-wait-text.mjs';
import {paymentStatus} from './payment-status.mjs';
import {orderSubscriptionExpired,scheduledOrderExpiries} from './community/subscription-expiry.mjs';
import {latestProblemDelivery} from './community/problem-stock.mjs';
import {customerOrderConfirmed} from './customer-order-eligibility.mjs';
import {orderPaymentView} from './order-payment-view.mjs';
import {buildOrderDocument,documentPaid} from './order-document.mjs';
import {orderPlayer} from './order-player.mjs';
import {customerOrderInputs,hasOwnAccountInputs,inheritedRenewalInputs} from './customer-order-inputs.mjs';
import {customerOrderImage} from './customer-order-image.mjs';
import {endedRoomDeliveries,projectRoomCredentials} from './community/netflix-room-password.mjs';
import {orderLines} from './order-lines.mjs';
import {orderWarrantyEnd} from './order-warranty.mjs';
import {customerOrderStatus} from './employee-order-status.mjs';
import {activeDeliveryRecords,completedUnits,unitKey,unitRefunds} from './community/completed-refund-units.mjs';
import {deliveryPreparingMessage,invalidDeliveryPrefix,usableDelivery} from './community/delivery-credentials.mjs';
import {customerStatus,deliveryLines,orderCodeValid} from './community/order-delivery.mjs';
import {safeCalendarDate,shiftCalendarDays,bakuDate} from './payment-order-lifecycle.mjs';
import {orderGuideFor} from './order-guide.mjs';
import {renewalProductAllowed} from './community/renewal-product.mjs';
import {orderCancellationInfo,publicCancellationReason,omittedCancellationText,reasonOmitted} from './order-cancellation-info.mjs';
import {orderRefundView} from './order-refund-view.mjs';
import {customerCancellationPresentation,cancellationNoticeReason} from './cancellation-presentation.mjs';
import {deliveryContent} from './community/voucher-content.mjs';
import {paidRenewalLinks} from './community/renewal-contract.mjs';
import {matchesSearch} from './community/public/az-search.js';
const denied=()=>Object.assign(Error('Sifarişlərinizi görmək üçün hesabınıza daxil olun.'),{status:401});
const refundText=cancellation=>(cancellation.refundCents/100).toFixed(2).replace('.',',')+' ₼';
const planLabel=p=>p.label||p.name||(p.months?p.months+' aylıq':'Plan');
const normalized=v=>String(v??'').normalize('NFC').trim().replace(/\s+/g,' ').toLocaleLowerCase('az');
function repeatPlan(product,savedId,savedName,{historical=false}={}){
 const plans=product?.plans;
 if(!product||(!historical&&product.active===false)||!Array.isArray(plans))return null;
 // Historical numeric IDs may be array positions. Never silently substitute
 // the plan that happens to occupy an old position.
 const indexes=plans.map((_,i)=>i);
 const ids=savedId!=null?indexes.filter(i=>plans[i]?.id!=null&&String(plans[i].id)===String(savedId)&&(!/^\d+$/.test(String(savedId))||normalized(planLabel(plans[i]))===normalized(savedName))):[];
 const matches=ids.length?ids:indexes.filter(i=>plans[i]&&normalized(planLabel(plans[i]))===normalized(savedName));
 if(matches.length!==1||(!historical&&plans[matches[0]].active===false))return null;
 const index=matches[0];
 return {productId:product.id,title:product.title,planIndex:index,planName:planLabel(plans[index]),planKey:plans[index].id==null?null:String(plans[index].id)};
}
// Display only: legacy manual completion can predate per-line delivery records.
// This must not feed delivery workers, finance, or notification producers.
function historicalCompletion(o,records,projectedStatus){
 if(o.product_id==='netflix'||o.checkout_snapshot?.deliveryCredentialRecovery||o.checkout_snapshot?.items?.some(x=>x.productId==='netflix'||x.readyStock||x.roomStock||x.deliveryType==='ready_account'))return false;
 if(projectedStatus!=='preparing'||!customerOrderConfirmed(o)||o.fulfillment_cancellation)return false;
 const payment=o.checkout_snapshot?.epointPayment;
 if(payment?.fulfillmentHold||payment?.excessPayment)return false;
 if(o.status==='completed')return true;
 return o.status==='approved'&&o.payment_confirmed!==true&&!payment&&!records.length
  &&!!o.completed_at&&Number.isFinite(new Date(o.completed_at).getTime());
}
function orderWarranties(item, savedConsent, deliveries) {
 const plan={...item,label:item.planName};
 // Some archived orders only carried the agreed wording in the consent snapshot.
 if(!plan.warrantyMode&&typeof savedConsent?.warranty==='string'&&savedConsent.warranty)
  plan.label=savedConsent.warranty;
 const byDate=new Map();
 for(const delivery of deliveries){
  const until=orderWarrantyEnd(plan,delivery.delivered_at);
  if(until)byDate.set(until,(byDate.get(until)||0)+delivery.quantity);
 }
 return [...byDate].map(([until,quantity])=>({until,quantity}));
}
async function historicalPrices(db,orders) {
 const ids=orders.filter(o=>o.checkout_snapshot?.cartGroupId).map(o=>o.id);
 if(!db||!ids.length)return new Map();
 const {rows}=await db.query(`select distinct order_id,product_id,plan_id,unit_cents::text,
  coalesce(snapshot->>'lineId',product_id||':'||plan_id) line_id,snapshot->'oldUnitCents' old_price
  from mirpanel_community.shop_lines where order_id=any($1::uuid[])
  and snapshot ? 'oldUnitCents'`,[ids]);
 const byOrder=new Map();
 for(const row of rows){
  if(!byOrder.has(row.order_id))byOrder.set(row.order_id,[]);
  byOrder.get(row.order_id).push(row);
 }
 return byOrder;
}
function savedOldPrice(item, rows, unitCents) {
 if(Number.isSafeInteger(item.oldUnitCents))return item.oldUnitCents;
 const matches=rows.filter(r=>r.product_id===item.productId&&r.unit_cents===String(unitCents)&&
  (item.lineId?r.line_id===item.lineId:r.plan_id===String(item.planIndex??item.planId)));
 const prices=[...new Set(matches.map(r=>r.old_price))];
 return prices.length===1&&Number.isSafeInteger(prices[0])?prices[0]:null;
}
// What the customer sees as this order's state. The list, its filters, its
// counts and the profile overview all read it from here.
async function orderContext(s,rows){
 const [storedDeliveries,exactExpiries]=await Promise.all([s.deliveries?.(rows.map(o=>o.id)),
  scheduledOrderExpiries(s.deliveryDatabase,rows.filter(o=>o.checkout_snapshot?.scheduledRenewalId||o.checkout_snapshot?.items?.[0]?.renewalScheduleId).map(o=>o.id))]);
 const netflixLines=new Map(rows.map(o=>[o.id,deliveryLines(o)]));
 const netflixIds=storedDeliveries?.filter(d=>netflixLines.get(d.order_id)?.[d.line_index]?.productId==='netflix').map(d=>d.id)||[];
 const ended=s.deliveryDatabase&&netflixIds.length?await endedRoomDeliveries(s.deliveryDatabase,netflixIds,s.userId):new Set();
 const deliveries=storedDeliveries?.filter(d=>!d.room_access_ended&&!ended.has(d.id)&&!d.actor?.startsWith(invalidDeliveryPrefix));
 const group=list=>{const map=new Map();for(const d of list||[]){if(!map.has(d.order_id))map.set(d.order_id,[]);map.get(d.order_id).push(d);}return map;};
 return {deliveries,exactExpiries,stored:group(storedDeliveries),live:group(deliveries)};
}
function orderState(o,context){
 const records=activeDeliveryRecords(deliveryLines(o),context.live.get(o.id)||[],o.fulfillment_cancellation);
 const projectedStatus=context.deliveries?customerStatus(o,records):o.status;
 const historicalRecords=(context.stored.get(o.id)||[]).filter(d=>!d.actor?.startsWith(invalidDeliveryPrefix));
 const expired=o.legacy?(o.access_ended||o.paid_until<bakuDate()):orderSubscriptionExpired(o,historicalRecords.length>0&&customerStatus(o,historicalRecords)==='completed'||o.status==='completed'&&!!o.completed_at,undefined,context.exactExpiries.get(o.id));
 const archivedCompletion=historicalCompletion(o,records,projectedStatus)||expired&&!records.length;
 return {records,expired,archivedCompletion,status:archivedCompletion?'completed':projectedStatus};
}
const visible=o=>customerOrderConfirmed(o)&&o.fulfillment_hold!=='renewal_scheduled';
const allOrders=2000,searchLimit=80;
const orderGroup=status=>status==='completed'?'completed':['cancelled','rejected','expired'].includes(status)?'cancelled':'open';
const orderTitles=o=>[o.product_title,...orderLines(o.checkout_snapshot).map(line=>line.title)];
export const orderListOptions=params=>({status:params.get('status')||'all',q:params.get('q')||'',counts:params.get('counts')==='1'});
export function createAccountOrders({security,store,resolve}){
 async function scope(request){if(!resolve)throw denied();const s=await resolve(request);if(!s?.userId)throw denied();return s;}
 async function delivery(s,id){
   const rows=await s.codes?.(id)||[],r=rows[0];if(!r)throw Object.assign(Error('Təhvil məlumatı tapılmadı.'),{status:404});const original=JSON.parse(security.decryptSecret(r.message_cipher));const value=projectRoomCredentials(security,r,original);if(value.id!==r.id||value.order!==r.order_id||value.line!==r.line_index)throw Error('DELIVERY_REFERENCE_MISMATCH');const line=deliveryLines({...r,quantity:r.order_quantity})[r.line_index];
    if(r.legacy&&!r.room_access_ended){
     Object.assign(value,projectRoomCredentials(security,{room_current_cipher:r.account_cipher,room_group_id:r.group_id,room_pin_cipher:r.pin_cipher,room_id:r.room_id,room_name:r.room_name},value));
    }
    const replacement=r.room_access_ended?null:await latestProblemDelivery(s.deliveryDatabase,security,r.id,r.order_id,s.userId);
    if(replacement)Object.assign(value,replacement.credentials,{message:replacement.message});
    const room=line?.productId==='netflix'&&typeof value.roomName==='string'&&/^\d{4}$/.test(value.roomCode||'')
     ? {netflixRoom:{name:value.roomName,code:value.roomCode}}:{};
    const voucher=await deliveryContent(s.deliveryDatabase,security,r,value);
    if(line?.productId==='netflix'&&(r.room_access_ended||!usableDelivery(value,{room:true})))
     throw Object.assign(Error(deliveryPreparingMessage),{status:409,code:'DELIVERY_CREDENTIAL_MISSING'});
    return voucher||{text:value.message,...(value.email?{email:value.email}:{}),...(value.password?{password:value.password}:{}),...room,
     ...(replacement?{replacement:{at:replacement.at,reason:replacement.reason,oldEmail:replacement.oldEmail,history:replacement.history}}:{})};
 }
 return {
  // Every order of the customer, newest first, with the state shown to them.
  async overview(request,{recent=3}={}){
   const s=await scope(request),rows=(await s.page(null,null,allOrders)).filter(visible),top=rows.slice(0,recent);
   const [context,catalog]=await Promise.all([orderContext(s,top),Promise.resolve().then(()=>s.catalog?.()).catch(()=>null)]);
   const products=new Map((catalog?.products||[]).map(p=>[p.id,p]));
   return {orderCount:rows.length,recent:top.map(o=>{
    const [line]=orderLines(o.checkout_snapshot),count=orderLines(o.checkout_snapshot).length,item=o.checkout_snapshot?.items?.[0];
    return {orderCode:String(o.order_code),title:count>1?line.title+' +'+(count-1):line?.title||o.product_title,createdAt:o.created_at,
     amount:o.amount===null?null:Number(o.amount),status:orderState(o,context).status,
     ...customerOrderImage(item?.image||o.checkout_snapshot?.image,products.get(line?.productId||o.product_id||o.checkout_snapshot?.productId)?.image)};
   })};
  },
  async list(request,cursor,code,{status='all',q='',counts=false}={}){const s=await scope(request);let before=null,id=null;
   if(code&&!orderCodeValid(code))throw Object.assign(Error('Sifariş nömrəsi düzgün deyil.'),{status:400});
   let filter=status||'all',search=String(q||'').trim();
   if(cursor){try{const c=JSON.parse(security.decryptSecret(cursor));if(c.purpose!=='account-orders-page'||c.userId!==s.userId||!Number.isFinite(Date.parse(c.createdAt))||! /^[0-9a-f-]{36}$/.test(c.id))throw Error();before=c.createdAt;id=c.id;filter=c.status||'all';search=c.q||'';}catch{throw Object.assign(Error('Səhifə göstəricisi düzgün deyil.'),{status:400});}}
   if(!['all','completed','cancelled'].includes(filter)||search.length>searchLimit)throw Object.assign(Error('Sifariş axtarışı düzgün deyil.'),{status:400});
   const narrowed=filter!=='all'||!!search,whole=narrowed||counts===true&&!cursor;
   const catalogRequest=Promise.resolve().then(()=>s.catalog?.()).catch(()=>null);
   const [read,target]=await Promise.all([whole?s.page(null,null,allOrders):s.page(before,id),!cursor&&code?s.byCode?.(code):null]);
   // Search, filters and counts look at every order, never only at the open page.
   let rows=read,totals=null;
   if(whole){
    const all=read.filter(visible),context=await orderContext(s,all),group=new Map(all.map(o=>[o.id,orderGroup(orderState(o,context).status)]));
    totals={all:all.length,completed:0,cancelled:0};
    for(const value of group.values())if(value!=='open')totals[value]++;
    rows=all.filter(o=>(filter==='all'||group.get(o.id)===filter)&&matchesSearch(search,...orderTitles(o),o.order_code));
    if(before){const at=Date.parse(before);rows=rows.filter(o=>{const time=new Date(o.created_at).getTime();return time<at||time===at&&o.id<id;});}
   }
   const page=rows.slice(0,20).filter(visible),last=rows.slice(0,20).at(-1);
   if(target&&(visible(target)||target.fulfillment_hold==='renewal_scheduled'&&customerOrderConfirmed(target)&&hasOwnAccountInputs(target))&&!page.some(o=>o.id===target.id))page.unshift(target);
   const [context,catalog,supplierProgress,historyPrices]=await Promise.all([orderContext(s,page),catalogRequest,s.supplierProgress?.(page.map(o=>o.id)),historicalPrices(s.deliveryDatabase,page)]);
   const {deliveries,exactExpiries}=context;
   const terminal=page.filter(o=>['cancelled','rejected','expired'].includes(customerStatus(o,deliveries||[]))||o.fulfillment_cancellation);
   if(s.cancellationEvidence){const evidence=await s.cancellationEvidence(terminal.map(o=>o.id));for(const o of terminal)o.cancellation_audit=evidence.get(o.id)||o.cancellation_audit;}
   let refundEvidence;if(s.refundEvidence)try{refundEvidence=await s.refundEvidence(terminal.map(o=>o.id));}catch{refundEvidence=new Map();}
   const products=new Map((catalog?.products||[]).map(p=>[p.id,p]));
   const waits=s.deliveryDatabase?await activeWaits(s.deliveryDatabase,page):new Map();
   const renewalLinks=await paidRenewalLinks(s.deliveryDatabase,s.userId,page.map(o=>o.order_code));
   const flows=!deliveries&&page.length&&store.workforceOrders?await store.workforceOrders(page.map(o=>o.id)):new Map();
   const result={accountId:s.userId,orders:page.map(o=>{
    const {records,expired,archivedCompletion,status}=orderState(o,context);
    const cancellation=o.fulfillment_cancellation;
    const refundNote=cancellation?.refundCents===0?'Bu ləğv üzrə geri qaytarılacaq məbləğ yoxdur.':cancellation?.refundStatus==='wallet_refunded'?(cancellation.retainedCents?refundText(cancellation):'Məbləğ')+' MirPanel balansına qaytarılıb.':cancellation?.refundStatus==='card_pending'?'Kart üzrə geri ödəniş gözlənilir.':'';
    const snap=o.checkout_snapshot,product=products.get(o.product_id||snap?.productId),lines=orderLines(snap);
    const historical=historyPrices.get(o.id)||[],consent=snap?.orderConsent?.items||[];
    // An order-wide expiry cannot identify a package in a multi-line purchase.
    const scheduledExpiry=exactExpiries.get(o.id);
    const expiresOn=o.legacy?o.service_expires_on:status==='completed'&&lines.length<=1&&records.some(d=>d.line_index===0)?
     (o.plan_stop_snapshot?.kind==='netflix_monthly_conversion'?o.plan_stop_snapshot.expiresOn:scheduledExpiry?bakuDate(scheduledExpiry):safeCalendarDate(o.service_expires_on))||null:null;
    return {id:o.id,subscriptionEnded:expired,...(waits.has(o.id)&&status==='preparing'?{waitText:waitOrderText(waits.get(o.id))}:{}),...(archivedCompletion?{archivedCompletion:true}:{}),...(snap?.epointPayment?{payment:orderPaymentView(o,status)}:{}),...(snap?.epointPayment?{paymentState:o.payment_confirmed?'paid':paymentStatus({status:snap.epointPayment.providerStatus,abandoned:snap.epointPayment.attemptAbandoned})==='pending'?'pending':'failed',fulfillmentHold:snap.epointPayment.fulfillmentHold===true}:{}),supplierProcessing:status==='preparing'&&supplierProgress?.get(o.id)?.processing===true,orderCode:o.order_code,product:o.product_title,...(!lines.length?{expiresOn}:{}),...(cancellation?{cancellation:{mode:cancellation.mode,full:cancellation.full===true,lines:cancellation.lines,refundCents:cancellation.refundCents,refundStatus:cancellation.refundStatus,reason:cancellation.reason}}:{}),items:lines.map((x,i)=>{
     const item=snap.items[i],current=products.get(x.productId);
     const lineDeliveries=records.filter(d=>d.line_index===i);
     const deliveredQuantity=lineDeliveries.reduce((n,d)=>n+d.quantity,0);
     const cancelledQuantity=cancellation?.lines?.find(line=>line.index===i)?.quantity||0;
     const remainingQuantity=archivedCompletion?0:Math.max(0,x.quantity-deliveredQuantity-cancelledQuantity);
     const fulfillmentStatus=archivedCompletion||deliveredQuantity>0&&deliveredQuantity>=x.quantity-cancelledQuantity?'completed':cancelledQuantity&&remainingQuantity===0?'cancelled':deliveredQuantity>0?'partial':status==='preparing'?'preparing':status;
     return {...x,...(renewalLinks.has(String(o.order_code)+':'+(i+1))?{openRenewalOrderCode:renewalLinks.get(String(o.order_code)+':'+(i+1))}:{}),renewable:renewalProductAllowed(current,current?.plans?.[item.planIndex]||item),player:orderPlayer(security,item,x.productId),fulfillmentStatus,deliveredQuantity,remainingQuantity,...customerOrderImage(item.image,current?.image),warranties:orderWarranties(item,consent[i],lineDeliveries),oldUnitCents:savedOldPrice(item,historical,x.unitCents),durationMonths:item.durationMonths??null,durationDays:item.durationDays??null,expiresOn:o.plan_stop_snapshot?.kind==='netflix_monthly_conversion'&&o.plan_stop_snapshot.index===i?o.plan_stop_snapshot.expiresOn:expiresOn,repeat:repeatPlan(current,item.sourcePlanKey??item.planId,x.planName)};
    }),player:lines.length?null:orderPlayer(security,snap,o.product_id||snap?.productId),...customerOrderImage(snap?.image,product?.image),quantity:o.quantity||snap?.quantity||1,...(!lines.length?{warranties:orderWarranties({...snap,planName:o.plan_name},consent[0],records.filter(d=>d.line_index===0)),oldUnitCents:savedOldPrice({...snap,productId:snap?.productId||o.product_id,planId:snap?.planId||o.plan_id},historical,snap?.unitPrice!=null?Math.round(Number(snap.unitPrice)*100):Math.round(Number(o.amount)*100)/(o.quantity||1))}:{}),durationMonths:o.duration_months??snap?.durationMonths??null,repeat:repeatPlan(product,snap?.planId??o.plan_id,o.plan_name),plan:o.plan_name,amount:o.amount===null?null:Number(o.amount),currency:o.currency,createdAt:o.created_at,status,statusMessage:status==='renewal_waiting'?'Yeniləmə ödənişi qəbul edilib. Mövcud abunəliyiniz bitəndə icraya yönləndiriləcək':snap?.epointPayment&&!cancellation?orderPaymentView(o,status).label:snap?.epointPayment?.fulfillmentHold?'Ləğv müraciəti qəbul edilib — təhvil dayandırılıb. Geri ödəniş hələ icra edilməyib.':snap?.epointPayment&&!o.payment_confirmed?(snap.epointPayment.cancelled?'Ödəniş ləğv edilib.':['failed','error'].includes(snap.epointPayment.providerStatus)?'Ödəniş uğursuz olub.':snap.epointPayment.providerStatus==='returned'?'Provayder geri qaytarma bildirib — yoxlama tələb olunur.':'Ödənişin nəticəsi gözlənilir'):cancellation?((cancellation.full?'Sifarişiniz ləğv edildi.':'Təhvil verilməyən məhsullar ləğv edildi.')+' '+refundNote).trim():status==='preparing'?(snap?.epointPayment?.state==='awaiting_stock'?'Ödəniş qəbul edildi — hesab hazırlanır. Uyğun stok yoxlanılır.':'Ödəniş qəbul edildi — hesab hazırlanır.'):customerOrderStatus(status,flows.get(o.id)?.state),autoDelivered:status==='completed'&&records.some(d=>d.automatic),deliveries:['preparing','completed'].includes(status)?records.map(d=>({id:d.id,line:d.line_index,quantity:d.quantity,...(d.replaced_at?{replacedAt:d.replaced_at}:{})})):[],receiptAvailable:!o.receipt_deleted_at&&!!o.receipt_path};
   }),nextCursor:rows.length>20?security.encryptSecret(JSON.stringify({purpose:'account-orders-page',userId:s.userId,createdAt:last.created_at,id:last.id,...(narrowed?{status:filter,q:search}:{})})):null,...(totals?{counts:totals}:{}),...(whole?{filter:{status:filter,q:search}}:{})};
   for(const order of result.orders){
    const original=page.find(o=>o.id===order.id);order.documentAvailable=!!original&&documentPaid(original)&&['preparing','completed'].includes(order.status);
    order.paymentConfirmed=customerOrderConfirmed(original);
    if(original?.legacy&&(original.legacy_conversion||!original.plan_name)||original?.plan_stop_snapshot?.kind==='netflix_monthly_conversion'){
     const converted=original.plan_stop_snapshot?.kind==='netflix_monthly_conversion';
     order.netflixTermEnd=converted?original.plan_stop_snapshot.expiresOn:original.paid_until;
     order.netflixRefundCents=original.legacy_refund_cents??null;
    }
    if(original?.plan_stop_snapshot?.expiresOn&&original.plan_stop_snapshot.kind!=='netflix_monthly_conversion')order.planStoppedExpiresOn=original.plan_stop_snapshot.expiresOn;
    order.cancellationInfo=original?orderCancellationInfo(original,order.status):null;
    if(order.cancellation)Object.assign(order.cancellation,customerCancellationPresentation(original),{noticeReason:cancellationNoticeReason(original)});
    if(order.cancellationInfo&&s.refundEvidence){order.refund=orderRefundView(original,refundEvidence?.get(order.id));if(original.fulfillment_cancellation)order.statusMessage=(original.fulfillment_cancellation.full?'Sifarişiniz ləğv edildi.':'Təhvil verilməyən məhsullar ləğv edildi.')+' '+order.refund.message;}
     if(order.cancellation)order.cancellation.reason=publicCancellationReason(order.cancellation.reason);
     if(original?.fulfillment_cancellation?.mode==='completed_refund'){
      const cancellation=original.fulfillment_cancellation;
      if(!cancellation.full){
       const removed=new Set((cancellation.units||[]).map(unitKey)),refunded=unitRefunds(cancellation);
       const retained=new Set(order.deliveries.map(d=>d.id));
       const records=(deliveries||[]).filter(d=>d.order_id===order.id);
       order.cancellation.at=cancellation.at;
       order.cancellation.units=completedUnits(deliveryLines(original),records).flatMap(unit=>{
        const {index,ordinal,deliveryId}=unit;
        if(removed.has(unitKey(unit)))return [{index,ordinal,cancelled:true,...(refunded.has(unitKey(unit))?{cents:refunded.get(unitKey(unit))}:{})}];
        return Array.isArray(cancellation.units)&&retained.has(deliveryId)?[{index,ordinal,deliveryId}]:[];
       });
       if(!Array.isArray(cancellation.units))order.deliveries=[];
      }
      const returned=cancellation.retainedCents?refundText(cancellation)+' ':'';
      order.statusMessage=cancellation.full?'Ləğv edilib — '+returned+'MirPanel balansına qaytarılıb.':'Seçilmiş məhsullar ləğv edilib — '+(returned||'məbləğ ')+'MirPanel balansına qaytarılıb.';
      for(const [index,item]of (order.items||[]).entries()){const quantity=original.fulfillment_cancellation.lines?.find(l=>l.index===index)?.quantity||0;if(quantity>=item.quantity)item.fulfillmentStatus='cancelled';}
     }
    if(reasonOmitted(original?.fulfillment_cancellation)&&order.cancellationInfo){
     // No reason was given: say what happened, and money only with its ledger entry.
     const text=omittedCancellationText(original.fulfillment_cancellation,order.refund?.state==='wallet_refunded'?order.refund.cents:0);
     order.cancellationInfo.reason=text;order.cancellation.reasonOmitted=true;order.cancellation.reason=null;
     if(order.refund)order.statusMessage=text+(order.refund.state==='wallet_refunded'?'':' '+order.refund.message);
    }
    if(order.cancellationInfo){if(original.payment_confirmed===true||['approved','completed'].includes(original.status))order.paymentConfirmed=true;else if(original.checkout_snapshot?.epointPayment&&original.payment_confirmed===false)order.paymentConfirmed=false;}
    if(order.status==='preparing'&&order.deliveries.length){order.fulfillmentStatus='partial';order.statusMessage='Qismən təhvil verildi. Qalan məhsullar hazırlanır.';}
    else order.fulfillmentStatus=order.status;
    if(order.status==='preparing'&&(original?.checkout_snapshot?.deliveryCredentialRecovery||deliveryLines(original).some(l=>l.productId==='netflix')))
     order.statusMessage=deliveryPreparingMessage;
   }
   if(!cursor){
    const opened=result.orders.find(o=>code&&String(o.orderCode)===code)||result.orders.find(o=>o.status==='completed');
    const details=await Promise.all((opened?.deliveries||[]).map(async record=>{
     try{return [record.id,await delivery(s,record.id)];}
     catch(error){if(error.status===401||error.status===403)throw error;return null;}
    }));
    result.deliveryDetails=Object.fromEntries(details.filter(Boolean));
   }
   return result;
  },
  async inputs(request,id,reveal=null){
   const s=await scope(request),o=await s.ownedInputs?.(id)||await s.owned(id);
   if(!o||(!customerOrderConfirmed(o)&&!['cancelled','rejected','expired'].includes(customerStatus(o,[]))&&!o.fulfillment_cancellation))throw Object.assign(Error('Sifariş tapılmadı.'),{status:404});
   const own=hasOwnAccountInputs(o);
   if(o.fulfillment_hold==='renewal_scheduled'&&(!own||!customerOrderConfirmed(o)))throw Object.assign(Error('Sifariş tapılmadı.'),{status:404});
   if(o.fulfillment_cancellation?.mode==='completed_refund'&&o.fulfillment_cancellation.full===false)
    return {accountId:s.userId,orderId:o.id,lines:[]};
   const inherited=s.latestSubmittedAccount?await inheritedRenewalInputs(o,{byCode:s.byCode,latestAccount:s.latestSubmittedAccount,completedRenewalSource:s.completedRenewalSource},security):new Map();
   let update=null;
   if(own||inherited.size){
    const cipher=await s.latestSubmittedAccount?.(o.id);
    if(cipher)try{update=JSON.parse(security.decryptSecret(cipher));}catch{}
   }
   const lines=customerOrderInputs(o,security,reveal,update,inherited);
   const scheduled=o.fulfillment_hold==='renewal_scheduled',due=o.checkout_snapshot?.scheduledRenewalDueAt;
   const lastPaidOn=scheduled&&(safeCalendarDate(o.checkout_snapshot?.scheduledRenewalLastPaidOn)||
    (Number.isFinite(Date.parse(due))?shiftCalendarDays(bakuDate(new Date(due)),-1):null));
   return {accountId:s.userId,orderId:o.id,...(lastPaidOn?{lastPaidOn}:{}),
    ...(own?{accountStatus:scheduled?'renewal_waiting':customerStatus(o,[])}:{}),
    lines:scheduled?lines.filter(line=>line.ownAccount):lines};
  },
  async document(request,id){const s=await scope(request),o=await s.owned(id);if(!o)throw Object.assign(Error('Sifariş tapılmadı.'),{status:404});return {accountId:s.userId,...buildOrderDocument(o,{customer:await s.documentCustomer?.(id),paymentMethod:o.document_payment_method})};},
  async codes(request,id){
   const s=await scope(request);
   if(id)return delivery(s,id);
   const rows=await s.codes?.()||[];
   const catalog=rows.length?await Promise.resolve().then(()=>s.catalog?.()).catch(()=>null):null;
   const products=new Map((catalog?.products||[]).map(p=>[String(p.id),p]));
   const categories=new Map((catalog?.categories||[]).map(c=>[c.key,c.name]));
   return {accountId:s.userId,codes:rows.map(r=>{
    const x=deliveryLines({...r,quantity:r.order_quantity})[r.line_index],p=products.get(String(x.productId));
    const category=categories.get(p?.category);
    return{id:r.id,orderCode:r.order_code,lineIndex:r.line_index,title:x.title,plan:x.planName,image:x.image||p?.image||'',quantity:r.quantity,deliveredAt:r.delivered_at,purchasedAt:r.created_at,category:category?{key:p.category,label:category}:null};
   })};
  },
  async guide(request,id,line){
   const s=await scope(request),o=await s.owned(id),i=Number(line);
   const item=o&&Number.isSafeInteger(i)&&i>=0?deliveryLines(o)[i]:null;
   if(!item)throw Object.assign(Error('Sifariş məhsulu tapılmadı.'),{status:404});
   const catalog=await s.catalog?.(),snapshot=o.checkout_snapshot;
   const saved=snapshot?.cartVersion===2?snapshot.items?.[i]:null;
   const product=catalog?.products?.find(p=>p.id===String(item.productId||snapshot?.productId||''));
   const match=repeatPlan(product,saved?.sourcePlanKey??saved?.planId??snapshot?.planId??o.plan_id,item.planName,{historical:true});
   return orderGuideFor(product,match?product.plans[match.planIndex]:null,item.planName);
  },
  async receipt(request,id){const s=await scope(request),o=await s.owned(id);if(!o)throw Object.assign(Error('Sifariş tapılmadı.'),{status:404});if(!o.receipt_path||o.receipt_deleted_at)throw Object.assign(Error('Çek artıq mövcud deyil'),{status:410});
   try{return {url:await store.signedReceipt(o.receipt_path,60,'account-owner',o.id),mime:o.receipt_mime,expiresIn:60};}catch(e){if(e.status===404||Number(e.cause?.statusCode)===404)throw Object.assign(Error('Çek artıq mövcud deyil'),{status:410});throw Object.assign(Error('Çeki açmaq mümkün olmadı. Yenidən cəhd edin.'),{status:503});}
  }
 };
}
