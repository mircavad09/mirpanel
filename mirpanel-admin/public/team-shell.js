// Team session in the owner's admin shell. Loaded before every admin module (see /team).
// The server gate is the authority; this only keeps owner-only calls off the network so
// shared modules stay quiet (no red console errors, no error banners) for staff / sellers.
(()=>{
 const team=window.MirpanelTeam;
 if(!team){location.replace('/team/login');return;}
 const i18n=window.MirpanelTeamI18n;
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
 window.fetch=(input,init={})=>{
  const u=target(input);if(!u||!u.pathname.startsWith('/api/'))return nativeFetch(input,init);
  const method=String(init.method||(typeof input==='object'&&input?.method)||'GET').toUpperCase();
  if(u.pathname==='/api/logout')return nativeFetch('/api/team/logout',{method:'POST',credentials:'same-origin'}).then(r=>{location.replace('/team/login');return r;});
  if(!allowed(method,u.pathname)){(window.__teamSkipped||=[]).push(method+' '+u.pathname);return Promise.resolve(quiet());}
  if(method==='GET')return withRetry(input,init);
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
 if(NativeES)window.EventSource=function(url,opts){const u=target(url);if(u&&u.pathname.startsWith('/api/')&&!allowed('GET',u.pathname))return Object.assign(new EventTarget(),{close(){},readyState:2,url:String(url)});return new NativeES(url,opts);};
 // Owner-only header controls (publish, save state, push settings) are not part of team views.
 const style=document.createElement('style');style.textContent='.headerActions,.admin-notification-settings,.stats{display:none!important}';document.head.append(style);
 document.documentElement.dataset.teamRole=team.role;
 const lang=()=>i18n?.lang()||'az',t=k=>i18n?.t(k)||k;
 document.documentElement.lang=lang();
 // EN: the page stays hidden until the first translation sweep (no AZ→EN flash). Safety timeout 2 s.
 if(lang()==='en'){document.documentElement.classList.add('teamI18nPending');const st=document.createElement('style');st.textContent='html.teamI18nPending body{visibility:hidden}';document.head.append(st);setTimeout(()=>document.documentElement.classList.remove('teamI18nPending'),2000);}
 const roleLabel=()=>t('role.'+team.role);
 const who=()=>team.profile?.displayName||team.login;
 // "Komanda paneli · İşçi" / "Komanda paneli · Satıcı": clearly not the owner panel.
 const decorate=()=>{
  const panel=t('panel.title')+' · '+roleLabel(),name=who()+' · '+roleLabel();
  for(const node of document.querySelectorAll('.navBtn[data-view="netflixAccounts"]')){
   const caption=[...node.childNodes].find(n=>n.nodeType===3&&n.nodeValue.trim());
   const translated=i18n?.registry?.('Netflix hesabları');
   if(caption&&translated&&caption.nodeValue!==translated)caption.nodeValue=translated;
  }
  for(const el of document.querySelectorAll('.desktopAdminName,.mobileAdminName'))if(el.textContent!==name)el.textContent=name;
  // Label span only: never the avatar wrap / photo / online dot (writing there replaced the photo).
  const brand=document.querySelector('.sidebarBrand span:not(.brandAvatarWrap):not(.brandAvatar):not(.brandOnline)');
  if(brand&&!brand.closest('.brandAvatarWrap')&&brand.textContent!==panel)brand.textContent=panel;
  if(document.title!==panel+' · MirPanel')document.title=panel+' · MirPanel';
 };
 // EN: translate UI text nodes and attributes through the team dictionary (exact phrases only).
 const ATTRS=['placeholder','title','aria-label'];
 const translateNode=node=>{
  if(lang()==='az'||!i18n)return;
  if(node.nodeType===3){const p=node.parentElement;if(!p||p.closest('script,style,textarea,[data-team-no-translate],.sc-bubble p,.ps-log p'))return;const next=i18n.phrase(node.nodeValue,'en');if(next!==node.nodeValue)node.nodeValue=next;return;}
  if(node.nodeType!==1)return;
  for(const a of ATTRS){const v=node.getAttribute?.(a);if(v){const next=i18n.phrase(v,'en');if(next!==v)node.setAttribute(a,next);}}
  if(node.tagName==='INPUT'&&['button','submit'].includes(node.type)&&node.value){const next=i18n.phrase(node.value,'en');if(next!==node.value)node.value=next;}
  const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT|NodeFilter.SHOW_ELEMENT);let n;while((n=walker.nextNode())){if(n.nodeType===3)translateNode(n);else for(const a of ATTRS){const v=n.getAttribute(a);if(v){const next=i18n.phrase(v,'en');if(next!==v)n.setAttribute(a,next);}}}
 };
 let pending=false;
 const sweep=()=>{pending=false;decorate();addControls();translateNode(document.body);if(document.readyState!=='loading')requestAnimationFrame(()=>document.documentElement.classList.remove('teamI18nPending'));};
 const schedule=()=>{if(!pending){pending=true;requestAnimationFrame(sweep);}};
 // Header: AZ / EN switch (saved on the account, used at the next sign-in) and Tənzimləmələr.
 function addControls(){
  const host=document.querySelector('.topbar')||document.querySelector('header');if(!host||document.querySelector('.teamControls'))return;
  const box=document.createElement('div');box.className='teamControls';box.dataset.teamNoTranslate='';
  const sw=document.createElement('div');sw.className='teamLangSwitch';sw.setAttribute('role','group');sw.setAttribute('aria-label',t('lang.label'));
  for(const code of ['az','en']){const b=document.createElement('button');b.type='button';b.textContent=code.toUpperCase();b.dataset.lang=code;b.setAttribute('aria-pressed',String(lang()===code));b.onclick=()=>setLang(code);sw.append(b);}
  const settings=document.createElement('button');settings.type='button';settings.className='btn teamSettingsButton';settings.textContent=t('settings.open');settings.onclick=()=>window.MirpanelTeamV2?.openSettings();
  box.append(sw,settings);host.append(box);
 }
 async function setLang(code){
  if(code===lang())return;i18n?.remember(code);
  const save=token=>nativeFetch('/api/team/lang',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-CSRF-Token':token||''},body:JSON.stringify({lang:code})});
  // Saved on the account first, so the next sign-in opens in the same language.
  let saved=false;
  try{let r=await save(team.csrfToken);if(r.status===403){const me=await nativeFetch('/api/team/me',{credentials:'same-origin',cache:'no-store'}).then(x=>x.json());team.csrfToken=me.csrfToken;r=await save(me.csrfToken);}saved=r.ok;}catch{}
  if(!saved){const n=document.createElement('div');n.className='teamToast is-error';n.setAttribute('role','alert');n.textContent=code==='en'?'Language was not saved on the account. Try again.':'Dil hesabda saxlanılmadı. Yenidən cəhd edin.';document.body.append(n);setTimeout(()=>n.remove(),5000);i18n?.remember(lang());return;}
  team.lang=code;location.reload();
 }
 // First panel visit: keep the language picked on the sign-in page on the account.
 if(!team.lang&&i18n){const picked=i18n.lang();nativeFetch('/api/team/lang',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-CSRF-Token':team.csrfToken||''},body:JSON.stringify({lang:picked})}).catch(()=>{});}
 else i18n?.remember(lang());
 document.addEventListener('DOMContentLoaded',sweep);new MutationObserver(schedule).observe(document.documentElement,{childList:true,subtree:true,characterData:true});
 document.addEventListener('click',e=>{if(e.target.closest?.('#logoutBtn')){e.preventDefault();e.stopImmediatePropagation();nativeFetch('/api/team/logout',{method:'POST',credentials:'same-origin'}).finally(()=>location.replace('/team/login'));}},true);
})();
