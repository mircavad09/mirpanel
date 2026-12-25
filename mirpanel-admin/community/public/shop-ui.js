import {notify,paymentNotice} from '/top-notifications.js?v=1';
import {orderChatDestination} from './order-chat-cards.js?v=1';
import {cartIdentity,paidCartReminder} from '/bell-cart.js?v=1';
import {checkoutConsentVersion,checkoutConsentExecution} from './checkout-consent.js?v=compact-consent-v3-20261206';
import {paymentTileIcon} from './payment-tile-icon.js?v=bank-first-20261204';
import {renderCheckoutSummary,scrollCheckoutTarget} from './checkout-summary.js?v=netflix-purchase-flows-1';
import {renderCartUpper} from './cart-upper.js?v=metal-1';
import {productPaymentChoices,readProductPaymentMethods} from './product-payment.js?v=wallet-device-2';
import '/request-recovery.js?v=bounded-1';
const {ensureCart}=await window.MirpanelRecovery.module('/cart-ready.js?v=v3a-efab4782db7cb3fd');

await ensureCart();
import {parseTopupCents,topupAmountText} from '/community-assets/topup-amount.js?v=topup-20261104';
let walletModule;
const loadWalletModule=()=>walletModule??=window.MirpanelRecovery.module('/community-assets/wallet-topup.js?v=checkout-methods-20261212').catch(e=>{walletModule=null;throw e;});
export function mountShop(){
const life=new AbortController(),on=(target,name,fn)=>target.addEventListener(name,fn,{signal:life.signal});
let methodRead,knownMethods;
const paymentMethods=()=>methodRead??=readProductPaymentMethods(life.signal).then(value=>(knownMethods=value)).catch(e=>{methodRead=null;throw e;});
try{
 const cached=JSON.parse(sessionStorage.getItem('mirpanel.cart.methods.v4')||'null');
 if(cached&&Date.now()-cached.at<300000&&Array.isArray(cached.values))knownMethods=new Set(cached.values.filter(method=>!['apple-pay','google-pay'].includes(method)));
}catch{}
const checkoutStorage=window.MirpanelStorefrontView?.storage||localStorage;
const cartPage=location.pathname==='/sebet';
const paymentPath=cartPage?'/sebet':'/odenis';
const root=document.getElementById('shopApp'),app=cartPage?document.createElement('div'):root,cart=window.MirpanelCart,route=location.pathname,base='/api/payments/shop',money=c=>(Number(c)/100).toFixed(2)+' ₼';
if(route==='/odenis')app.dataset.shopCheckout='';
if(route==='/balans'){app.classList.add('shop-wallet-page');document.body.classList.add('wallet-page-active');}
let renewalDraft=new URLSearchParams(location.search).get('renewDraft');let renewalSource=null;
const orderReference=value=>/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value||'');
const separateReference=new URLSearchParams(location.search).get('separateFrom');
let separateFrom=!renewalDraft&&orderReference(separateReference)?separateReference:null;
const readyForTokens=route==='/odenis'&&new URLSearchParams(location.search).get('token')==='1';
const isToken=item=>item.productId==='mirpanel-token';
const activeCartItems=()=>cart.checkout().filter(item=>isToken(item)===readyForTokens);
const checkoutItems=()=>returnedItems||activeCartItems();
const tokenPayload=items=>items[0]?.tokenCount?{tokenCount:items[0].tokenCount}:{};
const walletLoading=app.querySelector('.shop-wallet-loading')?.cloneNode(true);
const el=(t,text,cls)=>{const n=document.createElement(t);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;},link=(text,href)=>{const a=el('a',text,'shop-link');a.href=href;return a;},button=(text,fn,primary=false)=>{const b=el('button',text,primary?'shop-primary':'');b.type='button';b.onclick=fn;return b;};
let accountEpoch=0;
let closed=false,working=false,profile=null,group=null,confirmationTimer,confirmationRefresh,confirmationReading=false,walletFlow;
const resultChecks=new Map();
let chosenPaymentMethod=null;const paymentExpansion={open:false};
let returnSelection=null,returnedItems=null,missingAttempt=null;
let checkoutView=route==='/odenis',consentAccepted=false,consentQuote='',paymentReady=false;
const mobileCheckout=()=>matchMedia('(max-width:760px)').matches;
function revealPayment(panel){
 if(!mobileCheckout()||!panel?.isConnected)return;
 const header=document.querySelector('.site-header'),bottom=header?.getBoundingClientRect().bottom||0;
 const title=(panel.querySelector('h2,legend')||panel).getBoundingClientRect();
 if(title.top>=bottom&&title.bottom<innerHeight-72)return;
 window.scrollTo({top:Math.max(0,scrollY+panel.getBoundingClientRect().top-bottom-8),behavior:'instant'});
}
function basketURL(path){if(window.MirpanelNavigation)window.MirpanelNavigation.replaceURL(path);else history.replaceState(history.state,'',path);}
function checkoutURL(id){
 const query=new URLSearchParams();
 if(id)query.set('paymentReturn',id);
 if(renewalDraft)query.set('renewDraft',renewalDraft);
 if(separateFrom)query.set('separateFrom',separateFrom);
 return paymentPath+(query.size?'?'+query:'');
}
function paymentReturnURL(id){basketURL(checkoutURL(id));}
const requests=new Set();
function retryDelay(header, fallback){
 if(header&&/^\d+(?:\.\d+)?$/.test(header.trim()))return Math.max(1,Math.ceil(Number(header)));
 const date=header?Date.parse(header):NaN;
 if(Number.isFinite(date))return Math.max(1,Math.ceil((date-Date.now())/1000));
 return Math.max(1,Math.ceil(Number(fallback)||30));
}
const error=el('p','','shop-error');error.setAttribute('role','alert');const status=el('p');status.setAttribute('role','status');
async function api(path,body,{file,timeout=30000,signal,attempts}={}){const epoch=accountEpoch;const c=new AbortController(),abort=()=>c.abort();if(signal?.aborted)c.abort();else signal?.addEventListener('abort',abort,{once:true});requests.add(c);const retryRead=body===undefined&&!file||path==='/quote',t=retryRead?null:setTimeout(()=>c.abort(),timeout);try{const r=await (retryRead?window.MirpanelRecovery.read:fetch)(base+path,{method:body!==undefined||file?'POST':'GET',credentials:'same-origin',cache:'no-store',headers:file?{'Content-Type':file.type||'application/octet-stream'}:body!==undefined?{'Content-Type':'application/json'}:{},body:file|| (body===undefined?undefined:JSON.stringify(body)),signal:c.signal},retryRead?{timeout,attempts,quote:path==='/quote'}:undefined);const d=await r.json().catch(()=>({}));if(epoch!==accountEpoch)throw Object.assign(Error('Account changed.'),{code:'ACCOUNT_CHANGED'});if(!r.ok)throw Object.assign(Error(d.error||'Əməliyyat tamamlanmadı. Yenidən cəhd edin.'),{status:r.status,code:d.code,paymentRef:d.paymentRef,
  shortfallCents:d.shortfallCents,retryAfter:r.status===429?retryDelay(r.headers.get('Retry-After'),d.retryAfter):0});return d;}catch(e){if(epoch!==accountEpoch)throw Object.assign(Error('Account changed.'),{code:'ACCOUNT_CHANGED'});if(e.name==='AbortError')throw Object.assign(Error('Cavab gecikdi. Eyni əməliyyatı yenidən sınayın.'),{status:504});throw e;}finally{clearTimeout(t);signal?.removeEventListener('abort',abort);requests.delete(c);}}
