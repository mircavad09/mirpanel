import {tierLabel} from '/community-assets/tier-labels.js';
import {avatarStickers,stickerUrl} from './avatar-stickers.js';
import {initMarketingPreferences} from './marketing-preferences.js?v=consent-1';
import {pushObstacle,currentSubscription,subscribeDevice,pushChanged} from './push-device.js?v=pf-1';
import {node,glyph,button as pill,linkTo,money,when,pictureNode,openSheet,sheetActions,toast,copyText} from './account-kit.js?v=pf-1';

const presets=[['gold','Qızılı'],['blue','Göy'],['red','Qırmızı'],['site','Sayt fonu']],levelIds=['standard','bronze','silver','gold','vip'];
const frames={bronze:'secilmis',silver:'elit',gold:'gold',vip:'vip'},stickerOrder=['pinqvin','robot','pisik','bayqus','ayi'];
const socials=[['instagram','ig','instagram.com/adınız','Instagram'],['facebook','fb','facebook.com/adınız','Facebook'],['tiktok','tt','tiktok.com/@adınız','TikTok']];
const aboutLimit=300,imageTypes='image/jpeg,image/png,image/webp',imageLimit=5242880;
const letters=value=>[...value].length,go=href=>window.MirpanelNavigation?window.MirpanelNavigation.go(href):location.assign(href);
export const daysLeft=days=>days===0?'Bu gün bitir':days+' gün qaldı';

