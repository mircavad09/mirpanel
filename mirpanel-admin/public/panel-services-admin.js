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
 instagram:'<rect width="40" height="40" rx="12" fill="none"/><g stroke="white" stroke-width="2.6" fill="none"><rect x="6" y="6" width="28" height="28" rx="8"/><circle cx="20" cy="20" r="6.7"/></g><circle cx="28.4" cy="11.7" r="1.9"/>',
 youtube:'<rect x="1" y="7" width="38" height="26" rx="8" fill="#ff0033"/><path d="M17 14v12l10-6Z"/>',
 facebook:'<circle cx="20" cy="20" r="20" fill="#1877f2"/><path d="M23 40V24h5l1-6h-6v-3q0-4 4-4h3V6q-3-1-6-1-8 0-8 10v3h-5v6h5v16Z"/>',
 telegram:'<circle cx="20" cy="20" r="20" fill="#29a8e9"/><path d="M7 19 31 9q2-1 1 3l-4 18q-.5 2-3 1l-8-6q-1-1 1-3l9-9-13 9-7-1q-3-1 0-2"/>',
 x:'<path fill-rule="evenodd" d="M4 5h10l8 11L32 5h4L24 19l13 17H27l-9-12L7 36H3l13-15Zm5 3 20 25h3L12 8Z"/>',
 kick:'<path fill="#53fc18" d="M3 4h11v8h4V8h5V4h13v10h-5v4h-5v4h5v4h5v10H23v-4h-5v-4h-4v8H3Z"/>',
 tiktok:['#25f4ee','#fe2c55','white'].map((fill,i)=>'<path fill="'+fill+'" transform="translate('+[-1.5,1.5,0][i]+' '+[-1,1,0][i]+')" d="M21 4h6q1 8 9 9v6q-6 0-9-3v10a11 11 0 1 1-13-11v6a5 5 0 1 0 7 5Z"/>').join('')
};

