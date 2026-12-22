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
 async function api(path,{method='GET',body,raw}={},retried=false){
  const headers={};if(method!=='GET'){headers['X-CSRF-Token']=await csrf(retried);if(!raw)headers['Content-Type']='application/json';else headers['Content-Type']='application/octet-stream';}
  const endpoint=team?path:path.replace(/^\/api\/team\//,'/api/admin/team/');
  const r=await fetch(endpoint,{method,credentials:'same-origin',cache:'no-store',headers,body:raw||(body===undefined?undefined:JSON.stringify(body))});
  // The session cookie may have been re-issued (another tab signed in): refresh the token once.
  if(r.status===403&&method!=='GET'&&!retried)return api(path,{method,body,raw},true);
  const d=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(Error((team&&i18n?.error(d.error,r.status,d.code))||d.error||t('common.error')),{status:r.status,code:d.code});return d;
 }
 const toast=(msg,kind='')=>{const n=el('div',{class:'teamToast'+(kind?' is-'+kind:''),role:kind==='error'?'alert':'status'},msg);document.body.append(n);setTimeout(()=>n.remove(),kind==='error'?6000:4000);};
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
   if(team){
    const module=await import('/team-settings-page.js?v=seller-english-1');
    if(turn!==settingsTurn||location.hash!==settingsHash)return;
    settingsClose=module.openTeamSettings({api,profile:openProfile,tab,toast,token:window.MirpanelTeamVerificationToken,onClose:goBackFromSettings});
   }else{
    const panel=await openProfile(null,goBackFromSettings);
    if(turn!==settingsTurn||location.hash!==settingsHash){panel?.();return;}
    settingsClose=panel;
   }
  }catch{toast(t('common.error'),'error');}
 }
 function openSettings(tab){
  if(location.hash!==settingsHash)history.pushState({...history.state,mirpanelSettingsPrevious:location.hash||'#dashboard'},'',settingsHash);
  return syncSettings(typeof tab==='string'?tab:undefined);
 }
 addEventListener('popstate',()=>void syncSettings());
 addEventListener('hashchange',()=>void syncSettings());
 addEventListener('admin-community-view',()=>queueMicrotask(()=>{if(location.hash!==settingsHash&&settingsClose)void syncSettings();}));
 async function openProfile(host,onClose,roleLabel){
  let p;try{p=await api('/api/team/profile');}catch(e){toast(e.message,'error');return;}const avatarKey=p.key||(team?team.id:'owner');
  const first=el('input',{name:'firstName',maxlength:40,autocomplete:'given-name'}),last=el('input',{name:'lastName',maxlength:40,autocomplete:'family-name'});first.value=p.firstName;last.value=p.lastName;
  const photo=el('span',{class:'teamAvatar teamAvatarLarge'});const paint=x=>{photo.replaceChildren(x.hasAvatar?el('img',{src:'/api/team/avatar/'+avatarKey+'?v='+x.avatarVersion,alt:''}):x.initials);};paint(p);
  const email=el('input',{name:'email',readonly:'',type:'email'});email.value=team?(team.login||''):(p.email||'');email.readOnly=true;
  const photoTypes=host?['image/jpeg','image/png','image/webp']:['image/jpeg','image/png'];
  const file=el('input',{type:'file',accept:photoTypes.join(','),name:'avatar'}),error=el('p',{class:'formError',role:'alert'});
  const save=el('button',{class:'btn primary',type:'submit'},i18n?.t('settings.save')||'Saxla'),close=el('button',{class:'btn',type:'button'},t('common.close'));
  const form=el('form',{class:'teamSettingsForm'},el('label',{},host?i18n.settings('firstName'):i18n?.t('settings.firstName')||'Göstərilən ad',first),el('label',{},i18n?.t('settings.lastName')||'Soyad',last),el('label',{},host?i18n.settings('login'):t('settings.email'),email),
   el('div',{class:'teamAvatarRow'},photo,el('label',{},i18n?.t('settings.avatar')||'Profil şəkli',file)),el('small',{},i18n?.t('settings.avatarHint')||''),error,el('div',{class:'teamDialogActions'},close,save));
  const d=host?null:dialog(i18n?.t('settings.title')||'Profil tənzimləmələri',form);
  if(d&&onClose){
   d.classList.add('teamDialogSettings');
   void import('/team-settings-page.js?v=seller-english-1').then(module=>{
    if(d.isConnected)form.prepend(module.chatLanguageField(api,e=>toast(e.message,'error')));
   }).catch(()=>{});
   const notices=el('details',{},el('summary',{},'Bildirişlər'));form.prepend(notices);
   notices.addEventListener('toggle',async()=>{
    if(!notices.open||notices.dataset.loaded)return;
    notices.dataset.loaded='true';
    try{
     const prefs=await api('/api/team/settings');
     const save=async(key,value)=>window.MirpanelTeamPreferences.apply(await api('/api/team/settings',{method:'POST',body:{[key]:value}}));
     for(const [key,label] of [['notify_order','Yeni sifariş'],['notify_stock','Stok bitib'],['notify_expiry','Hesabın bitməsi'],['notify_daily','Gündəlik xülasə'],['sound_order','Yeni sifariş səsi'],['sound_chat','Yeni çat mesajı']]){
      const field=el('input',{type:'checkbox',role:'switch'});field.checked=!!prefs[key];
      field.onchange=async()=>{field.disabled=true;try{await save(key,field.checked);}catch(e){field.checked=!field.checked;toast(e.message,'error');}finally{field.disabled=false;}};
      notices.append(el('label',{},label,field));
      if(key==='notify_stock'){
       const threshold=el('input',{type:'number',min:1,max:100,step:1});threshold.value=prefs.stock_threshold;
       threshold.onchange=async()=>{threshold.disabled=true;try{await save('stock_threshold',Number(threshold.value));}catch(e){threshold.value=window.MirpanelTeamPreferences.value?.stock_threshold??prefs.stock_threshold;toast(e.message,'error');}finally{threshold.disabled=false;}};
       notices.append(el('label',{},'Stok həddi',threshold));
      }
     }
    }catch(e){delete notices.dataset.loaded;toast(e.message,'error');}
   });
   const config=el('details',{},el('summary',{},'Şifrə yanlışdır · Məhsul mesajları'));
   const rows=el('div',{}),status=el('p',{role:'status'});config.append(rows,status);form.prepend(config);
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
   d.addEventListener('close',()=>{if(location.hash===settingsHash&&d.dataset.routeClose!=='1')onClose();});
  }
  if(host){
   const name=el('strong',{},p.displayName||[p.firstName,p.lastName].filter(Boolean).join(' ')||team.login);
   const changePhoto=el('button',{type:'button',class:'teamSettingsPhotoLink'},lang()==='az'?'📷 Şəkli dəyiş':'📷 Change photo');
   changePhoto.onclick=()=>file.click();
   file.hidden=true;
   form.replaceChildren(
    el('div',{class:'teamSettingsProfileHeader'},photo,el('div',{},name,el('div',{class:'teamSettingsRole'},roleLabel),changePhoto)),
    file,el('small',{},i18n.t('settings.avatarHint')),
    el('div',{class:'teamSettingsSplit'},el('label',{},i18n.settings('firstName'),first),el('label',{},i18n.t('settings.lastName'),last)),
    el('label',{},i18n.settings('login'),email),error,save);
   host.replaceChildren(form);
   form.addEventListener('team-profile-saved',e=>{name.textContent=e.detail.displayName||[first.value,last.value].filter(Boolean).join(' ')||team.login;});
  }else close.onclick=()=>d.close();
  file.onchange=async()=>{error.textContent='';const f=file.files[0];if(!f)return;
   if(f.size>2*1024*1024){error.textContent=i18n?.t('settings.tooLarge');file.value='';return;}
   if(!photoTypes.includes(f.type)){error.textContent=i18n?.t('settings.badType');file.value='';return;}
   try{const x=await api('/api/team/avatar',{method:'POST',raw:await small256(f)});paint(x);if(team)team.profile=x;void paintBrand(true);toast(i18n?.t('settings.uploaded'));}catch(e){error.textContent=e.message;}finally{file.value='';}};
  form.onsubmit=async e=>{e.preventDefault();error.textContent='';save.disabled=true;try{const x=await api('/api/team/profile',{method:'POST',body:{firstName:first.value,lastName:last.value}});if(team)team.profile=x;if(host)form.dispatchEvent(new CustomEvent('team-profile-saved',{detail:x}));void paintBrand(true);toast(i18n?.t('settings.saved'));d?.close();}catch(err){error.textContent=err.message;}finally{save.disabled=false;}};
  return d?()=>{d.dataset.routeClose='1';d.close();}:null;
 }

 // Order cards: info-request state badge and "Problem bildir".
 let states={},actors={},loadingIds='';
 const cards=()=>[...document.querySelectorAll('[data-payment-order-id]')];
 async function refreshStates(){
  const ids=[...new Set(cards().map(c=>c.dataset.paymentOrderId).filter(Boolean))].slice(0,60),key=ids.join(',');
  if(!ids.length||key===loadingIds)return paintCards();loadingIds=key;
  try{const d=await api('/api/team/info-requests?ids='+encodeURIComponent(key));const next=d.requests||{};
   // Panel notice when a customer sent new details since the last check.
   for(const [id,x] of Object.entries(next))if(x.reason!=='password'&&x.customerUpdated&&states[id]&&!states[id].customerUpdated)toast(t('problem.customerUpdated')+' · №'+(document.querySelector('[data-payment-order-id="'+CSS.escape(id)+'"] .paymentOrderCardNumber')?.textContent?.replace(/\D+/g,'')||''),'ok');
   states=next;}catch{}
  // Who completed / reported (team_audit_log; owner = "Admin").
  try{actors=(await api('/api/team/order-actors?ids='+encodeURIComponent(key))).actors||{};}catch{}
  paintCards();
 }
 function paintCards(){
  for(const card of cards()){
   if(team?.role==='seller'&&card.classList.contains('sellerOrderCard')){if(!card.classList.contains('spotifyClaimCard'))paintPasswordReview(card,card.dataset.paymentOrderId,states[card.dataset.paymentOrderId]);continue;}
   const id=card.dataset.paymentOrderId,terminal=card.querySelector('.statusPill:is(.status-completed,.status-cancelled,.status-rejected,.status-expired)'),record=states[id],s=terminal||record?.historyOnly?null:record,actions=card.querySelector('.paymentOrderActions');
   let badge=card.querySelector('.teamInfoBadge');
   if(s?.customerUpdated){const label=s.reason==='password'?t('seller.orders.passwordUpdated'):t('status.updatedBadge');
    // Under the product info (first column), not as its own grid cell: the product stays left, money + buttons right.
    if(!badge){badge=el('p',{class:'teamInfoBadge','data-team-no-translate':''});}
    const details=card.querySelector('.paymentOrderCardDetails'),product=details&&[...details.children].find(x=>!x.matches('.paymentFieldHelp,.teamInfoBadge,.paymentOrderActions,.paymentOrderMoney'));
    const host=s.customerUpdated?(card.querySelector('.paymentOrderCardMeta')||card):product||details||card;if(badge.parentElement!==host)host.append(badge);
    if(badge.textContent!==label)badge.textContent=label;badge.classList.toggle('isUpdated',!!s.customerUpdated);}
   else badge?.remove();
   const who=actors[id],meta=card.querySelector('.paymentOrderCardMeta')||card;let tag=card.querySelector('.teamOrderActor');
   let spotifyHistory=card.querySelector('.spotifyClaimHistory');
   if(who?.spotifyClaim){const claim=who.spotifyClaim;if(!spotifyHistory){spotifyHistory=el('div',{class:'spotifyClaimHistory'});meta.after(spotifyHistory);}
    const fmt=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Asia/Baku'});
    const labels={received:'Sifariş gəldi · Sultan, Hammad görür',take:'götürdü',password:'şifrə səhvdir',reply:'müştəri cavab verdi',expire:'vaxt bitdi',pass:'ötürdü',free:'pulsuz plan çıxır, ötürdü',deliver:'təhvil verdi'};
    const stamp=at=>orderDate(at)+' · '+fmt.format(new Date(at));
    const content=[claim.handler?(claim.handler+' · '+(claim.waiting?'Müştəri gözlənilir':claim.deadlineAt?Math.max(0,Math.ceil((claim.deadlineAt-Date.now())/60000))+' dəq qalıb':'Təhvil verildi')):'',...claim.history.map(e=>[stamp(e.at),e.actor,labels[e.action]||e.action,e.other].filter(Boolean).join(' '))].filter(Boolean).join('\n');
    if(spotifyHistory.textContent!==content)spotifyHistory.textContent=content;
   }else spotifyHistory?.remove();
   const label=who?[who.completedBy?'Completed by: '+who.completedBy:'',who.reportedBy&&!s?t('actor.reported')+': '+who.reportedBy:''].filter(Boolean).join(' · '):'';
   if(label){if(!tag){tag=el('span',{class:'teamOrderActor','data-team-no-translate':''});meta.append(tag);}if(tag.textContent!==label)tag.textContent=label;}else tag?.remove();
   // Main status pill shows the info-request state; Təhvil et stays locked until the customer answers.
   const pill=card.querySelector('.paymentOrderCardMeta .statusPill, .teamOrderTitle .sellerOrderBadge');
   if(pill){if(s){if(pill.dataset.teamOrig==null)pill.dataset.teamOrig=pill.textContent;const want=(lang()==='az'?s.presentation?.label:s.presentation?.en)||(s.customerUpdated?problemText('Hazırlanır','Preparing'):problemText('Sizdən cavab gözlənilir','Waiting for customer response'));if(pill.textContent!==want)pill.textContent=want;pill.classList.toggle('status-info-waiting',!s.customerUpdated);pill.classList.remove('status-info-updated');}
    else if(pill.dataset.teamOrig!=null){pill.textContent=pill.dataset.teamOrig;delete pill.dataset.teamOrig;pill.classList.remove('status-info-waiting','status-info-updated');}}
   let timeline=card.querySelector('.teamProblemHistory');
   if((s?.createdAt||record?.history?.length)&&actions){
    if(!timeline){timeline=el('div',{class:'teamProblemHistory'});actions.append(timeline);}
    const time=value=>new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(value));
    const entries=record.history||[s],key=JSON.stringify([entries,s?.readAt,s?.customerUpdated,s?.updatedAt]);
    if(timeline.dataset.version!==key){timeline.dataset.version=key;timeline.replaceChildren();
     for(const x of entries){const result=({sent:'Mail göndərildi',failed:'Mail getmədi',pending:'Mail növbədədir',unknown:'Mail statusu məlum deyil'})[x.state];
      const row=el('div',{},[problemText('✓ Problem göndərildi','✓ Problem sent'),orderDate(x.createdAt),time(x.createdAt),x.by,result].filter(Boolean).join(' · '));
      if(x.retryKey&&!team){const retry=el('button',{type:'button',class:'btn compact'},'Yenidən göndər');retry.onclick=async()=>{retry.disabled=true;try{await api('/api/admin/community/mail-monitor/retry',{method:'POST',body:{source:'customer',id:x.retryKey,confirm:true}});toast('Məktub yenidən növbəyə alındı.','ok');loadingIds='';void refreshStates();}catch(e){toast(e.message,'error');retry.disabled=false;}};row.append(' ',retry);}
      timeline.append(row);
     }
     if(s?.readAt)timeline.append(el('div',{},problemText('Müştəri gördü','Seen by customer')+' · '+time(s.readAt)));
     if(s?.customerUpdated&&s.updatedAt)timeline.append(el('div',{},problemText('Müştəri şifrəni yenilədi','Customer updated the password')+' · '+time(s.updatedAt)));
    }
   }else timeline?.remove();
   // Waiting orders cannot be delivered until the requested information arrives.
   for(const d of card.querySelectorAll('[data-order-delivery],[data-renewal-complete]')){d.hidden=!!s&&!s.customerUpdated;}
   if(actions&&card.querySelector('[data-order-delivery],[data-renewal-complete]')){
    let b=actions.querySelector('[data-team-problem]');
    if(!b){b=el('button',{class:'btn teamProblemButton',type:'button','data-team-problem':''});b.onclick=()=>void openProblem(id,card.hasAttribute('data-renewal-order')||!!card.querySelector('[data-renewal-complete]'));actions.prepend(b);}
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
  const reason=renewal?el('select',{'aria-label':t('problem.reason')}):el('span',{class:'sellerProblemReason','aria-label':problemText('Seçili səbəb','Selected reason')},problemText('🔑 Şifrə yanlışdır','🔑 Incorrect password'));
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
    if(!seller&&!field.parentElement.querySelector('[data-copy-team-field]')){
     const copy=el('button',{type:'button',class:'btn compact','data-copy-team-field':'','aria-label':problemText('Yeni məlumatı kopyala','Copy updated value')},'⧉');
     field.after(copy);
    }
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
 let personalRows=null,personalAt=0,personalEditable=false;
 async function loadPersonal(fresh){if(fresh||!personalRows||Date.now()-personalAt>60000){try{const d=await api('/api/team/personal-replies');personalRows=d.replies||[];personalEditable=d.editable===true;personalAt=Date.now();}catch{personalRows=personalRows||[];}}return personalRows;}
 window.MirpanelSupportTemplates=async({fresh=false}={})=>{const [shared,own]=await Promise.all([(async()=>{if(!templates||Date.now()-templatesAt>60000){try{templates=(await api('/api/team/templates')).templates||[];templatesAt=Date.now();}catch{templates=templates||[];}}return templates;})(),loadPersonal(fresh)]);
  if(window.MirpanelPersonalReplies)window.MirpanelPersonalReplies.editable=personalEditable;
  // Each account (owner, staff, seller) has its own editable list, seeded once on the server with the 4 defaults.
  void shared;return own.map(x=>({id:x.id,text:x.text,personal:true}));};
 const personalCall=async(method,path,data,retried=false)=>{const r=await fetch(path,{method,credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-CSRF-Token':await csrf(retried)},body:data?JSON.stringify(data):undefined});
  // A stale CSRF token (session re-issued) used to fail silently: refresh it once and retry.
  if(r.status===403&&!retried)return personalCall(method,path,data,true);const d=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(Error(d.error||'Saxlanmadı.'),{status:r.status});personalAt=0;return d;};
 window.MirpanelPersonalReplies={editable:false,add:text=>personalCall('POST','/api/team/personal-replies',{text}),edit:(id,text)=>personalCall('PATCH','/api/team/personal-replies/'+encodeURIComponent(id),{text}),remove:id=>personalCall('DELETE','/api/team/personal-replies/'+encodeURIComponent(id))};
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
 if(team&&location.pathname==='/team'){
  let measuredAt=performance.now(),activeUntil=0,activeMs=0,lastHeartbeat=-Infinity;
  const measure=now=>{activeMs+=Math.max(0,Math.min(now,activeUntil)-measuredAt);measuredAt=now;};
  const interact=()=>{if(document.visibilityState==='visible'){const now=performance.now();measure(now);activeUntil=now+300000;}};
  for(const event of ['pointerdown','keydown','wheel','touchstart'])document.addEventListener(event,interact,{passive:true});
  const heartbeat=()=>{
   const now=performance.now();
   if(document.visibilityState!=='visible'){measuredAt=now;activeUntil=activeMs=0;return;}
   if(now-lastHeartbeat<60000)return;
   measure(now);
   const seconds=Math.min(60,Math.floor(activeMs/1000));
   lastHeartbeat=now;
   activeMs=0;
   const page=document.querySelector('.navBtn.active[data-view]')?.dataset.view||'overview';
   void api('/api/team/activity/heartbeat',{method:'POST',body:{accountId:team.id,visibleSeconds:seconds,page}}).catch(()=>{});
  };
  document.addEventListener('visibilitychange',heartbeat);
  setInterval(heartbeat,60000);
  heartbeat();
 }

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
