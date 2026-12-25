// A local renewal/order is created before the Apple Pay provider request.
// Only server evidence can distinguish a payable request from a safe retry.
export function netflixAppleRenewal(productId,event,{expired=false}={}){
 if(productId!=='netflix'||!event?.method||(!expired&&event.method!=='apple-pay')||event.state!=='submitted')return null;
 if(event.payment_confirmed===true&&event.order_code&&!['cancelled','rejected','expired'].includes(event.status))return 'paid';
 if(event.payment_confirmed===true||event.bank_paid_at)return 'pending';
 if(event.closed)return 'retry';
 if(event.purchase_id&&(!expired&&!event.bank_request_id||
   ['failed','error','returned'].includes(event.bank_result)||
   event.bank_state==='declined'&&!event.bank_transaction))return 'retry';
 return 'pending';
}
