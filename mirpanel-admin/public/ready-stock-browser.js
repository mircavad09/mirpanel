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
const paths={eye:'M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4',edit:'M5 19l1-4L16 5l3 3L9 18z',delete:'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',warn:'M12 4 3 19h18zM12 10v4M12 16.5h.01'};
function stockActionIcon(button,name){
 button.innerHTML=`<svg class="readyStockHSIcon" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
 return button;
}
const unitKey=r=>r.kind+':'+r.id;
const key=r=>unitKey(r)+(r.saleKey?':'+r.saleKey+(r.historical?':'+(r.email||''):''):'');
const bakuDay=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',day:'numeric',month:'numeric',year:'numeric'});
function searchDate(value){
 const day=new Date(value);
 if(!value||!Number.isFinite(day.getTime()))return '';
 const parts=Object.fromEntries(bakuDay.formatToParts(day).map(p=>[p.type,p.value]));
 return Number(parts.day)+' '+addedMonths[Number(parts.month)-1]+(parts.year===bakuDay.formatToParts(new Date()).find(p=>p.type==='year').value?'':' '+parts.year);
}
// A binding of the admin has no order number of its own here: the unit, its e-mail and its customer say it is the same one.
const sameBinding=(row,sale)=>!row.historical&&!row.data.deliveryId&&!!(row.data.legacyAssignmentId||row.data.assigned)&&
 !['replaced','pending'].includes(sale.type)&&!sale.chain?.after&&!!sale.memberNumber&&String(sale.memberNumber)===String(row.data.customer?.memberNumber??row.data.customer?.id);
export function createStockBrowser({translate:ui,search,renderRow,onProblem,onReady,onAccountAction,onSoldView,onBulkDelete}){
 const root=el('section','readyStockBrowser'),header=el('div','readyStockBrowserHeader');
 const label=el('label','readyStockSearch'),input=el('input'),clear=el('button','btn',ui('Təmizlə'));
 label.append(el('span','sr-only',ui('Axtar: e-poçt, sifariş, otaq, PIN')));
 input.type='search';input.placeholder=ui('Axtar: e-poçt, sifariş, otaq, PIN');input.autocomplete='off';input.spellcheck=false;input.maxLength=512;
 input.dataset.private='true';input.setAttribute('data-lpignore','true');label.append(input);clear.type='button';
 header.append(label,clear);
 const tabs=el('div','readyStockTabs'),status=el('p','readyStockSearchStatus'),content=el('div','readyStockBrowserContent');
 status.setAttribute('role','status');root.append(header,tabs,status,content);
 const batchText=(az,en)=>window.MirpanelTeam?.role==='seller'?en:az;
 const button=(text,action)=>{const node=el('button','btn',text);node.type='button';node.onclick=action;return node;};
 const select=button(batchText('Seç','Select'),()=>{selecting=!selecting;picked.clear();draw();});
 const bar=el('div','readyStockBulkBar'),count=el('span'),result=el('p','readyStockSearchStatus');
 const all=button(batchText('Hamısını seç','Select all'),()=>{
  for(const row of visibleRows)if(!blocked(row)&&picked.size<100&&!picked.has(row.id))picked.set(row.id,row);
  draw();
 });
 const cancel=button(batchText('Ləğv et','Cancel'),()=>{picked.clear();selecting=false;draw();});
 const remove=button(batchText('Sil','Delete'),confirmDelete);
 bar.append(count,all,cancel,remove);bar.hidden=true;result.setAttribute('role','status');
 if(onBulkDelete){header.append(select);root.append(bar,result);}
 const picked=new Map();let selecting=false,visibleRows=[],deleting=false;
 function blocked(row){
  if(row.bucket==='sold'||row.data.assigned)return batchText('Hesab müştəriyə bağlıdır','Assigned to a customer');
  if(row.data.reserved)return batchText('Hesab rezervdədir','Account is reserved');
  if(row.data.reviewRequired||row.data.reviewNote||row.bucket==='other')return batchText('Hesab yoxlamadadır','Account is under review');
  if(row.kind!=='account'||row.historical||row.bucket!=='ready'||row.data.canBulkDelete===false)return batchText('Silmək icazəsi yoxdur','Deletion unavailable');
  return '';
 }
 function toggleRow(row){
  if(picked.has(row.id))picked.delete(row.id);
  else if(picked.size<100&&!blocked(row))picked.set(row.id,row);
  draw();
 }
 function confirmDelete(){
  if(!picked.size||deleting)return;
  const snapshot=[...picked.values()];
  const dialog=el('dialog','readyStockCard readyStockBulkDialog');
  const heading=el('h3','',batchText('Hesabları sil','Delete accounts'));
  const stats=el('p','',snapshot.length+' '+batchText('hesab silinəcək','accounts will be deleted'));
  const products=el('ul');
  for(const entry of new Set(snapshot.map(row=>[row.product,row.plan].filter(Boolean).join(' · '))))products.append(el('li','',entry));
  const close=button(batchText('Ləğv et','Cancel'),()=>dialog.close());
  const confirm=button(batchText('Sil','Delete'),async()=>{
   if(deleting)return;
   deleting=true;confirm.disabled=close.disabled=true;
   try{
    const response=await onBulkDelete(snapshot.map(row=>({id:row.id,revision:row.data.revision})));
    const failed=response.results.filter(item=>!item.ok),reasons={
     assigned:batchText('müştəriyə bağlıdır','assigned'),reserved:batchText('rezervdədir','reserved'),
     review:batchText('yoxlamadadır','under review'),changed:batchText('reviziya dəyişib','revision changed'),
     forbidden:batchText('icazə yoxdur','not authorized'),missing:batchText('hesab tapılmadı','account not found'),
     unavailable:batchText('xidmət cavab vermədi','service unavailable')};
    result.textContent=batchText(response.deletedCount+' hesab silindi',response.deletedCount+' accounts deleted')+
     (failed.length?batchText(', '+failed.length+' hesab silinmədi: ',', '+failed.length+' accounts not deleted: ')+[...new Set(failed.map(item=>reasons[item.code]||reasons.unavailable))].join(', '):'');
    picked.clear();selecting=false;dialog.close();draw();
   }catch{stats.textContent=batchText('Silmək mümkün olmadı. Yenidən cəhd edin.','Could not delete. Try again.');}
   finally{deleting=false;confirm.disabled=close.disabled=false;}
  });
  dialog.addEventListener('cancel',event=>{if(deleting)event.preventDefault();});
  dialog.addEventListener('close',()=>{dialog.remove();select.focus();},{once:true});
  const controls=el('div','readyStockActions');controls.append(close,confirm);
  dialog.append(heading,stats,products,controls);root.append(dialog);dialog.showModal();
 }

 const states=new Map(),inflight=new Map();let state,timer,expired=false;
 const buckets=[['ready','Hazır'],['sold','Satılıb'],['other','Yoxlanmalı']];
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
 function lookup(email){
  if(!email||!state)return;
  clearTimeout(timer);state.q=email;state.bucket='sold';state.page=1;void run(state);
 }
 function relatedEmail(email){
  const link=el('a','readyStockRelatedEmail',email);
  link.href='#';link.onclick=event=>{event.preventDefault();lookup(email);};return link;
 }
 function showChain(row){
  const dialog=el('dialog','readyStockCard readyStockChainDialog');
  dialog.append(el('h3','',ui('Əvəzləmə tarixçəsi')));
  const flow=el('ol');
  for(const step of row.data.chain.flow){
   const line=el('li');
   line.append('№'+step.orderCode+' · '+[step.customer,step.memberNumber&&'#'+step.memberNumber,dateLabel(step.at,date)].filter(Boolean).join(' · ')+' · ',relatedEmail(step.from),' → ',relatedEmail(step.to));
   line.onclick=event=>{if(event.target.closest('a'))dialog.close();};
   flow.append(line);
  }
  const close=el('button','btn',ui('Bağla'));close.type='button';close.onclick=()=>dialog.close();
  dialog.append(flow,close);dialog.addEventListener('close',()=>dialog.remove(),{once:true});root.append(dialog);dialog.showModal();
 }
 function record(row,searchCard=false){
  const node=el('article','readyStockRecord');node.dataset.stockRecord=key(row);
  const heading=el('div','readyStockRecordHeading'),identity=el('strong','',row.email||row.room||ui('Hesab'));
  const {chain,problemPending}=row.data;
  const problem=!!chain?.after||problemPending;
  identity.dataset.i18nSkip='';identity.title=row.email||'';heading.append(identity);
  if(selecting){
   const reason=blocked(row),check=el('input');
   check.type='checkbox';check.checked=picked.has(row.id);check.disabled=!!reason;check.title=reason;
   check.setAttribute('aria-label',reason||batchText('Hesabı seç','Select account'));check.onchange=()=>toggleRow(row);
   heading.prepend(check);
   if(reason)heading.append(el('small','',reason));
   node.onclick=event=>{if(!event.target.closest('a,button,input,summary')&&!reason)toggleRow(row);};
  }
  if(problem){if(chain?.before)node.classList.add('is-replaced-problem');identity.classList.add('readyStockProblemEmail');heading.append(badge(ui(chain?.before?'Əvəzləmə idi, sonra problemli oldu':'Problemli'),false));}
  else if(chain?.before||row.data.type==='replacement')heading.append(badge(ui('Əvəzləmə kimi verilib'),true));

  const plan=window.MirpanelTeam?window.MirpanelTeamI18n?.display(row.plan)??row.plan:row.plan;
  const meta=[row.product,plan,row.room].filter(Boolean);
  const added=dateLabel(row.data.createdAt,date);
  if(added)meta.push(ui('Əlavə edilib:')+' '+added);
  const main=el('div','readyStockRecordMain');main.append(heading,el('p','readyStockRecordMeta',meta.join(' · ')));if(row.legacyPlan)main.append(el('p','readyStockRecordMeta',ui('köhnə paketdə — yoxlama tələb olunur')));
  if(row.bucket==='sold'){
   const stamp=row.data.soldAt||row.data.assignedAt||row.data.customer?.assignedAt;
   node.classList.add('is-sold');
   const sold=[row.orderCode&&'№'+row.orderCode].filter(Boolean);
   const customer=typeof row.data.customer==='string'?row.data.customer:row.data.customer?.name;
   const member=row.data.memberNumber||row.data.customer?.memberNumber||row.data.customer?.id;
   const person=el(row.data.customerId?'a':'span','readyStockSoldCustomer',[customer,member&&'#'+member].filter(Boolean).join(' · '));
   if(row.data.customerId)person.href='/admin?topupUser='+encodeURIComponent(row.data.customerId)+'#communityUsers';
   const details=el('span','readyStockSoldMeta',sold.join(' · '));
   if(customer||member)details.append(' · ',person);
   if(stamp)details.append(' · '+dateLabel(stamp,date)+(row.data.type==='replacement'?'':' '+ui('satılıb')));
   main.lastChild.replaceChildren(el('span','readyStockRecordState',ui('Satılıb')),details);
   if(row.product){
    const product=el('div','mpSoldProduct'),icon=el('span','mpSoldProductIcon','◇');
    try{const url=new URL(row.productImage||'','https://mirpanel.com/');if(row.productImage&&url.protocol==='https:'&&!url.username&&!url.password){
     const img=el('img');img.src=url.href;img.alt='';img.loading='lazy';icon.replaceChildren(img);
    }}catch{}
    const name=el('strong','',row.product);name.dataset.i18nData='';product.append(icon,name);
    if(row.plan){const plan=el('small','',row.plan);plan.dataset.i18nData='';product.append(plan);}
    main.append(product);
   }
  }
  if(chain?.after){
   const note=el('p','readyStockRecordMeta readyStockSaleNote');
   note.append('→ '+dateLabel(chain.after.at,date)+' '+ui('əvəzləndi:')+' ',relatedEmail(chain.after.to));
   if(chain.before)note.append(' · ',chain.flow.map((step,i)=>(i?'':step.from+' → ')+step.to).join(' → '));
   main.append(note);
  }else if(chain?.before||row.data.oldAccount){
   const note=el('p','readyStockRecordMeta readyStockSaleNote');
   note.append('— ',relatedEmail(chain?.before?.from||row.data.oldAccount),' '+ui('əvəzinə'));
   const member=row.data.memberNumber||row.data.customer?.memberNumber;
   if(member)note.append(' · '+ui('müştəri')+' #'+member);
   main.append(note);
  }
  if(row.data.shared&&row.bucket==='sold'&&!state.q){
   const {occupied,limit}=row.data.shared;
   main.append(el('p',occupied>limit?'readyStockProblemPending':'readyStockRecordMeta readyStockSaleNote',
    ui('Paylaşılan hesab')+' · '+occupied+'/'+limit+' '+ui('yer dolu')));
  }
  if(row.data.reviewNote)main.append(el('p','readyStockRecordMeta',row.data.reviewNote));
  if(searchCard){
   node.classList.add('readyStockSearchCurrent');
   heading.replaceChildren(
    el('span',problemPending?'readyStockSearchProblem':row.data.active===false?'readyStockSearchInactive':'readyStockSearchActive',
     ui(problemPending?'Problemli':row.data.active===false?'Son hesab':'Hazırda müştəridədir')),identity);
   const delivered=searchDate(chain?.before?.at||row.data.soldAt||row.data.assignedAt);
   const position=chain?.before&&(chain.flow?.length||0);
   main.replaceChildren(heading,el('p','readyStockSearchMeta',[delivered&&delivered+' '+ui('verildi'),position&&position+'-ci '+ui('əvəzləmə'),row.room].filter(Boolean).join(' · ')));
  }
  node.append(main);
  const actions=el('div','readyStockRecordActions');
  if(row.bucket==='sold'&&onProblem){
   if(row.data.problemPending){
    if(row.data.pendingDeliveryId){
     const button=el('button','btn readyStockReplace',ui('Əvəzlə'));button.type='button';
     button.onclick=()=>onProblem(row,button);actions.append(button);
    }
   }else{
    const button=stockActionIcon(el('button','btn readyStockProblem'),'warn');
    button.title=ui(row.historical&&!row.data.replacementEventId?'Satış tarixçəsi':'Problemli hesab');button.setAttribute('aria-label',button.title);
    button.type='button';button.disabled=!!chain?.after||!!row.historical&&!row.data.replacementEventId;
    button.onclick=()=>onProblem(row,button);actions.append(button);
   }
  }
  if(row.bucket==='other'&&row.originalBucket!=='sold'&&row.kind==='account'&&row.data.reviewNote&&onReady){
   const button=el('button','btn',ui('Hazırdır'));button.type='button';
   button.onclick=()=>void onReady(row,button);actions.append(button);
  }
  if(actions.childElementCount||row.manage)node.append(actions);
  if(row.manage){
   const operations=el('div','readyStockRecordOperations');
   operations.hidden=true;
   const mount=()=>{if(!operations.firstChild)operations.append(renderRow(row));return operations;};
   const show=()=>{mount();operations.hidden=false;};
   if(row.kind==='account'&&row.bucket==='ready'&&onAccountAction&&!row.historical){
    for(const [icon,title,action] of [['eye','Şifrə','copy'],['edit','Dəyiş','edit']]){
     const button=stockActionIcon(el('button','btn'),icon);button.type='button';button.setAttribute('aria-label',ui(title));
     button.onclick=()=>onAccountAction(row,action==='copy'?'view':action,button);actions.append(button);
    }
    const more=el('div','readyAccountActionsMenu'),trigger=el('button','btn','⋯');
    trigger.type='button';trigger.setAttribute('aria-label',ui('Əlavə əməliyyatlar'));more.append(trigger);
    const menu=el('div','readyAccountActionsItems');
    menu.popover='auto';trigger.popoverTargetElement=menu;
    trigger.addEventListener('click',()=>{
     const anchor=trigger.getBoundingClientRect(),edge=8;
     menu.style.left=Math.max(edge,Math.min(anchor.right-210,document.documentElement.clientWidth-210-edge))+'px';
     menu.style.top=anchor.bottom+4+'px';
    });
    menu.addEventListener('toggle',()=>{
     if(!menu.matches(':popover-open'))return;
     const anchor=trigger.getBoundingClientRect(),bounds=menu.getBoundingClientRect(),edge=8;
     const below=anchor.bottom+4;
     menu.style.left=Math.max(edge,Math.min(anchor.right-bounds.width,document.documentElement.clientWidth-bounds.width-edge))+'px';
     menu.style.top=Math.max(edge,below+bounds.height<=innerHeight-edge?below:anchor.top-bounds.height-4)+'px';
    });
    for(const [title,action,icon] of [['Müştəriyə ver','bind','↗'],['Məlumatı kopyala','copy','⧉'],['Sil','delete','×']]){
     const button=el('button','btn',undefined);button.type='button';button.dataset.action=action;
     const symbol=el('span','',icon);symbol.setAttribute('aria-hidden','true');
     button.append(symbol,ui(title));
     button.onclick=()=>{menu.hidePopover();void onAccountAction(row,action,button);};menu.append(button);
    }
    more.append(menu);actions.append(more);return node;
   }
   for(const [icon,title,selector] of [['eye','İdarə et',null],['edit','Dəyiş','.readyAccountEdit,.netflixRoomEditAction'],['delete','Sil','.readyAccountDelete,.netflixRoomDeleteAction']]){
    if(title==='Sil'&&(row.data.reviewNote||row.bucket==='sold'||row.originalBucket==='sold'||row.kind==='room'&&!row.data.canDelete))continue;
    const button=stockActionIcon(el('button','btn'),icon);button.type='button';button.setAttribute('aria-label',ui(title));
    if(row.historical&&selector){button.disabled=true;button.title=ui('Satış tarixçəsi');}
    button.onclick=()=>{if(selector)mount().querySelector(selector)?.click();else if(searchCard&&!row.historical&&onSoldView)void onSoldView(row,button);else if(chain?.flow?.length)showChain(row);else if(operations.hidden)show();else operations.hidden=true;};
    actions.append(button);
   }
   node.append(operations);
  }
  return node;
 }
 function searchOrderCard([code,rows]){
  const outgoing=row=>!!row.data.chain?.after||row.data.type==='replaced';
  const current=rows.filter(row=>!outgoing(row));
  const changed=row=>row.data.chain?.after?.at||row.data.replacedAt;
  const previous=rows.filter(outgoing).sort((a,b)=>new Date(changed(b)||b.data.soldAt)-new Date(changed(a)||a.data.soldAt));
  const primary=current[0]||previous[0],data=primary.data;
  const card=el('section','readyStockSearchCard'),header=el('header','readyStockSearchCardHead'),title=el('span');
  const customer=typeof data.customer==='string'?data.customer:data.customer?.name;
  const member=data.memberNumber||data.customer?.memberNumber||data.customer?.id;
  title.append(el('strong','','№'+code));
  if(customer||member){
   const person=el(data.customerId?'a':'span','readyStockSoldCustomer',[customer,member&&'#'+member].filter(Boolean).join(' · '));
   if(data.customerId)person.href='/admin?topupUser='+encodeURIComponent(data.customerId)+'#communityUsers';
   title.append(' · ',person);
  }
  const product=[...new Set(rows.map(row=>row.product).filter(Boolean))].join(', ');
  if(product)title.append(' · '+product);
  header.append(title);
  const expiry=searchDate(data.expiresOn||data.paidUntil);
  if(expiry)header.append(el('span','readyStockSearchExpiry',ui('Bitir')+' '+expiry));
  card.append(header,...current.map(row=>record(row,true)));
  if(previous.length){
   const history=el('details','readyStockSearchHistory'),summary=el('summary','',ui('Köhnə hesablar')+' ('+previous.length+')');
   history.open=state.openOrders.has(code);history.ontoggle=()=>{
    if(!history.isConnected)return;
    if(history.open)state.openOrders.add(code);else state.openOrders.delete(code);
   };history.append(summary);
   previous.forEach((row,index)=>{
    const old=el('div','readyStockSearchOld'),body=el('div');
    const {chain,soldAt}=row.data;
    const delivered=searchDate(chain?.before?.at||soldAt),replaced=searchDate(changed(row));
    body.append(el('div','readyStockSearchOldEmail',row.email||row.room||ui('Hesab')),el('span','readyStockSearchProblem',ui('Problemli')));
    const stamp=[delivered&&delivered+' '+ui('verildi'),replaced&&replaced+' '+ui('problem, dəyişdirildi')].filter(Boolean).join(' → ');
    if(stamp)body.append(el('p','readyStockSearchMeta',stamp));
    old.append(el('span','readyStockSearchIndex',String(previous.length-index)),body);history.append(old);
   });
   card.append(history);
  }
  return card;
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
  bar.hidden=!selecting;
  count.textContent=batchText(picked.size+' hesab seçildi',picked.size+' accounts selected');
  remove.disabled=!picked.size||deleting;select.setAttribute('aria-pressed',String(selecting));
  const focused=Number(document.activeElement?.dataset.stockTabIndex??-1);
  const mobile=matchMedia('(max-width:768px)').matches;
  const existing=mobile?new Map([...content.querySelectorAll(':scope > [data-stock-record]')].map(node=>[node.dataset.stockRecord,node])):new Map();
  if(!mobile)content.replaceChildren();tabs.replaceChildren();if(input.value!==state.q)input.value=state.q;clear.hidden=!state.q;
  for(const [index,[bucket,label]] of buckets.entries()){
   const count=(state.planRows||state.rows).filter(row=>row.bucket===bucket).length;
   const button=el('button','btn',ui(label)+' · '+count);button.type='button';button.dataset.stockTab=bucket;button.dataset.stockTabIndex=index;
   button.setAttribute('aria-pressed',String(bucket===state.bucket));
   button.onclick=()=>{state.bucket=bucket;state.page=1;picked.clear();if(state.q)void run(state);else draw();};tabs.append(button);
  }
  if(focused>=0)tabs.children[focused]?.focus({preventScroll:true});
  status.textContent=state.error?ui('Axtarış alınmadı. Yenidən cəhd edin.'):state.loading?ui('Axtarılır…'):'';
  if(state.error){
   const retry=el('button','btn',ui('Yenidən cəhd et'));retry.type='button';retry.onclick=()=>void run(state);status.append(' ',retry);
  }
  if(state.q&&(state.loading||state.matches===null||state.error)){visibleRows=[];content.replaceChildren();return;}
  const sold=state.q&&state.bucket==='sold'?state.sold:null;
  const groupedSearch=sold&&!window.MirpanelTeam;
  const catalogRows=(state.q?state.rows:state.planRows).filter(row=>row.bucket===state.bucket);
  const rows=sortStockRows(sold?[...sold.results,...(groupedSearch?sold.relatedResults||[]:[])].map(sale=>{
   const live=catalogRows.find(row=>(!groupedSearch||!row.historical)&&unitKey(row)===unitKey(sale)&&row.email?.toLowerCase()===sale.email?.toLowerCase()&&
    (row.saleKey===sale.saleKey||row.orderCode===sale.orderCode||sameBinding(row,sale)));
   if(live)return {...live,data:{...live.data,...sale}};
   return {...sale,bucket:'sold',data:sale,historical:true,manage:true};
  }):catalogRows.filter(row=>!state.q||state.matches.has(unitKey(row)+':'+(row.saleKey||''))||state.matches.has(unitKey(row)+':')));
  visibleRows=rows;
  const groups=new Map();
  if(groupedSearch)for(const row of rows){
   const code=row.orderCode||row.saleKey||unitKey(row);
   const list=groups.get(code)||[];list.push(row);groups.set(code,list);
  }
  const total=groupedSearch?groups.size:rows.length;
  state.page=Math.min(state.page,Math.max(1,Math.ceil(total/20)));
  const start=(state.page-1)*20,end=state.page*20;
  const next=groupedSearch?[...groups].slice(start,end).map(searchOrderCard):rows.slice(start,end).map(row=>{
   const version=JSON.stringify([row,window.MirpanelTeamI18n?.lang?.(),selecting,picked.has(row.id)]),node=existing.get(key(row));
   if(node?.mpVersion===version)return node;
   const fresh=record(row);fresh.mpVersion=version;return fresh;
  });
  if(sold){
   for(const account of groupedSearch?[]:sold.accountSummary||[]){
    if(!account.email)continue;
    const note=el('p','readyStockSearchNotice',account.email+' · '+ui('Bu e-poçt')+' '+account.sales+' '+ui('satışda istifadə olunub:')+' '+account.problem+' '+ui('problemli')+', '+account.active+' '+ui('aktiv')+', '+account.replacements+' '+ui('əvəzləmə kimi'));
    next.unshift(note);
   }
   for(const warning of sold.warnings||[]){
    if(warning.kind==='shared'){
     const over=warning.occupied>warning.limit;
     next.unshift(el('p',over?'readyStockProblemPending':'readyStockSharedNotice',ui('Paylaşılan hesab')+' · '+warning.occupied+'/'+warning.limit+' '+ui('yer dolu')));
    }else next.unshift(el('p','readyStockProblemPending',ui('Bu hesab')+' '+warning.customers+' '+ui('müştəriyə verilib')+
     ' ('+warning.sales+' '+ui('satış')+', '+warning.replacements+' '+ui('əvəzləmə')+')'));
   }
  }
  if(!rows.length)next.push(el('p','',ui('Hesab tapılmadı')));
  next.push(pager(total,state.page,page=>{state.page=page;draw();}));
  if(mobile){const retained=new Set(next);for(const child of [...content.children])if(!retained.has(child))child.remove();let cursor=content.firstElementChild;
   for(const row of next){if(row===cursor)cursor=cursor.nextElementSibling;else content.insertBefore(row,cursor);}}
  else content.append(...next);
 }
 async function run(s){
  const q=s.q.trim(),revision=++s.revision;if(!q){s.matches=null;s.loading=false;s.error=false;if(state===s)draw();return;}
  const sold=s.bucket==='sold';s.loading=true;s.error=false;s.sold=null;if(state===s)draw();const requestKey=s.productId+'\0'+q+'\0'+sold;
  let request=inflight.get(requestKey);if(!request){request=search(s.productId,q,sold);inflight.set(requestKey,request);request.finally(()=>{if(inflight.get(requestKey)===request)inflight.delete(requestKey);}).catch(()=>{});}
  try{const result=await request;if(expired||revision!==s.revision||s.q.trim()!==q)return;s.matches=new Set(result.matches.map(row=>unitKey(row)+':'+(row.saleKey||'')));s.sold=result.sold;}
  catch{if(revision!==s.revision)return;s.error=true;}
  finally{if(revision===s.revision){s.loading=false;if(state===s)draw();}}
 }
 input.oninput=()=>{if(!state)return;state.q=input.value.trim()?input.value:'';picked.clear();state.openOrders.clear();state.page=1;state.matches=null;state.error=false;state.loading=!!state.q;++state.revision;clearTimeout(timer);draw();const s=state;timer=setTimeout(()=>void run(s),matchMedia('(max-width:768px)').matches?300:250);};
 clear.onclick=()=>{clearTimeout(timer);state.q='';state.page=1;state.matches=null;state.loading=false;state.error=false;++state.revision;draw();input.focus();};
 function reset(){expired=true;clearTimeout(timer);for(const s of states.values()){s.q='';s.matches=null;++s.revision;}inflight.clear();states.clear();root.replaceChildren();}
 for(const name of ['mirpanel:session-expired','mirpanel:admin-logout'])window.addEventListener(name,reset,{once:true});
 if(window.MirpanelTeam)document.addEventListener('mirpanel:team-language',()=>{if(root.isConnected)draw();});
 return {element:root,update(productId,rows,planRows=rows){
  if(expired)return;
  let next=states.get(productId);
  if(!next){next={productId,q:'',rows:[],bucket:'ready',page:1,matches:null,revision:0,openOrders:new Set()};states.set(productId,next);}
  const changed=JSON.stringify(next.rows)!==JSON.stringify(rows)||JSON.stringify(next.planRows)!==JSON.stringify(planRows);
  if(state===next&&!changed)return;
  if(state&&state!==next){picked.clear();selecting=false;}
  state=next;state.rows=rows;state.planRows=planRows;draw();if(changed&&state.q)void run(state);
 },openSold:lookup,clear:reset};
}
