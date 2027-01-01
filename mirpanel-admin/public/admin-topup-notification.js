(() => {
 const soundPath='/10-mirpanel-imzasi.wav',enabledKey='mirpanel.admin.notifications.enabled';
 const member=window.MirpanelTeam,staff=member?.role==='staff';
 if(member&&!staff)return;
 const iphone=/iPhone|iPad|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;
 const installFirst=iphone&&!navigator.standalone&&!matchMedia('(display-mode: standalone)').matches;
 const appleHint='Paylaş → Ana ekrana əlavə et, sonra MirPanel ikonundan daxil olun';
 let supportPreference;
 const pushStateKey='mirpanel.admin.push-state.changed';
 let statusCheck,statusResult,statusUntil=0,statusEpoch=0;
 function invalidatePushStatus(){statusEpoch++;statusUntil=0;statusCheck=null;}
 function publishPushStatus(){invalidatePushStatus();try{localStorage.setItem(pushStateKey,String(Date.now()));}catch{}}
 window.addEventListener('storage',e=>{if(e.key===pushStateKey)invalidatePushStatus();});
 let attachTarget,subscription,device={},switches=[],soundStatus;
 const waiting=new Map(),observed=new Set();
 let baseline=false,audio,sound,database,playing,reading,timer,registration,panel,status,activate,test,disable,enabled=false,authorized=false,gesture=false,stopped=false;
 // Restore the preference before the first ordinary click can arrive.
 let preference;
 try{preference=localStorage.getItem(enabledKey);}catch{}
 enabled=preference==='true'||preference===null&&'Notification' in window&&Notification.permission==='granted';
 const pushFailure=error=>{
  if(['NotAllowedError','NotSupportedError','AbortError','InvalidStateError'].includes(error.name)||/Registration|permission|push service/i.test(error.message||''))
   return 'Brauzer Web Push abunəliyini qəbul etmədi. Saytın bildiriş icazəsini və cihazın fon ayarlarını yoxlayın. Xüsusi səsi açıq admin səhifəsində sınaqdan keçirə bilərsiniz.';
  return error.message||'Bildiriş aktivləşmədi. Yenidən cəhd edin.';
 };
 const supportsPush=()=>isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
 const message=text=>{if(status)status.textContent=text;};
 const audioMessage=text=>{if(soundStatus)soundStatus.textContent=text;};
 function db(){
  database??=new Promise((resolve,reject)=>{
   const r=indexedDB.open('mirpanel-admin-topup-notifications',1);
   r.onupgradeneeded=()=>{for(const name of ['played'])if(!r.result.objectStoreNames.contains(name))r.result.createObjectStore(name);};
   r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
  });return database;
 }
 async function claim(id){
  const store=await db();
  return new Promise(resolve=>{
   const tx=store.transaction('played','readwrite');tx.objectStore('played').add(true,id);
   tx.oncomplete=()=>resolve(true);tx.onabort=()=>resolve(false);
  });
 }
 async function setEnabled(value,persist=true){
  if(value&&stopped)return;
  const store=await db();
  if(value&&stopped)return;
  await new Promise((resolve,reject)=>{
   const tx=store.transaction('played','readwrite');tx.objectStore('played').put(value,'enabled');
   tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
  });
  if(value&&stopped)return;
  enabled=value;if(persist)try{localStorage.setItem(enabledKey,String(value));}catch{}
  if(disable)disable.hidden=!value;
 }
 function prepareAudio(event){
  if(!event?.isTrusted)return;
  gesture=true;
  if(staff||!enabled||stopped)return;
  startAudio();
 }
 function startAudio(){
  if(staff||!enabled||stopped)return;
  const Context=window.AudioContext||window.webkitAudioContext;
  if(!Context){audioMessage('Bu brauzerdə xüsusi səs dəstəklənmir.');return;}
  try{
   if(!audio){
    audio=new Context();
    audio.onstatechange=()=>{if(enabled&&audio.state==='suspended')audioMessage('Xüsusi səs brauzer tərəfindən dayandırılıb. Səhifədə adi klik və ya toxunuş edin.');};
   }
   void audio.resume().then(()=>{if(audio.state==='running')audioMessage('Xüsusi 10-cu səs hazırdır.');return playWaiting();}).catch(()=>audioMessage('Səs üçün səhifədə yenidən klik edin.'));
   sound??=fetch(soundPath).then(r=>{if(!r.ok)throw Error();return r.arrayBuffer();})
    .then(async bytes=>{const buffer=await audio.decodeAudioData(bytes);queueMicrotask(()=>void playWaiting());return buffer;}).catch(()=>{sound=null;audioMessage('10-cu səs yüklənmədi. Yenidən sınaqdan keçirin.');return null;});
  }catch{audioMessage('Brauzer səsi dayandırıb. Səsi sına düyməsinə basın.');}
 }
 async function playWaiting(){
  if(!authorized||stopped||!enabled||!waiting.size||!sound||audio?.state!=='running'||playing)return;
  playing=true;
  try{
   const buffer=await sound;if(!buffer)return;
   for(const [id,added] of waiting){
    if(stopped||!authorized||!enabled||audio.state!=='running')break;
    waiting.delete(id);
    if(Date.now()-added>120000||!await claim(id))continue;
    await new Promise(resolve=>{
     const source=audio.createBufferSource();source.buffer=buffer;source.connect(audio.destination);
     source.onended=()=>{source.disconnect();resolve();};source.start();
    });
   }
  }catch{audioMessage('Səs çalınmadı. Brauzer və cihazın səs ayarlarını yoxlayın.');}
  finally{playing=false;}
 }
 async function api(data){
  const options={credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(15000)};
  if(data){
   const session=await fetch(staff?'/api/team/me':'/api/session',options);
   if(!session.ok)throw Error('Admin hesabınıza yenidən daxil olun.');
   Object.assign(options,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':(await session.json()).csrfToken},body:JSON.stringify(data)});
  }
  const r=await fetch(staff?'/api/team/support-push':'/api/admin/push',options);
  if(!r.ok){const d=await r.json().catch(()=>null);throw Error(d?.error||'Bildiriş xidməti hazır deyil. Yenidən cəhd edin.');}
  return r.json();
 }
 async function worker(){
  registration??=await navigator.serviceWorker.register('/admin-push-worker.js?v=xo-1',{scope:'/'});
  await navigator.serviceWorker.ready;
  return registration;
 }
 // The server owns system alerts even while the device's chat toggle is off
 // or quiet hours apply. Do not treat a failed lookup as an opted-out device.
 window.adminPhonePushRegistered=async()=>{
  if(statusCheck)return statusCheck;
  if(Date.now()<statusUntil)return statusResult;
  const epoch=statusEpoch;
  const lookup=(async()=>{
   try{
    const r=await navigator.serviceWorker?.getRegistration('/');
    const sub=await r?.pushManager.getSubscription();
    const liveSub=sub&&(sub.expirationTime==null||sub.expirationTime>Date.now());
    const state=liveSub?await api({action:'status',endpoint:sub.endpoint}):{active:false};
    if(typeof state.active!=='boolean')return null;
    if(epoch!==statusEpoch)return null;
    statusResult=state.active;
    statusUntil=Math.min(Date.now()+15000,Date.parse(state.expiresAt)||Infinity,sub?.expirationTime??Infinity);
    return statusResult;
   }catch{
    if(epoch===statusEpoch){statusResult=null;statusUntil=Date.now()+15000;}
    return null;
   }
  })();
  statusCheck=lookup;
  try{return await lookup;}finally{if(statusCheck===lookup)statusCheck=null;}
 };
 async function subscribe(publicKey,{restoring=false}={}){
  const r=await worker();
  subscription=await r.pushManager.getSubscription()||await r.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:publicKey});
  device=await api({action:'register',subscription:subscription.toJSON()});
  publishPushStatus();
  if(stopped)return;
  if(!restoring)await setEnabled(true);
  try{localStorage.setItem(enabledKey+'.support.'+supportPreference,String(device.support));}catch{}
  return subscription;
 }
 async function enable(event){
  // Both permission and audio activation begin in the explicit user gesture.
  if(stopped||!enabled){baseline=false;observed.clear();waiting.clear();}
  stopped=false;authorized=true;enabled=true;prepareAudio(event);
  if(!staff&&!timer)timer=setInterval(poll,30000);
  if(!staff)void refresh();
  const permission=supportsPush()?Notification.requestPermission():Promise.resolve('unsupported');
  activate.disabled=true;
  try{
   const result=await permission;
   await setEnabled(true);
   const config=await api();
   supportPreference=config.preferenceKey;
   if(result==='granted'){
    await subscribe(config.publicKey);
    showDevice();
   }else{
    await setEnabled(true);
    message(result==='denied'?'Səs aktivdir. Sistem bildirişi bloklanıb. Brauzerin sayt icazələrində bildirişləri açın.':'Səs aktivdir. Bu brauzerdə Web Push əlçatan deyil.');
   }
  }catch(e){message(pushFailure(e));}
  finally{activate.disabled=false;}
 }
 async function stop(persist=false,explicit=false){
  stopped=true;authorized=false;
  clearInterval(timer);timer=null;enabled=false;waiting.clear();
  await setEnabled(false,persist&&explicit);
  if(supportsPush()){
   const r=await navigator.serviceWorker.getRegistration('/admin-push-worker.js');
   const s=await r?.pushManager.getSubscription();
   if(s&&explicit)await s.unsubscribe();
   for(const n of await r?.getNotifications()||[])n.close();
  }
  await audio?.suspend();
  message('Bu brauzerin bildirişləri və səsi dayandırılıb.');
 }
 window.stopAdminTopupNotifications=stop;
 async function turnOff(){
  if(supportsPush()){
   const r=await navigator.serviceWorker.getRegistration('/admin-push-worker.js');
   const s=await r?.pushManager.getSubscription();
   if(s)await api({action:'disable',endpoint:s.endpoint});
  }
  if(supportPreference)try{localStorage.setItem(enabledKey+'.support.'+supportPreference,'false');}catch{}
  publishPushStatus();
  await stop(true,true);
  subscription=null;device={};showDevice();
 }
 async function refresh(){
  if(stopped||staff)return;
  if(reading)return reading;
  reading=(async()=>{
   try{
    const r=await fetch('/api/admin/community/shop?only=topup-count',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(15000)});
    if(r.status===401||r.status===403){pause();return;}
    if(!r.ok)throw Error();
    const {pending,ids,recentIds}=await r.json();
    if(stopped)return;
    if(!Number.isSafeInteger(pending)||pending<0)throw Error();
    if(Array.isArray(ids)){
     for(const id of ids){if(typeof id!=='string'||observed.has(id))continue;observed.add(id);if(baseline&&enabled&&(!recentIds||recentIds.includes(id)))waiting.set(id,Date.now());}
     if(!baseline)await Promise.all(ids.filter(id=>typeof id==='string').map(claim));
     baseline=true;void playWaiting();
    }
    window.dispatchEvent(new CustomEvent('admin-topup-count',{detail:pending}));
   }catch{window.dispatchEvent(new CustomEvent('admin-topup-count',{detail:false}));}
   finally{reading=null;}
  })();return reading;
 }
 function pause(){
  stopped=true;authorized=false;clearInterval(timer);timer=null;waiting.clear();void audio?.suspend().catch(()=>{});
 }
 function showDevice(){
  if(!status)return;
  message(installFirst?appleHint:supportsPush()&&Notification.permission==='denied'?
   (iphone?'iPhone ayarlarında bloklanıb':'Brauzer ayarlarında bloklanıb'):device.active&&(device.support||device.topup)?
   (matchMedia('(pointer: coarse)').matches?'Bu telefonda açıqdır':'Bu kompüterdə açıqdır'):'Bağlıdır');
  status.dataset.active=String(device.active&&!!(device.support||device.topup));
  let wanted=false;
  try{wanted=!!supportPreference&&localStorage.getItem(enabledKey+'.support.'+supportPreference)==='true';}catch{}
  panel.querySelector('.ps-push-restore-warning').hidden=!wanted||(device.active&&device.support);
  activate.hidden=installFirst||!!device.active;
  disable.hidden=!device.active;
  for(const [key,control] of switches){control.disabled=!device.active;control.setAttribute('aria-checked',String(!!device[key]));}
  panel.querySelector('.ps-push-test').disabled=!device.active;
 }
 window.mountAdminPhonePush=host=>{attachTarget=host;if(panel)host.append(panel);};
 async function settings(){
  let config;try{config=await api();}catch{return;}
  if(stopped)return;
  supportPreference=config.preferenceKey;
  authorized=true;
  panel=document.createElement('details');panel.className='ps-push-settings';
  const title=document.createElement('summary');title.setAttribute('aria-label','Telefon bildirişləri');
  title.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 5-2 6-2 8h16c0-2-2-3-2-8M10 19a2 2 0 0 0 4 0"/></svg>';
  const warning=document.createElement('span');warning.className='ps-push-restore-warning';warning.hidden=true;
  warning.textContent='Bildirişlər sönülüdür · Yandır';
  title.append(warning);
  const box=document.createElement('div'),note=document.createElement('p');soundStatus=note;
  box.className='ps-push-popover';
  const heading=document.createElement('strong');heading.textContent='Telefon bildirişləri';
  activate=document.createElement('button');activate.type='button';activate.className='btn';activate.textContent='Bildirişləri aç';activate.onclick=enable;
  test=document.createElement('button');test.type='button';test.className='btn';test.textContent='10-cu səsi sına';
  test.onclick=async event=>{
   if(!enabled)await setEnabled(true);
   prepareAudio(event);
   try{const buffer=await sound;if(!buffer)return;const source=audio.createBufferSource();source.buffer=buffer;source.connect(audio.destination);source.onended=()=>source.disconnect();source.start();audioMessage('10-cu MirPanel səsi çalınır.');}catch{audioMessage('Səs çalınmadı. Brauzerin səs icazəsini yoxlayın.');}
  };
  disable=document.createElement('button');disable.type='button';disable.className='btn';disable.textContent='Bu brauzerdə dayandır';disable.onclick=()=>void turnOff().catch(e=>message(e.message));
  status=document.createElement('p');status.setAttribute('role','status');
  status.className='ps-push-status';
  note.textContent='Xüsusi səs açıq admin səhifəsində, ilk klikdən sonra işləyir.';
  box.append(heading,status);
  const rows=[
   ['support','Müştəri mesajları','Canlı dəstəyə yazanda','M4 5h16v11H9l-5 4z'],
   ...(!staff?[['topup','Balans müraciətləri','Müştəri qəbz göndərəndə','M3 6h18v12H3zM3 10h18']]:[]),
   ['quiet','Gecə səssiz','00:00 – 10:00 bildiriş gəlmir','M20 14A8 8 0 1 1 10 4a6.5 6.5 0 0 0 10 10z']
  ];
  for(const [key,label,description,path] of rows){
   const row=document.createElement('div');row.className='ps-push-row';
   row.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg>';
   const copy=document.createElement('div'),name=document.createElement('b'),hint=document.createElement('small'),toggle=document.createElement('button');
   name.textContent=label;hint.textContent=description;copy.append(name,hint);
   toggle.className='ps-push-switch';toggle.type='button';toggle.setAttribute('role','switch');toggle.setAttribute('aria-label',label);
   switches.push([key,toggle]);row.append(copy,toggle);box.append(row);
   toggle.onclick=async()=>{toggle.disabled=true;try{device=await api({action:'settings',endpoint:subscription.endpoint,[key]:!device[key]});if(key==='support')try{localStorage.setItem(enabledKey+'.support.'+supportPreference,String(device.support));}catch{}showDevice();}
    catch(error){message(error.message);toggle.disabled=false;}};
  }
  const ping=document.createElement('button');ping.className='ps-push-test';ping.type='button';ping.textContent='Sınaq bildirişi göndər';
  ping.onclick=async()=>{ping.disabled=true;try{await api({action:'test',endpoint:subscription.endpoint});message('Sınaq bildirişi göndərildi.');}
   catch(error){message(error.message);}finally{ping.disabled=false;}};
  box.append(activate,ping,disable);if(!staff)box.append(test,note);panel.append(title,box);
  if(!document.querySelector('link[data-phone-push]')){
   const css=document.createElement('link');css.rel='stylesheet';css.href='/admin-phone-push.css?v=dp-1-2';css.dataset.phonePush='';document.head.append(css);
  }
  (attachTarget||document.querySelector('.topbar')||document.querySelector('main')||document.body).append(panel);
  document.addEventListener('click',e=>{if(panel.open&&!panel.contains(e.target))panel.open=false;});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&panel.open){panel.open=false;title.focus();}});
  showDevice();
  try{
   const store=await db();
   const saved=await new Promise(resolve=>{const r=store.transaction('played').objectStore('played').get('enabled');r.onsuccess=()=>resolve(r.result);r.onerror=()=>resolve(undefined);});
   if(preference==null&&typeof saved==='boolean')enabled=saved;
  }catch{}
  if(stopped)return;
  if(enabled){await setEnabled(true);if(gesture)startAudio();}
  void refresh();
  if(!installFirst&&supportsPush()&&Notification.permission==='granted'){
   try{
    const r=await worker();subscription=await r.pushManager.getSubscription();
    if(subscription)device=await api({action:'refresh',endpoint:subscription.endpoint});
    if(device.active&&supportPreference)try{localStorage.setItem(enabledKey+'.support.'+supportPreference,String(device.support));}catch{}
    let restore=false;try{restore=localStorage.getItem(enabledKey+'.support.'+supportPreference)==='true';}catch{}
    if(supportPreference&&!device.active&&restore&&!stopped&&authorized)await subscribe(config.publicKey,{restoring:true});
   }catch(e){message(pushFailure(e));}
  }
  showDevice();
 }
 let configuring=false;
 async function loadSettings(){
  if(configuring||authorized||stopped)return;
  configuring=true;
  try{await settings();}catch(e){message(pushFailure(e));}finally{configuring=false;}
 }
 function poll(){if(!authorized)void loadSettings();else void refresh();window.dispatchEvent(new Event('admin-topup-poll'));}
 window.refreshAdminTopups=refresh;
 for(const name of ['pointerup','click','keydown'])window.addEventListener(name,prepareAudio,{capture:true,passive:true});
 navigator.serviceWorker?.addEventListener('message',event=>{
  if(event.data?.type==='mirpanel-topup'&&/^[a-f0-9-]{36}$/i.test(event.data.id||'')&&authorized&&!stopped&&enabled){waiting.set(event.data.id,Date.now());void playWaiting();void refresh();}
 });
 window.addEventListener('storage',event=>{if(event.key===enabledKey){enabled=event.newValue==='true';if(!enabled){waiting.clear();void audio?.suspend();}else if(authorized){stopped=false;if(gesture)startAudio();void refresh();}}});
 window.addEventListener('mirpanel:session-expired',pause);
 if(!staff)document.addEventListener('visibilitychange',poll);
 window.addEventListener('admin-topup-changed',refresh);
 window.addEventListener('pagehide',()=>clearInterval(timer));
 window.addEventListener('pageshow',event=>{if(!staff&&event.persisted&&!stopped){timer=setInterval(poll,30000);poll();}});
 if(!staff)timer=setInterval(poll,30000);
 void loadSettings();
 // The first authenticated settings response starts polling without an activation click.
})();