export async function renderProfile({app,state,api,readOnly=false,overview,logout}){
 document.title='Profilim | MirPanel';
 const life=new AbortController(),signal=life.signal;
 let p=state.profile,busy=false,dirty=false,disposeMarketing=null;
 const locked=n=>{if(readOnly)n.setAttribute('data-view-disabled','');return n;};
 const changed=next=>{p=next;state.profile=next;paint();window.dispatchEvent(new CustomEvent('mirpanel:profile-updated',{detail:next}));};

 /* Unsaved text: leaving the page or the section asks first. */
 const protect=e=>{if(dirty||busy){e.preventDefault();e.returnValue='';}};
 const guard=()=>window[dirty||busy?'addEventListener':'removeEventListener']('beforeunload',protect);
 window.addEventListener('mirpanel:before-navigate',e=>{
  if(!busy&&!dirty)return;
  e.preventDefault();showEditor();
  say.textContent=busy?'Saxlanma tamamlanana qədər gözləyin.':'Saxlanmamış dəyişikliklər var. Yadda saxlayın və ya “Ləğv et” seçin.';
 },{signal});
 window.mirpanelProfileDispose=()=>{disposeMarketing?.();window.removeEventListener('beforeunload',protect);life.abort();};

 /* Top card */
 const photo=()=>p.avatarUrl?node('img',{src:p.avatarUrl,alt:''}):glyph('usr',44,1.4);
 const coverClass=preset=>'mpa-cover-'+preset;
 const paintCover=(target,base,preset,url)=>{target.className=base+(url?'':' '+coverClass(preset||'gold'));target.style.backgroundImage=url?'url("'+url+'")':'';};
 const cover=node('div',{class:'mpa-cov'}),changeCover=locked(pill('',()=>openCover(),'mpa-b','img'));
 changeCover.setAttribute('aria-label','Üzlüyü dəyiş');changeCover.setAttribute('aria-haspopup','dialog');changeCover.append(node('span',{},'Üzlüyü dəyiş'));
 const coverArt=node('div'),avatar=locked(pill('',()=>openAvatar(),'mpa-av'));
 avatar.setAttribute('aria-label','Profil şəklini dəyiş');avatar.setAttribute('aria-haspopup','dialog');
 const name=node('h1'),copyId=pill('ID: '+(p.member_number||'—'),async()=>{try{await copyText(String(p.member_number));toast('ID kopyalandı');}catch{toast('Kopyalama alınmadı');}},'mpa-id');
 copyId.append(glyph('copy',14));copyId.setAttribute('aria-label','ID-ni kopyala: '+(p.member_number||'—'));copyId.disabled=!p.member_number;
 function paint(){
  paintCover(cover,'mpa-cov',p.coverPreset,p.coverUrl);
  const art=p.isOwner?'admin':frames[p.tier.id];
  avatar.className='mpa-av'+(art?' art':'');
  avatar.replaceChildren(photo(),art?node('img',{class:'mpa-art',src:'/community-assets/'+art+'-avatar.webp',alt:'',width:360,height:360}):'',node('i',{},glyph('cam',15,2)));
  const crown=glyph('crown',13,2);
  name.replaceChildren(p.display_name,node('span',{class:'mpa-tag y'},crown,p.isOwner?'Admin':tierLabel(p.tier.id)));
 }
 cover.append(changeCover);paint();
 const hero=node('section',{class:'mpa-c'},cover,node('div',{class:'mpa-who'},avatar,
  node('div',{class:'mpa-nm'},name,node('p',{class:'mpa-m'},node('span',{},p.email||'—'),copyId)),
  locked(pill('Redaktə et',()=>{showEditor(true);},'mpa-b','pen'))));

 /* Four numbers, each from the function its own section uses */
 const stat=(icon,label,href)=>{const value=node('b',{},node('span',{class:'mpa-wait','aria-label':'Yüklənir'}));return {value,card:node('a',{class:'mpa-st',href},node('span',{class:'mpa-q'},glyph(icon,19)),node('span',{class:'mpa-x'},node('span',{class:'mpa-m'},label),value))};};
 const orders=stat('box','Sifariş','/profil?tab=sifarislerim'),active=stat('cal','Aktiv abunəlik','/profil?tab=abuneliklerim'),month=stat('bar','Bu ay xərc','/profil?tab=xerclerim');
 const balance=node('b',{},Number.isSafeInteger(p.balanceCents)?money(p.balanceCents):node('span',{class:'mpa-wait'}));
 const stats=node('div',{class:'mpa-sts'},
  node('div',{class:'mpa-st mpa-bal'},node('a',{class:'mpa-bal-link',href:'/profil?tab=odenislerim','aria-label':'Balans, ödənişlərə bax'},node('span',{class:'mpa-q'},glyph('wal',20)),node('span',{class:'mpa-x'},node('span',{class:'mpa-m'},'Balans'),balance)),
   locked(linkTo('Artır','/balans','mpa-b y','plus'))),orders.card,active.card,month.card);

 /* Editor: open by default, inside the page */
 const field=(title,control,...more)=>node('label',{class:'mpa-fl'},title,control,...more);
 const input=attrs=>node('input',{class:'mpa-in',...attrs});
 const box=(...parts)=>node('span',{class:'mpa-ip'},...parts);
 const first=input({required:true,maxlength:40,autocomplete:'given-name'}),last=input({maxlength:40,autocomplete:'family-name'});
 const email=input({type:'email',readonly:true}),phone=input({type:'tel',inputmode:'tel',autocomplete:'tel',placeholder:'50 123 45 67'}),prefix=node('b',{},'+994');
 const verified=node('span',{class:'mpa-mailstate'});
 const link=Object.fromEntries(socials.map(([key,,hint,label])=>[key,input({type:'text',inputmode:'url',autocapitalize:'none',autocomplete:'off',spellcheck:'false',placeholder:hint,'aria-label':label})]));
 const hasAbout=typeof p.about==='string',about=node('textarea',{class:'mpa-in',rows:2,placeholder:'Özünüz haqqında qısa yazın'}),count=node('span',{class:'mpa-m mpa-count','aria-hidden':'true'});
 // A number of another country keeps its own code; only Azerbaijani numbers are shown after +994.
 const shownPhone=value=>value?.startsWith('+994')?value.slice(4).replace(/^(\d{2})(\d{3})(\d{2})(\d{2})$/,'$1 $2 $3 $4'):value||'';
 const paintPrefix=()=>{prefix.hidden=/^\s*(\+|00)/.test(phone.value);};
 const countAbout=()=>{const n=letters(about.value);count.textContent=n+' / '+aboutLimit;count.classList.toggle('mpa-red',n>aboutLimit);};
 const error=node('p',{class:'mpa-err',role:'alert'}),say=node('p',{class:'mpa-say',role:'status'});
 const values=()=>JSON.stringify([first,last,phone,...Object.values(link),about].map(i=>i.value));let saved='';
 function reset(){
  first.value=p.first_name??p.display_name.split(' ')[0];last.value=p.last_name??p.display_name.split(' ').slice(1).join(' ');
  email.value=p.email||'';phone.value=shownPhone(p.phone);for(const key in link)link[key].value=(p.social_links?.[key]||'').replace(/^https:\/\//,'');
  about.value=p.about||'';error.textContent='';say.textContent='';paintPrefix();countAbout();saved=values();dirty=false;guard();
 }
 const verify=pill('Təsdiqlə',async()=>{verify.disabled=true;error.textContent='';try{await confirmEmail();}catch(e){error.textContent=e.message;}finally{verify.disabled=false;}},'mpa-link');
 async function confirmEmail(){const {requestEmailConfirmation}=await import('/community-assets/auth-forms.js?v=code-queue-20261130');if(!signal.aborted)await requestEmailConfirmation();}
 if(p.emailVerified===false){verify.setAttribute('aria-label','E-poçtu təsdiqlə');verify.textContent='E-poçtu təsdiqlə';verified.append(readOnly?node('em',{class:'mpa-yellow'},'Təsdiqlənməyib'):verify);}
 else verified.append(node('em',{class:'mpa-green'},glyph('ok',15),'Təsdiqlənib'));
 const save=node('button',{type:'submit',class:'mpa-b y'},'Yadda saxla'),cancel=pill('Ləğv et',()=>{if(!busy){reset();editor.open=false;}});
 const form=node('form',{class:'mpa-ob',novalidate:true},
  node('div',{class:'mpa-n2 pair'},field('Adınız',box(first)),field('Soyadınız',box(last))),
  node('div',{class:'mpa-n2'},field('E-poçt',box(email,verified)),field('Telefon nömrəsi',box(prefix,phone))),
  node('div',{class:'mpa-fl'},'Sosial şəbəkələr',node('div',{class:'mpa-n3'},socials.map(([key,icon])=>box(glyph(icon,17),link[key])))),
  hasAbout?field('Haqqınızda',node('span',{class:'mpa-area'},about),count):null,error,say,
  readOnly?null:sheetActions(cancel,save));
 const summary=node('summary',{class:'mpa-oh'},node('span',{class:'mpa-yellow'},glyph('pen')),node('span',{class:'mpa-x'},node('b',{},readOnly?'Profil məlumatları':'Profili redaktə et')),node('span',{class:'mpa-arr'},glyph('dn')));
 const editor=node('details',{class:'mpa-c mpa-editor',open:true},summary,form);
 if(readOnly)for(const control of form.querySelectorAll('input,textarea'))control.readOnly=true;
 function showEditor(focus){editor.open=true;if(focus===true){editor.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});first.focus({preventScroll:true});}}
 form.addEventListener('input',e=>{if(e.target===phone)paintPrefix();if(e.target===about)countAbout();say.textContent='';dirty=values()!==saved;guard();});
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(busy||readOnly)return;error.textContent='';say.textContent='';
  if(!first.value.trim()){error.textContent='Adınızı yazın.';first.focus();return;}
  if(hasAbout&&letters(about.value)>aboutLimit){error.textContent='“Haqqınızda” ən çox '+aboutLimit+' simvol ola bilər.';about.focus();return;}
  busy=true;guard();save.disabled=cancel.disabled=true;
  const body={firstName:first.value,lastName:last.value,...(phone.value.trim()===shownPhone(p.phone)?{}:{phone:phone.value.trim()}),socialLinks:Object.fromEntries(Object.entries(link).map(([key,i])=>[key,i.value.trim()])),...(hasAbout?{about:about.value}:{})};
  try{const next=await api('/api/community/profile',body);if(signal.aborted)return;changed(next);reset();say.textContent='Yadda saxlanıldı.';toast('Yadda saxlanıldı');}
  catch(e){error.textContent=e.message;}
  finally{busy=false;guard();save.disabled=cancel.disabled=false;}
 });
 reset();

 /* Level path; the thresholds come from the server */
 const path=node('div',{class:'mpa-path',role:'list'}),remaining=node('span',{class:'mpa-m'});
 function paintLevels(levels){
  const ids=levels?.length?['standard',...levels.map(l=>l.id).filter(id=>id!=='standard')]:levelIds,at=Math.max(0,ids.indexOf(p.tier.id));
  path.replaceChildren(...ids.map((id,i)=>node('div',{class:i<=at?'on':'',role:'listitem','aria-current':i===at?'step':null},node('i',{},glyph('crown',14,2)),tierLabel(id))));
 }
 if(p.tier.next)remaining.append(node('b',{class:'mpa-white'},tierLabel(p.tier.next.id)),' səviyyəsinə '+money(p.tier.remainingCents)+' qalıb');else remaining.append('Ən yüksək səviyyə');
 paintLevels();
 const levels=node('section',{class:'mpa-c mpa-p'},node('div',{class:'mpa-t'},node('h2',{},'Səviyyəm'),remaining),path);

 /* Short lists */
 const waiting=()=>Array.from({length:3},()=>node('div',{class:'mpa-r'},node('span',{class:'mpa-im mpa-wait'}),node('span',{class:'mpa-x'},node('span',{class:'mpa-wait'}))));
 const short=(title,href)=>{const rows=node('div',{class:'mpa-rows','aria-busy':'true'},waiting());return {rows,card:node('section',{class:'mpa-c mpa-p'},node('div',{class:'mpa-t'},node('h2',{},title),linkTo('Hamısı →',href,'mpa-link')),rows)};};
 const subs=short('Abunəliklərim','/profil?tab=abuneliklerim'),latest=short('Son sifarişlər','/profil?tab=sifarislerim');
 const nothing=text=>node('div',{class:'mpa-none'},node('p',{class:'mpa-m'},text),linkTo('Məhsullara bax','/mehsul','mpa-b mpa-sm'));
 const subRow=s=>node('div',{class:'mpa-r'},pictureNode(s.image),node('div',{class:'mpa-x'},node('b',{},s.title),node('span',{class:s.days<=5?'mpa-yellow mpa-days':'mpa-green mpa-days'},daysLeft(s.days))),
  s.renewed?node('span',{class:'mpa-tag g'},'Yenilənib'):s.planStopped?linkTo('Bax','/profil?tab=abuneliklerim&subscription='+encodeURIComponent(s.id),'mpa-b mpa-sm')
   :linkTo('Yenilə',s.productId==='netflix'?'/mehsul/netflix-sexsi':'/profil?tab=abuneliklerim&renewSource='+encodeURIComponent(s.id),'mpa-b mpa-sm'));
 const orderRow=o=>node('a',{class:'mpa-r',href:'/profil?tab=sifarislerim&order='+encodeURIComponent(o.orderCode)},pictureNode(o.image,o.imageFallback),node('span',{class:'mpa-x'},node('b',{},o.title),node('span',{class:'mpa-m'},when(o.createdAt))),node('b',{class:'mpa-nw'},Number.isFinite(o.amount)?money(Math.round(o.amount*100)):'—'),node('span',{class:'mpa-m'},glyph('rt',17)));
 const known=value=>Number.isSafeInteger(value)?String(value):'—';
 const failed=node('section',{class:'mpa-c mpa-p mpa-line',hidden:true},node('span',{class:'mpa-m'},'Bəzi rəqəmlər yüklənmədi.'),pill('Yenidən cəhd et',()=>void load(true)));
 async function load(fresh){
  let d=null;failed.hidden=true;
  try{d=await overview(fresh);}catch(e){if(signal.aborted||e.status===401)return;}
  if(signal.aborted)return;
  if(Number.isSafeInteger(d?.balanceCents))balance.textContent=money(d.balanceCents);else if(!Number.isSafeInteger(p.balanceCents))balance.textContent='—';
  orders.value.textContent=known(d?.orderCount);active.value.textContent=known(d?.subscriptionCount);month.value.textContent=money(d?.monthCents);
  if(d)paintLevels(d.levels);
  const retry=()=>node('div',{class:'mpa-none'},node('p',{class:'mpa-m'},'Məlumat yüklənmədi.'),pill('Yenidən cəhd et',()=>void load(true),'mpa-b mpa-sm'));
  subs.rows.replaceChildren(...(d?.soonest?d.soonest.length?d.soonest.map(subRow):[nothing('Aktiv abunəliyiniz yoxdur.')]:[retry()]));
  latest.rows.replaceChildren(...(d?.recentOrders?d.recentOrders.length?d.recentOrders.map(orderRow):[nothing('Hələ sifarişiniz yoxdur.')]:[retry()]));
  for(const rows of [subs.rows,latest.rows])rows.removeAttribute('aria-busy');
  failed.hidden=!!d&&[d.orderCount,d.subscriptionCount,d.monthCents].every(Number.isSafeInteger);
  settingsReady?.(d);
 }

 /* Settings: a switch moves only after the server confirms */
 let settingsReady=null;
 const settings=readOnly||window.MirpanelStorefrontView?null:buildSettings();
 function buildSettings(){
  const row=(icon,title,text,run,toggle)=>{
   const note=node('span',{class:'mpa-m'},text),b=node('button',{type:'button',class:'mpa-r',onclick:run},node('span',{class:'mpa-q'},glyph(icon,19)),node('span',{class:'mpa-x'},node('b',{},title),note),toggle?node('span',{class:'mpa-sw'}):node('span',{class:'mpa-m'},glyph('rt')));
   if(toggle){b.setAttribute('role','switch');b.setAttribute('aria-checked','false');b.disabled=true;}
   return {b,set:on=>b.setAttribute('aria-checked',String(on)),get on(){return b.getAttribute('aria-checked')==='true';},note:value=>{note.textContent=value||text;note.classList.toggle('mpa-yellow',!!value);}};
  };
  const password=row('lock','Şifrəni yenilə','Kod e-poçtunuza gələcək',()=>openPassword());password.b.setAttribute('aria-haspopup','dialog');password.b.disabled=true;
  /* Phone notices: the real state of this browser */
  const push=row('bell','Telefon bildirişləri','Sifariş və operator cavabı',()=>void switchPush(),true);
  const pushApi=(action,body)=>api('/api/community/profile-push/'+action,body);
  async function readPush(){
   const obstacle=pushObstacle();
   try{
    const sub=obstacle?null:await currentSubscription(),now=sub?await pushApi('state',{endpoint:sub.endpoint}):{enabled:false};if(signal.aborted)return;
    push.set(now.enabled);push.note(obstacle||(now.supportOnly?'İndi yalnız operator cavabı gəlir':''));push.b.disabled=!!obstacle;
   }catch(e){if(!signal.aborted){push.set(false);push.b.disabled=false;if(e.status!==401)push.note('Vəziyyət oxunmadı. Yenidən basın');}}
  }
  async function switchPush(){
   if(push.b.disabled)return;push.b.disabled=true;
   try{
    if(push.on){
     const sub=await currentSubscription();if(sub){await pushApi('disable',{endpoint:sub.endpoint});await sub.unsubscribe().catch(()=>{});}
     push.set(false);push.note('');
    }else{
     if(await Notification.requestPermission()!=='granted'){push.note(pushObstacle()||'Bildiriş icazəsi verilmədi');return;}
     const {publicKey}=await pushApi('config'),sub=await subscribeDevice(publicKey),now=await pushApi('enable',{subscription:sub.toJSON()});
     push.set(now.enabled);push.note('');
    }
    pushChanged('profile');
   }catch(e){push.note(e.status?e.message:'Bildiriş qoşulmadı. Yenidən cəhd edin');}
   finally{if(!signal.aborted)push.b.disabled=!!pushObstacle();}
  }
  window.addEventListener('mirpanel:push-changed',e=>{if(e.detail?.source!=='profile')void readPush();},{signal});
  const simple=(control,path,read,body)=>async()=>{
   if(control.b.disabled)return;const next=!control.on;control.b.disabled=true;control.note('');
   try{control.set(read(await api(path,body(next))));}catch(e){control.note(e.status===401?'':'Seçim saxlanmadı. Yenidən cəhd edin');}
   finally{control.b.disabled=false;}
  };
  const reminder=row('cal','Abunəlik xatırlatması','Bitməyə az qalmış e-poçtla xəbər ver',()=>void changeReminder(),true);
  const changeReminder=simple(reminder,'/api/community/subscription-reminders',v=>v.enabled===true,enabled=>({enabled}));
  /* The existing consent record stays the only source of marketing mail */
  const news=row('mail','E-poçt yenilikləri','Endirimlər və yeni məhsullar',async()=>{
   const now=marketingState;if(!now||news.b.disabled)return;news.note('');news.b.disabled=true;
   try{if(now.subscribed)await marketing.disable();else if(!now.emailVerified)await marketing.verify();else marketing.open('profile');}
   catch(e){news.note(e.message);}finally{news.b.disabled=!marketingState||!!marketingState.blocked;}
  },true);
  const marketing=initMarketingPreferences();let marketingState=null;
  disposeMarketing=marketing.subscribe(value=>{marketingState=value;news.b.disabled=!value||!!value.blocked;news.set(!!value?.subscribed&&!value.blocked);news.note(value?.blocked?'Bu ünvana göndəriş bağlıdır':value&&!value.emailVerified?'Əvvəlcə e-poçtunuzu təsdiqləyin':'');});
  void marketing.refresh(true);
  const privacy=row('hide','Son alışlarda adımı gizlət','Saytdakı canlı lentdə',()=>void changePrivacy(),true);
  const changePrivacy=simple(privacy,'/api/community/purchase-privacy',v=>v.anonymous===true,anonymous=>({anonymous}));
  void api('/api/community/purchase-privacy').then(v=>{if(!signal.aborted){privacy.set(v.anonymous===true);privacy.b.disabled=false;}}).catch(()=>{if(!signal.aborted)privacy.note('Seçim yüklənmədi. Səhifəni yeniləyin');});
  settingsReady=d=>{
   const s=d?.settings;password.b.hidden=s?.passwordLogin===false||!s;password.b.disabled=s?.passwordLogin!==true;
   if(s&&s.passwordLogin===null)password.b.hidden=true;
   reminder.b.hidden=!s;reminder.b.disabled=typeof s?.subscriptionReminders!=='boolean';reminder.set(s?.subscriptionReminders===true);
   if(s&&reminder.b.disabled)reminder.note('Seçim yüklənmədi. Səhifəni yeniləyin');
  };
  void readPush();
  return node('section',{class:'mpa-c mpa-p mpa-settings'},node('div',{class:'mpa-t'},node('h2',{},'Tənzimləmələr')),password.b,push.b,reminder.b,news.b,privacy.b);
 }

 /* Windows */
 async function sendPicture(kind,file){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
  try{
   const r=await fetch('/api/community/profile-media?kind='+kind,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/octet-stream'},body:file,signal:controller.signal});
   const v=await r.json();if(!r.ok)throw Error(v.error||'Şəkil saxlanmadı. Yenidən cəhd edin.');return v;
  }catch(e){throw controller.signal.aborted?Error('Şəkil yükləmə gecikdi. Yenidən cəhd edin.'):e;}
  finally{clearTimeout(timer);}
 }
 function pictureSheet({title,kind,preview,choices,label,saveChoice,done}){
  let choice=null,file=null,address=null;
  const sheet=openSheet({title,signal,onClose:()=>{if(address)URL.revokeObjectURL(address);}}),feedback=node('p',{class:'mpa-err',role:'alert'});
  const drop=()=>{if(address)URL.revokeObjectURL(address);address=null;file=null;};
  const picker=node('input',{type:'file',accept:imageTypes,hidden:true,'aria-label':title+' faylı'}),gallery=pill('Qalereyadan seç',()=>picker.click(),'mpa-b','img');
  picker.addEventListener('change',()=>{
   const f=picker.files[0];picker.value='';if(!f)return;feedback.textContent='';
   if(f.size>imageLimit){feedback.textContent='Şəkil maksimum 5 MB ola bilər.';return;}
   drop();file=f;choice=null;address=URL.createObjectURL(f);preview.photo(address);mark();
  });
  const options=choices.map(([id,b])=>{b.addEventListener('click',()=>{drop();choice=id;feedback.textContent='';preview.choice(id);mark();});return b;});
  const cancel=pill('Ləğv et',()=>sheet.close()),ok=pill('Yadda saxla',async()=>{
   if(sheet.busy||!choice&&!file)return;
   sheet.busy=busy=true;guard();for(const b of [ok,cancel,gallery,...options])b.disabled=true;feedback.textContent='';ok.textContent='Saxlanılır…';
   try{const next=file?await sendPicture(kind,file):await saveChoice(choice);if(signal.aborted)return;changed(next);sheet.close(true);toast(done);}
   catch(e){feedback.textContent=e.message||'Şəkil saxlanmadı.';}
   finally{sheet.busy=busy=false;guard();for(const b of [ok,cancel,gallery,...options])b.disabled=false;ok.textContent='Yadda saxla';mark();}
  },'mpa-b y');
  function mark(){choices.forEach(([id,b])=>b.setAttribute('aria-pressed',String(id===(choice??(file?null:preview.current)))));ok.disabled=!choice&&!file;}
  sheet.body.append(preview.box,gallery,picker,node('p',{class:'mpa-strong'},label),node('div',{class:preview.grid},options),feedback,sheetActions(cancel,ok));mark();
 }
 function openAvatar(){
  if(readOnly||busy)return;
  const show=src=>{big.replaceChildren(node('img',{class:'mpa-big',src,alt:'Seçilən şəkil'}));},big=node('div');
  if(p.avatarUrl)show(p.avatarUrl);else big.append(node('span',{class:'mpa-big'},glyph('usr',52,1.4)));
  const ids=stickerOrder.filter(id=>Object.hasOwn(avatarStickers,id));
  pictureSheet({title:'Profil şəkli',kind:'avatar',label:'MirPanel stikerləri',done:'Profil şəkli dəyişdi',
   preview:{box:big,photo:show,choice:id=>show(stickerUrl(id)),grid:'mpa-stk',current:ids.find(id=>stickerUrl(id)===p.avatarUrl)},
   choices:ids.map(id=>[id,node('button',{type:'button',class:'mpa-sticker'},node('img',{src:stickerUrl(id),alt:'',width:60,height:60}),avatarStickers[id])]),
   saveChoice:sticker=>api('/api/community/profile-avatar',{sticker})});
 }
 function openCover(){
  if(readOnly||busy)return;
  const box=node('div');paintCover(box,'mpa-cvp',p.coverPreset,p.coverUrl);
  pictureSheet({title:'Üzlük şəkli',kind:'cover',label:'Hazır üzlüklər',done:'Üzlük dəyişdi',
   preview:{box,photo:url=>paintCover(box,'mpa-cvp',null,url),choice:id=>paintCover(box,'mpa-cvp',id),grid:'mpa-cvs',current:p.coverUrl?null:p.coverPreset},
   choices:presets.map(([id,label])=>[id,node('button',{type:'button',class:'mpa-cover '+coverClass(id),'aria-label':label+' üzlük'})]),
   saveChoice:preset=>api('/api/community/profile-cover',{preset})});
 }
 function openPassword(){
  const policy=state.authFormPolicy||{minPasswordLength:6,maxPasswordLength:128};
  let timer=null;const sheet=openSheet({title:'Şifrəni yenilə',signal,onClose:()=>clearInterval(timer)}),error=node('p',{class:'mpa-err',role:'alert'});
  const cancel=pill('Ləğv et',()=>sheet.close());
  const lock=(value,...controls)=>{sheet.busy=value;for(const c of controls)c.disabled=value;};
  const send=pill('Kodu göndər',async()=>{
   if(sheet.busy)return;lock(true,send,cancel);error.textContent='';
   try{const r=await api('/api/auth/password-code/send',{});codeStep(r.retryAfter||60,r.delayed?'Kod bir az gecikə bilər.':'');}
   catch(e){if(e.code==='PASSWORD_CODE_COOLDOWN')codeStep(e.retryAfter||60,'Kod bir az əvvəl göndərilib.');else error.textContent=e.message;}
   finally{lock(false,send,cancel);}
  },'mpa-b y');
  sheet.body.append(node('p',{class:'mpa-m'},node('b',{class:'mpa-white'},p.email),' ünvanına 6 rəqəmli kod göndərəcəyik.'),error,sheetActions(cancel,send));
  function codeStep(wait,note){
   sheet.heading.textContent='Yeni şifrə';
   const code=input({inputmode:'numeric',autocomplete:'one-time-code',maxlength:6,placeholder:'000000',required:true}),secret=input({type:'password',autocomplete:'new-password',required:true,maxlength:policy.maxPasswordLength}),eye=pill('',()=>{const show=secret.type==='password';secret.type=show?'text':'password';eye.replaceChildren(glyph(show?'hide':'eye',18));eye.setAttribute('aria-label',show?'Şifrəni gizlət':'Şifrəni göstər');},'mpa-cp');
   eye.append(glyph('eye',18));eye.setAttribute('aria-label','Şifrəni göstər');
   const again=pill('Kodu yenidən göndər',async()=>{again.disabled=true;error.textContent='';try{const r=await api('/api/auth/password-code/send',{});info.textContent='Yeni kod göndərildi.';count(r.retryAfter||60);}catch(e){error.textContent=e.message;if(e.retryAfter)count(e.retryAfter);else again.disabled=false;}},'mpa-link');
   const info=node('p',{class:'mpa-m'},note||'Kodu '+p.email+' ünvanına göndərdik. Kod 10 dəqiqə etibarlıdır.');
   function count(seconds){clearInterval(timer);const until=Date.now()+seconds*1000;const tick=()=>{const left=Math.ceil((until-Date.now())/1000);again.disabled=left>0;again.textContent=left>0?'Kodu yenidən göndər · '+left+' san.':'Kodu yenidən göndər';if(left<=0)clearInterval(timer);};timer=setInterval(tick,1000);tick();}
   const ok=node('button',{type:'submit',class:'mpa-b y'},'Şifrəni yenilə'),stop=pill('Ləğv et',()=>sheet.close());
   const form=node('form',{class:'mpa-bx-body',novalidate:true},info,field('E-poçta gələn kod',box(code)),field('Yeni şifrə (ən azı '+policy.minPasswordLength+' simvol)',box(secret,eye)),again,error,sheetActions(stop,ok));
   form.addEventListener('submit',async e=>{
    e.preventDefault();if(sheet.busy)return;error.textContent='';const digits=code.value.replace(/\D/g,'');
    if(digits.length!==6){error.textContent='6 rəqəmli kodu yazın.';code.focus();return;}
    if(secret.value.length<policy.minPasswordLength){error.textContent='Şifrə ən azı '+policy.minPasswordLength+' simvol olmalıdır.';secret.focus();return;}
    lock(true,ok,stop);
    try{await api('/api/auth/password-code/verify',{code:digits,password:secret.value});secret.value=code.value='';sheet.close(true);toast('Şifrə yeniləndi. Digər cihazlardakı girişlər bağlandı.');}
    catch(e){error.textContent=e.message;}finally{lock(false,ok,stop);}
   });
   error.textContent='';sheet.body.replaceChildren(form);count(wait);code.focus();
  }
 }

 const exit=locked(pill('Çıxış',()=>logout?.(),'mpa-lo','out'));exit.setAttribute('aria-haspopup','dialog');
 app.replaceChildren(node('div',{class:'mpa-list'},hero,stats,failed,editor,levels,
  settings?node('div',{class:'mpa-two'},node('div',{class:'mpa-list'},subs.card,latest.card),settings):node('div',{class:'mpa-two'},subs.card,latest.card),exit));
 void load(false);
}
