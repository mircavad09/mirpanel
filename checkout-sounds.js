const wav='/sounds/mixkit-christmas-magic-bell-hit-939.wav';
const preference='mirpanel.checkout.sound';
const queue=new Set(),scheduled=new Set(),buffers=new Map();let audio,db,running=false,resumeAt=0,nextStart=0;
export function checkoutSoundEnabled(){try{return window.MirpanelSoundEnabled!==false&&localStorage.getItem(preference)!=='false';}catch{return false;}}
export function setCheckoutSound(enabled){
 try{localStorage.setItem(preference,String(!!enabled));}catch{}
 if(!enabled)mute();
}
function mute(){queue.clear();for(const source of scheduled)try{source.stop();}catch{}scheduled.clear();nextStart=0;}
async function once(key){
 try{
  db??=new Promise((resolve,reject)=>{const open=indexedDB.open('mirpanel-bell-events',1);open.onupgradeneeded=()=>open.result.createObjectStore('played');open.onsuccess=()=>resolve(open.result);open.onerror=()=>reject(open.error);});
  const database=await db;return await new Promise(resolve=>{const tx=database.transaction('played','readwrite');tx.objectStore('played').add(Date.now(),key);tx.oncomplete=()=>resolve(true);tx.onabort=()=>resolve(false);});
 }catch{return false;}
}
function resume(){
 try{const Context=window.AudioContext||window.webkitAudioContext;if(!Context)return;audio??=new Context();
  // A real gesture calls resume synchronously; no gesture is fabricated.
  if(audio.state!=='running')void audio.resume().then(()=>flush()).catch(()=>{});
 }catch{}
}
async function flush(){
 if(running||!queue.size||!checkoutSoundEnabled()||document.hidden||audio?.state!=='running')return;
 running=true;
 try{
  for(const key of queue){
   if(!checkoutSoundEnabled()||document.hidden||audio.state!=='running')break;
   const file=key.startsWith('remove:')?'/sounds/07-sil-ve-legv.wav':wav;
   if(!buffers.has(file))buffers.set(file,fetch(file,{cache:'force-cache'}).then(r=>{if(!r.ok)throw Error();return r.arrayBuffer();}).then(data=>audio.decodeAudioData(data)).catch(()=>null));
   const buffer=await buffers.get(file);if(!buffer){buffers.delete(file);break;}
   queue.delete(key);if(!key.startsWith('preview:')&&!await once(key))continue;
   if(!checkoutSoundEnabled()||document.hidden)break;
   const source=audio.createBufferSource(),gain=audio.createGain();source.buffer=buffer;gain.gain.value=.40;
   source.connect(gain);gain.connect(audio.destination);source.onended=()=>{scheduled.delete(source);source.disconnect();gain.disconnect();};
   const at=Math.max(audio.currentTime,nextStart);scheduled.add(source);source.start(at);nextStart=at+buffer.duration+.08;
  }
 }catch{}finally{running=false;}
}
function gesture(e){if(!e.isTrusted||!checkoutSoundEnabled())return;resume();void flush();}
for(const type of ['pointerup','keydown','click'])window.addEventListener(type,gesture,{capture:true,passive:true});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void flush();});
window.addEventListener('mirpanel:account',e=>{if(e.detail===null)mute();});
window.addEventListener('storage',e=>{if(e.key===preference&&e.newValue==='false')mute();});
export async function playCheckoutSound(kind,id){
 if(!id||!checkoutSoundEnabled())return;
 queue.add(kind+':'+id);if(queue.size>30)queue.delete(queue.values().next().value);
 if(Date.now()-resumeAt>500){resumeAt=Date.now();resume();}
 void flush();
}
