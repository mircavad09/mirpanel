(()=>{'use strict';
 if(document.getElementById('supportWidget'))return;
 const VERSION='ms-1';
 // Launcher texts (AZ / EN by the page language).
 const EN=/^en/i.test(document.documentElement.lang||'');
 const L=EN?{title:'Live Support',online:'Operator is online',offline:'Operator is offline'}:{title:'Canlı Dəstək',online:'Operator onlayndır',offline:'Operator oflayndır'};
 const icon=(name)=>{const paths={mic:'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0V5ZM5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8',headset:'M4 14v-3a8 8 0 0 1 16 0v3M4 12H2v7h5v-7H4Zm16 0h2v7h-5v-7h3Zm0 7c0 3-3 3-6 3',arrow:'m9 5 7 7-7 7',send:'m3 3 19 9-19 9 4-9-4-9Zm4 9h15',close:'m6 6 12 12M18 6 6 18',back:'m15 5-7 7 7 7'};return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;};
 const chatIcon='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5H5a2 2 0 0 0-2 2v8l3-3h9a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2Z"/><path d="M20 10a2 2 0 0 1 1 2v7l-3-3h-7a2 2 0 0 1-2-1"/></svg>';
 const style=document.createElement('link');style.rel='stylesheet';style.href='/support-widget.css?v='+VERSION;document.head.append(style);if(!document.querySelector('link[rel=manifest]')){const manifest=document.createElement('link');manifest.rel='manifest';manifest.href='/support.webmanifest';document.head.append(manifest);}
 const host=document.createElement('div');host.id='supportWidget';
 host.insertAdjacentHTML('beforeend',`<button id="aiSupportToggle" class="support-fab support-ai support-intro" type="button" aria-label="Canlı dəstək" aria-describedby="supportLauncherAvailability" aria-haspopup="dialog" aria-expanded="false" aria-controls="aiSupportPanel"><span class="support-launcher-label" aria-hidden="true"><strong>${L.title}</strong><small>${L.offline}</small></span><span class="support-launcher-circle" aria-hidden="true">${icon('headset')}<span class="support-launcher-dot"></span></span><span class="support-launcher-arrow" aria-hidden="true">›</span></button><span id="supportLauncherAvailability" hidden>${L.offline}</span><div id="supportBackdrop" hidden></div><section id="aiSupportPanel" role="dialog" aria-modal="true" aria-labelledby="aiSupportTitle" hidden><header><div class="support-heading"><div><h2 id="aiSupportTitle">MirPanel dəstək</h2><small id="supportLiveState">Hər gün 10:00–00:00</small></div></div><button id="aiSupportMinimize" type="button" aria-label="Söhbəti kiçilt">Söhbəti kiçilt</button><button id="aiSupportMaximize" type="button" aria-label="Söhbəti böyüt" aria-pressed="false">Söhbəti böyüt</button><button id="aiSupportClose" type="button" aria-label="Söhbəti bağla">${icon('back')}${icon('close')}</button></header><div class="support-messages" tabindex="0" aria-label="Şəxsi dəstək yazışması"><div id="supportFaqList" class="support-faq"></div></div></section>`);
 document.body.append(host);
 const questions=[],answers=[];
 const toggle=document.getElementById('aiSupportToggle'),panel=document.getElementById('aiSupportPanel'),close=document.getElementById('aiSupportClose'),backdrop=document.getElementById('supportBackdrop');
 let opened=false,timer,previousFocus,pageLock;
 const availability=toggle.querySelector('.support-launcher-label small');
 let statusRequest, launcherPath=location.pathname;
 function showOperator(online){
  online=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',hour:'2-digit',hourCycle:'h23'}).format(new Date()))>=10;
  const message=online?L.online:(EN?'Returns at 10:00':'10:00-da qayıdır');
  toggle.dataset.operatorOnline=String(online);
  availability.textContent=message;
  document.getElementById('supportLauncherAvailability').textContent=message;
 }
 async function refreshOperator(){
  if(document.hidden||statusRequest)return;
  const controller=new AbortController();
  statusRequest=controller;
  const timeout=setTimeout(()=>controller.abort(),5000);
  try{
   const response=await fetch('/api/community/support/availability',{credentials:'omit',signal:controller.signal});
   const status=response.ok?await response.json():null;
   showOperator(status?.online===true);
  }catch{showOperator(false);}
  finally{clearTimeout(timeout);statusRequest=null;}
 }
 // Presence for the team chat header: every page of the site, chat open or not. Hidden tab: no ping.
 // The server records signed-in customers only (guests are ignored) and writes at most every 20 s.
 window.__mirpanelPresence=true;
 const presencePing=()=>{if(document.visibilityState!=='visible')return;fetch('/api/community/support/ping',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:'{}'}).catch(()=>{});};
 presencePing();const presenceTimer=setInterval(presencePing,30000);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')presencePing();});
 window.addEventListener('pagehide',event=>{if(!event.persisted)clearInterval(presenceTimer);});
 void refreshOperator();
 const operatorTimer=setInterval(refreshOperator,30000);
 document.addEventListener('visibilitychange',refreshOperator);
 window.addEventListener('pagehide',event=>{if(!event.persisted){clearInterval(operatorTimer);statusRequest?.abort();}});
 window.addEventListener('mirpanel:route-ready',()=>{
  if(launcherPath===location.pathname)return;
  launcherPath=location.pathname;
  toggle.classList.remove('support-intro');
  void toggle.offsetWidth;
  toggle.classList.add('support-intro');
 });

 const mobileProfile=matchMedia('(max-width: 767px)');
 const mobileChat=matchMedia('(max-width: 850px)');
 function dockProfile(slot=document.querySelector('.profile-support-slot')){
  // An open cart window makes the rest of the page inert, so the button lives inside it meanwhile.
  const target=cartLayer()||(!opened&&!pageLock&&mobileProfile.matches&&slot?.isConnected?slot:document.body);
  if(host.parentElement!==target)target.append(host);
  scheduleClear();
 }
 const cartLayer=()=>document.querySelector('dialog.mir-cart-modal-layer[open]');
 // Cart and checkout: the button stands clear of the pay button, every price and the bottom menu.
 const checkout=()=>[cartLayer()].filter(Boolean).concat(cartLayer()?[]:[...document.querySelectorAll('#shopApp,#modal.paymentFlowOpen,.auth-screen #communityApp')]);
 let clearFrame=0;
 // A late line in the footer or the end of the window's slide moves the pay button without touching the page tree.
 const sized=new WeakSet(),sizes=window.ResizeObserver&&new ResizeObserver(()=>scheduleClear());
 function scheduleClear(){if(!clearFrame)clearFrame=requestAnimationFrame(()=>{clearFrame=0;keepClear();});}
 function keepClear(){
  const roots=opened?[]:checkout();
  for(const n of roots.flatMap(root=>[root,...root.querySelectorAll('footer')]))if(!sized.has(n)){sized.add(n);sizes?.observe(n);}
  if(!roots.length){if(host.dataset.supportClear!==undefined){delete host.dataset.supportClear;host.style.removeProperty('--support-base');}return;}
  const size=56,gap=8,height=window.visualViewport?.height||innerHeight,right=innerWidth-toggle.getBoundingClientRect().right,left=innerWidth-(right>=0&&right<60?right:16)-size;
  const nav=document.querySelector('.browser-bottom-nav'),navBox=cartLayer()?null:nav?.getBoundingClientRect(),hard=[],soft=[];
  const near=n=>{const r=n.getBoundingClientRect();return r.width&&r.height&&r.right>left-gap&&r.left<left+size+gap&&r.bottom>0&&r.top<height?r:null;};
  for(const root of roots)for(const n of root.querySelectorAll('button,a,input,select,textarea,footer,strong,b,span,s,del,small')){
   if(host.contains(n))continue;
   const pay=n.matches('.mir-cart-modal-layer .mir-cart-drawer>footer,.mir-cart-next,.checkout-final-submit,.paymentSubmitActions button,#paymentFlowFooter button,button[type=submit]'),price=!n.childElementCount&&n.textContent.length<24&&n.textContent.includes('₼'),control=n.matches('button,a,input,select,textarea');
   if(!pay&&!price&&!control)continue;
   const r=near(n);if(r)(pay||price?hard:soft).push(r);
  }
  const floor=navBox?.height&&navBox.top<height?height-navBox.top+12:20,hits=(list,bottom)=>list.some(r=>r.bottom>height-bottom-size-gap&&r.top<height-bottom+gap);
  let best=floor,cost=Infinity;
  for(let bottom=floor;bottom<height-size-90;bottom+=8){const c=(hits(hard,bottom)?1e6:0)+(hits(soft,bottom)?1e4:0)+bottom;if(c<cost){cost=c;best=bottom;}}
  host.dataset.supportClear='';host.style.setProperty('--support-base',Math.round(best+innerHeight-height)+'px','important');
 }
 window.addEventListener('mirpanel:modal-layer',()=>dockProfile());
 for(const name of ['scroll','resize','transitionend','animationend'])window.addEventListener(name,()=>{if(checkout().length||host.dataset.supportClear!==undefined)scheduleClear();},{passive:true,capture:true});
 for(const name of ['mirpanel:route-ready','mirpanel:navigated'])window.addEventListener(name,scheduleClear);
 new MutationObserver(records=>{if((checkout().length||host.dataset.supportClear!==undefined)&&records.some(r=>!host.contains(r.target)))scheduleClear();}).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class','hidden','open']});
 dockProfile();
 mobileProfile.addEventListener('change',()=>dockProfile());
 window.addEventListener('mirpanel:profile-support-slot',e=>dockProfile(e.detail));
 function lockPage(){
  if(pageLock)return;
  const style=document.body.style,props=mobileChat.matches?['position','top','left','width','overflow']:['overflow'];
  pageLock={x:window.scrollX,y:window.scrollY,viewTop:window.visualViewport?.offsetTop||0,mobile:mobileChat.matches,props:props.map(key=>[key,style[key]])};
  if(pageLock.mobile)Object.assign(style,{position:'fixed',top:-pageLock.y+'px',left:-pageLock.x+'px',width:'100%'});
  style.overflow='hidden';
 }
 function unlockPage(){
  if(!pageLock)return;
  const {x,y,props}=pageLock;pageLock=null;
  for(const [key,value] of props)document.body.style[key]=value;
  window.scrollTo({left:x,top:y,behavior:'instant'});
 }
 function viewport(){
  const vv=window.visualViewport,viewTop=vv?.offsetTop||0,viewHeight=vv?.height||innerHeight,viewBottom=viewTop+viewHeight;
  if(pageLock?.mobile)document.body.style.top=(-pageLock.y+viewTop-pageLock.viewTop)+'px';
  const visible=n=>n&&n.getClientRects().length&&getComputedStyle(n).visibility!=='hidden';
  const header=document.querySelector('.site-header'),nav=document.querySelector('.browser-bottom-nav');
  if(mobileChat.matches){
   // iOS pans the visual viewport on focus without resizing fixed layout
   // coordinates. Use its top and height together, not two bottom offsets.
   const keyboard=Math.max(innerHeight,document.documentElement.clientHeight)-viewHeight>100&&(vv?.scale??1)<1.05;
   // The chat is the whole screen on a phone; with the keyboard it is what the keyboard leaves.
   const height=Math.max(0,viewHeight);
   const messages=panel.querySelector('.support-messages');
   const nearBottom=messages&&messages.scrollHeight-messages.scrollTop-messages.clientHeight<24;
   panel.style.setProperty('--support-mobile-top',viewTop+'px');
   panel.style.setProperty('--support-mobile-height',height+'px');
   panel.toggleAttribute('data-support-keyboard',keyboard);
   if(nearBottom)messages.scrollTop=messages.scrollHeight;
   return;
  }
  panel.removeAttribute('data-support-keyboard');
  const top=Math.max(viewTop+6,visible(header)?header.getBoundingClientRect().bottom+6:0);
  const bottom=Math.min(viewBottom-6,visible(nav)?nav.getBoundingClientRect().top-6:viewBottom-6);
  panel.style.setProperty('--support-mobile-top',top+'px');panel.style.setProperty('--support-mobile-height',Math.max(0,bottom-top)+'px');
  const keyboard=Math.max(0,innerHeight-viewBottom);panel.style.setProperty('--support-keyboard-bottom',keyboard>100?(keyboard+6)+'px':'');
  panel.style.setProperty('--support-panel-limit',Math.max(0,viewBottom-top-80)+'px');
 }
 let viewportFrame;const scheduleViewport=()=>{cancelAnimationFrame(viewportFrame);viewportFrame=requestAnimationFrame(()=>{if(opened)viewport();});};
 const geometry=new ResizeObserver(scheduleViewport),observedChrome=new WeakSet();const observeChrome=()=>{for(const n of document.querySelectorAll('.site-header,.browser-bottom-nav'))if(!observedChrome.has(n)){observedChrome.add(n);geometry.observe(n);scheduleViewport();}};observeChrome();new MutationObserver(observeChrome).observe(document.body,{childList:true,subtree:true});
 window.addEventListener('resize',scheduleViewport);window.addEventListener('scroll',scheduleViewport,{passive:true});
 window.addEventListener('mirpanel:navigated',scheduleViewport);

 function finishClose(){panel.hidden=true;backdrop.hidden=true;panel.classList.remove('is-open');unlockPage();dockProfile();if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true});}
 function setOpen(value){if(value===opened)return;opened=value;host.dataset.supportOpen=String(value);window.dispatchEvent(new CustomEvent('mirpanel:support-open',{detail:value}));clearTimeout(timer);toggle.setAttribute('aria-expanded',String(value));
  if(value){toggle.classList.remove('support-intro');if(!pageLock)previousFocus=document.activeElement;dockProfile();lockPage();questions.forEach(q=>q.setAttribute('aria-expanded','false'));answers.forEach(a=>a.hidden=true);panel.hidden=false;backdrop.hidden=false;viewport();requestAnimationFrame(()=>{if(opened)panel.classList.add('is-open');});close.focus({preventScroll:true});}
  else{if(panel.contains(document.activeElement))document.activeElement.blur();panel.classList.remove('is-open');if(matchMedia('(prefers-reduced-motion: reduce)').matches)finishClose();else timer=setTimeout(finishClose,220);}}
 document.getElementById('aiSupportMinimize').onclick=()=>setOpen(false);document.getElementById('aiSupportMaximize').onclick=e=>{const expanded=panel.classList.toggle('is-maximized');e.currentTarget.setAttribute('aria-pressed',String(expanded));e.currentTarget.textContent=expanded?'Əvvəlki ölçü':'Söhbəti böyüt';e.currentTarget.setAttribute('aria-label',e.currentTarget.textContent);};
 toggle.addEventListener('click',()=>setOpen(!opened));close.addEventListener('click',()=>setOpen(false));backdrop.addEventListener('click',()=>setOpen(false));
 window.addEventListener('mirpanel:support-thread',()=>queueMicrotask(()=>setOpen(true)));
 window.addEventListener('mirpanel:route-leave',()=>{if(pageLock){if(opened){opened=false;host.dataset.supportOpen='false';window.dispatchEvent(new CustomEvent('mirpanel:support-open',{detail:false}));}clearTimeout(timer);toggle.setAttribute('aria-expanded','false');finishClose();}});
 panel.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();setOpen(false);}if(e.key==='Tab'){const items=[...panel.querySelectorAll('button:not(:disabled),a[href],textarea,[tabindex="0"],summary')].filter(n=>n.getClientRects().length),first=items[0],last=items.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}});
 panel.addEventListener('focusin',scheduleViewport);panel.addEventListener('focusout',scheduleViewport);
 window.visualViewport?.addEventListener('resize',scheduleViewport);window.visualViewport?.addEventListener('scroll',scheduleViewport);
 const loadPrivate=()=>import('/community-assets/private-support-customer.js?v=support-y-1').then(m=>m.mountPrivateSupport(host)).catch(()=>{const area=panel.querySelector('.support-messages');area.textContent='Dəstək yüklənmədi. ';const retry=document.createElement('button');retry.type='button';retry.textContent='Yenidən cəhd et';retry.onclick=()=>void loadPrivate();area.append(retry);});void loadPrivate();
 // A chat link pressed before this script arrived must not be lost.
 if(window.MirpanelChat?.wanted){window.MirpanelChat.wanted=false;setOpen(true);}
})();
