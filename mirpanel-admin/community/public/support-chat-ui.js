import {mountSupportLinkPicker,appendSupportLinks} from './support-link-picker.js?v=support-y-3';
import {prepareSupportImage,supportImageBytes} from './support-image.js?v=mobile-images-1';
import {problemMessage} from './support-problem-ui.js?v=ss-1';
import {supportAwayTitle,supportAwayText,supportProblemConfirmation,supportProblemPrompt} from './support-staff-display.js?v=ss-1';
import {messageEmoji} from './support-emoji-art.js?v=composer-20261127';
import {linkify} from './support-linkify.js?v=1';
import {mountSupportEmoji} from './support-emoji.js?v=emoji-14';
import {SUPPORT_CHAT_VERSION} from './support-chat-version.js?v=ss-1';
const supportStyle=document.querySelector('link[data-support-chat-v3]');
if(supportStyle)supportStyle.href='/community-assets/support-chat-next.css?v=ss-1';
else{const v3=document.createElement('link');v3.rel='stylesheet';v3.href='/community-assets/support-chat-next.css?v=ss-1';v3.dataset.supportChatV3='';document.head.append(v3);}
if(!document.querySelector('link[data-support-messenger]')){const css=document.createElement('link');css.rel='stylesheet';css.href='/community-assets/support-messenger.css?v=messenger-20261128';css.dataset.supportMessenger='';document.head.append(css);}
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const ICONS={bell:'M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2.2 2.2 0 0 0 4 0',emoji:'M8.5 14.5s1.3 1.8 3.5 1.8 3.5-1.8 3.5-1.8M9 9.5h.01M15 9.5h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',attach:'m21 11.5-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l7.9-7.9',bolt:'M13 2 4.5 13.5H12L11 22l8.5-11.5H12z',wrench:'M14.7 6.3a4.2 4.2 0 0 0-5.5 5.3L3.5 17.3a2.3 2.3 0 0 0 3.2 3.2l5.7-5.7a4.2 4.2 0 0 0 5.3-5.5L15 12l-3-3z',send:'M12 19V5m-6 6 6-6 6 6',reply:'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',close:'M6 6l12 12M18 6 6 18'};
const icon=name=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+ICONS[name]+'"/></svg>';
// A grey line icon before the words of a quick reply; never a coloured emoji.
const withIcon=(node,name)=>{if(name){node.insertAdjacentHTML('afterbegin',icon(name));node.classList.add('sc-with-icon');}return node;};
const locale=new URL(import.meta.url).searchParams.get('locale')||undefined;
const tr=(key,az)=>window.MirpanelTeamI18n?.t?.(key,locale)||az;
const menuText=(key,az,en)=>window.MirpanelTeam?.role==='seller'?en:tr(key,az);
const firstLine=v=>String(v||'').split('\n').find(x=>x.trim())?.trim()||'';
const who=m=>m.name||(m.sender==='bot'?'MirPanel köməkçisi':m.sender==='customer'?tr('chat.customer','Müştəri'):tr('chat.staff','Əməkdaş'));
const quoteTime=m=>m.created_at?' '+new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(m.created_at)):'';
const deleted=()=>tr('chat.deleted','🚫 Bu mesaj silindi');
function quoteContent(host,m,download){
 host.classList.toggle('sc-quote-customer',m.sender==='customer');
 const attachment=m.deleted_at?null:m.attachment,preview=el('span',null,'sc-quote-preview');
 const image=attachment&&IMAGE_MIME.has(attachment.mime),video=attachment?.mime?.startsWith('video/');
 if(m.deleted_at)preview.textContent=deleted();
 else if(image||video){
  const en=window.MirpanelTeam?.role==='seller';
  preview.textContent=image?'🖼 '+(en?'Image':'Şəkil'):tr('chat.video','Video');
 }else{
  const line=firstLine(m.body);
  preview.textContent=attachment?'📄 '+attachment.name:/^(?:🖼\s*)?(?:Translation unavailable|Tərcümə mövcud deyil)[.!]?$/iu.test(line)?'':line;
 }
 if(preview.textContent){preview.dataset.i18nSkip='';host.append(preview);}
 if((image||video)&&download){
  if(image){
   const thumb=el('img',null,'sc-quote-thumbnail');thumb.alt='';host.classList.add('sc-quote-has-thumbnail');host.append(thumb);
   void imageUrl(attachment,download).then(url=>thumb.src=url).catch(()=>thumb.remove());
  }else{
   const thumb=el('video',null,'sc-quote-thumbnail');thumb.muted=true;thumb.preload='metadata';host.classList.add('sc-quote-has-thumbnail');host.append(thumb);
   void download(attachment.id).then(file=>{
    const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(file.base64),c=>c.charCodeAt(0))],{type:file.mime}));
    thumb.onloadeddata=thumb.onerror=()=>URL.revokeObjectURL(url);thumb.src=url+'#t=0.1';
   }).catch(()=>thumb.remove());
  }
 }
}

