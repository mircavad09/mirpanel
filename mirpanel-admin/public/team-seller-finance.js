const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const b=(text,action)=>{const n=el('button',text,'btn');n.type='button';n.onclick=action;return n;};
const teamLocale=()=>window.MirpanelTeam&&window.MirpanelTeamI18n;
const data=(n)=>{n.dataset.i18nSkip='';return n;};
const display=(n,english)=>{if(window.MirpanelTeam){n.dataset.i18nDisplay='';if(english)n.dataset.i18nEn=english;}return n;};
const localeError=e=>teamLocale()?.error(e.message,e.status,e.code)??e.message;
const usd=x=>x==null?'—':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(x);
const fx=(x,c)=>teamLocale()?.money(x,c)??(c+' '+Number(x).toFixed(2));
const label=(s,n)=>{const l=el('label',s);l.append(n);return l;};
const mounted=new WeakSet();
function stylesheet(){
 if(!document.getElementById('seller-finance-style')){const css=el('link');css.id='seller-finance-style';css.rel='stylesheet';css.href='/team-seller-finance.css?v=team-orders-1';document.head.append(css);}
}
export async function financeApi(path,body){
 const r=await fetch(path,{method:body?'POST':'GET',cache:'no-store',credentials:'same-origin',headers:body?{'Content-Type':'application/json','X-CSRF-Token':window.MirpanelTeam?.csrfToken||''}:{},body:body?JSON.stringify(body):undefined});
 const data=await r.json();if(!r.ok)throw Object.assign(Error(data.error||'Məlumat alınmadı.'),{status:r.status,code:data.code});return data;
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
   summary.append(img,display(el('strong',p.title),p.titleEn),el('span',p.active?'Aktiv':'Deaktiv','statusPill'+(p.active?' ok':'')),el('small',plans.length+' plan'));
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
    row.append(cell('Plan',display(el('em',x.name))),cell('Satış qiyməti ($)',owner?input:price,priceFx),cell('Maya dəyəri ($)',owner?cost:input),
     cell('Bir satışdan mənfəət',profit,profitFx),cell('Mənfəət faizi',percent),cell('Son yenilənmə',el('em',x.updatedAt?(teamLocale()?.date(x.updatedAt)??new Date(x.updatedAt).toLocaleString('az-AZ',{timeZone:'Asia/Baku'})):'—')),saveButton);
    repaint();rows.append(row);
   }
  }
 }
 async function load(){
  const t=++turn;
  try{const response=await request(endpoint(month.value));if(t!==turn)return;data=response;month.value=data.month;
   const old=category.value;category.replaceChildren(new Option('Hamısı',''),...[...new Set(data.products.map(p=>p.category).filter(Boolean))].sort().map(c=>new Option(c,c)));category.value=old;draw();
  }catch(e){if(t===turn)status.textContent=localeError(e);}
 }
 async function save(only){
  if(saving||!drafts.size)return;
  const selected=[...drafts].filter(([k])=>!only||k===only);
  const items=selected.map(([k,v])=>{const [productId,signature]=JSON.parse(k);return {productId,signature,[field]:parsed(v)};});
  if(items.some(x=>Number.isNaN(x[field])||owner&&!(x[field]>0))){status.textContent='USD dəyərini düzgün yazın.';return;}
  saving=true;all.disabled=true;status.textContent='Saxlanılır…';
  try{await request(endpoint(),{items});for(const [k,v] of selected)if(drafts.get(k)===v)drafts.delete(k);await load();status.textContent='Yadda saxlanıldı.';}
  catch(e){status.textContent=localeError(e);}finally{saving=false;draw();}
 }
 q.oninput=state.onchange=category.onchange=missing.onchange=draw;month.onchange=()=>void load();
 if(!owner&&window.MirpanelTeam)document.addEventListener('mirpanel:team-language',()=>{if(host.isConnected)draw();});
 void load();
}

