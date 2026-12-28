import {node,glyph,button,pictureNode,watchPictures,sectionHead,emptyCard,searchField,chips,copyText,deliveryText,credentialFrame} from './account-kit.js?v=pf-1';
import {searchKey} from './az-search.js?v=pf-1';
export function mountCodes({content,head,initial,initialRequest,validate,onData,onUnauthorized,api,spinner,ui={}}){
 const requestedOrder=new URLSearchParams(location.search).get('order'),order=/^[A-Za-z0-9-]{1,40}$/.test(requestedOrder||'')?requestedOrder:null;
 let openedOrder=false,query=order?'':ui.search||'',category=order?null:ui.category??null;
 const life=new AbortController(),list=node('div',{class:'mpa-list codes-list'}),status=node('p',{class:'mpa-c mpa-note codes-status',role:'status'});
 const search=searchField('Məhsul adına görə axtar',query,value=>{query=value;filter();});
 let chipRow=null;const tools=node('section',{class:'mpa-c mpa-p codes-tools',hidden:true},search);
 const root=node('div',{class:'mpa-list account-codes'},head?.()||sectionHead('key','Kodlarım','Aldığınız hesablar və kodlar bir yerdə'),tools,status,list);
 content.replaceChildren(root);watchPictures(list,life.signal);
 const loading=()=>spinner?.()||emptyCard('Yüklənir…');
 if(!initial)list.append(loading());
 async function read(id=''){
  const path='/api/payments/my-orders/codes'+(id?'/'+encodeURIComponent(id):'');
  if(api)return api(path);
  const r=await fetch(path,{cache:'no-store',signal:life.signal});
  if(!r.ok)throw Object.assign(Error('Məlumatı açmaq mümkün olmadı.'),{status:r.status});
  return r.json();
 }
 const deliveries=new Map(),pending=new Map();
 let deliveryGeneration=0;
 const clearDeliveries=()=>{deliveryGeneration++;deliveries.clear();pending.clear();};
 function readDelivery(id){
  if(deliveries.has(id))return Promise.resolve(deliveries.get(id));
  if(pending.has(id))return pending.get(id);
  const generation=deliveryGeneration;
  const request=read(id).then(result=>{
   if(life.signal.aborted||generation!==deliveryGeneration||typeof result?.text!=='string')throw Error();
   deliveries.set(id,result);return result;
  }).catch(e=>{
   if(!life.signal.aborted&&generation===deliveryGeneration&&(e.status===401||e.status===403)){
    clearDeliveries();hide();
    if(e.status===401)onUnauthorized?.();
   }
   throw e;
  }).finally(()=>{if(pending.get(id)===request)pending.delete(id);});
  pending.set(id,request);return request;
 }
 function make(row,i){
  const feedback=node('p',{class:'mpa-m codes-feedback',role:'status'}),details=node('div',{class:'codes-details',id:'codes-details-'+i,hidden:true});
  const number=row.orderCode!=null&&String(row.orderCode).trim()?'№ '+row.orderCode:'';
  const meta=[row.plan,number,row.quantity>1?row.quantity+' ədəd':''].filter(Boolean).join(' · ');
  let revision=0;
  const active=()=>item.isConnected&&!item.hidden&&!document.hidden&&!life.signal.aborted;
  const label=show=>{toggle.replaceChildren(glyph(show?'hide':'eye',16),show?'Gizlət':'Göstər');toggle.setAttribute('aria-expanded',String(show));copy.hidden=show;};
  const hide=()=>{revision++;details.replaceChildren();details.hidden=true;feedback.textContent='';toggle.removeAttribute('aria-busy');toggle.disabled=false;label(false);};
  const getDelivery=async()=>{const result=await readDelivery(row.id);if(!active()||deliveries.get(row.id)!==result)throw Error();return result;};
  const reveal=delivery=>{
   const guide=row.orderCode&&Number.isSafeInteger(row.lineIndex)&&row.lineIndex>=0?()=>node('a',{href:'/profil?tab=sifarislerim&order='+encodeURIComponent(row.orderCode)+'&guide='+row.lineIndex}):null;
   details.replaceChildren(credentialFrame({title:[row.title,row.plan].filter(Boolean).join(' · '),delivery,guide}));details.hidden=false;label(true);
   if(matchMedia('(max-width: 600px)').matches)details.scrollIntoView({block:'nearest'});
  };
  const toggle=button('Göstər',async()=>{
   feedback.textContent='';
   if(!details.hidden){hide();return;}
   if(!active())return;
   const ready=deliveries.get(row.id);
   if(ready){reveal(ready);return;}
   const run=++revision;toggle.disabled=true;toggle.setAttribute('aria-busy','true');feedback.textContent='Yüklənir…';
   try{
    const delivery=await getDelivery();if(run!==revision)return;
    feedback.textContent='';reveal(delivery);
   }catch{if(active()&&run===revision)feedback.textContent='Təhvil məlumatını açmaq mümkün olmadı. Yenidən cəhd edin.';}
   finally{if(run===revision){toggle.disabled=false;toggle.removeAttribute('aria-busy');}}
  },'mpa-b codes-toggle');
  // The write begins inside the click, so Safari keeps the permission while the text is read.
  const copy=button('Kopyala',async()=>{
   copy.disabled=true;feedback.textContent='';
   try{await copyText(getDelivery().then(deliveryText));if(active()){feedback.textContent='Məlumat kopyalandı';setTimeout(()=>{if(feedback.textContent==='Məlumat kopyalandı')feedback.textContent='';},1800);}}
   catch{if(active())feedback.textContent='Kopyalama alınmadı.';}finally{copy.disabled=false;}
  },'mpa-b y codes-copy','copy');
  toggle.setAttribute('aria-controls',details.id);label(false);
  const item=node('article',{class:'mpa-c mpa-p codes-card','data-order-code':row.orderCode},
   node('div',{class:'codes-top'},pictureNode(row.image),node('div',{class:'mpa-x'},node('b',{},row.title),node('span',{class:'mpa-m'},meta)),node('div',{class:'mpa-ac codes-actions'},toggle,copy)),feedback,details);
  return {item,row,hide,open:()=>toggle.click()};
 }
 let closed=false,cards=[],groups=[],fingerprint=null,running=false,warmed=false;
 const hide=()=>{for(const c of cards)c.hide();};
 const empty=emptyCard('');empty.hidden=true;root.append(empty);
 function filter(){
  ui.search=query;ui.category=category;
  const wanted=searchKey(query);let matches=0;
  for(const c of cards){
   const visible=(!order||String(c.row.orderCode)===order)&&(!category||c.row.category?.key===category)&&(!wanted||searchKey(c.row.title+' '+c.row.orderCode).includes(wanted.replace(/^(?:№|#)\s*/,'')));
   if(!visible&&!c.item.hidden)c.hide();
   c.item.hidden=!visible;if(visible)matches++;
  }
  const row=chips([[null,'Hamısı',cards.length],...groups],category,value=>{category=value;filter();},'Məhsul kateqoriyaları'),had=chipRow?.contains(document.activeElement);
  if(chipRow)chipRow.replaceWith(row);else tools.append(row);chipRow=row;
  if(had)row.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
  empty.firstChild.textContent=order?'Bu sifariş üçün hazır təhvil məlumatı tapılmadı. Vəziyyəti Sifarişlərim bölməsində yoxlayın.':cards.length?'Belə məhsul tapılmadı.':closed?'Kodlar və hesab məlumatları dəstək önbaxışında göstərilmir.':'Hələ kodunuz yoxdur.';
  empty.hidden=matches>0;
 }
 function paint(data,fresh=false){
  validate?.(data);
  closed=data.closed===true;const {codes}=data,next=JSON.stringify(codes);status.textContent='';tools.hidden=!codes.length;
  if(next!==fingerprint){
   if(fingerprint!==null)clearDeliveries();
   fingerprint=next;hide();cards=codes.map(make);list.replaceChildren(...cards.map(c=>c.item));
   const found=new Map();
   for(const {category:c} of codes)if(c?.key&&c.label){const group=found.get(c.key)||[c.key,c.label,0];group[2]++;found.set(c.key,group);}
   if(category&&!found.has(category))category=null;
   groups=[...found.values()].sort((a,b)=>a[1].localeCompare(b[1],'az'));
  }
  filter();onData?.(data);
  if(order&&!openedOrder){const matching=cards.filter(c=>!c.item.hidden);if(matching.length){openedOrder=true;for(const c of matching)c.open();}}
  // Prepare only the first visible card, after a fresh owner-validated list.
  // Do not block the list or download every account's credentials in advance.
  const first=cards.find(c=>!c.item.hidden);
  if(fresh&&!warmed&&first&&!document.hidden){warmed=true;void readDelivery(first.row.id).catch(()=>{});}
 }
 async function load(started=null){
  if(running||life.signal.aborted)return;running=true;
  if(fingerprint===null){status.replaceChildren();list.replaceChildren(loading());}
  try{const data=await(started||read());if(!life.signal.aborted)paint(data,true);}
  catch(e){if(!life.signal.aborted){
   if(e.status===401&&onUnauthorized){onUnauthorized();return;}
   if(fingerprint===null||e.status===401||e.status===403){clearDeliveries();hide();cards=[];groups=[];fingerprint=null;list.replaceChildren();tools.hidden=empty.hidden=true;onData?.(null);}
   status.replaceChildren('Kodları yükləmək mümkün olmadı. ',button('Yenidən cəhd et',()=>load(),'mpa-link'));
  }}finally{running=false;}
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden)hide();},{signal:life.signal});
 window.addEventListener('pagehide',()=>{clearDeliveries();hide();},{signal:life.signal});
 if(initial)paint(initial);void load(initialRequest);
 return()=>{life.abort();clearDeliveries();hide();root.remove();};
}
