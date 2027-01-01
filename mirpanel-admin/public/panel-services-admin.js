const el=(t,v)=>{const n=document.createElement(t);if(v!=null)n.textContent=v;return n;},status=document.querySelector('#status'),list=document.querySelector('#list'),editor=document.querySelector('#editor');let csrf,rows=[],busy=false;
async function api(body){const r=await fetch('/api/admin/panel-services',{cache:'no-store',...(body?{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(body)}:{})}),d=await r.json();if(!r.ok)throw Error(d.error||'Sorğu alınmadı.');return d;}
async function run(fn){if(busy)return;busy=true;document.querySelectorAll('button').forEach(b=>b.disabled=true);status.textContent='Yoxlanılır…';try{await fn();}catch(e){status.textContent=e.message;}finally{busy=false;document.querySelectorAll('button').forEach(b=>b.disabled=false);}}
const byId=id=>document.getElementById(id),money=n=>(n/100).toFixed(2).replace('.',',')+' ₼';
let page=0,groups=[];
const states={queued:'Növbədə',sending:'Göndərilir',tracking:'İcradadır',review:'Yoxlama',uncertain:'Dəqiqləşdirilir',completed:'Tamamlandı',delivered:'Təhvil verildi',failed:'Rədd edildi'};
function render(){
 const term=byId('search').value.toLocaleLowerCase('az').trim();
 const matches=rows.filter(s=>[s.id,s.title,s.platform,s.category].join(' ').toLocaleLowerCase('az').includes(term));
 const pages=Math.ceil(matches.length/50);page=Math.max(0,Math.min(page,pages-1));
 list.replaceChildren(...matches.slice(page*50,page*50+50).map(s=>{
  const price=s.sale_cents?money(s.sale_cents)+' / '+s.rate_unit:'Təyin edilməyib';
  const b=el('button',[s.id,s.platform,s.title,'Maya: '+s.rate+' '+s.currency,'Satış: '+price,s.active?'Aktiv':'Passiv',s.blockReason].filter(Boolean).join(' · '));
  b.onclick=()=>edit(s);return b;
 }));
 if(!matches.length)list.append(el('p','Xidmət tapılmadı.'));
 const nav=byId('pages');nav.replaceChildren();
 if(pages>1)for(const [delta,label] of [[-1,'Əvvəlki'],[1,'Növbəti']]){
  if(page+delta<0||page+delta>=pages)continue;
  const b=el('button',label);b.onclick=()=>{page+=delta;render();list.scrollTop=0;};nav.append(b);
 }
}
function showGroups(){
 const names=[...new Set(['Instagram','TikTok','YouTube','Telegram','Facebook','Twitter','Kick',...rows.map(s=>s.platform),...groups.map(g=>g.platform)])];
 byId('platformNames').replaceChildren(...names.map(n=>el('option',n)));
 const selected=byId('group').elements.platform.value.trim();
 const categories=[...new Set([...rows,...groups].filter(s=>s.platform===selected&&s.category).map(s=>s.category))];
 byId('categoryNames').replaceChildren(...categories.map(n=>el('option',n)));
 function toggle(platform,category){
  const enabled=!groups.some(g=>g.platform===platform&&g.category===category&&!g.enabled);
  const b=el('button',(category||platform)+' · '+(enabled?'Deaktiv et':'Aktiv et'));
  b.onclick=()=>void run(async()=>{await api({action:'group',platform,category,enabled:!enabled});await load();});
  return b;
 }
 byId('platforms').replaceChildren(...names.map(n=>toggle(n,'')));
 byId('categories').replaceChildren(...categories.map(n=>toggle(selected,n)));
}
byId('group').elements.platform.oninput=showGroups;
byId('group').onsubmit=e=>{
 e.preventDefault();const f=e.currentTarget;
 void run(async()=>{await api({action:'group',...Object.fromEntries(new FormData(f)),enabled:true});await load();status.textContent='Saxlanıldı.';});
};
function edit(s){const f=el('form');f.className='panel-card panel-form';f.append(el('h2',s.id+' · Xidməti redaktə et'));for(const [key,label,value]of [['title','Ad',s.title],['platform','Platforma',s.platform],['category','Kateqoriya',s.category],['description','Təsvir',s.description],['sortOrder','Sıra (kiçik rəqəm əvvəl)',s.sortOrder],['startTime','Başlama müddəti',s.startTime],['refillTime','Bərpa müddəti',s.refillTime],['rateUnit','API qiymətinin vahid sayı — rəsmi təsdiq tələb olunur',s.rate_unit||''],['fx','1 '+s.currency+' üçün AZN məzənnəsi',s.fx||''],['saleCents','Satış qiyməti — həmin vahid sayı üçün qəpiklə',s.sale_cents||''],['markupPercent','Faiz qazanc əlavəsi',s.markup_percent||'0'],['markupFixedCents','Sabit qazanc əlavəsi — qəpiklə',s.markup_fixed_cents||0],['reviewNote','Xidmət/vahid təsdiqinin mənbəyi',s.review_note]]){const l=el('label',label),i=el(key==='description'?'textarea':'input');i.name=key;i.value=value??'';if(key==='platform'||key==='category')i.setAttribute('list',key+'Names');if(key==='platform')i.oninput=()=>{byId('group').elements.platform.value=i.value;showGroups();};l.append(i);f.append(l);}for(const [key,label,checked]of [['recommended','Tövsiyə olunur',s.recommended],['reviewed','Xidmətin qanuni marketinq məqsədini, vahidini və qiymətini yoxladım',s.reviewed],['active','Satış aktivdir',s.active]]){const l=el('label',label),i=el('input');i.type='checkbox';i.name=key;i.checked=checked;l.prepend(i);f.append(l);}if(s.blockReason)f.append(el('p',s.blockReason));f.append(el('p','Maya: '+s.rate+' '+s.currency+'. Boş satış qiyməti faiz/sabit əlavədən hesablanır. Sinxronizasiya bu sahələri əvəz etmir.'));const save=el('button','Yadda saxla');save.type='submit';save.className='primary';f.append(save);f.onsubmit=e=>{e.preventDefault();void run(async()=>{await api({action:'save',id:s.id,...Object.fromEntries(new FormData(f)),recommended:f.elements.recommended.checked,reviewed:f.elements.reviewed.checked,active:f.elements.active.checked});await load();editor.replaceChildren();status.textContent='Saxlanıldı.';});};byId('group').elements.platform.value=s.platform;showGroups();editor.replaceChildren(f);f.scrollIntoView({block:'start'});}
async function load(){const d=await api();rows=d.services;groups=d.groups;showGroups();
 byId('totals').textContent='Təhvil: '+d.totals.delivered+' · Satış: '+money(d.totals.sales)+' · Qazanc: '+money(d.totals.profit);
 byId('jobs').replaceChildren(...d.jobs.map(j=>{
  const row=el('p',['№ '+j.order_code,j.title,states[j.state]||j.state,j.provider_status,j.external_id&&'API № '+j.external_id,j.reason].filter(Boolean).join(' · '));
  row.className='panel-job';return row;
 }));
 if(!d.jobs.length)byId('jobs').append(el('p','Panel sifarişi yoxdur.'));
 document.querySelector('#connection').textContent=d.configured?'Qorunan server açarı mövcuddur.':'SMMXSERVER_API_KEY qorunan server ayarında yoxdur. Açarı burada və ya çata yazmayın.';render();status.textContent=rows.length+' xidmət';}
document.querySelector('#search').oninput=()=>{page=0;render();};document.querySelector('#refresh').onclick=()=>void run(load);for(const action of ['sync','test'])document.querySelector('#'+action).onclick=()=>void run(async()=>{const r=await api({action});if(action==='sync')await load();status.textContent=action==='test'?'Bağlantı təsdiqləndi · '+r.balance+' '+r.currency:r.imported+' yeni passiv xidmət idxal edildi.';});
try{const r=await fetch('/api/session',{cache:'no-store'}),s=await r.json();if(!r.ok||!s.ok||!s.csrfToken)throw Error('Yalnız səlahiyyətli admin.');csrf=s.csrfToken;await load();}catch(e){status.textContent=e.message;}
