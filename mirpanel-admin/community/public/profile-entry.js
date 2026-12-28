import '/request-recovery.js?v=bounded-1';
import {profileReturn,profileCSS,designCSS,profileShell,accountTab,profileLoader,ensureProfileLoadingStyle} from './profile-shell.js?v=pf-1';
import {getCommunityState,invalidateCommunityState,communityJson} from '/session-state.js?v=auth-recovery-20261107';

export function mountProfile(app,verifiedState){
 const life=new AbortController(),signal=life.signal,state={...verifiedState},avatars=['🌙','🌟','🌿','🦁','💎','🦉','🚀','🌊'];
 let cleanup,stopped=false;
 document.body.classList.add('profile-screen');ensureProfileLoadingStyle();
 function style(href){
  let n=[...document.querySelectorAll('link[rel=stylesheet]')].find(x=>x.href===new URL(href,location.origin).href);
  if(!n){n=document.createElement('link');n.rel='stylesheet';n.href=href;document.head.append(n);}
  n.dataset.shellPersistent='';n.disabled=false;n.media='all';
 }
 style('/community-assets/community.css');
 style(profileCSS);
 style(designCSS);
 style('/browser-orders.css?v=pf-1');
 if(!app.querySelector('.account-panel'))app.innerHTML=profileShell(location.search);
 const el=(tag,attrs={},...children)=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(k.startsWith('on'))n.addEventListener(k.slice(2),v);else if(v!==undefined)n.setAttribute(k,String(v));}for(const c of children.flat())if(c!=null)n.append(c);return n;};
 const button=(text,fn,primary=false)=>el('button',{type:'button',class:primary?'primary':'',onclick:fn},text);
 const link=(text,href,cls='button')=>el('a',{href,class:cls},text);
 const alert=()=>el('p',{class:'community-alert',role:'status','aria-live':'polite'});
 const money=n=>(n/100).toFixed(2).replace('.',',')+' ₼';
 async function api(url,data,method='POST'){
  const controller=new AbortController(),abort=()=>controller.abort();
  if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});
  const timer=data===undefined?null:setTimeout(abort,12000);
  try{
   const r=await (data===undefined?window.MirpanelRecovery.read:fetch)(url,{method:data===undefined?'GET':method,credentials:'same-origin',headers:data===undefined?{}:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data),cache:'no-store',signal:controller.signal});
   if(r.status===401)throw Object.assign(Error('Sessiya bitib.'),{status:401});
   const value=await communityJson(r);
   if(!r.ok)throw Object.assign(Error(value.error||value.message||'Məlumat alınmadı.'),{status:r.status,code:value.code,retryAfter:value.retryAfter});
   return value;
  }finally{clearTimeout(timer);signal.removeEventListener('abort',abort);}
 }
 function goLogin(){
  if(window.MirpanelStorefrontView){
   const content=app.querySelector('.account-tab-content');
   content?.replaceChildren(el('p',{role:'alert'},'Müştəri sessiyası bitib. Admin panelindən yenidən açın.'));
   return;
  }
  const next=profileReturn(location.search);
  const href='/hesab'+(next?'?next='+encodeURIComponent(next):'');
  if(window.MirpanelNavigation)void window.MirpanelNavigation.go(href);else location.replace(href);
 }
 async function session(fresh=false){
  if(fresh)invalidateCommunityState();
  const r=await getCommunityState();
  if(stopped)return null;
  if(r.status===401||r.status===403||r.ok&&!r.data.profile){window.dispatchEvent(new CustomEvent('mirpanel:account',{detail:null}));if(location.pathname==='/profil')goLogin();return null;}
  if(!r.ok)throw Error(r.data.error||'Hesab məlumatı alınmadı.');
  Object.assign(state,r.data);return state.profile;
 }
 const orderCode=new URLSearchParams(location.search).get('order');
 const orderSuffix=/^[A-Za-z0-9-]{1,40}$/.test(orderCode||'')?'&order='+encodeURIComponent(orderCode):'';
 const initialOrdersRequest=accountTab(location.search)==='orders'
  ?{path:'/api/payments/my-orders?counts=1'+orderSuffix,promise:api('/api/payments/my-orders?counts=1'+orderSuffix)}:null;
 void initialOrdersRequest?.promise.catch(()=>{});
 const firstSession=verifiedState?.profile?Promise.resolve(verifiedState.profile):session();void firstSession.catch(()=>{});
 const bootOnce=async()=>{app.querySelector('[data-profile-retry]')?.remove();try{
  const {renderAccountPanel}=await window.MirpanelRecovery.module('/community-assets/account-panel.js?v=pf-1',{signal});
  if(stopped||!app.isConnected)return;
  cleanup=renderAccountPanel({app,state,api,el,button,link,alert,avatars,money,firstSession,session,goLogin,initialOrdersRequest});
 }catch(error){
  if(!stopped){const body=app.querySelector('.account-tab-content');body?.querySelector('.account-loading')?.remove();body?.append(el('div',{'data-profile-retry':''},el('p',{role:'alert'},'Profil görünüşü açıla bilmədi.'),button('Yenidən cəhd et',()=>{body.querySelector('[data-profile-retry]')?.remove();body.insertAdjacentHTML('beforeend',profileLoader);void boot().catch(()=>{});})));}
  throw error;
 }};
 const boot=window.MirpanelRecovery.watch(bootOnce,{signal});
 const dispose=()=>{if(stopped)return;stopped=true;life.abort();cleanup?.();document.body.classList.remove('profile-screen');};
 window.addEventListener('pagehide',event=>{
  if(!event.persisted)dispose();
 },{signal});
 window.mirpanelPageDispose=dispose;void boot().catch(()=>{});return dispose;
}
if(!new URL(import.meta.url).searchParams.get('v')?.startsWith('shell-')&&document.getElementById('communityApp')?.hasAttribute('data-profile-entry')&&!window.mirpanelNavigationMounting)mountProfile(document.getElementById('communityApp'));
