export async function walletDeviceSupports(method,device=globalThis,{allowIPad=false,checkoutSafari=false}={}){
 try{
  if(method==='card')return true;
  if(method==='m10'||method==='birbank')return true;
  if(/WhatsApp|FBAN|FBAV|Instagram|\bwv\b/i.test(device.navigator?.userAgent||''))return false;
  const ua=device.navigator?.userAgent||'',android=/Android/i.test(ua)||device.navigator?.userAgentData?.platform==='Android';
  // iPadOS may advertise a Mac desktop UA. A real Mac has no multi-touch screen.
  const ipad=/\biPad\b/i.test(ua)||/\bMacintosh\b/i.test(ua)&&device.navigator?.maxTouchPoints>1;
  if(method==='apple-pay'){
   const safari=/Version\/[\d.]+.*Safari\//i.test(ua)&&!/CriOS|FxiOS|EdgiOS|Chrome|Chromium|OPR/i.test(ua);
   const platform=checkoutSafari?safari&&/iPhone|iPad|Macintosh/i.test(ua):/\biPhone\b/i.test(ua)||allowIPad&&ipad;
   return !android&&platform&&device.ApplePaySession?.canMakePayments()===true;
  }
  if(checkoutSafari&&method==='google-pay'&&!/Chrome\/[\d.]+/i.test(ua))return false;
  if(method!=='google-pay'||!device.PaymentRequest)return false;
  // Epoint accepts device tokens only. Google documents CRYPTOGRAM_3DS as
  // Android-only; desktop canMakePayment() may still return a false positive.
  if(!android||ipad||/\biPhone\b/i.test(ua))return false;
  // Capability probe only; the Epoint iframe owns the payment sheet.
  const request=new device.PaymentRequest([{supportedMethods:'https://google.com/pay',data:{apiVersion:2,apiVersionMinor:0,
   allowedPaymentMethods:[{type:'CARD',parameters:{allowedAuthMethods:['CRYPTOGRAM_3DS'],allowedCardNetworks:['VISA','MASTERCARD']}}]}}],
   {total:{label:'MirPanel',amount:{currency:'AZN',value:'1.00'}}});
  // Match Epoint's widget: PAN_ONLY readiness must not advertise a token-only flow.
  // A stalled capability probe must not hide unrelated wallet/card methods.
  let timer;
  try{return await Promise.race([request.canMakePayment(),new Promise(resolve=>{timer=setTimeout(()=>resolve(false),2500);})])===true;}
  finally{clearTimeout(timer);}
 }catch{return false;}
}
