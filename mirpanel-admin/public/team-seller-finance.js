const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const b=(text,action)=>{const n=el('button',text,'btn');n.type='button';n.onclick=action;return n;};
const usd=x=>x==null?'—':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(x);
const fx=(x,c)=>c+' '+Number(x).toFixed(2);
const label=(s,n)=>{const l=el('label',s);l.append(n);return l;};
const mounted=new WeakSet();
function stylesheet(){
 if(!document.getElementById('seller-finance-style')){const css=el('link');css.id='seller-finance-style';css.rel='stylesheet';css.href='/team-seller-finance.css?v=1';document.head.append(css);}
}
export async function financeApi(path,body){
 const r=await fetch(path,{method:body?'POST':'GET',cache:'no-store',credentials:'same-origin',headers:body?{'Content-Type':'application/json','X-CSRF-Token':window.MirpanelTeam?.csrfToken||''}:{},body:body?JSON.stringify(body):undefined});
 const data=await r.json();if(!r.ok)throw Error(data.error||'Məlumat alınmadı.');return data;
}
export function mountSellerFinance(host,{owner=false,accountId,request=financeApi}={}){
 if(mounted.has(host))return;mounted.add(host);host.classList.add('sellerFinance');
 stylesheet();
 const title=el('h2',owner?'Satıcı qiymətləri':'Maya dəyəri və qazanc'),status=el('p'),reports=el('div',null,'sellerReports'),month=el('input'),filters=el('div',null,'paymentCostFilters'),toolbar=el('div',null,'paymentCostToolbar'),list=el('div',null,'paymentCostsList'),q=el('input'),state=el('select'),category=el('select'),missing=el('input');
 status.setAttribute('role','status');month.type='month';q.type='search';missing.type='checkbox';
 state.append(new Option('Hamısı',''),new Option('Aktiv','active'),new Option('Deaktiv','inactive'));
 filters.append(label('Məhsul axtarışı',q),label('Vəziyyət',state),label('Kateqoriya',category),label('Yalnız maya dəyəri qeyd edilməyənlər',missing));
 let data,drafts=new Map(),saving=false,turn=0;
 const field=owner?'sellUsd':'costUsd',key=(p,x)=>JSON.stringify([p.id,x.signature]);
 const endpoint=(m)=>'/api/team/seller-finance?'+new URLSearchParams({...(accountId?{accountId}:{}),...(m?{month:m}:{})});
 const value=(p,x)=>drafts.get(key(p,x))??(x[field]==null?'':String(x[field]));
 const parsed=v=>!v.trim()?null:/^\d+(?:[.,]\d{1,2})?$/.test(v.trim())?Number(v.replace(',','.')):NaN;
 const all=b('Hamısını yadda saxla',()=>void save());all.disabled=true;toolbar.append(filters,all);
 const rateSource=el('a','Rates By Exchange Rate API');rateSource.href='https://www.exchangerate-api.com/';rateSource.rel='noopener noreferrer';
 host.replaceChildren(title,label('Hesabat ayı (Bakı vaxtı)',month),reports,status,toolbar,list,rateSource);
 const box=(heading,r)=>{
  const block=el('section',null,'paymentCostProduct sellerReport');block.append(el('h3',heading),el('p','Satış sayı: '+r.count));
  const grid=el('div',null,'sellerTotals');
  for(const [i,t] of ['Ümumi dövriyyə','Maya','Xalis mənfəət'].entries()){
   const cell=el('div');cell.append(el('strong',t),el('span',usd(r.USD[i])),
    el('small',r.missingRates?'Məzənnə yüklənmədi':data.currencies.map(c=>fx(r[c][i],c)).join(' · ')));grid.append(cell);
  }
  block.append(grid);if(r.unpriced)block.append(el('p','Qiymət yazılmayıb: '+r.unpriced));return block;
 };
 function draw(){
  if(!data)return;
  reports.replaceChildren(box('Bu gün',data.today),box('Bu ay',data.monthly));
  list.replaceChildren();all.disabled=saving||!drafts.size;
  for(const p of data.products){
   if(!p.title.toLowerCase().includes(q.value.trim().toLowerCase())||state.value&&p.active!==(state.value==='active')||category.value&&p.category!==category.value)continue;
   const plans=p.plans.filter(x=>!missing.checked||x.costUsd==null);if(!plans.length)continue;
   const set=el('details',null,'paymentCostProduct'),summary=el('summary'),img=el('img');
   set.open=true;img.alt='';img.width=img.height=32;img.loading='lazy';if(p.image)try{const u=new URL(p.image,location.origin);if(['https:','http:'].includes(u.protocol))img.src=u.href;}catch{}
   summary.append(img,el('strong',p.title),el('span',p.active?'Aktiv':'Deaktiv','statusPill'+(p.active?' ok':'')),el('small',plans.length+' plan'));
   const rows=el('div',null,'paymentCostPlanList');set.append(summary,rows);list.append(set);
   for(const x of plans){
    const row=el('div',null,'paymentCostRow'),price=el('em'),cost=el('em'),profit=el('em'),percent=el('em'),priceFx=el('small'),profitFx=el('small'),input=el('input');
    input.inputMode='decimal';input.value=value(p,x);input.setAttribute('aria-label',(owner?'Satış qiyməti':'Maya dəyəri')+' — '+p.title+' · '+x.name);
    const cell=(s,...nodes)=>{const l=el(nodes.includes(input)?'label':'span');l.append(el('b',s),...nodes);return l;};
    const repaint=()=>{
     const v=parsed(input.value),sell=owner?v:x.sellUsd,buy=owner?x.costUsd:v;
     const margin=sell==null||buy==null||!Number.isFinite(sell)||!Number.isFinite(buy)?null:Math.round(sell*100-buy*100)/100;
     price.textContent=sell==null?'Admin qiyməti yazmayıb':usd(sell);cost.textContent=usd(buy);
     profit.textContent=usd(margin);percent.textContent=margin==null||sell<=0?'—':(100*margin/sell).toFixed(2)+'%';
     const convert=x=>x==null?'':!data.exchange?'Məzənnə yüklənmədi':data.currencies.map(c=>fx(x*data.exchange[c],c)).join(' · ');
     priceFx.textContent=convert(sell);profitFx.textContent=convert(margin);
     row.classList.toggle('hasLoss',margin<0);row.classList.toggle('isDirty',drafts.has(key(p,x)));
    };
    input.oninput=()=>{drafts.set(key(p,x),input.value);all.disabled=saving;repaint();};
    const saveButton=b('Yadda saxla',()=>{drafts.set(key(p,x),input.value);void save(key(p,x));});saveButton.disabled=saving;
    row.append(cell('Plan',el('em',x.name)),cell('Satış qiyməti ($)',owner?input:price,priceFx),cell('Maya dəyəri ($)',owner?cost:input),
     cell('Bir satışdan mənfəət',profit,profitFx),cell('Mənfəət faizi',percent),cell('Son yenilənmə',el('em',x.updatedAt?new Date(x.updatedAt).toLocaleString('az-AZ',{timeZone:'Asia/Baku'}):'—')),saveButton);
    repaint();rows.append(row);
   }
  }
 }
 async function load(){
  const t=++turn;
  try{const response=await request(endpoint(month.value));if(t!==turn)return;data=response;month.value=data.month;
   const old=category.value;category.replaceChildren(new Option('Hamısı',''),...[...new Set(data.products.map(p=>p.category).filter(Boolean))].sort().map(c=>new Option(c,c)));category.value=old;draw();
  }catch(e){if(t===turn)status.textContent=e.message;}
 }
 async function save(only){
  if(saving||!drafts.size)return;
  const selected=[...drafts].filter(([k])=>!only||k===only);
  const items=selected.map(([k,v])=>{const [productId,signature]=JSON.parse(k);return {productId,signature,[field]:parsed(v)};});
  if(items.some(x=>Number.isNaN(x[field])||owner&&!(x[field]>0))){status.textContent='USD dəyərini düzgün yazın.';return;}
  saving=true;all.disabled=true;status.textContent='Saxlanılır…';
  try{await request(endpoint(),{items});for(const [k,v] of selected)if(drafts.get(k)===v)drafts.delete(k);await load();status.textContent='Yadda saxlanıldı.';}
  catch(e){status.textContent=e.message;}finally{saving=false;draw();}
 }
 q.oninput=state.onchange=category.onchange=missing.onchange=draw;month.onchange=()=>void load();void load();
}