async function run(fn){if(working)return;working=true;error.textContent='';app.setAttribute('aria-busy','true');try{await fn();}catch(e){if(!closed&&e.code!=='ACCOUNT_CHANGED'){if(e.code==='CHECKOUT_LOGIN_REQUIRED'){checkoutLogin();}else if(e.code==='CHECKOUT_EMAIL_UNVERIFIED'&&route!=='/balans'){try{await checkoutVerification();}catch(err){error.textContent=err.message;}}else error.textContent=e.message;}}finally{working=false;app.removeAttribute('aria-busy');}}
function card(title){const n=el('section',null,'shop-card');if(title)n.append(el('h2',title));return n;}
function login(){const n=card('Balansı artırmaq üçün daxil olun və ya qeydiyyatdan keçin'),back=backFromWallet(),destination=back?'/balans?returnTo='+encodeURIComponent(back)+(giftReturn()?'&flow=gift':''):'/balans',next=encodeURIComponent(destination+(location.hash==='#balansi-artir'?location.hash:'')),actions=el('div',null,'shop-actions');actions.append(link('Daxil ol','/hesab?next='+next),link('Qeydiyyatdan keç','/hesab?mode=signup&next='+next));n.append(actions);if(back)n.append(link(giftReturn()?'← Hədiyyəyə qayıt':'← Alışa qayıt',back));app.replaceChildren(el('h1','Balansım'),n,error);}
function refreshAccount(){window.refreshCommunityNav?.();}
function checkoutLogin(){
 const box=card('Hesabına daxil ol');
 box.append(el('p','Sifariş vermək üçün hesab lazımdır. Qeydiyyat pulsuzdur.'),
  link('Giriş et','/hesab?next=%2Fsebet&from=cart'),link('Qeydiyyat','/hesab?mode=signup&next=%2Fsebet&from=cart'),
  link('Səbətə qayıt','/sebet'));
 app.replaceChildren(box,error);
}
async function checkoutVerification(){
 group=null;consentAccepted=false;paymentReady=false;
 const {requestEmailConfirmation}=await import('/community-assets/auth-forms.js?v=code-queue-20261130');
 if(!closed)await requestEmailConfirmation({checkout:true,signal:life.signal,
  onVerified:()=>location.replace('/sebet'),onCancel:()=>location.replace('/sebet')});
}
// E-mail not verified (CHECKOUT_EMAIL_UNVERIFIED): say why payment is closed and offer the existing confirmation mail.
let emailBlocked=false;
function showEmailBlock(){
 emailBlocked=true;
 const choices=app.querySelector('.checkout-choices');for(const b of app.querySelectorAll('.checkout-final-submit,.checkout-final-submit button'))b.disabled=true;
 let box=app.querySelector('.checkout-email-block');if(box)return;
 box=el('div',null,'checkout-email-block shop-error');box.setAttribute('role','alert');box.append(el('p','Sifariş vermək üçün e-poçtunuzu təsdiqləyin. Təsdiqdən sonra ödəniş düyməsi açılacaq.'));
 const send=el('button','Təsdiq linkini yenidən göndər','btn primary checkout-email-send');send.type='button';send.onclick=()=>void checkoutVerification().catch(err=>{error.textContent=err.message;});box.append(send);
 (app.querySelector('.checkout-final-submit')||choices||app).before?.(box);
}
function paymentItem(item){
 const row=el('div',null,'shop-product'),img=el('img'),info=el('div');
 img.src=item.image||'/favicon.ico?v=full-original-20261129';img.alt='';
 info.append(el('h2',item.title),el('p',item.planName||item.plan_name,'shop-muted'),
  el('strong',item.unitCents==null?'—':(isToken(item)?'':item.quantity+' × ')+checkoutMoney(item.unitCents),'shop-price'));
 row.append(img,info);
 const section=card();section.append(row);return section;
}
let basketEpoch=0,viewCartKey='';
function refreshBasket(){
 consentAccepted=false;paymentReady=false;
 app.querySelectorAll('.checkout-choices button,.checkout-choices input').forEach(n=>n.disabled=true);
 return checkoutView&&!group?payment():undefined;
}
if(route==='/odenis')on(window,'mirpanel:cart',()=>{
 if(!renewalSource&&viewCartKey&&viewCartKey!==JSON.stringify(cart.read())&&!group&&!working)void run(refreshBasket);
});
function editRenewalSummary(item){return run(async()=>{const m=await import('./cart-entry.js?v=separate-checkout-20261211');await m.editCartLine(cart.read().find(x=>x.lineId===item.lineId||x.draftId===item.draftId),{onSaved:()=>void run(refreshBasket)});});}
on(root,'mirpanel:renewal-edit',e=>{if(paymentReady&&!group)void editRenewalSummary(e.detail);});
function checkoutLayout(q,panel){
 if(!document.querySelector('link[data-checkout-desktop-style]')){const css=el('link');css.rel='stylesheet';css.href='/community-assets/checkout-desktop.css?v=1';css.dataset.checkoutDesktopStyle='';css.dataset.shellPersistent='';document.head.append(css);}

 if(!document.querySelector('link[data-checkout-unified-style]')){const css=el('link');css.rel='stylesheet';css.href='/community-assets/checkout-unified.css?v=bank-return-2';css.dataset.checkoutUnifiedStyle='';css.dataset.shellPersistent='';document.head.append(css);}
 const unified=el('section',null,'checkout-unified-card');unified.setAttribute('aria-label','Sifariş xülasəsi və ödəniş');unified.append(renderCheckoutSummary(q,{confirmed:paymentReady,onRenewalEdit:item=>void editRenewalSummary(item)}),panel);

 if(cartPage){const foot=root.querySelector('[data-cart-summary]');if(!foot)return;foot.removeAttribute('id');app.className='shop-page shop-checkout-grid cart-checkout-summary';app.replaceChildren(unified,error);foot.replaceChildren(...foot.querySelectorAll(':scope>.mir-cart-notice,:scope>.mir-cart-retry'),app);return;}
 const layout=el('div',null,'shop-checkout-grid'),left=el('section',null,'shop-checkout-cart');
 left.setAttribute('aria-label','Səbətdəki məhsullar');left.id='mirpanel-cart-edit';
 if(renewalSource)left.append(paymentItem(q.items[0]));else left.append(renderCartUpper(q,{confirmed:paymentReady,onRenewalEdit:item=>void editRenewalSummary(item),onQuantity:(x,n)=>{try{cart.set(x.productId,x.planIndex,n,undefined,undefined,x.lineId);}catch(e){error.textContent=e.message;}},onRemove:x=>{try{cart.set(x.productId,x.planIndex,0,undefined,undefined,x.lineId);}catch(e){error.textContent=e.message;}},onPayment:()=>void scrollCheckoutTarget('mirpanel-order-summary')}));
 if(checkoutView)panel.classList.add('checkout-priority');
 layout.append(left,unified);app.classList.add('shop-combined');app.replaceChildren(layout,error);
}
function basketPreview(items){
 const previewRows=cart.previewRows?.(items)||items.map(x=>({...x,title:x.productId}));
 const total=previewRows.every(x=>Number.isSafeInteger(x.unitCents))?previewRows.reduce((sum,x)=>sum+x.unitCents*x.quantity,0):null;
 return {items:previewRows,totalCents:total};
}
function topupLink(){
 const a=link('Balansı artır','/balans?returnTo='+encodeURIComponent(readyForTokens?'/odenis?mode=wallet&token=1':'/odenis?mode=wallet')+'#balansi-artir');
 a.classList.add('shop-primary','shop-return','checkout-topup-link');
 return a;
}
function backFromWallet(){const value=new URLSearchParams(location.search).get('returnTo')||'';return /^\/(?:mehsul(?:\/[a-z0-9-]+\/?)?|odenis\?mode=wallet(?:&token=1)?|sebet|qrup)?$/.test(value)?value:'';}
function giftReturn(){return backFromWallet()==='/qrup'&&new URLSearchParams(location.search).get('flow')==='gift';}
const returnChoiceKey=id=>'mirpanel.cart.return-choice.'+id;
const knownPaymentMethod=method=>['wallet','card','apple-pay','google-pay','birbank','m10'].includes(method);
const consentKey=(items,q)=>JSON.stringify([cartIdentity(items),q.totalCents,q.documentPolicyVersion,checkoutConsentVersion]);
function returnConsent(id,items){
 try{const value=sessionStorage.getItem('mirpanel.cart.consent.'+id),key=JSON.parse(value);if(Array.isArray(key)&&key[0]===cartIdentity(items)&&key[3]===checkoutConsentVersion)return value;}catch{}
 return null;
}
function rememberPaymentMethod(method){if(returnSelection&&method)try{sessionStorage.setItem(returnChoiceKey(returnSelection.id),method);}catch{}}
const checkoutKey=()=>renewalDraft?'mirpanel.subscription.checkout.'+renewalDraft:readyForTokens?'mirpanel.cart.token-checkout.v1':separateFrom?'mirpanel.cart.separate.'+separateFrom:'mirpanel.cart.checkout.v1';
let pendingKey=checkoutKey();
const paymentScope=()=>separateFrom?{separateFrom}:{};
function savedCheckout(){try{return JSON.parse(checkoutStorage.getItem(pendingKey)||'null');}catch{return null;}}
function forgetCheckoutReturn(id){
 if(savedCheckout()?.id===id)checkoutStorage.removeItem(pendingKey);
 returnSelection=null;if(!renewalDraft)returnedItems=null;
 clearTimeout(confirmationTimer);confirmationRefresh=null;
 const url=new URL(location.href);if(url.searchParams.get('paymentReturn')===id){url.searchParams.delete('paymentReturn');basketURL(url.pathname+url.search+url.hash);}
}
async function requestKey(items,mode,methodId){const bytes=new TextEncoder().encode(JSON.stringify({items,mode,methodId})),digest=await crypto.subtle.digest('SHA-256',bytes),input=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join(''),old=savedCheckout();if(old?.input===input&&(!returnSelection||old?.id!==returnSelection.id))return old;const value={input,requestId:crypto.randomUUID(),cartFingerprint:cartIdentity(items)};checkoutStorage.setItem(pendingKey,JSON.stringify(value));return value;}
const checkoutMoney=c=>money(c).replace('.',',');
function checkoutIcon(path){const span=el('span',null,'checkout-icon');span.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+path+'</svg>';return span;}
const cardIcon=()=>checkoutIcon('<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18m-14 5h4"/>'),walletIcon=()=>checkoutIcon('<path d="M20 8V6a2 2 0 0 0-2-2H6a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h12a2 2 0 0 0 2-2v-2M3 8h15"/><rect x="13" y="9" width="9" height="7" rx="2"/>');
async function payment(reveal=false,preview=null){
 // A fresh price check: the e-mail state comes from the server again.
 emailBlocked=false;
 const turn=++basketEpoch;
 const active=()=>!closed&&turn===basketEpoch;
 paymentReady=false;
 error.textContent='';
 const completed=new URLSearchParams(location.search).get('completed');let pending=savedCheckout();
 let returned=new URLSearchParams(location.search).get('paymentReturn');
 if(!returned&&pending?.bankAttempt===true&&/^[a-f0-9-]{36}$/i.test(pending.id||''))returned=pending.id;
 const current=activeCartItems();
 if(!renewalDraft&&!separateFrom&&current.length&&pending?.id&&pending.cartFingerprint&&pending.cartFingerprint!==cartIdentity(current)){
  if(returned===pending.id)returned=null;
  forgetCheckoutReturn(pending.id);pending=null;
 }
 if(/^[a-f0-9-]{36}$/i.test(returned||'')){
  if(current.length){
   returnSelection={id:returned,status:'pending'};
   try{const value=sessionStorage.getItem(returnChoiceKey(returned))||(pending?.id===returned?pending.method:null);if(knownPaymentMethod(value))chosenPaymentMethod=value;}catch{}
   const accepted=returnConsent(returned,current);if(accepted){consentQuote=accepted;consentAccepted=true;try{if(sessionStorage.getItem('mirpanel.cart.consent-choice.'+returned)==='false')consentAccepted=false;}catch{}}
   renderPayment(preview||basketPreview(current),current,{pending:true,reveal});
  }
  await restorePaymentSelection(returned,true);return;
 }
 const recovering=/^[0-9a-f-]{36}$/i.test(completed||'')||!!pending?.id;
 const items=checkoutItems();
 if(!items.length&&!recovering){location.replace('/sebet');return;}
 const initial=preview||basketPreview(items);
 viewCartKey=JSON.stringify(cart.read());
 renderPayment(initial,items,{pending:true,reveal});
 // Session verification and the authoritative quote are independent.
 const session=readSession();
 const quote=(!recovering&&items.length?api('/quote',{items,...tokenPayload(items)}):Promise.resolve(null))
  .then(data=>({data}),error=>({error}));
 try{
  const state=await session;
  if(!active())return;
  if(!state.ok&&state.status!==401&&state.status!==403)throw Error('Hesab məlumatı alınmadı.');
  profile=state.ok?state.data.profile:null;
  if(/^[0-9a-f-]{36}$/i.test(completed||'')){
   try{
    const saved=await api('/checkout?id='+encodeURIComponent(completed));
    if(!active())return;
    if(saved.state==='submitted'){group=saved;await paymentGroup(false);return;}
   }catch(e){if(e.status!==404)throw e;}
  }
  if(!profile){await checkoutLogin();return;}
  if(pending?.id){
   try{
    const saved=await api('/checkout?id='+encodeURIComponent(pending.id));
    if(!active())return;
    if(saved.state==='submitted'){group=saved;await paymentGroup();return;}
    if(saved.state==='reserved'){if(profile.emailVerified!==true){await checkoutVerification();return;}group=saved;await paymentGroup();return;}
    error.textContent='Əvvəlki rezervin vaxtı bitib. Səbətiniz qorunub.';
   }catch(e){if(e.status!==404)throw e;}
   checkoutStorage.removeItem(pendingKey);
  }
  // E-mail not confirmed: the checkout and the balance are shown; paying needs the confirmation
  // (yellow note on Balans; the server refuses with CHECKOUT_EMAIL_UNVERIFIED and the existing block opens).
  emailVerifiedKnown=profile.emailVerified===true;
  if(!items.length){location.replace('/sebet');return;}
  const result=await quote;
  if(result.error&&result.error.status===503)result.data=await quoteAfter503(items,active);
  else if(result.error)throw result.error;
  const q=result.data||await api('/quote',{items,...tokenPayload(items)});
  if(!active())return;
  if(!Number.isSafeInteger(q.totalCents)||!Array.isArray(q.items))throw Error('Ödəniş məlumatı alınmadı.');
  if(q.balanceCents===null&&!q.balanceUnavailable){await checkoutLogin();return;}
  const quoteKey=consentKey(items,q);
  if(consentQuote!==quoteKey){consentAccepted=missingAttempt?.consent===quoteKey;consentQuote=quoteKey;}
  paymentReady=true;quoteAutoRetries=0;clearTimeout(quoteRetryTimer);
  renderPayment(q,items);
  if(missingAttempt){missingAttempt=null;const note=el('p','Ödəniş uğursuz oldu. Seçdiyiniz üsulla yenidən ödəyə bilərsiniz.','checkout-return-note');note.setAttribute('role','status');app.querySelector('.checkout-final-submit')?.before(note);}
 }catch(e){
  if(active()&&e.code!=='ACCOUNT_CHANGED')renderPayment(initial,items,{failure:true,transient:!e.status||e.status>=500||e.name==='TypeError'});
 }
}
// Balance missing from the quote: the header's balance (same account) is shown at once; the balance alone
// is confirmed in the background with /wallet?summary=1 (8 s timeout) after 1, 2, 4, 8 s, then every 15 s,
// at once when the tab becomes visible or the connection returns, and not after 2 minutes.
// Nothing here pays: the server checks the balance again when the order is placed.
// /quote 503: quietly ask again every 2 s, at most 5 times (same pattern as the balance retry).
async function quoteAfter503(items,active,{tries=5,delay=2000}={}){let last;for(let i=0;i<tries;i++){await new Promise(r=>setTimeout(r,delay));if(!active())return null;try{return await api('/quote',{items,...tokenPayload(items)});}catch(e){last=e;if(e.status!==503)throw e;}}throw last;}
let balanceRetry=null,quoteRetryTimer=null,quoteAutoRetries=0,emailVerifiedKnown=null;
const QUOTE_AUTO_RETRIES=6,BALANCE_RETRY_DELAYS=[1000,2000,4000,8000],BALANCE_RETRY_EVERY=15000,BALANCE_RETRY_FOR=120000;
// The header's account state (browser-nav / account-header): its balance and e-mail confirmation.
function headerAccount(){const p=window.mirpanelAccountProfile;return p&&typeof p==='object'?p:null;}
function headerBalance(){const value=headerAccount()?.balanceCents,c=value==null?NaN:Number(value);return Number.isSafeInteger(c)&&c>=0?c:ownBalance;}
function emailUnverified(){if(emailVerifiedKnown!==null)return !emailVerifiedKnown;return headerAccount()?.emailVerified===false;}
// "Balans yoxlanılır…" is shown for at most 5 s; then the customer gets a button.
const BALANCE_WAIT=5000;let balanceWait=null,ownBalance=null;
function balanceLate(){return balanceWait!==null&&Date.now()-balanceWait.since>=BALANCE_WAIT;}
function waitForBalance(){
 if(balanceWait)return;
 const wait=balanceWait={since:Date.now()};
 wait.timer=setTimeout(()=>{if(!closed&&balanceWait===wait)app.showLateBalance?.();},BALANCE_WAIT);
}
function restartBalance(){clearTimeout(balanceWait?.timer);balanceWait=null;waitForBalance();}
// Balance of the preview (price still loading): read on its own, no other method waits for it.
let balanceRead=null;
function readOwnBalance(show){
 if(balanceRead)return;const epoch=accountEpoch;
 balanceRead=api('/wallet?summary=1',undefined,{attempts:0,timeout:8000}).then(d=>{
  if(closed||epoch!==accountEpoch||!Number.isSafeInteger(d?.cents)||d.cents<0)return;
  ownBalance=d.cents;if(typeof d.emailVerified==='boolean')emailVerifiedKnown=d.emailVerified;show();
 }).catch(()=>{}).finally(()=>{balanceRead=null;});
}
function stopBalanceRetry(){const st=balanceRetry;if(!st)return;clearTimeout(st.timer);st.done=true;window.removeEventListener('online',st.now);document.removeEventListener('visibilitychange',st.visible);window.removeEventListener('mirpanel:account',st.account);}
function scheduleBalanceRetry(q,items,{restart=false}={}){
 if(balanceRetry?.q===q&&!restart)return;
 stopBalanceRetry();
 const st=balanceRetry={q,items,count:0,timer:0,done:false,started:Date.now(),busy:false};
 const next=()=>{if(balanceRetry!==st||st.done)return;if(Date.now()-st.started>=BALANCE_RETRY_FOR){stopBalanceRetry();return;}
  st.timer=setTimeout(tick,st.count<BALANCE_RETRY_DELAYS.length?BALANCE_RETRY_DELAYS[st.count]:BALANCE_RETRY_EVERY);};
 const tick=async()=>{
  if(balanceRetry!==st||st.done||st.busy)return;clearTimeout(st.timer);st.busy=true;st.count++;
  try{const d=await api('/wallet?summary=1',undefined,{attempts:0,timeout:8000});
   if(balanceRetry!==st)return;
   if(typeof d?.emailVerified==='boolean')emailVerifiedKnown=d.emailVerified;
   if(Number.isSafeInteger(d?.cents)&&d.cents>=0){const value={...q,balanceCents:d.cents};delete value.balanceUnavailable;stopBalanceRetry();balanceRetry=null;if(viewCartKey===JSON.stringify(cart.read())&&!returnSelection)paymentReady=true;if(app.isConnected)renderPayment(value,items);return;}
  }catch{}finally{st.busy=false;}
  next();
 };
 st.now=()=>void tick();st.visible=()=>{if(document.visibilityState==='visible')void tick();};
 // The header's account state may arrive after the checkout: show its balance as soon as it does.
 st.account=()=>{if(balanceRetry===st&&!st.done&&headerBalance()!==null&&app.isConnected)renderPayment(q,items);};
 window.addEventListener('online',st.now);document.addEventListener('visibilitychange',st.visible);window.addEventListener('mirpanel:account',st.account);
 next();
}
function renderPayment(q,items,{pending=false,failure=false,transient=false,reveal=false}={}){
 const confirmed=!pending&&!failure,quoted=q;
 // The quote has no balance: confirm it in the background, show the header's balance meanwhile.
 if(confirmed&&!(Number.isSafeInteger(q.balanceCents)&&q.balanceCents>=0)&&q.balanceUnavailable===true)scheduleBalanceRetry(quoted,items);
 if(!(Number.isSafeInteger(q.balanceCents)&&q.balanceCents>=0)&&headerBalance()!==null){q={...q,balanceCents:headerBalance()};delete q.balanceUnavailable;}
 const balanceKnown=Number.isSafeInteger(q.balanceCents)&&q.balanceCents>=0,unverified=emailUnverified();let selectedMethod=chosenPaymentMethod,sending=false,leaving=false;
 if(balanceKnown){clearTimeout(balanceWait?.timer);balanceWait=null;}
 const checkBalanceAgain=()=>{
  restartBalance();
  if(confirmed)scheduleBalanceRetry(quoted,items,{restart:true});
  else readOwnBalance(()=>{if(choices.isConnected)renderPayment(quoted,items,{pending});});
  for(const n of choices.querySelectorAll('.checkout-balance-late')){n.classList.remove('checkout-balance-late');n.classList.add('checkout-balance-loading');n.textContent='Balans yoxlanılır…';}
  updateChoice();
 };
 function lateDetail(node){
  node.classList.remove('checkout-balance-loading');node.classList.add('checkout-balance-late');
  const again=button('Yenidən yoxla',event=>{event?.preventDefault?.();checkBalanceAgain();});again.classList.add('checkout-balance-again');node.replaceChildren(again);
 }
 const choices=card();choices.classList.add('checkout-choices');
 app.showLateBalance=()=>{if(!choices.isConnected||balanceKnown)return;const node=choices.querySelector('.checkout-balance-loading');if(node)lateDetail(node);updateChoice();};
 const options=el('fieldset',null,'checkout-methods checkout-payment-groups'),primary=el('div',null,'checkout-primary-methods');const paymentLegend=el('legend','Ödəniş üsulu');paymentLegend.prepend(cardIcon());options.append(paymentLegend,primary);
 for(const [value,title,sub,icon] of [

  ['wallet','Balans',balanceKnown?checkoutMoney(q.balanceCents):null,walletIcon]
 ]){
  const tile=el('label',null,'checkout-tile'),radio=el('input');
  radio.type='radio';radio.name='paymentMode';radio.value=value;
  radio.disabled=false;radio.checked=value===selectedMethod;radio.onchange=()=>{if(radio.checked){chosenPaymentMethod=selectedMethod=value;rememberPaymentMethod(value);updateChoice();}};
  if(radio.disabled)tile.classList.add('checkout-tile-disabled');
  const detail=el('small',sub);
  if(value==='wallet'&&!balanceKnown){
   detail.setAttribute('role','status');
   waitForBalance();
   if(pending)readOwnBalance(()=>{if(choices.isConnected)renderPayment(quoted,items,{pending});});
   if(balanceLate())lateDetail(detail);
   else{detail.textContent='Balans yoxlanılır…';detail.classList.add('checkout-balance-loading');}
  }
  tile.append(radio,paymentTileIcon('wallet',el),el('strong',title),detail,el('span','✓','checkout-check'));
  primary.append(tile);
  // E-mail not confirmed: the balance is shown; paying with it needs the confirmation (server-checked too).
  if(value==='wallet'&&unverified){const note=el('div',null,'checkout-balance-verify');note.setAttribute('role','status');
   const send=el('button','Təsdiq linki göndər','checkout-balance-verify-send');send.type='button';send.onclick=event=>{event.preventDefault();event.stopPropagation();void checkoutVerification().catch(err=>{error.textContent=err.message;});};
   note.append(el('span','Balansla ödəmək üçün e-poçtunuzu təsdiqləyin'),send);primary.after(note);}
 }
 if((!confirmed||q.totalCents>=100&&q.totalCents<=50000)&&!readyForTokens&&!q.items.some(x=>x.renewalOnly&&x.renewalKind!=='existing'))void productPaymentChoices({host:options,el,signal:life.signal,initial:knownMethods,autoSelect:!returnSelection,availability:paymentMethods,getSelected:()=>chosenPaymentMethod,expansion:paymentExpansion,onRender:()=>updateChoice(),select:method=>{chosenPaymentMethod=selectedMethod=method;rememberPaymentMethod(method);updateChoice();}}).catch(()=>{if(options.isConnected)options.append(el('p','Bank üsulları alınmadı.','shop-muted'),button('Yenidən yüklə',()=>void run(()=>payment(true,q))));});
 if(separateFrom&&!returnSelection)choices.append(el('p','Ayrıca yeni sifariş. Əvvəlki ödəniş öz sifarişində qalır.','shop-muted'));
 choices.append(options,el('p','Komissiya yoxdur — hansı üsulu seçsəniz, gördüyünüz qiyməti ödəyirsiniz. Ödəniş rüsumunu MirPanel qarşılayır.','checkout-fee-note'));const walletStatus=el('div',null,'checkout-warning');choices.append(walletStatus);
 const stockOk=q.items.every(x=>!x.salesDisabled&&(x.available==null||x.available>=x.quantity));if(confirmed&&!stockOk)choices.append(el('p','Səbətdəki bəzi məhsullar seçdiyiniz sayda stokda yoxdur.','shop-error'),link('Səbətə qayıt','/sebet'));
 const detailsOk=q.items.every(x=>!x.detailsMissing);if(confirmed&&!detailsOk&&q.items.some(x=>x.detailsMissing&&x.renewalKind!=='existing'))choices.append(el('p','Sifariş məlumatları natamamdır. Paketi məhsul səhifəsində yenidən seçib məlumatları daxil edin.','shop-error'),link('Məhsullara bax','/mehsul'));
 const termsOk=q.items.every(x=>!x.termsMissing);if(confirmed&&!termsOk&&q.items.some(x=>x.termsMissing&&x.renewalKind!=='existing'))choices.append(el('p','Məhsul və paket şərtlərini səbətə əlavə etməzdən əvvəl təsdiqləyin.','shop-error'),link('Məhsullara qayıt','/mehsul'));
 const consent=el('label',null,'shop-consent checkout-consent'),accept=el('input'),legal=el('span');accept.type='checkbox';accept.checked=consentAccepted;accept.disabled=!confirmed&&!returnSelection;
 const legalLink=(title,id)=>{const a=link(title,'/sertler#sertler-'+id);a.target='_blank';a.rel='noopener';a.addEventListener('click',event=>event.stopPropagation());return a;};
 legal.append(legalLink('Ödəniş qaydalarını',4),' və ',legalLink('geri qaytarma şərtlərini',6),' oxudum və qəbul edirəm. ',checkoutConsentExecution);
 consent.append(accept,legal);choices.append(consent);accept.onchange=()=>{consentAccepted=accept.checked;if(returnSelection)try{sessionStorage.setItem('mirpanel.cart.consent-choice.'+returnSelection.id,String(accept.checked));}catch{}if(accept.checked){warning.hidden=true;consent.classList.remove('checkout-consent-required');accept.removeAttribute('aria-invalid');}updateChoice();};
 const warning=el('p','Davam etmək üçün yuxarıdakı şərtləri qəbul edin.','checkout-consent-warning');warning.id='checkout-consent-warning';warning.hidden=true;warning.setAttribute('role','status');accept.setAttribute('aria-describedby',warning.id);
 const progressNote=el('p',null,'shop-muted checkout-submit-status');progressNote.id='checkout-submit-status';progressNote.setAttribute('role','status');progressNote.hidden=true;
 const go=button('Sifarişi tamamla',()=>{const method=options.querySelector('input[name="paymentMode"]:checked:not(:disabled)')?.value;if(!method||go.disabled||!paymentReady||sending||working)return;if(!consentAccepted){warning.hidden=false;consent.classList.add('checkout-consent-required');accept.setAttribute('aria-invalid','true');const rect=consent.getBoundingClientRect();if(rect.top<100||rect.bottom>innerHeight-100)consent.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});accept.focus({preventScroll:true});return;}choices.querySelectorAll('.checkout-return-note,.checkout-opening-error').forEach(n=>n.remove());submission++;submitting=true;sending=true;updateChoice();void run(async()=>{try{await (method==='wallet'?submit():submitElectronic(method));}finally{sending=submitting=false;if(!group&&returnSelection?.status==='pending')schedulePaymentCheck(returnSelection.id);if(go.isConnected)updateChoice();}});},true);go.classList.add('checkout-final-submit','mbtn');go.setAttribute('aria-describedby',progressNote.id);choices.append(go,progressNote,warning);
 const methodHint=el('div',null,'checkout-method-explanation');choices.append(methodHint);
 const trust=el('div',null,'checkout-trust');for(const text of ['2024-dən fəaliyyət göstərir','Stokda olan hazır məhsullar anında avtomatik təqdim olunur.']){const row=el('p'),icon=checkoutIcon('<path d="m12 3 8 4v5c0 5-8 9-8 9s-8-4-8-9V7l8-4Z"/><path d="m8 12 3 3 5-6"/>');row.append(icon,el('span',text));trust.append(row);}choices.append(trust);
 void fetch('https://mirpanel-frankfurt.onrender.com/api/completed-orders',{cache:'no-store',signal:life.signal}).then(r=>r.ok?r.json():null).then(data=>{if(!trust.isConnected||!Number.isSafeInteger(data?.completedOrders)||data.completedOrders<0)return;const row=el('p');row.append(checkoutIcon('<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>'),el('span',new Intl.NumberFormat('az-AZ').format(data.completedOrders)+' tamamlanmış sifariş'));trust.insertBefore(row,trust.lastChild);}).catch(()=>{});
 const short=confirmed&&balanceKnown?Math.max(0,q.totalCents-q.balanceCents):0;
 if(failure){
  // A failed price/stock check is not a payment: no "Kartdan pul tutulmayıb" here. Retry by itself every 5 s.
  walletStatus.classList.add('checkout-retry');// At most QUOTE_AUTO_RETRIES automatic attempts (one every 5 s), then only the button: no endless load during an outage.
  const auto=transient&&quoteAutoRetries<QUOTE_AUTO_RETRIES;
  walletStatus.append(el('span',auto?'Bağlantı problemi, yenidən cəhd edilir…':transient?'Bağlantı bərpa olunmadı. Bir az sonra yenidən cəhd edin.':'Ödəniş məlumatları alınmadı.',auto?'checkout-quote-retrying':null),button('Yenidən cəhd et',()=>{quoteAutoRetries=0;void payment(true,q);}));
  clearTimeout(quoteRetryTimer);if(auto)quoteRetryTimer=setTimeout(()=>{if(!closed&&walletStatus.isConnected){quoteAutoRetries++;void payment(true,q);}},5000);
 }else if(confirmed&&!balanceKnown){
  walletStatus.classList.add('checkout-retry','checkout-balance-pending');
  const again=button('Yenidən yoxla',checkBalanceAgain);again.classList.add('checkout-balance-again');
  walletStatus.append(el('span','Balans yoxlanılır…','checkout-balance-text'),again);
 }else if(short){
  walletStatus.classList.add('checkout-shortfall');
  const copy=el('div',null,'checkout-shortfall-copy'),amounts=el('p',checkoutMoney(q.balanceCents)+' var · ');
  amounts.append(el('strong',checkoutMoney(short)+' çatmır'));
  copy.append(el('strong','Balansınız kifayət etmir. Çatışmayan: '+checkoutMoney(short)),amounts);
  const progress=el('progress',null,'checkout-shortfall-progress');
  progress.max=q.totalCents;progress.value=q.balanceCents;
  progress.setAttribute('aria-label','Balansın qarşıladığı sifariş məbləği');
  walletStatus.append(walletIcon(),copy,topupLink(),progress,
   el('p','Balansını artır, sonra səbətinə qayıdıb ödənişi tamamla.','checkout-shortfall-note'));
 }else walletStatus.hidden=true;
 // The one rule for "Sifarişi tamamla": a confirmed quote for this cart, a selectable method,
 // accepted terms, and for Balans enough balance. Every state change calls updateChoice().
 function submitAllowed(){
  const radio=options.querySelector('input[name="paymentMode"]:checked:not(:disabled)');
  const methodOk=!!selectedMethod&&radio?.value===selectedMethod;
  const walletOk=selectedMethod!=='wallet'||balanceKnown&&short===0&&!unverified;
  return !emailBlocked&&!sending&&!leaving&&confirmed&&paymentReady&&methodOk&&consentAccepted&&walletOk&&stockOk&&detailsOk&&termsOk&&returnSelection?.confirming!==true;
 }
 app.refreshCheckoutSubmit=()=>{if(go.isConnected)updateChoice();};
 function updateChoice(){
  const balanceText=walletStatus.querySelector('.checkout-balance-text');if(balanceText)balanceText.textContent=balanceLate()?'Balans məlumatı alınmadı.':'Balans yoxlanılır…';
  walletStatus.hidden=selectedMethod!=='wallet'||(!failure&&!short&&(!confirmed||balanceKnown));
  methodHint.replaceChildren();const names={card:'Visa · Mastercard',wallet:'MirPanel balansı','apple-pay':'Apple Pay','google-pay':'Google Pay',birbank:'Birbank',m10:'m10'},logos={'apple-pay':'apple-pay-mark.svg','google-pay':'google-pay-mark.svg',birbank:'birbank-symbol.svg',m10:'m10-logo.svg'};
  if(names[selectedMethod]){const mark=el('p',null,'checkout-selected-method');if(logos[selectedMethod]){const img=el('img');img.src='/assets/wallet/methods/'+logos[selectedMethod];img.alt='';mark.append(img);}mark.append(el('span',names[selectedMethod]));methodHint.append(mark);}
  go.disabled=!submitAllowed();
  go.replaceChildren();
  const lock=checkoutIcon('<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3"/>');lock.classList.add('mbtn-lock');go.append(lock);
  go.append(el('span','Sifarişi tamamla','checkout-submit-label'));const arrow=el('span',null,'mbtn-arrow');arrow.append(checkoutIcon('<path d="M5 12h14m-5-5 5 5-5 5"/>'));arrow.setAttribute('aria-hidden','true');go.append(arrow);go.setAttribute('aria-busy',String(sending));
  const checking=returnSelection?.confirming===true;
  if(!progressNote.classList.contains('checkout-bank-status')){
   if(checking){progressNote.hidden=true;}
   else if(pending){progressNote.textContent='Məbləğ və stok yoxlanılır…';progressNote.hidden=false;}
   else if(failure){progressNote.textContent=transient?(quoteAutoRetries<QUOTE_AUTO_RETRIES?'Bağlantı problemi, yenidən cəhd edilir…':'Bağlantı bərpa olunmadı. Bir az sonra yenidən cəhd edin.'):'Məbləğ və stok təsdiqlənmədi.';progressNote.hidden=false;}
   else if(selectedMethod==='wallet'&&!balanceKnown){progressNote.textContent=balanceLate()?'Balans məlumatı alınmadı.':'Balans yoxlanılır…';progressNote.hidden=false;}
   else if(confirmed&&paymentReady&&!consentAccepted){progressNote.textContent='Davam etmək üçün şərtləri qəbul edin.';progressNote.hidden=false;}
   else progressNote.hidden=true;
  }
 }
 function showSimulation(result){
   checkoutStorage.removeItem(pendingKey);
   notify(result.message,{type:'success'});
 }
 // The earlier attempt is being closed: a new one starts right after that answer (at most 3 s).
 async function earlierClosed(){
  const id=returnSelection?.id,left=id?await closing.get(id):null;
  if(!left||left.status!=='success'&&!left.confirming)return true;
  await restorePaymentSelection(id);return false;
 }
