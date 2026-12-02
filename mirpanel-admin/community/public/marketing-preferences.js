const singleton=Symbol.for('mirpanel.marketing.preferences.v1');
const endpoint='/api/community/marketing/preferences';
const copy='Yeniliklər və hazır stoklar barədə e-poçtla məlumat almaq üçün bildirişləri aktiv edin.';
export const bellPlus='<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M37 9a5 5 0 0 0-10 0M47 29v-3a15 15 0 0 0-30 0c0 12-3 15-6 18-2 2-1 5 2 5h25M25 55a7 7 0 0 0 12 0"/><circle cx="49" cy="45" r="12" fill="#171610"/><path d="M49 39v12M43 45h12"/></svg>';
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;};
function style(){if(document.querySelector('[data-marketing-css]'))return;const link=el('link');link.rel='stylesheet';link.href='/community-assets/marketing-preferences.css?v=consent-1';link.dataset.marketingCss='';link.dataset.shellPersistent='';document.head.append(link);}
async function api(data,signal){const controller=new AbortController(),abort=()=>controller.abort();signal?.addEventListener('abort',abort,{once:true});const timer=setTimeout(abort,10000);try{const r=await fetch(endpoint,{method:data?'POST':'GET',credentials:'same-origin',cache:'no-store',signal:controller.signal,headers:data?{'Content-Type':'application/json'}:{},...(data?{body:JSON.stringify(data)}:{})});const type=r.headers.get('Content-Type')||'';if(!type.includes('application/json'))throw Error('Məlumat saxlanmadı. Yenidən cəhd edin.');const value=await r.json();if(!r.ok)throw Object.assign(Error(value.error||'Məlumat saxlanmadı. Yenidən cəhd edin.'),{status:r.status,code:value.code});return value;}finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}}
export function initMarketingPreferences(){
 if(window[singleton])return window[singleton];style();
 let uid=null,data=null,dialog=null,pending=null,generation=0,lastRead=0,request=null,autoTimer=null,retryTimer=null,readFailures=0;
 const subscribers=new Set(),key=id=>'mirpanel.marketing.dismissed:'+id;
 const dismissed=()=>{try{return sessionStorage.getItem(key(uid))==='1';}catch{return false;}};
 const remember=()=>{try{sessionStorage.setItem(key(uid),'1');}catch{}};
 function publish(next){data=next;for(const listener of subscribers)listener(next);}
 function close(mark=false){if(mark&&uid)remember();if(dialog){const d=dialog;dialog=null;d.close();d.remove();}}
 function signal(){try{localStorage.setItem('mirpanel.marketing.changed',JSON.stringify({uid,at:Date.now()}));}catch{}}
 async function refresh(force=false){
  if(!uid)return null;if(pending)return pending;if(!force&&data&&Date.now()-lastRead<15000){auto();return data;}
  const owner=uid,run=generation;request=new AbortController();
  const load=api(undefined,request.signal).then(next=>{if(run!==generation||owner!==uid||next.userId!==uid)return null;readFailures=0;clearTimeout(retryTimer);lastRead=Date.now();publish(next);if(!next.promptAllowed&&dialog?.dataset.source==='welcome')close();auto();return next;}).catch(e=>{if(run!==generation)return null;if(e.status===401){uid=null;close();publish(null);}else if(e.name!=='AbortError'&&++readFailures<=3){clearTimeout(retryTimer);retryTimer=setTimeout(()=>{if(uid===owner&&run===generation)void refresh(true);},[1000,3000,7000][readFailures-1]);}return null;}).finally(()=>{if(pending===load)pending=null;});
  pending=load;return load;
 }
 function blockedByUI(){return location.pathname==='/hesab'||document.hidden||[...document.querySelectorAll('dialog[open],.auth-code-sheet[open],[aria-modal="true"]')].some(n=>{if(n.closest('[hidden],[aria-hidden="true"]'))return false;for(let p=n;p;p=p.parentElement){const s=getComputedStyle(p);if(s.display==='none'||s.visibility==='hidden'||Number(s.opacity)===0)return false;}const r=n.getBoundingClientRect();return r.width>0&&r.height>0&&r.right>0&&r.bottom>0&&r.left<innerWidth&&r.top<innerHeight;})||(()=>{try{return !!sessionStorage.getItem('mirpanel:signup-confirmation');}catch{return false;}})();}
 function auto(){clearTimeout(autoTimer);if(!uid||!data?.promptAllowed||dismissed()||dialog)return;if(blockedByUI()){autoTimer=setTimeout(auto,700);return;}autoTimer=setTimeout(()=>{if(!blockedByUI()&&data?.promptAllowed&&!dismissed())open('welcome');},300);}
 async function verify(){close();const {requestEmailConfirmation}=await import('/community-assets/auth-forms.js?v=code-queue-20261130');await requestEmailConfirmation({onVerified:async()=>{await window.refreshCommunityNav?.();await refresh(true);},onCancel:()=>{}});}
 function open(source='profile'){
  if(!uid||dialog)return;if(data?.emailVerified===false){void verify().catch(()=>{});return;}
  const owner=uid,run=generation,previous=document.activeElement,d=el('dialog','mp-marketing-dialog');dialog=d;d.dataset.source=source;d.setAttribute('aria-labelledby','mpMarketingTitle');d.setAttribute('aria-describedby','mpMarketingCopy');
  const x=el('button','mp-marketing-close');x.type='button';x.setAttribute('aria-label','Bağla');x.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m4 4 16 16M20 4 4 20"/></svg>';
  const emblem=el('div','mp-marketing-emblem');emblem.innerHTML=bellPlus;const brand=el('p','mp-marketing-brand','MIRPANEL'),title=el('h2',null,'MirPanelə xoş gəldiniz!');title.id='mpMarketingTitle';const text=el('p','mp-marketing-copy',copy);text.id='mpMarketingCopy';
  const activate=el('button','mp-marketing-activate');activate.type='button';activate.innerHTML=bellPlus;activate.append(el('span',null,'Aktiv et'));
  const error=el('p','mp-marketing-error');error.setAttribute('role','alert');
  const finish=()=>{if(uid===owner)remember();close();if(previous?.isConnected)previous.focus({preventScroll:true});};
  x.onclick=finish;d.addEventListener('cancel',e=>{e.preventDefault();finish();});
  d.addEventListener('keydown',e=>{if(e.key!=='Tab')return;const choices=[x,activate].filter(n=>!n.disabled);if(!choices.length)return;const first=choices[0],last=choices.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}});
  activate.onclick=async()=>{
   if(activate.disabled)return;activate.disabled=true;error.textContent='';
   try{const next=await api({enabled:true,version:data.version,source});if(run!==generation||uid!==owner)return;publish(next);lastRead=Date.now();signal();close();if(previous?.isConnected)previous.focus({preventScroll:true});}
   catch(e){if(run!==generation||uid!==owner||!d.isConnected)return;if(e.code==='EMAIL_NOT_VERIFIED'){publish({...data,emailVerified:false,promptAllowed:false});void verify().catch(err=>error.textContent=err.message);}else error.textContent=e.name==='AbortError'?'Saxlama vaxtı bitdi. Yenidən cəhd edin.':e.message;}
   finally{activate.disabled=false;}
  };
  d.append(x,emblem,brand,title,text,activate,error,el('p','mp-marketing-note','İstənilən vaxt abunəlikdən çıxa bilərsiniz.'));document.body.append(d);d.showModal();activate.focus({preventScroll:true});
 }
 async function disable(){const owner=uid,run=generation,next=await api({enabled:false,version:data.version,source:'profile'});if(owner!==uid||run!==generation)return;publish(next);signal();close();return next;}
 function account(profile){const next=profile?.user_id||profile?.id||null;if(next===uid){if(next)void refresh();return;}generation++;request?.abort();pending=null;uid=next;lastRead=0;readFailures=0;clearTimeout(retryTimer);clearTimeout(autoTimer);close();publish(null);if(uid)void refresh(true);}
 const state={refresh,open,disable,verify,subscribe(fn){subscribers.add(fn);fn(data);return()=>subscribers.delete(fn);},account};window[singleton]=state;
 window.addEventListener('mirpanel:account',e=>account(e.detail));window.addEventListener('mirpanel:route-ready',()=>{if(uid)void refresh();});
 window.addEventListener('mirpanel:route-change',()=>{if(location.pathname==='/hesab')close();});
 window.addEventListener('storage',e=>{if(e.key==='mirpanel.marketing.changed'&&uid){lastRead=0;void refresh(true);}if(e.key==='mirpanel.auth.signedOut')account(null);});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&uid)void refresh(true);});
 window.addEventListener('pagehide',()=>{clearTimeout(autoTimer);clearTimeout(retryTimer);request?.abort();});window.addEventListener('pageshow',()=>{if(uid)void refresh(true);});
 account(window.mirpanelAccountProfile);return state;
}
export function mountMarketingPreference(container){
 const controller=initMarketingPreferences(),title=el('h2',null,'E-poçt yenilikləri'),description=el('p',null,'Yeniliklər və hazır stoklar barədə marketinq məktubları.'),status=el('p'),error=el('p'),button=el('button');error.setAttribute('role','alert');status.setAttribute('role','status');button.type='button';container.classList.add('mp-marketing-settings');container.append(title,description,status,button,error);let current,busy=false;
 const unsubscribe=controller.subscribe(value=>{current=value;if(!container.isConnected)return;button.disabled=!value||value.blocked||busy;status.textContent=!value?'Seçim yüklənir…':value.blocked?'Bu ünvana göndəriş bağlıdır.':value.subscribed?'E-poçt yenilikləri aktivdir.':value.emailVerified?'E-poçt yenilikləri söndürülüb.':'Əvvəlcə e-poçtunuzu təsdiqləyin.';button.textContent=value?.subscribed?'Abunəlikdən çıx':value?.emailVerified?'Aktiv et':'E-poçtu təsdiqlə';});
 button.onclick=async()=>{if(busy||!current)return;busy=true;button.disabled=true;error.textContent='';try{if(current.subscribed)await controller.disable();else if(!current.emailVerified)await controller.verify();else controller.open('profile');}catch(e){error.textContent=e.message;}finally{busy=false;button.disabled=!current||current.blocked;}};
 void controller.refresh(true);return unsubscribe;
}
