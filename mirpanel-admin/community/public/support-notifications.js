import {messageCanSound,soundSetting,queueNotice} from '/notification-sounds.js?v=notice-1';
import {supportPushContent} from './support-notice-content.js?v=bd-2';
export function advanceSupportCursor(state,value,{enabled=true}={}){
 const next=String(value||'0');if(!/^\d{1,18}$/.test(next))return false;
 if(!state.ready){state.ready=true;state.last=next;return false;}
 const fresh=BigInt(next)>BigInt(state.last||'0');if(fresh)state.last=next;return fresh&&enabled;
}
export function createSupportNotifier(button,status,testButton,{site=false}={}){
 const cursor={ready:false,last:'0'};let enabled=false,actor='',db,stopped=false,consentAsked=false;
 const claims=new Set(),account=()=>site?'customer':window.MirpanelTeam?.id||'owner';
 function label(){enabled=soundSetting(account(),site?'customer':'admin');button.textContent=enabled?'Bildiriş səsini söndür':'Bildiriş səsini aktiv et';button.setAttribute('aria-pressed',String(enabled));}
 async function claim(key){if(claims.has(key))return false;claims.add(key);try{
  db??=new Promise((resolve,reject)=>{const r=indexedDB.open('mirpanel-support-notifications',1);r.onupgradeneeded=()=>r.result.createObjectStore('played');r.onsuccess=()=>resolve(r.result);r.onerror=r.onblocked=()=>reject(r.error);});
  // A blocked browser store must not hold back later messages.
  const late=new Promise(resolve=>setTimeout(resolve,1500));
  const store=await Promise.race([db,late]);if(!store)return true;
  return await new Promise(resolve=>{late.then(()=>resolve(true));const tx=store.transaction('played','readwrite');tx.objectStore('played').add(true,key);tx.oncomplete=()=>resolve(true);tx.onabort=()=>resolve(false);});
 }catch{return true;}}
 async function consent(){
  if(!('Notification' in window)||Notification.permission!=='default'||consentAsked)return;
  try{if(localStorage.getItem('mirpanel.support.notification-requested'))return;localStorage.setItem('mirpanel.support.notification-requested','1');}catch{}
  consentAsked=true;try{await Notification.requestPermission();}catch{}
 }
 async function notify(event){
  if(!('Notification' in window)||Notification.permission!=='granted'||window.MirpanelTeam?.role==='seller')return;
  if(window.adminPhonePushRegistered&&await window.adminPhonePushRegistered()!==false)return;
  if(stopped)return;
  const {title,body,icon}=supportPushContent({redirected:event.redirect,name:event.notice_name??event.customer,body:event.notice_body??event.body,
   problem:event.problem_report,order_code:event.notice_order_code,mime:event.notice_mime,attachment_id:event.notice_attachment});
  const tag='mirpanel-support-'+event.id;
  const data={supportThread:event.thread_id,panel:window.MirpanelTeam?'team':'admin'};
  const open=()=>{window.focus();window.dispatchEvent(new CustomEvent('mirpanel:open-support-notice',{detail:event.thread_id}));};
  try{const notification=new Notification(title,{body,tag,icon});
   notification.onclick=()=>{open();notification.close();};
  }catch{await navigator.serviceWorker?.getRegistration()?.then(r=>r?.showNotification(title,{body,tag,icon,data,renotify:true})).catch(()=>{});}
 }

 button.type='button';if(!site)button.hidden=true;label();button.onclick=async()=>{
  if(site){const next=!soundSetting(account(),'customer');soundSetting(account(),'customer',next);label();status.textContent=next?'Bildiriş səsi aktivdir.':'Bildiriş səsi söndürülüb.';}
 };
 if(testButton){testButton.type='button';testButton.onclick=()=>queueNotice(site?'customer':'admin');}
 const gesture=()=>{if(!site&&actor)void consent();};
 const syncSetting=e=>{if(e.key?.startsWith('mirpanel.sound.v2:'))label();};window.addEventListener('storage',syncSetting);
 window.addEventListener('pointerdown',gesture,{passive:true});window.addEventListener('keydown',gesture);
 return {async playOrder(){
  if(!site&&!stopped&&soundSetting(account(),'order'))queueNotice('order');
 },get cursor(){return cursor.ready?cursor.last:null;},async update(snapshot){
  if(stopped)return;
  if(status.textContent.startsWith('Bağlantı kəsilib;'))status.textContent=enabled?'Bildiriş səsi aktivdir.':'Bağlantı bərpa olundu. Görünən bildirişlər işləyir.';
  if(actor!==snapshot.actor){actor=snapshot.actor;cursor.ready=false;label();}
  if(!cursor.ready){advanceSupportCursor(cursor,snapshot.event_seq);return;}
  const events=Array.isArray(snapshot.events)?snapshot.events:[{seq:snapshot.event_seq}];
  for(const event of events){if(!advanceSupportCursor(cursor,event.seq))continue;
   if(!messageCanSound(site,event.sender,event.redirect)||!event.id)continue;
   if(!await claim(actor+':'+event.seq)||stopped)continue;
   if(!site)void notify(event);
   if(soundSetting(account(),site?'customer':'admin'))queueNotice(site?'customer':'admin');
  }
 },disconnect(){status.textContent='Bağlantı kəsilib; əvvəlki göstəricilər saxlanır, bərpa gözlənilir.';},stop(){stopped=true;enabled=false;window.removeEventListener('pointerdown',gesture);window.removeEventListener('keydown',gesture);window.removeEventListener('storage',syncSetting);}};
}
