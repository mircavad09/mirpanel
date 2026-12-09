// Presentation of a persisted, owner-scoped Epoint purchase only.
import {orderCancellationInfo} from './order-cancellation-info.mjs';
const bakuTime=new Intl.DateTimeFormat('en-GB',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',timeZone:'Asia/Baku'});
export function epointConfirmationBaku(value){
 const date=new Date(value);
 return value&&Number.isFinite(date.getTime())?bakuTime.format(date).replaceAll('/','.').replace(',',''):null;
}
export function orderPaymentView(order,status=order.status){
 const p=order.checkout_snapshot?.epointPayment;
 if(!p)return null;
 const paid=order.payment_confirmed===true;
 const expired=!paid&&!order.fulfillment_cancellation&&orderCancellationInfo(order,'rejected')?.code==='provider_link_expired';
 const state=p.excessPayment?'excess':expired?'expired':!paid&&p.attemptAbandoned?'abandoned':p.fulfillmentHold?'held':order.fulfillment_cancellation?.full?'cancelled':paid?'paid':p.cancelled?'cancelled':['failed','error'].includes(p.providerStatus)?'failed':p.providerStatus==='returned'?'returned':p.recoveryIssue||p.providerStatus!=='new'?'unknown':'unpaid';
 const label=state==='excess'?'Artıq ödəniş qəbul edilib — ikinci təhvil dayandırılıb':state==='abandoned'?'Uğursuz — ödəniş cəhdi tərk edilib':state==='held'?'Ləğv müraciəti qəbul edilib — təhvil dayandırılıb':state==='paid'?(status==='completed'?'Təhvil tamamlanıb — hesab məlumatları hazırdır':'Ödəniş qəbul olunub — təhvil davam edir'):state==='unpaid'?'Gözləyir — ödəniş tamamlanmayıb':state==='failed'?'Ödəniş uğursuz olub':state==='cancelled'?'Sifariş ödənişi ləğv edilib':state==='returned'?'Ödəniş geri qaytarılıb':'Ödənişin nəticəsi gözlənilir';
 const valid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(p.id||'');
 return {state,label:expired?'Ödəniş keçidinin müddəti bitib':label,confirmedAtBaku:paid?epointConfirmationBaku(p.confirmedAt):null,...(valid?{ref:p.id,checkUrl:'/api/payments/epoint/checkout?ref='+p.id,...(state==='unpaid'?{resumeUrl:'/odenis/epoint/odeme?ref='+p.id}:{})}:{}),preventRepeat:state==='unpaid'||state==='unknown'||state==='paid'&&status!=='completed'};
}
