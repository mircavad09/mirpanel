// Team session in the owner's admin shell. Loaded before every admin module (see /team).
// The server gate is the authority; this only keeps owner-only calls off the network so
// shared modules stay quiet (no red console errors, no error banners) for staff / sellers.
(()=>{
 const team=window.MirpanelTeam;
 if(!team){location.replace('/team/login');return;}
 const i18n=window.MirpanelTeamI18n;
 if(!window.MirpanelTeamPreferences)window.MirpanelTeamPreferences={value:null,async load(){
  try{const r=await fetch('/api/team/settings',{cache:'no-store'});if(r.ok){this.apply(await r.json());return this.value;}}catch{}
 },apply(value){this.value={...this.value,...value};document.dispatchEvent(new Event('mirpanel:team-preferences'));},
 async sound(kind){if((await this.load())?.['sound_'+kind]!==true)return;try{await new Audio('/10-mirpanel-imzasi.wav').play();}catch{}}};
 const rules=team.routes.map(([method,source])=>[method,new RegExp(source)]);
 const allowed=(method,path)=>path.startsWith('/api/team/')||rules.some(([m,r])=>m===method&&r.test(path));
 const target=input=>{try{const u=new URL(typeof input==='string'?input:input?.url||String(input),location.href);return u.origin===location.origin?u:null;}catch{return null;}};
 // Synthetic 403: modules take their normal "not allowed" path; no network request, so no console error.
 const quiet=()=>new Response(JSON.stringify({error:'Bu bölmə sizin rolunuz üçün bağlıdır.',code:'TEAM_SKIPPED'}),{status:403,headers:{'Content-Type':'application/json'}});
 const nativeFetch=window.fetch.bind(window);
 // A sleeping or restarting server answers 502/503/504 or drops the connection: GET reads retry
 // up to 5 times, 2 s apart, with a "Server oyanır…" notice. Mutations are never repeated.
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 let waking=null;
 const wakeNotice=on=>{if(on){if(!waking){waking=document.createElement('div');waking.className='teamWaking';waking.setAttribute('role','status');waking.textContent=i18n?.t('server.waking')||'Server oyanır…';document.body?.append(waking);}}else{waking?.remove();waking=null;}};
 async function withRetry(input,init){
  for(let attempt=0;;attempt++){
   try{const r=await nativeFetch(input,init);if(![502,503,504].includes(r.status)||attempt>=5){wakeNotice(false);return r;}}
   catch(e){if(e?.name==='AbortError'||attempt>=5){wakeNotice(false);throw e;}}
   wakeNotice(true);await wait(2000);if(init?.signal?.aborted){wakeNotice(false);throw new DOMException('Aborted','AbortError');}
  }
 }
 // The sign-in is extended by real use only (click, typing, scrolling, touch), at most once in five minutes for
 // all tabs together. Background requests never come here, and nothing on the page is redrawn.
 const EXTEND_EVERY=300000,extendKey='mirpanel.team.extended:'+team.id;
 let extendedAt=0,extending=null,signingOut=false;
 // Whatever sets or removes the sign-in cookie takes turns across tabs, so a late answer cannot undo a newer one.
 const inTurn=work=>navigator.locks?navigator.locks.request('mirpanel-team-sign-in',work):Promise.resolve(extending).then(work);
 const lastExtended=()=>{let shared=0;try{shared=Number(localStorage.getItem(extendKey))||0;}catch{}return Math.max(extendedAt,shared);};
 const markExtended=at=>{extendedAt=at;try{localStorage.setItem(extendKey,String(at));}catch{}};
 async function extendSignIn(event){
  if(!event.isTrusted||extending||signingOut)return;
  const at=Date.now(),last=lastExtended();if(last<=at&&at-last<EXTEND_EVERY)return;
  markExtended(at);const stop=new AbortController(),timer=setTimeout(()=>stop.abort(),8000);
  extending=inTurn(async()=>{
   if(signingOut)return true;
   return (await nativeFetch('/api/team/session/extend',{method:'POST',credentials:'same-origin',cache:'no-store',signal:stop.signal,headers:{'X-CSRF-Token':team.csrfToken}})).ok;
  }).catch(()=>false);
  extending.stop=()=>stop.abort();
  const ok=await extending;clearTimeout(timer);extending=null;
  // Not extended: the next action may try again after half a minute.
  if(!ok)markExtended(at-EXTEND_EVERY+30000);
 }
 for(const name of ['pointerdown','keydown','input','wheel','touchstart','touchmove'])document.addEventListener(name,extendSignIn,{passive:true,capture:true});
 const signOut=()=>{
  signingOut=true;extending?.stop?.();
  return inTurn(()=>nativeFetch('/api/team/logout',{method:'POST',credentials:'same-origin',headers:{'X-CSRF-Token':team.csrfToken}}))
   .then(r=>{if(r.ok)location.replace('/team/login');else signingOut=false;return r;},e=>{signingOut=false;throw e;});
 };
 const panelUrl=u=>'/api/team/panel/'+u.pathname.slice('/api/'.length)+u.search;
 window.fetch=(input,init={})=>{
  const u=target(input);if(!u||!u.pathname.startsWith('/api/'))return nativeFetch(input,init);
  const method=String(init.method||(typeof input==='object'&&input?.method)||'GET').toUpperCase();
  if(u.pathname==='/api/logout')return signOut();
  if(!allowed(method,u.pathname)){(window.__teamSkipped||=[]).push(method+' '+u.pathname);return Promise.resolve(quiet());}
  if(!u.pathname.startsWith('/api/team/')){
   const url=panelUrl(u);
   input=input instanceof Request?new Request(new URL(url,location.origin),input):url;
  }
  if(method==='GET')return withRetry(input,init);
  if(['/api/team/settings/password','/api/team/settings/signout-others'].includes(u.pathname))return inTurn(()=>teamMutation(input,init));
  return teamMutation(input,init);
 };
 // Admin modules take X-CSRF-Token from the owner state, which a team session never loads (empty or
 // stale token -> 403 "Təhlükəsizlik tokeni yanlışdır"). Mutations always carry the team session token.
 // If the server still rejects the token (session renewed), refresh it from /api/team/me and retry ONCE:
 // that 403 is returned before any handler runs, so nothing was executed. Other 403s are never retried.
 const CSRF_ERROR='Təhlükəsizlik tokeni yanlışdır';
 const withToken=(input,init,token)=>{const headers=new Headers(init.headers||(typeof input==='object'&&input?.headers)||undefined);headers.set('X-CSRF-Token',token||'');return {...init,headers,credentials:init.credentials||'same-origin'};};
 async function teamMutation(input,init){
  const r=await nativeFetch(input,withToken(input,init,team.csrfToken));
  if(r.status!==403||typeof init.body!=='string'&&init.body!=null)return r;
  let csrfFailed=false;try{const d=await r.clone().json();csrfFailed=!d?.code&&(String(d?.error||'').startsWith(CSRF_ERROR)||/^T\S*hl\S*k\S*sizlik tokeni/.test(String(d?.error||'')));}catch{}
  if(!csrfFailed)return r;
  try{const me=await nativeFetch('/api/team/me',{credentials:'same-origin',cache:'no-store'}).then(x=>x.json());if(!me?.csrfToken||me.csrfToken===team.csrfToken)return r;team.csrfToken=me.csrfToken;}catch{return r;}
  return nativeFetch(input,withToken(input,init,team.csrfToken));
 }
 const NativeES=window.EventSource;
 if(NativeES)window.EventSource=function(url,opts){const u=target(url);if(u&&u.pathname.startsWith('/api/')&&!allowed('GET',u.pathname))return Object.assign(new EventTarget(),{close(){},readyState:2,url:String(url)});return new NativeES(u&&u.pathname.startsWith('/api/')&&!u.pathname.startsWith('/api/team/')?panelUrl(u):url,opts);};
 // Owner-only header controls (publish, save state, push settings) are not part of team views.
 const style=document.createElement('style');style.textContent='.headerActions,.admin-notification-settings,.stats{display:none!important}';document.head.append(style);
 document.documentElement.dataset.teamRole=team.role;
 if(team.role==='staff'){
  const styles=document.createElement('link');styles.rel='stylesheet';styles.href='/team-seller-finance.css?v=tv-1';document.head.append(styles);
 }
 const lang=()=>i18n?.lang()||'az',t=k=>i18n?.t(k)||k;
 document.documentElement.lang=lang();
 // Wait for the first translation sweep before showing a non-Azerbaijani shell.
 if(lang()!=='az'){document.documentElement.classList.add('teamI18nPending');const st=document.createElement('style');st.textContent='html.teamI18nPending body{visibility:hidden}';document.head.append(st);setTimeout(()=>document.documentElement.classList.remove('teamI18nPending'),2000);}
 const roleLabel=()=>t('role.'+team.role);
 const who=()=>team.profile?.displayName||team.login;
 // "Komanda paneli · İşçi" / "Komanda paneli · Satıcı": clearly not the owner panel.
 const decorate=()=>{
  const panel=t('panel.title')+' · '+roleLabel(),name=who()+' · '+roleLabel();
  for(const el of document.querySelectorAll('.desktopAdminName,.mobileAdminName'))if(el.textContent!==name)el.textContent=name;
  // Label span only: never the avatar wrap / photo / online dot (writing there replaced the photo).
  const brand=document.querySelector('.sidebarBrand span:not(.brandAvatarWrap):not(.brandAvatar):not(.brandOnline)');
  if(brand&&!brand.closest('.brandAvatarWrap')&&brand.textContent!==panel)brand.textContent=panel;
  if(document.title!==panel+' · MirPanel')document.title=panel+' · MirPanel';
 };
 const ATTRS=['placeholder','title','aria-label'];
 const data='[data-i18n-data],[data-team-no-translate],.teamChatText,.teamChatName';
 const excluded='script,style,textarea,[data-i18n-skip],'+data;
 const sources=new WeakMap();
 function translate(node,property,current,write,display=false){
  if(!current)return;
  let fields=sources.get(node);if(!fields)sources.set(node,fields={});
  const prev=fields[property],original=prev&&prev.output===current?prev.original:node.parentElement?.closest('.teamDialog,.teamChatPanel,.sc-template-sheet')?i18n.source(current):current;
  const generic=display?i18n.display(original,lang()):i18n.phrase(original,lang());
  const next=display&&lang()!=='az'?node.parentElement?.dataset.i18nEn||generic:generic;
  fields[property]={original,output:next};
  if(next!==current)write(next);
 }
 function translateNode(root){
  if(!i18n||!root)return;
  for(const n of root.querySelectorAll('.teamChatText,.teamChatName'))if(!n.hasAttribute('data-i18n-skip'))n.setAttribute('data-i18n-skip','');
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT|NodeFilter.SHOW_ELEMENT);let n;
  while((n=walker.nextNode())){
   if(n.nodeType===3){
    if(!n.parentElement?.closest(excluded))translate(n,'text',n.nodeValue,v=>{n.nodeValue=v;},!!n.parentElement?.closest('[data-i18n-display]'));
   }else if(!n.closest(data))for(const a of ATTRS)translate(n,a,n.getAttribute(a),v=>n.setAttribute(a,v));
  }
 }
 let pending=false;
 function styleStaffOrders(){
  if(team.role!=='staff')return;
  for(const card of document.querySelectorAll('#paymentOrdersView .paymentOrderAdminCard[data-payment-order-id]:not([data-team-compact])')){
   const toggle=card.querySelector('.paymentOrderCardToggle'),title=toggle?.querySelector('span.paymentOrderCardPreview');
   if(!title)continue;
   card.dataset.teamCompact='';
   const art=document.createElement('span');art.className='teamOrderArt';
   const source=card.querySelector('.paymentOrderCardDetails dt img');
   if(source){const img=source.cloneNode();img.alt='';img.onerror=()=>art.replaceChildren(title.textContent.trim()[0]||'?');art.append(img);}
   else art.textContent=title.textContent.trim()[0]||'?';
   const meta=toggle.querySelector('.paymentOrderCardMeta'),identity=document.createElement('span');
   identity.className='teamStaffOrderIdentity';identity.append(title);if(meta)identity.append(meta);
   const strip=document.createElement('span');strip.className='sellerCompactMeta';
   const plan=card.querySelector('.paymentOrderPackage'),customer=card.querySelector('.paymentOrderCustomer');
   if(plan){const label=plan.cloneNode(true);label.dataset.teamDisplay='';strip.append(label);}
   if(customer){const label=document.createElement('span');label.dataset.i18nSkip='';label.textContent=' · 👤 '+customer.textContent;strip.append(label);}
   if(strip.childNodes.length)identity.append(strip);
   toggle.prepend(art,identity);
  }
 }
 const sweep=()=>{pending=false;decorate();addControls();styleStaffOrders();translateNode(document.body);if(document.readyState!=='loading')requestAnimationFrame(()=>document.documentElement.classList.remove('teamI18nPending'));};
 const schedule=()=>{if(!pending){pending=true;requestAnimationFrame(sweep);}};
 // Header: AZ / EN switch (saved on the account, used at the next sign-in) and Tənzimləmələr.
 function addControls(){
  const host=document.querySelector('.topbar')||document.querySelector('header');if(!host)return;
  const existing=document.querySelector('.teamControls');
  if(existing){
   for(const button of existing.querySelectorAll('[data-lang]'))button.setAttribute('aria-pressed',String(button.dataset.lang===lang()));
   existing.querySelector('.teamLangSwitch').setAttribute('aria-label',t('lang.label'));
   const settings=existing.querySelector('.teamSettingsButton');if(settings.textContent!==t('settings.open'))settings.textContent=t('settings.open');return;
  }
  const box=document.createElement('div');box.className='teamControls';box.dataset.teamNoTranslate='';
  const sw=document.createElement('div');sw.className='teamLangSwitch';sw.setAttribute('role','group');sw.setAttribute('aria-label',t('lang.label'));
  for(const code of i18n?.languages||['az','en']){const b=document.createElement('button');b.type='button';b.textContent=code.toUpperCase();b.dataset.lang=code;b.setAttribute('aria-pressed',String(lang()===code));b.onclick=()=>setLang(code);sw.append(b);}
  const settings=document.createElement('button');settings.type='button';settings.className='btn teamSettingsButton';settings.textContent=t('settings.open');settings.onclick=()=>window.MirpanelTeamV2?.openSettings();
  box.append(sw,settings);host.append(box);
 }
 let changingLanguage=false;
 async function setLang(code){
  if(code===lang()||changingLanguage)return;
  changingLanguage=true;
  const save=token=>nativeFetch('/api/team/lang',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-CSRF-Token':token||''},body:JSON.stringify({lang:code})});
  // Saved on the account first, so the next sign-in opens in the same language.
  let saved=false;
  try{let r=await save(team.csrfToken);if(r.status===403){const me=await nativeFetch('/api/team/me',{credentials:'same-origin',cache:'no-store'}).then(x=>x.json());team.csrfToken=me.csrfToken;r=await save(me.csrfToken);}saved=r.ok;}catch{}
  changingLanguage=false;
  if(!saved){const n=document.createElement('div');n.className='teamToast is-error';n.setAttribute('role','alert');n.textContent=t('lang.failed');document.body.append(n);setTimeout(()=>n.remove(),5000);return;}
  team.lang=code;i18n?.remember(code);document.documentElement.lang=code;sweep();
  document.dispatchEvent(new CustomEvent('mirpanel:team-language',{detail:{lang:code}}));
 }
 i18n?.remember(lang());
 void window.MirpanelTeamPreferences.load();
 const verification=location.hash.match(/^#verify-email=([\w-]{43})$/);
 if(verification){
  window.MirpanelTeamVerificationToken=verification[1];
  history.replaceState(history.state,'',location.pathname+location.search);
  document.addEventListener('DOMContentLoaded',()=>window.MirpanelTeamV2?.openSettings?.('email'),{once:true});
 }
 document.addEventListener('DOMContentLoaded',sweep);new MutationObserver(schedule).observe(document.documentElement,{childList:true,subtree:true,characterData:true});
 document.addEventListener('click',e=>{if(e.target.closest?.('#logoutBtn')){e.preventDefault();e.stopImmediatePropagation();void signOut().catch(()=>{});}},true);
})();
