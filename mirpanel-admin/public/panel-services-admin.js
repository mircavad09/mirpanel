const $=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const money=cents=>(Number(cents)/100).toFixed(2).replace('.',',')+' ₼';
const paths={
 edit:'M15 5l4 4M4 20l4-1L21 6l-4-4L4 15l-1 5Z',check:'M4 12l5 5L20 6',
 balance:'M3 8V6l14-3v5M3 8h18v12H3zM21 12h-6v4h6',connection:'M2 8q10-9 20 0M6 12q6-6 12 0M10 16q2-2 4 0M12 20v-.2',
 active:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 17l3 3 5-6',count:'M5 4h14v17H5zM9 2h6v4H9zM9 11h6M9 15h4',
 sales:'M4 20V9M10 20V4M16 20v-7M2 20h20',profit:'M3 18l6-7 4 4 8-10M14 5h7v7'
};
function icon(key){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS(svg.namespaceURI,'path');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');path.setAttribute('d',paths[key]);svg.append(path);return svg;
}
const logos={
 shopee:'<rect fill="#ef4f2e" width="40" height="40" rx="9"/><path fill="none" stroke="#fff" stroke-width="2" d="M14 14v-2a6 6 0 0 1 12 0v2"/><path d="M7 13h26l-1 21H8Z"/><path stroke="#ef4f2e" fill="none" stroke-width="2" d="M25 18q-9-5-10 1c0 5 11 3 10 8q-2 5-11 1"/>',
 kwai:'<rect width="40" height="40" rx="9" fill="#ff7300"/><g stroke="white" stroke-width="3" fill="none"><circle cx="14" cy="12" r="5"/><circle cx="26" cy="12" r="5"/><rect x="9" y="19" width="15" height="13" rx="3"/><path d="m25 24 6-4v11l-6-4z"/></g>',
 spotify:'<circle cx="20" cy="20" r="20" fill="#1ed760"/><path stroke="#101115" fill="none" stroke-width="3" stroke-linecap="round" d="M7 14q13-4 26 2M9 20q11-3 21 2M11 26q9-2 17 2"/>',
 bluesky:'<path fill="#168aff" d="M20 19C15 10 1-2 2 10c1 10 1 12 12 12C0 24 16 44 20 28c4 16 20-4 6-6 11 0 11-2 12-12 1-12-13 0-18 9"/>',
 threads:'<rect width="40" height="40" rx="9" fill="#050505"/><path fill="none" stroke="white" stroke-width="3" d="M33 15C29-1 3 1 6 23c3 21 34 10 26-1-5-7-21-4-16 2 6 7 15-11 5-12q-4-1-7 3"/>',
 coinmarketcap:'<circle cx="20" cy="20" r="19" fill="#316dff"/><path fill="none" stroke="white" stroke-width="3" d="M5 24q9-19 10-9v10l10-13v10q0 9 10-2"/>',
 fiverr:'<circle cx="20" cy="20" r="20" fill="#1dbf73"/><path d="M9 14h4q0-9 10-8v5q-5-1-5 3h11v16h-5V19h-6v11h-5V19H9Z"/><circle cx="26.5" cy="9" r="2.8"/>',
 trustpilot:'<path fill="#00b67a" d="M20 1l5 14h15L28 24l4 14-12-9-12 9 4-14L0 15h15z"/>',
 likee:'<path fill="#ff3169" d="M20 36 4 20A10 10 0 0 1 20 7a10 10 0 0 1 16 13z"/><path fill="#ffb500" d="M4 20 19 6l4 4L8 24z"/><path fill="#9345ff" d="M14 30 37 9l1 7-20 18z"/>',
 snapchat:'<rect width="40" height="40" rx="9" fill="#fffc00"/><path stroke="#161616" stroke-width="1.6" d="M11 17C9 1 31 1 29 17l5-1-4 6 5 6-9 2q-6 7-12 0l-9-2 5-6-4-6z"/>',
 all:'<path fill="#ffd026" d="M3 5h15v14H3zm19 0h15v14H22zM3 23h15v14H3zm19 0h15v14H22z"/>',
 whatsapp:'<circle fill="#25d366" cx="20" cy="20" r="20"/><path fill="none" stroke="#fff" stroke-width="2.5" d="m6 34 2-7a14 14 0 1 1 5 5Z"/><path d="M14 12q-3 2-1 7 4 8 12 9 5 0 4-4l-5-3-2 3q-5-2-6-6l2-2-2-5z"/>',
 twitch:'<rect width="40" height="40" rx="9" fill="#9146ff"/><path fill-rule="evenodd" d="M6 5h29v19l-8 8h-6l-6 5v-5H6zm6 3v17h6v5l5-5h5l4-4V8z"/><path d="M19 12h3v8h-3zm7 0h3v8h-3z"/>',
 linkedin:'<rect width="40" height="40" rx="7" fill="#0a66c2"/><circle cx="10" cy="10" r="3"/><path d="M7 16h6v17H7zm10 0h5v2q2-3 6-3 6 0 6 8v10h-6V23q0-6-5-2v12h-6Z"/>',
 googlemaps:'<path fill="#4285f4" d="M7 7A16 16 0 0 1 24 1L12 15Z"/><path fill="#ea4335" d="m24 1 8 5L9 25Q0 12 7 7l5 7Z"/><path fill="#fbbc04" d="M32 6 10 26l5 6 19-20Z"/><path fill="#34a853" d="M32 6q8 12-6 24l-6 10-6-10Z"/><circle cx="20" cy="15" r="6" fill="#181a1e"/>',
 digər:'<rect width="40" height="40" rx="10" fill="#6366d9"/><circle cx="10" cy="20" r="3"/><circle cx="20" cy="20" r="3"/><circle cx="30" cy="20" r="3"/>',
 instagram:'<rect width="40" height="40" rx="12" fill="none"/><g stroke="white" stroke-width="2.6" fill="none"><rect x="6" y="6" width="28" height="28" rx="8"/><circle cx="20" cy="20" r="6.7"/></g><circle cx="28.4" cy="11.7" r="1.9"/>',
 youtube:'<rect x="1" y="7" width="38" height="26" rx="8" fill="#ff0033"/><path d="M17 14v12l10-6Z"/>',
 facebook:'<circle cx="20" cy="20" r="20" fill="#1877f2"/><path d="M23 40V24h5l1-6h-6v-3q0-4 4-4h3V6q-3-1-6-1-8 0-8 10v3h-5v6h5v16Z"/>',
 telegram:'<circle cx="20" cy="20" r="20" fill="#29a8e9"/><path d="M7 19 31 9q2-1 1 3l-4 18q-.5 2-3 1l-8-6q-1-1 1-3l9-9-13 9-7-1q-3-1 0-2"/>',
 x:'<path fill-rule="evenodd" d="M4 5h10l8 11L32 5h4L24 19l13 17H27l-9-12L7 36H3l13-15Zm5 3 20 25h3L12 8Z"/>',
 kick:'<path fill="#53fc18" d="M3 4h11v8h4V8h5V4h13v10h-5v4h-5v4h5v4h5v10H23v-4h-5v-4h-4v8H3Z"/>',
 tiktok:['#25f4ee','#fe2c55','white'].map((fill,i)=>'<path fill="'+fill+'" transform="translate('+[-1.5,1.5,0][i]+' '+[-1,1,0][i]+')" d="M21 4h6q1 8 9 9v6q-6 0-9-3v10a11 11 0 1 1-13-11v6a5 5 0 1 0 7 5Z"/>').join('')
};

