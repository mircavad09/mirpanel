// Team panels v2 in the admin shell (team members and the owner):
// profile settings, "Problem bildir" + info-request badges on order cards, Təhvil dialog filled with the
// customer's updated details, and quick-reply templates above the live-support composer.
// Everything goes through /api/team/*; the server decides who may do what.
(()=>{
 if(window.MirpanelTeamV2)return;
 const team=window.MirpanelTeam||null,i18n=window.MirpanelTeamI18n;
 const lang=()=>team&&i18n?i18n.lang():'az';
 const statusText=labels=>lang()==='az'?labels?.az||'':labels?.[lang()]||labels?.en||'';
 const orderDay=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',day:'numeric',month:'numeric'});
 const monthsAZ=['yanvar','fevral','mart','aprel','may','iyun','iyul','avqust','sentyabr','oktyabr','noyabr','dekabr'];
 const orderDate=value=>{const p=Object.fromEntries(orderDay.formatToParts(new Date(value)).map(x=>[x.type,x.value]));return Number(p.day)+' '+monthsAZ[Number(p.month)-1];};
 const AZ={'problem.open':'Problem bildir','problem.title':'Problem bildir','problem.hint':'Sifariş ləğv olunmur və pul qaytarılmır. Müştəriyə bildiriş gedir, status “Müştəridən geri dönüş gözlənilir” olur.','problem.reason':'Səbəb','problem.note':'Qeyd','problem.submit':'Bildir','problem.sent':'Müştəriyə bildiriş göndərildi','problem.sending':'Göndərilir…','problem.duplicate':'Bildiriş artıq göndərilib — müştərinin cavabı gözlənilir.','problem.noCustomer':'Status dəyişdi, amma sifariş müştəri hesabına bağlı deyil — bildiriş getmədi.','problem.customerUpdated':'Müştəri məlumatı yenilədi','problem.deliveryLocked':'Müştəri cavab verənə qədər təhvil bağlıdır.','common.cancel':'Ləğv et','common.close':'Bağla','common.error':'Əməliyyat alınmadı.','status.updatedBadge':'Müştəri məlumatı yenilədi','support.templates':'Hazır mesajlar'};
 AZ['settings.nav']='Tənzimləmələr';AZ['brand.staff']='İşçi';AZ['brand.seller']='Satıcı';AZ['brand.admin']='Admin';AZ['settings.email']='E-poçt';AZ['settings.title']=AZ['settings.title']||'Profil tənzimləmələri';
 const EN={'brand.staff':'Staff','brand.seller':'Seller','brand.admin':'Admin','settings.email':'E-mail'};
 const t=k=>window.MirpanelTeamI18n?.t(k,lang())??AZ[k]??EN[k]??'Translation unavailable';
 AZ['actor.reported']='Bildirdi';
 AZ['seller.orders.problemAgain']='Yenidən problem bildir';
 const el=(tag,attrs={},...kids)=>{const e=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(k==='on')for(const [ev,fn] of Object.entries(v))e.addEventListener(ev,fn);else if(v===true)e.setAttribute(k,'');else if(v!=null&&v!==false)e.setAttribute(k,v);}for(const k of kids.flat())e.append(k?.nodeType?k:String(k??''));return e;};
 let csrfCache=team?.csrfToken||'';
 if(team)document.addEventListener('mirpanel:team-session-renewed',()=>{csrfCache=team.csrfToken;});
 async function csrf(fresh=false){if(csrfCache&&!fresh)return csrfCache;const r=await fetch(team?'/api/team/me':'/api/session',{credentials:'same-origin',cache:'no-store'});const d=await r.json().catch(()=>({}));csrfCache=d.csrfToken||'';if(team)team.csrfToken=csrfCache;return csrfCache;}
 async function api(path,{method='GET',body,raw,media,identityRequest,image=false,signal}={},retried=false){
  const headers={};if(method!=='GET'){headers['X-CSRF-Token']=await csrf(retried);if(!raw)headers['Content-Type']='application/json';else headers['Content-Type']='application/octet-stream';}
  if(media)headers['Content-Type']=media;
  if(identityRequest)headers['X-Identity-Request']=identityRequest;
  const endpoint=team?path:path.replace(/^\/api\/team\//,'/api/admin/team/');
  const r=await fetch(endpoint,{method,credentials:'same-origin',cache:'no-store',headers,signal,body:raw||(body===undefined?undefined:JSON.stringify(body))});
  // The session cookie may have been re-issued (another tab signed in): refresh the token once.
  if(r.status===403&&method!=='GET'&&!retried)return api(path,{method,body,raw,media,identityRequest,image,signal},true);
  if(r.ok&&image){
   if(r.headers.get('content-type')!=='image/webp')throw Object.assign(Error('Image unavailable'),{code:'IDENTITY_UNAVAILABLE'});
   return r.blob();
  }
  const d=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(Error((team&&i18n?.error(d.error,r.status,d.code))||d.error||t('common.error')),{status:r.status,code:d.code});return d;
 }
 const toast=(msg,kind='')=>{const n=el('div',{class:'teamToast'+(kind?' is-'+kind:''),role:kind==='error'?'alert':'status'},msg);document.body.append(n);setTimeout(()=>n.remove(),kind==='error'?6000:4000);};
 if(team?.identityReminder){
  const key='mirpanel.identity-reminder:'+team.id+':'+team.identityReminder;
  try{if(!sessionStorage.getItem(key)){sessionStorage.setItem(key,'1');toast(team.role==='seller'?'Submit your ID card in Settings.':'Şəxsiyyət vəsiqənizi Tənzimləmələr bölməsindən göndərin.');}}catch{}
 }
 const dialog=(title,...body)=>{const d=el('dialog',{class:'teamDialog'});d.append(el('h2',{},title),...body);document.body.append(d);d.addEventListener('close',()=>d.remove());d.showModal();return d;};
 if(!team){
  window.MirpanelTeamPreferences={value:null,apply(value){this.value=value;document.dispatchEvent(new Event('mirpanel:team-preferences'));},
   async load(){try{this.apply(await api('/api/team/settings'));return this.value;}catch{}},
   async sound(kind){if((await this.load())?.['sound_'+kind]===true){try{await new Audio('/10-mirpanel-imzasi.wav').play();}catch{}}}};
  void window.MirpanelTeamPreferences.load();
 }

 // Profile settings: team members and the owner (name + photo shown to customers in live support).
 // Profile photo: longest side 256 px (PNG) before upload; the server re-encodes it as well.
 async function small256(f){const url=URL.createObjectURL(f);try{const img=new Image();img.src=url;await img.decode();const k=Math.min(1,256/Math.max(img.naturalWidth,img.naturalHeight)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(img.naturalWidth*k));c.height=Math.max(1,Math.round(img.naturalHeight*k));c.getContext('2d').drawImage(img,0,0,c.width,c.height);const b=await new Promise(r=>c.toBlob(r,'image/png'));return await b.arrayBuffer();}finally{URL.revokeObjectURL(url);}}
 // Sidebar header: own photo (or initials) instead of "M", and "Name · role" under Mirpanel.
 let brandBusy=false;
 async function paintBrand(force=false){
  const box=document.querySelector('#adminSidebar .sidebarBrand');if(!box||brandBusy||(!force&&box.dataset.brand))return;brandBusy=true;
  try{
   // The photo key comes from the server (window.MirpanelTeam has no account id).
   const p=await api('/api/team/profile'),key=p.key||(team?team.id:'owner');box.dataset.brand='1';
   window.MirpanelMenuProfile={...p,key};
   document.dispatchEvent(new CustomEvent('mirpanel:menu-profile',{detail:window.MirpanelMenuProfile}));
   const av=el('span',{class:'brandAvatar','data-brand-avatar':''}),wrap=el('span',{class:'brandAvatarWrap','data-brand-wrap':''});
   if(p.hasAvatar){const img=el('img',{src:'/api/team/avatar/'+key+'?v='+p.avatarVersion,alt:''});img.onerror=()=>{img.remove();av.textContent=p.initials||'M';};av.append(img);}else av.textContent=p.initials||'M';
   wrap.append(av,el('span',{class:'brandOnline','aria-hidden':'true'}));
   box.querySelector('.brandMark,[data-brand-wrap]')?.replaceWith(wrap);
   const role=!team?t('brand.admin'):team.role==='seller'?t('brand.seller'):t('brand.staff');
   if(!team)for(const title of document.querySelectorAll('.desktopAdminName,.mobileAdminName'))title.textContent=(p.displayName||'MirPanel')+' · '+role;
   const sub=box.querySelector('strong')?.nextElementSibling;if(sub){sub.dataset.teamNoTranslate='';sub.classList.add('brandUser');sub.title=(p.displayName||(team?team.login:'MirPanel'))+' · '+role;sub.textContent=(p.displayName||(team?team.login:'MirPanel'))+' · '+role;}
  }catch{}finally{brandBusy=false;}
 }
 const settingsHash='#team-settings';
 let settingsClose=null,settingsTurn=0;
 function settingsHighlight(active){
  const button=document.querySelector('.teamSettingsNav');
  if(!button)return;
  if(active)for(const other of document.querySelectorAll('#adminSidebar .navBtn.active:not(.teamSettingsNav)')){
   other.classList.remove('active');
   other.removeAttribute('aria-current');
  }
  button.classList.toggle('active',active);
  if(active)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
 }
 function goBackFromSettings(){
  if(history.state?.mirpanelSettingsPrevious){history.back();return;}
  location.hash=document.querySelector('#adminSidebar .navBtn[data-view]')?.dataset.view||'dashboard';
 }
 async function syncSettings(tab){
  const turn=++settingsTurn,active=location.hash===settingsHash;
  settingsHighlight(active);
  if(!active){const close=settingsClose;settingsClose=null;close?.();return;}
  if(settingsClose)return;
  try{
   const module=await import('/team-settings-page.js?v=vq-1');
   if(turn!==settingsTurn||location.hash!==settingsHash)return;
   settingsClose=module.openTeamSettings({api,profile:(host,unused,role)=>openProfile(host,role,module.profilePhotoIcon),
    tab,toast,token:window.MirpanelTeamVerificationToken,onClose:goBackFromSettings,ownerSecurity:team?null:ownerProductMessages});
  }catch{toast(t('common.error'),'error');}
 }
 function openSettings(tab){
  if(location.hash!==settingsHash)history.pushState({...history.state,mirpanelSettingsPrevious:location.hash||'#dashboard'},'',settingsHash);
  return syncSettings(typeof tab==='string'?tab:undefined);
 }
 addEventListener('popstate',()=>void syncSettings());
 addEventListener('hashchange',()=>void syncSettings());
 addEventListener('admin-community-view',()=>queueMicrotask(()=>{if(location.hash!==settingsHash&&settingsClose)void syncSettings();}));
 function ownerProductMessages(){
   const config=el('details',{},el('summary',{},'Şifrə yanlışdır · Məhsul mesajları'));
   const rows=el('div',{}),status=el('p',{role:'status'});config.append(rows,status);
   const draw=async()=>{
    rows.replaceChildren();
    const {links}=await api('/api/team/reset-links');
    for(const entry of [...links,{}]){
     const product=el('input',{placeholder:'Məhsul',maxlength:80}),url=el('input',{type:'url',placeholder:'https://…'}),notice=el('textarea',{placeholder:'Qeyd',maxlength:500,rows:4});
     product.value=entry.product||'';url.value=entry.url||'';notice.value=entry.notice_text||'';
     if(entry.product==='spotify'&&!notice.value){
      notice.value='Daxil etdiyiniz şifrə yanlışdır. Zəhmət olmasa, aşağıdakı linkə keçid edərək şifrənizi sıfırlayın:\n🔗 https://accounts.spotify.com/en/password-reset';
     }
     const save=el('button',{type:'button',class:'btn'},'Mesajı saxla');
     save.onclick=async()=>{save.disabled=true;try{
      await api('/api/team/reset-links'+(entry.id?'/'+encodeURIComponent(entry.id):''),{method:entry.id?'PATCH':'POST',body:{product:product.value,url:url.value,notice:notice.value||null}});
      status.textContent='Mesaj saxlanıldı.';await draw();
     }catch(e){status.textContent=e.message;}finally{save.disabled=false;}};
     rows.append(el('div',{},el('label',{},'Məhsul',product),el('label',{},'Şifrə sıfırlama linki',url),el('label',{},'Müştəriyə göndərilən mətn',notice),save));
    }
   };
   config.addEventListener('toggle',()=>{if(config.open&&!rows.childElementCount)void draw().catch(e=>status.textContent=e.message);});
   return config;
 }
 async function openProfile(host,roleLabel,photoIcon){
  const panelLang=team?.role==='seller'?'en':'az',label=key=>i18n.t(key,panelLang),en=panelLang==='en';
  let p;try{p=await api('/api/team/profile');}catch(e){toast(e.message,'error');return;}const avatarKey=p.key||(team?team.id:'owner');
  const first=el('input',{name:'firstName',maxlength:40,autocomplete:'given-name'}),last=el('input',{name:'lastName',maxlength:40,autocomplete:'family-name'});first.value=p.firstName;last.value=p.lastName;
  const photo=el('span',{class:'teamAvatar teamAvatarLarge'});const paint=x=>{photo.replaceChildren(x.hasAvatar?el('img',{src:'/api/team/avatar/'+avatarKey+'?v='+x.avatarVersion,alt:''}):x.initials);};paint(p);
  const email=el('input',{name:'email',readonly:'',type:team?'text':'email'});email.value=team?(team.login||''):(p.email||'');email.readOnly=true;
  const photoTypes=['image/jpeg','image/png','image/webp'];
  const file=el('input',{type:'file',accept:photoTypes.join(','),name:'avatar',hidden:''}),error=el('p',{class:'formError',role:'alert'});
  const save=el('button',{class:'btn primary',type:'submit'},label('settings.save'));
  const name=el('strong',{},p.displayName||[p.firstName,p.lastName].filter(Boolean).join(' ')||team?.login||'Admin');
  const changePhoto=el('button',{type:'button',class:'teamSettingsPhotoLink','aria-label':label('settings.avatar'),title:label('settings.avatarHint')},photoIcon());
  changePhoto.onclick=()=>file.click();
  const form=el('form',{class:'teamSettingsForm'},
   el('div',{class:'teamSettingsProfileHeader'},el('div',{class:'teamSettingsAvatarHolder'},photo,changePhoto),el('div',{},name,el('div',{class:'teamSettingsRole'},roleLabel))),
   file,el('div',{class:'teamSettingsSplit'},el('label',{},en?'First name':'Ad',first),el('label',{},label('settings.lastName'),last)),
   el('div',{class:'teamSettingsLogin'},el('label',{},team?(en?'Login':'Giriş adı'):label('settings.email'),email),save),error);
  if(!host.isConnected)return;
  host.replaceChildren(form);
  file.onchange=async()=>{error.textContent='';const f=file.files[0];if(!f)return;
   if(f.size>2*1024*1024){error.textContent=label('settings.tooLarge');file.value='';return;}
   if(!photoTypes.includes(f.type)){error.textContent=label('settings.badType');file.value='';return;}
   try{const x=await api('/api/team/avatar',{method:'POST',raw:await small256(f)});paint(x);if(team)team.profile=x;void paintBrand(true);toast(label('settings.uploaded'));}catch(e){error.textContent=e.message;}finally{file.value='';}};
  form.onsubmit=async e=>{e.preventDefault();error.textContent='';save.disabled=true;try{const x=await api('/api/team/profile',{method:'POST',body:{firstName:first.value,lastName:last.value}});if(team)team.profile=x;name.textContent=x.displayName||[first.value,last.value].filter(Boolean).join(' ')||team?.login||'Admin';void paintBrand(true);toast(label('settings.saved'));}catch(err){error.textContent=err.message;}finally{save.disabled=false;}};
 }

 // Order cards: info-request state badge and "Problem bildir".
 let states={},actors={},loadingIds='';
 const cards=()=>[...document.querySelectorAll('[data-payment-order-id]')];
 async function refreshStates(){
  const ids=[...new Set(cards().map(c=>c.dataset.paymentOrderId).filter(Boolean))].slice(0,60),key=ids.join(',');
  if(!ids.length||key===loadingIds)return paintCards();loadingIds=key;
  try{const d=await api('/api/team/info-requests?ids='+encodeURIComponent(key));if(key!==loadingIds)return;const next=d.requests||{};
   // Panel notice when a customer sent new details since the last check.
   for(const [id,x] of Object.entries(next))if(x.reason!=='password'&&x.customerUpdated&&states[id]&&!states[id].customerUpdated)toast(t('problem.customerUpdated')+' · №'+(document.querySelector('[data-payment-order-id="'+CSS.escape(id)+'"] .paymentOrderCardNumber')?.textContent?.replace(/\D+/g,'')||''),'ok');
   states=next;}catch{}
  // Who completed / reported (team_audit_log; owner = "Admin").
  try{const next=(await api('/api/team/order-actors?ids='+encodeURIComponent(key))).actors||{};if(key!==loadingIds)return;actors=next;}catch{}
  paintCards();
 }
 const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const stamp=at=>orderDate(at)+', '+clock.format(new Date(at));
 const claimLabels={received:'Sifariş gəldi','priority-ended':'5 dəqiqəlik üstünlük bitdi',take:'götürdü',password:'şifrə səhvdir',reply:'müştəri cavab verdi',expire:'vaxt bitdi',wait:'müştərinin vaxtı hələ bitməyib:',returned:'vaxtı çatdı, sifariş satıcılara qayıtdı',pass:'ötürdü',free:'pulsuz plan çıxır, ötürdü',deliver:'təhvil verdi','deliver-unit':'bir ədəd təhvil verdi'};
 function paintSteps(host,{claim,reportedBy,record,state}){
  const problems=record?.history||(state?.createdAt?[state]:[]);
  const left=claim?.wait?(claim.handler?claim.handler+' · ':'')+claim.wait:claim?.handler?claim.handler+' · '+(claim.waiting?'Müştəri gözlənilir':claim.deadlineAt?Math.max(0,Math.ceil((claim.deadlineAt-Date.now())/60000))+' dəq qalıb':'Təhvil verildi'):'';
  const version=JSON.stringify([claim,left,reportedBy,problems,state?.readAt,state?.customerUpdated,state?.updatedAt]);
  if(host.dataset.version===version&&host.querySelector('[data-step]'))return;
  host.dataset.version=version;host.querySelectorAll('[data-step]').forEach(node=>node.remove());
  const add=(at,text,cls,extra)=>{const row=el('div',{'data-step':'',class:cls,'data-team-no-translate':''},el('time',{},at?stamp(at):''),el('span',{},text));if(extra)row.append(extra);host.append(row);};
  // The recorded seller steps already hold the arrival and the delivery.
  host.classList.toggle('hasClaim',!!claim?.history?.length);
  for(const e of claim?.history||[])add(e.at,[e.actor,claimLabels[e.action]||e.action,e.endsOn||e.other].filter(Boolean).join(' '),'spotifyClaimHistory');
  if(left&&!/verildi$/.test(left))add(null,left,'spotifyClaimHistory');
  if(reportedBy)add(null,t('actor.reported')+': '+reportedBy,'teamProblemHistory');
  for(const x of problems){
   const mail=({sent:'məktub getdi',failed:'məktub getmədi',pending:'məktub növbədədir'})[x.state];
   let retry;
   if(x.retryKey&&!team){retry=el('button',{type:'button',class:'btn compact'},'Yenidən göndər');retry.onclick=async()=>{retry.disabled=true;try{await api('/api/admin/community/mail-monitor/retry',{method:'POST',body:{source:'customer',id:x.retryKey,confirm:true}});toast('Məktub yenidən növbəyə alındı.','ok');loadingIds='';void refreshStates();}catch(e){toast(e.message,'error');retry.disabled=false;}};}
   add(x.createdAt,[(x.by?x.by+' ':'')+problemText(x.by?'problem bildirdi':'Problem bildirildi',x.by?'reported a problem':'Problem reported'),mail].filter(Boolean).join(' · '),'teamProblemHistory',retry);
  }
  if(state?.readAt)add(state.readAt,problemText('Müştəri oxudu','Seen by customer'),'teamProblemHistory');
  if(state?.customerUpdated&&state.updatedAt)add(state.updatedAt,problemText('Müştəri cavab verdi','Customer replied'),'teamProblemHistory');
 }
 // What the customer was asked, only from the saved request; an unknown sender is not shown.
 function paintRequest(host,s){
  const reasons={password:'Şifrə səhvdir',email:'E-poçt səhvdir',no_access:'Hesaba giriş yoxdur',code:'2FA/kod lazımdır',other:'Digər'};
  const sender=s.history?.find(x=>x.id===s.id)?.by||s.history?.[0]?.by;
  const values=[['Səbəb',s.reason==='other'&&s.note?s.note:reasons[s.reason]||s.reasonLabel?.az||'Digər'],['Göndərilib',stamp(s.createdAt)],
   ...(sender?[['Göndərən',sender]]:[]),['Müştəri oxuyub',s.readAt?stamp(s.readAt):'Xeyr']];
  // The order card shows one short line; when it was sent and read waits under "Ətraflı".
  const more=host.closest('.moOrder')?.querySelector('[data-order-request-more]');
  const put=(node,rows,build)=>{const version=JSON.stringify(rows);if(node.dataset.version===version&&node.firstElementChild)return;node.dataset.version=version;node.replaceChildren(...build(rows));};
  if(more){
   put(host,values.slice(0,1),([[,reason]])=>[el('p',{class:'moText','data-team-no-translate':''},'Müştəridən gözlənilir: ',el('b',{},reason))]);
   put(more,values.slice(1),rows=>rows.map(([label,value])=>el('div',{'data-team-no-translate':''},el('span',{},label),el('b',{},value))));
   return;
  }
  put(host,values,rows=>[el('dl',{class:'moRows','data-team-no-translate':''},...rows.map(([label,value])=>el('div',{},el('dt',{},label),el('dd',{},value))))]);
 }
 function paintCards(){
  for(const card of cards()){
   if(team?.role==='seller'&&card.classList.contains('sellerOrderCard')){if(!card.classList.contains('spotifyClaimCard'))paintPasswordReview(card,card.dataset.paymentOrderId,states[card.dataset.paymentOrderId]);continue;}
   const id=card.dataset.paymentOrderId,renewalRow=card.classList.contains('renewalCard'),terminal=!renewalRow&&card.querySelector('.statusPill:is(.status-completed,.status-cancelled,.status-rejected,.status-expired,.status-ended)'),record=states[id],s=terminal||record?.historyOnly?null:record,actions=card.querySelector('.paymentOrderActions');
   const by=card.querySelector('[data-order-by]'),steps=card.querySelector('[data-order-steps]'),who=actors[id];
   let badge=card.querySelector('.teamInfoBadge');
   if(s?.customerUpdated&&by){const label=s.reason==='password'?t('seller.orders.passwordUpdated'):t('status.updatedBadge');
    if(!badge){badge=el('span',{class:'teamInfoBadge isUpdated','data-team-no-translate':''});by.after(badge);}
    if(badge.textContent!==label)badge.textContent=label;
   }else badge?.remove();
   // Who finished the order: one short line in the closed row.
   if(by&&!by.querySelector('[data-since]')&&!card.hasAttribute('data-order-cancelled')){
    const label=who?.automatic?problemText('Avtomatik təhvil','Automatic delivery'):who?.completedBy?problemText('Tamamladı','Completed by')+': '+who.completedBy:'';
    by.dataset.teamNoTranslate='';
    if(by.textContent!==label)by.textContent=label;
   }
   // The story of the order lives inside the card and never stretches the closed row.
   if(steps)paintSteps(steps,{claim:who?.spotifyClaim,reportedBy:s?null:who?.reportedBy,record,state:s});
   const request=card.querySelector('[data-order-request]');
   if(request&&s?.createdAt)paintRequest(request,s);
   const pill=card.querySelector('.paymentOrderCardMeta .statusPill');
   if(pill&&!renewalRow){if(s&&!s.customerUpdated){if(pill.dataset.teamOrig==null)pill.dataset.teamOrig=pill.textContent;const want=problemText('Cavab gözlənilir','Waiting for reply');if(pill.textContent!==want)pill.textContent=want;pill.classList.add('status-info-waiting');}
    else if(who?.spotifyClaim?.wait&&!terminal){if(pill.dataset.teamOrig==null)pill.dataset.teamOrig=pill.textContent;pill.dataset.teamNoTranslate='';if(pill.textContent!==who.spotifyClaim.wait)pill.textContent=who.spotifyClaim.wait;pill.classList.remove('status-info-waiting');}
    else if(pill.dataset.teamOrig!=null){pill.textContent=pill.dataset.teamOrig;delete pill.dataset.teamOrig;pill.classList.remove('status-info-waiting');}}
   // Waiting orders cannot be delivered until the requested information arrives.
   for(const d of card.querySelectorAll('[data-order-delivery],[data-renewal-complete]')){d.hidden=!!s&&!s.customerUpdated;}
   if(actions&&card.querySelector('[data-order-delivery],[data-renewal-complete]')){
    let b=actions.querySelector('[data-team-problem]');
    if(!b){b=el('button',{class:'btn teamProblemButton',type:'button','data-team-problem':''});b.onclick=()=>void openProblem(id,card.hasAttribute('data-renewal-order')||!!card.querySelector('[data-renewal-complete]'));const primary=[...actions.querySelectorAll('.btn.primary')].at(-1);primary?primary.after(b):actions.prepend(b);}
    const label=s?t('seller.orders.problemAgain'):t('problem.open');
    if(b.textContent!==label)b.textContent=label;
   }
   const renewalProblem=card.querySelector('[data-renewal-problem]');
   if(renewalProblem){
    const priority=s?.customerUpdated?'-1':s?'1':'';
    if(card.style.order!==priority)card.style.order=priority;
    renewalProblem.onclick=()=>void openProblem(id,true);
    const label=s&&!s.customerUpdated?t('seller.orders.problemAgain'):t('problem.open');
    if(renewalProblem.textContent!==label)renewalProblem.textContent=label;
    let wait=card.querySelector('[data-renewal-problem-wait]');
    if(s&&!s.customerUpdated){if(!wait){wait=el('small',{'data-renewal-problem-wait':''});renewalProblem.before(wait);}const message=problemText('Müştəridən geri dönüş gözlənilir','Waiting for customer response');if(wait.textContent!==message)wait.textContent=message;}
    else wait?.remove();
   }
   paintPasswordReview(card,id,s);
  }
 }
 const problemText=(az,en)=>lang()==='az'?az:en;
 async function openProblem(id,renewal=false){
  const reason=renewal?el('select',{'aria-label':t('problem.reason')}):el('span',{class:'sellerProblemReason','aria-label':problemText('Seçili səbəb','Selected reason')},problemText('Şifrə yanlışdır','Incorrect password'));
  if(renewal)for(const [value,az,en] of [['password','Şifrə yanlışdır','Incorrect password'],['email','E-poçt yanlışdır','Incorrect email'],['no_access','Hesaba giriş yoxdur','No account access'],['code','2FA/kod lazımdır','2FA/code needed'],['other','Digər','Other']])reason.append(new Option(problemText(az,en),value));
  const note=el('textarea',{name:'note',maxlength:500,rows:5,required:true});
  const error=el('p',{class:'formError',role:'alert'}),cancel=el('button',{type:'button',class:'btn'},t('common.cancel'));
  const send=el('button',{type:'submit',class:'btn primary',disabled:true},t('problem.submit'));
  const productLabel=el('fieldset',{class:'teamProblemProducts'},el('legend',{},problemText('Hansı məhsul?','Which product?')));
  const form=el('form',{class:'teamProblemForm'},reason,productLabel,el('label',{},problemText('Qeyd (müştəri görəcək)','Note (visible to the customer)'),note),error,el('div',{class:'teamDialogActions'},cancel,send));
  const d=dialog(t('problem.title'),form);d.dataset.mobileInline='';d.classList.add('sellerOrderSheet');cancel.onclick=()=>d.close();
  const path='/api/team/orders/'+encodeURIComponent(id)+'/problem';
  const requestId=crypto.randomUUID();let sending=false,defaultNote='';
  if(renewal)reason.onchange=()=>{
   note.value=reason.value==='password'?defaultNote:'';
   note.required=['password','other'].includes(reason.value);
  };
  d.addEventListener('cancel',e=>{if(sending)e.preventDefault();});
  try{
   const defaults=await api(path),products=defaults.products||[];
   if(products.length){
    for(const p of products){
     const radio=el('input',{type:'radio',name:'productLineId',value:p.id,required:true});
     radio.checked=products.length===1;
     const initial=String(p.title||'?').trim().charAt(0).toUpperCase()||'?';
     const logo=el('span',{class:'teamProblemLogo','aria-hidden':'true'},initial),row=el('label',{},radio,logo);
     if(p.image)try{const url=new URL(p.image,'https://mirpanel.com/');if(url.protocol==='https:'&&!url.username&&!url.password){const img=el('img',{alt:'',width:28,height:28});img.addEventListener('error',()=>logo.replaceChildren(initial),{once:true});img.src=url.href;logo.replaceChildren(img);}}catch{}
     row.append(el('span',{class:'teamProblemTitle'},[p.title,p.plan,products.filter(other=>other.index===p.index).length>1?(p.unit+1)+'-ci hesab':''].filter(Boolean).join(' · ')));productLabel.append(row);
    }
    let revision=0;
    productLabel.onchange=async()=>{
     const current=++revision;send.disabled=true;error.textContent='';
     const selectedId=new FormData(form).get('productLineId');
     if(!selectedId)return;
     try{const selected=await api(path+'?productLineId='+encodeURIComponent(selectedId));if(current===revision){defaultNote=selected.note||'';if(!renewal||reason.value==='password')note.value=defaultNote;send.disabled=false;}}
     catch(e){if(current===revision)error.textContent=e.message;}
    };
    if(products.length===1){defaultNote=defaults.note||'';if(!renewal||reason.value==='password')note.value=defaultNote;send.disabled=false;}
   }else error.textContent=problemText('Sifarişdə məhsul tapılmadı.','No products found for this order.');
  }catch(e){error.textContent=e.message;}
  form.onsubmit=async e=>{
   e.preventDefault();if(sending||send.disabled||note.required&&!note.value.trim())return;
   sending=true;send.disabled=cancel.disabled=true;error.textContent='';
   try{
    const selectedReason=renewal?reason.value:'password';
    const productLineId=new FormData(form).get('productLineId');
    const r=await api(path,{method:'POST',body:{reason:selectedReason,note:note.value.trim(),productLineId,requestId}});
    d.close();toast(t('problem.sent'),'ok');
    if(!r.duplicate){states[id]={id:r.id,createdAt:r.createdAt,status:'waiting_customer',statusLabel:r.statusLabel,reason:r.reason||selectedReason,customerUpdated:false};paintCards();}
    loadingIds='';void refreshStates();
    document.dispatchEvent(new Event(team?.role==='seller'?'mirpanel:seller-order-change':'mirpanel:admin-order-change'));
   }catch(err){error.textContent=err.message;}finally{sending=false;send.disabled=cancel.disabled=false;}
  };
 }
 function paintPasswordReview(card,id,state){
  if(state?.reason!=='password'||!state.customerUpdated)return;
  const seller=card.classList.contains('sellerOrderCard');
  const fields=[];
  for(const kind of ['password','email']){
   const labels=[...card.querySelectorAll('[data-order-field-label]')];
   const matching=seller?[...card.querySelectorAll('[data-review-field="'+kind+'"]')]:
    labels.filter(label=>(kind==='password'?/password|şifrə|sifre|parol/iu:/gmail|e[- ]?mail|e[- ]?poçt/iu).test(label.textContent))
     .map(label=>label.parentElement.querySelector('[data-order-field-value]')).filter(Boolean);
   if(matching.length===1&&matching[0].dataset.review!==state.id)fields.push([kind,matching[0]]);
  }
  if(!fields.length)return;
  for(const [,field] of fields)field.dataset.review=state.id;
  void api('/api/team/orders/'+encodeURIComponent(id)+'/problem?review=1').then(({review})=>{
   if(!review||review.masked)return;
   for(const [kind,field] of fields){
    if(!field.isConnected||field.dataset.review!==state.id)continue;
    const change=kind==='password'?review:review.email;
    if(!change?.current||change.previous===change.current)continue;
    field.classList.add('teamPasswordReview');
    field.dataset.i18nSkip='';
    field.replaceChildren(...(change.previous?[el('s',{},change.previous),' → ']:[]),el('strong',{},change.current));
   }
  }).catch(()=>{for(const [,field] of fields)delete field.dataset.review;});
 }
 // Owner: notice when a team member reports a problem (who, which order, which reason).
 let feedAfter=null;
 async function problemFeed(){if(team||document.visibilityState!=='visible')return;try{const items=(await api('/api/team/problem-feed?after='+(feedAfter??0))).items||[];
  if(feedAfter!==null)for(const x of items.slice().reverse())toast(t('problem.ownerNotice')+': '+x.by+' · №'+(x.orderCode||'')+' · '+(x.reason||''),'ok');
  if(items.length)feedAfter=Math.max(Number(feedAfter||0),...items.map(x=>Number(x.id)));else feedAfter??=0;}catch{}}
 if(!team){void problemFeed();setInterval(()=>void problemFeed(),60000);}
 // Təhvil dialog: the customer's updated e-mail / password replace the old values (after the preview fills them).
 let deliveryOrder=null;
 document.addEventListener('click',e=>{const b=e.target.closest?.('[data-order-delivery]');if(b)deliveryOrder=b.closest('[data-payment-order-id]')?.dataset.paymentOrderId||null;},true);
 function fillDelivery(form){
  const s=deliveryOrder&&states[deliveryOrder];if(!s?.values||form.dataset.teamFilled)return;
  const set=(name,v)=>{const input=form.querySelector('[name="'+name+'"]');if(input&&v){input.value=v;input.dispatchEvent(new Event('input',{bubbles:true}));}};
  form.dataset.teamFilled='1';set('email',s.values.email);set('password',s.values.password);
 }
 function watchDelivery(){
  for(const form of document.querySelectorAll('dialog[open]:not([data-payment-delivery-dialog]) form')){if(!form.querySelector('[name=email]')||!form.querySelector('[name=password]')||form.dataset.teamFilled)continue;
   // The preview loads asynchronously and writes its own draft first.
   const lineSelect=form.querySelector('[name=line]');if(lineSelect&&!lineSelect.options.length)continue;setTimeout(()=>fillDelivery(form),250);form.dataset.teamFilled='pending';setTimeout(()=>{if(form.dataset.teamFilled==='pending'){delete form.dataset.teamFilled;fillDelivery(form);}},300);}
 }

 // Live support: quick replies for the composer's ⚡ button and "/" shortcut (text in the panel language, editable).
 let templates=null,templatesAt=0;
 // Shared list (Komanda → Hazır mesajlar) first, then this account's personal replies.
 // personalEdits: a list asked for before a change is out of date when it answers after it, so it is asked for again.
 let personalRows=null,personalAt=0,personalEditable=false,personalEdits=0;
 async function loadPersonal(fresh){if(fresh||!personalRows||Date.now()-personalAt>60000){try{let d,edits;do{edits=personalEdits;d=await api('/api/team/personal-replies');}while(edits!==personalEdits);personalRows=d.replies||[];personalEditable=d.editable===true;personalAt=Date.now();}catch{personalRows=personalRows||[];}}return personalRows;}
 window.MirpanelSupportTemplates=async({fresh=false}={})=>{const [shared,own]=await Promise.all([(async()=>{if(!templates||Date.now()-templatesAt>60000){try{templates=(await api('/api/team/templates')).templates||[];templatesAt=Date.now();}catch{templates=templates||[];}}return templates;})(),loadPersonal(fresh)]);
  if(window.MirpanelPersonalReplies)window.MirpanelPersonalReplies.editable=personalEditable;
  // Each account (owner, staff, seller) has its own editable list, seeded once on the server with the 4 defaults.
  void shared;return own.map(x=>({id:x.id,text:x.text,personal:true}));};
 // Each failure is named for what it is; "session ended" is said only after the server confirms it.
 const PERSONAL_ERRORS={
  offline:['İnternet bağlantısı yoxdur. Yenidən cəhd edin.','No internet connection. Try again.'],
  busy:['Server hazırda məşğuldur. Bir az sonra yenidən cəhd edin.','The server is busy. Try again shortly.'],
  session:['Sessiya bitib. Yenidən daxil ol.','Your session expired. Sign in again.'],
  forbidden:['Bu əməliyyata icazəniz yoxdur.','You do not have permission for this action.'],
  missing:['Bu mesaj artıq silinib.','This reply was already deleted.'],
  limit:['Ən çox 50 hazır mesaj saxlamaq olar. Əvvəl birini silin.','You can keep up to 50 quick replies. Delete one first.'],
  length:['Mesaj maksimum 500 simvol ola bilər.','A quick reply can have up to 500 characters.'],
  failed:['Mesaj saxlanmadı. Yenidən cəhd edin.','The quick reply was not saved. Try again.']
 };
 async function personalFailure(e){
  if(e.code==='QUICK_REPLY_LIMIT')return 'limit';
  if(e.code==='QUICK_REPLY_LENGTH')return 'length';
  if(e.name==='TimeoutError'||e.name==='AbortError')return 'busy';
  if(!e.status)return 'offline';
  if(e.status===401||e.status===403){
   const r=await fetch(team?'/api/team/me':'/api/session',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(10000)}).catch(()=>null);
   return !r?'offline':r.status===401?'session':r.ok?'forbidden':'busy';
  }
  if(e.status===404)return 'missing';
  return e.status===429||e.status>=500?'busy':'failed';
 }
 async function personalCall(method,id,body){
  try{return await api('/api/team/personal-replies'+(id?'/'+encodeURIComponent(id):''),{method,body,signal:AbortSignal.timeout(20000)});}
  catch(e){const kind=await personalFailure(e);throw Object.assign(Error(PERSONAL_ERRORS[kind][lang()==='az'?0:1]),{status:e.status,kind});}
 }
 // The saved change is applied to the kept list too: a failed refresh must not hide it.
 const personalChange=change=>{personalEdits++;if(personalRows)personalRows=change(personalRows);personalAt=0;};
 window.MirpanelPersonalReplies={editable:false,account:team?.id||'owner',
  async add(text,requestId){const saved=await personalCall('POST',null,{text,requestId});personalChange(rows=>[...rows.filter(x=>x.id!==saved.id),saved]);return saved;},
  async edit(id,text){const saved=await personalCall('PATCH',id,{text});personalChange(rows=>rows.map(x=>x.id===id?{...x,text:saved.text}:x));return saved;},
  async remove(id){const done=await personalCall('DELETE',id);personalChange(rows=>rows.filter(x=>x.id!==id));return done;}};
 const paintTemplates=()=>{};

 // Sidebar: "Tənzimləmələr" right under "Balans müraciətləri" (desktop and the phone drawer).
 function settingsNav(){
  const nav=document.querySelector('#adminSidebar .nav');if(!nav||nav.querySelector('.teamSettingsNav'))return;
  const b=el('button',{type:'button',class:'navBtn teamSettingsNav'});b.append((()=>{const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('class','adminMenuIcon');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');const p=document.createElementNS(ns,'path');p.setAttribute('d','M9.5 3h5l.6 2.6 2 .9 2.3-1.2 2.3 4-2 1.7v2l2 1.7-2.3 4-2.3-1.2-2 .9-.6 2.6h-5l-.6-2.6-2-.9-2.3 1.2-2.3-4 2-1.7v-2l-2-1.7 2.3-4 2.3 1.2 2-.9z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z');svg.append(p);return svg;})(),el('span',{class:'adminMenuLabel'},t('settings.nav')));
  b.onclick=()=>{document.querySelector('.mv2Backdrop.mv2Open')?.click();document.documentElement.classList.remove('mv2DrawerOpen');void openSettings();};
  const slot=nav.querySelector('[data-owner-profile-slot]');
  const after=nav.querySelector('[data-view="communityShop"]');
  if(slot){b.querySelector('.adminMenuLabel').textContent=t('settings.title');slot.hidden=false;slot.append(b);}
  else if(after)after.after(b);else nav.append(b);
  settingsHighlight(location.hash===settingsHash);
 }
 // Presence for the customer widget header: ping while the panel is open and visible; online = last 2 minutes.
 let presenceAt=0;
 const soundReady=import('/notification-sounds.js?v=notice-1').then(m=>m.mountOrderSounds(team?.id||'owner')).catch(()=>{});
 async function presence(leave=false){
  if(!leave&&Date.now()-presenceAt<55000)return;presenceAt=leave?0:Date.now();
  try{const headers={'Content-Type':'application/json','X-CSRF-Token':await csrf()};const response=await fetch(team?'/api/team/presence':'/api/admin/team/presence',{method:'POST',credentials:'same-origin',keepalive:leave,headers,body:JSON.stringify({leave,background:document.hidden,orderSounds:!leave})});
   if(leave||!response.ok)return;
   const {paidOrderIds}=await response.json();await soundReady;
   if(Array.isArray(paidOrderIds))window.dispatchEvent(new CustomEvent('mirpanel:paid-order-ids',{detail:paidOrderIds}));
  }catch{}
 }
 void presence();setInterval(()=>void presence(),60000);document.addEventListener('visibilitychange',()=>void presence());addEventListener('pagehide',()=>void presence(true));
 // Online time (owner, staff, sellers): measured intervals only; the account always comes from the session.
 if(!team||location.pathname==='/team')void import('/team-online-time.js?v=ov-1').then(m=>{
  const send=async(body,{leave=false}={},retried=false)=>{
   const response=await fetch(team?'/api/team/activity/heartbeat':'/api/admin/team/activity/heartbeat',{method:'POST',credentials:'same-origin',cache:'no-store',keepalive:leave,signal:leave?undefined:AbortSignal.timeout(20000),headers:{'Content-Type':'application/json','X-CSRF-Token':await csrf(retried)},body:JSON.stringify({accountId:team?.id||'owner',...body})});
   if(response.status===403&&!retried&&!leave)return send(body,{},true);
   return {status:response.status,...await response.json().catch(()=>({}))};
  };
  m.mountOnlineTime({send,member:team?.id||'owner',page:()=>document.querySelector('.navBtn.active[data-view]')?.dataset.view||'overview'});
 }).catch(()=>{});

 let queued=false;
 const tick=()=>{queued=false;settingsNav();void paintBrand();refreshStates();watchDelivery();void paintTemplates();};
 // Re-check open requests so a customer's new details reach the panel without a reload.
 setInterval(()=>{if(document.visibilityState==='visible'&&cards().length){loadingIds='';refreshStates();}},30000);
 new MutationObserver(()=>{if(!queued){queued=true;setTimeout(tick,150);}}).observe(document.documentElement,{childList:true,subtree:true});
 tick();
 if(location.hash===settingsHash)void syncSettings();
 window.MirpanelTeamV2={openSettings,refreshStates,openSellerProblem:(id,renewal)=>{if(team?.role==='seller')void openProblem(id,renewal);}};
 if(team)document.addEventListener('mirpanel:team-language',()=>{
  const caption=document.querySelector('.teamSettingsNav .adminMenuLabel');if(caption)caption.textContent=t('settings.nav');
  paintCards();void paintBrand(true);
 });
})();
