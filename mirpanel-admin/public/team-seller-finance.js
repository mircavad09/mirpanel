import {mountDeliveredAccountPanel} from './delivered-account-panel.js?v=sk-1';
import {mountSellerBalance} from './team-seller-balance.js?v=team-page-r1';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const b=(text,action)=>{const n=el('button',text,'btn');n.type='button';n.onclick=action;return n;};
const teamLocale=()=>window.MirpanelTeam&&window.MirpanelTeamI18n;
const userData=(n)=>{n.dataset.i18nData='';return n;};
const localeError=e=>teamLocale()?.error(e.message,e.status,e.code)??e.message;
const usd=x=>x==null?'—':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(x);
const fx=(x,c)=>teamLocale()?.money(x,c)??(c+' '+Number(x).toFixed(2));
const label=(s,n)=>{const l=el('label',s);l.append(n);return l;};
const mounted=new WeakSet();
let sellerOrderViewId=0;
function stylesheet(){
 if(!document.getElementById('seller-finance-style')){const css=el('link');css.id='seller-finance-style';css.rel='stylesheet';css.href='/team-seller-finance.css?v=ss-1';document.head.append(css);}
}
export function sellerCopy(value,{label='Copy',copied='Copied',failed=()=>{}}={}){
 stylesheet();
 const wrap=el('span',null,'sellerCopy'),feedback=el('span',copied,'sellerCopyFeedback');
 feedback.hidden=true;feedback.setAttribute('role','status');
 const icon=(done)=>'<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">'+
  (done?'<path d="m5 12 4 4L19 6"/>':'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>')+'</svg>';
 let timer;
 const button=b('',async()=>{try{
  const text=typeof value==='function'?value():value;if(!text)return;
  if(!await (window.MirpanelCopy?.copy(text)??navigator.clipboard.writeText(text).then(()=>true)))throw Error('copy');clearTimeout(timer);
  button.innerHTML=icon(true);button.classList.add('is-copied');feedback.hidden=false;
  timer=setTimeout(()=>{button.innerHTML=icon(false);button.classList.remove('is-copied');feedback.hidden=true;},1500);
 }catch{failed();}});
 button.className='sellerCopyButton';button.setAttribute('aria-label',label);button.innerHTML=icon(false);
 wrap.append(button,feedback);return wrap;
}
export async function financeApi(path,body){
 const r=await fetch(path,{method:body?'POST':'GET',cache:'no-store',credentials:'same-origin',headers:body?{'Content-Type':'application/json','X-CSRF-Token':window.MirpanelTeam?.csrfToken||''}:{},body:body?JSON.stringify(body):undefined});
 const data=await r.json();if(!r.ok)throw Object.assign(Error(data.error||'Məlumat alınmadı.'),{status:r.status,code:data.code});return data;
}
let named=0;
export function mountSellerFinance(host,{owner=false,accountId,request=financeApi,withOrders=false}={}){
 if(mounted.has(host))return;mounted.add(host);host.classList.add('sellerFinance');
 stylesheet();
 const title=el('h2',owner?'Satıcı qiymətləri':'Maya dəyəri və qazanc'),status=el('p'),reports=el('div',null,'sellerReports'),month=el('input'),filters=el('div',null,'paymentCostFilters'),toolbar=el('div',null,'paymentCostToolbar'),list=el('div',null,'paymentCostsList'),q=el('input'),state=el('select'),category=el('select'),missing=el('input');
 status.setAttribute('role','status');month.type='month';q.type='search';missing.type='checkbox';
 state.append(new Option('Hamısı',''),new Option('Aktiv','active'),new Option('Deaktiv','inactive'));
 filters.append(label('Məhsul axtarışı',q),label('Vəziyyət',state),label('Kateqoriya',category),label('Yalnız maya dəyəri qeyd edilməyənlər',missing));
 let data,drafts=new Map(),saving=false,turn=0;
 const field=owner?'sellUsd':'costUsd',key=(p,x)=>JSON.stringify([p.id,x.signature]);
 const endpoint=(m)=>(owner?'/api/admin/team':'/api/team')+'/seller-finance?'+new URLSearchParams({...(accountId?{accountId}:{}),...(m?{month:m}:{})});
 const value=(p,x)=>drafts.get(key(p,x))??(x[field]==null?'':String(x[field]));
 const parsed=v=>!v.trim()?null:/^\d+(?:[.,]\d{1,2})?$/.test(v.trim())?Number(v.replace(',','.')):NaN;
 const all=b('Hamısını yadda saxla',()=>void save());all.disabled=true;toolbar.append(filters,all);
 const rateSource=el('a','Rates By Exchange Rate API');rateSource.href='https://www.exchangerate-api.com/';rateSource.rel='noopener noreferrer';
 host.replaceChildren(title);
 if(withOrders){
  const orders=el('div');host.append(orders);mountSellerOrderTabs(orders,request);
 }
 host.append(label('Hesabat ayı (Bakı vaxtı)',month),reports,status,toolbar,list,rateSource);
 if(withOrders){month.parentElement.hidden=true;reports.hidden=true;}
 if(!owner){const wallet=el('div');title.after(wallet);mountSellerBalance(wallet,{request});}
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
   const productName=userData(el('strong',p.title));productName.id='sf-'+(++named);
   summary.append(img,productName,el('span',p.active?'Aktiv':'Deaktiv','statusPill'+(p.active?' ok':'')),el('small',plans.length+' plan'));
   const rows=el('div',null,'paymentCostPlanList');set.append(summary,rows);list.append(set);
   for(const x of plans){
    const row=el('div',null,'paymentCostRow'),price=el('em'),cost=el('em'),profit=el('em'),percent=el('em'),priceFx=el('small'),profitFx=el('small'),input=el('input');
    input.inputMode='decimal';input.value=value(p,x);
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
    const planName=userData(el('em',x.name));planName.id='sf-'+(++named);
    row.append(cell('Plan',planName),cell('Satış qiyməti ($)',owner?input:price,priceFx),cell('Maya dəyəri ($)',owner?cost:input),
     cell('Bir satışdan mənfəət',profit,profitFx),cell('Mənfəət faizi',percent),cell('Son yenilənmə',el('em',x.updatedAt?(teamLocale()?.date(x.updatedAt)??new Date(x.updatedAt).toLocaleString('az-AZ',{timeZone:'Asia/Baku'})):'—')),saveButton);
    // Named by the words on the screen, so the name follows the panel's language.
    const priceName=input.closest('label').querySelector('b');priceName.id='sf-'+(++named);input.setAttribute('aria-labelledby',[priceName.id,productName.id,planName.id].join(' '));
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
 const viewId=++sellerOrderViewId;
 const panel=el('section',null,'sellerOrders'),nav=el('div',null,'sellerOrderSwitch'),report=el('section'),summary=el('section',null,'sellerOrderReport sellerCurrentReport'),form=el('form',null,'sellerOrderFilters'),chips=el('div',null,'sellerProductChips'),list=el('div',null,'sellerOrderList'),status=el('p',null,'sellerOrderStatus');
 status.setAttribute('role','status');
 const tt=(k,az)=>teamLocale()?.settings(k)??az;
 const tx=(k,az)=>teamLocale()?.sellerOrders?.(k)??az;
 // Sellers of own-account Spotify have the date tab beside "Orders"; the others keep the tabs they know.
 let dated=false;const tabName=(key,az)=>tx(key==='pending'&&dated?'ordersTab':key,az);
 const tabs=[['pending','Gözləyir'],['waiting','Tarix gözləyir'],['today','Təhvil verilib'],['all','Hamısı'],['cancelled','Ləğv']];
 const buttons=tabs.map(([key,az])=>{const node=b('',()=>{if(current!==key){current=key;page=1;}void read();});node.append(el('span',tabName(key,az)),el('b','—'));node.dataset.sellerTab=key;node.hidden=key==='waiting';nav.append(node);return node;});
 const search=el('input');search.type='search';search.name='search';search.maxLength=80;
 let current='pending',turn=0,seenPending=null,product='',timer,page=1;
 let pagination,visibleQuery='';
 const pager=el('div'),pageLabel=el('span');
 const previous=b('←',()=>{page--;void read();}),next=b('→',()=>{page++;void read();});
 previous.setAttribute('aria-label','Əvvəlki səhifə');next.setAttribute('aria-label','Növbəti səhifə');
 pager.append(previous,pageLabel,next);pager.hidden=true;
 form.onsubmit=e=>{e.preventDefault();clearTimeout(timer);page=1;void read();};
 search.oninput=()=>{clearTimeout(timer);page=1;timer=setTimeout(()=>void read(),250);};
 const lineIcon=path=>'<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';
 const top=el('div',null,'moTop'),heading=el('h2'),field=el('label',null,'moSearch'),refresh=b('',()=>{page=1;clearTimeout(timer);void read();});
 refresh.className='moTool';refresh.innerHTML=lineIcon('M20 11a8 8 0 1 0-2 6 M20 5v6h-6');
 field.innerHTML=lineIcon('M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14 M20 20l-4-4');field.append(search);
 form.append(field,refresh);top.append(heading,form);
 const renewals=el('details'),renewalList=el('div',null,'renewalRows'),renewalSummary=el('summary','Yenilənənlər');
 const loadRenewals=async(filter,page=1)=>{
  renewalList.textContent=english()?'Loading…':'Yüklənir…';
  try{
   const data=await request('/api/team/order-renewals?'+new URLSearchParams({filter,page}));
   const {renewalCard,ensureRenewalCardStyle}=await import('/community-assets/renewal-card.js?v=sk-1');
   ensureRenewalCardStyle();
   renewalSummary.textContent='Yenilənənlər '+Number(data.counts?.paid||0);
   renewalList.innerHTML=data.rows.map(row=>renewalCard(row)).join('');
   data.rows.forEach((row,i)=>{
    if(!row.orderId||row.state!=='delivered')return;
    const card=renewalList.children[i];if(!card)return;
    const panel=el('div',null,'deliveredAccountHost');card.append(panel);
    mountDeliveredAccountPanel(panel,row.orderId,id=>request('/api/team/panel/admin/payment-orders/'+encodeURIComponent(id)+'/delivered-accounts'),{english:english()});
   });
   if(!data.rows.length)renewalList.textContent=english()?'No records.':'Qeyd yoxdur.';
   if(page>1)renewalList.append(b('←',()=>void loadRenewals(filter,page-1)));
   if(page<data.pages)renewalList.append(b('→',()=>void loadRenewals(filter,page+1)));
  }catch{renewalList.textContent=english()?'Renewals are unavailable.':'Yenilənmələr əlçatan deyil.';}
 };
 renewals.append(renewalSummary,b('Yenilənənlər',()=>void loadRenewals('waiting')),
  b('Bitən məhsullar',()=>void loadRenewals('unrenewed')),renewalList);
 renewals.addEventListener('toggle',()=>{if(renewals.open&&!renewalList.hasChildNodes())void loadRenewals('waiting');});
 void request('/api/team/order-renewals?countOnly=true').then(({counts})=>{renewalSummary.textContent='Yenilənənlər '+Number(counts?.paid||0);}).catch(()=>{});
 panel.append(top,nav,summary,chips,status,list,pager,report,renewals);host.classList.add('sellerOrdersMounted');
 if(window.MirpanelTeam?.role==='seller')host.replaceChildren(panel);else host.prepend(panel);
 const english=()=>['en','ur','hi'].includes(window.MirpanelTeamI18n?.lang?.()||document.documentElement.lang);
 const azMonths='yanvar fevral mart aprel may iyun iyul avqust sentyabr oktyabr noyabr dekabr'.split(' ');
 const nameOfMonth=value=>english()?(teamLocale()?.date(value.slice(0,7)+'-01T12:00:00+04:00',{month:'long'})??new Intl.DateTimeFormat('en-GB',{month:'long',timeZone:'Asia/Baku'}).format(new Date(value.slice(0,7)+'-01T12:00:00+04:00'))):azMonths[Number(value.slice(5,7))-1];
 const localDay=value=>Number(value.slice(8,10))+' '+nameOfMonth(value);
 const completionTime=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Asia/Baku'});
 const date=value=>cardDate(value);
 const month=value=>nameOfMonth(value)+' '+value.slice(0,4);
 const money=(value,code='USD')=>value==null?'—':teamLocale()?.money(value,code)??new Intl.NumberFormat('en-US',{style:'currency',currency:code}).format(value);
 const statsLabels=['Satış sayı','Dövriyyə','Maya','Mənfəət'];
 const localValues=(values,currencies,index)=>currencies.filter(c=>values[c]?.[index]!=null).map(c=>fx(values[c][index],c)).join(' · ');
 function metrics(values,currencies,labels){
  const grid=el('div',null,'sellerOrderMetrics');
  labels.forEach((label,i)=>{
   const cell=el('div',null,'sellerOrderMetric'),index=i-(labels.length===4?1:0);
   cell.append(el('small',label),el('strong',index<0?String(values.count):money(values.USD[index]),index===2?'sellerOrderGain':index===0?'sellerOrderPaid':''));
   if(index>=0&&currencies.length)cell.append(el('small',localValues(values,currencies,index),'sellerSecondCurrency'));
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
 function drawReport(d){
  report.replaceChildren();report.hidden=!d.report;if(!d.report)return;
  report.className='sellerOrderReport';
  const currencies=currenciesFor(d);
  const details=el('details',null,'paymentReportDetails'),archive=el('details',null,'paymentReportDetails');
  details.append(el('summary','Məhsul və plan üzrə ətraflı hesabat'));archive.append(el('summary','Aylıq arxiv'));
  const products=Map.groupBy(d.report.breakdown,row=>row.productId??row.title);
  for(const rows of products.values())details.append(el('h4',rows[0].title),table(rows,currencies,'Plan'));
  if(!products.size)details.append(el('p','Məlumat yoxdur.'));
  archive.append(d.report.archive.length?table(d.report.archive,currencies,'Ay'):el('p','Məlumat yoxdur.'));
  report.append(details,archive);
 }
 function openDelivery(o,line,index,who,readAccounts){
  if(!line.delivery||document.querySelector('.sellerDeliverySheet[open]'))return;
  const extension=line.delivery.mode==='renewal',renewalLabel=english()?'Complete renewal':'Yeniləməni tamamla';
  const dlg=el('dialog',null,'sellerOrderSheet sellerDeliverySheet'),head=el('header'),info=el('div',null,'sellerDeliverySummary'),credentials=el('div',null,'sellerDeliveryCredentials');
  dlg.dataset.orderId=o.id;
  let busy=false,pending;
  const close=()=>{if(!busy)dlg.close();};
  const x=b('',close);x.innerHTML=lineIcon('M6 6l12 12M18 6 6 18');x.setAttribute('aria-label',tx('close','Bağla'));
  const title=el('h2',extension?renewalLabel+' · № '+o.code:tx('deliverTitle','Təhvil et · № {n}').replace('{n}',o.code));dlg.setAttribute('aria-label',title.textContent);
  head.append(title,x);
  info.append(userData(el('strong',[line.title,line.plan].filter(Boolean).join(' · '))),userData(el('small',who)));
  const editors=new Map(),stock=line.delivery.mode==='netflix-stock',required=line.id==='spotify'&&!extension&&!stock;
  const icon=path=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg>';
  const note=userData(el('div',null,'sellerDeliveryChanges'));note.setAttribute('aria-live','polite');
  function paintChanges(){
   note.replaceChildren(...[...editors].flatMap(([, {input,original}])=>input.value!==original?
    [el('p','Changed: '+(original||'—')+' → '+(input.value||'—'))]:[]));
  }
  if(!extension&&!stock)for(const [key,label,path] of [['email','Gmail','M3 6h18v13H3zM3 7l9 7 9-7'],['password',required?'Password':'Password or link','M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3']]){
   const raw=line.account?.[key],original=raw==='••••'?'':raw||'',row=el('div',null,'deliveryCompactRow'),input=el('input');
   input.name=key;input.type=key==='email'?'email':'text';input.autocomplete='off';input.spellcheck=false;input.autocapitalize='off';input.maxLength=key==='email'?254:512;input.value=original;input.placeholder=label;input.setAttribute('aria-label',label);
   const copy=b('',async()=>{try{await navigator.clipboard.writeText(input.value);}catch{error.textContent='Copy failed.';}});
   copy.className='deliveryCompactCopy';copy.innerHTML=icon('M9 9h11v11H9zM5 15H4V4h11v1');copy.setAttribute('aria-label','Copy '+label);
   row.innerHTML=icon(path);input.oninput=()=>{editors.get(key).dirty=true;paint();};editors.set(key,{input,original,copy});row.append(input,copy);credentials.append(row);
  }
  const message=el('p',extension?(english()?'Confirm only after extending the existing subscription.':'Yalnız mövcud abunəliyi uzatdıqdan sonra təsdiqləyin.'):line.delivery.message||tx('stockDelivery','Hazır stokdan otaq ayrılacaq.'),'sellerDeliveryMessage');
  userData(message);message.classList.add('is-preview');
  const more=b(tx('showMessage','▾ Tam mesajı göstər'),()=>{
   const expanded=message.classList.toggle('is-preview')===false;
   more.setAttribute('aria-expanded',String(expanded));more.textContent=tx(expanded?'hideMessage':'showMessage',expanded?'▴ Mesajı yığ':'▾ Tam mesajı göstər');
  });more.setAttribute('aria-expanded','false');
  const actions=el('div',null,'teamDialogActions'),cancel=b(tx('cancelAction','Ləğv et'),close),error=userData(el('p'));error.setAttribute('role','alert');
  let requestId=crypto.randomUUID();
  const warning=el('p','Password is required for Spotify','deliveryCompactWarning');
  const confirm=b(extension?renewalLabel:'Deliver',async()=>{
   if(busy||confirm.disabled)return;
   const changes=[...editors].filter(([,v])=>v.input.value!==v.original);
   if(changes.some(([key,v])=>!v.input.checkValidity()||!v.input.value.trim()&&!(key==='password'&&!required&&line.id!=='netflix'&&v.input.value===''))){error.textContent='Enter valid account details.';return;}
   pending??={requestId,line:index,quantity:1,...(extension?{completeRenewal:true,renewalApplied:true}:Object.fromEntries(changes.map(([key,v])=>[key,v.input.value])))};
   busy=true;paint();error.textContent='';
   try{
    const result=await request('/api/admin/payment-orders/'+o.id+'/delivery',pending);
    dlg.close();
    if(result.status==='completed'||result.deliveryCreditCents>0){
     const credit=Number(result.deliveryCreditCents||0);
     const message=credit>0?(english()?'Delivered · +'+usd(credit/100)+' added to balance':'Təhvil verildi · balansa +'+usd(credit/100)+' əlavə olundu'):tx('deliverySuccess','№ {n} təhvil verildi').replace('{n}',o.code);
     const notice=userData(el('p',message,'teamToast is-ok sellerDeliveryNotice'));
     notice.setAttribute('role','status');document.body.append(notice);setTimeout(()=>notice.remove(),5000);
    }
    if(result.sellerBalanceCents!=null)window.dispatchEvent(new CustomEvent('mirpanel:seller-balance-change',{detail:result.sellerBalanceCents}));
    if(result.status==='completed'&&current==='pending'){current='today';page=1;}
    await read();
   }catch(e){
    error.textContent=localeError(e)||tx('deliveryError','Təhvil təsdiqlənmədi.');
    if(e.status>=400&&e.status<500)pending=null;
   }finally{busy=false;paint();}
  });confirm.classList.add('primary');actions.append(cancel,confirm);
  function paint(){
   const missing=required&&!editors.get('password')?.input.value.trim();warning.hidden=!missing;
   confirm.disabled=busy||missing||!extension&&!stock&&![...editors.values()].some(({input})=>input.value.trim());
   cancel.disabled=x.disabled=busy;for(const {input,copy} of editors.values()){input.readOnly=busy||!!pending;copy.disabled=!input.value;}
   paintChanges();
  }
  if(extension)dlg.append(head,info,el('small',tx('deliveryMessage','Müştəriyə gedəcək təhvil mesajı'),'sellerDeliveryLabel'),message,more,error,actions);
  else{
   dlg.classList.add('deliveryCompact');dlg.setAttribute('aria-label','Deliver');head.className='deliveryCompactHead';
   const logo=el('img');logo.alt='';logo.hidden=!line.image;if(line.image)logo.src=line.image;
   info.lastElementChild.textContent=[who,'№ '+o.code].filter(Boolean).join(' · ');
   x.className='deliveryCompactClose';x.setAttribute('aria-label','Close');x.innerHTML=icon('M6 6l12 12M18 6 6 18');head.replaceChildren(logo,info,x);
   const group=el('div',null,'deliveryCompactGroup'),instructions=el('details',null,'deliveryCompactInstructions'),summary=el('summary');
   summary.innerHTML=icon('M5 4h14v16H5zM8 9h8M8 13h8M8 17h4')+'<span>Instructions</span>'+icon('m9 6 6 6-6 6');
   if(stock&&!line.delivery.message)message.textContent='A room will be assigned from ready stock.';
   message.classList.remove('is-preview');instructions.append(summary,message);group.append(credentials,instructions);cancel.remove();actions.append(warning);
   dlg.append(head,group,note,error,actions);
  }
  paint();dlg.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
  dlg.addEventListener('click',e=>{if(e.target===dlg){
   const r=dlg.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();
  }});
  const viewport=extension?null:window.visualViewport,fit=()=>{if(viewport){dlg.style.setProperty('--delivery-height',viewport.height+'px');dlg.style.setProperty('--delivery-top',viewport.offsetTop+'px');}};
  viewport?.addEventListener('resize',fit);viewport?.addEventListener('scroll',fit);fit();
  dlg.addEventListener('close',()=>{viewport?.removeEventListener('resize',fit);viewport?.removeEventListener('scroll',fit);dlg.remove();},{once:true});document.body.append(dlg);dlg.showModal();
  if(editors.size&&['email','password'].some(key=>line.account?.[key]==='••••'))void readAccounts?.().then(()=>{
   if(!dlg.open||busy||pending)return;
   for(const [key,field] of editors){const value=line.account?.[key];if(!value||value==='••••')continue;if(!field.dirty)field.input.value=value;field.original=value;}
   paint();
  }).catch(()=>{});
 }
 // "Not expired yet": the day the customer's own plan ends. The server checks the same limits again.
 function openWaitDate(o,chosen=null){
  const dayMs=86400000,today=dayKey.format(new Date()),shift=n=>new Date(Date.parse(today)+n*dayMs).toISOString().slice(0,10);
  const dlg=el('dialog',null,'spotifyClaimModal spotifyWaitModal'),title=el('h3','When does the current plan end?'),choices=el('div',null,'spotifyWaitChoices'),picker=el('label',null,'spotifyWaitPicker'),input=el('input'),note=el('p',null,'spotifyWaitNote'),error=el('p',null,'spotifyWaitError'),footer=el('div',null,'spotifyClaimActions');
  dlg.dataset.orderId=o.id;title.id='seller-wait-title-'+viewId;dlg.setAttribute('aria-labelledby',title.id);error.setAttribute('role','alert');error.hidden=true;note.setAttribute('aria-live','polite');
  input.type='date';input.min=shift(1);input.max=shift(60);input.setAttribute('aria-label','Pick a date');picker.append(input);picker.hidden=true;
  let day=null,busy=false;
  const options=[['Tomorrow',shift(1)],['In 2 days',shift(2)],['In 3 days',shift(3)],['Other',null]];
  const paint=(other=false)=>{
   [...choices.children].forEach((node,i)=>node.setAttribute('aria-pressed',String(i===3?other:!other&&options[i][1]===day)));
   picker.hidden=!other;choices.children[3].lastElementChild.textContent=other&&day?cardDate(day,true):'Pick a date';
   note.textContent=day?'The customer gets a site message and an email. The order comes back to Orders on '+cardDate(day,true)+'.':'Pick a date up to 60 days ahead.';
   confirm.disabled=busy||!day||day===chosen;cancel.disabled=busy;
  };
  const cancel=b('Cancel',()=>dlg.close()),confirm=b('Confirm',async()=>{
   if(busy||!day)return;
   busy=true;error.hidden=true;paint(!picker.hidden);
   try{await request('/api/team/spotify-orders/'+encodeURIComponent(o.id)+'/wait',{endsOn:day});dlg.close();await read();}
   catch(e){busy=false;error.textContent=e.message||'Order action unavailable';error.hidden=false;paint(!picker.hidden);}
  });
  for(const [name,value] of options){const node=b('',()=>{if(busy)return;day=value||(input.value&&input.checkValidity()?input.value:null);paint(!value);if(!value)input.focus();});node.append(el('strong',name),el('small',value?cardDate(value,true):'Pick a date'));choices.append(node);}
  input.onchange=input.oninput=()=>{day=input.value&&input.checkValidity()?input.value:null;paint(true);};
  confirm.classList.add('primary');footer.append(cancel,confirm);dlg.append(title,el('p','№ '+o.code+' · Spotify Premium','spotifyWaitOrder'),choices,picker,note,error,footer);
  const other=chosen&&!options.some(([,value])=>value===chosen);day=chosen||shift(1);if(other)input.value=chosen;paint(!!other);
  dlg.addEventListener('cancel',e=>{if(busy)e.preventDefault();});dlg.addEventListener('close',()=>dlg.remove(),{once:true});document.body.append(dlg);dlg.showModal();
 }
 function cardDate(value,en=english()){
  if(!value||!Number.isFinite(Date.parse(value)))return '—';
  const calendar=/^\d{4}-\d{2}-\d{2}$/.test(value);
  const options={day:'numeric',month:en?'long':'numeric',timeZone:'Asia/Baku',...(calendar?{}:{hour:'2-digit',minute:'2-digit',hourCycle:'h23'})};
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',options).formatToParts(new Date(calendar?value+'T12:00:00+04:00':value)).map(({type,value})=>[type,value]));
  return parts.day+' '+(en?parts.month:azMonths[Number(parts.month)-1])+(calendar?'':' · '+parts.hour+':'+parts.minute);
 }
 const cardText=(key,az)=>english()?tx(key,az):az;
 const svg=path=>{const node=document.createElementNS('http://www.w3.org/2000/svg','svg'),p=document.createElementNS(node.namespaceURI,'path');for(const [k,v] of Object.entries({viewBox:'0 0 24 24',width:16,height:16,fill:'none',stroke:'currentColor','stroke-width':1.8,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))node.setAttribute(k,v);p.setAttribute('d',path);node.append(p);return node;};
 const dayKey=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Baku'});
 const when=(value,en=english())=>value&&Number.isFinite(Date.parse(value))&&dayKey.format(new Date(value))===dayKey.format(new Date())?(en?'Today':'Bu gün')+' · '+completionTime.format(new Date(value)):cardDate(value,en);
 const say=(en,az)=>english()?en:az;
 // One login, one button: only the values, one under the other. Without a login the box does not exist.
 function fillAccount(host,account,review=false){
  const rows=[['Gmail',account?.email,'email'],[say('Pass','Şifrə'),account?.password,'password']].filter(row=>row[1]);
  host.querySelectorAll('.moFields,.moCopyBox,.moCopyFailed').forEach(node=>node.remove());
  host.classList.toggle('isFilled',!!rows.length);if(!rows.length)return;
  const fields=el('div',null,'moFields'),values=[];
  for(const [name,value,kind] of rows){
   const row=el('div',null,'moField'),field=userData(el('span',value,'sellerCredentialValue'));field.dataset.orderFieldValue='';
   if(review&&value!=='••••')field.dataset.reviewField=kind;
   values.push(field);row.append(el('span',name),field);fields.append(row);
  }
  const button=b('',()=>void window.MirpanelCopy?.from(button,values.map(field=>(field.querySelector('strong')?.textContent??field.textContent).trim()).join('\n'),english()));
  button.className='moCopyBox';button.setAttribute('aria-label',say('Copy the login','Hesabı kopyala'));button.innerHTML=window.MirpanelCopy?.icon||'';button.append(el('em',say('Copy','Kopyala')));
  button.disabled=rows.some(row=>row[1]==='••••');host.append(fields,button);
 }
 const collapsed=new Set(),openFacts=new Set();
 // The same frame for every seller card: head, product, login, customer, money, buttons.
 function frame(o,{pills=[],time,key=o.id,onOpen}){
  const box=el('article',null,'paymentOrderAdminCard moCard moOrder sellerOrderCard');box.dataset.paymentOrderId=o.id;box.dataset.orderCode=o.code;box.dataset.state=o.state;
  const head=el('div',null,'moHead'),number=b('№ '+o.code,()=>void window.MirpanelCopy?.from(number,String(o.code),english())),meta=el('div',null,'paymentOrderCardMeta'),details=el('div',null,'moDetails'),notes=el('div',null,'moNotes'),body=el('div',null,'moBody noPay'),main=el('div',null,'moMain'),actions=el('div',null,'paymentOrderActions moActions');
  number.className='paymentOrderCardNumber';number.title=say('Copy the number','Nömrəni kopyala');userData(number);meta.append(...pills);
  const openKey=current+':'+key,toggle=b('',()=>{const show=details.hidden;details.hidden=!show;toggle.setAttribute('aria-expanded',String(show));show?collapsed.delete(openKey):collapsed.add(openKey);if(show)onOpen?.();});
  toggle.className='paymentOrderCardToggle';toggle.setAttribute('aria-label',say('Order № ','Sifariş № ')+o.code);toggle.append(svg('m6 9 6 6 6-6'));
  details.id='seller-detail-'+viewId+'-'+key;details.hidden=collapsed.has(openKey);toggle.setAttribute('aria-expanded',String(!details.hidden));toggle.setAttribute('aria-controls',details.id);
  head.append(number,meta,time,toggle);body.append(main,actions);details.append(notes,body);
  box.append(head,details,userData(el('p',o.lines.map(line=>line.title).join(' + '),'moShut')));
  return {box,head,notes,body,main,actions};
 }
 // "Netflix + Canva": pictures one behind the other and a name for every unit.
 function goods(lines,name=line=>line.title){
  const group=el('div',null,'moGoods'),art=el('div',null,'paymentOrderArtwork'),words=el('div',null,'moNames sellerOrderProductText'),title=el('b'),byTitle=new Map(),plans=new Map();
  lines.forEach(line=>{const t=name(line),n=Number(line.quantity)||1,plan=JSON.stringify([t,line.plan]);byTitle.set(t,(byTitle.get(t)||0)+n);const old=plans.get(plan)||{line,n:0};old.n+=n;plans.set(plan,old);});
  const seen=new Set(),units=lines.flatMap(line=>Array.from({length:Math.min(50,Number(line.quantity)||1)},()=>{const again=seen.has(name(line));seen.add(name(line));return {line,again};})).sort((x,y)=>x.again-y.again);
  for(const {line} of units.slice(0,3)){
   const unit=el('div',null,'paymentOrderArtworkUnit'),picture=el('div',null,'paymentOrderArtworkFrame'),letter=userData(el('span',String(name(line)||'?').trim().charAt(0)));letter.setAttribute('aria-hidden','true');picture.append(letter);
   if(line.image){const img=el('img');img.alt='';img.loading='lazy';img.onerror=()=>img.remove();img.src=line.image;picture.append(img);}
   unit.append(picture);art.append(unit);
  }
  if(units.length>3)art.append(el('span','+'+(units.length-3),'paymentOrderArtworkMore'));
  for(const [t,n] of byTitle)for(let i=0;i<(n>=4?1:n);i++){
   if(title.childNodes.length)title.append(el('i',' + ','moPlus'));
   title.append(userData(el('strong',t)));if(n>=4)title.append(el('span',' × '+n,'moTimes'));
  }
  words.append(title,userData(el('small',[...plans.values()].map(({line,n})=>[line.plan,cardText('qty','Say {n}').replace('{n}',n)].filter(Boolean).join(' · ')).join(' + '))));group.append(art,words);return group;
 }
 function renderCard(o){
  if(o.spotifyClaim&&o.lines.some(line=>line.spotify)&&o.lines.length>1){
   const group=el('div',null,'sellerOrderPair'),others=o.lines.filter(line=>!line.spotify);
   for(const line of o.lines.filter(line=>line.spotify))group.append(renderCard({...o,lines:[line]}));
   if(others.length)group.append(renderCard({...o,spotifyMixed:true,spotifyClaim:null,lines:others,canDeliver:o.state==='pending'}));
   return group;
  }
  const credentialHosts=[];
  let dataRequest,box;
  function readAccounts(){
   if(!dataRequest)dataRequest=request('/api/team/panel/admin/payment-orders/'+encodeURIComponent(o.id)+'/delivered-accounts').then(data=>{
    if(!box?.isConnected||o.spotifyClaim?.deadlineAt&&o.spotifyClaim.deadlineAt<=Date.now())return data;
    for(const block of data.lines||[]){
     const line=o.lines.find((item,index)=>(item.index??index)===block.index),host=credentialHosts[block.index];
     if(!line||!host)continue;
     if(!['pending','info'].includes(o.state))continue;
     if(block.submitted)line.account=block.submitted;
     const canReview=line.remaining>0&&o.lines.length===1;
     fillAccount(host,line.account,!o.spotifyClaim&&canReview);
    }
    return data;
   }).finally(()=>{dataRequest=null;});
   return dataRequest;
  }
  const launchDelivery=(line,index,who)=>{
   if(o.spotifyClaim&&(!o.spotifyClaim.mine||o.spotifyClaim.deadlineAt&&o.spotifyClaim.deadlineAt<=Date.now()))return;
   openDelivery(o,line,index,who,readAccounts);
  };
  if(o.spotifyClaim){
   const claim=o.spotifyClaim,line=o.lines[0],index=line.index??0;
   const icons={take:'M12 3v10M8 7l4-4 4 4M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4',lock:'M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3',check:'m5 12 4 4L19 6',alert:'M12 4 2.8 20h18.4zM12 10v4M12 17h.01',swap:'M4 8h13l-3-3M20 16H7l3 3',calendar:'M7 3v4M17 3v4M4 6h16v14H4zM4 11h16',mail:'M3 6h18v13H3zM3 7l9 7 9-7',info:'M12 11v5M12 8h.01M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18',clock:'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18'};
   const wait=claim.wait,ready=!claim.handler&&claim.readyOn,left=wait?Math.round((Date.parse(wait.endsOn)-Date.parse(dayKey.format(new Date())))/86400000):0;
   const tag=el('span',wait?'Ends '+(left<=1?'tomorrow':'in '+left+' days'):ready?'Ready to renew':claim.waiting?'Waiting for customer':claim.mine?'Yours':claim.handler?claim.handler+' is working':'New','statusPill spotifyClaimTag '+(wait?'is-dated':claim.waiting?'is-waiting':claim.mine||!claim.handler?'status-preparing':''));
   const time=el('span',wait?'Back on '+cardDate(wait.endsOn,true):ready?(ready===dayKey.format(new Date())?'Today · ':'')+cardDate(ready,true):claim.waiting?'timer paused':when(o.createdAt,true),'moWhen spotifyClaimTime');
   if(wait)time.prepend(svg(icons.calendar));
   const card=frame(o,{pills:[tag],time,key:o.id+':spotify',onOpen:()=>{if(claim.mine)void readAccounts().catch(()=>{});}}),{main,actions}=card;box=card.box;box.classList.add('spotifyClaimCard');
   if(claim.deadlineAt){const bar=el('div',null,'spotifyClaimBar'),fill=el('i');bar.append(fill);card.head.after(bar);time.classList.toggle('isClock',claim.mine);const tick=()=>{const seconds=Math.max(0,Math.ceil((claim.deadlineAt-Date.now())/1000));time.replaceChildren(svg(icons.clock),document.createTextNode(String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0')+(claim.mine?'':' left')));fill.style.width=Math.min(100,seconds/18)+'%';};tick();const timer=setInterval(()=>{if(!box.isConnected)clearInterval(timer);else{
    tick();
    if(claim.mine&&claim.deadlineAt<=Date.now()){
     line.account=null;credentialHosts[index]?.replaceChildren();
     for(const button of box.querySelectorAll('.moActions button'))button.disabled=true;
     const sheet=document.querySelector('.sellerDeliverySheet[open]');
     if(sheet?.dataset.orderId===o.id)sheet.close();
     clearInterval(timer);
    }
   }},1000);}
   main.append(goods(o.lines,()=>'Spotify Premium (Own account)'));
   const hint=(text,cls='spotifyClaimHint')=>main.append(el('div',text,cls));
   if(claim.mine&&!wait){const accounts=el('div',null,'moAccounts'),account=el('section',null,'moBox moOwn sellerCredentialHost');credentialHosts[index]=account;fillAccount(account,line.account);accounts.append(account);main.append(accounts);}
   if(claim.exclusiveUntil>Date.now())hint('Only you can see this for '+Math.ceil((claim.exclusiveUntil-Date.now())/60000)+' min');
   if(claim.customerRepliedAt)hint('Customer replied · '+completionTime.format(new Date(claim.customerRepliedAt)),'spotifyClaimReply');
   const noted=(kind,text,cls)=>{const node=el('div',null,'spotifyClaimHint spotifyClaimNote '+cls);node.append(svg(icons[kind]),el('span',text));main.append(node);};
   const button=(label,kind,fn)=>{const control=b('',fn);if(icons[kind])control.append(svg(icons[kind]));control.append(document.createTextNode(label));return control;};
   const act=async(action,control)=>{if(control)control.disabled=true;try{await request('/api/team/spotify-orders/'+encodeURIComponent(o.id)+'/'+action,{});await read();}catch(error){status.textContent=error.message||'Order action unavailable';if(control)control.disabled=false;}};
   if(claim.mine&&!wait&&!claim.waiting&&claim.previousHandler)noted('info',claim.previousHandler+' opened this order before. Check that Premium is not already active.','spotifyClaimBefore');
   if(wait){
    if(wait.noticedAt)noted('mail','Customer was notified · '+completionTime.format(new Date(wait.noticedAt)),'spotifyClaimNoticed');
    const change=button('Change date','calendar',()=>openWaitDate(o,wait.endsOn));change.dataset.spotifyHalf='';actions.append(change);
   }else if(!claim.handler){const take=button('Take order','take',()=>{collapsed.delete('pending:'+o.id+':spotify');return act('take',take);});take.classList.add('primary');actions.append(take);hint('Take the order to see the login');}
   else if(!claim.mine){const lock=el('div',null,'spotifyClaimLocked');lock.append(svg(icons.lock),document.createTextNode('Locked'));actions.append(lock);}
   else if(claim.waiting)hint('Order stays with you. Customer is notified on site + Gmail.');
   else{
    const deliver=button('Deliver','check',()=>launchDelivery(line,index,''));deliver.disabled=!line.delivery;deliver.dataset.sellerDeliver='';deliver.classList.add('primary');
    const report=button('Report problem','alert',()=>{
     const dlg=el('dialog',null,'spotifyClaimModal'),title=el('h3','What is the problem? · №'+o.code),choices=el('div'),notice=el('p',null,'spotifyClaimWarning'),footer=el('div',null,'spotifyClaimActions');
     const wrong=b('Wrong password',()=>choose(false));choices.append(wrong);let free,selected=false;
     const choose=value=>{selected=value;wrong.setAttribute('aria-pressed',String(!value));free?.setAttribute('aria-pressed',String(value));notice.hidden=!value;submit.textContent=value?'Pass to '+claim.other:'Report problem';};
     if(claim.canFree){free=b('Free plan shown',()=>choose(true));choices.append(free);}
     notice.textContent='This order will be passed to '+claim.other+'. No message to customer. It stays with the other seller even after 30 min.';
     const submit=b('Report problem',async()=>{submit.disabled=true;try{if(selected)await request('/api/team/spotify-orders/'+o.id+'/free',{});else await request('/api/team/orders/'+o.id+'/problem',{reason:'password',note:'Spotify şifrəniz yanlışdır, zəhmət olmasa yeni şifrəni göndərin.',productLineId:o.id+':'+index+':0'});dlg.close();await read();}catch(error){notice.hidden=false;notice.textContent=error.message||'Order action unavailable';submit.disabled=false;}});
     footer.append(b('Cancel',()=>dlg.close()),submit);dlg.append(title,choices,notice,footer);document.body.append(dlg);choose(false);dlg.addEventListener('close',()=>dlg.remove(),{once:true});dlg.showModal();
    });
    const early=button('Not expired yet','calendar',()=>openWaitDate(o));early.classList.add('moGold');early.dataset.spotifyWait='';
    actions.append(deliver,early,report);
    if(!claim.permanent&&claim.other){const pass=button('Pass to '+claim.other,'swap',()=>act('pass',pass));pass.dataset.spotifyHalf=report.dataset.spotifyHalf='';actions.append(pass);}
    hint('No action in 30 min → '+(claim.permanent?'order stays with you':'order becomes free again'));
   }
   if(claim.mine&&!wait){const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)){observer.disconnect();void readAccounts().catch(()=>{});}});observer.observe(box);}
   return box;
  }
  const live=['pending','info'].includes(o.state),several=o.lines.length>1,completedToday=current==='today'&&o.completedAt;
  const active=o.lines.reduce((sum,line)=>sum+line.quantity,0);
  const caption=o.partialUnits?say(active+' active · '+o.partialUnits+' cancelled',active+' aktiv · '+o.partialUnits+' ləğv edildi'):{completed:say('Delivered','Təhvil verildi'),pending:tx('pending','Gözləyir'),info:tx('waitingCustomer','Müştəridən geri dönüş gözlənilir'),cancelled:tt('cancelledBadge','Ləğv edildi')}[o.state];
  const pill=el('span',caption,'statusPill sellerOrderBadge status-'+(o.partialUnits?'partial_cancelled':{completed:'completed',cancelled:'cancelled'}[o.state]||'preparing'));pill.dataset.state=o.partialUnits?'partial':o.state;
  const pills=[];
  if(live){const chip=el('span',o.passwordUpdatedAt?say('Updated password','Şifrə yenilənib'):say('New','Yeni'),'statusPill sellerOrderArrival '+(o.passwordUpdatedAt?'isUpdated':'status-preparing'));chip.dataset.updated=String(!!o.passwordUpdatedAt);pills.push(chip);}
  // "New" already says that the order waits; every other state has its own word.
  if(!live||o.state!=='pending'||o.partialUnits)pills.push(pill);
  const time=el('span',null,'moWhen');
  time.append(el('time',completedToday?say('completed ','tamamlandı ')+completionTime.format(new Date(o.completedAt)):when(o.createdAt)));
  if((o.state==='completed'||completedToday)&&o.completedBy)time.append(userData(el('small',say('Completed by: ','Tamamladı: ')+o.completedBy)));
  const card=frame(o,{pills,time,key:o.id+(o.spotifyMixed?':rest':''),onOpen:()=>{if(live)void readAccounts().catch(()=>{});}}),{main,actions,notes,body}=card;box=card.box;
  const note=text=>notes.append(userData(el('p',text,'moText')));
  const ordered=o.lines.map((line,index)=>({line,index:line.index??index}));
  if(live&&several)ordered.sort((x,y)=>Number(y.line.remaining>0)-Number(x.line.remaining>0));
  const waiting=ordered.filter(({line})=>line.remaining>0),done=live&&several?ordered.filter(({line})=>line.remaining<=0):[];
  if(live&&several&&waiting.length===1)note(say('Only '+waiting[0].line.title+' is waiting for delivery.','Yalnız '+waiting[0].line.title+' təhvil gözləyir.'));
  for(const {line} of done)note(line.title+' · '+say('Delivered','Təhvil verildi'));
  if(live&&o.passwordUpdatedAt&&(!several||waiting.length===1))notes.append(el('p',tx('passwordUpdated','Müştəri şifrəni yenilədi'),'moText sellerPasswordUpdated'));
  main.append(goods(ordered.map(({line})=>line)));
  const accounts=el('div',null,'moAccounts'),titles=ordered.map(({line})=>line.title);
  if(live)for(const [at,{line,index:i}] of ordered.entries()){
   if(several&&line.remaining<=0)continue;
   // Two logins are never mixed: the product or "Account 1 / Account 2" stands above each.
   const host=el('section',null,'moBox moOwn sellerOrderLine sellerCredentialHost'),twins=titles.map((t,n)=>t===line.title?n:-1).filter(n=>n>=0);
   const name=[new Set(titles).size>1?line.title:'',twins.length>1?say('Account ','Hesab ')+(twins.indexOf(at)+1):''].filter(Boolean).join(' · ');
   if(name)host.append(userData(el('h4',name)));
   credentialHosts[i]=host;fillAccount(host,line.account,line.remaining>0&&!several);accounts.append(host);
  }
  if(accounts.childNodes.length)main.append(accounts);
  if(o.state==='completed'){const given=el('section',null,'moGiven'),host=el('div',null,'deliveredAccountHost moAccount');given.append(el('h4',say('Delivered account','Təhvil verilən hesab')),host);accounts.append(given);main.append(accounts);mountDeliveredAccountPanel(host,o.id,readAccounts,{english:english()});}
  const who=[o.customer?.name,o.customer?.id&&'#'+o.customer.id].filter(Boolean).join(' · '),customer=completedToday?o.customer?.name||who:who,people=el('div',null,'moWho');
  if(customer){const span=el('span',tx('customer','Müştəri')+' ');span.append(userData(el('b',customer)));people.append(span);}
  const prices=line=>line.money.USD.map((value,i)=>[cardText(['sales','cost','profit'][i],['Satış','Maya','Qazanc'][i]),value]);
  if(several){
   // What one product costs and how much of it is left waits under "Details".
   const info=el('details',null,'moInfo'),facts=el('div',null,'moFacts');info.open=openFacts.has(o.id);info.addEventListener('toggle',()=>info.open?openFacts.add(o.id):openFacts.delete(o.id));
   for(const {line} of ordered){const row=el('div');row.append(userData(el('span',[line.title,line.plan].filter(Boolean).join(' · '))),el('b',[cardText('qty','Say {n}').replace('{n}',line.quantity),line.remaining>0?tx('remaining','{n} ədəd qalıb').replace('{n}',line.remaining):'',...(o.state==='cancelled'?[]:prices(line).map(([name,value])=>name+' '+money(value)))].filter(Boolean).join(' · ')));facts.append(row);}
   info.append(el('summary',say('Details','Ətraflı')),facts);people.append(info);
  }
  if(people.childNodes.length)main.append(people);
  if(o.cancellation){
   const c=o.cancellation,by=({admin:'Admin',staff:say('Staff','İşçi'),seller:say('Seller','Satıcı')})[c.actor];
   note((c.reasonOmitted?say('No reason given','Səbəb yazılmayıb')+(by?' · '+say('Cancelled by: ','Ləğv etdi: ')+by:''):c.reason||tt('cancelledBadge','Ləğv edildi'))+' · '+date(c.at));
  }
  if(o.state!=='cancelled'){
   // The money is the sum of the seller's own products in this order.
   const pay=el('div',null,'moPay');
   for(let i=0;i<3;i++){
    const values=o.lines.map(line=>line.money.USD[i]),total=values.some(value=>value==null)?null:Math.round(values.reduce((sum,value)=>sum+value*100,0))/100,row=el('div',null,['isPaid','','moGain'][i]);
    if(i===2&&total==null)row.append(el('small',say('Price not set','Qiymət təyin edilməyib')));
    else row.append(el('small',cardText(['sales','cost','profit'][i],['Satış','Maya','Qazanc'][i])),el('b',money(total)));
    pay.append(row);
   }
   main.after(pay);body.classList.remove('noPay');
  }
  const work=ordered.filter(({line})=>(o.canDeliver===true||o.state==='info')&&(line.remaining>0||o.correction));
  if(work.length){
   if(o.canDeliver)for(const {line,index:i} of work){
    const name=line.delivery?.mode==='renewal'?say('Complete renewal','Yeniləməni tamamla'):cardText('deliver','Təhvil ver');
    const deliver=b('',()=>launchDelivery(line,i,who));deliver.append(userData(el('span',work.length>1?name+' · '+line.title:name)));
    deliver.classList.add('primary');deliver.dataset.sellerDeliver='';deliver.disabled=o.state==='info'||!line.delivery;actions.append(deliver);
   }
   const problem=b(o.passwordUpdatedAt||o.state==='info'?tx('problemAgain','Yenidən problem bildir'):o.renewal?say('Report a problem','Problem bildir'):cardText('wrongPassword','Şifrə yanlışdır'),()=>window.MirpanelTeamV2?.openSellerProblem(o.id,o.renewal));problem.dataset.teamProblem='';actions.append(problem);
  }
  if(o.canReportCorrection)actions.append(b(say('Report again','Yenidən bildir'),()=>window.MirpanelTeamV2?.openSellerProblem(o.id)));
  if(live){
   const observer=new IntersectionObserver(entries=>{
    if(entries.some(entry=>entry.isIntersecting)){observer.disconnect();void readAccounts().catch(()=>{});}
   });observer.observe(body);
  }
  return box;
 }
 let revision=null,lastSync=0;
 async function read(automatic=false){
  const t=++turn,tab=current;
  heading.textContent=english()?'Orders':'Sifarişlər';refresh.setAttribute('aria-label',english()?'Refresh':'Yenilə');refresh.title=refresh.getAttribute('aria-label');
  search.placeholder=tx('search','Sifariş № və ya müştəri adı');search.setAttribute('aria-label',tx('search','Sifariş № və ya müştəri adı'));
  buttons.forEach((button,i)=>button.setAttribute('aria-pressed',String(tabs[i][0]===tab)));
  if(!list.childElementCount)status.textContent=tx('loading','Yüklənir…');
  list.setAttribute('aria-busy','true');previous.disabled=next.disabled=true;
  try{
   const params=new URLSearchParams({tab,page});if(search.value.trim())params.set('search',search.value.trim());if(product)params.set('product',product);
   const key=params.toString();
   list.inert=Boolean(visibleQuery&&visibleQuery!==key);
   params.set('probe','1');
   if(automatic&&visibleQuery===key&&revision)params.set('revision',revision);
   lastSync=Date.now();
   const d=await request('/api/team/seller-orders?'+params);if(t!==turn)return;
   params.delete('probe');params.delete('revision');
   if(d.unchanged&&visibleQuery===key){list.inert=false;status.textContent='';return;}
   revision=d.revision??null;
   if(tab==='pending'&&page===1&&!params.has('search')&&!params.has('product')){
    const ids=new Set(d.items.map(o=>o.id));
    if(seenPending&&[...ids].some(id=>!seenPending.has(id)))window.MirpanelTeamPreferences?.sound?.('order');
    seenPending=ids;
   }
   const count=n=>new Intl.NumberFormat(english()?'en-US':'az-AZ').format(n??0);
   dated=d.options.products.some(p=>p.id==='spotify');
   buttons.forEach((button,i)=>{const [key,az]=tabs[i];button.firstElementChild.textContent=tabName(key,az);button.hidden=key==='waiting'&&!dated;button.lastElementChild.textContent=count(d.counts[key]);});
   chips.replaceChildren(...[['',tx('allProducts','Bütün məhsullar')],...d.options.products.map(p=>[p.id,p.title])].map(([key,title])=>{
    const button=b(title,()=>{product=key;page=1;void read();});button.setAttribute('aria-pressed',String(product===key));return key?userData(button):button;
   }));
   const totals=d.summary||{count:d.items.length,USD:[null,null,null],INR:[],PKR:[]};
   const second=window.MirpanelTeamPreferences?.value?.second_currency;
   summary.replaceChildren(metrics(totals,['INR','PKR'].includes(second)?[second]:[],english()?['Orders','Sales','Cost','Profit']:['Sifarişlər','Satış','Maya','Qazanc']));
   drawReport(d);
   const groups=[];let day=null,block=null;
   for(const o of d.items){
    if(o.day!==day){day=o.day;block=el('section',null,'sellerOrderDay');
     const head=el('div',null,'teamOrderDayHead');head.append(el('h3',(day===d.today?(english()?'Today':'Bu gün')+' · ':'')+localDay(day)));block.append(head);groups.push(block);}
    block.append(renderCard(o));
   }
   const sheet=document.querySelector('.sellerDeliverySheet[open]');
   if(sheet?.dataset.orderId&&list.querySelector('.spotifyClaimCard[data-payment-order-id="'+CSS.escape(sheet.dataset.orderId)+'"]')&&
      !d.items.some(o=>o.id===sheet.dataset.orderId&&o.spotifyClaim?.mine))sheet.close();
   const replace=()=>list.replaceChildren(...groups);
   if(window.AdminLive)window.AdminLive.preserve(list,replace);else replace();
   if(d.pagination)params.set('page',d.pagination.page);
   visibleQuery=params.toString();
   list.inert=false;
   status.textContent=d.items.length?'':tx('empty','Bu seçimə uyğun sifariş tapılmadı.');
   pagination=d.pagination;
   if(pagination){
    page=pagination.page;pager.hidden=pagination.totalPages<2;
    pageLabel.textContent=page+' / '+pagination.totalPages;
    previous.disabled=page<=1;next.disabled=page>=pagination.totalPages;
   }
  }catch(e){if(t===turn)status.textContent=e.status===503?(english()?'Checking again…':'Yenidən yoxlanılır'):localeError(e);}
  finally{if(t===turn){
   list.removeAttribute('aria-busy');
   previous.disabled=!pagination||page<=1;next.disabled=!pagination||page>=pagination.totalPages;
  }}
 }
 document.addEventListener('mirpanel:seller-order-change',()=>{if(panel.isConnected&&!host.closest('.hidden'))void read();});
 if(window.MirpanelTeam)document.addEventListener('mirpanel:team-language',()=>{if(panel.isConnected)void read();});
 if(window.MirpanelTeam)document.addEventListener('mirpanel:team-preferences',()=>{if(panel.isConnected&&!host.closest('.hidden'))void read();});
 if(window.MirpanelTeam){
  let poll;
  function sync(){
   clearTimeout(poll);
   if(!panel.isConnected){window.removeEventListener('focus',sync);return;}
   const delay=15000-(Date.now()-lastSync);
   if(delay>0){poll=setTimeout(sync,delay);return;}
   if(!document.hidden&&!host.closest('.hidden')&&(!document.querySelector('.sellerOrderSheet[open]')||list.querySelector('.spotifyClaimCard')))void read(true);
   poll=setTimeout(sync,15000);
  }
  poll=setTimeout(sync,15000);window.addEventListener('focus',sync);
 }
 void read();
}
