import {notify,paymentNotice} from '/top-notifications.js?v=1';
import {widgetIssue,widgetIssueText} from './epoint-widget-issue.js?v=1';
import {walletDeviceSupports,appleMoney as money} from './epoint-wallet.js?v=payment-return-1';
import {paymentSelectionURL} from './payment-return-selection.js?v=1';
const names={card:'Bank kartı — Visa / Mastercard','apple-pay':'Apple Pay','google-pay':'Google Pay',birbank:'Birbank',m10:'m10'};
const validRef=value=>typeof value==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value);
export async function showEpointPayment(doc=document){
 const main=doc.querySelector('[data-epoint-payment],[data-apple-payment]');if(!main)return;
 const ref=new URLSearchParams(location.search).get('ref'),status=main.querySelector('[data-apple-status]'),amount=main.querySelector('[data-apple-amount]'),host=main.querySelector('[data-apple-widget]'),retry=main.querySelector('[data-apple-retry]'),result=main.querySelector('[data-apple-result]'),login=main.querySelector('[data-apple-login]');
 if(!validRef(ref)){status.textContent='Ödəniş nömrəsi düzgün deyil. Balansa qayıdın.';return;}
 try{sessionStorage.setItem('mirpanel.epoint.return.v1',JSON.stringify({ref,at:Date.now()}));}catch{}
 const resultURL='/odenis/epoint/ugurlu?ref='+encodeURIComponent(ref);result.href=resultURL;result.hidden=false;login.href='/hesab?next='+encodeURIComponent('/odenis/epoint/odeme?ref='+ref);
 let running=false,frame=null,timer=null,frameTimer=null,count=0,hintAt=0,stopped=false,walletOpened=false,lastPurpose='topup',apple=false,leaving=false,googleIssue=null,widgetNeedsReload=false,paused=false,external=null;
 // Apple Pay only: two clear buttons under the widget. "Separate window" opens the page of
 // the SAME operation; nothing here creates a payment, however often it is pressed.
 let approved=false,confirming=false;const confirmingText='Ödənişiniz təsdiqlənir, yenidən ödəməyin.';
 let actions=null,other=null,help=null,popupTimer=null,reloadApple=false,again=false;
 const say=text=>{if(help){help.textContent=text;help.hidden=!text;}};
 const showExternal=(value,purpose,supported=true)=>{const url=new URL(value);if(url.protocol!=='https:'||url.port||url.username||url.password||!(url.hostname==='epoint.az'||url.hostname.endsWith('.epoint.az')))throw Error('Ödəniş keçidi düzgün deyil.');
  if(!actions){
   actions=doc.createElement('div');actions.setAttribute('data-payment-actions','');help=doc.createElement('p');help.setAttribute('data-payment-help','');help.setAttribute('role','status');
   external=doc.createElement('a');external.target='_blank';external.rel='noopener noreferrer';external.textContent='Apple Pay-i ayrıca pəncərədə aç';external.setAttribute('data-payment-external','');
   other=doc.createElement('a');other.textContent='Başqa üsulla ödə';other.setAttribute('data-payment-switch','');
   external.addEventListener('click',()=>{say('Apple Pay ayrıca pəncərədə açılır. Ödənişdən sonra bu səhifəyə qayıdın, nəticə burada görünəcək.');
    // In-app browsers may block a new window: then the same page opens right here.
    clearTimeout(popupTimer);popupTimer=setTimeout(()=>{if(!doc.hidden&&!paused&&doc.hasFocus())location.assign(external.href);},1500);});
   actions.append(help,external,other);main.querySelector('[data-apple-status]').after(actions);
   say(typeof globalThis.ApplePaySession==='undefined'?'Bu brauzerdə Apple Pay düyməsi görünməyə bilər. Səhifəni Safari-də açın və ya aşağıdakı düymələrdən istifadə edin.':'Apple Pay açılmırsa, onu ayrıca pəncərədə açın. Yeni ödəniş yaradılmır.');
  }
  external.href=url.href;external.hidden=help.hidden=!supported;other.href=paymentSelectionURL(ref,purpose);actions.hidden=false;};
 // "Səhifə açılmadı" with its two buttons; shown when the bank page does not appear within 8 s.
 const stalled=main.querySelector('[data-payment-stalled]'),stall=value=>{if(stalled)stalled.hidden=!value;if(other)other.hidden=value;};let pageTimer=null;
 const copy=(normal,compact)=>apple?compact:normal;
 const back=main.querySelector('[data-payment-back]');
 back?.addEventListener('click',async event=>{event.preventDefault();if(leaving)return;leaving=true;back.setAttribute('aria-disabled','true');stopped=true;clearTimeout(timer);clearTimeout(frameTimer);
  // The selection page opens at once and closes this attempt in the background.
  location.assign(paymentSelectionURL(ref,lastPurpose));});
 async function refresh(){
  if(running||stopped||paused)return;clearTimeout(timer);running=true;retry.disabled=true;if(!(apple&&widgetNeedsReload))retry.hidden=true;login.hidden=true;
  try{
   const r=await fetch('/api/payments/epoint/checkout?ref='+encodeURIComponent(ref),{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(10000)}),data=await r.json().catch(()=>({}));
   if(!r.ok)throw Object.assign(Error(data.error||'Ödəniş məlumatı alınmadı.'),{status:r.status,code:data.code});
   const name=names[data.method];if(!name||!Number.isSafeInteger(data.cents)||data.cents<=0)throw Error('Ödəniş məlumatı uyğun deyil.');
   const purchase=data.purpose==='purchase';
   main.dataset.paymentReady='';if(!frame||frame.dataset.loaded==='')stall(false);
   const other=main.querySelector('[data-payment-other]');if(other)other.href=paymentSelectionURL(ref,data.purpose);
   if(purchase&&Number.isSafeInteger(data.creditedCents)||data.closedByCustomer||data.attemptAbandoned){stopped=true;location.replace(paymentSelectionURL(ref,data.purpose));return;}
   let expected;try{expected=JSON.parse(sessionStorage.getItem('mirpanel.checkout.expected-method')||'null');}catch{}
   if(purchase&&data.status==='pending'&&expected?.id===ref&&expected.method!==data.method){
    stopped=true;location.replace(paymentSelectionURL(ref,'purchase'));return;
   }
   main.querySelector('h1').textContent=name+(purchase?' ilə sifariş ödənişi':' ilə balans artırma');doc.title=name+' — MirPanel';const methodLabel=main.querySelector('[data-payment-method]');if(methodLabel)methodLabel.textContent=name;

   lastPurpose=data.purpose;apple=data.method==='apple-pay';main.dataset.method=data.method;const mark=main.querySelector('[data-payment-mark]'),fee=main.querySelector('[data-payment-fee]');if(mark)mark.hidden=!apple;if(fee)fee.hidden=!apple;result.hidden=apple;
   const backLink=main.querySelector('a[href="/balans"],[data-payment-back]');if(backLink){backLink.dataset.paymentBack='';backLink.href=paymentSelectionURL(ref,data.purpose);if(!apple)backLink.textContent='Geri — Ödəniş üsulunu seç';}
   if(data.status==='success'){stopped=true;location.replace('/odenis/epoint/ugurlu?ref='+encodeURIComponent(data.settledCheckoutId||ref));return;}
   if(data.confirming||approved&&data.status==='pending'){
    clearTimeout(frameTimer);frame?.remove();frame=null;host.replaceChildren();if(actions)actions.hidden=true;stall(false);
    if(backLink)backLink.hidden=true;result.hidden=true;retry.hidden=true;confirming=true;status.textContent=confirmingText;return;
   }
   confirming=approved=false;if(backLink)backLink.hidden=false;
   if(purchase&&data.method==='card'&&data.status==='failed'&&data.openingFailed){
    stopped=true;host.replaceChildren();status.textContent='Ödəniş səhifəsi açıla bilmədi.';
    retry.hidden=false;retry.textContent='Yenidən cəhd et';
    retry.addEventListener('click',()=>location.assign(paymentSelectionURL(ref,data.purpose)),{once:true});
    return;
   }
   if(data.status==='failed'){clearTimeout(frameTimer);frame?.remove();frame=null;host.replaceChildren();if(actions)actions.hidden=true;
    status.textContent=data.failureReason==='authentication_failed'?'3D Secure təsdiqi tamamlanmadı. Məbləğ çıxılıbsa, əməliyyat istinadı ilə dəstəyə yazın.':data.openingExpired?'Ödəniş keçidinin müddəti bitib. Bu, bankın imtinasını və ya pul tutulmamasını təsdiqləmir.':'Ödəniş tamamlanmadı. Məbləğ çıxılıbsa, əməliyyat istinadı ilə dəstəyə yazın.';
    result.hidden=false;retry.hidden=false;retry.textContent='Yenidən yoxla';widgetNeedsReload=true;return;
   }

   main.querySelector('h1').textContent=name+(purchase?' ilə sifariş ödənişi':' ilə balans artırma');doc.title=name+' — MirPanel';const method=main.querySelector('[data-payment-method]');if(method)method.textContent=name;
   amount.textContent=(purchase?'Sifariş məbləği: ':'Balansa əlavə ediləcək: ')+(apple?(data.cents/100).toFixed(2).replace('.',',')+' AZN':money(data.cents));
   if(purchase){const back=main.querySelector('a[href="/balans"]');if(back){back.href='/odenis?completed='+encodeURIComponent(data.checkoutId);back.textContent='Geri — Sifarişə qayıt';}}
   if(data.openingExpired||data.openingFailed){paymentNotice(data,{id:ref});status.textContent=data.openingExpired?'Ödəniş səhifəsi açıla bilmədi: keçidin müddəti bitib. Bank təsdiqi alınmayıb.':'Ödəniş səhifəsi açıla bilmədi. Provayder ödəniş səhifəsini yaratmadı; bank təsdiqi alınmayıb.';host.replaceChildren();const back=main.querySelector('a[href^="/odenis?completed="]');if(back){back.href='/odenis';back.textContent='Sifarişə qayıt';}try{const key='mirpanel.cart.checkout.v1';if(JSON.parse(localStorage.getItem(key)||'null')?.id===ref)localStorage.removeItem(key);}catch{}stopped=true;return;}
   if(data.openingIssue){widgetNeedsReload=apple;notify('Ödəniş səhifəsi açıla bilmədi.',{type:'error',sound:'remove',eventId:'opening:'+ref});status.textContent=data.openingMessage||'Bu üsulla ödəniş səhifəsi açılmadı. Geri qayıdıb başqa üsul seçə bilərsiniz.';retry.hidden=false;return;}
   if(!await walletDeviceSupports(data.method,globalThis,{allowIPad:data.purpose==='topup'})){if(apple&&data.widget)showExternal(data.widget,data.purpose,false);status.textContent=data.method==='apple-pay'?'Apple Pay üçün uyğun cihaz və brauzerdə açın. Ödənişə başlamazdan əvvəl bank kartını da seçə bilərsiniz.':'Google Pay üçün uyğun Android telefonda Chrome-da açın. Ödənişə başlamazdan əvvəl bank kartını da seçə bilərsiniz.';return;}
   if(apple&&data.widget){showExternal(data.widget,data.purpose);
    // Epoint's page forgets its payment after a rejected authorisation and its button then does
    // nothing. The operation is still open (just read from the server), so load the same page again.
    if(reloadApple&&frame){clearTimeout(frameTimer);frame.remove();frame=null;}reloadApple=false;
    const legacy=/\biPhone\b.*\bOS (\d+)[_\d]*/i.exec(navigator.userAgent||'');if(legacy&&Number(legacy[1])<17){status.textContent='Bu iPhone-da Apple Pay-i ayrıca Epoint pəncərəsində açın. Mövcud əməliyyat istifadə olunur; yeni ödəniş yaradılmır. Sonra nəticəni burada yoxlaya bilərsiniz.';retry.hidden=false;widgetNeedsReload=true;return;}}
   if(['card','birbank','m10'].includes(data.method)&&data.redirect&&!walletOpened){walletOpened=true;
    const target=new URL(data.redirect);if(target.protocol!=='https:'||target.username||target.password||target.port)throw Error('Ödəniş keçidi düzgün deyil.');
    status.textContent=name+' ödəniş səhifəsi açılır…';notify('Ödəniş səhifəsinə yönləndirilirsiniz…',{type:'info',sound:'add',eventId:'redirect:'+ref});stopped=true;pageTimer=setTimeout(()=>{if(!doc.hidden)stall(true);},8000);location.replace(target.href);return;
   }
   if(walletOpened&&data.redirect){stopped=true;location.replace(paymentSelectionURL(ref,data.purpose));return;}
   else if(!data.widget){status.textContent='Ödəniş səhifəsi hazırlanır…';retry.hidden=false;}
   else if(!frame){
    const url=new URL(data.widget);if(url.protocol!=='https:'||url.port||url.username||url.password||!(url.hostname==='epoint.az'||url.hostname.endsWith('.epoint.az')))throw Error('Ödəniş keçidi düzgün deyil.');
    frame=doc.createElement('iframe');frame.title=name+' — Epoint təhlükəsiz ödəniş';frame.allow='payment '+url.origin;frame.referrerPolicy='strict-origin-when-cross-origin';const nextFrame=frame;
    frame.addEventListener('load',()=>{clearTimeout(frameTimer);if(frame!==nextFrame)return;nextFrame.dataset.loaded='';stall(false);if(googleIssue){status.textContent=widgetIssueText;retry.hidden=false;return;}status.textContent=copy('Rəsmi '+name+' düyməsi ilə davam edin. '+(purchase?'Sifariş server təsdiqindən sonra ödənilmiş sayılacaq.':'Balans ödəniş təsdiqləndikdən sonra artırılacaq.'),'Düyməyə klik edərək ödənişi tamamlayın.');retry.hidden=apple&&!widgetNeedsReload;},{once:true});
    frame.addEventListener('error',()=>{notify('Ödəniş səhifəsi açıla bilmədi.',{type:'error',sound:'remove',eventId:'opening:'+ref});clearTimeout(frameTimer);if(frame!==nextFrame)return;stall(true);widgetNeedsReload=true;status.textContent=copy('Ödəniş ekranı yüklənmədi. Yenidən cəhd edin.','Ödəniş ekranı açıla bilmədi. Geri qayıdaraq seçiminizi yoxlaya bilərsiniz.');retry.hidden=false;},{once:true});
    frame.src=url.href;host.replaceChildren(frame);status.textContent='Ödəniş ekranı açılır…';frameTimer=setTimeout(()=>{if(frame===nextFrame&&frame.isConnected){stall(true);widgetNeedsReload=true;status.textContent=copy('Ödəniş ekranı gecikir. Yenidən cəhd edin.','Ödəniş ekranı gecikir. Əməliyyatın nəticəsi yoxlanılır…');retry.hidden=false;}},8000);
   }

   if(googleIssue&&data.method==='google-pay'){status.textContent=widgetIssueText;retry.hidden=false;retry.textContent='Eyni Google Pay pəncərəsini yenidən aç';}
   if(apple&&widgetNeedsReload){status.textContent='Apple Pay pəncərəsi tamamlanmadı. Mövcud əməliyyatla yenidən aça və ya geri qayıda bilərsiniz.';retry.textContent='Eyni Apple Pay pəncərəsini yenidən aç';retry.hidden=false;}
  }catch(e){notify('Ödəniş səhifəsi açıla bilmədi.',{type:'error',sound:'remove',eventId:'opening:'+ref});if(e.code==='CHECKOUT_EMAIL_UNVERIFIED'){stopped=true;if(frame){frame.remove();frame=null;}host.replaceChildren();status.textContent=e.message;retry.hidden=true;try{const {requestEmailConfirmation}=await import('./auth-forms.js?v=checkout-verified-account-1');await requestEmailConfirmation({checkout:true,onVerified:()=>location.assign('/sebet'),onCancel:()=>location.assign('/sebet')});}catch{}return;}widgetNeedsReload=apple;status.textContent=e.status===401?'Ödənişi başladığınız hesabla daxil olun.':e.status===404?'Bu hesab üçün ödəniş tapılmadı.':'Ödəniş səhifəsi açıla bilmədi. Yenidən cəhd edin və ya geri qayıdın.';login.hidden=e.status!==401;retry.hidden=false;}
  finally{running=false;retry.disabled=false;if(confirming){result.hidden=true;retry.hidden=true;if(!stopped&&!paused)timer=setTimeout(refresh,again?0:15000);again=false;return;}if(apple){retry.hidden=!widgetNeedsReload;result.hidden=false;}if(!stopped&&!paused){if(again){again=false;timer=setTimeout(refresh,0);}else if(++count<45)timer=setTimeout(refresh,Math.min(12000,4000+Math.floor(count/10)*2000));else{status.textContent='Ödəniş hələ tamamlanmayıb. Geri qayıdıb başqa üsul da seçə bilərsiniz.';retry.textContent='Yenidən yoxla';retry.hidden=false;}}}
 }
 retry.addEventListener('click',()=>{googleIssue=null;widgetNeedsReload=false;retry.textContent='Yenidən yoxla';count=0;clearTimeout(frameTimer);if(frame){frame.remove();frame=null;}void refresh();});
 window.addEventListener('message',event=>{if(!frame||event.source!==frame.contentWindow||event.origin!==new URL(frame.src).origin||!['success','failed','error'].includes(event.data?.status))return;
  if(apple&&event.data.status!=='success'&&event.data.message!=='cancelled'){reloadApple=true;say('Apple Pay ödənişi tamamlanmadı. Düyməyə yenidən basın, ayrıca pəncərədə açın və ya başqa üsul seçin. Yeni ödəniş yaradılmır.');}
  else if(event.data.status!=='success'&&Date.now()-hintAt<3000||approved)return;hintAt=Date.now();if(apple&&event.data.status!=='success')widgetNeedsReload=true;if(main.dataset.method==='google-pay'&&event.data.status!=='success'){googleIssue=widgetIssue(event.data);status.textContent=widgetIssueText;retry.textContent='Eyni Google Pay pəncərəsini yenidən aç';retry.hidden=false;void fetch('/api/payments/epoint/widget-issue',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({ref,code:googleIssue.code}),signal:AbortSignal.timeout(5000)}).catch(()=>{});}else if(event.data.status==='success'){
   // The bank window reports an approval. It proves no payment, but from now on
   // this attempt must not be closed; only the bank's result decides.
   approved=true;
   void fetch('/api/payments/epoint/widget-issue',{method:'POST',credentials:'same-origin',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({ref,code:'confirmed'})}).catch(()=>{}).finally(()=>{again=running;void refresh();});
   return;
  }else status.textContent='Ödəniş yoxlanılır…';again=running;void refresh();});
 window.addEventListener('pagehide',()=>{paused=true;clearTimeout(timer);clearTimeout(frameTimer);clearTimeout(pageTimer);clearTimeout(popupTimer);});window.addEventListener('pageshow',event=>{if(!event.persisted)return;
  // Back from the bank page (restored from the browser's memory) is a return.
  if(walletOpened){location.replace(paymentSelectionURL(ref,lastPurpose));return;}
  paused=false;stopped=false;count=0;void refresh();});window.addEventListener('focus',()=>{if(!stopped)void refresh();});doc.addEventListener('visibilitychange',()=>{if(doc.hidden)clearTimeout(popupTimer);if(!doc.hidden&&!stopped)void refresh();});status.textContent='Ödəniş səhifəsi hazırlanır…';await refresh();
}
if(typeof document!=='undefined')void showEpointPayment();
