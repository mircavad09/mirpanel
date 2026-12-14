// Team panels v2 in the admin shell (team members and the owner):
// profile settings, "Problem bildir" + info-request badges on order cards, Təhvil dialog filled with the
// customer's updated details, and quick-reply templates above the live-support composer.
// Everything goes through /api/team/*; the server decides who may do what.
(()=>{
 if(window.MirpanelTeamV2)return;
 const team=window.MirpanelTeam||null,i18n=window.MirpanelTeamI18n;
 const lang=()=>team&&i18n?i18n.lang():'az';
 const statusText=labels=>lang()==='az'?labels?.az||'':labels?.[lang()]||labels?.en||'';
 const AZ={'problem.open':'Problem bildir','problem.title':'Problem bildir','problem.hint':'Sifariş ləğv olunmur və pul qaytarılmır. Müştəriyə bildiriş gedir, status “Məlumat gözlənilir” olur.','problem.reason':'Səbəb','problem.note':'Qeyd','problem.submit':'Bildir','problem.sent':'Müştəriyə bildiriş göndərildi','problem.sending':'Göndərilir…','problem.duplicate':'Bildiriş artıq göndərilib — müştərinin cavabı gözlənilir.','problem.noCustomer':'Status dəyişdi, amma sifariş müştəri hesabına bağlı deyil — bildiriş getmədi.','problem.customerUpdated':'Müştəri məlumatı yenilədi','problem.deliveryLocked':'Müştəri cavab verənə qədər təhvil bağlıdır.','common.cancel':'Ləğv et','common.close':'Bağla','common.error':'Əməliyyat alınmadı.','status.updatedBadge':'Müştəri məlumatı yenilədi','support.templates':'Hazır mesajlar'};
 AZ['settings.nav']='Tənzimləmələr';AZ['brand.staff']='İşçi';AZ['brand.seller']='Satıcı';AZ['brand.admin']='Admin';AZ['settings.email']='E-poçt';AZ['settings.title']=AZ['settings.title']||'Profil tənzimləmələri';
 const EN={'brand.staff':'Staff','brand.seller':'Seller','brand.admin':'Admin','settings.email':'E-mail'};
 const t=k=>{if(team&&i18n){const v=i18n.t(k);if(v!==k)return v;return lang()!=='az'?(EN[k]||i18n.phrase(AZ[k]||k)):(AZ[k]||k);}return AZ[k]||k;};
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
    const module=await import('/team-settings-page.js?v=message-actions-1');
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
 async function openProfile(host,onClose){
  let p;try{p=await api('/api/team/profile');}catch(e){toast(e.message,'error');return;}const avatarKey=p.key||(team?team.id:'owner');
  const first=el('input',{name:'firstName',maxlength:40,autocomplete:'given-name'}),last=el('input',{name:'lastName',maxlength:40,autocomplete:'family-name'});first.value=p.firstName;last.value=p.lastName;
  const photo=el('span',{class:'teamAvatar teamAvatarLarge'});const paint=x=>{photo.replaceChildren(x.hasAvatar?el('img',{src:'/api/team/avatar/'+avatarKey+'?v='+x.avatarVersion,alt:''}):x.initials);};paint(p);
  const email=el('input',{name:'email',readonly:'',type:'email'});email.value=team?(team.login||''):(p.email||'');email.readOnly=true;
  const file=el('input',{type:'file',accept:'image/jpeg,image/png',name:'avatar'}),error=el('p',{class:'formError',role:'alert'});
  const save=el('button',{class:'btn primary',type:'submit'},i18n?.t('settings.save')||'Saxla'),close=el('button',{class:'btn',type:'button'},t('common.close'));
  const form=el('form',{class:'teamSettingsForm'},el('label',{},host?i18n.settings('firstName'):i18n?.t('settings.firstName')||'Göstərilən ad',first),el('label',{},i18n?.t('settings.lastName')||'Soyad',last),el('label',{},host?i18n.settings('login'):t('settings.email'),email),
   el('div',{class:'teamAvatarRow'},photo,el('label',{},i18n?.t('settings.avatar')||'Profil şəkli',file)),el('small',{},i18n?.t('settings.avatarHint')||''),error,el('div',{class:'teamDialogActions'},close,save));
  const d=host?null:dialog(i18n?.t('settings.title')||'Profil tənzimləmələri',form);
  if(d&&onClose){
   const sound=el('input',{type:'checkbox',role:'switch'});try{sound.checked=localStorage.getItem('mirpanel.support.panel-sound')==='on';}catch{}
   sound.onchange=()=>{try{localStorage.setItem('mirpanel.support.panel-sound',sound.checked?'on':'off');}catch{}document.dispatchEvent(new Event('mirpanel:team-preferences'));};
   form.prepend(el('label',{},i18n?.settings('chatSound')||'Panel səsləri',sound));
   d.addEventListener('close',()=>{if(location.hash===settingsHash&&d.dataset.routeClose!=='1')onClose();});
  }
  if(host){close.remove();host.replaceChildren(form);}else close.onclick=()=>d.close();
  file.onchange=async()=>{error.textContent='';const f=file.files[0];if(!f)return;
   if(f.size>2*1024*1024){error.textContent=i18n?.t('settings.tooLarge');file.value='';return;}
   if(!['image/jpeg','image/png'].includes(f.type)){error.textContent=i18n?.t('settings.badType');file.value='';return;}
   try{const x=await api('/api/team/avatar',{method:'POST',raw:await small256(f)});paint(x);if(team)team.profile=x;void paintBrand(true);toast(i18n?.t('settings.uploaded'));}catch(e){error.textContent=e.message;}finally{file.value='';}};
  form.onsubmit=async e=>{e.preventDefault();error.textContent='';save.disabled=true;try{const x=await api('/api/team/profile',{method:'POST',body:{firstName:first.value,lastName:last.value}});if(team)team.profile=x;void paintBrand(true);toast(i18n?.t('settings.saved'));d?.close();}catch(err){error.textContent=err.message;}finally{save.disabled=false;}};
  return d?()=>{d.dataset.routeClose='1';d.close();}:null;
 }

 // Order cards: info-request state badge and "Problem bildir".
 let states={},reasons={},actors={},loadingIds='';
 const cards=()=>[...document.querySelectorAll('[data-payment-order-id]')];
 async function refreshStates(){
  const ids=[...new Set(cards().map(c=>c.dataset.paymentOrderId).filter(Boolean))].slice(0,60),key=ids.join(',');
  if(!ids.length||key===loadingIds)return paintCards();loadingIds=key;
  try{const d=await api('/api/team/info-requests?ids='+encodeURIComponent(key));const next=d.requests||{};
   // Panel notice when a customer sent new details since the last check.
   for(const [id,x] of Object.entries(next))if(x.customerUpdated&&states[id]&&!states[id].customerUpdated)toast(t('problem.customerUpdated')+' · №'+(document.querySelector('[data-payment-order-id="'+CSS.escape(id)+'"] .paymentOrderCardNumber')?.textContent?.replace(/\D+/g,'')||''),'ok');
   states=next;reasons=d.reasons||{};}catch{}
  // Who completed / reported (team_audit_log; owner = "Admin").
  try{actors=(await api('/api/team/order-actors?ids='+encodeURIComponent(key))).actors||{};}catch{}
  paintCards();
 }
 function paintCards(){
  for(const card of cards()){
   if(team?.role==='seller'&&card.classList.contains('sellerOrderCard'))continue; // Seller cards use server state from their own list.
   const id=card.dataset.paymentOrderId,s=states[id],actions=card.querySelector('.paymentOrderActions');
   let badge=card.querySelector('.teamInfoBadge');
   if(s){const text=statusText(s.statusLabel);const label=s.customerUpdated?text+' · '+t('status.updatedBadge'):[text,statusText(s.reasonLabel)].filter(Boolean).join(' · ');
    // Under the product info (first column), not as its own grid cell: the product stays left, money + buttons right.
    if(!badge){badge=el('p',{class:'teamInfoBadge','data-team-no-translate':''});}
    const details=card.querySelector('.paymentOrderCardDetails'),product=details&&[...details.children].find(x=>!x.matches('.paymentFieldHelp,.teamInfoBadge,.paymentOrderActions,.paymentOrderMoney'));
    const host=product||details||card;if(badge.parentElement!==host||badge!==host.lastElementChild)host.append(badge);
    if(badge.textContent!==label)badge.textContent=label;badge.classList.toggle('isUpdated',!!s.customerUpdated);}
   else badge?.remove();
   const who=actors[id],meta=card.querySelector('.paymentOrderCardMeta')||card;let tag=card.querySelector('.teamOrderActor');
   const label=who?[who.completedBy?t('actor.completed')+': '+who.completedBy:'',who.reportedBy?t('actor.reported')+': '+who.reportedBy:''].filter(Boolean).join(' · '):'';
   if(label){if(!tag){tag=el('span',{class:'teamOrderActor','data-team-no-translate':''});meta.append(tag);}if(tag.textContent!==label)tag.textContent=label;}else tag?.remove();
   // Main status pill shows the info-request state; Təhvil et stays locked until the customer answers.
   const pill=card.querySelector('.paymentOrderCardMeta .statusPill, .teamOrderTitle .sellerOrderBadge');
   if(pill){if(s){if(pill.dataset.teamOrig==null)pill.dataset.teamOrig=pill.textContent;const want=statusText(s.statusLabel);if(pill.textContent!==want)pill.textContent=want;pill.classList.toggle('status-info-waiting',!s.customerUpdated);pill.classList.toggle('status-info-updated',!!s.customerUpdated);}
    else if(pill.dataset.teamOrig!=null){pill.textContent=pill.dataset.teamOrig;delete pill.dataset.teamOrig;pill.classList.remove('status-info-waiting','status-info-updated');}}
   // "Təhvil et" stays a normal, active button while the customer is asked for details.
   for(const d of card.querySelectorAll('[data-order-delivery]')){if(d.disabled&&d.title===t('problem.deliveryLocked')){d.disabled=false;d.removeAttribute('title');}}
   // Problem bildir next to "Təhvil et" (pending orders only).
   if(actions&&card.querySelector('[data-order-delivery]')&&!actions.querySelector('[data-team-problem]')){
    const b=el('button',{class:'btn teamProblemButton',type:'button','data-team-problem':''},t('problem.open'));b.onclick=()=>openProblem(id,card);actions.prepend(b);
   }
  }
 }
 function openProblem(id){
  if(team?.role==='seller'){
   const tx=k=>i18n.sellerOrders(k);
   const reason=el('button',{class:'btn sellerProblemReason',type:'button','aria-pressed':'true'},tx('wrongPassword'));
   const note=el('textarea',{name:'note',maxlength:500,rows:3});
   const error=el('p',{role:'alert'}),cancel=el('button',{type:'button',class:'btn'},tx('cancelAction'));
   const send=el('button',{type:'submit',class:'btn primary'},tx('reportSubmit'));
   const form=el('form',{class:'teamProblemForm'},reason,el('label',{},tx('note'),note),error,el('div',{class:'teamDialogActions'},cancel,send));
   const d=dialog(tx('reportTitle'),form);d.classList.add('sellerOrderSheet');cancel.onclick=()=>d.close();
   let sending=false;
   d.addEventListener('cancel',e=>{if(sending)e.preventDefault();});
   d.addEventListener('click',e=>{if(e.target===d&&!sending)d.close();});
   form.onsubmit=async e=>{e.preventDefault();if(sending)return;sending=true;send.disabled=cancel.disabled=true;error.textContent='';
    try{const r=await api('/api/team/orders/'+id+'/problem',{method:'POST',body:{reason:'password',note:note.value}});d.close();
     toast(r.duplicate?t('problem.duplicate'):t('problem.sent'),'ok');
     document.dispatchEvent(new Event('mirpanel:seller-order-change'));
    }catch(err){error.textContent=err.message;}finally{sending=false;send.disabled=cancel.disabled=false;}};
   return;
  }
  const select=el('select',{name:'reason',required:true}),note=el('textarea',{name:'note',maxlength:500,rows:3}),noteLabel=el('label',{},t('problem.note'),note),error=el('p',{class:'formError',role:'alert'});
  // no_access: stored by the server as reason 'other' + the fixed note "Hesaba giriş yoxdur".
  const noAccess=team&&i18n&&i18n.t('reason.noAccess')!=='reason.noAccess'?i18n.t('reason.noAccess'):'Hesaba giriş yoxdur';
  for(const k of ['password','email','active','code','no_access','other'])select.append(el('option',{value:k},k==='no_access'?noAccess:team&&i18n?i18n.t('reason.'+k):(reasons[k]?.az||k)));
  const sync=()=>{note.required=select.value==='other';};select.onchange=sync;sync();
  const send=el('button',{class:'btn primary',type:'submit'},t('problem.submit')),cancel=el('button',{class:'btn',type:'button'},t('common.cancel'));
  const form=el('form',{class:'teamProblemForm'},el('p',{class:'muted'},t('problem.hint')),el('label',{},t('problem.reason'),select),noteLabel,error,el('div',{class:'teamDialogActions'},cancel,send));
  const d=dialog(t('problem.title'),form);cancel.onclick=()=>d.close();
  let sending=false;
  form.onsubmit=async e=>{e.preventDefault();if(sending)return;sending=true;send.disabled=true;cancel.disabled=true;const label=send.textContent;send.textContent=t('problem.sending');error.textContent='';
   try{const r=await api('/api/team/orders/'+id+'/problem',{method:'POST',body:{reason:select.value,note:note.value}});d.close();
    toast(r.duplicate?t('problem.duplicate'):r.customerLinked===false?t('problem.noCustomer'):t('problem.sent'),r.customerLinked===false?'error':'ok');
    states[id]={...(states[id]||{}),status:'waiting_customer',statusLabel:r.statusLabel,customerUpdated:false,reasonLabel:select.value==='no_access'?{az:'Hesaba giriş yoxdur',en:'No access to the account'}:reasons[r.reason]||states[id]?.reasonLabel};paintCards();loadingIds='';await refreshStates();if(team?.role==='seller')document.dispatchEvent(new Event('mirpanel:seller-order-change'));}
   catch(err){error.textContent=err.message;toast(err.message,'error');}finally{sending=false;send.disabled=false;cancel.disabled=false;send.textContent=label;}};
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
  for(const form of document.querySelectorAll('dialog[open] form')){if(!form.querySelector('[name=email]')||!form.querySelector('[name=password]')||form.dataset.teamFilled)continue;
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
 async function presence(leave=false){
  if(!leave&&(document.visibilityState!=='visible'||Date.now()-presenceAt<55000))return;presenceAt=leave?0:Date.now();
  try{const headers={'Content-Type':'application/json','X-CSRF-Token':await csrf()};await fetch(team?'/api/team/presence':'/api/admin/team/presence',{method:'POST',credentials:'same-origin',keepalive:leave,headers,body:JSON.stringify({leave})});}catch{}
 }
 void presence();setInterval(()=>void presence(),60000);document.addEventListener('visibilitychange',()=>void presence());addEventListener('pagehide',()=>void presence(true));
 if(team&&location.pathname==='/team'){
  let visibleSince=null;
  const heartbeat=()=>{
   if(document.visibilityState!=='visible'){visibleSince=null;return;}
   const now=performance.now(),seconds=visibleSince===null?0:Math.min(120,Math.floor((now-visibleSince)/1000));
   visibleSince=now;
   void api('/api/team/activity/heartbeat',{method:'POST',body:{accountId:team.id,visibleSeconds:seconds}}).catch(()=>{});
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
 settingsNav();
 if(location.hash===settingsHash)void syncSettings();
 window.MirpanelTeamV2={openSettings,refreshStates,openSellerProblem:id=>{if(team?.role==='seller')openProblem(id);}};
 if(team)document.addEventListener('mirpanel:team-language',()=>{
  const caption=document.querySelector('.teamSettingsNav .adminMenuLabel');if(caption)caption.textContent=t('settings.nav');
  paintCards();void paintBrand(true);
 });
})();
