import {tierLabel} from '/community-assets/tier-labels.js';
import {avatarStickers,stickerUrl} from './avatar-stickers.js';
import {mountMarketingPreference} from './marketing-preferences.js?v=consent-1';
export async function renderProfile({app,state,api,el,button,link,alert,avatars,money,readOnly=false}){
 document.body.classList.add('profile-screen');document.title='Profilim | MirPanel';if(!document.querySelector('link[href*="/community-assets/profile.css"]'))document.head.append(el('link',{rel:'stylesheet',href:'/community-assets/profile.css?v=profile-contact-1'}));
 if(!document.querySelector('link[data-profile-avatar-css]'))document.head.append(el('link',{rel:'stylesheet',href:'/community-assets/profile-avatar.css','data-profile-avatar-css':'','data-shell-persistent':''}));
 let p=state.profile,busy=false,uploading=false;const error=alert(),status=alert();
 let dirty=false;const protect=e=>{if(dirty||busy||uploading){e.preventDefault();e.returnValue='';}};const guard=()=>window[dirty||busy||uploading?'addEventListener':'removeEventListener']('beforeunload',protect);
 const leave=e=>{if(busy||uploading){e.preventDefault();status.textContent='Saxlanma tamamlanana qədər gözləyin.';}else if(dirty){e.preventDefault();status.textContent='Saxlanmamış dəyişikliklər var. Yadda saxlayın və ya “Ləğv et” seçin.';editor.open=true;}};
 let copyTimer,disposeMarketing;
 window.addEventListener('mirpanel:before-navigate',leave);window.mirpanelProfileDispose=()=>{disposeMarketing?.();clearTimeout(copyTimer);window.dispatchEvent(new CustomEvent('mirpanel:profile-support-slot',{detail:null}));window.removeEventListener('beforeunload',protect);window.removeEventListener('mirpanel:before-navigate',leave);};
 const image=()=>el('span',{class:'profile-avatar-photo'},p.avatarUrl?el('img',{src:p.avatarUrl,alt:'Avatar'}):avatars[p.avatar]||avatars[0]);
 const avatar=button('',()=>openAvatarPicker());avatar.className='profile-avatar';avatar.setAttribute('aria-label','Avatar şəklini dəyiş');avatar.setAttribute('aria-haspopup','dialog');avatar.append(image());
 const cover=el('div',{class:'profile-cover'}),name=el('h1',{},p.display_name),badge=p.isOwner?el('span',{class:'profile-tier'},'Admin'):p.tier.id==='standard'?null:el('span',{class:'profile-tier tier-'+p.tier.id},tierLabel(p.tier.id));
 const vector=items=>{const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');for(const [k,v]of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.8,'aria-hidden':'true'}))svg.setAttribute(k,v);for(const [tag,attrs]of items){const child=document.createElementNS(svg.namespaceURI,tag);for(const[k,v]of Object.entries(attrs))child.setAttribute(k,v);svg.append(child);}return svg;};
 const camera=el('span',{class:'profile-camera','aria-hidden':'true'},vector([['path',{d:'M8 5l2-2h4l2 2h4v15H4V5z'}],['circle',{cx:12,cy:12,r:4}]]));
 const contactStatus=el('span',{class:'profile-contact-status',role:'status','aria-live':'polite'});
 const copyIcon=()=>vector([['rect',{x:8,y:8,width:12,height:12,rx:2}],['path',{d:'M16 8V4H4v12h4'}]]);
 const copyContact=(label,value)=>{
  const control=button('',async()=>{
   clearTimeout(copyTimer);contactStatus.textContent='';
   try{
    await navigator.clipboard.writeText(String(value));
    if(!contactStatus.isConnected)return;
    contactStatus.textContent='Kopyalandı';
   }catch{if(contactStatus.isConnected)contactStatus.textContent='Kopyalama alınmadı.';}
   copyTimer=setTimeout(()=>{contactStatus.textContent='';},2200);
  });
  control.className='profile-contact-copy';control.setAttribute('aria-label',label);control.title=label;
  control.disabled=!value;control.append(copyIcon());return control;
 };
 const contact=el('div',{class:'profile-heading-group'},name,
  el('div',{class:'profile-contact-row profile-email-row'},el('span',{class:'profile-email'},p.email||'—'),copyContact('E-poçtu kopyala',p.email)),
  el('div',{class:'profile-contact-row profile-number-row'},el('span',{},'Müştəri ID-si · '+(p.member_number?'#'+p.member_number:'—')),copyContact('Müştəri ID-sini kopyala',p.member_number)),
  badge,contactStatus);
 const greeting=el('strong',{class:'profile-greeting'});
 const paint=()=>{avatar.replaceChildren(image());const art=p.isOwner?'admin':{bronze:'secilmis',silver:'elit',gold:'gold',vip:'vip'}[p.tier.id];if(art)avatar.append(el('img',{class:'profile-avatar-art',src:'/community-assets/'+art+'-avatar.png',alt:''}));avatar.append(camera);cover.style.backgroundImage=p.coverUrl?`url("${p.coverUrl}")`:'';name.textContent=p.display_name;greeting.textContent='Salam, '+(p.first_name||p.display_name.split(' ')[0])+'!';};
 const editor=el('details',{class:'profile-editor'}),summary=el('summary',{role:'button','aria-label':'Profili redaktə et'},'Profili redaktə et'),form=el('form',{class:'profile-edit-form'}),first=el('input',{value:p.first_name??p.display_name.split(' ')[0],required:true,maxlength:40,autocomplete:'given-name'}),last=el('input',{value:p.last_name??p.display_name.split(' ').slice(1).join(' '),maxlength:40,autocomplete:'family-name'});
 const email=el('input',{value:p.email,type:'email',readonly:true}),phone=el('input',{value:p.phone||'',type:'tel',placeholder:'+994 …',autocomplete:'tel'}),whatsapp=el('input',{value:p.whatsapp||'',type:'tel',placeholder:'+994 …'});
 const social={};for(const key of ['instagram','facebook','tiktok'])social[key]=el('input',{type:'url',value:p.social_links?.[key]||'',placeholder:'https://'+key+'.com/…'});
 const field=(title,input)=>el('label',{},title,input),save=el('button',{type:'submit',class:'primary'},'Yadda saxla'),cancel=button('Ləğv et',()=>{if(!busy){dirty=false;guard();reset();savedValues=values();editor.open=false;}});
 form.append(el('div',{class:'profile-names'},field('Ad',first),field('Soyad',last)),field('E-poçt',email),el('p',{class:'muted'},'Google giriş e-poçtu burada dəyişdirilmir. Hesab səlahiyyətləri dəyişmir.'),field('Telefon nömrəsi (ölkə kodu ilə)',phone),field('WhatsApp nömrəsi (ölkə kodu ilə)',whatsapp),el('p',{class:'muted'},'Telefon və WhatsApp təsdiqlənməyib.'),...Object.entries(social).map(([key,input])=>field(key[0].toUpperCase()+key.slice(1),input)),error,el('div',{class:'profile-form-actions'},cancel,save));editor.append(summary,form);
 const reset=()=>{first.value=p.first_name??p.display_name.split(' ')[0];last.value=p.last_name??p.display_name.split(' ').slice(1).join(' ');phone.value=p.phone||'';whatsapp.value=p.whatsapp||'';for(const key in social)social[key].value=p.social_links?.[key]||'';error.textContent='';};
 const values=()=>JSON.stringify([...form.querySelectorAll('input')].map(i=>i.value));let savedValues=values();form.addEventListener('input',()=>{dirty=values()!==savedValues;guard();});
 summary.addEventListener('click',()=>{if(!editor.open&&!dirty){reset();savedValues=values();}});
 const open=()=>{if(!editor.open){if(!dirty){reset();savedValues=values();}editor.open=true;}editor.scrollIntoView({block:'nearest'});};
 form.onsubmit=async e=>{e.preventDefault();if(busy||!form.reportValidity())return;busy=true;guard();save.disabled=true;cancel.disabled=true;error.textContent='';try{p=await api('/api/community/profile',{firstName:first.value,lastName:last.value,phone:phone.value,whatsapp:whatsapp.value,socialLinks:Object.fromEntries(Object.entries(social).map(([k,v])=>[k,v.value]))});state.profile=p;paint();dirty=false;savedValues=values();editor.open=false;status.textContent='Yadda saxlanıldı.';window.dispatchEvent(new CustomEvent('mirpanel:profile-updated',{detail:p}));}catch(e){error.textContent=e.message;}finally{busy=false;guard();save.disabled=false;cancel.disabled=false;}};
 const avatarInput=el('input',{type:'file',accept:'image/jpeg,image/png,image/webp',hidden:true,'aria-label':'Avatar faylı'}),coverInput=el('input',{type:'file',accept:'image/jpeg,image/png,image/webp',hidden:true,'aria-label':'Cover faylı'});
 const avatarDialog=el('dialog',{class:'profile-avatar-picker','aria-labelledby':'profile-avatar-title'});
 const avatarFeedback=el('p',{class:'profile-avatar-feedback',role:'status'});
 const stickerGrid=el('fieldset',{class:'profile-avatar-options'},el('legend',{},'MirPanel stikerləri'));
 const gallery=button('Qalereyadan seç',()=>{avatarFeedback.textContent='';avatarInput.click();});
 const openStickers=button('MirPanel stikerləri',()=>{
  if(!stickerGrid.querySelector('input'))for(const [id,label] of Object.entries(avatarStickers)){
   const radio=el('input',{type:'radio',name:'profile-avatar-sticker',value:id});
   radio.checked=p.avatarUrl===stickerUrl(id);
   stickerGrid.append(el('label',{},radio,el('img',{src:stickerUrl(id),alt:'',width:64,height:64}),el('span',{},label)));
  }
  stickerPanel.hidden=false;openStickers.setAttribute('aria-expanded','true');
  stickerSave.disabled=!stickerGrid.querySelector(':checked');
  (stickerGrid.querySelector(':checked')||stickerGrid.querySelector('input'))?.focus();
 });
 openStickers.setAttribute('aria-expanded','false');openStickers.setAttribute('aria-controls','profile-avatar-stickers');
 const closeAvatar=button('Bağla',()=>avatarDialog.close());
 const stickerSave=button('Yadda saxla',async()=>{
  const choice=stickerGrid.querySelector(':checked')?.value;if(!choice||uploading||busy)return;
  setAvatarBusy(true);avatarFeedback.textContent='Saxlanılır…';
  try{const next=await api('/api/community/profile-avatar',{sticker:choice});if(avatar.isConnected){applyImage(next);avatarDialog.close();}}
  catch(e){if(avatarDialog.isConnected)avatarFeedback.textContent=e.message||'Stiker saxlanmadı.';}
  finally{setAvatarBusy(false);}
 },true);
 const stickerPanel=el('div',{id:'profile-avatar-stickers',hidden:''},stickerGrid,stickerSave);
 stickerGrid.addEventListener('change',()=>{stickerSave.disabled=!stickerGrid.querySelector(':checked');});
 avatarDialog.addEventListener('cancel',e=>{if(uploading)e.preventDefault();});
 avatarDialog.append(el('h2',{id:'profile-avatar-title'},'Profil şəkli'),el('div',{class:'profile-avatar-actions'},gallery,openStickers),stickerPanel,avatarFeedback,closeAvatar);
 function openAvatarPicker(){
  if(uploading||busy||avatarDialog.open)return;
  stickerGrid.querySelectorAll('label').forEach(node=>node.remove());stickerPanel.hidden=true;openStickers.setAttribute('aria-expanded','false');avatarFeedback.textContent='';avatarDialog.showModal();
 }
 function applyImage(next){p=next;state.profile=p;paint();status.textContent='Şəkil saxlanıldı.';window.dispatchEvent(new CustomEvent('mirpanel:profile-updated',{detail:p}));}
 function setAvatarBusy(value){
  uploading=value;if(avatar.isConnected)guard();
  for(const control of [gallery,openStickers,closeAvatar,...stickerGrid.querySelectorAll('input')])control.disabled=value;
  stickerSave.disabled=value||!stickerGrid.querySelector(':checked');
 }
 async function upload(input,kind){
  const f=input.files[0];if(!f||uploading||busy)return;
  const message=kind==='avatar'&&avatarDialog.open?avatarFeedback:status;
  if(f.size>5242880){message.textContent='Şəkil maksimum 5 MB ola bilər.';input.value='';return;}
  setAvatarBusy(true);message.textContent='Şəkil yüklənir…';
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
  try{
   const r=await fetch('/api/community/profile-media?kind='+kind,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/octet-stream'},body:f,signal:controller.signal});
   const v=await r.json();if(!r.ok)throw Error(v.error||'Şəkil saxlanmadı. Yenidən cəhd edin.');
   if(avatar.isConnected){applyImage(v);if(kind==='avatar'&&avatarDialog.open)avatarDialog.close();}
  }catch(e){if(avatar.isConnected)message.textContent=controller.signal.aborted?'Şəkil yükləmə gecikdi. Yenidən cəhd edin.':e.message;}
  finally{clearTimeout(timer);setAvatarBusy(false);input.value='';}
 }
 avatarInput.onchange=()=>upload(avatarInput,'avatar');coverInput.onchange=()=>upload(coverInput,'cover');
 const edit=button('',open),changeCover=button('',()=>coverInput.click()),actions=el('div',{class:'profile-hero-actions'},edit,changeCover);
 edit.append(el('span',{class:'profile-action-desktop'},'♧ Redaktə et'),el('span',{class:'profile-action-mobile',hidden:''},vector([['path',{d:'m4 16 11-11 4 4L8 20H4z M13 7l4 4'}]]),'Profili redaktə et'));
 changeCover.append(el('span',{class:'profile-action-desktop'},'▧ Cover dəyiş'),el('span',{class:'profile-action-mobile',hidden:''},vector([['path',{d:'M3 4h18v16H3z M3 17l6-5 4 3 3-5 5 5'}]]),'Üzlüyü dəyiş'));
 const hero=el('section',{class:'profile-hero'},cover,actions,avatar,contact,el('p',{class:'profile-remaining'},p.tier.next?`${tierLabel(p.tier.next.id)} səviyyəsinə ${money(p.tier.remainingCents)} qalıb`:'Ən yüksək səviyyə'),el('div',{class:'community-progress',role:'progressbar','aria-label':'Səviyyə irəliləyişi','aria-valuenow':p.tier.progress,'aria-valuemin':0,'aria-valuemax':100},el('span',{style:'width:'+p.tier.progress+'%'})));
 const copyStatus=alert(),copy=button('Kopyala',async()=>{try{if(!p.member_number)throw Error();await navigator.clipboard.writeText(String(p.member_number));copyStatus.textContent='Kopyalandı';}catch{copyStatus.textContent='Kopyalama alınmadı.';}});copy.disabled=!p.member_number;
 const identity=el('div',{class:'profile-welcome'},greeting,el('div',{class:'profile-id-pill'},el('span',{class:'profile-id-hash'},'#'),el('span',{},'ID: '+(p.member_number||'—')),copy));
 const latest=el('section',{class:'profile-info-card'},el('h2',{},'Son sifariş'),el('strong',{},'—')),subscription=el('section',{class:'profile-info-card'},el('h2',{},'Abunəlik'),el('strong',{},'Aktiv abunəlik yoxdur'));
 const logout=button('Çıxış',async()=>{logout.disabled=true;try{await api('/api/auth/sign-out',{});try{localStorage.setItem('mirpanel.auth.signedOut',String(Date.now()));}catch{}window.mirpanelAccountProfile=null;window.dispatchEvent(new CustomEvent('mirpanel:account',{detail:null}));await window.refreshCommunityNav?.();if(window.MirpanelNavigation)await window.MirpanelNavigation.go('/qrup');else location.assign('/qrup');}catch(e){status.textContent=e.message;logout.disabled=false;}});logout.classList.add('profile-logout');
 const icon=path=>vector([['path',{d:path}]]);
 const decorate=(card,path)=>card.prepend(icon(path));
 const orderCount=el('strong',{},'…'),savedAmount=el('strong',{},'…'),orders=link('','/sifarislerim','profile-stat');
 orders.append(icon('M6 5h12l2 15H4z M9 6V3h6v3'),orderCount,el('span',{},'Sifariş'));orders.setAttribute('aria-label','Sifarişlərimə bax');
 const savings=el('div',{class:'profile-stat','aria-disabled':'true'},icon('M5 10l3-4h7l4 4v7h-3v3h-3v-3H9v3H6v-5H3v-5z'),savedAmount,el('span',{},'Qənaət'));
 const stats=el('div',{class:'profile-summary-stats'},orders,savings),topup=button('Balansı artır',()=>window.MirpanelNavigation?window.MirpanelNavigation.go('/balans'):location.assign('/balans'),true);
 topup.classList.add('profile-topup');
 const balance=el('section',{class:'profile-balance'},el('div',{},el('h2',{},'Balans'),el('strong',{},Number.isSafeInteger(p.balanceCents)?money(p.balanceCents):'Məlumat yoxdur')),topup);
 decorate(latest,'M6 5h12l2 15H4z M9 6V3h6v3');decorate(subscription,'M5 5h14v15H5z M8 2v6 M16 2v6 M5 10h14');
 hero.append(stats,balance,editor);
 if(p.emailVerified===false){
  const verify=button('E-poçtu təsdiqlə',async()=>{verify.disabled=true;status.textContent='';try{const {requestEmailConfirmation}=await import('/community-assets/auth-forms.js?v=code-queue-20261130');if(verify.isConnected)await requestEmailConfirmation();}catch(e){status.textContent=e.message;}finally{verify.disabled=false;}});
  editor.before(el('section',{class:'profile-balance'},el('div',{},el('strong',{},'E-poçt təsdiqlənməyib')),verify));
 }
 const support=el('div',{class:'profile-support-slot',hidden:''});
 if(readOnly){
  summary.textContent='Hesab məlumatlarına bax';summary.setAttribute('aria-label',summary.textContent);
  for(const control of [avatar,edit,changeCover,topup,logout,save])control.setAttribute('data-view-disabled','');
  for(const input of form.querySelectorAll('input'))input.readOnly=true;
 }
 app.replaceChildren(el('div',{class:'profile-layout'},hero,support,el('div',{class:'profile-content'},identity,copyStatus,status,el('div',{class:'profile-info-grid'},latest,subscription),logout)),avatarInput,coverInput,avatarDialog);paint();
 if(!readOnly){const marketing=el('section');hero.append(marketing);disposeMarketing=mountMarketingPreference(marketing);}
 if(!readOnly){
  const desktop=matchMedia('(min-width:1024px)');
  let loaded=false;
  const input=el('input',{type:'checkbox',disabled:true}),feedback=el('span',{role:'status'});
  const line=el('label',{class:'purchase-privacy-choice'},input,el('span',{},'Adımı son alışlarda göstərmə'),feedback);
  line.hidden=true;hero.append(line);
  const load=async()=>{
   line.hidden=!desktop.matches||!loaded;
   if(!desktop.matches||loaded||!input.isConnected)return;
   try{const value=await api('/api/community/purchase-privacy');loaded=true;input.checked=value.anonymous;input.disabled=false;line.hidden=!desktop.matches;}catch{}
  };
  input.addEventListener('change',async()=>{
   input.disabled=true;feedback.textContent='';
   try{const value=await api('/api/community/purchase-privacy',{anonymous:input.checked});input.checked=value.anonymous;}
   catch{input.checked=!input.checked;feedback.textContent='Seçim saxlanmadı. Yenidən cəhd edin.';}
   finally{input.disabled=false;}
  });
  desktop.addEventListener('change',load);
  const dispose=window.mirpanelProfileDispose;
  window.mirpanelProfileDispose=()=>{desktop.removeEventListener('change',load);dispose();};
  void load();
 }
 window.dispatchEvent(new CustomEvent('mirpanel:profile-support-slot',{detail:support}));
 async function summaryData(){
  latest.replaceChildren(el('h2',{},'Son sifariş'),el('div',{class:'account-card-pending','aria-busy':'true','aria-label':'Son sifariş məlumatı'}));
  try{const r=await api('/api/community/profile-summary');orderCount.textContent=Number.isSafeInteger(r.orderCount)?String(r.orderCount):'—';savedAmount.textContent=Number.isSafeInteger(r.savingsCents)?money(r.savingsCents):'Məlumat yoxdur';latest.replaceChildren(el('h2',{},'Son sifariş'));decorate(latest,'M6 5h12l2 15H4z M9 6V3h6v3');if(!r.latestOrder)latest.append(el('strong',{},'Hələ yoxdur'),link('Məhsullara bax','/mehsul','profile-products'));else{const o=r.latestOrder;latest.append(el('strong',{},o.product_title),el('p',{},o.plan_name),el('p',{},'№ '+o.order_code+' · '+Number(o.amount).toFixed(2)+' '+o.currency));}}
  catch{if(latest.isConnected){orderCount.textContent='—';savedAmount.textContent='Məlumat yoxdur';latest.replaceChildren(el('h2',{},'Son sifariş'),button('Yenidən cəhd et',summaryData));}}
 }
 void summaryData();
}
