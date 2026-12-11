// Team session in the owner's admin shell. Loaded before every admin module (see /team).
// The server gate is the authority; this only keeps owner-only calls off the network so
// shared modules stay quiet (no red console errors, no error banners) for staff / sellers.
(()=>{
 const team=window.MirpanelTeam;
 if(!team){location.replace('/team/login');return;}
 const rules=team.routes.map(([method,source])=>[method,new RegExp(source)]);
 const allowed=(method,path)=>path.startsWith('/api/team/')||rules.some(([m,r])=>m===method&&r.test(path));
 const target=input=>{try{const u=new URL(typeof input==='string'?input:input?.url||String(input),location.href);return u.origin===location.origin?u:null;}catch{return null;}};
 // Synthetic 403: modules take their normal "not allowed" path; no network request, so no console error.
 const quiet=()=>new Response(JSON.stringify({error:'Bu bölmə sizin rolunuz üçün bağlıdır.',code:'TEAM_SKIPPED'}),{status:403,headers:{'Content-Type':'application/json'}});
 const nativeFetch=window.fetch.bind(window);
 window.fetch=(input,init={})=>{
  const u=target(input);if(!u||!u.pathname.startsWith('/api/'))return nativeFetch(input,init);
  const method=String(init.method||(typeof input==='object'&&input?.method)||'GET').toUpperCase();
  if(u.pathname==='/api/logout')return nativeFetch('/api/team/logout',{method:'POST',credentials:'same-origin'}).then(r=>{location.replace('/team/login');return r;});
  if(allowed(method,u.pathname))return nativeFetch(input,init);(window.__teamSkipped||=[]).push(method+' '+u.pathname);return Promise.resolve(quiet());
 };
 const NativeES=window.EventSource;
 if(NativeES)window.EventSource=function(url,opts){const u=target(url);if(u&&u.pathname.startsWith('/api/')&&!allowed('GET',u.pathname))return Object.assign(new EventTarget(),{close(){},readyState:2,url:String(url)});return new NativeES(url,opts);};
 // Owner-only header controls (publish, save state, push settings) are not part of team views.
 const style=document.createElement('style');style.textContent='.headerActions,.admin-notification-settings,.stats{display:none!important}';document.head.append(style);
 document.documentElement.dataset.teamRole=team.role;
 const label=team.login+' · '+(team.role==='staff'?'İşçi':'Satıcı');
 const decorate=()=>{for(const el of document.querySelectorAll('.desktopAdminName,.mobileAdminName'))if(el.textContent!==label)el.textContent=label;const brand=document.querySelector('.sidebarBrand span');if(brand&&brand.textContent!==label)brand.textContent=label;};
 document.addEventListener('DOMContentLoaded',decorate);new MutationObserver(decorate).observe(document.documentElement,{childList:true,subtree:true});
 document.addEventListener('click',e=>{if(e.target.closest?.('#logoutBtn')){e.preventDefault();e.stopImmediatePropagation();nativeFetch('/api/team/logout',{method:'POST',credentials:'same-origin'}).finally(()=>location.replace('/team/login'));}},true);
})();
