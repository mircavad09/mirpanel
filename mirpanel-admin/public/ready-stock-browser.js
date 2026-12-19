const order=new Intl.Collator('az',{numeric:true,sensitivity:'base'});
const addedDate=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',day:'numeric',month:'numeric'});
const addedMonths=['yanvar','fevral','mart','aprel','may','iyun','iyul','avqust','sentyabr','oktyabr','noyabr','dekabr'];
export function stockAddedLabel(value){
 const date=typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(value)?new Date(value):null;
 if(!date||!Number.isFinite(date.getTime()))return 'Əlavə edilmə tarixi məlum deyil';
 const locale=typeof window!=='undefined'&&window.MirpanelTeam&&window.MirpanelTeamI18n;
 if(locale&&locale.lang()!=='az')return locale.phrase('Əlavə edilib:')+' '+locale.date(date,{day:'numeric',month:'long'});
 const parts=Object.fromEntries(addedDate.formatToParts(date).map(p=>[p.type,p.value]));
 return 'Əlavə edilib: '+Number(parts.day)+' '+addedMonths[Number(parts.month)-1];
}
export function sortStockRows(rows){return [...rows].sort((a,b)=>order.compare(a.email||'',b.email||'')||order.compare(a.room||a.plan||'',b.room||b.plan||'')||order.compare(a.id,b.id));}
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const unitKey=r=>r.kind+':'+r.id;
const key=r=>unitKey(r)+(r.saleKey?':'+r.saleKey:'');
export function createStockBrowser({translate:ui,search,renderRow,onProblem,onReady}){
 const root=el('section','readyStockBrowser'),header=el('div','readyStockBrowserHeader');
 const label=el('label','readyStockSearch'),input=el('input'),clear=el('button','btn',ui('Təmizlə'));
 label.append(el('span','sr-only',ui('Axtar: e-poçt, sifariş, otaq, PIN')));
 input.type='search';input.placeholder='🔍 '+ui('Axtar: e-poçt, sifariş, otaq, PIN');input.autocomplete='off';input.spellcheck=false;input.maxLength=512;
 input.dataset.private='true';input.setAttribute('data-lpignore','true');label.append(input);clear.type='button';
 header.append(label,clear);
 const tabs=el('div','readyStockTabs'),status=el('p','readyStockSearchStatus'),content=el('div','readyStockBrowserContent');
 status.setAttribute('role','status');root.append(header,tabs,status,content);
 const states=new Map(),inflight=new Map();let state,timer,expired=false;
 const buckets=[['ready','Hazır'],['sold','Satılıb'],['other','Hazır deyil']];
 const date=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',day:'2-digit',month:'2-digit'});
 const time=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',hour:'2-digit',minute:'2-digit'});
 function dateLabel(value,format){const d=new Date(value);return value&&Number.isFinite(d.getTime())?format.format(d).replaceAll('/','.'):'';}
 function badge(text,done){
  const node=el('span',done?'readyStockReplaced':'readyStockProblemPending');
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS(svg.namespaceURI,'path');
  svg.setAttribute('viewBox','0 0 16 16');svg.setAttribute('aria-hidden','true');svg.setAttribute('fill','none');
  path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width','1.5');path.setAttribute('stroke-linecap','round');
  path.setAttribute('d',done?'M3.5 8.5l3 3 6-7':'M8 3.5v5m0 3v.5');
  svg.append(path);node.append(svg,text);return node;
 }
 function record(row){
  const node=el('article','readyStockRecord');node.dataset.stockRecord=key(row);
  const heading=el('div','readyStockRecordHeading'),identity=el('strong','',row.email||row.room||ui('Hesab'));
  identity.dataset.i18nSkip='';heading.append(identity);

  const meta=[row.product,row.plan,row.room].filter(Boolean);
  const added=dateLabel(row.data.createdAt,date);
  if(added)meta.push(ui('Əlavə edilib:')+' '+added);
  const main=el('div','readyStockRecordMain');main.append(heading,el('p','readyStockRecordMeta',meta.join(' · ')));
  if(row.bucket==='sold'){
   const stamp=row.data.soldAt||row.data.assignedAt||row.data.customer?.assignedAt;
   node.classList.add('is-sold');
   const sold=[row.orderCode&&'#'+row.orderCode,row.plan,stamp&&[dateLabel(stamp,date),dateLabel(stamp,time)].filter(Boolean).join(' ')].filter(Boolean);
   const customer=typeof row.data.customer==='string'?row.data.customer:row.data.customer?.name;
   const member=row.data.memberNumber||row.data.customer?.memberNumber||row.data.customer?.id;
   if(customer||member)sold.push([customer,member&&'#'+member].filter(Boolean).join(' '));
   main.lastChild.replaceChildren(el('span','readyStockRecordState',ui('Satılıb')),el('span','readyStockSoldMeta',sold.join(' · ')));
   if(row.product){
    const product=el('div','mpSoldProduct'),icon=el('span','mpSoldProductIcon','◇');
    try{const url=new URL(row.productImage||'','https://mirpanel.com/');if(row.productImage&&url.protocol==='https:'&&!url.username&&!url.password){
     const img=el('img');img.src=url.href;img.alt='';img.loading='lazy';icon.replaceChildren(img);
    }}catch{}
    product.append(icon,el('strong','',row.product));if(row.plan)product.append(el('small','',row.plan));main.append(product);
   }
  }
  if(row.data.problemPending)main.append(badge(ui('Əvəzlənməyib — problemli hesab'),false));
  if(row.data.destination)main.append(el('p','readyStockRecordMeta',ui('→ yeni hesaba keçirilib:')+' '+row.data.destination));
  if(row.data.reviewNote)main.append(el('p','readyStockRecordMeta',row.data.reviewNote));
  node.append(main);
  const actions=el('div','readyStockRecordActions');
  if(row.bucket==='sold'&&onProblem){
   if(row.data.replacement?.at){
    const replaced=badge(ui('Əvəzlənib')+' · '+dateLabel(row.data.replacement.at,date),true);
    replaced.title=new Intl.DateTimeFormat('az-AZ',{timeZone:'Asia/Baku',dateStyle:'medium',timeStyle:'short'}).format(new Date(row.data.replacement.at))+' · '+row.data.replacement.orders+' '+ui('sifariş');
    actions.append(replaced);
   }
   if(row.data.problemPending){
    if(row.data.pendingDeliveryId){
     const button=el('button','btn readyStockReplace',ui('Əvəzlə'));button.type='button';
     button.onclick=()=>onProblem(row,button);actions.append(button);
    }
   }else{
    const button=el('button','btn readyStockProblem','⚠');
    button.title=ui(row.historical?'Satış tarixçəsi':'Problemli hesab');button.setAttribute('aria-label',button.title);
    button.type='button';button.disabled=!!row.historical;
    button.onclick=()=>onProblem(row,button);actions.append(button);
   }
  }
  if(row.bucket==='other'&&row.kind==='account'&&row.data.reviewNote&&onReady){
   const button=el('button','btn',ui('Hazır et'));button.type='button';
   button.onclick=()=>void onReady(row,button);actions.append(button);
  }
  if(actions.childElementCount||row.manage)node.append(actions);
  if(row.manage){
   const operations=el('div','readyStockRecordOperations');
   operations.hidden=true;
   const show=()=>{if(!operations.firstChild)operations.append(renderRow(row));operations.hidden=false;return operations;};
   for(const [icon,title,selector] of [['👁','İdarə et',null],['✎','Redaktə et','.readyAccountEdit,.netflixRoomEditAction'],['🗑','Sil','.readyAccountDelete,.netflixRoomDeleteAction']]){
    if(title==='Sil'&&(row.data.reviewNote||row.bucket==='sold'||row.kind==='room'&&!row.data.canDelete))continue;
    const button=el('button','btn',icon);button.type='button';button.setAttribute('aria-label',ui(title));
    if(row.historical&&selector){button.disabled=true;button.title=ui('Satış tarixçəsi');}
    button.onclick=()=>{if(selector)show().querySelector(selector)?.click();else if(operations.hidden)show();else operations.hidden=true;};
    actions.append(button);
   }
   node.append(operations);
  }
  return node;
 }
 function pager(total,page,onPage){
  const pages=Math.max(1,Math.ceil(total/20)),nav=el('nav','readyStockPager');nav.setAttribute('aria-label',ui('Hesab siyahısının səhifələri'));
  for(const [delta,text,label] of [[-1,'‹','Əvvəlki'],[1,'›','Növbəti']]){
   const b=el('button','btn',text);b.type='button';b.disabled=page+delta<1||page+delta>pages;b.setAttribute('aria-label',ui(label));b.onclick=()=>onPage(page+delta);nav.append(b);
  }
  nav.insertBefore(el('span','',page+' / '+pages+' · '+total+' '+ui('qeyd')),nav.lastChild);return nav;
 }
 function draw(){
  if(!state||expired)return;
  const focused=Number(document.activeElement?.dataset.stockTabIndex??-1);
  const mobile=matchMedia('(max-width:768px)').matches;
  const existing=mobile?new Map([...content.querySelectorAll(':scope > [data-stock-record]')].map(node=>[node.dataset.stockRecord,node])):new Map();
  if(!mobile)content.replaceChildren();tabs.replaceChildren();if(input.value!==state.q)input.value=state.q;clear.hidden=!state.q;
  for(const [index,[bucket,label]] of buckets.entries()){
   const count=state.rows.filter(row=>row.bucket===bucket).length;
   const button=el('button','btn',ui(label)+' · '+count);button.type='button';button.dataset.stockTab=bucket;button.dataset.stockTabIndex=index;
   button.setAttribute('aria-pressed',String(bucket===state.bucket));
   button.onclick=()=>{state.bucket=bucket;state.page=1;if(state.q)void run(state);else draw();};tabs.append(button);
  }
  if(focused>=0)tabs.children[focused]?.focus({preventScroll:true});
  status.textContent=state.error?ui('Axtarış alınmadı. Yenidən cəhd edin.'):state.loading?ui('Axtarılır…'):'';
  if(state.error){
   const retry=el('button','btn',ui('Yenidən cəhd et'));retry.type='button';retry.onclick=()=>void run(state);status.append(' ',retry);
  }
  if(state.q&&(state.loading||state.matches===null||state.error)){content.replaceChildren();return;}
  if(state.q&&state.bucket==='sold'&&state.sold){
   content.replaceChildren();
   const {results,customerCount}=state.sold;
   if(customerCount>1)content.append(el('p','readyStockProblemPending',ui('Bu hesab')+' '+customerCount+' '+ui('müştəriyə verilib')));
   const pages=Math.max(1,Math.ceil(results.length/20));state.page=Math.min(state.page,pages);
   for(const sale of results.slice((state.page-1)*20,state.page*20)){
    const article=el('article','readyStockRecord is-sold');
    const main=el('div','readyStockRecordMain');
    const name=[sale.customer,sale.memberNumber&&'#'+sale.memberNumber].filter(Boolean).join(' · ');
    const tag=el('span','readyStockRecordState',ui(({sale:'Satış',replacement:'Əvəzləmə',replaced:'Əvəzlənib'})[sale.type]));
    main.append(el('strong','',sale.email||sale.id),el('p','readyStockSoldMeta',[
     '№ '+sale.orderCode,sale.product,sale.plan,[dateLabel(sale.soldAt,date),dateLabel(sale.soldAt,time)].filter(Boolean).join(' ')
    ].filter(Boolean).join(' · ')),tag);
    if(name){
     const person=el(sale.customerId?'a':'span','readyStockRecordMeta',name);
     if(sale.customerId)person.href='/admin?topupUser='+encodeURIComponent(sale.customerId)+'#communityUsers';
     main.append(' ',person);
    }
    if(sale.oldAccount)main.append(el('p','readyStockRecordMeta',ui('Köhnə hesab')+': '+sale.oldAccount));
    article.append(main);content.append(article);
   }
   if(!results.length)content.append(el('p','',ui('Hesab tapılmadı')));
   content.append(pager(results.length,state.page,page=>{state.page=page;draw();}));return;
  }
  const rows=sortStockRows(state.rows.filter(row=>row.bucket===state.bucket&&(!state.q||state.matches.has(key(row))||!row.historical&&state.matches.has(unitKey(row)))));
  state.page=Math.min(state.page,Math.max(1,Math.ceil(rows.length/20)));
  const next=rows.slice((state.page-1)*20,state.page*20).map(row=>{
   const version=JSON.stringify([row,window.MirpanelTeamI18n?.lang?.()]),node=existing.get(key(row));
   if(node?.mpVersion===version)return node;
   const fresh=record(row);fresh.mpVersion=version;return fresh;
  });
  if(!rows.length)next.push(el('p','',ui('Hesab tapılmadı')));
  next.push(pager(rows.length,state.page,page=>{state.page=page;draw();}));
  if(mobile){const retained=new Set(next);for(const child of [...content.children])if(!retained.has(child))child.remove();let cursor=content.firstElementChild;
   for(const row of next){if(row===cursor)cursor=cursor.nextElementSibling;else content.insertBefore(row,cursor);}}
  else content.append(...next);
 }
 async function run(s){
  const q=s.q.trim(),revision=++s.revision;if(!q){s.matches=null;s.loading=false;s.error=false;if(state===s)draw();return;}
  const sold=s.bucket==='sold';s.loading=true;s.error=false;s.sold=null;if(state===s)draw();const requestKey=s.productId+'\0'+q+'\0'+sold;
  let request=inflight.get(requestKey);if(!request){request=search(s.productId,q,sold);inflight.set(requestKey,request);request.finally(()=>{if(inflight.get(requestKey)===request)inflight.delete(requestKey);}).catch(()=>{});}
  try{const result=await request;if(expired||revision!==s.revision||s.q.trim()!==q)return;s.matches=new Set(result.matches.map(key));s.sold=result.sold;}
  catch{if(revision!==s.revision)return;s.error=true;}
  finally{if(revision===s.revision){s.loading=false;if(state===s)draw();}}
 }
 input.oninput=()=>{if(!state)return;state.q=input.value.trim()?input.value:'';state.page=1;state.matches=null;state.error=false;state.loading=!!state.q;++state.revision;clearTimeout(timer);draw();const s=state;timer=setTimeout(()=>void run(s),matchMedia('(max-width:768px)').matches?300:250);};
 clear.onclick=()=>{clearTimeout(timer);state.q='';state.page=1;state.matches=null;state.loading=false;state.error=false;++state.revision;draw();input.focus();};
 function reset(){expired=true;clearTimeout(timer);for(const s of states.values()){s.q='';s.matches=null;++s.revision;}inflight.clear();states.clear();root.replaceChildren();}
 for(const name of ['mirpanel:session-expired','mirpanel:admin-logout'])window.addEventListener(name,reset,{once:true});
 if(window.MirpanelTeam)document.addEventListener('mirpanel:team-language',()=>{if(root.isConnected)draw();});
 return {element:root,update(productId,rows){
  if(expired)return;
  let next=states.get(productId);
  if(!next){next={productId,q:'',rows:[],bucket:'ready',page:1,matches:null,revision:0};states.set(productId,next);}
  const changed=JSON.stringify(next.rows)!==JSON.stringify(rows);
  if(state===next&&!changed)return;
  state=next;state.rows=rows;draw();if(changed&&state.q)void run(state);
 },clear:reset};
}