export function mountSellerOrderTabs(host,request=financeApi){
 if(!host||host.querySelector(':scope > .sellerOrders'))return;
 stylesheet();
 const panel=el('section',null,'sellerOrders'),nav=el('div',null,'sellerOrderSwitch'),report=el('section'),form=el('form',null,'paymentOrderFilters'),list=el('div'),status=el('p');
 status.setAttribute('role','status');
 const tt=(k,az)=>teamLocale()?.settings(k)??az;
 const tabs=[['pending','pending','⏳ Gözləyən sifarişlər'],['today','completedToday','✓ Bu gün tamamlananlar'],['all','allOrders','☰ Ümumi sifarişlər'],['cancelled','cancelled','✕ Ləğv edilənlər']];
 const buttons=tabs.map(([key,k,az])=>{const node=b(tt(k,az),()=>{current=key;void read();});node.dataset.sellerTab=key;nav.append(node);return node;});
 const controls={};
 const select=(key,label,values=[])=>{
  const input=el(key==='search'?'input':'select');
  input.name=key;controls[key]=input;
  const wrapper=el('label',label);wrapper.append(input);form.append(wrapper);options(key,values);
 };
 function options(key,values){
  const node=controls[key];if(node.tagName!=='SELECT')return;
  const previous=node.value;
  node.replaceChildren(...values.map(([value,label])=>{const opt=el('option',label);opt.value=value;return opt;}));
  if(values.some(([value])=>value===previous))node.value=previous;
 }
 select('search','Sifariş ID-si');
 select('product','Məhsul');select('plan','Plan');select('bank','Bank');
 select('period','Müddət',[['all','Bütün tarixlər'],['today','Bu gün'],['yesterday','Dünən'],['this_month','Cari ay'],['last_month','Keçən ay']]);
 select('sort','Sıralama',[['newest','Ən yeni'],['oldest','Ən köhnə']]);
 const apply=el('button','Tətbiq et','btn primary');apply.type='submit';
 const actions=el('div',null,'paymentOrderFilterActions');
 actions.append(apply,b('Təmizlə',()=>{form.reset();query=new URLSearchParams();void read();}));
 form.append(actions);form.onsubmit=e=>{e.preventDefault();query=new URLSearchParams(new FormData(form));void read();};
 const refresh=b('Yenilə',()=>void read());
 panel.append(nav,refresh,report,form,status,list);host.classList.add('sellerOrdersMounted');host.prepend(panel);
 let current='pending',turn=0,query=new URLSearchParams(),seenPending=null;
 const stamp=new Intl.DateTimeFormat('az-AZ',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Baku'});
 const english=()=>['en','ur','hi'].includes(window.MirpanelTeamI18n?.lang?.()||document.documentElement.lang);
 const azMonths='yanvar fevral mart aprel may iyun iyul avqust sentyabr oktyabr noyabr dekabr'.split(' ');
 const nameOfMonth=value=>english()?(teamLocale()?.date(value.slice(0,7)+'-01T12:00:00+04:00',{month:'long'})??new Intl.DateTimeFormat('en-GB',{month:'long',timeZone:'Asia/Baku'}).format(new Date(value.slice(0,7)+'-01T12:00:00+04:00'))):azMonths[Number(value.slice(5,7))-1];
 const localDay=value=>Number(value.slice(8,10))+' '+nameOfMonth(value)+' '+value.slice(0,4);
 const date=value=>value?stamp.format(new Date(value)):'—';
 const month=value=>nameOfMonth(value)+' '+value.slice(0,4);
 const money=(value,code='USD')=>value==null?'—':teamLocale()?.money(value,code)??new Intl.NumberFormat('en-US',{style:'currency',currency:code}).format(value);
 const statsLabels=['Satış sayı','Dövriyyə','Maya','Mənfəət'];
 const localValues=(values,currencies,index)=>currencies.filter(c=>values[c]?.[index]!=null).map(c=>fx(values[c][index],c)).join(' · ');
 function metrics(values,currencies,labels){
  const grid=el('div',null,'sellerOrderMetrics');
  labels.forEach((label,i)=>{
   const cell=el('div',null,'sellerOrderMetric'),index=i-(labels.length===4?1:0);
   cell.append(el('small',label),el('strong',index<0?String(values.count):money(values.USD[index]),index===2?'sellerOrderGain':index===0?'sellerOrderPaid':''));
   if(index>=0)cell.append(el('small',localValues(values,currencies,index)));
   grid.append(cell);
  });
  return grid;
 }
 function table(rows,currencies,firstColumn){
  const t=el('table',null,'sellerReportTable'),head=el('thead'),headers=el('tr'),body=el('tbody');
  for(const name of [firstColumn,...statsLabels]){const th=el('th',name);th.scope='col';headers.append(th);}
  head.append(headers);t.append(head,body);
  for(const row of rows){
   const tr=el('tr'),title=el('th',row.plan??month(row.month));title.scope='row';tr.append(title);
   const n=el('td',String(row.count));n.dataset.label=statsLabels[0];tr.append(n);
   for(let i=0;i<3;i++){const td=el('td',money(row.USD[i]));td.dataset.label=statsLabels[i+1];td.append(el('small',localValues(row,currencies,i)));tr.append(td);}
   body.append(tr);
  }
  return t;
 }
 const currenciesFor=d=>{
  const chosen=window.MirpanelTeamPreferences?.value?.second_currency;
  return chosen==='none'?[]:chosen?[chosen]:d.currencies??(d.currency?[d.currency]:['INR','PKR']);
 };
 function drawReport(d,tab){
  report.replaceChildren();report.hidden=!d.report;if(!d.report)return;
  report.className='sellerOrderReport';
  const currencies=currenciesFor(d);
  report.append(el('h3',tab==='today'?'Bu günün hesabatı':month(d.month)+' · Bu günədək'),metrics(d.report,currencies,statsLabels));
  if(d.report.unpriced)report.append(el('p','Qiymətsiz: '+d.report.unpriced));
  const details=el('details',null,'paymentReportDetails'),archive=el('details',null,'paymentReportDetails');
  details.append(el('summary','Məhsul və plan üzrə ətraflı hesabat'));archive.append(el('summary','Aylıq arxiv'));
  const products=Map.groupBy(d.report.breakdown,row=>row.productId??row.title);
  for(const rows of products.values())details.append(el('h4',rows[0].title),table(rows,currencies,'Plan'));
  if(!products.size)details.append(el('p','Məlumat yoxdur.'));
  archive.append(d.report.archive.length?table(d.report.archive,currencies,'Ay'):el('p','Məlumat yoxdur.'));
  report.append(details,archive);
 }
 function renderCard(o,currencies){
  const box=el('article',null,'paymentOrderAdminCard sellerOrderCard'),header=el('div',null,'paymentOrderCardMeta sellerCompactMeta'),content=el('div',null,'sellerOrderBody');
  box.dataset.paymentOrderId=o.id;box.dataset.orderCode=o.code;
  box.dataset.state=o.state;
  const statusLabels={completed:tt('delivered','✓ Təhvil verildi'),pending:tt('awaiting','⏳ Təhvil gözlənilir'),info:tt('info','Məlumat gözlənilir'),cancelled:tt('cancelledBadge','Ləğv edildi')};
  const pill=el('span',statusLabels[o.state],'statusPill sellerOrderBadge');pill.dataset.state=o.state;
  const copy=b('Kopyala',async()=>{try{await navigator.clipboard.writeText(String(o.code));status.textContent='Sifariş ID-si kopyalandı.';}catch{status.textContent='Sifariş ID-si kopyalanmadı.';}});
  header.append(data(el('strong','#'+o.code)),copy);
  const products=el('div',null,'sellerOrderProducts'),right=el('div'),art=el('div',null,'teamOrderArt');
  const first=o.lines[0];
  if(first?.image){const img=el('img');img.src=first.image;img.alt='';img.loading='lazy';img.onerror=()=>art.replaceChildren(first.title?.[0]||'?');art.append(img);}
  else art.textContent=first?.title?.[0]||'?';
  const heading=el('div',null,'teamOrderTitle');
  for(const line of o.lines){
   heading.append(display(el('strong',line.title),line.titleEn));
   header.append(display(el('span','· '+(line.plan||'—')+' · '+line.quantity+' ədəd')));
  }
  heading.append(pill);
  if(o.customer?.name)header.append(data(el('span','· 👤 '+o.customer.name+(o.customer.id?' · #'+o.customer.id:''))));
  if(o.bank)header.append(data(el('span','· 💳 '+o.bank)));
  if(o.createdAt)header.append(el('time','· 🕐 '+new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',hour:'2-digit',minute:'2-digit'}).format(new Date(o.createdAt))));
  if(o.completedBy)header.append(el('span','· '+tt('by','Təhvil etdi:')+' '),data(el('span',o.completedBy)));
  products.append(heading,header);
  if(o.state!=='cancelled'){
   const grid=el('div',null,'sellerOrderMetrics');
   for(const line of o.lines){
    for(const [i,title] of ['Satış qiymətim','Mayam','Mənfəət'].entries()){
     const cell=el('div',null,'sellerOrderMetric'),value=line.money.USD[i];
     cell.append(el('small',title));
     if(value==null&&i===0)cell.append(el('strong','Admin qiyməti yazmayıb'));
     else if(value==null&&i===1){
      const link=el('a','Mayanı yazın');link.href='#sellerFinance';
      link.onclick=e=>{const nav=document.querySelector('[data-view="sellerFinance"]');if(nav){e.preventDefault();nav.click();}};
      cell.append(link);
     }else cell.append(el('strong',value==null?'Qiymətsiz':money(value),i===2?'sellerOrderGain':''));
     if(i===2&&value!=null)cell.append(el('small',localValues(line.money,currencies,2)));
     grid.append(cell);
    }
   }
   right.append(grid);
  }
  if(o.canDeliver===true){
   const buttons=el('div',null,'paymentOrderActions');
   const deliver=el('button','Təhvil et','btn primary');deliver.type='button';deliver.dataset.orderDelivery='';
   buttons.append(deliver);right.append(buttons);
  }
  if(o.cancellation){
   const c=o.cancellation,labels={admin:'Admin ləğv etdi',customer:'Müştəri ləğv etdi',system:'Sistem ləğv etdi'};
   const cancellation=el('span',labels[c.actor]||'Ləğv edən qeydə alınmayıb','sellerOrderBadge');cancellation.dataset.state='cancelled';
   right.append(cancellation,el('p',c.reason||'Səbəb qeydə alınmayıb.'),el('p',date(c.at)));

  }
  content.append(art,products,right);box.append(content);return box;
 }
 async function read(){
  const t=++turn,tab=current;
  buttons.forEach((button,i)=>button.setAttribute('aria-pressed',String(tabs[i][0]===tab)));
  status.textContent='Yüklənir…';
  try{
   const params=new URLSearchParams(query);params.set('tab',tab);
   const d=await request('/api/team/seller-orders?'+params);if(t!==turn)return;
   if(tab==='pending'&&!query.toString()){
    const ids=new Set(d.items.map(o=>o.id));
    if(seenPending&&[...ids].some(id=>!seenPending.has(id)))window.MirpanelTeamPreferences?.sound?.('order');
    seenPending=ids;
   }
   const count=n=>new Intl.NumberFormat(english()?'en-US':'az-AZ').format(n??0);
   buttons.forEach((button,i)=>{const [key,k,az]=tabs[i];button.textContent=tt(k,az)+' '+count(d.counts[key]);});
   options('product',[['','Bütün məhsullar'],...d.options.products.map(p=>[p.id,teamLocale()?.display(p.title)??p.title])]);
   options('plan',[['','Bütün planlar'],...d.options.plans.map(x=>[x,teamLocale()?.display(x)??x])]);
   options('bank',[['','Bütün banklar'],...d.options.banks.map(x=>[x,x])]);
   drawReport(d,tab);
   const byDay=new Map(d.groups.map(g=>[g.day,el('section',null,'sellerOrderDay')]));
   for(const g of d.groups){
    const block=byDay.get(g.day),head=el('div',null,'teamOrderDayHead'),pills=el('div',null,'teamOrderDayPills');
    const labels=[['sales','Satış'],['cost','Maya'],['profit','Mənfəət']];
    pills.append(el('span',count(g.count)+' '+tt(g.count===1?'order':'orders','sifariş')));
    for(const [i,[key,az]] of labels.entries())pills.append(el('span',tt(key,az)+' '+money(g.USD[i])));
    if(g.unpriced)pills.append(el('span',g.unpriced+' qiymətsiz'));
    head.append(el('h3',localDay(g.day)),pills);block.append(head);
   }
   for(const o of d.items)byDay.get(o.day).append(renderCard(o,currenciesFor(d)));
   list.replaceChildren(...byDay.values());status.textContent=d.items.length?'':'Bu seçimə uyğun sifariş tapılmadı.';
  }catch(e){if(t===turn){list.replaceChildren();report.replaceChildren();status.textContent=localeError(e);}}
 }
 document.addEventListener('mirpanel:seller-order-change',()=>{if(panel.isConnected&&!host.closest('.hidden'))void read();});
 if(window.MirpanelTeam)document.addEventListener('mirpanel:team-language',()=>{if(panel.isConnected)void read();});
 if(window.MirpanelTeam)document.addEventListener('mirpanel:team-preferences',()=>{if(panel.isConnected&&!host.closest('.hidden'))void read();});
 if(window.MirpanelTeam){const poll=setInterval(()=>{if(!panel.isConnected)clearInterval(poll);else if(current==='pending'&&!document.hidden&&!host.closest('.hidden'))void read();},60000);}
 void read();
}
