export const statuses={reviewing:'Yoxlanılır',pending:'Yoxlanılır',submitted:'Yoxlanılır',new_receipt_requested:'Yeni çek tələb olunur',renewal_waiting:'Yenilənəcək',preparing:'Hazırlanır',approved:'Hazırlanır',completed:'Tamamlanıb',cancelled:'Ləğv edildi',rejected:'Rədd edildi',expired:'Müddəti bitdi'};
const completedIcon='<svg class="order-completed-icon" width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false"><rect width="20" height="20" rx="5" fill="#139A65"/><rect class="order-completed-glow" width="20" height="20" rx="5" fill="#51E4A0"/><path class="order-completed-tick" d="m5 10 3.2 3.2L15 6.5" pathLength="1" stroke="white" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/><path class="order-completed-shine" d="M-9 0h2l-7 20h-2Z" fill="#FFE3A0"/></svg>';
export function orderBadgeIcon(presentation){
 return presentation.state==='completed'?completedIcon:presentation.simple?'<span class="order-preparing-icon" aria-hidden="true">⏳</span> ':'';
}
 // Customer-facing presentation only; never infer delivery from stock or approval.
export function orderPresentation(o,items){
  const payment=o.payment?.state;
  if(payment==='expired'&&o.paymentConfirmed!==true)return {state:'expired',label:'Keçidin müddəti bitib'};
  const exceptional=['expired','failed','cancelled','returned','abandoned','held','excess'].includes(payment)||o.fulfillmentHold||o.cancellation?.full||['failed','cancelled','canceled','rejected','expired','refunded','returned'].includes(o.status);
  if(exceptional){const state=o.fulfillmentHold?'held':['failed','cancelled','returned','abandoned','held','excess'].includes(payment)?payment:o.cancellation?.full?'cancelled':o.status;return {state,label:o.cancellation?.mode==='completed_refund'&&o.cancellation?.full?'Ləğv edilib — MirPanel balansına qaytarılıb':payment===state&&o.payment?.label||({failed:'Uğursuz',refunded:'Geri qaytarılıb',returned:'Geri qaytarılıb',canceled:'Ləğv edildi',held:'Ləğv müraciəti — təhvil dayandırılıb'}[state])||statuses[state]||'Status məlum deyil'};}
  const unpaid=o.paymentConfirmed===false||o.paymentState&&o.paymentState!=='paid'||payment&&payment!=='paid';
  // Non-card orders use the server's owner-scoped preparing/completed projection.
  const paid=!unpaid&&(o.paymentConfirmed===true||o.paymentState==='paid'||payment==='paid'||['preparing','completed','approved'].includes(o.status));
  if(!paid)return {state:'reviewing',label:payment!=='paid'&&o.payment?.label||(['preparing','completed','approved'].includes(o.status)?'Ödənişin nəticəsi gözlənilir':statuses[o.status]||'Status məlum deyil')};
  if(o.status==='renewal_waiting')return {state:'renewal_waiting',label:'Yenilənəcək',simple:false};
  if(o.subscriptionEnded===true)return {state:'subscription_ended',label:'Bitdi',simple:false};
  if(o.cancellation?.mode==='completed_refund'&&o.cancellation.full===false)return {state:'partial',label:'Qismən ləğv edildi'};
  const full=items.length>0&&items.every((x,i)=>Number(x.quantity)>0&&(o.deliveries||[]).filter(d=>d.line===i).reduce((n,d)=>n+Math.max(0,Number(d.quantity)||0),0)>=Number(x.quantity));
  if(o.cancellation?.lines?.some(x=>x.quantity>0)||o.refund?.cents>0)return {state:'partial',label:o.refund?.cents>0?'Qismən geri qaytarılıb':'Qismən təhvil · Ləğv edilmiş məhsul var'};
  // The server's completion projection can be authoritative even when there
  // are no saved credentials to render. An explicit partial state still wins.
  const completed=o.fulfillmentStatus!=='partial'&&(full||o.fulfillmentStatus==='completed'||o.status==='completed');
  return {state:completed?'completed':'preparing',label:completed?'Tamamlanıb':'Hazırlanır',simple:true};
 }
