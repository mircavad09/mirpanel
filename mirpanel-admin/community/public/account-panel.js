import '/request-recovery.js?v=bounded-1';
import {accountLabels,accountTab,accountMenu,accountSlugs,designCSS,ordersLoader,profileLoader,ensureProfileLoadingStyle} from './profile-shell.js?v=pf-1';
import {ensureDesign,node,sectionHead,emptyCard,button as pill,openSheet,sheetActions,money as amount,pictureNode,watchPictures} from './account-kit.js?v=pf-1';
const heads={orders:['box','Bütün alışlarınız və hesab məlumatları'],codes:['key','Aldığınız hesablar və kodlar bir yerdə'],subscriptions:['cal','Nə vaxt bitir, bir baxışda görün'],payments:['card','Uğurlu və uğursuz bütün ödənişləriniz'],expenses:['bar','Nəyə nə qədər xərcləmisiniz']};
const overviewPath='/api/community/account-overview';
const tabModules=new Map();
const sessionKey=Symbol.for('mirpanel.profile.session-lists');
const sessionLists=window[sessionKey]??={uid:null,entries:new Map(),views:new Map(),listening:false};
const setOwner=uid=>{if(uid!==sessionLists.uid){sessionLists.entries.clear();sessionLists.views.clear();sessionLists.uid=uid;}};
if(!sessionLists.listening){
 sessionLists.listening=true;
 window.addEventListener('mirpanel:account',e=>setOwner(e.detail?.user_id||null));
 window.addEventListener('storage',e=>{if(e.key==='mirpanel.auth.signedOut')setOwner(null);});
 window.addEventListener('pagehide',()=>sessionLists.entries.clear());
}
export function renderAccountPanel(ctx){
 document.body.classList.add('profile-screen');ensureProfileLoadingStyle();ensureDesign(designCSS);
 const {app,state,api,el,button,link}=ctx;
 if(!app.isConnected||location.pathname!=='/profil'&&!ctx.readOnly)return;
 const life=new AbortController(),moduleRetries=new Map();let stopped=false,disposeChild=null,load=0,verified=null,observedOwner,first=ctx.firstSession||Promise.resolve(state.profile),selected='profile',view=null;
 const spinner=()=>{const n=el('div');n.innerHTML=profileLoader;return n.firstElementChild;};
 const ordersPlaceholder=()=>{const n=el('div');n.innerHTML=ordersLoader;return n.firstElementChild;};
 const initialScroll=history.state?.profileScroll;
 function rememberScroll(persist=false){
  if(!view||!verified||sessionLists.uid!==verified)return;
  view.scroll=scrollY;
  if(persist&&location.pathname==='/profil'&&selected===accountTab(location.search))try{history.replaceState({...history.state,profileScroll:scrollY},'');}catch{/* Browser may already be closing the document. */}
 }
 window.addEventListener('pagehide',()=>rememberScroll(true),{capture:true,signal:life.signal});
 const dispose=()=>{if(stopped)return;rememberScroll();stopped=true;load++;life.abort();if(window.mirpanelAccountNavigate===navigate)window.mirpanelAccountNavigate=null;disposeChild?.();document.body.classList.remove('mpa-tabs-away');app.replaceChildren();};
 const nav=el('nav',{class:'account-tabs','aria-label':'Hesab bölmələri'}),sidebar=el('aside',{class:'account-sidebar'},nav),content=el('section',{class:'account-tab-content mpa'}),shell=el('div',{class:'account-panel'},sidebar,content);app.replaceChildren(shell);
 nav.innerHTML=accountMenu(accountTab(location.search));watchPictures(content,life.signal);
 // The tabs stay right under the site's own header, whose height differs per page and width.
 const header=document.querySelector('.site-header');
 if(header&&typeof ResizeObserver==='function'){
  const place=()=>shell.style.setProperty('--account-top',(getComputedStyle(header).position==='sticky'||getComputedStyle(header).position==='fixed'?header.offsetHeight:0)+'px');
  const watch=new ResizeObserver(place);watch.observe(header);place();life.signal.addEventListener('abort',()=>watch.disconnect(),{once:true});
 }
 // On a phone the row of sections slides under the header while reading down and returns on the way up.
 // It only moves by transform, so nothing below it shifts. A bounce at the end of the page is not "up".
 let lastY=scrollY;
 window.addEventListener('scroll',()=>{const end=document.documentElement.scrollHeight-innerHeight,y=Math.min(Math.max(0,scrollY),Math.max(0,end)),d=y-lastY;if(Math.abs(d)<8&&y>60)return;lastY=y;document.body.classList.toggle('mpa-tabs-away',d>0&&y>60);},{passive:true,signal:life.signal});
 nav.addEventListener('focusin',()=>document.body.classList.remove('mpa-tabs-away'),{signal:life.signal});
 let pressed=null;
 const releasePress=()=>{pressed?.removeAttribute('data-pressed');pressed=null;};
 nav.addEventListener('pointerdown',e=>{
  if(e.pointerType!=='touch')return;
  releasePress();pressed=e.target.closest('.account-tab');pressed?.setAttribute('data-pressed','');
 },{signal:life.signal});
 nav.addEventListener('pointermove',releasePress,{signal:life.signal});
 nav.addEventListener('scroll',releasePress,{signal:life.signal});
 window.addEventListener('pointerup',releasePress,{signal:life.signal});
 window.addEventListener('pointercancel',releasePress,{signal:life.signal});
 window.addEventListener('blur',releasePress,{signal:life.signal});
 const logoutButton=nav.querySelector('.account-menu-logout');
 async function signOut(){
  await api('/api/auth/sign-out',{});
  try{localStorage.setItem('mirpanel.auth.signedOut',String(Date.now()));}catch{}
  window.mirpanelAccountProfile=null;
  window.dispatchEvent(new CustomEvent('mirpanel:account',{detail:null}));
  await window.refreshCommunityNav?.();
  if(window.MirpanelNavigation)await window.MirpanelNavigation.go('/qrup');else location.assign('/qrup');
 }
 function askLogout(){
  if(ctx.readOnly)return;
  const sheet=openSheet({title:'Hesabdan çıxış',signal:life.signal}),error=node('p',{class:'mpa-err',role:'alert'}),cancel=pill('Ləğv et',()=>sheet.close());
  const yes=pill('Bəli, çıx',async()=>{
   if(sheet.busy)return;sheet.busy=true;yes.disabled=cancel.disabled=true;error.textContent='';
   try{await signOut();sheet.close(true);}catch(e){sheet.busy=false;yes.disabled=cancel.disabled=false;error.textContent=e.message;}
  },'mpa-b y');
  sheet.body.append(node('p',{},'Çıxmaq istədiyinizə əminsiniz?'),error,sheetActions(cancel,yes));
 }
 logoutButton.addEventListener('click',askLogout,{signal:life.signal});
 // Numbers of the menu and of Profilim: one small answer, kept only for this account.
 let overview=null,overviewAt=0,overviewPending=null;
 function paintCounts(){
  for(const [tab,key] of [['orders','orderCount'],['codes','codeCount'],['subscriptions','subscriptionCount']]){
   const count=nav.querySelector('[data-account-tab='+tab+'] .account-tab-count'),value=overview?.[key];
   count.hidden=!Number.isSafeInteger(value);count.textContent=count.hidden?'':String(value);
  }
 }
 function readOverview(maxAge=60000){
  if(overview&&Date.now()-overviewAt<maxAge)return Promise.resolve(overview);
  if(overviewPending)return overviewPending;
  const uid=verified,request=api(overviewPath).then(d=>{
   if(stopped||uid!==verified||d?.accountId!==uid)throw Error('Hesab məlumatı yenilənib. Yenidən cəhd edin.');
   overview=d;overviewAt=Date.now();paintCounts();return d;
  }).finally(()=>{if(overviewPending===request)overviewPending=null;});
  return overviewPending=request;
 }
 const wide=matchMedia('(min-width:1024px)');
 const menuNumbers=()=>{if(wide.matches&&verified&&selected!=='profile'&&!stopped)void readOverview().catch(()=>{});};
 wide.addEventListener('change',menuNumbers,{signal:life.signal});
 function productCard(p){return node('a',{class:'mpa-r',href:'/mehsul/'+encodeURIComponent(p.id)},pictureNode(p.image),node('span',{class:'mpa-x'},node('b',{},p.title),node('span',{class:'mpa-m'},p.price===null?'Qiymətə bax':amount(Math.round(p.price*100))+'-dən başlayır')));}
 let summaryCache=null,summaryPending=null;
 const accountData=()=>{
  if(summaryPending)return summaryPending;
  const uid=verified,request=api('/api/community/account-panel').then(d=>{if(!stopped&&verified===uid&&summaryPending===request)summaryCache=d;return d;}).finally(()=>{if(summaryPending===request)summaryPending=null;});
  return summaryPending=request;
 };
 const navigate=u=>show(accountTab(new URL(u,location.href).search));window.mirpanelAccountNavigate=navigate;
 // The strip gets its phone layout after the first show(), so the chosen tab is brought into view again then.
 const showTab=()=>{const a=nav.querySelector('[aria-current=page]');if(!a||wide.matches)return;const r=a.getBoundingClientRect(),n=nav.getBoundingClientRect();nav.scrollLeft+=r.left+r.width/2-n.left-n.width/2;};
 const strip=new ResizeObserver(showTab);for(const n of [nav,...nav.children])strip.observe(n);life.signal.addEventListener('abort',()=>strip.disconnect(),{once:true});
 let dragging=false,startX=0,startScroll=0;nav.addEventListener('pointerdown',e=>{if(e.pointerType!=='mouse'||e.button!==0)return;dragging=true;startX=e.clientX;startScroll=nav.scrollLeft;nav.dataset.dragging='false';},{signal:life.signal});nav.addEventListener('pointermove',e=>{if(!dragging)return;if(Math.abs(e.clientX-startX)>5){nav.dataset.dragging='true';nav.setPointerCapture(e.pointerId);nav.scrollLeft=startScroll+startX-e.clientX;}},{signal:life.signal});const endDrag=()=>{dragging=false;setTimeout(()=>nav.dataset.dragging='false',0);};nav.addEventListener('pointerup',endDrag,{signal:life.signal});nav.addEventListener('pointercancel',endDrag,{signal:life.signal});nav.addEventListener('wheel',e=>{if(nav.scrollWidth<=nav.clientWidth)return;const before=nav.scrollLeft;nav.scrollLeft+=Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY;if(nav.scrollLeft!==before)e.preventDefault();},{passive:false,signal:life.signal});
 async function recommendations(target,run){
  const d=await accountData();if(stopped||run!==load||!target.isConnected||target.querySelector('.account-recommendations')||!d.products?.length)return;
  target.append(node('section',{class:'mpa-c mpa-p account-recommendations'},node('div',{class:'mpa-t'},node('h2',{},'Məhsul təklifləri')),d.products.slice(0,4).map(productCard)));
 }
 let failedShow=null,wasHidden=document.hidden;
 const resumeShow=()=>{if(failedShow===selected&&!stopped){failedShow=null;if(!verified&&ctx.session){first=ctx.session(true);void first.catch(()=>{});}void show(selected);}};window.addEventListener('online',resumeShow,{signal:life.signal});document.addEventListener('visibilitychange',()=>{const returned=wasHidden&&!document.hidden;wasHidden=document.hidden;if(returned)resumeShow();},{signal:life.signal});
 async function show(id){failedShow=null;rememberScroll();selected=id;const run=++load;disposeChild?.();disposeChild=null;view=null;
 if(location.pathname==='/profil'){
  const address=new URL(location.href);address.searchParams.set('tab',accountSlugs[id]);
  if(window.MirpanelNavigation)window.MirpanelNavigation.replaceURL(address.href);
  else history.replaceState(history.state,'',address.href);
 }
 const label=accountLabels[id],title=()=>sectionHead(heads[id][0],label,heads[id][1]);
 const list=node('div',{class:'mpa-list'},id==='profile'?null:title(),id==='orders'?ordersPlaceholder():spinner());content.replaceChildren(list);
 for(const a of nav.children){if(a.dataset.accountTab===id){a.setAttribute('aria-current','page');showTab();}else a.removeAttribute('aria-current');}document.title=label+' | MirPanel';
 const code=new URLSearchParams(location.search).get('order'),suffix=/^[A-Za-z0-9-]{1,40}$/.test(code||'')?'?order='+encodeURIComponent(code):'';
 const viewKey=id+(id==='orders'?suffix:'');
 const prior=verified&&sessionLists.uid===verified?sessionLists.views.get(viewKey):null;
 const paymentPath=(status='all',page=1)=>'/api/community/payment-history?view=final&status='+status+'&page='+page;
 const listPath=id==='orders'?'/api/payments/my-orders?counts=1'+suffix.replace('?','&'):id==='codes'?'/api/payments/my-orders/codes':id==='payments'?paymentPath(prior?.status,prior?.page):id==='subscriptions'?'/api/payments/shop/subscriptions':null;
 const readList=async()=>{const data=await api(listPath);return data;};
 const pending=listPath?(ctx.initialOrdersRequest?.path===listPath?ctx.initialOrdersRequest.promise:readList()):null;
 if(ctx.initialOrdersRequest?.path===listPath)ctx.initialOrdersRequest=null;void pending?.catch(()=>{});
 const url={profile:'./profile.js?v=pf-1',orders:'/browser-orders.js?v=pf-1',codes:'./account-codes.js?v=pf-1',payments:'./account-payments.js?v=pf-1',subscriptions:'./account-subscriptions.js?v=pf-1',expenses:'./account-expenses.js?v=pf-1'}[id];
 const tabModule=url?(tabModules.get(id)||window.MirpanelRecovery.module(new URL(url,import.meta.url).href,{signal:life.signal}).then(m=>{tabModules.set(id,m);return m;})):null;
 void tabModule?.catch?.(()=>{});
 try{
 if(!verified){
  const profile=await first;if(stopped||run!==load||!profile)return;
  if(observedOwner!==undefined&&observedOwner!==profile.user_id)throw Error('Hesab dəyişib. Yenidən cəhd edin.');
  verified=profile.user_id;setOwner(verified);
 }
 const ui=sessionLists.views.get(viewKey)||{};sessionLists.views.delete(viewKey);sessionLists.views.set(viewKey,ui);
 if(sessionLists.views.size>16)sessionLists.views.delete(sessionLists.views.keys().next().value);
 view=ui;
 const restoreAt=ui.scroll??(run===1?initialScroll:undefined);let restored=false;
 const restore=()=>{if(!restored&&Number.isFinite(restoreAt)){restored=true;requestAnimationFrame(()=>{if(run===load&&!stopped)window.scrollTo(0,restoreAt);});}};
 const ownData=d=>{if(!stopped&&run===load&&d?.accountId&&d.accountId!==verified)recheck(d.accountId);if(stopped||run!==load||!d||d.accountId!==verified||sessionLists.uid!==verified)throw Error('Hesab məlumatı yenilənib. Yenidən cəhd edin.');return d;};
 const unauthorized=()=>{if(!stopped&&run===load)window.dispatchEvent(new CustomEvent('mirpanel:account',{detail:null}));};
 const cache=(d,path=listPath)=>{if(!stopped&&run===load&&sessionLists.uid===verified){if(!d)sessionLists.entries.delete(path);else if(d.accountId===verified){sessionLists.entries.delete(path);sessionLists.entries.set(path,d);if(sessionLists.entries.size>12)sessionLists.entries.delete(sessionLists.entries.keys().next().value);restore();menuNumbers();}}};
 if(id==='profile'){const {renderProfile}=tabModules.get(id)||await tabModule;if(stopped||run!==load)return;const uid=verified,profileApi=async(...args)=>{try{const data=await api(...args);if(stopped||run!==load||uid!==verified)throw Error('Bölmə dəyişib.');return data;}catch(e){if(e.status===401)unauthorized();throw e;}};const rendered=renderProfile({...ctx,app:content,api:profileApi,overview:fresh=>readOverview(fresh?0:15000),logout:askLogout,signal:life.signal});disposeChild=window.mirpanelProfileDispose;window.mirpanelProfileDispose=null;await rendered;restore();return;}
 if(id==='orders'){
  tabModules.get(id)||await tabModule;if(stopped||run!==load)return;
  const orders=el('div',{id:'browserOrders',class:'mpa-list'},ordersPlaceholder()),error=el('p',{id:'browserOrdersError',class:'mpa-c mpa-note',hidden:true,role:'alert'}),more=pill('Daha çox göstər',()=>{},'mpa-b mpa-more'),dialog=el('dialog',{id:'browserReceipt',class:'browser-receipt-dialog'},button('Bağla',()=>{}),el('div',{id:'browserReceiptContent'}));more.id='browserOrdersMore';more.hidden=true;dialog.querySelector('button').id='browserReceiptClose';list.replaceChildren(title(),orders,error,more);content.replaceChildren(list,dialog);
  const communityDispose=window.mirpanelPageDispose,initial=sessionLists.entries.get(listPath);
  const onLoaded=e=>{if(!e.detail.empty)content.querySelector('.account-recommendations')?.remove();if(e.detail.empty&&!content.querySelector('.account-recommendations'))void recommendations(list,run).catch(()=>{});};
  window.addEventListener('mirpanel:orders-loaded',onLoaded,{signal:life.signal});
  let refundedSignature='';
  const orderData=d=>{cache(d);const signature=JSON.stringify((d?.orders||[]).filter(o=>o.cancellation?.refundStatus==='wallet_refunded').map(o=>[o.id,o.cancellation.at]));if(signature!=='[]'&&signature!==refundedSignature){refundedSignature=signature;void api('/api/community/state').then(v=>{if(!stopped&&run===load&&v?.profile?.user_id===verified){state.profile=v.profile;overview=null;menuNumbers();void window.refreshCommunityNav?.();}}).catch(()=>{});}};
  disposeChild=window.mountBrowserOrders({initial,initialRequest:pending,ui,validate:ownData,onData:orderData,onUnauthorized:unauthorized,profile:true,...(ctx.readOnly?{api:path=>api('/api/payments/'+path)}:{})});window.mirpanelPageDispose=communityDispose;
  const child=disposeChild;disposeChild=()=>{window.removeEventListener('mirpanel:orders-loaded',onLoaded);child?.();};return;
 }
 const options={content,head:title,balance:()=>state.profile?.balanceCents,overview:()=>readOverview(15000),api,el,button,link,validate:ownData,initial:sessionLists.entries.get(listPath),initialRequest:pending,onData:cache,onUnauthorized:unauthorized,spinner,ui,readOnly:!!ctx.readOnly};
 if(id==='payments'){const {mountPayments}=tabModules.get(id)||await tabModule;if(!stopped&&run===load)disposeChild=mountPayments({...options,initial:sessionLists.entries.get(paymentPath(ui.status,ui.page)),initialRequest:listPath===paymentPath(ui.status,ui.page)?pending:null,getCached:(s,p)=>sessionLists.entries.get(paymentPath(s,p)),onData:(d,s,p)=>cache(d,paymentPath(s,p))});return;}
 if(id==='codes'){const {mountCodes}=tabModules.get(id)||await tabModule;if(!stopped&&run===load)disposeChild=mountCodes(options);return;}
 if(id==='subscriptions'){const {mountSubscriptions}=tabModules.get(id)||await tabModule;if(!stopped&&run===load)disposeChild=mountSubscriptions(options);return;}
 if(id==='expenses'){const {mountExpenses}=tabModules.get(id)||await tabModule;if(!stopped&&run===load)disposeChild=mountExpenses({...options,ui});return;}
 }catch(e){if(!stopped&&run===load){failedShow=window.MirpanelRecovery.transient(e)?id:null;if(e.status===401){window.dispatchEvent(new CustomEvent('mirpanel:account',{detail:null}));return;}content.replaceChildren(node('div',{class:'mpa-list'},id==='profile'?null:title(),emptyCard('Məlumat yüklənmədi.',pill('Yenidən cəhd et',()=>{if(!verified&&ctx.session){first=ctx.session(true);void first.catch(()=>{});}void show(id);}))));}}}
 function recheck(uid){observedOwner=uid;if(uid===verified&&uid)return;if(!verified&&uid)return;setOwner(uid);load++;disposeChild?.();disposeChild=null;view=null;verified=null;overview=overviewPending=null;overviewAt=0;paintCounts();summaryCache=summaryPending=null;if(!uid){content.replaceChildren();ctx.goLogin?.();return;}if(ctx.session){first=ctx.session(true);void first.catch(()=>{});void show(selected);}else dispose();}
 window.addEventListener('mirpanel:account',e=>recheck(e.detail?.user_id||null),{signal:life.signal});
 window.addEventListener('storage',e=>{if(e.key==='mirpanel.auth.signedOut')recheck(null);},{signal:life.signal});
 let checking=false;
 async function checkSession(){if(checking||!verified||document.hidden||stopped||!ctx.session)return;checking=true;try{const p=await ctx.session();if(!stopped&&p&&p.user_id!==verified)recheck(p.user_id);}catch{/* Retain current data on a temporary network error. */}finally{checking=false;}}
 document.addEventListener('visibilitychange',checkSession,{signal:life.signal});
 window.addEventListener('pageshow',e=>{if(e.persisted)void checkSession();},{signal:life.signal});
 const timer=setInterval(checkSession,30000);life.signal.addEventListener('abort',()=>clearInterval(timer),{once:true});
 void show(accountTab(location.search));return dispose;
}
