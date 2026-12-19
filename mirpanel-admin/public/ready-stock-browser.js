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
const key=r=>unitKey(r)+(r.saleKey?':'+r.saleKey+(r.historical?':'+(r.email||''):''):'');
export function createStockBrowser({translate:ui,search,renderRow,onProblem,onReady,onAccountAction}){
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
 function record(row){
  const node=el('article','readyStockRecord');node.dataset.stockRecord=key(row);
  const heading=el('div','readyStockRecordHeading'),identity=el('strong','',row.email||row.room||ui('Hesab'));
  const {chain,problemPending}=row.data;
  const problem=!!chain?.after||problemPending;
  identity.dataset.i18nSkip='';identity.title=row.email||'';heading.append(identity);
  if(problem){if(chain?.before)node.classList.add('is-replaced-problem');identity.classList.add('readyStockProblemEmail');heading.append(badge(ui(chain?.before?'Əvəzləmə idi, sonra problemli oldu':'Problemli'),false));}
  else if(chain?.before||row.data.type==='replacement')heading.append(badge(ui('Əvəzləmə kimi verilib'),true));

  const meta=[row.product,row.plan,row.room].filter(Boolean);
  const added=dateLabel(row.data.createdAt,date);
  if(added)meta.push(ui('Əlavə edilib:')+' '+added);
  const main=el('div','readyStockRecordMain');main.append(heading,el('p','readyStockRecordMeta',meta.join(' · ')));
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
  node.append(main);
  const actions=el('div','readyStockRecordActions');
  if(row.bucket==='sold'&&onProblem){
   if(row.data.problemPending){
    if(row.data.pendingDeliveryId){
     const button=el('button','btn readyStockReplace',ui('Əvəzlə'));button.type='button';
     button.onclick=()=>onProblem(row,button);actions.append(button);
    }
   }else{
    const button=el('button','btn readyStockProblem','⚠');
    button.title=ui(row.historical&&!row.data.replacementEventId?'Satış tarixçəsi':'Problemli hesab');button.setAttribute('aria-label',button.title);
    button.type='button';button.disabled=!!chain?.after||!!row.historical&&!row.data.replacementEventId;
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
   const mount=()=>{if(!operations.firstChild)operations.append(renderRow(row));return operations;};
   const show=()=>{mount();operations.hidden=false;};
   if(row.kind==='account'&&row.bucket==='ready'&&onAccountAction&&!row.historical){
    for(const [icon,title,action] of [['👁','Bax','copy'],['✎','Redaktə et','edit']]){
     const button=el('button','btn',icon);button.type='button';button.setAttribute('aria-label',ui(title));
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
   for(const [icon,title,selector] of [['👁','İdarə et',null],['✎','Redaktə et','.readyAccountEdit,.netflixRoomEditAction'],['🗑','Sil','.readyAccountDelete,.netflixRoomDeleteAction']]){
    if(title==='Sil'&&(row.data.reviewNote||row.bucket==='sold'||row.kind==='room'&&!row.data.canDelete))continue;
    const button=el('button','btn',icon);button.type='button';button.setAttribute('aria-label',ui(title));
    if(row.historical&&selector){button.disabled=true;button.title=ui('Satış tarixçəsi');}
    button.onclick=()=>{if(selector)mount().querySelector(selector)?.click();else if(chain?.flow?.length)showChain(row);else if(operations.hidden)show();else operations.hidden=true;};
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
  const sold=state.q&&state.bucket==='sold'?state.sold:null;
  const catalogRows=state.rows.filter(row=>row.bucket===state.bucket);
  const rows=sortStockRows(sold?sold.results.map(sale=>{
   const live=catalogRows.find(row=>unitKey(row)===unitKey(sale)&&row.email?.toLowerCase()===sale.email?.toLowerCase()&&
    (row.saleKey===sale.saleKey||row.orderCode===sale.orderCode));
   if(live)return {...live,data:{...live.data,...sale}};
   return {...sale,bucket:'sold',data:sale,historical:true,manage:true};
  }):catalogRows.filter(row=>!state.q||state.matches.has(unitKey(row)+':'+(row.saleKey||''))||state.matches.has(unitKey(row)+':')));
  state.page=Math.min(state.page,Math.max(1,Math.ceil(rows.length/20)));
  const next=rows.slice((state.page-1)*20,state.page*20).map(row=>{
   const version=JSON.stringify([row,window.MirpanelTeamI18n?.lang?.()]),node=existing.get(key(row));
   if(node?.mpVersion===version)return node;
   const fresh=record(row);fresh.mpVersion=version;return fresh;
  });
  if(sold){
   for(const account of sold.accountSummary||[]){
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
  next.push(pager(rows.length,state.page,page=>{state.page=page;draw();}));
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