const refresh=$('refresh'),arrow=refresh.firstElementChild,editor=$('editor'),group=$('group');
const platforms=['TikTok','Instagram','Facebook','YouTube','Telegram','Twitter','WhatsApp','Twitch','Kick','LinkedIn','Google Maps','Digər'];
const states={queued:'Növbədə',sending:'Göndərilir',tracking:'İcradadır',review:'Yoxlanılır',uncertain:'Dəqiqləşdirilir',completed:'Tamamlandı',delivered:'Təhvil verildi',failed:'Rədd edildi'};
const missing='API bağlantısı qurulmayıb';
let csrf,configured=false,rows=[],groups=[],selected='',page=0,busy=false,timer;
for(const n of $('totals').querySelectorAll('strong'))n.parentNode.prepend(icon(n.id));
async function api(body){
 const res=await fetch('/api/admin/panel-services',{cache:'no-store',...(body?{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(body)}:{})});
 if(!res.ok){
  const error=res.status===400?(await res.json()).error:null;
  throw Error(error||([401,403].includes(res.status)?'Admin hesabına yenidən daxil olun.':'Yeniləmək alınmadı. Yenidən cəhd edin.'));
 }
 return res.json();
}
function feedback(text=''){
 (editor.open?$('editStatus'):$('status')).textContent=text;
}
async function run(fn){
 if(busy)return;
 busy=true;feedback();refresh.disabled=true;
 document.querySelector('main').inert=true;
 if(editor.open)editor.querySelector('fieldset').disabled=true;
 try{await fn();}catch(e){feedback(e instanceof TypeError||e instanceof SyntaxError?'Bağlantını yoxlayın.':e.message);}
 finally{
  busy=false;refresh.disabled=!csrf;document.querySelector('main').inert=false;
  if(editor.open)editor.querySelector('fieldset').disabled=false;
 }
}
function button(label,click,cls){
 const n=el('button',label,cls);n.type='button';n.onclick=click;return n;
}
function toggle(label,on,change){
 const b=button('',change,'switch');b.setAttribute('role','switch');b.setAttribute('aria-label',label);
 b.setAttribute('aria-checked',String(on));b.title=on?'Deaktiv et':'Aktiv et';return b;
}
function profit(n,cents){
 n.textContent=cents==null?'—':money(cents);
 n.className=cents==null?'':cents<0?'loss':'gain';
}
function groupSwitch(platform,category){
 const on=!groups.some(g=>g.platform===platform&&g.category===category&&!g.enabled);
 return toggle(category||platform,on,()=>void run(async()=>{
  await api({action:'group',platform,category,enabled:!on});await load();
 }));
}
const display=name=>name==='Twitter'?'X (Twitter)':name||'Hamısı';
const cache='panel-original-v1';
let directory=[],results=null,category='',categoryPlatform='',serviceId='',current=null,term='',sequence=0,debounce;
const pricing=$('pricing');
const fold=s=>s.normalize('NFKC').toLocaleLowerCase('az').replaceAll('ı','i');
function remember(){
 try{localStorage.setItem(cache,JSON.stringify({selected,category,categoryPlatform,serviceId}));}catch{}
}
function menu(type,open){
 const button=$(type==='category'?'chooseCategory':'chooseService');
 $(type+'Menu').hidden=!open;
 button.setAttribute('aria-expanded',String(open));
}
function clearChoice(clearCategory=true){
 sequence++;page=0;serviceId='';current=null;
 $('list').replaceChildren();$('pages').replaceChildren();$('detail').replaceChildren();
 if(clearCategory){category=categoryPlatform='';$('chooseCategory').textContent='Kateqoriya seçin';}
 $('chooseService').disabled=!category;$('chooseService').textContent='Xidmət seçin';
 menu('service',false);menu('category',false);remember();
}
function brand(name){
 const logo=el('span',null,'logo');
 const key=!name?'all':name==='Twitter'?'x':name.toLowerCase().replace(' ','');
 logo.dataset.brand=key;
 if(!Object.hasOwn(logos,key))logo.append(icon('active'));
 else logo.innerHTML='<svg viewBox="0 0 40 40" aria-hidden="true">'+logos[key]+'</svg>';
 return logo;
}
function categoryContent(node,g){
 const label=el('span',null,'category-label');
 for(const part of g.category.split(/(\b(?:NEW|UPDATE)\b|ᴺᴱᵂ|ᵁᴾᴰᴬᵀᴱ)/g)){
  label.append(/^(NEW|UPDATE)$/.test(part.normalize('NFKC'))?el('span',part,'mark'):document.createTextNode(part));
 }
 const extra=g.category.trim().split(/\s/)[0].toLowerCase();
 const name=g.platform==='Digər'&&Object.hasOwn(logos,extra)?extra:g.platform;
 node.replaceChildren(brand(name),label);
}
function drawCategories(){
 const query=fold($('categorySearch').value.trim());
 const visible=(results||directory).filter(g=>(!selected||selected===g.platform)&&fold(g.category).includes(query));
 const list=$('categories');
 list.replaceChildren(...visible.map(g=>{
  const n=button('',()=>{
   clearChoice();category=g.category;categoryPlatform=g.platform;remember();
   categoryContent($('chooseCategory'),g);$('chooseService').disabled=false;$('chooseService').focus();$('chooseService').click();
  });
  categoryContent(n,g);n.append(el('small',g.count));
  n.setAttribute('aria-pressed',String(g.category===category&&g.platform===categoryPlatform));return n;
 }));
 if(!visible.length)list.append(el('p','Kateqoriya tapılmadı.'));
}
function selectPlatform(name){
 const reopen=!$('categoryMenu').hidden;
 selected=name;term='';results=null;$('search').value='';group.elements.platform.value=name;
 clearChoice();showGroups();
 if(reopen)$('chooseCategory').click();
}
function showGroups(){
 const names=[...new Set([...platforms,...directory.map(g=>g.platform),...groups.map(g=>g.platform)])];
 $('platformNames').replaceChildren(...names.map(n=>el('option',n)));
 $('platforms').replaceChildren(...['',...names].map(name=>{
  const card=el('div',null,'platform');
  const logo=brand(name);
  const b=button('',()=>selectPlatform(name));b.setAttribute('aria-pressed',String(selected===name));
  const count=directory.filter(g=>!name||g.platform===name).reduce((n,g)=>n+g.count,0);
  b.append(logo,el('b',display(name)),el('small',count));card.append(b);
  if(name)card.append(groupSwitch(name,''));
  return card;
 }));
 showCategories();
}
function categories(platform){
 const names=new Set([...directory,...groups].filter(g=>g.platform===platform&&g.category).map(g=>g.category));
 $('categoryNames').replaceChildren(...Array.from(names,n=>el('option',n)));
}
function showCategories(){
 const p=group.elements.platform.value.trim(),c=group.elements.category.value.trim();
 categories(p);
 const state=$('groupState');state.replaceChildren();
 if(c&&groups.some(g=>g.platform===p&&g.category===c))state.append(el('span',c),groupSwitch(p,c));
}
group.elements.category.oninput=showCategories;
pricing.onsubmit=e=>{
 e.preventDefault();
 void run(async()=>{
  await api({action:'pricing',unit:Number(pricing.elements.unit.value),usd:pricing.elements.usd.value.trim().replace(',','.')});
  await load();feedback('Saxlanıldı.');
 });
};
function costLabel(s){
 return s.costCents!=null?money(s.costCents):Number(s.rate).toString().replace('.',',')+' '+s.currency;
}
function controls(s){
 const pencil=button('',()=>edit(s),'icon edit');pencil.append(icon('edit'));pencil.setAttribute('aria-label','Redaktə et · '+s.id);
 const on=toggle('Xidmət '+s.id,s.active,()=>{
  if(!s.active&&(s.blockReason||s.needsEdit||!s.reviewed||!s.sale_cents||!s.review_note))return edit(s,true);
  void run(async()=>{
   const y=$('list').scrollTop;
   await api({action:'toggle',id:s.id,active:!s.active});await load();
   if(!$('serviceMenu').hidden)await variants(y);
  });
 });
 return [on,pencil];
}
function supplierFields(s){
 const data={...s.provider.metadata};
 if(s.provider.refill===true)data.Refill=true;
 if(s.provider.cancel===true)data.Cancel=true;
 return Object.entries(data).filter(([,v])=>v!==undefined&&v!==null&&v!=='');
}
const fact=value=>typeof value==='boolean'?(value?'Yes':'No'):String(value);
function price(s){
 const unit=s.provider.metadata?.Unit||s.rate_unit;
 return costLabel(s)+(unit?' / '+unit+(/^\d+$/.test(unit)?' ədəd':''):' · vahid göstərilməyib');
}
function detail(s){
 current=s;serviceId=s.id;remember();
 $('chooseService').textContent=s.id+' · '+s.provider.name;
 const box=$('detail'),title=el('div',null,'bar');
 title.append(el('b',s.provider.name),...controls(s));box.replaceChildren(title);
 const values=el('div',null,'numbers');
 for(const [label,text] of [['Alış',price(s)],['Satış',s.sale_cents?money(s.sale_cents):'—'],['Qazanc',null],['Minimum',s.provider.min],['Maksimum',s.provider.max]]){
  const stat=el('div'),value=el('b',text);
  if(!text)profit(value,s.costCents!=null&&s.sale_cents?Number(s.sale_cents)-s.costCents:null);
  stat.append(el('small',label),value);values.append(stat);
 }
 box.append(values);
 const reason=s.blockReason||(s.needsEdit?'Müştəri üçün adı Azərbaycan dilində yazın.':!s.reviewed?'Qiyməti və satışa uyğunluğu redaktədə təsdiqləyin.':s.enabled===false?'Platforma və ya kateqoriya söndürülüb.':'');
 if(reason)box.append(el('p',reason,'warning'));
 const facts=el('dl',null,'supplier');
 for(const [key,value] of supplierFields(s))facts.append(el('dt',key),el('dd',fact(value)));
 if(facts.childElementCount)box.append(facts);
}
function variant(s){
 const row=el('div',null,'variant');
 const b=button('',()=>{detail(s);menu('service',false);},'select-service');
 const name=el('span',s.provider.name);
 const attrs=supplierFields(s).filter(([k])=>!['Description','Unit'].includes(k));
 if(attrs.length)name.append(el('small',attrs.map(([k,v])=>k+': '+fact(v)).join(' · ')));
 b.append(el('small',s.id,'service-id'),name,el('b',price(s)));
 row.append(b,...controls(s));return row;
}
async function variants(scrollTop=0){
 const token=++sequence,list=$('list');$('pages').replaceChildren();
 list.replaceChildren(el('p','Yüklənir…'));
 try{
  const data=await api({action:'browse',platform:categoryPlatform,category,term,offset:50*page});
  if(token!==sequence)return;
  rows=data.services;list.replaceChildren(...rows.map(variant));
  if(!rows.length)list.append(el('p','Xidmət tapılmadı.'));
  list.scrollTop=scrollTop;
  for(const [step,label] of [[-1,'Əvvəlki'],[1,'Növbəti']]){
   if(page+step>=0&&(page+step)*50<data.total)$('pages').append(button(label,()=>{page+=step;void variants();}));
  }
 }catch{if(token===sequence)list.replaceChildren(el('p','Xidmətlər yüklənmədi. Yenidən cəhd edin.'));}
}
$('chooseCategory').onclick=()=>{
 const open=$('categoryMenu').hidden;menu('service',false);menu('category',open);
 if(open){$('categorySearch').value='';drawCategories();$('categorySearch').focus();$('categories').querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'});}
};
$('categorySearch').oninput=drawCategories;
$('chooseService').onclick=()=>{
 const open=$('serviceMenu').hidden;menu('category',false);menu('service',open);
 if(open)void variants();
};
document.addEventListener('keydown',e=>{if(e.key==='Escape'){menu('category',false);menu('service',false);}});
$('search').oninput=()=>{
 term=$('search').value.trim();clearTimeout(debounce);page=0;results=null;
 const token=++sequence;
 if(category){
  menu('service',true);menu('category',false);
  $('list').replaceChildren();$('pages').replaceChildren();
  debounce=setTimeout(()=>{if(token===sequence)void variants();},240);return;
 }
 menu('category',true);$('categorySearch').value='';
 if(!term)return drawCategories();
 $('categories').replaceChildren(el('p','Axtarılır…'));
 debounce=setTimeout(async()=>{
  if(token!==sequence)return;
  try{
   const data=await api({action:'find',term});
   if(token!==sequence)return;
   results=data.categories;drawCategories();
  }catch{if(token===sequence)feedback('Axtarış alınmadı.');}
 },260);
};
$('manage').onclick=()=>{
 $('directory').hidden=!$('directory').hidden;
 $('manage').setAttribute('aria-expanded',String(!$('directory').hidden));
 if(!$('directory').hidden)group.elements.platform.focus();
};
group.elements.platform.oninput=showCategories;
group.onsubmit=e=>{
 e.preventDefault();
 void run(async()=>{
  await api({action:'group',...Object.fromEntries(new FormData(group)),enabled:true});
  await load();group.elements.category.value='';feedback('Saxlanıldı.');
 });
};
function edit(s,activate=false){
 const menuOpen=!$('serviceMenu').hidden,y=$('list').scrollTop;
 const form=el('form'),fields=el('fieldset'),head=el('header'),notice=el('p');
 notice.id='editStatus';notice.setAttribute('role','alert');
 head.append(el('h2','Xidməti redaktə et · '+s.id),el('small',s.currency));
 form.append(head,fields,notice);categories(s.platform);
 const advanced=el('details',null,'wide'),extra=el('div',null,'extra');
 advanced.append(el('summary','Əlavə ayarlar'),extra);
 for(const [key,value] of [['Orijinal API adı',s.provider.name],['Orijinal kateqoriya',s.provider.category],['Orijinal təsvir',s.provider.metadata?.Description]]){
  const l=el('label',key,'wide'),i=el('textarea');i.readOnly=true;i.value=value??'Göstərilməyib';l.append(i);fields.append(l);
 }
 const prices=el('output');prices.className='wide';
 const amount=c=>c==null?'':(Number(c)/100).toFixed(2).replace('.',',');
 for(const [key,label,value] of [
  ['title','Müştəriyə görünəcək ad',s.title],['sortOrder','Sıra',s.sortOrder],['platform','Platforma',s.customerPlatform||s.platform],['category','Müştəriyə görünəcək kateqoriya',s.customerCategory],
  ['description','Müştəriyə görünəcək təsvir',s.description],['startTime','Başlama müddəti',s.startTime],['refillTime','Bərpa müddəti',s.refillTime],
  ['rateUnit','Qiymət neçə ədəd üçündür?',s.rate_unit],['fx','1 '+s.currency+' neçə manatdır?',s.fx||(s.currency==='AZN'?1:'')],
  ['markupPercent','Qazanc əlavəsi (%)',s.markup_percent||0],['markupFixed','Sabit əlavə (₼)',amount(s.markup_fixed_cents||0)],
  ['sale','Satış qiyməti (₼)',amount(s.sale_cents)],['reviewNote','Qiyməti yoxladığınız mənbə',s.review_note]
 ]){
  const l=el('label',label),i=el(key==='description'?'textarea':key==='rateUnit'?'select':'input');
  if(key==='rateUnit')for(const n of ['','1','100','1000'])i.add(new Option(n||'Seçin',n));
  if(key==='description')l.className='wide';
  if(['fx','sale','markupPercent','markupFixed'].includes(key))i.inputMode='decimal';
  if(key==='sale')i.placeholder='Avtomatik';
  if(['fx','rateUnit','title','platform','category'].includes(key))i.required=true;
  i.name=key;i.value=value??'';
  if(key==='platform'||key==='category')i.setAttribute('list',key+'Names');
  if(key==='platform')i.oninput=()=>categories(i.value.trim());
  l.append(i);
  (['fx','rateUnit','markupPercent','markupFixed','sortOrder'].includes(key)?extra:fields).append(l);
  if(i.required&&!i.value&&extra.contains(i))advanced.open=true;
 }
 fields.append(prices,el('small','Minimum say: '+s.provider.min),el('small','Maksimum say: '+s.provider.max));
 for(const [key,label,checked] of [['recommended','Tövsiyə olunur',s.recommended],['active','Satış aktivdir',s.active||activate],['reviewed','Xidmətin qanuni marketinq məqsədini, vahidini və qiymətini yoxladım',s.reviewed]]){
  const l=el('label',label,'check'),i=el('input');i.type='checkbox';i.name=key;i.checked=checked;
  if(key==='active'&&(s.blockReason||!s.available)){i.disabled=true;i.checked=false;}
  l.prepend(i);fields.append(l);
 }
 if(s.blockReason||s.needsEdit)fields.append(el('p',s.blockReason||'Orijinal adı yoxlayıb müştəri üçün Azərbaycan dilində ad yazın.','warning wide'));
 fields.append(advanced);
 form.addEventListener('invalid',e=>{if(extra.contains(e.target))advanced.open=true;},true);
 fields.append(button('Ləğv et',()=>editor.close()),el('button','Yadda saxla','primary'));
 const value=k=>form.elements[k].value.trim().replace(',','.');
 const cents=k=>Math.round(Number(value(k))*100);
 function preview(){
  const cost=Math.ceil(Number(s.rate)*Number(value('fx'))*100-1e-8);
  const sale=value('sale')?cents('sale'):Math.ceil(cost*(1+Number(value('markupPercent'))/100)-1e-8)+cents('markupFixed');
  prices.className='wide '+(sale<cost?'loss':'gain');
  prices.textContent=Number(value('fx'))>0&&Number.isFinite(sale)?'Alış '+money(cost)+' · Satış '+money(sale)+(sale<cost?' · Zərər ':' · Mənim qazancım ')+money(Math.abs(sale-cost)):'Alış: '+Number(s.rate)+' '+s.currency;
 }
 form.oninput=e=>{if(['markupPercent','markupFixed'].includes(e.target.name))form.elements.sale.value='';preview();};
 form.onsubmit=e=>{
  e.preventDefault();
  if(['sale','markupFixed'].some(k=>value(k)&&!/^\d+(\.\d{1,2})?$/.test(value(k))))return feedback('Qiyməti manatla yazın, məsələn 2,50.');
  const input={action:'save',id:s.id,...Object.fromEntries(new FormData(form)),fx:value('fx'),markupPercent:value('markupPercent'),
   saleCents:value('sale')?cents('sale'):null,markupFixedCents:cents('markupFixed'),
   recommended:form.elements.recommended.checked,reviewed:form.elements.reviewed.checked,active:form.elements.active.checked};
  void run(async()=>{await api(input);editor.close();serviceId=s.id;await load();if(menuOpen)await variants(y);feedback('Saxlanıldı.');});
 };
 editor.replaceChildren(form);editor.showModal();preview();
}
editor.onclose=()=>{editor.replaceChildren();showCategories();};
async function load(){
 const d=await api();
 groups=d.groups;configured=d.configured;directory=d.categories;results=null;
 pricing.elements.usd.value=d.pricing.usd?Number(d.pricing.usd):'';
 pricing.elements.unit.value=d.pricing.unit||'';
 $('active').textContent=d.totals.active;
 $('count').textContent=d.totals.orders;
 $('sales').textContent=money(d.totals.sales);profit($('profit'),d.totals.profit);
 $('jobs').replaceChildren(...d.jobs.map(j=>{
  const row=el('div');row.append(el('b','№ '+j.order_code),el('span',j.title),el('small',states[j.state]||'Yoxlanılır'));
  return row;
 }));
 if(!d.jobs.length)$('jobs').append(el('p','Panel sifarişi yoxdur.'));
 if(serviceId){
  const s=await api({action:'lookup',id:serviceId});
  if(s){
   if(selected)selected=s.platform;
   categoryPlatform=s.platform;category=s.category;detail(s);
  }else clearChoice();
 }
 if(category&&!directory.some(g=>g.platform===categoryPlatform&&g.category===category))clearChoice();
 if(category)categoryContent($('chooseCategory'),{platform:categoryPlatform,category});
 else $('chooseCategory').textContent='Kateqoriya seçin';
 $('chooseService').disabled=!category;
 showGroups();
}
try{
 const saved=JSON.parse(localStorage.getItem(cache)||'{}');
 selected=saved.selected||'';category=saved.category||'';categoryPlatform=saved.categoryPlatform||'';serviceId=saved.serviceId||'';
}catch{}
function connection(data){
 const node=$('connection');
 node.textContent=data?'Aktiv':configured?'Bağlantı alınmadı':missing;
 node.className=data?'gain':'loss';
 $('balance').textContent=data?String(data.balance).replace('.',',')+' '+data.currency:'—';
}
async function check(action){
 try{connection(await api({action}));return true;}
 catch{connection(null);return false;}
}
refresh.onclick=()=>void run(async()=>{
 clearTimeout(timer);refresh.replaceChildren(arrow);refresh.className='icon spinning';
 try{
  if(!configured)await load();
  if(!configured){connection(null);return;}
  const synced=await check('sync');
  let after,failed=false;
  try{
   do{
    const r=await api({action:'statuses',after});
    if(r.missing)failed=true;
    after=r.after;
   }while(after);
  }catch{failed=true;}
  await load();
  if(!$('categoryMenu').hidden)drawCategories();
  if(!$('serviceMenu').hidden)await variants($('list').scrollTop);
  if(!synced||failed)return feedback(!synced?'Xidmətlər yenilənmədi.':'Bəzi sifarişlər yenilənmədi.');
  refresh.replaceChildren(icon('check'));refresh.classList.add('success');
  timer=setTimeout(()=>{refresh.className='icon';refresh.replaceChildren(arrow);},2500);
 }finally{refresh.classList.remove('spinning');}
});
async function openPanel(){
 const r=await fetch('/api/session',{cache:'no-store'}),s=await r.json();
 if(!r.ok||!s.ok||!s.csrfToken)throw Error('Admin hesabına yenidən daxil olun.');
 csrf=s.csrfToken;await load();
 if(configured)await check('test');else connection(null);
}
// The owner shell retains the iframe when navigating between sections.
if(window.frameElement){
 let shown=false;
 const enter=()=>{
  const visible=window.frameElement.getClientRects().length>0;
  if(visible&&!shown&&!editor.open)void run(openPanel);
  shown=visible;
 };
 new MutationObserver(enter).observe(window.frameElement.parentElement,{attributes:true,attributeFilter:['class','hidden','style']});
 enter();
}else await run(openPanel);