export function highlightSupportMessage(node){
 node.classList.remove('sc-message-highlight');void node.offsetWidth;
 node.classList.add('sc-message-highlight');
 setTimeout(()=>node.classList.remove('sc-message-highlight'),1600);
}
// One composer for the customer widget and the team chat: rounded box, emoji + file on the left, yellow send on the right.
// templates (team only): async ()=>[{text}] — ⚡ button and "/" open a searchable list; a click puts the text into the box.
// An unsaved quick reply is offered once, in the first chat opened after the page loads.
let draftResumed=false;
// The composer on screen: a change saved by one that was rebuilt meanwhile is shown here.
let refreshQuickReplies=null;
export const resumeQuickReplyDraft=()=>{draftResumed=false;};
export function supportComposer(form,text,{state={},upload,download,error,changed=()=>{},templates=null,quickStrip=false,problemTemplate=null,inviteTemplate=null,linkCatalog=null}){
 form.classList.add('sc-compose');
 const quote=el('div',null,'sc-quote'),preview=el('div',null,'sc-preview'),bar=el('div',null,'sc-bar'),tools=el('div',null,'sc-tools'),emoji=el('button',null,'sc-tool sc-emoji-button'),attach=el('button',null,'sc-tool sc-attach'),input=el('input'),picker=el('div',null,'sc-emojis');
 emoji.innerHTML=icon('emoji');attach.innerHTML=icon('attach');
 emoji.type=attach.type='button';emoji.setAttribute('aria-label','Emoji seç');attach.setAttribute('aria-label','Şəkil əlavə et');emoji.title=tr('chat.emoji','Emoji');attach.title='Şəkil əlavə et';emoji.setAttribute('aria-expanded','false');input.type='file';input.accept='image/*';input.hidden=true;picker.hidden=true;
 tools.append(emoji,attach,input);const submit=form.querySelector('button[type=submit]');
 bar.append(tools,text);let quick=null,sheet=null;
 if(templates){quick=el('button',null,'sc-tool sc-templates-button');quick.type='button';quick.innerHTML=icon('bolt');quick.setAttribute('aria-label',tr('chat.templates','Hazır mesajlar'));quick.title=tr('chat.templates','Hazır mesajlar');quick.setAttribute('aria-expanded','false');bar.append(quick);}
 if(submit){submit.replaceChildren();submit.insertAdjacentHTML('afterbegin',icon('send'));submit.classList.add('sc-send');bar.append(submit);}
 form.prepend(quote,preview,bar);bar.after(picker);
 const links=linkCatalog?mountSupportLinkPicker({form,tools,bar,state,load:linkCatalog,changed,paint,error}):null;
 const problemNote=problemTemplate?el('div',null,'sc-quote sc-problem-note'):null;
 if(problemNote){
  const label=el('span','','sc-quote-text'),cancel=el('button',null,'sc-quote-close');
  cancel.innerHTML=icon('close');cancel.type='button';cancel.setAttribute('aria-label','Problem formunu ləğv et');
  problemNote.sync=()=>{
   problemNote.hidden=!state.problemPrompt;const invite=state.problemPrompt==='notify';
   label.textContent='“'+(invite?'Bildirişləri aktiv et':'Məhsulu seç')+'” düyməsi əlavə olunacaq';
   cancel.setAttribute('aria-label',invite?'Bildiriş dəvətini ləğv et':'Problem formunu ləğv et');
  };
  cancel.onclick=()=>{delete state.problemPrompt;changed();paint();text.focus({preventScroll:true});};
  problemNote.append(label,cancel);quote.after(problemNote);
 }
 async function addFiles(files){
  if(state.preparing||state.edit)return;
  const preparing=Symbol();
  state.preparing=preparing;changed();paint();error('');
  try{
   for(const original of files){
    try{
     const file=await prepareSupportImage(original),base64=await supportImageBytes(file);
     if(state.preparing!==preparing||state.edit)return;
     state.files=[...(state.files||[]),{file,base64,uploadId:crypto.randomUUID()}];state.file=state.files[0].file;
    }catch(e){if(state.preparing===preparing)error(e.message);}
   }
  }finally{if(state.preparing===preparing){delete state.preparing;changed();paint();}}
 }
 const cancelEdit=()=>{if(!state.edit)return;text.value=state.edit.previous;delete state.edit;changed();paint();text.focus({preventScroll:true});};
 function paint(){
  links?.render();
  if(problemNote){if(state.edit||state.file||!text.value.trim())delete state.problemPrompt;problemNote.sync();}
  quote.replaceChildren();quote.hidden=!state.reply&&!state.edit;
  if(!quote.hidden){
   const box=el('div',null,'sc-quote-text'),m=state.reply,card=m?.order||m?.card;
   box.append(el('strong',state.edit?tr('chat.editing','✎ Mesajı düzənlə'):(card?m.body:who(m))+quoteTime(m)));
   if(!state.edit){if(card)box.append(el('span','karta cavab yazırsınız','sc-quote-preview'));else quoteContent(box,m,download);}
   const cancel=el('button',null,'sc-quote-close');cancel.innerHTML=icon('close');cancel.type='button';cancel.setAttribute('aria-label',tr('chat.cancelAction','Ləğv et'));
   cancel.onclick=()=>{if(state.edit){cancelEdit();return;}delete state.reply;changed();paint();text.focus({preventScroll:true});};
   quote.append(box,cancel);
  }
  if(submit&&Boolean(state.edit)!==submit.classList.contains('sc-save-edit')){
   submit.classList.toggle('sc-save-edit',!!state.edit);submit.innerHTML=state.edit?'✓':icon('send');
   submit.setAttribute('aria-label',state.edit?tr('chat.saveEdit','Dəyişikliyi saxla'):tr('chat.send','Göndər'));
  }
  preview.replaceChildren();preview.hidden=(!state.files?.length&&!state.preparing)||!!state.edit;
  if(state.preparing&&!state.edit){const progress=el('progress');progress.setAttribute('aria-label','Şəkil hazırlanır');preview.append(progress);}
  if(!preview.hidden)for(const item of state.files||[]){
   const chip=el('div',null,'sc-file-chip'),f=item.file;
   const img=el('img');img.alt='Şəklin önizləməsi';img.src='data:image/jpeg;base64,'+item.base64;chip.append(img);
   chip.append(el('span',f.name));const remove=el('button','×');remove.type='button';remove.setAttribute('aria-label','Şəkli sil');
   remove.onclick=()=>{state.files=state.files.filter(x=>x!==item);state.file=state.files[0]?.file;changed();paint();};chip.append(remove);preview.append(chip);
  }
 }
 mountSupportEmoji({form,text,button:emoji,host:picker,error});
 attach.onclick=()=>{if(!state.edit&&!state.preparing)input.click();};
 input.onchange=()=>{const f=input.files?.[0];input.value='';if(!f||state.edit)return;void addFiles([f]);};
 text.onpaste=e=>{
  if(state.edit)return;
  const images=[...(e.clipboardData?.items||[])].filter(x=>x.kind==='file').map(x=>x.getAsFile()).filter(Boolean);
  if(!images.length)return;e.preventDefault();void addFiles(images);
 };
 const fill=()=>form.classList.toggle('sc-has-text',!!text.value.trim()||!!state.file||!!state.links?.length);
 // Quick replies: popover above the box (bottom sheet on phones), search, "/" shortcut.
 let list=[],slash=false,active=0;
 // Not plain text: each of these adds its own button to the message.
 const special=[problemTemplate,inviteTemplate].filter(Boolean);
 const strip=quickStrip&&quick?el('div',null,'sc-quick-strip'):null;
 if(strip){strip.hidden=true;form.prepend(strip);}
 function drawStrip(){
  if(!strip||!form.isConnected||strip.hidden)return;
  const title=withIcon(el('strong',tr('chat.templates','Hazır mesajlar')),'bolt');
  const chips=[...special,...list.filter(r=>r.personal)].map(r=>{
   const b=withIcon(el('button',r.text,'sc-quick-chip'),r.icon);b.type='button';b.dataset.i18nSkip='';b.title=r.text;tap(b,()=>pick(r));return b;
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
  const key=JSON.stringify([q,list.map(x=>[x.id,x.text]),!!personal()?.editable]);if(key===drawnKey&&items.firstChild&&!items.querySelector('.sc-template-editor'))return;drawnKey=key;items.replaceChildren();const found=[...special,...list].filter(x=>x.text.toLocaleLowerCase().includes(q));active=Math.min(active,Math.max(0,found.length-1));
  found.forEach((x,i)=>{const b=withIcon(el('button',x.text,'sc-template'),x.icon);b.type='button';if(window.MirpanelTeam)b.dataset.i18nSkip='';b.setAttribute('role','option');b.setAttribute('aria-selected',String(i===active));tap(b,()=>pick(x));
   if(x.personal&&personal()){const row=el('div',null,'sc-template-row');const edit=el('button','✏️','sc-template-tool'),del=el('button','🗑','sc-template-tool');edit.type=del.type='button';edit.title=tr('chat.personalEdit','Redaktə et');del.title=tr('chat.personalDelete','Sil');edit.setAttribute('aria-label',edit.title);del.setAttribute('aria-label',del.title);
    tap(edit,()=>editor(x));tap(del,async()=>{if(del.disabled)return;del.disabled=true;try{await personal().remove(x.id);list=list.filter(y=>y.id!==x.id);drawnKey='';draw('');await refreshQuickReplies();}catch(e){error(e.message);del.disabled=false;}});row.append(b,edit,del);items.append(row);}
   else items.append(b);});
  if(!found.length)items.append(el('p',tr('chat.templateNone','Hazır mesaj tapılmadı'),'sc-template-empty'));
  if(personal()?.editable){const add=el('button',tr('chat.personalAdd','+ Yeni mesaj'),'sc-template-add');add.type='button';tap(add,()=>editor(null));items.append(add);}}
 // Personal replies (team account): add / edit inside the sheet; the server keeps each list per account.
 const personal=()=>window.MirpanelPersonalReplies||null;
 // Unsaved text survives an ended sign-in: this browser tab only, one entry per account.
 const keptKey=()=>personal()?.account?'mirpanel.quick-reply-draft:'+personal().account:null;
 function keepDraft(draft){
  const key=keptKey();if(!key)return;
  try{
   if(draft.text.trim()&&draft.text!==draft.item?.text)sessionStorage.setItem(key,JSON.stringify({requestId:draft.requestId,id:draft.id,text:draft.text,item:draft.item}));
   else dropDraft(draft);
  }catch{}
 }
 function dropDraft(draft){
  const key=keptKey();if(!key)return;
  try{if(JSON.parse(sessionStorage.getItem(key))?.requestId===draft.requestId)sessionStorage.removeItem(key);}catch{}
 }
 function takeKeptDraft(){
  const key=keptKey();if(!key||draftResumed)return;draftResumed=true;
  try{
   const kept=JSON.parse(sessionStorage.getItem(key));
   if(typeof kept?.text!=='string'||typeof kept.requestId!=='string')return;
   state.templateDraft={requestId:kept.requestId,id:kept.id||null,text:kept.text.slice(0,500),item:kept.item||null};state.templatesOpen=true;
  }catch{}
 }
 async function reloadList(){try{list=(await templates({fresh:true}))||[];}catch{list=[];}if(!sheet?.querySelector('.sc-template-editor'))draw(sheet?.querySelector('input')?.value||'');drawStrip();}
 function editor(item){if(!sheet)return;drawnKey='';const items=sheet.querySelector('.sc-template-list'),box=el('form',null,'sc-template-editor'),area=el('textarea'),save=el('button',tr('chat.personalSave','Saxla'),'sc-template-save'),cancel=el('button',tr('chat.personalCancel','Ləğv et'),'sc-template-cancel');
  area.maxLength=500;area.rows=3;
  const same=state.templateDraft?.id===(item?.id||null)?state.templateDraft:null,draft=state.templateDraft=same||{requestId:crypto.randomUUID(),id:item?.id||null,text:item?.text||'',item:item||null};
  area.value=draft.text;state.templatesOpen=true;keepDraft(draft);
  const problem=el('p',null,'sc-template-error');problem.setAttribute('role','alert');
  // The chat may rebuild this composer while a save is on its way: the answer goes to the window open now.
  draft.paint=()=>{problem.textContent=draft.problem||'';problem.hidden=!draft.problem;save.disabled=!!draft.saving;};
  draft.close=()=>{drawnKey='';draw('');};draft.paint();
  const finished=()=>{dropDraft(draft);if(state.templateDraft===draft)delete state.templateDraft;};
  area.oninput=()=>{draft.text=area.value;keepDraft(draft);};area.placeholder=tr('chat.personalPlaceholder','Şəxsi hazır cavab (maks. 500 simvol)');save.type='submit';cancel.type='button';box.append(area,problem,save,cancel);items.replaceChildren(box);area.focus({preventScroll:true});
  tap(cancel,()=>{finished();drawnKey='';draw(sheet.querySelector('input')?.value||'');});
  box.onsubmit=async e=>{e.preventDefault();e.stopPropagation();const v=area.value.trim();if(!v||draft.saving)return;draft.saving=true;draft.problem='';draft.paint();try{const saved=item?await personal().edit(item.id,v):await personal().add(v,draft.requestId);finished();
   // Show it at once (no wait for the reload), then confirm from the server.
   if(saved?.id)list=item?list.map(x=>x.id===item.id?{...x,text:saved.text}:x):[...list.filter(x=>x.id!==saved.id),{id:saved.id,text:saved.text,personal:true}];if(state.templateDraft)return;draft.close();await refreshQuickReplies();}catch(err){draft.saving=false;draft.problem=err.message;draft.paint();}};}
 function closeSheet(){delete state.templatesOpen;if(sheet)sheet.hidden=true;quick?.setAttribute('aria-expanded','false');slash=false;active=0;}
 function pick(item){const problem=special.includes(item);if(problem){if(state.edit)cancelEdit();if(state.file){error((item===inviteTemplate?'Bildiriş dəvətini':'Problem formunu')+' göndərməzdən əvvəl faylı silin.');return;}state.problemPrompt=item===inviteTemplate?'notify':true;}else delete state.problemPrompt;const value=problem?item.body:item.text;text.value=value;closeSheet();text.dispatchEvent(new Event('input',{bubbles:true}));text.focus({preventScroll:true});text.setSelectionRange(value.length,value.length);}
 function keys(e){if(!sheet||sheet.hidden)return false;const opts=[...sheet.querySelectorAll('.sc-template')];if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeSheet();text.focus({preventScroll:true});return true;}
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();active=(active+(e.key==='ArrowDown'?1:-1)+opts.length)%Math.max(1,opts.length);opts.forEach((b,i)=>b.setAttribute('aria-selected',String(i===active)));opts[active]?.scrollIntoView({block:'nearest'});return true;}
  if(e.key==='Enter'&&opts[active]){e.preventDefault();opts[active].click();return true;}return false;}
 if(quick){quick.onclick=()=>{if(sheet&&!sheet.hidden){closeSheet();return;}void openSheet();};
  // A replaced composer shares its state with the new one: it must stop listening, not close the list open there.
  const outside=e=>{if(!form.isConnected){document.removeEventListener('pointerdown',outside);return;}if(sheet&&!sheet.hidden&&!sheet.contains(e.target)&&!quick.contains(e.target)&&e.target!==text)closeSheet();};
  document.addEventListener('pointerdown',outside);}
 text.rows=1;text.addEventListener('input',()=>{if(problemNote){if(!text.value.trim())delete state.problemPrompt;problemNote.sync();}changed();fill();text.style.height='auto';text.style.height=Math.min(112,text.scrollHeight)+'px';
  if(quick){const m=/^\/(.{0,40})$/s.exec(text.value);if(m)void (sheet&&!sheet.hidden&&slash?draw(m[1]):openSheet(m[1],true));else if(slash)closeSheet();}});
 text.addEventListener('keydown',e=>{if(slash&&keys(e))return;if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&matchMedia('(pointer:fine)').matches){e.preventDefault();form.requestSubmit();}});
 form.addEventListener('submit',()=>setTimeout(fill),true);
 if(quick){void Promise.resolve().then(()=>templates()).then(l=>{if(!list.length)list=l||[];drawStrip();}).catch(()=>{});refreshQuickReplies=reloadList;takeKeptDraft();if(state.templatesOpen)queueMicrotask(()=>void openSheet());}
 paint();fill();return {state,edit(m){const previous=state.edit?.previous??text.value;state.edit={id:m.id,previous};text.value=m.body;changed();paint();text.focus({preventScroll:true});},cancelEdit,reply(m,{focus=true}={}){if(state.edit)cancelEdit();state.reply=m;changed();paint();if(focus)text.focus({preventScroll:true});},clear(){delete state.preparing;delete state.reply;delete state.file;delete state.files;delete state.uploadId;delete state.attachmentId;delete state.edit;delete state.problemPrompt;delete state.links;paint();changed();fill();},async payload(snapshot=state,sendFile=upload){if(snapshot.problemPrompt)return {problemAction:snapshot.problemPrompt==='notify'?'notify':'prompt'};if(snapshot.file&&!snapshot.attachmentId){const d=await sendFile({clientId:snapshot.uploadId,name:snapshot.file.name,mime:'image/jpeg',base64:snapshot.base64});snapshot.attachmentId=d.id;}return {...(snapshot.links?.length?{links:snapshot.links.map(x=>({type:x.type,id:x.id}))}:{}),...(snapshot.reply?{[snapshot.reply.order?'orderEventId':'replyTo']:snapshot.reply.id}:{}),...(snapshot.attachmentId?{attachmentId:snapshot.attachmentId}:{})};}};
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
 // The page never grows under two fingers, so a tap on the picture enlarges it.
 img.onclick=()=>box.classList.toggle('is-zoomed');
 document.body.append(box);close.focus({preventScroll:true});return box;
}
// Team member photos: sent once per author (data:image/webp), reused for that author's later messages.
const teamPhotos=new Map();
export function supportMessage(m,{className,reply,download,mediaUrl,jump,own=false,grouped=false,menu=null,rowNode=null,problemForm,notifyInvite,problemOrder,staffLink,linkCatalog}){
 if(m.authorKey&&/^data:image\/webp;base64,[A-Za-z0-9+/=]+$/.test(m.authorAvatar||''))teamPhotos.set(m.authorKey,m.authorAvatar);
 const teamPhoto=m.authorKey?teamPhotos.get(m.authorKey):null;
 const row=rowNode||el('article');
 if(rowNode){for(const attribute of [...row.attributes])row.removeAttribute(attribute.name);row.replaceChildren();}
 row.className=className||'';row.dataset.messageId=m.id;if(m.client_id)row.dataset.clientId=m.client_id;
 if(m.supportNotice){
  row.classList.add('sc-system-notice','sc-support-away');row.append(vector('M20 15.3A9 9 0 0 1 8.7 4 9 9 0 1 0 20 15.3Z','sc-away-icon'));
  const copy=el('div',null,'sc-away-copy');copy.append(el('strong',supportAwayTitle),el('span',supportAwayText));row.append(copy);return row;
 }
 if(m.sender==='system'&&(m.body===supportProblemConfirmation||/^✅?\s*Təşəkkürlər[!,]? Məlumatlar operatora çatdı/i.test(m.body))){
  row.className='sc-system-notice sc-support-problem-thanks';
  const card=el('div',null,'sc-problem-confirmation-card'),mark=el('span',null,'sc-problem-confirmation-icon'),copy=el('div',null,'sc-problem-confirmation-copy');
  mark.setAttribute('aria-hidden','true');mark.append(vector('m5 12 4 4 10-10'));
  copy.append(el('strong','Problem qəbul edildi'),el('span',supportProblemConfirmation.replace(/^✅ /,'')));
  card.append(mark,copy);row.append(card);
  const meta=el('small',null,'sc-problem-confirmation-meta'),ticks=el('span','✓✓','sc-receipt'+(m.read?' is-read':''));
  ticks.setAttribute('aria-label',m.read?'Oxundu':'Çatdırıldı');
  if(m.created_at){const time=el('time',new Date(m.created_at).toLocaleTimeString('az-AZ',{timeZone:'Asia/Baku',hour:'2-digit',minute:'2-digit'}));time.dateTime=m.created_at;meta.append(time);}
  meta.append(ticks);row.append(meta);return row;
 }
 if(m.sender==='system'){row.classList.add('sc-system');const special=/^(MirPanel köməkçisi\n|🌙 Operatorlar )/.test(m.body);if(special){const parts=m.body.split('\n');row.classList.add('sc-system-notice');row.append(el('strong',parts.shift()),el('span',parts.join('\n')));return row;}row.append(linkify(el('span'),m.body==='Əməkdaş yazışmaya qoşuldu.'?'Əməkdaş qoşuldu':m.body));return row;}
 row.classList.toggle('sc-own',own);row.classList.toggle('sc-grouped',grouped);const bubble=el('div',null,'sc-bubble'),name=m.sender==='customer'?(m.name||'Müştəri'):m.sender==='staff'?(m.name||'Əməkdaş'):'MirPanel köməkçisi';
 if((m.sender==='staff'||m.sender==='customer')&&!own){const avatar=el('span',null,'sc-avatar');avatar.setAttribute('aria-label',name);avatar.textContent=name.split(/\s+/).filter(Boolean).map(s=>s[0]).slice(0,2).join('');if(teamPhoto||/^\/api\/team\/avatar\/(?:[a-f0-9-]{36}|owner)\?v=\d+$/i.test(m.avatarUrl||'')||/^\/api\/community\/media\/[a-f0-9-]{36}\.webp$/i.test(m.avatarUrl||'')||/^\/community-assets\/avatar-[a-z]+\.webp$/.test(m.avatarUrl||'')){const img=el('img');img.src=teamPhoto||m.avatarUrl;img.alt='';img.onerror=()=>{img.remove();avatar.textContent=name.split(/\s+/).filter(Boolean).map(s=>s[0]).slice(0,2).join('');};avatar.replaceChildren(img);}row.append(avatar);}
 bubble.append(el('strong',name,'sc-author'));
 if(m.orderReply?.body){const q=el('button',m.orderReply.body,'sc-message-quote sc-quote-jump');q.type='button';q.onclick=()=>jump(m.orderReply.id);bubble.append(q);}
 if(m.reply&&!m.deleted_at){
  const self=m.sender==='customer'&&m.reply.sender==='customer',en=window.MirpanelTeam?.role==='seller';
  const q=el('div',null,'sc-message-quote sc-compact-quote'),go=el('button',m.reply.card?m.reply.body:self?(en?'Self':'Özü'):who(m.reply),'sc-quote-jump');
  go.type='button';go.dataset.i18nSkip='';go.setAttribute('aria-label',en?'Go to original message':'İlkin mesaja keç');go.onclick=()=>jump(m.reply.id);
  q.append(go);if(!m.reply.card)quoteContent(q,m.reply,download);q.onclick=e=>{if(!e.target.closest('a,button'))jump(m.reply.id);};bubble.append(q);
  if(self){row.classList.add('sc-self-reply');row.prepend(bubble.querySelector('.sc-author'));}
 }const isImage=!!(m.attachment&&IMAGE_MIME.has(m.attachment.mime)),caption=isImage?String(m.body||'').trim():'',body=el('p');if(window.MirpanelTeam){body.dataset.i18nSkip='';const quote=bubble.querySelector('.sc-message-quote span');if(quote)quote.dataset.i18nSkip='';}
 // Image messages: no frame; the picture fills the bubble, the time sits on it, a real caption goes below.
 let media=null;if(isImage){bubble.classList.add('sc-has-image');media=el('div',null,'sc-media');media.append(mediaUrl?imageDirect(m.attachment,mediaUrl(m.attachment.id),download):imagePreview(m.attachment,download));bubble.append(media);if(caption&&caption!=='Fayl'&&caption!==m.attachment.name){linkify(body,caption,messageEmoji);body.classList.add('sc-caption');bubble.classList.add('sc-with-caption');bubble.append(body);}}else{linkify(body,m.deleted_at?deleted():m.body||'',messageEmoji);bubble.append(body);}

 if(!m.deleted_at&&m.orderReply?.links?.length){
  appendSupportLinks(bubble,m.orderReply.links,{staff:className?.startsWith('ps-message'),openStaffPage:staffLink,loadStaffCatalog:linkCatalog});
  if(!String(m.body||'').trim()&&!m.attachment&&!m.reply&&!m.orderReply.body){body.remove();row.classList.add('sc-link-only');}
 }
 const customerReport=own&&m.sender==='customer'&&m.problemPayload?.kind==='report'&&!m.deleted_at;
 const problem=problemMessage(m,{customer:customerReport,openForm:problemForm,openOrder:problemOrder,preview:file=>mediaUrl?imageDirect(file,mediaUrl(file.id),download):imagePreview(file,download)});if(problem)bubble.append(problem);
 if(m.problemPayload?.kind==='notify'&&!m.deleted_at&&notifyInvite)bubble.append(notifyInvite(m.problemPayload.greeting===true));
 if(customerReport&&problem){body.remove();row.classList.add('sc-problem-row');}
 if(m.problemPayload?.kind==='prompt'&&problemForm&&/^Zəhmət olmasa, problem olan məhsulu seçin\.$/.test(body.textContent))body.textContent=supportProblemPrompt;
 if(m.attachment&&!isImage){const a=el('button','📎 '+m.attachment.name,'sc-file');a.type='button';a.onclick=async()=>{a.disabled=true;try{const f=await download(m.attachment.id),bytes=Uint8Array.from(atob(f.base64),c=>c.charCodeAt(0)),url=URL.createObjectURL(new Blob([bytes],{type:f.mime})),link=el('a');link.href=url;link.download=f.name;link.rel='noopener';link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}catch(e){a.textContent='Yenidən aç: '+m.attachment.name;a.title=e.message;}finally{a.disabled=false;}};bubble.append(a);}
 const meta=el('small',null,'sc-meta');if(own&&!m.pending&&(m.sender==='customer'||m.sender==='staff')){const receipt=el('span',null,'sc-receipt'+(m.read?' is-read':''));receipt.setAttribute('aria-label',m.read?'Oxundu':'Göndərildi');receipt.append(vector('M1.5 12.5 5.5 16.5 14.5 6M8.5 13.5 11.5 16.5 20.5 6'));meta.append(receipt);}if(m.created_at)meta.append(el('time',new Date(m.created_at).toLocaleTimeString('az-AZ',{timeZone:'Asia/Baku',hour:'2-digit',minute:'2-digit'})));if(m.pending)meta.append(el('span','Göndərilir…','sc-pending'));if(media&&!bubble.classList.contains('sc-with-caption')){meta.classList.add('sc-meta-overlay');media.append(meta);}else bubble.append(meta);row.append(bubble);
 const stamp=meta;
 if(m.edited_at&&!m.deleted_at)(stamp||bubble).append(el('span',' '+tr('chat.edited','düzənləndi'),'sc-edited'));
 if(m.reactions?.length&&!m.deleted_at)reactionBadge(row,bubble,m,menu);
 if(!own&&row.classList.contains('sc-self-reply')){
  const stack=el('div',null,'sc-self-reply-stack'),anchor=bubble.closest('.sc-reaction-anchor')||bubble;
  anchor.replaceWith(stack);stack.append(row.querySelector('.sc-author'),anchor);
 }
 if(m.deleted_at)return row;
 const actions=el('div',null,'sc-message-actions'),copy=el('button',null,'sc-copy');copy.type='button';copy.setAttribute('aria-label','Mesajı kopyala');copy.title='Mesajı kopyala';copy.append(vector('M8 8h12v13H8zM16 8V3H3v13h5'));for(const [id,s] of copyStates)if(s.until<Date.now())copyStates.delete(id);const feedback=el('span',copyStates.get(m.id)?.text||'','sc-copy-state');feedback.setAttribute('role','status');const showCopy=text=>{copyStates.set(m.id,{text,until:Date.now()+1800});if(copyStates.size>100)copyStates.delete(copyStates.keys().next().value);feedback.textContent=text;for(const node of document.querySelectorAll('[data-message-id]'))if(node.dataset.messageId===m.id)node.querySelector('.sc-copy-state')?.replaceChildren(document.createTextNode(text));setTimeout(()=>{if((copyStates.get(m.id)?.until||0)<=Date.now()){copyStates.delete(m.id);for(const node of document.querySelectorAll('[data-message-id]'))if(node.dataset.messageId===m.id)node.querySelector('.sc-copy-state')?.replaceChildren();}},1850);};copy.onclick=async()=>{if(m.attachment&&IMAGE_MIME.has(m.attachment.mime)){const r=await copyImage(()=>imageUrl(m.attachment,download));showCopy(r.text);return;}try{await navigator.clipboard.writeText(m.attachment&&(!m.body||m.body==='Fayl')?m.attachment.name:m.body||'');showCopy(tr('chat.copied','Kopyalandı'));}catch{showCopy(tr('chat.copyFailed','Kopyalama alınmadı'));}};actions.append(copy);
 if(m.id!=='welcome'){const b=el('button',null,'sc-reply');b.innerHTML=icon('reply');b.title=tr('chat.reply','Cavab ver');b.type='button';b.setAttribute('aria-label','Mesaja cavab ver');b.onclick=()=>reply(m.problemPayload?.kind==='report'?{id:m.id,card:true,body:['Problem',m.problemPayload.title,m.problemPayload.orderCode?'№'+m.problemPayload.orderCode:null].filter(Boolean).join(' · ')}:m);actions.append(b);}row.append(actions,feedback);
 if(menu&&m.id!=='welcome'&&!m.pending&&['staff','customer','bot'].includes(m.sender))messageMenu(row,actions,m,{...menu,copy,reply});
 return row;
}
function reactionBadge(row,bubble,m,menu){
 const anchor=el('div',null,'sc-reaction-anchor'),badge=el('button',null,'sc-reactions'),people=el('div',null,'sc-reaction-people');
 const counts=new Map();
 for(const emoji of m.reactions)counts.set(emoji,(counts.get(emoji)||0)+1);
 badge.type='button';badge.textContent=[...counts].map(([emoji,n])=>n===1?emoji:emoji+' '+n).join(' ');
 badge.setAttribute('aria-label',menuText('chat.reactionPeople','Reaksiya verənlər','Reactions')+': '+badge.textContent);
 people.setAttribute('popover','auto');
 for(const {emoji,name} of m.reactionPeople||[])people.append(el('div',emoji+' '+(name||menuText('chat.reactionAnonymous','İstifadəçi','User'))));
 if(!people.childElementCount)people.append(el('div',badge.textContent));
 badge.onclick=async()=>{
  if(menu?.allow&&m.reactions.length===1&&m.reactions[0]===m.myReaction){badge.disabled=true;try{await menu.mutate('react',m,{emoji:m.myReaction});}catch(e){menu.error(e.message);}finally{badge.disabled=false;}return;}
  if(people.matches(':popover-open')){people.hidePopover();return;}
  people.showPopover();const r=badge.getBoundingClientRect();
  people.style.left=Math.max(8,Math.min(r.left,innerWidth-people.offsetWidth-8))+'px';
  people.style.top=(r.bottom+people.offsetHeight+8<=innerHeight?r.bottom+4:Math.max(8,r.top-people.offsetHeight-4))+'px';
 };
 row.classList.add('sc-has-reactions');bubble.replaceWith(anchor);anchor.append(bubble,badge,people);
}
const menuIcons={
 reply:'M9 10V5l-7 7 7 7v-5h5a6 6 0 0 1 6 5v-2a7 7 0 0 0-7-7z',
 copy:'M8 8h12v13H8zM16 8V3H3v13h5',
 edit:'m4 16-1 5 5-1L20 8l-4-4L4 16zM13 7l4 4',
 delete:'M4 7h16M9 7V4h6v3m3 0-1 14H7L6 7m4 3v7m4-7v7'
};
export function messageMenu(row,actions,m,{mutate,edit,error,copy,reply,staff,allow,lift=false,target=()=>row.querySelector('.sc-bubble')}){
 const trigger=el('button','⋯','sc-menu-trigger'),panel=el('div',null,'sc-message-menu');
 trigger.type='button';trigger.setAttribute('aria-label',menuText('chat.messageMenu','Mesaj menyusu','Message menu'));
 panel.setAttribute('popover','auto');trigger.setAttribute('aria-expanded','false');
 panel.addEventListener('toggle',event=>{const open=event.newState==='open';trigger.setAttribute('aria-expanded',String(open));row.classList.toggle('sc-menu-open',open);});
 const list=el('div',null,'sc-menu-items');
 const add=(text,run,container=list,key)=>{
  const button=el('button',text);button.type='button';button.onclick=async()=>{
   panel.hidePopover();
   try{await run();}catch(e){error(e.message);}
  };if(key){button.className='sc-menu-'+key;button.replaceChildren(vector(menuIcons[key]),el('span',text));}container.append(button);return button;
 };
 if(allow){
  const reactions=el('div',null,'sc-menu-reactions');
  for(const emoji of ['👍','💛'])add(emoji,()=>mutate('react',m,{emoji}),reactions).setAttribute('aria-pressed',String(m.myReaction===emoji));
  panel.append(reactions);
 }
 add(menuText('chat.reply','Cavab ver','Reply'),()=>reply(m),list,'reply');
 if(copy)add(menuText('chat.copy','Kopyala','Copy'),()=>copy.click(),list,'copy');
 let editButton,remaining;
 if(staff&&m.own){
  if(!m.attachment){editButton=add(menuText('chat.edit','Düzənlə','Edit'),()=>edit(m),list,'edit');remaining=el('small');editButton.lastChild.append(remaining);}
  add(menuText('chat.delete','Sil','Delete'),async()=>{if(await confirmMessageDelete())await mutate('delete',m);},list,'delete');
 }
 panel.append(list);
 copy?.classList.add('sc-copy-in-menu');actions.append(trigger);row.append(panel);
 function open(){
  if(editButton){
   const mins=Math.ceil((new Date(m.created_at).getTime()+600000-Date.now())/60000);
   editButton.hidden=!(mins>0);
   remaining.textContent=menuText('chat.editMinutes','{n} dəq','{n} min').replace('{n}',mins);
  }
  if(!panel.matches(':popover-open'))panel.showPopover();
  const r=target().getBoundingClientRect();
  const reaction=row.querySelector('.sc-reactions')?.getBoundingClientRect();
  const below=Math.max(r.bottom,reaction?.bottom??r.bottom)+6;
  const above=Math.min(r.top,reaction?.top??r.top)-6;
  panel.style.maxHeight='';
  const pill=panel.querySelector('.sc-menu-reactions');if(pill)pill.style.marginBottom='';
  // The customer's menu holds the message between the reactions and the actions when both fit.
  if(lift){
   const pillHeight=pill?pill.offsetHeight+8:0,side=row.classList.contains('sc-own')?r.right-panel.offsetWidth:r.left;
   if(r.top-pillHeight>=60&&below+list.offsetHeight+8<=innerHeight){
    if(pill)pill.style.marginBottom=below-above-4+'px';
    panel.style.left=Math.max(8,Math.min(side,innerWidth-panel.offsetWidth-8))+'px';panel.style.top=(pill?r.top-pillHeight:below)+'px';return;
   }
  }
  const down=innerHeight-below-8,up=above-8;
  const opensDown=panel.offsetHeight<=down||down>=up;
  panel.style.maxHeight=Math.max(0,opensDown?down:up)+'px';
  const height=panel.offsetHeight;
  const x=row.classList.contains('sc-own')?r.right-panel.offsetWidth:r.left;
  panel.style.left=Math.max(8,Math.min(x,innerWidth-panel.offsetWidth-8))+'px';
  panel.style.top=Math.max(8,Math.min(opensDown?below:above-height,innerHeight-height-8))+'px';
 }
 trigger.onclick=()=>{const r=trigger.getBoundingClientRect();open(r.left,r.bottom);};
 row.addEventListener('contextmenu',e=>{e.preventDefault();open(e.clientX,e.clientY);});
 let hold,start,held=false;
 const cancel=()=>{clearTimeout(hold);hold=null;};
 row.addEventListener('pointerdown',e=>{held=false;if(e.pointerType!=='touch'||e.target.closest('button:not(.sc-image),a'))return;start=[e.clientX,e.clientY];hold=setTimeout(()=>{held=true;open(...start);},450);});
 row.addEventListener('click',e=>{if(held){held=false;e.preventDefault();e.stopPropagation();}},true);
 row.addEventListener('pointermove',e=>{if(start&&Math.hypot(e.clientX-start[0],e.clientY-start[1])>9)cancel();});
 for(const name of ['pointerup','pointercancel','pointerleave'])row.addEventListener(name,cancel);
}
function confirmMessageDelete(){
 return new Promise(resolve=>{
  const dialog=el('dialog',null,'sc-delete-dialog'),form=el('form');
  form.method='dialog';
  const cancel=el('button',tr('chat.cancelAction','Ləğv et')),remove=el('button',tr('chat.delete','Sil'));
  cancel.value='cancel';remove.value='delete';
  form.append(el('p',tr('chat.deleteConfirm','Bu mesajı silmək istəyirsiniz?')),cancel,remove);
  dialog.append(form);document.body.append(dialog);dialog.addEventListener('close',()=>{resolve(dialog.returnValue==='delete');dialog.remove();},{once:true});dialog.showModal();
 });
}
export function supportPendingMessage(p,sender,className,retry){
 const image=p.draft?.file&&p.draft.base64;
 const row=supportMessage({id:'pending:'+p.id,client_id:p.id,sender,body:p.body||'',orderReply:{...(p.draft?.reply?.order?p.draft.reply:{}),links:p.draft?.links?.map(x=>({type:x.type,id:x.id}))},pending:true},{className,own:true,reply:()=>{},download:()=>{},jump:()=>{}});row.dataset.pending=p.id;
 const label=row.querySelector('.sc-pending');label.textContent=p.failed?'⚠ Getmədi':'⏳ göndərilir';
 if(image){
  const url='data:image/jpeg;base64,'+p.draft.base64,photo=el('img'),open=el('button',null,'sc-image sc-pending-image is-ready');
  open.type='button';open.setAttribute('aria-label','Şəkli aç');photo.alt='Şəklin önizləməsi';photo.src=url;open.append(photo);
  open.onclick=()=>openLightbox(url,p.draft.file.name);
  row.querySelector('.sc-bubble > p').before(open);
  if(!p.failed){const progress=el('progress');progress.setAttribute('aria-label','Şəkil yüklənir');label.append(progress);}
 }
 if(p.failed){
  row.classList.add('sc-send-failed');
  const b=el('button','↻ Yenidən göndər','sc-send-retry');
  b.type='button';b.dataset.retry=p.id;
  b.addEventListener('pointerdown',e=>e.preventDefault());
  b.onclick=e=>{e.stopPropagation();retry(p.id);};
  row.querySelector('.sc-bubble').append(b);
  if(p.error){if(image)label.append(el('small',p.error,'sc-image-send-error'));else label.title=p.error;}
 }
 return row;
}

export function supportUpdateBanner(anchor,{hasPending,saveDraft}){
 const button=el('button','Çat yeniləndi · Yenilə','sc-send-banner sc-update-banner');
 button.type='button';button.hidden=true;anchor.before(button);
 button.onclick=()=>{
  if(hasPending()&&!window.confirm('Seçilmiş fayl və ya göndərilməmiş mesaj var. Səhifə yenilənəndə faylı yenidən seçmək və ya mesajı yoxlamaq lazım ola bilər. Davam edilsin?'))return;
  saveDraft();
  location.reload();
 };
 return Object.assign(version=>{if(version)button.hidden=version===SUPPORT_CHAT_VERSION;},{stale:()=>!button.hidden&&!hasPending()});
}
