import {messageEmoji} from './support-emoji-art.js?v=composer-20261127';
import {mountSupportEmoji} from './support-emoji.js?v=emoji-14';
if(!document.querySelector('link[data-support-chat-v3]')){const v3=document.createElement('link');v3.rel='stylesheet';v3.href='/community-assets/support-chat-next.css?v=chat-v7-1';v3.dataset.supportChatV3='';document.head.append(v3);}
if(!document.querySelector('link[data-support-messenger]')){const css=document.createElement('link');css.rel='stylesheet';css.href='/community-assets/support-messenger.css?v=messenger-20261128';css.dataset.supportMessenger='';document.head.append(css);}
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const ICONS={emoji:'M8.5 14.5s1.3 1.8 3.5 1.8 3.5-1.8 3.5-1.8M9 9.5h.01M15 9.5h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',attach:'m21 11.5-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l7.9-7.9',bolt:'M13 2 4.5 13.5H12L11 22l8.5-11.5H12z',send:'M12 19V5m-6 6 6-6 6 6',reply:'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',close:'M6 6l12 12M18 6 6 18'};
const icon=name=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+ICONS[name]+'"/></svg>';
const tr=(key,az)=>window.MirpanelTeamI18n?.t?.(key)||az;
const firstLine=v=>String(v||'').split('\n').find(x=>x.trim())?.trim()||'';
// One composer for the customer widget and the team chat: rounded box, emoji + file on the left, yellow send on the right.
// templates (team only): async ()=>[{text}] — ⚡ button and "/" open a searchable list; a click puts the text into the box.
export function supportComposer(form,text,{state={},upload,error,changed=()=>{},templates=null,quickStrip=false}){
 form.classList.add('sc-compose');
 const quote=el('div',null,'sc-quote'),preview=el('div',null,'sc-preview'),bar=el('div',null,'sc-bar'),tools=el('div',null,'sc-tools'),emoji=el('button',null,'sc-tool sc-emoji-button'),attach=el('button',null,'sc-tool sc-attach'),input=el('input'),picker=el('div',null,'sc-emojis');
 emoji.innerHTML=icon('emoji');attach.innerHTML=icon('attach');
 emoji.type=attach.type='button';emoji.setAttribute('aria-label','Emoji seç');attach.setAttribute('aria-label','Fayl əlavə et');emoji.title=tr('chat.emoji','Emoji');attach.title=tr('chat.attach','Fayl əlavə et');emoji.setAttribute('aria-expanded','false');input.type='file';input.accept='image/jpeg,image/png,application/pdf';input.hidden=true;picker.hidden=true;
 tools.append(emoji,attach,input);const submit=form.querySelector('button[type=submit]');
 bar.append(tools,text);let quick=null,sheet=null;
 if(templates){quick=el('button',null,'sc-tool sc-templates-button');quick.type='button';quick.innerHTML=icon('bolt');quick.setAttribute('aria-label',tr('chat.templates','Hazır mesajlar'));quick.title=tr('chat.templates','Hazır mesajlar');quick.setAttribute('aria-expanded','false');bar.append(quick);}
 if(submit){submit.replaceChildren();submit.insertAdjacentHTML('afterbegin',icon('send'));submit.classList.add('sc-send');bar.append(submit);}
 form.prepend(quote,preview,bar);bar.after(picker);
 function paint(){quote.replaceChildren();quote.hidden=!state.reply;if(state.reply){const who=state.reply.order?tr('chat.order','Sifariş bildirişi'):state.reply.name||(state.reply.sender==='bot'?'MirPanel köməkçisi':state.reply.sender==='customer'?tr('chat.customer','Müştəri'):tr('chat.staff','Əməkdaş'));const box=el('div',null,'sc-quote-text');box.append(el('strong',tr('chat.replyTo','Cavab')+': '+who),el('span',firstLine(state.reply.body).slice(0,120)));quote.append(box);const cancel=el('button',null,'sc-quote-close');cancel.innerHTML=icon('close');cancel.type='button';cancel.setAttribute('aria-label','Cavabı ləğv et');cancel.onclick=()=>{delete state.reply;changed();paint();text.focus({preventScroll:true});};quote.append(cancel);}preview.replaceChildren();preview.hidden=!state.file;if(state.file){if(state.file.type.startsWith('image/')){const img=el('img');img.alt='Seçilmiş şəklin önizləməsi';const url=URL.createObjectURL(state.file);img.src=url;img.onload=img.onerror=()=>URL.revokeObjectURL(url);preview.append(img);}preview.append(el('span',state.file.name));const remove=el('button','×');remove.type='button';remove.setAttribute('aria-label','Faylı sil');remove.onclick=()=>{if(state.uploading)return;delete state.file;delete state.uploadId;delete state.attachmentId;changed();paint();};preview.append(remove);}}
 mountSupportEmoji({form,text,button:emoji,host:picker,error});
 attach.onclick=()=>{if(!state.uploading)input.click();};
 input.onchange=()=>{const f=input.files?.[0];input.value='';if(!f)return;if(!['image/jpeg','image/png','application/pdf'].includes(f.type)){error('Bu fayl formatı dəstəklənmir. JPG, PNG və ya PDF seçin.');return;}if(f.size>5*1024*1024){error('Fayl 5 MB-dan böyükdür. Daha kiçik fayl seçin.');return;}state.file=f;state.uploadId=crypto.randomUUID();delete state.attachmentId;changed();paint();};
 const fill=()=>form.classList.toggle('sc-has-text',!!text.value.trim()||!!state.file);
 // Quick replies: popover above the box (bottom sheet on phones), search, "/" shortcut.
 let list=[],slash=false,active=0;
 const strip=quickStrip&&quick?el('div',null,'sc-quick-strip'):null;
 if(strip){strip.hidden=true;form.prepend(strip);}
 function drawStrip(){
  if(!strip||!form.isConnected||strip.hidden)return;
  const title=el('strong','⚡ '+tr('chat.templates','Hazır mesajlar'));
  const chips=list.filter(r=>r.personal).map(r=>{
   const b=el('button',r.text,'sc-quick-chip');b.type='button';b.dataset.i18nSkip='';b.title=r.text;tap(b,()=>pick(r.text));return b;
  });
  if(personal()?.editable){
   const add=el('button',tr('chat.quickNew','+ Yeni'),'sc-quick-add');add.type='button';
   tap(add,async()=>{await openSheet();if(sheet&&!sheet.hidden)editor(null);});chips.push(add);
  }
  strip.replaceChildren(title,...chips);
 }
 if(strip){
  text.addEventListener('focus',()=>{strip.hidden=false;drawStrip();});
  text.addEventListener('blur',()=>{strip.hidden=true;});
 }
 async function openSheet(filter='',fromSlash=false){
  if(!quick)return;slash=fromSlash;
  if(!sheet){sheet=el('div',null,'sc-template-sheet');sheet.setAttribute('role','dialog');sheet.setAttribute('aria-label',tr('chat.templates','Hazır mesajlar'));sheet.dataset.teamNoTranslate='';const search=el('input',null,'sc-template-search');search.type='search';search.placeholder=tr('chat.templateSearch','Axtar…');search.setAttribute('aria-label',tr('chat.templateSearch','Axtar…'));const items=el('div',null,'sc-template-list');items.setAttribute('role','listbox');sheet.append(search,items);search.oninput=()=>draw(search.value);search.onkeydown=e=>keys(e);form.append(sheet);}
  sheet.hidden=false;quick.setAttribute('aria-expanded','true');const search=sheet.querySelector('input');search.hidden=fromSlash;search.value=fromSlash?'':filter;
  // The chat view may rebuild this composer (read receipts, polling): remember the open list so it survives.
  if(!fromSlash)state.templatesOpen=true;
  // Draw the prefetched list at once, then refresh it.
  if(list.length)draw(slash?(/^\/(.*)$/s.exec(text.value)?.[1]||''):search.value);
  try{list=(await templates())||[];}catch{list=list||[];}drawStrip();
  if(sheet.hidden)return;if(sheet.querySelector('.sc-template-editor'))return;
  if(state.templateDraft){editor(state.templateDraft.item);return;}
  draw(slash?(/^\/(.*)$/s.exec(text.value)?.[1]||''):search.value);if(!fromSlash)search.focus({preventScroll:true});
 }
 // Touch: the press must not blur the input (the phone keyboard closing moved the list, so the tap missed),
 // and a refresh must not swap the buttons under the finger (see drawnKey). The action runs on click.
 function tap(b,fn){b.addEventListener('pointerdown',e=>{if(e.button<=0)e.preventDefault();});b.addEventListener('click',()=>fn());}
 let drawnKey='';
 function draw(filter){if(!sheet)return;const items=sheet.querySelector('.sc-template-list'),q=String(filter||'').toLocaleLowerCase();
  // Same filter, same rows, same mode: keep the buttons (a refresh must not swap them under a finger).
  const key=JSON.stringify([q,list.map(x=>[x.id,x.text]),!!personal()?.editable]);if(key===drawnKey&&items.firstChild&&!items.querySelector('.sc-template-editor'))return;drawnKey=key;items.replaceChildren();const found=list.filter(x=>x.text.toLocaleLowerCase().includes(q));active=Math.min(active,Math.max(0,found.length-1));
  found.forEach((x,i)=>{const b=el('button',x.text,'sc-template');b.type='button';if(window.MirpanelTeam)b.dataset.i18nSkip='';b.setAttribute('role','option');b.setAttribute('aria-selected',String(i===active));tap(b,()=>pick(x.text));
   if(x.personal&&personal()){const row=el('div',null,'sc-template-row');const edit=el('button','✏️','sc-template-tool'),del=el('button','🗑','sc-template-tool');edit.type=del.type='button';edit.title=tr('chat.personalEdit','Redaktə et');del.title=tr('chat.personalDelete','Sil');edit.setAttribute('aria-label',edit.title);del.setAttribute('aria-label',del.title);
    tap(edit,()=>editor(x));tap(del,async()=>{if(del.disabled)return;del.disabled=true;try{await personal().remove(x.id);list=list.filter(y=>y.id!==x.id);drawnKey='';draw('');await reloadList();}catch(e){error(e.message);del.disabled=false;}});row.append(b,edit,del);items.append(row);}
   else items.append(b);});
  if(!found.length)items.append(el('p',tr('chat.templateNone','Hazır mesaj tapılmadı'),'sc-template-empty'));
  if(personal()?.editable){const add=el('button',tr('chat.personalAdd','+ Yeni mesaj'),'sc-template-add');add.type='button';tap(add,()=>editor(null));items.append(add);}}
 // Personal replies (team account): add / edit inside the sheet; the server keeps each list per account.
 const personal=()=>window.MirpanelPersonalReplies||null;
 async function reloadList(){try{list=(await templates({fresh:true}))||[];}catch{list=[];}draw(sheet?.querySelector('input')?.value||'');drawStrip();}
 function editor(item){if(!sheet)return;drawnKey='';const items=sheet.querySelector('.sc-template-list'),box=el('form',null,'sc-template-editor'),area=el('textarea'),save=el('button',tr('chat.personalSave','Saxla'),'sc-template-save'),cancel=el('button',tr('chat.personalCancel','Ləğv et'),'sc-template-cancel');
  area.maxLength=500;area.rows=3;area.value=state.templateDraft?.id===(item?.id||null)?state.templateDraft.text:item?.text||'';state.templateDraft={id:item?.id||null,text:area.value,item:item||null};state.templatesOpen=true;area.oninput=()=>{state.templateDraft.text=area.value;};area.placeholder=tr('chat.personalPlaceholder','Şəxsi hazır cavab (maks. 500 simvol)');save.type='submit';cancel.type='button';box.append(area,save,cancel);items.replaceChildren(box);area.focus({preventScroll:true});
  tap(cancel,()=>{delete state.templateDraft;drawnKey='';draw(sheet.querySelector('input')?.value||'');});
  box.onsubmit=async e=>{e.preventDefault();e.stopPropagation();const v=area.value.trim();if(!v)return;save.disabled=true;try{const saved=item?await personal().edit(item.id,v):await personal().add(v);delete state.templateDraft;
   // Show it at once (no wait for the reload), then confirm from the server.
   drawnKey='';if(saved?.id){list=item?list.map(x=>x.id===item.id?{...x,text:saved.text}:x):[...list,{id:saved.id,text:saved.text,personal:true}];draw('');}await reloadList();}catch(err){error(err.message);save.disabled=false;}};}
 function closeSheet(){delete state.templatesOpen;if(sheet)sheet.hidden=true;quick?.setAttribute('aria-expanded','false');slash=false;active=0;}
 function pick(value){text.value=value;closeSheet();text.dispatchEvent(new Event('input',{bubbles:true}));text.focus({preventScroll:true});text.setSelectionRange(value.length,value.length);}
 function keys(e){if(!sheet||sheet.hidden)return false;const opts=[...sheet.querySelectorAll('.sc-template')];if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeSheet();text.focus({preventScroll:true});return true;}
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();active=(active+(e.key==='ArrowDown'?1:-1)+opts.length)%Math.max(1,opts.length);opts.forEach((b,i)=>b.setAttribute('aria-selected',String(i===active)));opts[active]?.scrollIntoView({block:'nearest'});return true;}
  if(e.key==='Enter'&&opts[active]){e.preventDefault();opts[active].click();return true;}return false;}
 if(quick){quick.onclick=()=>{if(sheet&&!sheet.hidden){closeSheet();return;}void openSheet();};
  document.addEventListener('pointerdown',e=>{if(sheet&&!sheet.hidden&&!sheet.contains(e.target)&&!quick.contains(e.target)&&e.target!==text)closeSheet();});}
 text.rows=1;text.addEventListener('input',()=>{changed();fill();text.style.height='auto';text.style.height=Math.min(112,text.scrollHeight)+'px';
  if(quick){const m=/^\/(.{0,40})$/s.exec(text.value);if(m)void (sheet&&!sheet.hidden&&slash?draw(m[1]):openSheet(m[1],true));else if(slash)closeSheet();}});
 text.addEventListener('keydown',e=>{if(slash&&keys(e))return;if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&matchMedia('(pointer:fine)').matches){e.preventDefault();form.requestSubmit();}});
 form.addEventListener('submit',()=>setTimeout(fill),true);
 if(quick){void Promise.resolve().then(()=>templates()).then(l=>{if(!list.length)list=l||[];drawStrip();}).catch(()=>{});if(state.templatesOpen)queueMicrotask(()=>void openSheet());}
 paint();fill();return {state,reply(m,{focus=true}={}){state.reply=m;changed();paint();if(focus)text.focus({preventScroll:true});},clear(){delete state.reply;delete state.file;delete state.uploadId;delete state.attachmentId;paint();changed();fill();},async payload(snapshot=state,sendFile=upload){if(snapshot.file&&!snapshot.attachmentId){const p=el('progress');p.setAttribute('aria-label','Fayl yüklənir');preview.append(p);try{const base64=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=()=>reject(Error('Fayl oxunmadı.'));r.readAsDataURL(snapshot.file);});const d=await sendFile({clientId:snapshot.uploadId,name:snapshot.file.name,mime:snapshot.file.type,base64});snapshot.attachmentId=d.id;}finally{p.remove();}}return {...(snapshot.reply?{[snapshot.reply.order?'orderEventId':'replyTo']:snapshot.reply.id}:{}),...(snapshot.attachmentId?{attachmentId:snapshot.attachmentId}:{})};}};
}
const vector=(path,cls='')=>{const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('fill','none');s.setAttribute('stroke','currentColor');s.setAttribute('stroke-width','1.7');s.setAttribute('aria-hidden','true');if(cls)s.setAttribute('class',cls);const p=document.createElementNS(s.namespaceURI,'path');p.setAttribute('d',path);s.append(p);return s;};
const copyStates=new Map();
// Images inside the chat: loaded through the same authorised file endpoint (download), shown from a blob URL.
// Only these server-sniffed types are shown inline; anything else stays a file card.
const IMAGE_MIME=new Set(['image/png','image/jpeg','image/webp','image/gif']);
const imageUrls=new Map();
async function imageUrl(att,download){
 if(!imageUrls.has(att.id))imageUrls.set(att.id,(async()=>{const f=await download(att.id);if(!IMAGE_MIME.has(f.mime))throw Error('not image');const bytes=Uint8Array.from(atob(f.base64),c=>c.charCodeAt(0));return URL.createObjectURL(new Blob([bytes],{type:f.mime}));})().catch(e=>{imageUrls.delete(att.id);throw e;}));
 return imageUrls.get(att.id);
}
const lazy=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){lazy.unobserve(e.target);e.target._load?.();}},{rootMargin:'200px'}):null;
// Team side: the picture is a plain image URL (binary, cached, native lazy loading); the JSON/base64
// download stays as the fallback. Click opens it full screen.
function imageDirect(att,url,download){
 const b=el('button',null,'sc-image');b.type='button';b.setAttribute('aria-label',tr('chat.imageOpen','Şəkli aç')+': '+att.name);
 const img=el('img');img.alt=att.name;img.decoding='async';img.loading='lazy';img.src=url;b.append(img);
 img.addEventListener('load',()=>b.classList.add('is-ready'),{once:true});
 img.addEventListener('error',()=>{b.replaceWith(imagePreview(att,download));},{once:true});
 b.onclick=()=>openLightbox(url,att.name);
 return b;
}
function imagePreview(att,download){
 const b=el('button',null,'sc-image');b.type='button';b.setAttribute('aria-label',tr('chat.imageOpen','Şəkli aç')+': '+att.name);
 const img=el('img');img.alt=att.name;img.decoding='async';img.loading='lazy';b.append(img);
 b._load=()=>{imageUrl(att,download).then(url=>{img.src=url;b.classList.add('is-ready');}).catch(()=>{b.classList.add('is-failed');b.textContent='📎 '+att.name;});};
 if(lazy)lazy.observe(b);else b._load();
 b.onclick=()=>void imageUrl(att,download).then(url=>openLightbox(url,att.name)).catch(()=>{});
 return b;
}
// Copy the picture itself: PNG through a canvas, then the async clipboard. No clipboard → long-press hint.
export const COPY_TEXT={ok:'Şəkil kopyalandı',hint:'Şəkli saxlamaq üçün barmağınızı basıb saxlayın',fail:'Kopyalama alınmadı'};
const copyText=k=>tr('chat.image'+k[0].toUpperCase()+k.slice(1),COPY_TEXT[k]);
export async function copyImage(getUrl){
 if(!navigator.clipboard?.write||typeof ClipboardItem!=='function')return {ok:false,text:copyText('hint')};
 try{
  // The blob is built inside the ClipboardItem promise so Safari keeps the user gesture.
  const png=(async()=>{const url=await getUrl();const img=new Image();img.src=url;await img.decode();const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;c.getContext('2d').drawImage(img,0,0);return await new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(Error('png')),'image/png'));})();
  await navigator.clipboard.write([new ClipboardItem({'image/png':png})]);return {ok:true,text:copyText('ok')};
 }catch{return {ok:false,text:copyText('fail')};}
}
export function openLightbox(url,name){
 document.querySelector('.sc-lightbox')?.remove();
 const box=el('div',null,'sc-lightbox'),img=el('img'),cap=el('div',name,'sc-lightbox-name'),close=el('button','✕','sc-lightbox-close');
 box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.setAttribute('aria-label',name);box.dataset.teamNoTranslate='';
 img.src=url;img.alt=name;close.type='button';close.setAttribute('aria-label',tr('chat.imageClose','Bağla'));
 // Top bar: Kopyala / Yüklə, and a status line. The img stays a real element (right-click "Copy image", long-press menu).
 const bar=el('div',null,'sc-lightbox-bar'),copyBtn=el('button',tr('chat.imageCopy','Kopyala'),'sc-lightbox-copy'),save=el('a',tr('chat.imageDownload','Yüklə'),'sc-lightbox-download'),state=el('div','','sc-lightbox-state');
 copyBtn.type='button';save.href=url;save.download=name||'sekil.png';state.setAttribute('role','status');bar.append(copyBtn,save);
 const doCopy=async()=>{const r=await copyImage(async()=>url);state.textContent=r.text;};copyBtn.onclick=e=>{e.stopPropagation();void doCopy();};
 box.append(bar,img,cap,state,close);
 const html=document.documentElement,prev=html.style.overflow;html.style.overflow='hidden';document.body.classList.add('sc-lightbox-open');
 const done=()=>{box.remove();html.style.overflow=prev;document.body.classList.remove('sc-lightbox-open');document.removeEventListener('keydown',key,true);};
 const key=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();done();}else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='c'&&!String(getSelection()||'')){e.preventDefault();void doCopy();}};
 close.onclick=done;box.onclick=e=>{if(e.target===box)done();};document.addEventListener('keydown',key,true);
 document.body.append(box);close.focus({preventScroll:true});return box;
}
// Team member photos: sent once per author (data:image/webp), reused for that author's later messages.
const teamPhotos=new Map();
export function supportMessage(m,{className,reply,download,mediaUrl,jump,own=false,grouped=false}){
 if(m.authorKey&&/^data:image\/webp;base64,[A-Za-z0-9+/=]+$/.test(m.authorAvatar||''))teamPhotos.set(m.authorKey,m.authorAvatar);
 const teamPhoto=m.authorKey?teamPhotos.get(m.authorKey):null;
 const row=el('article',null,className);row.dataset.messageId=m.id;if(m.client_id)row.dataset.clientId=m.client_id;
 if(m.sender==='system'){row.classList.add('sc-system');row.append(el('span',m.body==='Əməkdaş yazışmaya qoşuldu.'?'Əməkdaş qoşuldu':m.body));return row;}
 row.classList.toggle('sc-own',own);row.classList.toggle('sc-grouped',grouped);const bubble=el('div',null,'sc-bubble'),name=m.sender==='customer'?(m.name||'Müştəri'):m.sender==='staff'?(m.name||'Əməkdaş'):'MirPanel köməkçisi';
 if((m.sender==='staff'||m.sender==='customer')&&!own){const avatar=el('span',null,'sc-avatar');avatar.setAttribute('aria-label',name);avatar.textContent=name.split(/\s+/).filter(Boolean).map(s=>s[0]).slice(0,2).join('');if(teamPhoto||/^\/api\/team\/avatar\/(?:[a-f0-9-]{36}|owner)\?v=\d+$/i.test(m.avatarUrl||'')||/^\/api\/community\/media\/[a-f0-9-]{36}\.webp$/i.test(m.avatarUrl||'')||/^\/community-assets\/avatar-[a-z]+\.webp$/.test(m.avatarUrl||'')){const img=el('img');img.src=teamPhoto||m.avatarUrl;img.alt='';img.onerror=()=>{img.remove();avatar.textContent=name.split(/\s+/).filter(Boolean).map(s=>s[0]).slice(0,2).join('');};avatar.replaceChildren(img);}row.append(avatar);}
 bubble.append(el('strong',name,'sc-author'));
 if(m.orderReply)bubble.append(el('div',m.orderReply.body,'sc-message-quote'));
 if(m.reply){const q=el('button',null,'sc-message-quote');q.append(el('strong',m.reply.sender==='customer'?tr('chat.customer','Müştəri'):m.reply.sender==='bot'?'MirPanel köməkçisi':tr('chat.staff','Əməkdaş')),el('span',firstLine(m.reply.body)));q.type='button';q.setAttribute('aria-label','İlkin mesaja keç');q.onclick=()=>jump(m.reply.id);bubble.append(q);}const isImage=!!(m.attachment&&IMAGE_MIME.has(m.attachment.mime)),caption=isImage?String(m.body||'').trim():'',body=el('p');if(window.MirpanelTeam){body.dataset.i18nSkip='';const quote=bubble.querySelector('.sc-message-quote span');if(quote)quote.dataset.i18nSkip='';}
 // Image messages: no frame; the picture fills the bubble, the time sits on it, a real caption goes below.
 let media=null;if(isImage){bubble.classList.add('sc-has-image');media=el('div',null,'sc-media');media.append(mediaUrl?imageDirect(m.attachment,mediaUrl(m.attachment.id),download):imagePreview(m.attachment,download));bubble.append(media);if(caption&&caption!=='Fayl'&&caption!==m.attachment.name){messageEmoji(body,caption);body.classList.add('sc-caption');bubble.append(body);}}else{messageEmoji(body,m.body||'');bubble.append(body);}

 if(m.attachment&&!isImage){const a=el('button','📎 '+m.attachment.name,'sc-file');a.type='button';a.onclick=async()=>{a.disabled=true;try{const f=await download(m.attachment.id),bytes=Uint8Array.from(atob(f.base64),c=>c.charCodeAt(0)),url=URL.createObjectURL(new Blob([bytes],{type:f.mime})),link=el('a');link.href=url;link.download=f.name;link.rel='noopener';link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}catch(e){a.textContent='Yenidən aç: '+m.attachment.name;a.title=e.message;}finally{a.disabled=false;}};bubble.append(a);}
 const meta=el('small',null,'sc-meta');if(own&&!m.pending&&(m.sender==='customer'||m.sender==='staff')){const receipt=el('span',null,'sc-receipt'+(m.read?' is-read':''));receipt.setAttribute('aria-label',m.read?'Oxundu':'Göndərildi');receipt.title=m.read?'Oxundu':'Göndərildi';receipt.append(vector('M1.5 12.5 5.5 16.5 14.5 6M8.5 13.5 11.5 16.5 20.5 6'));meta.append(receipt);}if(m.created_at)meta.append(el('time',new Date(m.created_at).toLocaleTimeString('az-AZ',{timeZone:'Asia/Baku',hour:'2-digit',minute:'2-digit'})));if(m.pending)meta.append(el('span','Göndərilir…','sc-pending'));if(media){meta.classList.add('sc-meta-overlay');media.append(meta);}else bubble.append(meta);row.append(bubble);
 const actions=el('div',null,'sc-message-actions'),copy=el('button',null,'sc-copy');copy.type='button';copy.setAttribute('aria-label','Mesajı kopyala');copy.title='Mesajı kopyala';copy.append(vector('M8 8h12v13H8zM16 8V3H3v13h5'));for(const [id,s] of copyStates)if(s.until<Date.now())copyStates.delete(id);const feedback=el('span',copyStates.get(m.id)?.text||'','sc-copy-state');feedback.setAttribute('role','status');const showCopy=text=>{copyStates.set(m.id,{text,until:Date.now()+1800});if(copyStates.size>100)copyStates.delete(copyStates.keys().next().value);feedback.textContent=text;for(const node of document.querySelectorAll('[data-message-id]'))if(node.dataset.messageId===m.id)node.querySelector('.sc-copy-state')?.replaceChildren(document.createTextNode(text));setTimeout(()=>{if((copyStates.get(m.id)?.until||0)<=Date.now()){copyStates.delete(m.id);for(const node of document.querySelectorAll('[data-message-id]'))if(node.dataset.messageId===m.id)node.querySelector('.sc-copy-state')?.replaceChildren();}},1850);};copy.onclick=async()=>{if(m.attachment&&IMAGE_MIME.has(m.attachment.mime)){const r=await copyImage(()=>imageUrl(m.attachment,download));showCopy(r.text);return;}try{await navigator.clipboard.writeText(m.attachment&&(!m.body||m.body==='Fayl')?m.attachment.name:m.body||'');showCopy('Kopyalandı');}catch{showCopy('Kopyalama alınmadı');}};actions.append(copy);
 if(m.id!=='welcome'){const b=el('button',null,'sc-reply');b.innerHTML=icon('reply');b.title=tr('chat.reply','Cavab ver');b.type='button';b.setAttribute('aria-label','Mesaja cavab ver');b.onclick=()=>reply(m);actions.append(b);}row.append(actions,feedback);return row;
}
export function supportPendingMessage(p,sender,className,retry){
 const row=supportMessage({id:'pending:'+p.id,client_id:p.id,sender,body:p.body||'Fayl',orderReply:p.draft?.reply?.order?p.draft.reply:null,pending:true},{className,own:true,reply:()=>{},download:()=>{},jump:()=>{}});row.dataset.pending=p.id;
 if(p.failed){const label=row.querySelector('.sc-pending');label.textContent='Göndərilmədi — ';const b=el('button','Yenidən cəhd et');b.type='button';b.dataset.retry=p.id;b.onclick=()=>retry(p.id);label.append(b);if(p.error)label.title=p.error;}
 return row;
}
