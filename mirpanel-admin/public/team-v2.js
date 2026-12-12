// Team panels v2 in the admin shell (team members and the owner):
// profile settings, "Problem bildir" + info-request badges on order cards, Təhvil dialog filled with the
// customer's updated details, and quick-reply templates above the live-support composer.
// Everything goes through /api/team/*; the server decides who may do what.
(()=>{
 if(window.MirpanelTeamV2)return;
 const team=window.MirpanelTeam||null,i18n=window.MirpanelTeamI18n;
 const lang=()=>team&&i18n?i18n.lang():'az';
 const AZ={'problem.open':'Problem bildir','problem.title':'Problem bildir','problem.hint':'Sifariş ləğv olunmur və pul qaytarılmır. Müştəriyə bildiriş gedir, status “Məlumat gözlənilir” olur.','problem.reason':'Səbəb','problem.note':'Qeyd','problem.submit':'Bildir','problem.sent':'Müştəriyə bildirildi. Status: Məlumat gözlənilir.','common.cancel':'Ləğv et','common.close':'Bağla','common.error':'Əməliyyat alınmadı.','status.updatedBadge':'Müştəri məlumatı yenilədi','support.templates':'Hazır mesajlar'};
 const t=k=>team&&i18n?i18n.t(k):(AZ[k]||k);
 const el=(tag,attrs={},...kids)=>{const e=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(k==='on')for(const [ev,fn] of Object.entries(v))e.addEventListener(ev,fn);else if(v===true)e.setAttribute(k,'');else if(v!=null&&v!==false)e.setAttribute(k,v);}for(const k of kids.flat())e.append(k?.nodeType?k:String(k??''));return e;};
 let csrfCache=team?.csrfToken||'';
 async function csrf(fresh=false){if(csrfCache&&!fresh)return csrfCache;const r=await fetch(team?'/api/team/me':'/api/session',{credentials:'same-origin',cache:'no-store'});const d=await r.json().catch(()=>({}));csrfCache=d.csrfToken||'';if(team)team.csrfToken=csrfCache;return csrfCache;}
 async function api(path,{method='GET',body,raw}={},retried=false){
  const headers={};if(method!=='GET'){headers['X-CSRF-Token']=await csrf(retried);if(!raw)headers['Content-Type']='application/json';else headers['Content-Type']='application/octet-stream';}
  const r=await fetch(path,{method,credentials:'same-origin',cache:'no-store',headers,body:raw||(body===undefined?undefined:JSON.stringify(body))});
  // The session cookie may have been re-issued (another tab signed in): refresh the token once.
  if(r.status===403&&method!=='GET'&&!retried)return api(path,{method,body,raw},true);
  const d=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(Error(d.error||t('common.error')),{status:r.status});return d;
 }
 const toast=msg=>{const n=el('div',{class:'teamToast',role:'status'},msg);document.body.append(n);setTimeout(()=>n.remove(),3500);};
 const dialog=(title,...body)=>{const d=el('dialog',{class:'teamDialog'});d.append(el('h2',{},title),...body);document.body.append(d);d.addEventListener('close',()=>d.remove());d.showModal();return d;};

 // Profile settings (team members only).
 async function openSettings(){
  if(!team)return;const p=await api('/api/team/profile');
  const first=el('input',{name:'firstName',maxlength:40,autocomplete:'given-name'}),last=el('input',{name:'lastName',maxlength:40,autocomplete:'family-name'});first.value=p.firstName;last.value=p.lastName;
  const photo=el('span',{class:'teamAvatar teamAvatarLarge'});const paint=x=>{photo.replaceChildren(x.hasAvatar?el('img',{src:'/api/team/avatar/'+team.id+'?v='+x.avatarVersion,alt:''}):x.initials);};paint(p);
  const file=el('input',{type:'file',accept:'image/jpeg,image/png,image/webp',name:'avatar'}),error=el('p',{class:'formError',role:'alert'});
  const save=el('button',{class:'btn primary',type:'submit'},i18n?.t('settings.save')||'Saxla'),close=el('button',{class:'btn',type:'button'},t('common.close'));
  const form=el('form',{class:'teamSettingsForm'},el('label',{},i18n?.t('settings.firstName')||'Göstərilən ad',first),el('label',{},i18n?.t('settings.lastName')||'Soyad',last),
   el('div',{class:'teamAvatarRow'},photo,el('label',{},i18n?.t('settings.avatar')||'Profil şəkli',file)),el('small',{},i18n?.t('settings.avatarHint')||''),error,el('div',{class:'teamDialogActions'},close,save));
  const d=dialog(i18n?.t('settings.title')||'Profil tənzimləmələri',form);close.onclick=()=>d.close();
  file.onchange=async()=>{error.textContent='';const f=file.files[0];if(!f)return;
   if(f.size>2*1024*1024){error.textContent=i18n?.t('settings.tooLarge');file.value='';return;}
   if(!['image/jpeg','image/png','image/webp'].includes(f.type)){error.textContent=i18n?.t('settings.badType');file.value='';return;}
   try{const x=await api('/api/team/avatar',{method:'POST',raw:await f.arrayBuffer()});paint(x);team.profile=x;toast(i18n?.t('settings.uploaded'));}catch(e){error.textContent=e.message;}finally{file.value='';}};
  form.onsubmit=async e=>{e.preventDefault();error.textContent='';save.disabled=true;try{const x=await api('/api/team/profile',{method:'POST',body:{firstName:first.value,lastName:last.value}});team.profile=x;toast(i18n?.t('settings.saved'));d.close();}catch(err){error.textContent=err.message;}finally{save.disabled=false;}};
 }

 // Order cards: info-request state badge and "Problem bildir".
 let states={},reasons={},loadingIds='';
 const cards=()=>[...document.querySelectorAll('[data-payment-order-id]')];
 async function refreshStates(){
  const ids=[...new Set(cards().map(c=>c.dataset.paymentOrderId).filter(Boolean))].slice(0,60),key=ids.join(',');
  if(!ids.length||key===loadingIds)return paintCards();loadingIds=key;
  try{const d=await api('/api/team/info-requests?ids='+encodeURIComponent(key));states=d.requests||{};reasons=d.reasons||{};}catch{}
  paintCards();
 }
 function paintCards(){
  for(const card of cards()){
   const id=card.dataset.paymentOrderId,s=states[id],actions=card.querySelector('.paymentOrderActions');
   let badge=card.querySelector('.teamInfoBadge');
   if(s){const text=s.statusLabel?.[lang()]||s.statusLabel?.az||'';const label=s.customerUpdated?text+' · '+t('status.updatedBadge'):text+' · '+(s.reasonLabel?.[lang()]||'');
    if(!badge){badge=el('p',{class:'teamInfoBadge','data-team-no-translate':''});(card.querySelector('.paymentOrderCardDetails')||card).prepend(badge);}
    badge.textContent=label;badge.classList.toggle('isUpdated',!!s.customerUpdated);}
   else badge?.remove();
   // Problem bildir next to "Təhvil et" (pending orders only).
   if(actions&&card.querySelector('[data-order-delivery]')&&!actions.querySelector('[data-team-problem]')){
    const b=el('button',{class:'btn teamProblemButton',type:'button','data-team-problem':''},t('problem.open'));b.onclick=()=>openProblem(id,card);actions.prepend(b);
   }
  }
 }
 function openProblem(id){
  const select=el('select',{name:'reason',required:true}),note=el('textarea',{name:'note',maxlength:500,rows:3}),noteLabel=el('label',{},t('problem.note'),note),error=el('p',{class:'formError',role:'alert'});
  for(const k of ['password','email','active','code','other'])select.append(el('option',{value:k},team&&i18n?i18n.t('reason.'+k):(reasons[k]?.az||k)));
  const sync=()=>{note.required=select.value==='other';};select.onchange=sync;sync();
  const send=el('button',{class:'btn primary',type:'submit'},t('problem.submit')),cancel=el('button',{class:'btn',type:'button'},t('common.cancel'));
  const form=el('form',{class:'teamProblemForm'},el('p',{class:'muted'},t('problem.hint')),el('label',{},t('problem.reason'),select),noteLabel,error,el('div',{class:'teamDialogActions'},cancel,send));
  const d=dialog(t('problem.title'),form);cancel.onclick=()=>d.close();
  form.onsubmit=async e=>{e.preventDefault();send.disabled=true;error.textContent='';try{await api('/api/team/orders/'+id+'/problem',{method:'POST',body:{reason:select.value,note:note.value}});d.close();toast(t('problem.sent'));loadingIds='';await refreshStates();}catch(err){error.textContent=err.message;}finally{send.disabled=false;}};
 }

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

 // Live support: quick-reply templates above the composer. Click puts the text into the box (editable), Enter sends.
 let templates=null;
 async function paintTemplates(){
  const form=document.querySelector('#liveSupportView .ps-detail form');if(!form||form.previousElementSibling?.classList.contains('teamTemplates'))return;
  if(!templates){templates=[];try{templates=(await api('/api/team/templates')).templates||[];}catch{templates=null;return;}}
  if(!templates.length||form.previousElementSibling?.classList.contains('teamTemplates'))return;
  const bar=el('div',{class:'teamTemplates',role:'group','aria-label':t('support.templates'),'data-team-no-translate':''});
  for(const x of templates){const text=lang()==='en'?x.en:x.az,b=el('button',{type:'button',class:'teamTemplate'},text.length>48?text.slice(0,46)+'…':text);b.title=text;b.onclick=()=>{const area=form.querySelector('textarea');if(!area)return;area.value=text;area.dispatchEvent(new Event('input',{bubbles:true}));area.focus();area.setSelectionRange(text.length,text.length);};bar.append(b);}
  form.before(bar);
 }

 let queued=false;
 const tick=()=>{queued=false;refreshStates();watchDelivery();void paintTemplates();};
 new MutationObserver(()=>{if(!queued){queued=true;setTimeout(tick,150);}}).observe(document.documentElement,{childList:true,subtree:true});
 window.MirpanelTeamV2={openSettings,refreshStates};
})();
