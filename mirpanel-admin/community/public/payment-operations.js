import {node,glyph,button,linkTo,sectionHead,emptyCard,searchField,openSheet,money,when} from './account-kit.js?v=pf-1';
const methods={'apple-pay':'Apple Pay','google-pay':'Google Pay',birbank:'Birbank',m10:'m10',card:'Bank kartı',wallet:'Balans','card-to-card':'Kartdan karta',unknown:'Üsul qeydə alınmayıb'};
const finals=['success','failed','cancelled'],uuid=/^[a-f0-9-]{36}$/i;
const purposeName=row=>row.purpose==='purchase'?'Səbət alışı':'Balans artırma';
const numberText=row=>row.number?'#'+row.number:row.orderCode?'№ '+row.orderCode:'';
const stamp=row=>Date.parse(row.submitted_at)||0;
// A closed list with counts. Arrow keys, Home, End and Escape work as in a native select.
function dropdown({label,items,get,set,signal}){
 let counts={};
 const value=node('b',{}),toggle=node('button',{type:'button',class:'mpa-ddb paymentFilterToggle','aria-haspopup':'listbox','aria-expanded':'false'},node('span',{class:'mpa-m'},label+':'),value,glyph('dn',16)),menu=node('div',{class:'mpa-ddm paymentDropdownMenu',role:'listbox','aria-label':label,hidden:true}),wrap=node('div',{class:'mpa-dd'},toggle,menu);
 const close=focus=>{menu.hidden=true;toggle.setAttribute('aria-expanded','false');if(focus)toggle.focus();};
 const open=()=>{menu.hidden=false;toggle.setAttribute('aria-expanded','true');menu.querySelector('[aria-selected=true]')?.focus({preventScroll:true});};
 toggle.addEventListener('click',()=>menu.hidden?open():close());
 toggle.addEventListener('keydown',e=>{if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();open();}});
 menu.addEventListener('keydown',e=>{
  const options=[...menu.children],i=options.indexOf(document.activeElement);
  if(e.key==='Escape'){e.preventDefault();close(true);}else if(e.key==='Tab')close();
  else if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();options[e.key==='Home'?0:e.key==='End'?options.length-1:(i+(e.key==='ArrowDown'?1:-1)+options.length)%options.length]?.focus();}
 });
 document.addEventListener('pointerdown',e=>{if(!wrap.contains(e.target))close();},{signal});
 function update(next){
  if(next)counts=next;value.textContent=items.find(([key])=>key===get())?.[1]||items[0][1];
  const focused=menu.contains(document.activeElement)?document.activeElement.dataset.value:null;
  menu.replaceChildren(...items.map(([key,name,icon,tone])=>{
   const on=key===get(),option=button('',()=>{close(true);if(key!==get()){set(key);update();}},'');option.className='mpa-opt';
   option.setAttribute('role','option');option.setAttribute('aria-selected',String(on));option.tabIndex=-1;option.dataset.value=key;
   option.append(node('span',{class:'mpa-tick'},on?glyph('ck',16,2.2):null),node('span',{class:tone||''},glyph(icon,17)),node('span',{},name),node('em',{},counts[key]==null?'':String(counts[key])));return option;
  }));
  if(focused!=null)[...menu.children].find(o=>o.dataset.value===focused)?.focus({preventScroll:true});
 }
 update();return {wrap,update};
}
export function mountPayments({content,head,api,validate,onUnauthorized,readOnly=false,ui={},initial,initialRequest,getCached,onData}){
 const life=new AbortController(),opened=ui.opened instanceof Set?ui.opened:ui.opened=new Set();
 let status=['success','failed'].includes(ui.status)?ui.status:'all',purpose=['topup','purchase'].includes(ui.purpose)?ui.purpose:'all',search=typeof ui.search==='string'?ui.search:'';
 let run=0,page=0,rows=new Map(),more=false,searchTimer,signature='',last=null,busyMore=false;
 const wanted=new URLSearchParams(location.search).get('topup');let target=uuid.test(wanted||'')?wanted:null;
 if(target){status=purpose='all';search='';}
 const heading=head?.()||sectionHead('card','Ödənişlərim','Uğurlu və uğursuz bütün ödənişləriniz');
 if(!readOnly)heading.append(linkTo('Balans artır','/balans','mpa-b y pay-topup','plus'));
 const values={},stat=(key,label,icon,tone)=>node('div',{class:'mpa-c paymentStat','data-stat':key},node('span',{class:'mpa-q '+tone},glyph(icon,20)),node('div',{},node('span',{class:'mpa-m'},label),values[key]=node('b',{},'—')));
 const stats=node('div',{class:'mpa-gd three paymentStats','aria-label':'Bütün ödəniş tarixçəsinin xülasəsi'},stat('totalCents','Ümumi məbləğ','wal',''),stat('success','Uğurlu','ok','g'),stat('failed','Uğursuz cəhd','no','r'));
 const field=searchField('Məbləğ və ya nömrə',search,value=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{search=value;reset();},300);});
 const state=dropdown({label:'Status',items:[['all','Hamısı','ls'],['success','Uğurlu','ok','mpa-green'],['failed','Uğursuz','no','mpa-red']],get:()=>status,set:v=>{status=v;reset();},signal:life.signal});
 const goal=dropdown({label:'Təyinat',items:[['all','Hamısı','ls'],['topup','Balans artırma','wal'],['purchase','Səbət alışı','cart']],get:()=>purpose,set:v=>{purpose=v;reset();},signal:life.signal});
 const feedback=node('p',{class:'mpa-c mpa-note paymentFeedback',role:'status'}),list=node('section',{class:'mpa-c mpa-o paymentOperationsList','aria-label':'Ödənişlər'}),empty=emptyCard('');empty.hidden=true;
 const nextButton=button('Daha çox göstər',()=>void loadMore(),'mpa-b paymentMore'),foot=node('div',{class:'paymentFoot',hidden:true},nextButton);
 const root=node('div',{class:'mpa-list paymentOperations'},heading,stats,node('section',{class:'mpa-c mpa-p mpa-fr paymentOperationFilters'},field,state.wrap,goal.wrap),feedback,list,empty);
 content.replaceChildren(root);
 const line=(label,...value)=>node('div',{class:'mpa-line'},node('span',{class:'mpa-m'},label),node('b',{},...value));
 async function receipt(row){
  try{
   const d=await api('/api/payments/shop/topup/receipt?id='+encodeURIComponent(row.id));if(life.signal.aborted)return;
   const box=node('div',{class:'paymentOperationReceipt'});
   if(d.document){const {renderPaymentConfirmation}=await import('./payment-confirmation.js');renderPaymentConfirmation(box,d.document);}
   else if(d.url){const u=new URL(d.url);if(u.protocol!=='https:'||!u.hostname.endsWith('.supabase.co'))throw Error('Çek ünvanı düzgün deyil.');box.append(node('a',{class:'mpa-link',href:u.href,target:'_blank',rel:'noopener noreferrer'},'Çeki aç'));}
   if(life.signal.aborted)return;
   openSheet({title:row.status==='success'?'Ödəniş təsdiqi':'Qəbz',signal:life.signal}).body.append(box);
  }catch(e){feedback.textContent=e.message||'Ödəniş təsdiqi açılmadı.';}
 }
 function details(row){
  const failed=row.status!=='success',back=row.balanceRefundCents||row.refundedCents,box=node('div',{class:'mpa-ob paymentOperationDetailBody'},line('Nömrə',numberText(row)||'Nömrə hazırlanır'),line('Təyinat',purposeName(row)),line('Üsul',(methods[row.method]||methods.unknown)+(row.channel==='manual'?' · Əl ilə köçürmə':'')));
  if(row.closedByCustomer&&failed)box.append(line('Nəticə','Ödəniş ləğv edilib'));
  if(row.rejection_reason)box.append(line('Səbəb',row.rejection_reason));
  if(row.orderCancelled)box.append(line('Sifariş','Ləğv edilib'));
  if(back>0)box.append(line('Balansa qaytarılıb',money(back)));
  if(row.excessPayment)box.append(node('p',{class:'mpa-m'},'Əlavə ödəniş qəbul edilib. Balansa təkrar əlavə edilməyib, dəstək yoxlayır.'));
  if(failed)box.append(node('p',{class:'mpa-m'},'Kartınızdan məbləğ çıxılıbsa, ',row.supportUrl?node('a',{class:'mpa-inline',href:row.supportUrl},'dəstəyə yazın'):'dəstəyə yazın','.'));
  const orderUrl=row.orderUrl||(row.orderCode?'/profil?tab=sifarislerim&order='+encodeURIComponent(row.orderCode):''),actions=node('div',{class:'mpa-ac paymentOperationActions'});
  if(orderUrl)actions.append(linkTo('Sifarişə bax',orderUrl));
  if(row.mime)actions.append(button(failed?'Qəbz':'Ödəniş təsdiqi',()=>void receipt(row),'mpa-b','doc'));
  if(!readOnly&&row.canRetry&&row.retryUrl)actions.append(linkTo('Yenidən cəhd et',row.retryUrl,'mpa-b y','re'));
  if(actions.childElementCount)box.append(actions);return box;
 }
 function make(row){
  const failed=row.status!=='success',method=methods[row.method]||methods.unknown,arrow=node('span',{class:'mpa-arr'},glyph('dn'));
  const item=node('details',{class:'mpa-pay','data-operation':row.id},node('summary',{class:'mpa-oh'},node('span',{class:'mpa-q '+(failed?'r':'g')},glyph(row.purpose==='purchase'?'cart':'wal',19)),
   node('div',{class:'mpa-x'},node('b',{class:'paymentAttemptTitle'},row.title||purposeName(row)),node('span',{class:'mpa-m'},node('time',{datetime:row.submitted_at},when(row.submitted_at)||'Tarix qeydə alınmayıb'),node('span',{class:'mpa-on-m'},' · '+method))),
   node('span',{class:'mpa-m mpa-w mpa-on-d'},method),node('span',{class:'mpa-m mpa-num mpa-on-d'},numberText(row)),
   node('div',{class:'mpa-sum'},node('span',{class:'mpa-pr paymentOperationAmount'},money(Number(row.cents))),node('span',{class:'mpa-state paymentOperationStatus '+(failed?'mpa-red':'mpa-green'),'data-status':failed?'failed':'success'},failed?'Uğursuz':'Uğurlu')),arrow));
  const fill=()=>{if(item.open&&item.childElementCount===1)item.append(details(row));};
  item.open=opened.has(row.id);fill();
  item.addEventListener('toggle',()=>{if(item.open)opened.add(row.id);else opened.delete(row.id);fill();});
  return item;
 }
 // Rows that did not change keep their element, so an open one stays open and the page does not move.
 const drawn=new Map();
 function draw(){
  const ordered=[...rows.values()].sort((a,b)=>stamp(b)-stamp(a)||String(b.id).localeCompare(String(a.id))),nodes=[];
  for(const row of ordered){const key=JSON.stringify(row),old=drawn.get(row.id);if(old?.key!==key)drawn.set(row.id,{key,node:make(row)});nodes.push(drawn.get(row.id).node);}
  for(const id of [...drawn.keys()])if(!rows.has(id))drawn.delete(id);
  nodes.push(foot);foot.hidden=!more;
  nodes.forEach((n,i)=>{if(list.children[i]!==n)list.insertBefore(n,list.children[i]||null);});
  while(list.children.length>nodes.length)list.lastElementChild.remove();
  list.hidden=!ordered.length;empty.hidden=ordered.length>0;
  empty.firstChild.textContent=search||status!=='all'||purpose!=='all'?'Belə ödəniş tapılmadı.':'Hələ ödənişiniz yoxdur.';
 }
 function numbers(d){
  const s=d.summary||{};last=d;
  values.totalCents.textContent=money(Number(s.totalCents??NaN));for(const key of ['success','failed'])values[key].textContent=s[key]==null?'—':String(s[key]);
  state.update(d.facets?.status);goal.update(d.facets?.purpose);
 }
 const good=d=>(d.items||[]).filter(row=>finals.includes(row.status));
 // A new first page replaces its own part of the list; older pages already opened stay.
 function first(d){
  const fresh=good(d),ids=new Set(fresh.map(row=>row.id)),edge=fresh.length?stamp(fresh.at(-1)):Infinity,kept=page>1||target===null&&rows.size>fresh.length?[...rows.values()].filter(row=>!ids.has(row.id)&&d.more&&stamp(row)<=edge):[];
  rows=new Map([...fresh,...kept].map(row=>[row.id,row]));if(page<=1){page=1;more=!!d.more;}
  numbers(d);draw();
 }
 const path=n=>'/api/community/payment-history?'+new URLSearchParams({view:'final',status,purpose,q:search,page:String(n)});
 const plain=()=>purpose==='all'&&!search;
 const remember=()=>{Object.assign(ui,{status,purpose,search,page:1});};
 function reset(){page=0;rows=new Map();more=false;signature='';remember();const cached=plain()?getCached?.(status,1):null;if(cached)first(cached);else list.classList.add('is-loading');void load();}
 function failure(e,retry){if(e.status===401){onUnauthorized?.();return;}feedback.replaceChildren('Ödənişlər alınmadı. ',button('Yenidən cəhd et',retry,'mpa-link'));}
 async function load(request=null){
  const turn=++run;remember();
  try{
   const d=await(request||api(path(1)));if(life.signal.aborted||turn!==run)return;validate?.(d);
   const next=JSON.stringify(d);if(next!==signature){signature=next;first(d);}
   list.classList.remove('is-loading');if(plain())onData?.(d,status,1);feedback.replaceChildren();
   if(target)await openTarget();
  }catch(e){if(!life.signal.aborted&&turn===run){list.classList.remove('is-loading');if(!rows.size&&!last)list.hidden=true;failure(e,()=>void load());}}
 }
 async function loadMore(){
  if(busyMore)return;busyMore=true;nextButton.disabled=true;const turn=run,wantedPage=page+1;
  try{
   const d=await api(path(wantedPage));if(life.signal.aborted||turn!==run)return;validate?.(d);
   for(const row of good(d))rows.set(row.id,row);page=wantedPage;more=!!d.more;numbers(d);draw();feedback.replaceChildren();
  }catch(e){if(!life.signal.aborted&&turn===run)failure(e,()=>void loadMore());}
  finally{busyMore=false;nextButton.disabled=false;}
 }
 // The link of a mail or of the balance page: that payment opens even when it is an old one.
 async function openTarget(){
  const id=target;target=null;
  try{
   if(!rows.has(id)){const d=await api('/api/community/payment-history?'+new URLSearchParams({view:'final',topup:id}));if(life.signal.aborted)return;validate?.(d);const row=good(d).find(x=>x.id===id);if(row)rows.set(id,row);}
   if(!rows.has(id)){feedback.textContent='Bu ödənişin nəticəsi hələ yoxdur. Hazır olanda burada görünəcək.';return;}
   opened.add(id);drawn.delete(id);draw();const item=drawn.get(id)?.node;requestAnimationFrame(()=>item?.scrollIntoView({block:'center'}));
  }catch(e){if(!life.signal.aborted)failure(e,()=>{target=id;void openTarget();});}
 }
 const refresh=()=>{if(!document.hidden&&!busyMore)void load();};
 document.addEventListener('visibilitychange',refresh,{signal:life.signal});
 window.addEventListener('storage',e=>{if(e.key==='mirpanel.payment-history.refresh')refresh();},{signal:life.signal});
 window.addEventListener('pageshow',e=>{if(e.persisted)refresh();},{signal:life.signal});
 const timer=setInterval(refresh,30000);
 if(initial&&plain()){validate?.(initial);signature=JSON.stringify(initial);first(initial);}
 else list.append(...Array.from({length:6},()=>node('div',{class:'mpa-pay-wait'},node('span',{class:'mpa-wait'}))));
 void load(plain()&&status===(ui.status||'all')?initialRequest:null);
 return()=>{life.abort();run++;clearInterval(timer);clearTimeout(searchTimer);root.remove();};
}
