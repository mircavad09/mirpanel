// Shared parts of the customer's profile sections (Sifarişlərim, Kodlarım and the rest). The storefront
// serves this file as /account-kit.mjs, the server as /community-assets/account-kit.js, so each side
// always runs with its own release. Look: account-design.css.
const P={usr:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',box:'<path d="m3 7 9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10"/>',key:'<circle cx="15.5" cy="8.5" r="5"/><path d="m12 12-8.5 8.5M6 18l2 2"/>',cal:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',card:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h3"/>',bar:'<path d="M3 20h18M6 20v-7M12 20V9M18 20V4"/>',out:'<path d="M9 21H4V3h5M13 7l5 5-5 5M8 12h12"/>',wal:'<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M15 12.5h3M4 7l11-3v2"/>',bell:'<path d="M6 10a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20h4"/>',pen:'<path d="m4 16 11-11 4 4L8 20H4z"/>',img:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m3 17 6-5 4 3 3-4 5 5"/>',copy:'<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4V4h11v1"/>',rt:'<path d="m9 6 6 6-6 6"/>',dn:'<path d="m6 9 6 6 6-6"/>',mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 7 9-7"/>',eye:'<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',ok:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',no:'<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>',ck:'<path d="m5 12 5 5 9-10"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',ls:'<path d="M4 7h16M7 12h10M10 17h4"/>',dl:'<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',ig:'<rect x="4" y="4" width="16" height="16" rx="5"/><circle cx="12" cy="12" r="3.5"/><path d="M16.5 7.5h.01"/>',fb:'<circle cx="12" cy="12" r="9"/><path d="M15 8h-1.5a2 2 0 0 0-2 2v11M9 13h5.5"/>',tt:'<path d="M13 4v11.5a3.5 3.5 0 1 1-3.5-3.5M13 4c.5 3 2.5 4.5 5 4.5"/>',hide:'<path d="M3 3l18 18M10 6c7-1 12 6 12 6a15 15 0 0 1-3 3.5M6 8a15 15 0 0 0-4 4s3.5 6 10 6c1.5 0 2.8-.3 4-.8"/>',lock:'<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',cam:'<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',crown:'<path d="m3 8 5 4 4-7 4 7 5-4-2 11H5z"/>',sr:'<circle cx="11" cy="11" r="7"/><path d="m16 16 5 5"/>',head:'<path d="M4 14v-2a8 8 0 0 1 16 0v2M4 13h3v6H4zM17 13h3v6h-3zM20 19c0 2-3 2.5-6 2.5"/>',plus:'<path d="M12 5v14M5 12h14"/>',re:'<path d="M20 8a8 8 0 1 0 0 8M20 3v5h-5"/>',doc:'<path d="M6 3h9l4 4v14H6zM9 12h7M9 16h7"/>',warn:'<path d="M12 3 2 21h20zM12 10v5M12 18h.01"/>',x:'<path d="M6 6l12 12M18 6 6 18"/>',pig:'<path d="M5 10l3-4h7l4 4v6h-3v3h-3v-3H9v3H6v-4L3 13z"/>',cart:'<path d="M3 4h3l3 11h9l3-8H7"/><circle cx="10" cy="19.5" r="1.3"/><circle cx="17" cy="19.5" r="1.3"/>',swap:'<path d="M4 9h14l-4-4M20 15H6l4 4"/>'};
export const icon=(name,size=18,width=1.7)=>'<svg class="mpa-i" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+width+'" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+(P[name]||'')+'</svg>';
export const escapeHtml=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function node(tag,attrs={},...children){
 const n=document.createElement(tag);
 for(const [k,v] of Object.entries(attrs||{})){
  if(v==null||v===false)continue;
  if(k==='html')n.innerHTML=v;else if(k.startsWith('on'))n.addEventListener(k.slice(2),v);else n.setAttribute(k,v===true?'':String(v));
 }
 n.append(...children.flat().filter(c=>c!=null&&c!==false));return n;
}
export const glyph=(name,size,width)=>node('span',{class:'mpa-g',html:icon(name,size,width),'aria-hidden':'true'}).firstChild;
export const money=cents=>Number.isSafeInteger(cents)?(cents/100).toFixed(2).replace('.',',').replace(/\B(?=(\d{3})+,)/g,' ')+' ₼':'—';
export const months=['yanvar','fevral','mart','aprel','may','iyun','iyul','avqust','sentyabr','oktyabr','noyabr','dekabr'];
const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
// "23 dekabr · 19:07" in Baku time; a calendar day has no hour.
export function when(value){
 if(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value))return dayText(value);
 const at=value==null?NaN:+new Date(value);if(!Number.isFinite(at))return '';
 const p=Object.fromEntries(clock.formatToParts(at).map(x=>[x.type,x.value]));
 return Number(p.day)+' '+months[p.month-1]+' · '+p.hour+':'+p.minute;
}
export const dayText=value=>{const m=/^\d{4}-(\d{2})-(\d{2})$/.exec(value||'');return m?Number(m[2])+' '+months[m[1]-1]:'';};
const bakuDay=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Baku',dateStyle:'short'});
export const dayOf=value=>{const at=+new Date(value);return Number.isFinite(at)?bakuDay.format(at):'';};
// The year appears only when the day alone would be read as a different one.
export const dayName=value=>dayText(value)+(dayText(value)&&Math.abs(Date.parse(value)-Date.parse(dayOf(Date.now())))>330*86400000?' '+value.slice(0,4):'');
export const button=(text,run,cls='mpa-b',name)=>node('button',{type:'button',class:cls,onclick:run},name?glyph(name,15,2):null,text);
export const linkTo=(text,href,cls='mpa-b',name)=>node('a',{href,class:cls},name?glyph(name,15,2):null,text);
// Product pictures come as full addresses or as the shop's own relative paths.
export function pictureUrl(value){
 try{const u=new URL(value,location.origin+'/');return typeof value==='string'&&value.trim()&&(u.protocol==='https:'||u.origin===location.origin)&&!u.username&&!u.password?u.href:'';}catch{return '';}
}
export const picture=(url,fallback)=>{
 const spare=pictureUrl(fallback),src=pictureUrl(url)||spare;
 return '<span class="mpa-im">'+icon('box',19,1.5)+(src?'<img src="'+escapeHtml(src)+'"'+(spare&&spare!==src?' data-image-fallback="'+escapeHtml(spare)+'"':'')+' alt="" decoding="async" loading="lazy" referrerpolicy="no-referrer">':'')+'</span>';
};
export const pictureNode=(url,fallback)=>node('span',{html:picture(url,fallback)}).firstChild;
// One listener per section: a broken picture falls back once, then the drawn box stays.
export function watchPictures(root,signal){
 root.addEventListener('error',e=>{const img=e.target;if(!img.matches?.('.mpa-im img'))return;const next=img.dataset.imageFallback;delete img.dataset.imageFallback;if(next)img.src=next;else img.remove();},{capture:true,signal});
}
export const sectionHead=(name,title,text,...extra)=>node('header',{class:'mpa-c mpa-p mpa-hd'},node('span',{class:'mpa-q'},glyph(name,20)),node('div',{},node('h1',{},title),node('p',{class:'mpa-m'},text)),...extra);
export const emptyCard=(text,...extra)=>node('div',{class:'mpa-c mpa-emp'},node('p',{},text),...extra);
export function searchField(placeholder,value,change){
 const input=node('input',{type:'search',class:'mpa-in',placeholder,'aria-label':placeholder,autocomplete:'off',enterkeyhint:'search',maxlength:80});input.value=value||'';
 input.addEventListener('input',e=>{if(!e.isComposing)change(input.value);});
 return node('label',{class:'mpa-s'},glyph('sr'),input);
}
export function chips(items,active,choose,label){
 return node('div',{class:'mpa-f',role:'group','aria-label':label},items.map(([value,text,count])=>button(count==null?text:text+' '+count,()=>choose(value),'mpa-chip'+(value===active?' on':''))).map((b,i)=>{b.setAttribute('aria-pressed',String(items[i][0]===active));b.dataset.value=items[i][0]??'';return b;}));
}
// Windows of the profile: centred on a computer, from below on a phone. Escape, X and the backdrop
// close it and the focus goes back to the control that opened it.
export function openSheet({title,host=document.body,label=title,signal,onClose}){
 const opener=document.activeElement;let busy=false;
 const dialog=node('dialog',{class:'mpa mpa-sheet','aria-label':label}),close=button('',()=>api.close(),'mpa-cp'),body=node('div',{class:'mpa-bx-body'});
 close.append(glyph('x',20));close.setAttribute('aria-label','Bağla');
 const heading=node('h2',{},title);
 dialog.append(node('div',{class:'mpa-bx'},node('div',{class:'mpa-bx-top'},heading,close),body));
 const api={dialog,body,heading,get open(){return dialog.open;},set busy(value){busy=!!value;close.disabled=busy;},get busy(){return busy;},close(force){if((!busy||force)&&dialog.open)dialog.close();}};
 dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
 let pressed=null;dialog.addEventListener('pointerdown',e=>{pressed=e.target;});
 dialog.addEventListener('click',e=>{if(e.target===dialog&&pressed===dialog)api.close();});
 dialog.addEventListener('close',()=>{dialog.remove();onClose?.();if(opener?.isConnected)opener.focus({preventScroll:true});},{once:true});
 signal?.addEventListener('abort',()=>api.close(true),{once:true});
 host.append(dialog);dialog.showModal();return api;
}
export const sheetActions=(...buttons)=>node('div',{class:'mpa-ac'},buttons);
// The write starts inside the click, so Safari still accepts it while the text is being read.
export async function copyText(value){
 const clipboard=navigator.clipboard;
 if(clipboard?.write&&typeof ClipboardItem==='function'){
  const blob=Promise.resolve(value).then(text=>new Blob([text],{type:'text/plain'}));void blob.catch(()=>{});
  await clipboard.write([new ClipboardItem({'text/plain':blob})]);
 }else if(clipboard?.writeText)await clipboard.writeText(await value);
 else throw Error('Kopyalama mümkün olmadı.');
}
let toastTimer;
export function toast(message){
 let box=document.querySelector('.mpa-toast');
 if(!box){box=node('div',{class:'mpa-toast',role:'status'});document.body.append(box);}
 box.textContent=message;box.classList.add('on');clearTimeout(toastTimer);toastTimer=setTimeout(()=>{box.classList.remove('on');},2600);
}
const codeLine=/^\s*(?:alınmış\s+)?(?:kod|code)(?:\s*\d+)?\s*:\s*(\S.*?)\s*$/iu;
const text=value=>typeof value==='string'&&value.trim()?value:'';
const labelled=/^\s*(e[ -]?poçt|e[ -]?mail|mail|şifrə|parol|password|link|otaq adı|profil|otaq kodu|pin)\s*:\s*(.*?)\s*$/iu;
// The fields a customer copies. Older records only have labelled lines in the message.
export function deliveryFields(d){
 if(d.kind==='voucher'&&Array.isArray(d.codes)&&d.codes.length)return d.codes.map((value,i)=>({key:'code',index:i,label:'Kod',value}));
 const old={};
 for(const line of String(d.text||'').split(/\r?\n/)){
  const m=labelled.exec(line);if(!m||!m[2]||m[2]==='—')continue;
  const key=/^(?:e|mail)/iu.test(m[1])?'email':/^(?:şifrə|parol|password)/iu.test(m[1])?'password':/^(?:otaq kodu|pin)/iu.test(m[1])?'pin':/^link/iu.test(m[1])?null:'profile';
  if(key)old[key]??=m[2];
 }
 const password=text(d.password)||text(old.password);
 const found=[
  {key:'email',label:'E-poçt',value:text(d.email)||text(old.email)},
  {key:'password',label:/^https?:\/\/\S+$/i.test(password)?'Link':'Şifrə',value:password},
  {key:'profile',label:'Otaq adı',value:text(d.netflixRoom?.name)||text(old.profile)},
  {key:'pin',label:'Otaq kodu',value:text(d.netflixRoom?.code)||text(old.pin)}
 ].filter(x=>x.value);
 // A code sold without an account is written as "Kod: …" in its message.
 if(!found.length)for(const line of String(d.text||'').split(/\r?\n/)){const m=codeLine.exec(line);if(m)found.push({key:'code',index:found.length,label:'Kod',value:m[1]});}
 return found;
}
// The delivered text without the lines already shown as fields; nothing else is dropped.
export function deliveryMessage(d,fields=deliveryFields(d)){
 if(d.kind==='voucher'&&Array.isArray(d.codes)&&d.codes.length)return String(d.instructions||'').trim();
 const shown=new Set(fields.map(x=>x.value.trim()));
 return String(d.text||'').replace(/\r\n?/g,'\n').split('\n').filter(line=>{
  if(shown.has(line.trim()))return false;
  const m=labelled.exec(line)||codeLine.exec(line)&&[line,'',codeLine.exec(line)[1]];
  return !m||!(shown.has(m[2])||!m[2]||m[2]==='—');
 }).join('\n').trim();
}
export function instructionNodes(message){
 const out=[];let block=null;
 for(const raw of message.split('\n')){
  const line=raw.trim();if(!line){block=null;continue;}
  const item=/^([-*•]|\d+[.)])\s*(\S.*)$/.exec(line),tag=item?(/^\d/.test(item[1])?'ol':'ul'):'p';
  if(block?.localName!==tag||tag==='p'){
   block=node(tag);if(tag==='ol')block.start=parseInt(item[1],10);out.push(block);
  }
  if(item)block.append(node('li',{},item[2]));else block.append(line);
 }
 return out;
}
// Everything a customer needs from one delivery as plain text: the fields first, then the rules.
export function deliveryText(d){
 const fields=deliveryFields(d),codes=fields.filter(x=>x.key==='code');
 return [codes.length?codes.map(x=>x.value).join('\n'):fields.map(x=>x.label+': '+x.value).join('\n'),deliveryMessage(d,fields)].filter(Boolean).join('\n\n');
}
const guideCaption='Məlumat və təlimat';
function linkGuide(box,guide){
 if(!guide)return;
 const walker=document.createTreeWalker(box,NodeFilter.SHOW_TEXT);let last=null;
 while(walker.nextNode())if(walker.currentNode.data.includes(guideCaption))last=walker.currentNode;
 if(!last)return;
 const at=last.data.lastIndexOf(guideCaption),link=guide();link.textContent=guideCaption;link.classList.add('mpa-link');
 last.replaceWith(last.data.slice(0,at),link,last.data.slice(at+guideCaption.length));
}
// The one green frame of a purchased account or code, used by Sifarişlərim and Kodlarım.
export function credentialFrame({title,delivery:d,guide,copyAll}){
 const fields=deliveryFields(d),message=deliveryMessage(d,fields),status=node('span',{class:'mpa-crb-status',role:'status'});
 let timer;const say=value=>{status.textContent=value;clearTimeout(timer);timer=setTimeout(()=>{status.textContent='';},1800);};
 const copy=async(value,done='Kopyalandı')=>{try{await copyText(value);say(done);}catch{say('Kopyalama alınmadı.');}};
 const all=button('Kopyala',()=>copy(copyAll?copyAll():deliveryText(d)),'mpa-b mpa-sm','copy');all.dataset.copyDelivery='';all.setAttribute('aria-label','Bütün məlumatı kopyala');
 const box=node('div',{class:'mpa-crb browser-delivery-credentials'},node('div',{class:'mpa-crb-top'},node('span',{class:'mpa-m'},title),all));
 if(d.replacement)box.append(node('div',{class:'mpa-new browser-replacement-notice'},glyph('swap',17),node('p',{},node('strong',{},'Əvəzləmə · Yeni hesab · '+when(d.replacement.at)),node('span',{},d.replacement.reason+' Aşağıdakı yeni məlumatlarla daxil olun. Müddətiniz dəyişmir.'))));
 for(const x of fields){
  const b=button('',()=>copy(x.value),'mpa-cp');b.append(glyph('copy',17));b.setAttribute('aria-label',x.key==='code'?'Kod '+(x.index+1)+' kopyala':x.label+' kopyala');
  b.dataset[x.key==='code'?'copyDeliveryCode':'copyDeliveryField']=x.key==='code'?String(x.index):x.key;
  const value=node('b',{},x.value);if(d.replacement&&['email','password'].includes(x.key))value.append(node('small',{class:'mpa-yeni browser-replacement-new'},'YENİ'));
  box.append(node('div',{class:'mpa-k'+(x.label==='Link'?' browser-delivery-link-field':''),'data-field':x.key},node('span',{},x.label),value,b));
 }
 if(d.replacement)for(const entry of d.replacement.history?.length?d.replacement.history:[d.replacement])
  box.append(node('p',{class:'mpa-old browser-replacement-old'},node('small',{},'Köhnə hesab'),node('s',{},entry.oldEmail||'Məlumat saxlanılmayıb')));
 if(message){
  const ins=node('div',{class:'mpa-ins'},instructionNodes(message));linkGuide(ins,guide);box.append(ins);
  void import('/delivery-message.mjs?v=delivery-links-4').then(m=>{if(ins.isConnected||ins.childNodes.length)m.linkDeliveryMessage(ins);}).catch(()=>{});
 }
 box.append(status);return box;
}
// Opens the live chat with the order number already typed. Nothing is sent and an unfinished
// message of the customer stays.
export function openSupport(note){
 if(note){window.MirpanelSupportDraft=note;window.dispatchEvent(new Event('mirpanel:support-draft'));}
 if(window.MirpanelChat?.open)window.MirpanelChat.open();
 else if(window.MirpanelNavigation)void window.MirpanelNavigation.go('/canli-destek');
 else location.assign('/canli-destek');
}
export function ensureDesign(href='/community-assets/account-design.css?v=ms-1'){
 let sheet=document.querySelector('link[data-account-design]');
 if(!sheet){sheet=node('link',{rel:'stylesheet',href,'data-account-design':'','data-shell-persistent':''});document.head.append(sheet);}
 sheet.disabled=false;return sheet;
}