export function mountSellerOrderTabs(host,request=financeApi){
 if(!host||host.querySelector(':scope > .sellerOrderSwitch'))return;
 stylesheet();
 const nav=el('div',null,'sellerOrderSwitch'),archive=el('div',null,'sellerOrderArchive');
 archive.hidden=true;host.prepend(nav,archive);let current='pending',turn=0;
 for(const [key,text] of [['pending','Gözləyən sifarişlər'],['today','Bu gün tamamlananlar'],['all','Ümumi sifarişlər'],['cancelled','Ləğv edilənlər']]){
  const button=b(text,()=>{current=key;void read();});button.dataset.sellerTab=key;button.dataset.label=text;nav.append(button);
 }
 async function read(){
  const t=++turn,tab=current;host.classList.toggle('sellerOrderHistory',tab!=='pending');archive.hidden=tab==='pending';
  for(const button of nav.children)button.setAttribute('aria-pressed',String(button.dataset.sellerTab===tab));
  try{
   const d=await request('/api/team/seller-orders?tab='+tab);if(t!==turn)return;
   for(const button of nav.children)button.textContent=button.dataset.label+' · '+d.counts[button.dataset.sellerTab];
   archive.replaceChildren(...d.items.map(o=>{const card=el('article',null,'paymentCostProduct sellerReport');card.append(el('strong','№'+o.code),el('p',o.lines.map(l=>l.title+' · '+l.plan+' · '+l.quantity).join(' / ')));return card;}));
  }catch(e){if(t===turn)archive.textContent=e.message;}
 }
 document.addEventListener('mirpanel:seller-order-change',()=>void read());
 host.querySelector('#paymentOrdersRefresh')?.addEventListener('click',()=>void read());
 void read();
}
