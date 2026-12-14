import {checkoutSoundEnabled,setCheckoutSound,playCheckoutSound} from '/checkout-sounds.js?v=bell-939-1';
export function advanceSupportCursor(state,value,{enabled=true}={}){
 const next=String(value||'0');if(!/^\d{1,18}$/.test(next))return false;
 if(!state.ready){state.ready=true;state.last=next;return false;}
 const fresh=BigInt(next)>BigInt(state.last||'0');if(fresh)state.last=next;return fresh&&enabled;
}
export function createSupportNotifier(button,status,testButton,{site=false}={}){
 const cursor={ready:false,last:'0'};let enabled=false,audio,actor='',db,stopped=false,lastToneAt=-Infinity,consentAsked=false;
 const claims=new Set(),preference=()=> 'mirpanel.support.sound:'+actor;
 const soundKey=()=>site?preference():'mirpanel.support.panel-sound';
 const stored=()=>{try{return (localStorage.getItem(soundKey())??localStorage.getItem(preference()))==='on';}catch{return false;}};
 function label(){if(site)enabled=checkoutSoundEnabled();button.textContent=enabled?'Bildiriş səsini söndür':'Bildiriş səsini aktiv et';button.setAttribute('aria-pressed',String(enabled));}
 async function claim(key){if(claims.has(key))return false;claims.add(key);try{
  db??=new Promise((resolve,reject)=>{const r=indexedDB.open('mirpanel-support-notifications',1);r.onupgradeneeded=()=>r.result.createObjectStore('played');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  const store=await db;return await new Promise(resolve=>{const tx=store.transaction('played','readwrite');tx.objectStore('played').add(true,key);tx.oncomplete=()=>resolve(true);tx.onabort=()=>resolve(false);});
 }catch{status.textContent='Tablararası səs qorunması açılmadı. Görünən bildirişlər işləyir.';return false;}}
 async function unlock(){try{const Context=window.AudioContext||window.webkitAudioContext;if(!Context)throw Error();audio??=new Context();await audio.resume();if(audio.state!=='running')throw Error();return true;}catch{status.textContent='Brauzer səsi bloklayıb. Bildiriş səsini aktiv et düyməsinə toxunun. Görünən bildirişlər işləyir.';return false;}}
 const staffEnabled=()=>window.MirpanelTeam?window.MirpanelTeamPreferences?.value?.sound_chat===true:stored();
 async function consent(){
  if(!('Notification' in window)||Notification.permission!=='default'||consentAsked)return;
  try{if(localStorage.getItem('mirpanel.support.notification-requested'))return;localStorage.setItem('mirpanel.support.notification-requested','1');}catch{}
  consentAsked=true;try{await Notification.requestPermission();}catch{}
 }
 function ding(){
  if(!audio||audio.state!=='running')return false;
  const start=audio.currentTime,volume=audio.createGain();volume.gain.value=.6;volume.connect(audio.destination);
  for(const [i,hz] of [784,1047].entries()){
   const at=start+i*.13,gain=audio.createGain(),tone=audio.createOscillator();
   gain.gain.setValueAtTime(.0001,at);gain.gain.exponentialRampToValueAtTime(.17,at+.013);gain.gain.exponentialRampToValueAtTime(.0001,at+.21);
   tone.frequency.value=hz;tone.connect(gain);gain.connect(volume);tone.start(at);tone.stop(at+.22);
   tone.onended=()=>{tone.disconnect();gain.disconnect();if(i===1)volume.disconnect();};
  }
  return true;
 }
 function notify(event){
  if(!('Notification' in window)||Notification.permission!=='granted')return;
  const title=window.MirpanelTeamI18n?.t?.('chat.newMessage')||'Yeni mesaj';
  const body=(event.customer||'')+': '+Array.from(event.body||'').slice(0,60).join('');
  try{const notification=new Notification(title,{body,tag:'support:'+event.id});
   notification.onclick=()=>{window.focus();notification.close();};
  }catch{void navigator.serviceWorker?.getRegistration()?.then(r=>r?.showNotification(title,{body,tag:'support:'+event.id})).catch(()=>{});}
 }

 button.type='button';if(!site&&window.MirpanelTeam)button.hidden=true;label();button.onclick=async()=>{
  if(site){const next=!checkoutSoundEnabled();setCheckoutSound(next);label();status.textContent=next?'Bildiriş səsi aktivdir.':'Bildiriş səsi söndürülüb.';return;}
  if(enabled){enabled=false;try{localStorage.setItem(soundKey(),'off');}catch{}label();status.textContent='Canlı dəstək səsi söndürülüb.';return;}
  void consent();if(!await unlock())return;enabled=true;try{localStorage.setItem(soundKey(),'on');}catch{}label();status.textContent='Bildiriş səsi aktivdir.';
 };
 if(testButton){testButton.type='button';testButton.onclick=async()=>{if(site){if(checkoutSoundEnabled())void playCheckoutSound('preview',crypto.randomUUID());else status.textContent='Səsi sınaqdan keçirmək üçün əvvəlcə aktiv edin.';return;}if(await unlock()){ding();status.textContent='Sınaq səsi çalındı. Mesaj bildirişi seçimi dəyişməyib.';}};}
 const gesture=event=>{if(site||event.target===button||event.target===testButton)return;if(actor&&staffEnabled()){void consent();if(audio?.state!=='running')void unlock().then(ok=>{if(ok&&!stopped){enabled=true;label();}});}};
 const syncSetting=e=>{if(site&&e.key==='mirpanel.checkout.sound')label();};window.addEventListener('storage',syncSetting);document.addEventListener('mirpanel:team-preferences',prefChanged);
 function prefChanged(){if(!site){enabled=staffEnabled();label();}}
 window.addEventListener('pointerdown',gesture,{passive:true});window.addEventListener('keydown',gesture);
 return {async playOrder(){
  if(stopped||document.hidden||!enabled&&!stored())return;
  if(audio?.state==='running')return ding();
  const unlocked=await Promise.race([unlock(),new Promise(resolve=>setTimeout(()=>resolve(false),600))]);
  if(unlocked&&!stopped&&!document.hidden)ding();
 },get cursor(){return cursor.ready?cursor.last:null;},async update(snapshot){
  if(stopped)return;
  if(status.textContent.startsWith('Bağlantı kəsilib;'))status.textContent=enabled?'Bildiriş səsi aktivdir.':'Bağlantı bərpa olundu. Görünən bildirişlər işləyir.';
  if(actor!==snapshot.actor){const known=!!actor;actor=snapshot.actor;cursor.ready=false;if(site){try{if(localStorage.getItem('mirpanel.checkout.sound')===null&&localStorage.getItem(preference())==='off')setCheckoutSound(false);}catch{}}else if(known)enabled=false;else if(enabled)try{localStorage.setItem(soundKey(),'on');}catch{}label();if(!site&&stored()&&!enabled)status.textContent='Səs seçiminiz yadda saxlanıb. Aktivləşdirmək üçün panelə bir dəfə toxunun.';}
  if(!cursor.ready){advanceSupportCursor(cursor,snapshot.event_seq);return;}
  const events=Array.isArray(snapshot.events)?snapshot.events:[{seq:snapshot.event_seq}];
  for(const event of events){if(!advanceSupportCursor(cursor,event.seq))continue;
   if(site){void playCheckoutSound('operator',actor+':'+event.seq);continue;}
   if(!staffEnabled()||event.sender&&event.sender!=='customer'||!event.id)continue;
   if(!await claim(actor+':'+event.seq)||stopped||!staffEnabled())continue;
   notify(event);
   const now=performance.now();
   if(now-lastToneAt>=2000&&ding())lastToneAt=now;
  }
 },disconnect(){status.textContent='Bağlantı kəsilib; əvvəlki göstəricilər saxlanır, bərpa gözlənilir.';},stop(){stopped=true;enabled=false;window.removeEventListener('pointerdown',gesture);window.removeEventListener('keydown',gesture);window.removeEventListener('storage',syncSetting);document.removeEventListener('mirpanel:team-preferences',prefChanged);void audio?.close();}};
}
