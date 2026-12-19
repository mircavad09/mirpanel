const files={admin:'admin-mesaj',customer:'musteri-mesaj',order:'yeni-sifaris'};
export const messageCanSound=(site,sender,redirect=false)=>site?['staff','bot'].includes(sender):sender==='customer'||redirect&&sender==='system';
export function selectFreshOrders(previous,ids){
 const current=[...new Set(ids)],before=new Set(previous);
 return {fresh:previous===null?[]:current.filter(id=>!before.has(id)),seen:[...new Set([...(previous||[]),...current])].slice(-1000)};
}
const buffers=new Map();let context,source,media,lastMessage=-Infinity,lastOrder=-Infinity,pending,indicator;
const pathFor=kind=>'/sounds/'+files[kind]+'.mp3?v=notice-1';
async function playMedia(kind){
 try{
  media??=new Audio();
  media.volume=.6;media.src=pathFor(kind);
  await media.play();if(indicator)indicator.hidden=true;
 }catch{if(indicator)indicator.hidden=false;}
}
function prepare(){
 try{const Context=window.AudioContext||window.webkitAudioContext;if(!Context)return;
  context??=new Context();
  return context.resume().then(()=>{if(indicator&&context.state==='running')indicator.hidden=true;}).catch(()=>{});
 }catch{}
}
if(typeof window!=='undefined'){
 window.addEventListener('pointerdown',prepare,{passive:true});
 window.addEventListener('click',prepare,{passive:true});
 window.addEventListener('keydown',prepare);
}
export function soundSetting(account,kind,next){
 const key='mirpanel.sound.v2:'+account+':'+kind;
 try{if(next!==undefined)localStorage.setItem(key,next?'on':'off');return localStorage.getItem(key)!=='off';}catch{return next!==false;}
}
async function play(kind){
 if(context?.state!=='running')return playMedia(kind);
 try{
  if(!buffers.has(kind))buffers.set(kind,fetch(pathFor(kind))
   .then(r=>{if(!r.ok)throw Error();return r.arrayBuffer();}).then(b=>context.decodeAudioData(b))
   .catch(()=>{buffers.delete(kind);return null;}));
  const started=Date.now(),buffer=await buffers.get(kind);if(kind==='admin'&&lastOrder>=started-2000)return;
  if(!buffer||context.state!=='running')return playMedia(kind);
  const sample=context.createBufferSource(),gain=context.createGain();gain.gain.value=.6;sample.buffer=buffer;
  sample.connect(gain);gain.connect(context.destination);sample.onended=()=>{sample.disconnect();gain.disconnect();};
  if(kind==='order')try{source?.stop();}catch{}if(kind!=='customer')source=sample;sample.start();
 }catch{}
}
export function queueNotice(kind){
 const now=Date.now();
 if(kind==='order'){clearTimeout(pending);lastOrder=now;void play(kind);return;}
 if(now-lastMessage<2000||kind==='admin'&&now-lastOrder<2000)return;
 lastMessage=now;pending=setTimeout(()=>void play(kind),kind==='admin'?200:0);
}
export function mountOrderSounds(account){
 const host=document.querySelector('.topbar, .mpDrawerHeader');if(!host||document.getElementById('mpSoundMenu'))return;
 const details=document.createElement('details');details.id='mpSoundMenu';
 const summary=document.createElement('summary');summary.textContent='🔔';summary.setAttribute('aria-label','Bildiriş səsləri');details.append(summary);
 for(const [kind,label] of [['admin','Mesaj səsi'],['order','Sifariş səsi']]){
  const row=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.checked=soundSetting(account,kind);
  input.onchange=()=>soundSetting(account,kind,input.checked);row.append(input,label);details.append(row);
 }
 const preview=document.createElement('button');preview.type='button';preview.textContent='Səsi yoxla';preview.onclick=()=>{void prepare();void playMedia('order');};
 indicator=document.createElement('button');indicator.type='button';indicator.hidden=true;indicator.textContent='Səsləri aktivləşdir';indicator.onclick=prepare;
 const badge=document.createElement('span');badge.setAttribute('role','status');badge.hidden=true;details.append(preview);host.append(details,indicator,badge);
 const key='mirpanel.sound.orders.v2:'+account;
 let lastSeen=null;
 window.addEventListener('mirpanel:paid-order-ids',e=>{
  if(!Array.isArray(e.detail))return;
  let previous=lastSeen;try{previous=JSON.parse(localStorage.getItem(key))??lastSeen;}catch{}
  const result=selectFreshOrders(Array.isArray(previous)?previous:null,e.detail);
  lastSeen=result.seen;
  try{localStorage.setItem(key,JSON.stringify(result.seen));}catch{}
  if(!result.fresh.length)return;
  badge.textContent='Yeni sifarişlər var · '+result.fresh.length;badge.hidden=false;
  if(soundSetting(account,'order'))queueNotice('order');
 });
}
