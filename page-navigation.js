/* Progressive customer router. HTML shells contain no private account data. */
(async()=>{'use strict';if(!window.MirpanelRecovery)await import('/request-recovery.js?v=bounded-1');const recovery=window.MirpanelRecovery;if(window.mirpanelPageNavigation)return;window.mirpanelPageNavigation=true;
 const profileSlugs={profile:'profilim',orders:'sifarislerim',codes:'kodlarim',subscriptions:'abuneliklerim',payments:'odenislerim',expenses:'xerclerim'};
 function profileAddress(url){
  if(url.pathname==='/profil'){
   const tab=url.searchParams.get('tab')||'profile';
   if(profileSlugs[tab])url.searchParams.set('tab',profileSlugs[tab]);
  }
  return url;
 }
 const initialAddress=profileAddress(new URL(location.href));
 if(initialAddress.href!==location.href)history.replaceState(history.state,'',initialAddress.href);
 const routes=new Set(['/','/mehsul','/haqqimizda','/sertler','/elaqe','/balans','/sebet','/odenis','/sifarislerim','/profil','/qrup','/hesab','/owner-login']);
 const isProduct=p=>p!=='/mehsul/mirpanel-token'&&/^\/mehsul\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p);
 const canRoute=p=>routes.has(p)||isProduct(p);
 const shared=/\/(?:site-header|site-header-menu|desktop-header|account-header|browser-nav|support-widget|cart-store|decorative-backgrounds|community-notices)\.(?:js|css)$/;
 const allowedScripts=new Set(['home-sections.js','home-loading.js','display-labels.js','catalog-card.js','catalog-listing.js','app.js','cms-site.js','stories.js','payment-flow.js','order-confirmation.js','stock-display-fix.js','search-suggestions-fix.js','frontend-routing-detail-fix.js','seo-router.js','i18n.js','webmcp.js','site-sections-render.js','browser-orders.js','product-page.js']);
 let failedRoute=null;
 const cache=new Map(),templates=new Map(),productTemplates=new Map(),styles=new Map(),loaded=new Set(),scriptDownloads=new Map(),scrolls=new Map(),routeClasses=new Set(document.body.classList);let current=location.pathname+location.search+location.hash,generation=0,controller,dispose,loading=false,view,mounted=true;
 const templateKey=p=>p==='/odenis'?'shop':['/qrup','/profil','/hesab'].includes(p)?'community':null;
 // A checkout return can open its verification sheet before the router loads.
 // Moving an open modal out of the body would remove it from the top layer.
 const persistent=n=>n.matches?.('.site-header,.browser-bottom-nav,#supportWidget,#accountDropdown,#accountNotifications,#accountGuest,#newSplashScreen,#splashLoadStatus,dialog.auth-code-sheet[open],dialog.mir-cart-drawer[open],[data-shell-persistent]');
 // Sheets of the first document stay with the shared recovery: its error can arrive after this file has run.
 function rememberStyles(doc,base){const keys=[];for(const n of doc.head.querySelectorAll('link[rel=stylesheet],style')){const url=n.tagName==='LINK'?new URL(n.getAttribute('href'),base):null;if(n.hasAttribute('data-shell-persistent')||n.hasAttribute('data-cart-entry-css')||url&&shared.test(url.pathname))continue;const key=url?url.href:'inline:'+n.textContent;keys.push(key);if(!styles.has(key)){const copy=n.ownerDocument===document?n:n.cloneNode(true);if(url&&copy!==n)copy.href=url.href;if(copy!==n&&copy.tagName==='LINK')copy.dataset.routeManaged='';if(!copy.isConnected)document.head.insertBefore(copy,document.head.querySelector('link[href*="site-header.css"]'));styles.set(key,copy);}}return keys;}
 async function prepareStyles(keys,signal){return recovery.run(()=>prepareStylesOnce(keys,signal),{signal});}
 async function prepareStylesOnce(keys,signal){
  await Promise.all(keys.map(async key=>{
   let node=styles.get(key);
   if(!node||node.tagName!=='LINK')return;
   // The recovery of a failed first load swaps the element; the one remembered here would then never load again.
   if(!node.isConnected){
    const live=[...document.querySelectorAll('link[rel=stylesheet]')].find(link=>recovery.address(link.href)===recovery.address(node.href));
    if(live)node=live;else document.head.append(node=node.cloneNode(false));
    node.dataset.routeManaged='';styles.set(key,node);
   }
   if(node.dataset.routeFailed==='true'){
    const fresh=node.cloneNode(false),url=new URL(node.href);
    url.searchParams.set('routeRetry',String((Number(node.dataset.routeRetry)||0)+1));
    fresh.href=url.href;fresh.dataset.routeRetry=url.searchParams.get('routeRetry');delete fresh.dataset.routeFailed;
    node.replaceWith(fresh);styles.set(key,fresh);node=fresh;
   }
   node.disabled=false;node.media='all';
   if(node.sheet)return;
   // Probe status/Retry-After before reattaching a failed native stylesheet.
   const response=await recovery.read(node.href,{signal,cache:'reload'},{attempts:0});
   if(!response.ok)throw Object.assign(Error('Bölmənin üslubları yüklənmədi.'),{status:response.status});
   if(signal.aborted)throw new DOMException('Bölmə dəyişib.','AbortError');
   if(node.sheet)return;
   const copy=node.cloneNode(false);copy.href=node.href;copy.dataset.routeManaged='';node.replaceWith(copy);styles.set(key,copy);node=copy;
   return new Promise((resolve,reject)=>{
    let timer;const cleanup=()=>{clearTimeout(timer);node.removeEventListener('load',ready);node.removeEventListener('error',failed);signal.removeEventListener('abort',failed);};
    const ready=()=>{delete node.dataset.routeFailed;cleanup();resolve();};
    const failed=()=>{node.dataset.routeFailed='true';cleanup();reject(Object.assign(Error('Bölmənin üslubları yüklənmədi. Yenidən cəhd edin.'),{retryable:true}));};
    timer=setTimeout(failed,15000);node.addEventListener('load',ready,{once:true});node.addEventListener('error',failed,{once:true});signal.addEventListener('abort',failed,{once:true});
    if(signal.aborted)failed();else if(node.sheet)ready();
   });
  }));
 }
 function retainParsedStyle(key,node){
  if(node.tagName!=='LINK'||new URL(node.href).origin!==location.origin||!node.sheet)return node;
  try{
   const rules=[...node.sheet.cssRules];
   // Keep imported/external sheets on the browser's normal loading path.
   if(rules.some(rule=>rule.type===3))return node;
   const css=rules.map(rule=>rule.cssText).join('\n').replace(/url\(\s*(["']?)([^)"']+)\1\s*\)/g,(all,quote,url)=>{
    if(/^(?:data:|#|https?:|\/\/)/i.test(url))return all;
    return 'url('+JSON.stringify(new URL(url,node.href).href)+')';
   });
   const style=document.createElement('style');style.textContent=css;style.media=node.media;
   style.dataset.routeStyle=key;if(node.nonce)style.nonce=node.nonce;
   node.replaceWith(style);styles.set(key,style);return style;
  }catch{return node;}
 }
 const initialStyles=rememberStyles(document,location.href);for(const s of document.scripts)if(s.src)loaded.add(new URL(s.src).pathname);
 for(const n of [...document.head.querySelectorAll('link[rel=stylesheet]')])if(shared.test(new URL(n.href).pathname))document.head.append(n);
 const root=document.createElement('div');root.id='sitePageContent';root.style.display='contents';document.body.insertBefore(root,document.querySelector('.site-header')?.nextSibling||document.body.firstChild);
 // Route styles can be temporarily inactive when WebKit restores the catalog.
 const catalogVisibility=document.createElement('style');catalogVisibility.dataset.shellPersistent='';catalogVisibility.textContent=`#sitePageContent .catalog-grid .card[hidden]{display:none!important}
 body:has(.site-route-loading){background:#080a0c;color:#edf1f6;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}
 .site-route-loading{box-sizing:border-box;max-width:700px;min-height:60vh;margin:20px auto;padding:0 16px;color:#edf1f6;font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
 .site-route-loading h1{font-size:28px;margin:0 0 16px}
 .site-route-loading .site-route-placeholder{height:44px;max-width:180px;border:1px solid #30343a;border-radius:12px;background:#191d22;margin:12px 0}
 .site-route-loading[data-route="/balans"]{min-height:max(916px,100svh);padding-bottom:32px}
 .site-route-loading[data-route="/balans"] h1{line-height:1.5}
 .site-route-loading[data-route="/balans"] [role=status]{display:flex;align-items:center;gap:10px;padding:12px 0;color:#d5d9df}
 .site-route-loading[data-route="/balans"] [role=status]::before{content:'';width:16px;height:16px;box-sizing:border-box;flex:none;border:2px solid #494540;border-top-color:#ffd400;border-radius:50%;animation:wallet-route-spin .8s linear infinite}
 @keyframes wallet-route-spin{to{transform:rotate(360deg)}}
 @media(prefers-reduced-motion:reduce){.site-route-loading[data-route="/balans"] [role=status]::before{animation:none}}
`;document.head.append(catalogVisibility);
 // A moved strip starts from the left again; the chosen profile tab keeps its place.
 const strip=document.querySelector('.account-tabs'),stripLeft=strip?.scrollLeft||0;
 for(const n of [...document.body.children])if(n!==root&&(n.tagName!=='SCRIPT'||n.id==='catalogCartProducts')&&n.tagName!=='LINK'&&!persistent(n))root.append(n);
 if(stripLeft)strip.scrollLeft=stripLeft;
 const isStatic=p=>p==='/'||p==='/mehsul';view={fragment:null,styles:initialStyles,title:document.title,body:document.body.className,html:document.documentElement.className,started:true,scripts:[...document.scripts].map(script=>script.src).filter(Boolean)};
 let listingRequest=null,listingAt=0;
 function prepareListing(){
  if(listingRequest&&Date.now()-listingAt<30000)return listingRequest;
  listingAt=Date.now();
  const request=fetch('/mehsul',{priority:'low',credentials:'same-origin',headers:{Accept:'text/html','X-Mirpanel-Navigation':'content'},signal:AbortSignal.timeout(8000)})
   .then(async r=>{if(!r.ok||r.redirected||!/^text\/html\b/i.test(r.headers.get('content-type')||''))return null;return await r.text();}).catch(()=>null);
  listingRequest=request;void request.then(text=>{if(!text&&listingRequest===request)listingRequest=null;});return request;
 }
 function listingIntent(event){const a=event.target.closest?.('a[href="/mehsul"]');if(a&&location.pathname!=='/mehsul'&&!cache.has('/mehsul'))void prepareListing();}
 for(const event of ['pointerover','pointerdown','focusin'])document.addEventListener(event,listingIntent,{passive:true});
 if(location.pathname==='/'&&!navigator.connection?.saveData&&typeof requestIdleCallback==='function')
  requestIdleCallback(()=>{if(location.pathname==='/'&&!document.hidden)void prepareListing();},{timeout:1200});
 const sheet=document.createElement('link');sheet.rel='stylesheet';sheet.href='/page-navigation.css?v=tokens-1';document.head.append(sheet);
 const frame=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
 const authModule='/community-assets/auth-forms.js?v=support-return-20261128';
 const profileModule='/community-assets/profile-entry.js?v=pf-1';
 let profileReady;
 const prepareProfile=()=>profileReady??=(moduleWithin(profileModule).catch(e=>{profileReady=null;throw e;}));
 window.addEventListener('mirpanel:account',e=>{if(e.detail)void prepareProfile().catch(()=>{});});
 if(window.mirpanelAccountProfile)void prepareProfile().catch(()=>{});
 void recovery.module(authModule).catch(()=>{});
 function emptyStatus(){const app=root.querySelector('#shopApp:empty,#communityApp:empty:not([data-profile-entry])');if(app){const p=document.createElement('div');p.setAttribute('role','status');p.setAttribute('aria-label','Məlumat hazırlanır');p.className='site-route-placeholder';app.append(p);}}emptyStatus();
 function moduleWithin(url){return recovery.module(url,{signal:controller?.signal});}
 const shopModule='/community-assets/shop-ui.js?v=pf-1',groupModule='/community-assets/community.js?v=shell-tokens-1';
 function active(){window.dispatchEvent(new Event('mirpanel:route-change'));if(window.mirpanelSharedNav)return;for(const a of document.querySelectorAll('.site-header a[href]')){const u=new URL(a.href);if(u.origin===location.origin&&((u.pathname===location.pathname&&(a.dataset.browserNav!=='orders'||u.searchParams.get('tab')===new URLSearchParams(location.search).get('tab')))||u.pathname==='/mehsul'&&isProduct(location.pathname)))a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');}}
 function guard(){const e=new Event('mirpanel:before-navigate',{cancelable:true});window.dispatchEvent(e);if(e.defaultPrevented)return false;if(document.body.classList.contains('paymentCheckoutOpen')||document.querySelector('.paymentFlow')&&document.querySelector('.modal.show')){window.alert('Aktiv ödənişi tamamlayın və ya pəncərədə “Ləğv et” seçin. Seçilmiş çek qorunur.');return false;}return true;}
 function leave(){window.dispatchEvent(new CustomEvent('mirpanel:route-leave',{detail:{from:current}}));const profile=new URL(current,location.origin).pathname==='/profil';((profile&&window.mirpanelPageDispose)||dispose||window.mirpanelPageDispose)?.();dispose=null;window.mirpanelPageDispose=null;
 if(isProduct(new URL(current,location.origin).pathname)){window.mirpanelDisposeProduct?.();delete document.body.dataset.productId;delete document.body.dataset.productSlug;}
 if(view&&isStatic(new URL(current,location.origin).pathname)){const fragment=document.createDocumentFragment();while(root.firstChild)fragment.append(root.firstChild);view.fragment=fragment;cache.set(new URL(current,location.origin).pathname,view);}else root.replaceChildren();mounted=false;view=null;}
 function skeleton(u){const titles={'/':'Ana səhifə','/mehsul':'Məhsullar','/balans':'Balansım','/sebet':'Səbət','/odenis':'Ödəniş','/sifarislerim':'Sifarişlərim','/profil':'Profil','/qrup':'Ümumi söhbət','/hesab':'Giriş'};const main=document.createElement('main');main.className='site-route-loading';main.dataset.route=u.pathname;main.setAttribute('aria-busy','true');const h=document.createElement('h1');h.textContent=titles[u.pathname]||(isProduct(u.pathname)?'Məhsul':'Giriş');main.append(h);for(let i=0;i<(['/balans','/mehsul'].includes(u.pathname)?0:3);i++){const bar=document.createElement('div');bar.className='site-route-placeholder';main.append(bar);}if(u.pathname==='/balans'){const status=document.createElement('p');status.setAttribute('role','status');status.textContent='Balans məlumatı yüklənir…';main.append(status);}if(u.pathname==='/mehsul'){const state=document.createElement('div');state.className='catalog-search-state';state.setAttribute('role','status');state.innerHTML='<span class="catalog-search-wheel" aria-hidden="true"></span><span>Axtarılır…</span>';main.append(state);}root.replaceChildren(main);}
 function downloadResource(src){const u=new URL(src,location.href),key=u.pathname;if(u.origin!==location.origin||!allowedScripts.has(key.split('/').at(-1))||loaded.has(key))return null;
 let download=scriptDownloads.get(u.href);if(!download){download=recovery.read(u.href,{cache:'default'}).then(r=>{if(!r.ok)throw Error('Ümumi resurs yüklənmədi.');return r.text();}).finally(()=>scriptDownloads.delete(u.href));scriptDownloads.set(u.href,download);}
 return {key,download};}
 async function resource(src,run,prepared=downloadResource(src)){if(!prepared)return;const {key,download}=prepared;
 const code=await download;if(run!==generation||loaded.has(key))return;
 const s=document.createElement('script');s.dataset.routeResource=key;s.textContent=code;loaded.add(key);document.head.append(s);}
 function showHomeCatalogRetry(){
  if(location.pathname!=='/')return;
  const status=root.querySelector('[data-home-catalog-status]');
  if(!status)return;
  const label=status.querySelector('[role="status"]'),retry=status.querySelector('button');
  label.textContent='Məhsulları yükləmək alınmadı';
  retry.hidden=false;
  status.closest('#grid').removeAttribute('aria-busy');
  retry.onclick=async()=>{
   retry.disabled=true;
   label.textContent='Məhsullar yüklənir…';
   const run=generation;
   const src=view?.scripts.find(url=>new URL(url).pathname==='/app.js');
   try{
    if(!window.mirpanelRestoreCatalog&&src){
     loaded.delete('/app.js');
     const download=recovery.read(src,{cache:'reload',signal:controller?.signal}).then(r=>{
      if(!r.ok)throw Error('Məhsul siyahısı yüklənmədi.');
      return r.text();
     });
     await resource(src,run,{key:'/app.js',download});
    }
    if(run===generation)window.mirpanelRestoreCatalog?.();
   }catch{}finally{
    retry.disabled=false;
    if(run===generation&&status.isConnected)showHomeCatalogRetry();
   }
  };
 }
 function finishHomeCatalog(){
  if(location.pathname!=='/')return;
  window.mirpanelRestoreCatalog?.();
  showHomeCatalogRetry();
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',finishHomeCatalog,{once:true});
 else if(document.readyState==='interactive')document.addEventListener('DOMContentLoaded',finishHomeCatalog,{once:true});
 else finishHomeCatalog();
 async function mount(v,run,preparedModule){if(run!==generation)return;window.mirpanelNavigationMounting=true;try{
 if(document.getElementById('shopApp')){
  // Balance must use the current server shell's release, even in a long-lived tab.
  const source=location.pathname==='/balans'&&v.scripts.find(src=>{
   const url=new URL(src);
   return url.origin===location.origin&&url.pathname==='/community-assets/shop-ui.js';
  });
  const m=await(source?moduleWithin(source+(source.includes('?')?'&':'?')+'shell=1'):preparedModule||moduleWithin(shopModule));
  if(run!==generation)return;
  dispose=m.mountShop();
 }
 else if(document.getElementById('communityApp')){const m=await(preparedModule||moduleWithin(groupModule));if(run!==generation)return;dispose=m.mountCommunity();}
 else if(document.getElementById('browserOrders')){await resource('/browser-orders.js?v=pf-1',run);if(run!==generation)return;dispose=window.mountBrowserOrders?.();}
 else if(!v.started){
  // Fetch together but execute in document order. A superseded route may
  // finish downloading; its scripts must never execute over the new view.
  const scripts=v.scripts||[],downloads=scripts.map(src=>downloadResource(src));
  for(const ready of downloads)void ready?.download.catch(()=>{});
  for(let i=0;i<scripts.length;i++){
   if(run!==generation)return;
   try{await resource(scripts[i],run,downloads[i]);}catch(e){
    if(run!==generation)return;
    if(!root.querySelector('#grid .card,.catalog-grid .card'))throw e;
   }
   if(run!==generation)return;
   if(location.pathname==='/'&&window.MirpanelCatalogCard&&!root.querySelector('#grid .card'))window.mirpanelRestoreCatalog?.();
 }v.started=true;
 }
 if(isProduct(location.pathname)&&run===generation){
  const until=performance.now()+12000;
  // The homepage's deferred runtime may still be downloading on the first click.
  while(run===generation&&(!window.openProductPage||!window.mirpanelRequireOrderConsent)&&performance.now()<until)await new Promise(r=>setTimeout(r,25));
  if(run!==generation)return;
  if(!window.openProductPage||!window.mirpanelRequireOrderConsent||!window.mirpanelMountProduct)throw Error('Məhsul seçimləri hazırlanmadı.');
  window.mirpanelMountProduct();
 }
 finishHomeCatalog();
 }finally{window.mirpanelNavigationMounting=false;}}
 async function mountProfileRoute(u,run){
  const css='/community-assets/account-panel.css?v=pf-1';
  if(!document.querySelector('link[href="'+css+'"]')){const style=document.createElement('link');style.rel='stylesheet';style.setAttribute('href',css);style.dataset.shellPersistent='';document.head.append(style);}
  const app=document.createElement('main');app.id='communityApp';app.className='community-shell';root.replaceChildren(app);mounted=true;
  routeClasses.add('community-page');document.body.classList.add('community-page','profile-screen');
  const labels={orders:'Sifarişlərim',codes:'Kodlarım',payments:'Ödənişlərim',expenses:'Xərclərim',subscriptions:'Abunəliklərim'};
  const rawTab=new URLSearchParams(u.search).get('tab'),tab=Object.keys(profileSlugs).find(key=>profileSlugs[key]===rawTab)||rawTab,heading=document.createElement('h1');heading.textContent=Object.hasOwn(labels,tab)?labels[tab]:'Profilim';
  const card=document.createElement('div');card.className='account-loading';card.setAttribute('role','status');card.style.cssText='box-sizing:border-box;min-height:430px;border:1px solid #24272e;border-radius:16px;background:#141519;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;color:#9298a3';card.innerHTML='<style>@keyframes account-loading-spin{to{transform:rotate(1turn)}}</style><span class="account-loading-wheel" style="box-sizing:border-box;width:24px;height:24px;border:2px solid #ffffff30;border-top-color:#ffd21f;border-radius:50%;animation:account-loading-spin .8s linear infinite" aria-hidden="true"></span><span>Yüklənir…</span>';
  const section=document.createElement('section');section.className='site-route-loading';section.append(heading,card);app.append(section);
  for(const n of styles.values())if(!n.hasAttribute('data-shell-persistent')&&!n.hasAttribute('data-cart-entry-css')){if(n.tagName==='LINK'){if(new URL(n.href).origin===location.origin)n.disabled=true;}else n.media='not all';}
  window.scrollTo(0,0);
  const mod=prepareProfile();void import('/session-state.js?v=auth-recovery-20261107').then(m=>run===generation?m.getCommunityState():null).catch(()=>{});
  try{
   const m=await mod;if(run!==generation)return false;
   dispose=m.mountProfile(app);loading=false;active();
   window.dispatchEvent(new CustomEvent('mirpanel:route-ready',{detail:{path:u.pathname}}));return true;
  }catch(error){
   if(run!==generation)return false;failedRoute=recovery.transient(error)?{key:current,run}:null;loading=false;
   card.remove();const retry=document.createElement('button');retry.textContent='Yenidən cəhd et';retry.onclick=()=>go(u.href,{retry:true});section.append(retry);return false;
  }
 }
 async function go(href,{pop=false,retry=false}={}){const u=profileAddress(new URL(href,location.href));if(u.origin!==location.origin||!canRoute(u.pathname)){if(pop&&u.href===location.href)location.reload();else location.assign(u.href);return false;}const key=u.pathname+u.search+u.hash;if(!retry&&key===current&&!loading)return true;if(!retry&&!guard()){if(pop)history.pushState({mirpanel:true},'',current);return false;}
 // After a deploy an open page still runs the old chat; the move to another page is the moment to take the new one.
 if(!pop&&!retry&&u.pathname!==new URL(current,location.origin).pathname&&window.MirpanelChatStale?.()){location.assign(u.href);return false;}
 if(u.pathname==='/sebet'||new URL(current,location.origin).pathname==='/sebet'){
  if(pop)location.reload();else location.assign(u.href);
  return true;
 }
 if(mounted&&location.pathname==='/profil'&&new URL(current,location.origin).pathname==='/profil'&&u.pathname==='/profil'&&window.mirpanelAccountNavigate){if(!pop)history.pushState({mirpanel:true},'',key);current=key;active();await window.mirpanelAccountNavigate(u.href);return true;}
 const run=++generation;controller?.abort();controller=new AbortController();const requestController=controller,timeout=null;scrolls.set(current,{x:scrollX,y:scrollY});if(mounted)leave();loading=true;failedRoute=null;if(!pop&&!retry)history.pushState({mirpanel:true},'',key);current=key;active();
 document.querySelector('.site-header')?.classList.remove('is-menu-open');document.body.classList.remove('site-header-menu-open','home-page','profile-screen','wallet-page-active','auth-screen');document.body.style.overflow='';document.documentElement.classList.remove('community-chat-screen');
 if(u.pathname==='/profil'){try{return await mountProfileRoute(u,run);}finally{clearTimeout(timeout);}}
 if(u.pathname==='/hesab'){
  const app=document.createElement('main');app.className='community-shell';root.replaceChildren(app);document.body.classList.add('community-page','auth-screen');mounted=true;window.scrollTo(0,0);
  try{const m=await moduleWithin(authModule);if(run!==generation)return false;const cleanup=await m.mountAuth(app);if(run!==generation){cleanup();return false;}dispose=cleanup;loading=false;active();return true;}catch(error){if(run===generation){failedRoute=recovery.transient(error)?{key:current,run}:null;loading=false;const b=document.createElement('button');b.textContent='Giriş formasını yenidən aç';b.onclick=()=>go(u.href,{retry:true});app.replaceChildren(b);}return false;}finally{clearTimeout(timeout);}
 }
 skeleton(u);window.scrollTo(0,0);
 const sectionType=templateKey(u.pathname),preparedModule=sectionType?moduleWithin(sectionType==='shop'?shopModule:groupModule):null;
 void preparedModule?.catch(()=>{});
 if(u.pathname==='/qrup')void import('/session-state.js?v=latency-1').then(m=>run===generation?m.getCommunityState({group:true}):null).catch(()=>{});
 try{let next=isStatic(u.pathname)?cache.get(u.pathname):null;const detail=productTemplates.get(u.pathname);if(!next&&detail)next={...detail,fragment:detail.fragment.cloneNode(true)};const savedTemplate=templates.get(templateKey(u.pathname));if(!next&&savedTemplate)next={...savedTemplate,fragment:savedTemplate.fragment.cloneNode(true),html:u.pathname==='/qrup'?'community-chat-screen':''};
 if(!next){const prepared=u.pathname==='/mehsul'&&listingRequest&&Date.now()-listingAt<30000?await listingRequest:null;if(run!==generation)return false;
 const r=prepared?null:await recovery.read(u.href,{signal:controller.signal,credentials:'same-origin',cache:isStatic(u.pathname)?'default':'no-store',headers:{Accept:'text/html','X-Mirpanel-Navigation':'content'}});
 if(run!==generation)return false;if(r&&[401,403].includes(r.status)&&u.pathname==='/profil')return go('/hesab');if(r&&!r.ok)throw Object.assign(Error('Bölmə hazırda yüklənmir. Yenidən cəhd edin.'),{status:r.status});const final=r?new URL(r.url):u;if(final.origin!==location.origin)throw Error('Giriş üçün səhifəni yenidən açın.');if(r?.redirected&&canRoute(final.pathname)){u.href=final.href;current=u.pathname+u.search+u.hash;history.replaceState({mirpanel:true},'',current);if(u.pathname==='/hesab')return go(u.href,{pop:true,retry:true});active();}
 const text=prepared??await r.text();if(run!==generation)return false;const doc=new DOMParser().parseFromString(text,'text/html');if(u.pathname==='/mehsul'&&!doc.querySelector('.catalog-grid'))throw Error('Məhsul siyahısı düzgün cavab qaytarmadı.');const expected=templateKey(u.pathname);if((expected||u.pathname==='/balans')&&!doc.querySelector(expected==='community'?'#communityApp':'#shopApp'))throw Error('Hesab xidməti düzgün səhifə qaytarmadı. Yenidən cəhd edin.');if(document.getElementById('supportWidget'))for(const duplicate of doc.querySelectorAll('#waFab,.waFab'))duplicate.remove();next={fragment:document.createDocumentFragment(),styles:rememberStyles(doc,u.href),title:doc.title,body:doc.body.className,html:doc.documentElement.className,scripts:[]};for(const s of doc.querySelectorAll('script[src]'))next.scripts.push(new URL(s.getAttribute('src'),u.href).href);for(const n of [...doc.body.children])if(!persistent(n)&&!['SCRIPT','LINK'].includes(n.tagName)){for(const s of n.querySelectorAll('script'))s.remove();next.fragment.append(document.importNode(n,true));}if(u.pathname==='/mehsul'){const catalog=doc.getElementById('catalogCartProducts');if(catalog)next.fragment.append(document.importNode(catalog,true));}if(!next.fragment.childNodes.length)throw Error('Bölmənin məzmunu alınmadı.');
 // Cache only verified empty public shells, never rendered profile/wallet/orders.
 const tk=templateKey(u.pathname);if(tk&&next.fragment.querySelector('#shopApp:empty,#shopApp .shop-wallet-loading,#communityApp:empty'))templates.set(tk,{...next,fragment:next.fragment.cloneNode(true)});
 if(isProduct(u.pathname)){
  next.productId=doc.body.dataset.productId;next.productSlug=doc.body.dataset.productSlug;
  if(!next.productId||!next.fragment.querySelector('main#productPageView.product-page-root'))throw Error('Məhsul məlumatı alınmadı.');
  productTemplates.set(u.pathname,{...next,fragment:next.fragment.cloneNode(true)});
  if(productTemplates.size>8)productTemplates.delete(productTemplates.keys().next().value);
 }}
 await prepareStyles(next.styles,requestController.signal);
 if(run!==generation)return false;
 // Apply the search to the detached catalog before any unfiltered cards can be displayed.
 if(u.pathname==='/mehsul'){const search=new URLSearchParams(location.search).get('search')?.toLocaleLowerCase('az');for(const card of next.fragment.querySelectorAll('.grid .card'))card.hidden=!!search&&!card.textContent.toLocaleLowerCase('az').includes(search);}
 // Keep parsed sheets attached. Disabling a no-store stylesheet discards it in
 // browsers and makes every return navigation download it again.
 for(const[k,n]of styles){if(n.hasAttribute('data-shell-persistent')||n.hasAttribute('data-cart-entry-css'))continue;if(n.tagName==='LINK'&&new URL(n.href).origin!==location.origin)continue;retainParsedStyle(k,n).media=next.styles.includes(k)?'all':'not all';}root.replaceChildren(next.fragment);next.fragment=null;view=next;mounted=true;emptyStatus();
 for(const c of next.body.split(/\s+/).filter(Boolean))routeClasses.add(c);const classes=[...document.body.classList].filter(c=>!routeClasses.has(c)||['has-bottom-nav','has-account-header','has-guest-header'].includes(c));document.body.className=[...new Set([...classes,...next.body.split(/\s+/).filter(Boolean)])].join(' ');document.documentElement.classList.toggle('community-chat-screen',next.html.includes('community-chat-screen'));document.title=next.title;
 if(next.productId){document.body.dataset.productId=next.productId;document.body.dataset.productSlug=next.productSlug||u.pathname.split('/').at(-1);}
 await mount(next,run,preparedModule);if(run!==generation)return false;loading=false;failedRoute=null;active();
 await frame();if(run!==generation)return false;const saved=scrolls.get(current);if(saved)window.scrollTo(saved.x,saved.y);else if(u.hash)document.getElementById(decodeURIComponent(u.hash.slice(1)))?.scrollIntoView();else window.scrollTo(0,0);window.dispatchEvent(new CustomEvent('mirpanel:route-ready',{detail:{path:u.pathname}}));return true;
 }catch(e){if(run!==generation)return false;failedRoute=recovery.transient(e)?{key:current,run}:null;loading=false;mounted=false;view=null;const main=document.createElement('main');main.className='site-route-loading';main.dataset.route=u.pathname;const h=document.createElement('h1');h.textContent=u.pathname==='/mehsul'?'Məhsulları yükləmək alınmadı':'Yükləmə alınmadı';const p=document.createElement('p');p.textContent=e.name==='AbortError'?'Serverin cavabı gecikdi. Yenidən cəhd edin.':e.message;const b=document.createElement('button');b.textContent='Yenidən cəhd et';b.onclick=()=>go(current,{retry:true});main.append(h,p,b);root.replaceChildren(main);return false;}finally{clearTimeout(timeout);}}
 let wasHidden=document.hidden;const resumeRoute=()=>{if(failedRoute&&failedRoute.run===generation&&failedRoute.key===current&&!loading)void go(current,{retry:true});};window.addEventListener('online',resumeRoute);document.addEventListener('visibilitychange',()=>{const returned=wasHidden&&!document.hidden;wasHidden=document.hidden;if(returned)resumeRoute();});
 window.MirpanelNavigation={go,replaceURL(href){const u=new URL(href,location.href);if(u.origin!==location.origin||u.pathname!==location.pathname)return;current=u.pathname+u.search+u.hash;history.replaceState({mirpanel:true},'',current);active();},get pending(){return loading;}};
 document.addEventListener('click',e=>{if(e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;const a=e.target.closest('a[href]');if(!a||(window.MirpanelCart?.open&&a.matches('#cartHeaderLink,[data-browser-nav=cart]'))||a.hasAttribute('download')||a.target&&a.target!=='_self'||a.dataset.nativeNavigation!==undefined)return;let u;try{u=new URL(a.href);}catch{return;}if(u.origin!==location.origin||!canRoute(u.pathname)||!/^https?:$/.test(u.protocol))return;if(a.closest('.account-tabs')?.dataset.dragging==='true'){e.preventDefault();return;}e.preventDefault();e.stopPropagation();void go(u.href);},true);
 history.replaceState({...history.state,mirpanel:true},'',location.href);history.scrollRestoration='manual';window.addEventListener('popstate',()=>void go(location.href,{pop:true}));active();
 window.dispatchEvent(new Event('mirpanel:navigation-ready'));
 window.addEventListener('pageshow',e=>{if(e.persisted){
  // The profile entry owns BFCache recovery and revalidates before rendering private data.
  if(location.pathname==='/profil'&&document.getElementById('communityApp')){active();return;}
  // A browser-restored product or catalog document already has working markup.
  // Reassigning its own URL here destroys the back/forward cache benefit.
  if(isStatic(location.pathname)||/^\/mehsul\/[^/]+$/.test(location.pathname)){
   finishHomeCatalog();
   active();return;
  }
  void go(location.href,{retry:true});
 }});
})();