const refresh=$('refresh'),arrow=refresh.firstElementChild,editor=$('editor'),group=$('group');
const platforms=['Instagram','TikTok','YouTube','Telegram','Facebook','Twitter','Kick'];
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
function render(){
 const term=$('search').value.toLocaleLowerCase('az').trim();
 const matches=rows.filter(s=>(!selected||s.platform===selected)&&[s.id,s.title,s.platform,s.category].join(' ').toLocaleLowerCase('az').includes(term));
 const pages=Math.ceil(matches.length/50);page=Math.max(0,Math.min(page,pages-1));
 $('list').replaceChildren(...matches.slice(page*50,page*50+50).map(serviceRow));
 $('empty').hidden=matches.length!==0;
 const nav=$('pages');nav.replaceChildren();
 if(pages>1)for(const [delta,label] of [[-1,'Əvvəlki'],[1,'Növbəti']]){
  if(page+delta<0||page+delta>=pages)continue;
  nav.append(button(label,()=>{page+=delta;render();$('search').scrollIntoView({block:'center'});}));
 }
}
function serviceRow(s){
 const row=el('tr');
 function cell(label,v,cls){const td=el('td',v,cls);td.dataset.label=label;row.append(td);return td;}
 cell('ID',s.id,'id');
 const name=cell('Ad',s.title,'name');
 name.append(el('small',[s.platform==='Twitter'?'X':s.platform,s.category,s.rate_unit&&s.rate_unit+' ədəd',!s.available?'Mövcud deyil':s.blockReason?'Satışa bağlıdır':!s.reviewed?'Təsdiq gözləyir':s.enabled===false?'Bölmə bağlıdır':''].filter(Boolean).join(' · ')));
 const cost=s.costCents;
 const raw=String(s.rate).replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'').replace('.',',')+' '+s.currency;
 const purchase=cell('Alış',cost==null?raw:money(cost));
 if(cost!=null&&s.currency!=='AZN')purchase.append(el('small',raw));
 cell('Satış',s.sale_cents?money(s.sale_cents):'—','sale');
 profit(cell('Qazanc'),cost!=null&&s.sale_cents?Number(s.sale_cents)-cost:null);
 cell('Min.',s.provider?.min??s.min);cell('Maks.',s.provider?.max??s.max);
 const enabled=toggle('Xidmət '+s.id,s.active,()=>{
  if(!s.active&&(!s.reviewed||!s.sale_cents||!s.review_note))return edit(s,true);
  void run(async()=>{await api({action:'toggle',id:s.id,active:!s.active});await load();});
 });
 enabled.disabled=!s.active&&(!s.available||!!s.blockReason);
 cell('Aktiv',null,'control').append(enabled);
 const pencil=button('',()=>edit(s),'icon edit');pencil.append(icon('edit'));pencil.setAttribute('aria-label','Redaktə et · '+s.id);
 cell('Redaktə',null,'control').append(pencil);
 return row;
}
function select(name){
 selected=name;page=0;$('search').value='';$('all').setAttribute('aria-pressed',String(!name));
 group.elements.platform.value=name;showGroups();render();
}
function groupSwitch(platform,category){
 const on=!groups.some(g=>g.platform===platform&&g.category===category&&!g.enabled);
 return toggle(category||platform,on,()=>void run(async()=>{
  await api({action:'group',platform,category,enabled:!on});await load();
 }));
}
function categories(platform){
 const names=[...new Set([...rows,...groups].filter(s=>s.platform===platform&&s.category).map(s=>s.category))];
 $('categoryNames').replaceChildren(...names.map(n=>el('option',n)));
 return names;
}
function showCategories(){
 const platform=group.elements.platform.value.trim();
 $('categories').replaceChildren(...categories(platform).map(category=>{
  const n=el('div',category);n.append(groupSwitch(platform,category));return n;
 }));
}
function showGroups(){
 const names=[...new Set([...platforms,...rows.map(s=>s.platform),...groups.map(g=>g.platform)])];
 $('platformNames').replaceChildren(...names.map(n=>el('option',n)));
 const counts=new Map();
 for(const s of rows)counts.set(s.platform,(counts.get(s.platform)||0)+1);
 $('platforms').replaceChildren(...names.map(name=>{
  const card=el('div',null,'platform'),logo=el('span',null,'logo');
  const key=platforms.includes(name)?(name==='Twitter'?'x':name.toLowerCase()):'other';
  logo.dataset.brand=key;
  if(key==='other')logo.append(icon('active'));
  else logo.innerHTML='<svg viewBox="0 0 40 40" aria-hidden="true">'+logos[key]+'</svg>';
  const b=button('',()=>select(name));b.setAttribute('aria-pressed',String(selected===name));
  b.append(logo,el('b',name==='Twitter'?'X':name),el('small',(counts.get(name)||0)+' xidmət'));
  card.append(b,groupSwitch(name,''));return card;
 }));
 showCategories();
}
$('manage').onclick=()=>{
 $('directory').hidden=!$('directory').hidden;
 $('manage').setAttribute('aria-expanded',String(!$('directory').hidden));
 if(!$('directory').hidden)group.elements.platform.focus();
};
$('all').onclick=()=>select('');
$('search').oninput=()=>{page=0;render();};
group.elements.platform.oninput=showCategories;
group.onsubmit=e=>{
 e.preventDefault();
 void run(async()=>{
  await api({action:'group',...Object.fromEntries(new FormData(group)),enabled:true});
  await load();group.elements.category.value='';feedback('Saxlanıldı.');
 });
};
function edit(s,activate=false){
 const form=el('form'),fields=el('fieldset'),head=el('header'),notice=el('p');
 notice.id='editStatus';notice.setAttribute('role','alert');
 head.append(el('h2','Xidməti redaktə et · '+s.id),button('Bağla',()=>editor.close()));
 form.append(head,fields,notice);categories(s.platform);
 const prices=el('output');prices.className='wide';
 const amount=c=>c==null?'':(Number(c)/100).toFixed(2).replace('.',',');
 for(const [key,label,value] of [
  ['title','Xidmət adı',s.title],['sortOrder','Sıra',s.sortOrder],['platform','Platforma',s.platform],['category','Kateqoriya',s.category],
  ['description','Təsvir',s.description],['startTime','Başlama müddəti',s.startTime],['refillTime','Bərpa müddəti',s.refillTime],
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
  l.append(i);fields.append(l);
 }
 fields.append(prices);
 for(const [key,label,checked] of [['recommended','Tövsiyə olunur',s.recommended],['active','Satış aktivdir',s.active||activate],['reviewed','Xidmətin qanuni marketinq məqsədini, vahidini və qiymətini yoxladım',s.reviewed]]){
  const l=el('label',label,'check'),i=el('input');i.type='checkbox';i.name=key;i.checked=checked;
  if(key==='active'&&(s.blockReason||!s.available)){i.disabled=true;i.checked=false;}
  l.prepend(i);fields.append(l);
 }
 if(s.blockReason||!s.available)fields.append(el('p',!s.available?'Bu xidmət hazırda mövcud deyil.':'Bu xidmət satışa açıla bilməz.','wide'));
 fields.append(el('button','Yadda saxla','primary wide'));
 const value=k=>form.elements[k].value.trim().replace(',','.');
 const cents=k=>Math.round(Number(value(k))*100);
 function preview(){
  const cost=Math.ceil(Number(s.rate)*Number(value('fx'))*100-1e-8);
  const sale=value('sale')?cents('sale'):Math.ceil(cost*(1+Number(value('markupPercent'))/100)-1e-8)+cents('markupFixed');
  prices.textContent=Number(value('fx'))>0&&Number.isFinite(sale)?'Alış '+money(cost)+' · Satış '+money(sale)+' · Qazanc '+money(sale-cost):'Alış: '+Number(s.rate)+' '+s.currency;
 }
 form.oninput=e=>{if(['markupPercent','markupFixed'].includes(e.target.name))form.elements.sale.value='';preview();};
 form.onsubmit=e=>{
  e.preventDefault();
  if(['sale','markupFixed'].some(k=>value(k)&&!/^\d+(\.\d{1,2})?$/.test(value(k))))return feedback('Qiyməti manatla yazın, məsələn 2,50.');
  const input={action:'save',id:s.id,...Object.fromEntries(new FormData(form)),fx:value('fx'),markupPercent:value('markupPercent'),
   saleCents:value('sale')?cents('sale'):null,markupFixedCents:cents('markupFixed'),
   recommended:form.elements.recommended.checked,reviewed:form.elements.reviewed.checked,active:form.elements.active.checked};
  void run(async()=>{await api(input);editor.close();await load();feedback('Saxlanıldı.');});
 };
 editor.replaceChildren(form);editor.showModal();preview();
}
editor.onclose=()=>{editor.replaceChildren();showCategories();};
async function load(){
 const d=await api();
 const normalize=s=>/^(x|x \(twitter\)|twitter)$/i.test(s.platform)?{...s,platform:'Twitter'}:s;
 rows=d.services.map(normalize);groups=d.groups.map(normalize);configured=d.configured;
 $('count').textContent=d.totals.orders;
 $('active').textContent=rows.filter(s=>s.active&&s.available&&s.reviewed&&s.enabled!==false&&!s.blockReason&&s.sale_cents&&s.fx&&s.rate_unit).length;
 $('sales').textContent=money(d.totals.sales);profit($('profit'),d.totals.profit);
 $('jobs').replaceChildren(...d.jobs.map(j=>{
  const row=el('div');row.append(el('b','№ '+j.order_code),el('span',j.title),el('small',states[j.state]||'Yoxlanılır'));
  return row;
 }));
 if(!d.jobs.length)$('jobs').append(el('p','Panel sifarişi yoxdur.'));
 showGroups();render();
}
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