async function submit(){
 if(!consentAccepted||!paymentReady||JSON.stringify(checkoutItems())!==JSON.stringify(items))return refreshBasket();
 if(!await earlierClosed())return;
 try {
  const key=await requestKey(items,'wallet','');
  group=await api('/checkout',{items,...tokenPayload(items),...paymentScope(),mode:'wallet',methodId:'',requestId:key.requestId,consentAccepted,documentPolicyVersion:q.documentPolicyVersion,checkoutConsentVersion,expectedTotalCents:q.totalCents,...(returnSelection?{previousPayment:returnSelection.id}:{})});
  if(group.preview){showSimulation(group);group=null;return;}
  checkoutStorage.setItem(pendingKey,JSON.stringify({...key,id:group.id,tokenCount:items[0]?.tokenCount,tokenTermsVersion:items[0]?.termsVersion}));await paymentGroup();
 } catch(e) {
  if(e.code==='CHECKOUT_EMAIL_UNVERIFIED'){showEmailBlock();return;}
  if(['PAYMENT_PREVIOUS_PENDING','PAYMENT_ALREADY_PAID'].includes(e.code)&&(e.paymentRef||returnSelection?.id)){
   await restorePaymentSelection(e.paymentRef||returnSelection.id);
   // Never leave the customer without an answer to the tap.
   if(returnSelection&&!returnSelection.confirming)throw e;
   return;
  }
  if(e.code==='CHECKOUT_BALANCE_INSUFFICIENT'){
   await payment(true).catch(()=>{});
   error.replaceChildren('Balansınız kifayət etmir.'+(Number(e.shortfallCents)>0?' Çatışmayan: '+checkoutMoney(e.shortfallCents):''),' ',topupLink());return;
  }
  if(e.status===409)await payment().catch(()=>{});
  throw e;
 }
}
 async function submitElectronic(method){
  if(!consentAccepted||!paymentReady||JSON.stringify(checkoutItems())!==JSON.stringify(items))return refreshBasket();
  go.disabled=true;
  if(!await earlierClosed())return;
  const key=await requestKey(items,'epoint',method);
  try{
   const next=await api('/epoint',{items,...paymentScope(),mode:'epoint',epointMethod:method,requestId:key.requestId,consentAccepted:true,documentPolicyVersion:q.documentPolicyVersion,checkoutConsentVersion,expectedTotalCents:q.totalCents,...(returnSelection?{previousPayment:returnSelection.id}:{})});
   if(next.preview){showSimulation(next);return;}if(next.settled===true&&next.paymentUrl==='/odenis?completed='+next.id&&/^[a-f0-9-]{36}$/.test(next.id)){location.assign(next.paymentUrl);return;}
   if(!/^[a-f0-9-]{36}$/.test(next.id||'')||![`/odenis/epoint/odeme?ref=${next.id}`,`/odenis/epoint/ugurlu?ref=${next.id}`].includes(next.paymentUrl))throw Error('Ödəniş səhifəsi açıla bilmədi. Səbətiniz saxlanılıb.');
   const opening=next.paymentUrl.includes('/odeme?');
   checkoutStorage.setItem(pendingKey,JSON.stringify({...key,id:next.id,bankAttempt:true,method:next.method}));
   try{sessionStorage.setItem('mirpanel.cart.consent.'+next.id,consentKey(items,q));if(opening)sessionStorage.setItem('mirpanel.checkout.expected-method',JSON.stringify({id:next.id,method}));}catch{}
   if(opening&&next.method!==method){await restorePaymentSelection(next.id,true);return;}
   let target=next.paymentUrl;
   if(opening&&method==='birbank'&&next.providerRedirect){
    const url=new URL(next.providerRedirect);
    if(url.origin!=='https://epoint.az'||url.pathname!=='/wallet/pay-with-wallet/bir_bank'||url.username||url.password||url.hash)throw Error('Birbank keçidi təsdiqlənmədi.');
    target=url.href;
   }
   // Back must restore this checkout entry even if local storage changes in another tab.
   if(opening){paymentReturnURL(next.id);waitForPaymentPage(next.id,target);}
   location.assign(target);
   }catch(e){
    if(e.code==='CHECKOUT_EMAIL_UNVERIFIED'){showEmailBlock();return;}
    if(['PAYMENT_ALREADY_PAID','PAYMENT_PREVIOUS_PENDING','PAYMENT_METHOD_PENDING','PAYMENT_OPENING_DECLINED','PAYMENT_OPENING_UNKNOWN'].includes(e.code)&&(e.paymentRef||returnSelection?.id)){
     const ref=e.paymentRef||returnSelection.id;
     if(e.paymentRef){
      checkoutStorage.setItem(pendingKey,JSON.stringify({...key,id:ref,bankAttempt:true}));
      try{sessionStorage.setItem('mirpanel.cart.consent.'+ref,consentKey(items,q));}catch{}
     }
     await restorePaymentSelection(ref,true);
     if(e.code.startsWith('PAYMENT_OPENING_')&&returnSelection?.status==='pending'&&!returnSelection.confirming){
      const submit=app.querySelector('.checkout-final-submit');
      const note=el('p','Ödəniş keçidi alınmadı. Yenidən cəhd edin və ya başqa üsul seçin.','shop-error checkout-opening-error');
      note.setAttribute('role','status');submit?.before(note);
     }
     return;
    }
    if(e.code==='PAYMENT_LINK_EXPIRED'){paymentNotice({code:e.code},{id:returnSelection?.id||key.requestId});checkoutStorage.removeItem(pendingKey);}
    else if(e.code!=='PAYMENT_ALREADY_PAID')notify('Ödəniş səhifəsi açıla bilmədi.',{type:'error',sound:'remove'});
    if(go.isConnected){const note=el('p',e.status===504?'Ödəniş keçidi vaxtında gəlmədi. Eyni düymə ilə yenidən yoxlaya bilərsiniz.':e.message||'Ödəniş keçidi alınmadı.','shop-error checkout-opening-error');note.setAttribute('role','alert');go.before(note);}
    throw e;
   }
 }
 // The bank page or app may never appear (white page, missing app, in-app
 // browser). Our page then says so and offers a way on. The other method still
 // follows the double-payment rule: the server checks this payment first.
 function waitForPaymentPage(id,target){
  leaving=true;
  progressNote.classList.add('checkout-bank-status');progressNote.hidden=false;progressNote.textContent='Ödəniş səhifəsi açılır…';
  // Back from the bank app without a page load is a return like any other.
  let away=false;const left=()=>{if(document.hidden)away=true;};
  document.addEventListener('visibilitychange',left,{signal:life.signal});
  window.addEventListener('pagehide',()=>{away=true;},{once:true,signal:life.signal});
  confirmationRefresh=()=>{if(!away||closed||document.hidden)return;document.removeEventListener('visibilitychange',left);void restorePaymentSelection(id,true).catch(()=>{});};
  setTimeout(()=>{
   if(closed||!progressNote.isConnected||document.hidden)return;
   const box=el('div',null,'checkout-return-note checkout-page-stalled');box.setAttribute('role','alert');
   box.append(el('strong','Səhifə açılmadı'),noteActions(button('Yenidən aç',()=>location.assign(target)),
    button('Başqa üsulla ödə',()=>{box.remove();void run(()=>restorePaymentSelection(id,true));})));
   progressNote.hidden=true;go.before(box);box.scrollIntoView?.({block:'center',behavior:'instant'});
  },8000);
 }
 updateChoice();checkoutLayout(q,choices);if(reveal)revealPayment(choices);
}
async function paymentGroup(clearCart=true){
 clearTimeout(confirmationTimer);confirmationRefresh=null;
 if(closed)return;
 if(group.mode==='epoint'&&!group.paymentConfirmed){await restorePaymentSelection(group.id,true);return;}
 const rejected=group.items.some(x=>['rejected','expired','cancelled'].includes(x.status));
 if(group.state==='submitted'){
  if(clearCart&&(group.mode!=='epoint'||group.paymentConfirmed===true)){
   const pending=savedCheckout();
   if((group.separateFrom??null)===separateFrom&&!renewalSource&&!group.subscriptionPurchase)cart.clearPaid(group.tokenCount,pending?.id===group.id?pending.tokenTermsVersion:null);
   checkoutStorage.removeItem(pendingKey);
   basketURL('/odenis?completed='+encodeURIComponent(group.id)+(group.tokenCount?'&token=1':''));
  }
  const rejectedPayment=rejected||['failed','cancelled','expired','rejected','returned','held'].includes(group.payment?.state);
  const paid=group.paymentConfirmed===true&&!rejectedPayment, delivered=paid&&group.deliverySummary?.ready===true&&group.deliverySummary?.deliveryIds?.length>0;
  if(paid){const saved=savedCheckout();if(saved?.id===group.id)paidCartReminder(saved.cartFingerprint,cart.read(),checkoutStorage);}
  const heading=paid?'Ödənişiniz uğurla tamamlandı!':rejectedPayment?'Ödəniş təsdiqlənmədi':group.payment?.label||'Ödəniş yoxlanılır';
  const detail=paid?(group.scheduledRenewal?'Yeniləmə ödənilib — cari abunə bitəndə aktivləşəcək. Abunəliklərim bölməsində izləyə bilərsiniz.':group.tokenCount?group.tokenCount+' token hesabınıza əlavə edildi.':delivered?'Hesab məlumatlarınız hazırdır. Sifarişlərim bölməsində görə bilərsiniz.':group.deliverySummary?.delivered>0?'Sifarişiniz qismən təhvil verilib. Qalan hesab məlumatlarınız hazırlanır. Vəziyyəti Sifarişlərim bölməsində izləyə bilərsiniz.':'Hesab məlumatlarınız hazırlanır. Vəziyyəti Sifarişlərim bölməsində izləyə bilərsiniz.'):rejectedPayment?'Sifarişinizin cari statusuna Sifarişlərim bölməsində baxa bilərsiniz.':'Ödəniş təsdiqi gözlənilir. Nəticə serverdə yoxlanılır.';
  const summary=el('section',null,'shop-result'),message=el('div',null,'shop-result-message'),actions=el('nav',null,'shop-result-actions');
  summary.dataset.result=paid?'paid':rejectedPayment?'rejected':'reviewing';if(!group.tokenCount)summary.classList.add('product-payment-result');
  const badge=checkoutIcon(paid?'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>':rejectedPayment?'<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6m0-6-6 6"/>':'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>');badge.classList.add('shop-result-badge');
  message.setAttribute('aria-live','polite');message.append(el('h1',heading),el('p',detail));
  if(group.orderCode&&!group.scheduledRenewal)message.append(el('p','Sifariş № '+group.orderCode+' · '+(paid&&Number.isSafeInteger(group.paidCents)?checkoutMoney(group.paidCents):paid?'Ödənilmiş məbləğ dəqiqləşdirilir':checkoutMoney(group.totalCents)),'shop-result-reference'));
  actions.setAttribute('aria-label','Sifarişdən sonra keçidlər');
  for(const [variant,label,url,icon] of [
   ['orders',group.scheduledRenewal?'Abunəliklərim':!paid&&group.tokenCount?'Tokenlərim':'Sifarişlərimə bax',group.scheduledRenewal?'/profil?tab=abuneliklerim':!paid&&group.tokenCount?'/profil?tab=tokenlerim':group.orderCode?'/profil?tab=sifarislerim&order='+encodeURIComponent(group.orderCode):'/profil?tab=sifarislerim','<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>'],
   ['products','Məhsullara bax','/mehsul','<path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>'],
   ['home','Ana səhifə','/','<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V10Zm6 11v-8h6v8"/>']
  ]){
   const a=link('',paid?orderChatDestination(url,group.orderCode):url);a.classList.add('shop-result-action--'+variant);
   if(variant==='orders'&&!group.tokenCount)a.classList.add('shop-result-primary');
   a.append(checkoutIcon(icon),el('span',label));
   if(paid&&variant==='orders'&&!group.tokenCount){const arrow=el('span',null,'payment-gold-arrow');arrow.setAttribute('aria-hidden','true');arrow.append(el('span','→'));a.append(arrow);}
   actions.append(a);
  }
  if(!paid&&group.mode==='epoint'&&group.payment?.state==='cancelled')actions.append(button('Başqa üsulla ödə',()=>void run(async()=>{checkoutStorage.removeItem(pendingKey);group=null;await payment();})));
  if(paid&&group.tokenCount){
   window.dispatchEvent(new Event('mirpanel:token-balance-changed'));
   try{
    const key='mirpanel.influencer-gift.v1',gift=JSON.parse(sessionStorage.getItem(key)||'null');
    if(gift?.recipientId){gift.resume=true;sessionStorage.setItem(key,JSON.stringify(gift));actions.append(link('Hədiyyəyə qayıt','/qrup'));}
   }catch{}
  }
  const existing=app.querySelector('.shop-result');
  if(existing){const changed=existing.dataset.result!==summary.dataset.result;existing.dataset.result=summary.dataset.result;existing.classList.toggle('product-payment-result',!group.tokenCount);if(changed)existing.querySelector('.shop-result-badge').replaceWith(badge);existing.querySelector('.shop-result-message').replaceChildren(...message.childNodes);const prior=existing.querySelector('.shop-result-actions');if(prior.innerHTML!==actions.innerHTML)prior.replaceChildren(...actions.childNodes);}
  else{summary.append(badge,message,actions);app.replaceChildren(summary,error);if(clearCart)window.scrollTo({top:0,behavior:'instant'});}
  paymentNotice({...group,paymentConfirmed:paid},{id:group.id,purpose:'purchase'});
  refreshAccount();
  if(['card','epoint','wallet'].includes(group.mode)&&(!paid||!delivered)&&!rejectedPayment&&!group.tokenCount){
   const initial=group;
   const budget=resultChecks.get(initial.id)||{attempts:0};resultChecks.set(initial.id,budget);
   const poll=async()=>{
    if(closed||group!==initial||confirmationReading||budget.attempts>=8||document.hidden)return;clearTimeout(confirmationTimer);confirmationReading=true;budget.attempts++;
    if(!document.hidden)try{
     const updated=await api('/checkout?id='+encodeURIComponent(initial.id),undefined,{timeout:8000});
     if(closed||group!==initial)return;
     if(JSON.stringify(updated)!==JSON.stringify(initial)||updated.items.some(x=>['rejected','expired','cancelled'].includes(x.status))){
      group=updated;await paymentGroup(false);
      return;
     }
    }catch(e){if(e.status===401||e.status===403)return;}finally{confirmationReading=false;}
    else confirmationReading=false;
    if(!closed&&group===initial){if(budget.attempts<8)confirmationTimer=setTimeout(poll,12000);else await paymentGroup(false);}
   };
   confirmationRefresh=poll;if(budget.attempts<8)confirmationTimer=setTimeout(poll,budget.attempts===0?3000:12000);
   else{const note=el('p','Avtomatik yoxlama bitdi. Vəziyyəti Sifarişlərim bölməsində izləyə və ya yenidən yoxlaya bilərsiniz.','shop-result-poll-note'),retry=button('Yenidən yoxla',()=>{budget.attempts=0;void poll();});app.querySelector('.shop-result-message').append(note,retry);}
  }
  return;
 }
 const reserved=group;
 const panel=card('Kartdan karta hazırda əlçatan deyil');
 panel.append(el('p','Köçürmə etmisinizsə, davam etməzdən əvvəl operatorla əlaqə saxlayın.'),
  button('Rezervi ləğv et və balansla davam et',()=>void run(async()=>{
   await api('/cancel',{id:reserved.id});
   checkoutStorage.removeItem(pendingKey);group=null;await payment();
  }),true));
 panel.append(button('Ləğv et və səbətə qayıt',()=>void run(async()=>{
  await api('/cancel',{id:reserved.id});
  checkoutStorage.removeItem(pendingKey);
  location.assign('/sebet');
 })));
 app.replaceChildren(panel,error);
}
// Each tap on "Sifarişi tamamla" starts a new submission. A background read begun
// before it must not draw the form over the result of that payment.
let submission=1,submitting=false;
let checkingPrevious=false,providerCheck=null,lastProviderCheck=0,returnView=null;
// Coming back ends that attempt. The server asks the bank once (at most 3 s) and
// closes it; the page does not wait. A failed request is repeated later, and the
// server closes the attempt by itself when a new payment starts.
const closing=new Map(),CANCELLED_TEXT='Əvvəlki ödəniş ləğv edildi. İstədiyiniz üsulu seçin.',CONFIRMING_TEXT='Ödənişiniz təsdiqlənir, yenidən ödəməyin.';
function closeReturned(id){
 if(!closing.has(id))closing.set(id,api('/payment-abandon',{id},{timeout:6000}).catch(()=>null).then(left=>{if(!left||left.confirming)closing.delete(id);return left;}));
 return closing.get(id);
}
async function restorePaymentSelection(id,force=false){
 const mine=submission;if(checkingPrevious===mine)return;checkingPrevious=mine;const epoch=accountEpoch;let d,terminalObserved=false;
 const refreshTerminal=()=>{
  if(terminalObserved&&!checkingPrevious&&mine===submission&&!closed&&accountEpoch===epoch&&returnSelection?.id===id&&returnSelection.status==='pending'){
   clearTimeout(confirmationTimer);
   void restorePaymentSelection(id).catch(()=>schedulePaymentCheck(id));
  }
 };
 try{
 const previousSaved=savedCheckout();
 const previousOutcome=returnSelection?.status;
 try{
  const path='/payment-selection?id='+encodeURIComponent(id);
  // The price and the methods never wait for the bank: this reads the stored state only.
  const task=force===true?closeReturned(id):force==='auto'&&!providerCheck&&Date.now()-lastProviderCheck>=15000?
   (lastProviderCheck=Date.now(),api(path+'&check=auto',undefined,{timeout:15000,attempts:0,signal:AbortSignal.timeout(15000)}).catch(()=>null)):null;
  if(task&&providerCheck!==task){
   providerCheck=task;
   void task.then(outcome=>{
    if(providerCheck===task)providerCheck=null;
    terminalObserved=['failed','success'].includes(outcome?.status)||outcome?.confirming===true&&!returnSelection?.confirming;
    refreshTerminal();
   });
  }
  d=await api(path+'&check=observe',undefined,{timeout:6000,attempts:0,signal:AbortSignal.timeout(6000)});if(!['pending','failed','success'].includes(d?.status))throw Error('Ödəniş nəticəsi təsdiqlənmədi.');}catch(e){
  if(e.code==='ACCOUNT_CHANGED'||closed||accountEpoch!==epoch||mine!==submission)return;
  if([401,403].includes(e.status)){await checkoutLogin();return;}
  if(e.status===404){
   // The server found no bank attempt for this account. Clear only its stale reference.
   if(previousSaved?.id===id&&savedCheckout()?.id===id)checkoutStorage.removeItem(pendingKey);
   let stored,accepted;try{stored=sessionStorage.getItem(returnChoiceKey(id));accepted=sessionStorage.getItem('mirpanel.cart.consent.'+id);sessionStorage.removeItem('mirpanel.cart.consent.'+id);}catch{}
   if(['wallet','card','apple-pay','google-pay','birbank','m10'].includes(stored))chosenPaymentMethod=stored;
   missingAttempt={consent:accepted};
   returnSelection=returnedItems=null;clearTimeout(confirmationTimer);confirmationRefresh=null;
   basketURL(checkoutURL());
   await payment();return;
  }
  // The state could not be read. The basket stays usable with a fresh price.
  const items=returnedItems||checkoutItems(),confirming=returnSelection?.id===id&&returnSelection.confirming===true;
  returnSelection={id,status:'pending',confirming};paymentReturnURL(id);
  const q=confirming||!navigator.onLine||!items.length?null:await api('/quote',{items,...tokenPayload(items)}).catch(()=>null);
  if(closed||accountEpoch!==epoch||mine!==submission)return;
  viewCartKey=JSON.stringify(cart.read());
  if(Number.isSafeInteger(q?.totalCents)&&Array.isArray(q.items)){
   const quoteKey=consentKey(items,q);if(consentQuote!==quoteKey){consentAccepted=false;consentQuote=quoteKey;}
   paymentReady=true;if(!app.querySelector('.checkout-choices')||returnView?.key!=='fallback'+quoteKey){renderPayment(q,items);returnView={key:'fallback'+quoteKey,node:app.querySelector('.checkout-choices')};}
  }else{paymentReady=false;if(!app.querySelector('.checkout-choices')||!navigator.onLine)renderPayment(basketPreview(items),items,{pending:true});}
  returnStatus({confirming});schedulePaymentCheck(id);return;
 }if(closed||accountEpoch!==epoch||mine!==submission)return;
 if(d.separateFrom!==undefined){separateFrom=orderReference(d.separateFrom)?d.separateFrom:null;pendingKey=checkoutKey();cart.useSeparateOrder?.(separateFrom);}
 const liveItems=activeCartItems();
 if(!renewalDraft&&!separateFrom&&liveItems.length&&Array.isArray(d.items)&&d.items.length&&cartIdentity(liveItems)!==cartIdentity(d.items)){
  // Another basket owns this reference. Don't project its state onto this
  // checkout; the server still guards any attempt matching the current basket.
  forgetCheckoutReturn(id);await payment();return;
 }
 const requestedId=id;if(/^[a-f0-9-]{36}$/i.test(d.id||'')&&d.status!=='success')id=d.id;
 if(previousSaved?.id===requestedId&&savedCheckout()?.id===requestedId&&requestedId!==id){
  checkoutStorage.setItem(pendingKey,JSON.stringify({...previousSaved,id}));
 }
 if(d.renewalContext?.sourceId){if(d.status==='pending')await Promise.race([closeReturned(id),new Promise(r=>setTimeout(r,900))]);location.replace('/profil?tab=abuneliklerim&renewSource='+encodeURIComponent(d.renewalContext.sourceId));return;}
 if(d.status==='success'){announceBankOutcome(id);group=await api('/checkout?id='+encodeURIComponent(d.id||id));await paymentGroup();return;}
 if(d.status==='failed'&&savedCheckout()?.id===id)checkoutStorage.removeItem(pendingKey);
 paymentReturnURL(id);
 const same=returnSelection?.id===id;returnSelection={id,status:d.status,confirming:d.confirming===true,canSwitch:d.canSwitch===true,canStartSeparate:d.canStartSeparate===true};returnedItems=d.items;const previous=d.quote?.items?.find(x=>x.previousSubscriptionId);if(previous){renewalSource={id:previous.previousSubscriptionId};renewalDraft=d.items?.[0]?.draftId||renewalDraft;}group=null;if(!same||!chosenPaymentMethod){let stored;try{stored=sessionStorage.getItem(returnChoiceKey(id))||sessionStorage.getItem(returnChoiceKey(requestedId));}catch{}chosenPaymentMethod=['wallet','card','apple-pay','google-pay','birbank','m10'].includes(stored)?stored:chosenPaymentMethod||d.method;rememberPaymentMethod(chosenPaymentMethod);}
 if(d.status==='failed'&&(!same||previousOutcome!=='failed'))announceBankOutcome(id);
 // While the attempt still holds its stock, the last unit looks sold out: wait for the closing.
 const holding=d.status==='pending'&&d.quote?.items?.some(x=>x.salesDisabled||x.available!=null&&x.available<x.quantity);
 if(!d.quote||holding){
  paymentReady=false;const items=d.items||checkoutItems();
  const submit=app.querySelector('.checkout-final-submit');
  // Keep the payment radio nodes in place while automatic checks run.
  // Replacing them mid-tap (especially on mobile) loses the customer's choice.
  if(same&&submit)app.refreshCheckoutSubmit?.();
  else renderPayment(basketPreview(items),items,{pending:true});
  returnStatus(d);schedulePaymentCheck(id);return;
 }
 const quoteKey=consentKey(d.items,d.quote);if(consentQuote!==quoteKey){consentAccepted=d.consentAccepted===true&&d.checkoutConsentVersion===checkoutConsentVersion;try{const choice=sessionStorage.getItem('mirpanel.cart.consent-choice.'+id);if(consentAccepted&&choice==='false')consentAccepted=false;}catch{}consentQuote=quoteKey;}
 paymentReady=true;viewCartKey=JSON.stringify(cart.read());
 // Keep mounted controls on repeated identical observations so a bank poll
 // cannot remove a radio button in the middle of a tap or reset focus.
 // Closing the attempt changes only the note, never the controls under a finger.
 const viewKey=JSON.stringify([id,d.confirming===true,d.quote,d.items]),outcome=JSON.stringify([d.status,d.closedByCustomer===true,d.creditedCents??null]);
 const unchanged=returnView?.node?.isConnected===true&&returnView.key===viewKey,noted=unchanged&&returnView.outcome===outcome;
 if(!unchanged){
  renderPayment(d.quote,d.items);
  returnView={key:viewKey,node:app.querySelector('.checkout-choices')};
 }
 returnView.outcome=outcome;
 if(d.status==='pending'){
  returnStatus(d);schedulePaymentCheck(id);
 }else if(!noted){
  clearTimeout(confirmationTimer);confirmationRefresh=null;
  app.querySelectorAll('.checkout-choices .checkout-return-note').forEach(n=>n.remove());app.refreshCheckoutSubmit?.();
  // The bank may still confirm the closed payment: show that result by itself.
  if(d.closedByCustomer&&!Number.isSafeInteger(d.creditedCents))schedulePaymentCheck(id,8);
  const note=el('p',failureText(d),'checkout-return-note');
  note.setAttribute('role','status');app.querySelector('.checkout-final-submit')?.before(note);
  if(Number.isSafeInteger(d.creditedCents)){
   note.classList.add('checkout-credited-note');refreshAccount();
   note.append(noteActions(button('Balansla tamamla',()=>{
    const radio=app.querySelector('input[name="paymentMode"][value="wallet"]'),submit=app.querySelector('.checkout-final-submit');
    if(!radio||!submit)return;
    radio.checked=true;radio.onchange?.();
    if(submit.disabled)app.querySelector('.checkout-consent')?.scrollIntoView({block:'center',behavior:'instant'});
    else submit.click();
   },true)));
  }else if(d.canSwitch&&!d.closedByCustomer){
   note.append(' ',button('Yenidən cəhd et',()=>{
    app.querySelector('.checkout-final-submit')?.click();
   }));
  }
 }else if(d.closedByCustomer&&!Number.isSafeInteger(d.creditedCents))schedulePaymentCheck(id,Math.max(0,closedChecks-1));
 }finally{if(checkingPrevious===mine)checkingPrevious=false;refreshTerminal();}
}
const creditedText=cents=>'Ödənişiniz alındı. '+checkoutMoney(cents)+' balansınıza əlavə olundu.';
const failureText=d=>Number.isSafeInteger(d.creditedCents)?creditedText(d.creditedCents):d.closedByCustomer?CANCELLED_TEXT:d.openingExpired?'Ödəniş linkinin vaxtı bitdi. Kartdan pul tutulmayıb.':d.cancelled?'Ödəniş ləğv edildi. Kartdan pul tutulmayıb.':d.openingFailed?'Ödəniş keçidi açıla bilmədi.':'Ödəniş tamamlanmadı. Kartdan pul tutulmayıb. Yenidən cəhd edə bilərsiniz.';
function announceBankOutcome(id){
 // Signal an invalidation only; history always reads the server's outcome.
 try{localStorage.setItem('mirpanel.payment-history.refresh',JSON.stringify([id,Date.now()]));}catch{}
}
let closedChecks=0;
function schedulePaymentCheck(id,left=Infinity){
 clearTimeout(confirmationTimer);closedChecks=left;
 // A closed attempt is only re-read; an approved one also asks the bank again.
 confirmationRefresh=()=>{if(submitting||group)return;if(!closed&&!document.hidden&&returnSelection?.id===id)void restorePaymentSelection(id,returnSelection.confirming?'auto':returnSelection.status==='pending'?true:false).catch(()=>{if(!closed&&returnSelection?.id===id)schedulePaymentCheck(id,left);});};
 // Automatic checks run every 15 s; coming back to the page checks at once.
 if(left>0)confirmationTimer=setTimeout(confirmationRefresh,15000);
}
// One line, never a button: "being confirmed" or why the price is not ready yet.
function returnStatus({confirming=false,creditedCents,closedByCustomer=false}={}){
 const status=app.querySelector('.checkout-choices .checkout-submit-status');if(!status)return;
 const text=confirming?CONFIRMING_TEXT:Number.isSafeInteger(creditedCents)?creditedText(creditedCents)+' Səbətin məbləği yenidən yoxlanılır.':
  paymentReady?'':closedByCustomer?CANCELLED_TEXT+' Məbləğ və stok yoxlanılır…':'Məbləğ və stok yoxlanılır…';
 status.classList.toggle('checkout-bank-status',!!text);
 if(text){status.textContent=text;status.hidden=false;}else app.refreshCheckoutSubmit?.();
}
// Text on its own line, buttons below it: inline buttons cover the text on phones.
function noteActions(...items){const box=el('span');box.style.cssText='display:flex;flex-wrap:wrap;gap:8px;margin:10px 0';box.append(...items);return box;}
function showTopupResult(saved){
 const result=el('section',null,'shop-result wallet-topup-result');result.dataset.result='paid';result.setAttribute('aria-labelledby','topupResultTitle');
 const badge=checkoutIcon('<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>');badge.classList.add('shop-result-badge');
 const message=el('div',null,'shop-result-message'),heading=el('h1','Ödəniş uğurla əlavə edildi!');heading.id='topupResultTitle';heading.tabIndex=-1;
 message.append(heading,el('p','Ödənişiniz yoxlanılır. Nəticəni Ödənişlərim bölməsində izləyə bilərsiniz.'),el('p','Müraciət № '+saved.number+' · '+checkoutMoney(saved.cents),'shop-result-reference'));
 const actions=el('nav',null,'shop-result-actions');actions.setAttribute('aria-label','Ödənişdən sonra');
 for(const [text,url,variant,path] of [
  ['Ödənişlərimə bax','/profil?tab=odenislerim&topup='+encodeURIComponent(saved.id),'orders','<path d="M5 3h14v18l-3.5-2.5L12 21l-3.5-2.5L5 21V3Zm3.5 5h7m-7 4h7m-7 4H12"/>'],
  ['Məhsullara bax','/mehsul','products','<path d="m3 7 9-4 9 4v10l-9 4-9-4V7Zm0 0 9 4 9-4m-9 4v10M7.5 5l9 4v3"/>'],
  ['Ana səhifə','/','home','<path d="m3 10 9-7 9 7v11H3V10Zm6 11v-8h6v8"/>']]){const a=link('',url);a.classList.add('shop-result-action--'+variant);a.append(checkoutIcon(path),el('span',text));actions.append(a);}
 result.append(badge,message,actions);app.replaceChildren(result);window.scrollTo({top:0,behavior:'instant'});heading.focus({preventScroll:true});
}
function showWalletLoading(){
 app.setAttribute('aria-busy','true');
 const loading=walletLoading?.cloneNode(true)||el('div','Balans məlumatı yüklənir…','shop-wallet-loading');
 loading.setAttribute('role','status');
 app.replaceChildren(el('h1','Balansım'),loading);
}
function showWallet(data,{createWalletTopup,topupReviewTime}){
 walletFlow?.abort();
 walletFlow=new AbortController();
 const flowSignal=walletFlow.signal;
 const hero=card('Mövcud balans');hero.classList.add('shop-wallet-hero');hero.append(el('strong',money(data.cents)));
 const preview=el('p',null,'shop-topup-preview'),result=el('span','—');preview.append(document.createTextNode('Əlavə etdikdən sonra: '),result);preview.setAttribute('aria-live','polite');hero.append(preview);
 const presetAmounts=[5,10,20,50,100];
 const form=card('Məbləği seçin'),amount=el('input'),presets=el('div',null,'shop-presets'),hint=el('p','Minimum 1 ₼ · Maksimum 500 ₼','shop-muted'),invalid=el('p','','shop-error');let selectedCents=500,flow;
 form.id='balansi-artir';
 amount.inputMode='decimal';amount.placeholder='0,00';amount.maxLength=32;hint.id='topupAmountHint';invalid.id='topupAmountError';amount.setAttribute('aria-describedby',hint.id+' '+invalid.id);invalid.setAttribute('aria-live','polite');
 const effective=()=>selectedCents??parseTopupCents(amount.value);
 function update(){let cents;try{cents=effective();invalid.textContent='';amount.setAttribute('aria-invalid','false');}catch(e){invalid.textContent=amount.value?e.message:'';amount.setAttribute('aria-invalid',String(!!amount.value));}result.textContent=cents!==undefined&&Number.isSafeInteger(data.cents)&&Number.isSafeInteger(data.cents+cents)?money(data.cents+cents):'—';flow?.updateAmount();form.dispatchEvent(new Event('wallet-amount-change'));}
 for(const n of presetAmounts){const b=button(n+' ₼',()=>{selectedCents=n*100;amount.value='';for(const p of presets.children)p.setAttribute('aria-pressed',String(p===b));update();});b.dataset.cents=String(n*100);b.setAttribute('aria-pressed',String(n===5));presets.append(b);}
 amount.oninput=()=>{selectedCents=null;for(const p of presets.children)p.setAttribute('aria-pressed','false');update();};
 const amountLabel=el('label',null,'wallet-custom-amount'),amountField=el('span',null,'wallet-custom-field'),currency=el('span','₼','wallet-custom-currency');
 const labelText=el('span','Başqa məbləğ');labelText.id='topupCustomAmountLabel';amount.setAttribute('aria-labelledby',labelText.id);
 currency.setAttribute('aria-hidden','true');amountField.append(amount,currency);amountLabel.append(labelText,amountField);form.append(presets,amountLabel,hint,invalid);
 flow=createWalletTopup({el,button,api:(path,body,options)=>api(path,body,{...options,signal:flowSignal}),run,money,methods:[],profile,getCents:effective,signal:flowSignal,isClosed:()=>closed||flowSignal.aborted,onBusy:b=>{amount.disabled=b;for(const p of presets.children)p.disabled=b;},restoreCents:c=>{selectedCents=presetAmounts.includes(c/100)?c:null;amount.value=selectedCents===null?topupAmountText(c):'';for(const p of presets.children)p.setAttribute('aria-pressed',String(Number(p.dataset.cents)===selectedCents));update();},onComplete:async saved=>{if(!flowSignal.aborted)showTopupResult(saved);}});update();
 const back=backFromWallet();
 if(back){const a=link(giftReturn()?'← Hədiyyəyə qayıt':'← Alışa qayıt',back);a.classList.add('shop-return');form.prepend(a);}
 app.replaceChildren(el('h1','Balansım'),hero,form,flow.element,status,error,walletQuestions(topupReviewTime));
 void import('/community-assets/epoint-wallet.js?v=payment-return-1').then(m=>{
  if(!flowSignal.aborted)return m.mountEpointWallet({form:flow.digital,accountId:profile?.user_id??profile?.id,getCents:effective,signal:flowSignal,back,el,button,link,walletTile:flow.walletTile,showDigital:flow.showDigital,selectionFlow:{amountElement:form,methodElement:flow.element,select:method=>flow.selectDigital(method),lockAmount:locked=>{amount.disabled=locked;for(const p of presets.children)p.disabled=locked;},restoreCents:c=>{selectedCents=presetAmounts.includes(c/100)?c:null;amount.value=selectedCents===null?topupAmountText(c):'';for(const p of presets.children)p.setAttribute('aria-pressed',String(Number(p.dataset.cents)===selectedCents));update();}}});
 }).catch(()=>{if(!flowSignal.aborted)flow.digital.append(el('p','Ödəniş üsulları alınmadı.','shop-error'),button('Yenidən cəhd et',()=>location.reload()));});
}
function walletQuestions(topupReviewTime){
 const section=el('section',null,'wallet-faq'),title=el('h2','Balans haqqında suallar'),list=el('div',null,'wallet-faq-list');
 title.id='walletFaqTitle';section.setAttribute('aria-labelledby',title.id);
 for(const [question,answer] of [
  ['Balans nəyə üçündür?','Balansınızdakı məbləğlə səbətinizdəki məhsulları hər dəfə kart məlumatı daxil etmədən ala bilərsiniz.'],
  ['Komissiya tutulurmu?','Xeyr. MirPanel balans artırmaya komissiya tətbiq etmir. Göndərdiyiniz məbləğ tam olaraq balansınıza əlavə olunur.'],
  ['Köçürmə nə vaxt təsdiqlənir?','Kartdan karta köçürmədə çeki göndərdikdən sonra təsdiq təxminən '+topupReviewTime+' çəkə bilər. İş saatlarımız hər gün 10:00–00:00-dır. Epoint üsullarında çek tələb olunmur; balans yalnız ödəniş xidməti serverdə təsdiqləndikdən sonra avtomatik artır.']
 ]){
  const item=el('details');item.append(el('summary',question),el('p',answer));list.append(item);
 }
 const historyLink=el('a','Ödənişlərim','wallet-history-link');historyLink.href='/profil?tab=odenislerim';
 section.append(title,list,historyLink);return section;
}
const readSession=()=>window.MirpanelRecovery.module('/session-state.js?v=bounded-1',{signal:life.signal}).then(m=>m.getCommunityState(checkoutView?{maxAge:0}:undefined));
function showLoadError(e,retry){
 app.replaceChildren(el('h1','Yükləmə alınmadı'),error,button('Yenidən cəhd et',retry));
 error.textContent=e.message;
}
async function loadWallet(knownProfile=false){
 const epoch=accountEpoch,active=()=>!closed&&epoch===accountEpoch;
 showWalletLoading();
 // The public card list is loaded by the top-up form only when opened.
 // The authorized summary identifies the draft owner too. Unrelated profile
 // details and unused ledger history must not delay the top-up form.
 const session=knownProfile?null:readSession().catch(()=>null);
 try{
  const [data,form]=await Promise.all([api('/wallet?summary=1'),loadWalletModule()]);
  const account=data.accountId?null:await session;
  if(!active())return;
  if(data.accountId){
   const prior=profile?.user_id??profile?.id;
   if(prior&&prior!==data.accountId)throw Error('Hesab dəyişib. Balansı yenidən açın.');
   profile={...profile,user_id:data.accountId};
  }else if(account?.ok)profile=account.data.profile;
  else if(!profile?.user_id&&!profile?.id)throw Error('Hesab təsdiqlənmədi. Yenidən cəhd edin.');
  showWallet(data,form);
  if(location.hash==='#balansi-artir')document.getElementById('balansi-artir')?.scrollIntoView({block:'start',behavior:'instant'});
 }catch(e){
  if(!active())return;
  if(e.status===401)login();
  else{showLoadError(e,()=>void walletStart().catch(()=>{}));throw e;}
 }finally{if(active())app.removeAttribute('aria-busy');}
}
const walletStart=window.MirpanelRecovery.watch(()=>loadWallet(),{signal:life.signal});
async function start(){
 if(route==='/balans')return walletStart();
 if(cartPage){
  let lastQuote='';
  const preview=event=>{if(working||group||returnSelection||paymentReady)return;const items=event.detail?.items;if(items?.length)renderPayment(basketPreview(items),items,{pending:true});};
  const show=event=>{if(working||group||returnSelection)return;const value=event.detail||root.querySelector('.mir-cart-drawer')?.cartQuote;if(!value||!value.items?.length)return;const {quote:q,items}=value;const stamp=JSON.stringify(value);if(stamp===lastQuote&&paymentReady&&app.isConnected)return;lastQuote=stamp;const key=consentKey(items,q);if(consentQuote!==key){consentAccepted=false;consentQuote=key;}paymentReady=Number.isSafeInteger(q.totalCents)&&(q.balanceUnavailable===true||Number.isSafeInteger(q.balanceCents));viewCartKey=JSON.stringify(cart.read());renderPayment(q,items,{pending:!paymentReady});if(q.balanceCents===null&&!q.balanceUnavailable)app.append(link('Daxil ol və sifarişi tamamla','/hesab?next=%2Fsebet&from=cart'));};
  on(root,'mirpanel:cart-preview',preview);
  on(root,'mirpanel:cart-quote',show);on(window,'mirpanel:cart',()=>{
   if(group||returnSelection&&viewCartKey===JSON.stringify(cart.read()))return;
   // Only a changed basket makes the shown quote stale; account/price/pageshow events re-quote via the drawer.
   if(viewCartKey===JSON.stringify(cart.read())&&paymentReady)return;
   paymentReady=false;app.refreshCheckoutSubmit?.();
   if(!cart.read().length)app.replaceChildren();
   else if(returnSelection&&!checkingPrevious)void payment();
  });
  const saved=savedCheckout(),ref=new URLSearchParams(location.search).get('paymentReturn')||(saved?.bankAttempt===true?saved.id:null);
  cart.open();
  if(/^[a-f0-9-]{36}$/i.test(ref||'')){await payment();return;}
  show({});return;
 }
 if(/^[a-f0-9-]{36}$/i.test(renewalDraft||'')){const draft=await api('/draft?id='+encodeURIComponent(renewalDraft));if(!draft.subscriptionSource)throw Error('Abunəlik alışı tapılmadı.');renewalSource=draft.subscriptionSource;returnedItems=[{productId:draft.productId,planIndex:draft.planIndex,quantity:1,draftId:draft.id,lineId:draft.id,termsVersion:draft.termsVersion}];}
 await payment();
}
const dispose=()=>{closed=true;clearTimeout(confirmationTimer);for(const r of requests)r.abort();walletFlow?.abort();life.abort();document.body.classList.remove('wallet-page-active');};
on(window,'focus',()=>{if(!document.hidden)void confirmationRefresh?.();});on(document,'visibilitychange',()=>{if(!document.hidden)void confirmationRefresh?.();});
on(window,'pageshow',e=>{
 if(!e.persisted||closed)return;
 if(route==='/balans'){try{const d=JSON.parse(sessionStorage.getItem('mirpanel.epoint.wallet.v1')||'null'),a=JSON.parse(sessionStorage.getItem('mirpanel.epoint.wallet.v1.apple')||'null'),last=[d,a].filter(x=>x?.accountId===(profile?.user_id??profile?.id)&&/^[a-f0-9-]{36}$/i.test(x.ref)).sort((x,y)=>(y.at||0)-(x.at||0))[0];if(last)location.replace('/balans?paymentReturn='+encodeURIComponent(last.ref));}catch{}}
 else{
  const ref=new URLSearchParams(location.search).get('paymentReturn');
  if(ref&&returnSelection?.id!==ref){
   clearTimeout(confirmationTimer);confirmationRefresh=null;
   void payment();
  }else if(!confirmationRefresh&&(ref||savedCheckout()?.id))void payment();
 }
});
on(window,'pagehide',e=>{if(e.persisted)clearTimeout(confirmationTimer);else dispose();});on(window,'pageshow',()=>{if(!closed)void confirmationRefresh?.();});on(window,'mirpanel:account',e=>{
 const prior=profile?.user_id??profile?.id??null,next=e.detail?.user_id??e.detail?.id??null;profile=e.detail;
 if(prior===next)return;
 // The header can publish the first authenticated profile after checkout has
 // started restoring. The owner-scoped return response validates that session.
 if(!prior&&next&&(checkoutView||cartPage)&&returnSelection)return;
 ++accountEpoch;++basketEpoch;ownBalance=balanceRead=null;closing.clear();for(const request of requests)request.abort();
 group=null;missingAttempt=null;consentAccepted=false;paymentReady=false;working=false;walletFlow?.abort();
 checkoutStorage.removeItem(pendingKey);clearTimeout(confirmationTimer);
 if(route==='/balans'){
  if(!next){app.removeAttribute('aria-busy');login();}
  else void loadWallet(true).catch(()=>{});
  return;
 }
 if(checkoutView&&!next)void checkoutLogin();else void run(refreshBasket);
});
on(window,'mirpanel:prices',()=>{if(!closed&&!working&&!group&&!returnSelection&&route==='/odenis'&&(!checkoutView||paymentReady))void run(refreshBasket);});
on(window,'mirpanel:before-navigate',e=>{if(working||app.querySelector('input[type=file]')?.files.length){e.preventDefault();status.textContent='Əvvəl aktiv əməliyyatı tamamlayın və ya ləğv edin. Seçilmiş fayl qorunub.';}});
const boot=()=>start().catch(e=>{if(!closed)showLoadError(e,boot);});void boot();
window.mirpanelPageDispose=dispose;return dispose;
}
if(!new URL(import.meta.url).searchParams.has('shell')&&!new URL(import.meta.url).searchParams.get('v')?.startsWith('shell-')&&!window.mirpanelNavigationMounting&&document.getElementById('shopApp'))mountShop();
