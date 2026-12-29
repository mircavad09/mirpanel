import {supportDate} from './support-staff-display.js?v=support-q-1';
export {supportDate};
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const t=(key,values={})=>{
 const name='chat.'+key,i18n=window.MirpanelTeamI18n;
 return (i18n?.dict?.az?.[name]??'Məlumat əlçatan deyil').replace(/\{(\w+)\}/g,(match,k)=>Object.hasOwn(values,k)?values[k]:match);
};
export const supportMoney=(n,c='AZN')=>n==null?'—':Number(n).toFixed(2).replace('.',',')+' '+(c==='AZN'?'₼':c);
const money=supportMoney;
const date=supportDate;
const button=(text,fn)=>{const b=el('button',text);b.type='button';b.onclick=fn;return b;};
export function epointEvidenceText(e={}){return [e.method?({'apple-pay':'Apple Pay','google-pay':'Google Pay',card:'Bank kartı',birbank:'Birbank',m10:'m10'}[e.method]||e.method):null,e.rrn?'RRN '+e.rrn:null,e.transaction?'Əməliyyat '+e.transaction:null,e.cardMask?'Kart '+e.cardMask:null].filter(Boolean).join(' · ');}
export function epointFailureText(e={}){
 if(!['failed','error','returned','canceled','cancelled'].includes(e.status))return '';
 return ['Ödəniş alınmadı',e.code?'Kod '+e.code:null,e.message,e.rrn?'RRN '+e.rrn:null].filter(Boolean).join(' · ');
}
export function copyEpointRrn(rrn){
 const copyButton=button('Kopyala',async()=>{
  try{await navigator.clipboard.writeText(rrn);copyButton.textContent='Kopyalandı';}
  catch{copyButton.textContent='Kopyalama alınmadı';}
 });
 copyButton.className='btn compact';copyButton.setAttribute('aria-label','RRN kopyala');return copyButton;
}
function evidenceDetails(e){
 const entry=el('div',null,'support-epoint-evidence');
 entry.append(el('small',epointEvidenceText(e)));
 if(e.rrn)entry.append(copyEpointRrn(e.rrn));
 const failed=epointFailureText(e);
 if(failed)entry.append(el('p',failed,'support-epoint-failed'));
 return entry;
}
const wallet=method=>/^(?:wallet|balance|balans|mirpanel balansı)$/i.test(method);
const methodName=method=>wallet(method)?t('wallet'):/^(?:card|kart|bank kartı)$/i.test(method)?t('card'):method;
export function supportPaymentText(payment={}){
 const method=methodName(payment.method||'');
 if(!payment.confirmed)return method?[method,t('unpaid')].join(' · '):t('unpaid');
 if(wallet(payment.method))return t('paidWallet');
 if(!method)return t('paid');
 const digits=String(payment.last4??'').trim();
 return /^\d{4}$/.test(digits)&&digits!=='0000'?t('maskedCard',{method,digits}):t('paidMethod',{method});
}
function statusChip(order){
 const state=order.presentation?.state||order.status;
 const tone=['cancelled','canceled','rejected','failed','returned','refunded'].includes(state)?'cancelled':state==='partial'?'partial':state==='completed'?'delivered':'deliveryWaiting';
 return el('span',['cancelled','canceled'].includes(state)?'Ləğv edildi':
  order.presentation?.label||(tone==='delivered'?'Tamamlanıb':tone==='cancelled'?'Ləğv edildi':order.statusLabel||'Hazırlanır'),'ps-sheet-chip is-'+tone);
}
function artwork(line,title){
 const art=el('span',title.trim().charAt(0).toUpperCase(),'ps-sheet-art');
 if(line.image)try{
  const u=new URL(line.image,location.origin);
  if(['https:','http:'].includes(u.protocol)){const img=el('img');img.alt='';img.src=u.href;img.onerror=()=>img.remove();art.append(img);}
 }catch{}
 return art;
}
const dateParts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const months='yanvar fevral mart aprel may iyun iyul avqust sentyabr oktyabr noyabr dekabr'.split(' ');
function sheetDate(value,time=true){
 if(!value||!Number.isFinite(Date.parse(value)))return '—';
 const p=Object.fromEntries(dateParts.formatToParts(new Date(value)).map(x=>[x.type,x.value]));
 return Number(p.day)+' '+months[Number(p.month)-1]+(time?' '+p.hour+':'+p.minute:'');
}
function icon(paths){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 for(const [k,v] of Object.entries({viewBox:'0 0 24 24',width:'14',height:'14',fill:'none',stroke:'currentColor','stroke-width':'1.7','aria-hidden':'true'}))svg.setAttribute(k,v);
 const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',paths);svg.append(path);return svg;
}
function copyControl(value,label,caption=''){
 const wrap=el('span',null,'ps-sheet-clip'),feedback=el('small',null,'ps-sheet-copy-feedback');
 feedback.setAttribute('role','status');
 let timer;
 const b=button(caption,async()=>{
  clearTimeout(timer);
  try{await navigator.clipboard.writeText(value);feedback.textContent='Kopyalandı';}
  catch{feedback.textContent='Kopyalama alınmadı';}
  timer=setTimeout(()=>feedback.textContent='',1600);
 });
 b.setAttribute('aria-label',label);b.prepend(icon('M8 8h12v12H8zM4 16V4h12'));wrap.append(b,feedback);return wrap;
}
const orderLines=o=>o.items?.length?o.items:[{product:o.product_title,package:o.plan_name,quantity:o.quantity,image:o.image}];
function instructionText(text){
 const pre=el('pre');let offset=0;
 for(const match of text.matchAll(/https?:\/\/[^\s<>"']+/giu)){
  const value=match[0].replace(/[.,!?;:…]+$/u,'');
  try{const url=new URL(value);if(!['https:','http:'].includes(url.protocol))continue;}catch{continue;}
  pre.append(text.slice(offset,match.index));
  const a=el('a',value);a.href=value;a.target='_blank';a.rel='noopener noreferrer';pre.append(a);offset=match.index+value.length;
 }
 pre.append(text.slice(offset));return pre;
}
function renderDetail(data,body){
 const facts=el('dl',null,'ps-sheet-facts'),fact=(name,value,action)=>{const row=el('div'),detail=el('dd',value);if(action)detail.append(action);row.append(el('dt',name),detail);return row;};
 const lines=orderLines(data);
 const dates=el('span',null,'ps-sheet-dates');
 if(data.adminAssigned)dates.append(sheetDate(data.dates?.created));
 else dates.append(sheetDate(data.dates?.created),icon('M4 12h15m-5-5 5 5-5 5'),data.dates?.cancelled?'ləğv: '+sheetDate(data.dates.cancelled):
  data.dates?.delivered?sheetDate(data.dates.delivered):'gözlənilir');
 facts.append(fact('Alınıb / Təhvil',null,dates));
 const evidence=data.epointEvidence;
 const method=epointEvidenceText({method:evidence?.method});
 facts.append(fact('Ödəniş',data.adminAssigned?'Admin bağlayıb':method||supportPaymentText(data.payment)));
 if(evidence?.rrn)facts.append(fact('RRN',evidence.rrn,copyControl(evidence.rrn,'RRN kopyala')));
 const failure=epointFailureText(evidence||{});
 if(failure)facts.append(fact('Ödəniş nəticəsi',failure));
 for(const line of lines){
  const prefix=lines.length>1?(line.index+1)+' · ':'';
  if(prefix)facts.append(fact('Məhsul '+(line.index+1),[line.product,line.package].filter(Boolean).join(' · ')));
  if(Object.hasOwn(line,'supportExpiresOn')||line.expiresOn||data.expiresOn)facts.append(fact(prefix+'Bitir',sheetDate(Object.hasOwn(line,'supportExpiresOn')?line.supportExpiresOn:line.expiresOn??data.expiresOn,false)));
  if(line.warrantyUntil)facts.append(fact(prefix+'Zəmanət',sheetDate(line.warrantyUntil,false)));
  if(line.delivered>0&&line.delivered<line.quantity)facts.append(fact(prefix+'Təhvil verildi',line.delivered+'/'+line.quantity));
 }
 if(data.cancellation?.reason)facts.append(fact('Ləğv səbəbi',data.cancellation.reason));
 body.append(facts);
 const fieldNames={'Otaq adı':'Otaq','Otaq kodu (PIN)':'PIN'};
 function fieldRow(field){
  const label=fieldNames[field.label]||field.label,row=el('div',null,'ps-sheet-field'),value=el('input');
  value.readOnly=true;value.type='text';value.autocomplete='off';value.value=field.value||'';value.setAttribute('aria-label',label);
  row.append(el('strong',label),value);
  row.append(copyControl(value.value,t('copy')+' · '+label));return row;
 }
 const deliveredValues=new Set((data.deliveries||[]).flatMap(d=>(d.fields||[]).map(f=>f.value)));
 const submitted=(data.customerFields||[]).flatMap(l=>l.fields||[]).filter(f=>!deliveredValues.has(f.value));
 if(submitted.length){const section=el('details',null,'ps-sheet-history');section.append(el('summary',t('submitted')),...submitted.map(fieldRow));body.append(section);}
 const account=el('section',null,'ps-sheet-account');account.append(el('h3',t('credentials')));
 if(!data.deliveries?.length)account.append(el('p',t('noDelivery')));
 for(const delivery of data.deliveries||[]){
  const card=el('div',null,'ps-sheet-delivery');account.append(card);
  if(delivery.unavailable){card.append(el('p',t('unavailable')));continue;}
  if(data.replacements?.some(r=>r.deliveryId===delivery.id))card.append(el('strong','YENİ','ps-replacement-new'));
  if(data.deliveries.length>1)card.append(el('strong',data.items?.[delivery.line]?.product||''));
  const fields=delivery.fields||[],all=[...fields.map(f=>f.value).filter(Boolean),delivery.message].filter(Boolean);
  for(const field of fields)card.append(fieldRow(field));
  if(delivery.message){
   const instructions=el('details');instructions.append(el('summary',t('instructions')),instructionText(delivery.message));
   instructions.ontoggle=()=>{instructions.firstChild.textContent=t(instructions.open?'hideInstructions':'instructions');};card.append(instructions);
  }
  if(all.length)card.append(copyControl(all.join('\n'),t('copyAll'),t('copyAll')));
 }
 body.append(account);
 for(const [i,replacement] of (data.replacements||[]).entries()){
  const box=el('section',null,'ps-sheet-replacement');
  box.append(el('h3','↻ Əvəzləmə №'+(data.replacements.length-i)+' · Yeni hesab · '+date(replacement.at)),
   el('p','Əməkdaş: '+replacement.actor),el('p','Səbəb: '+(replacement.reason||'Qeyd edilməyib')),
   el('p',replacement.durationChanged?'Müddət dəyişib':'Müddət dəyişmir'));
  if(replacement.newEmail)box.append(el('p','YENİ · '+replacement.newEmail,'ps-replacement-new'));
  const retired=el('p','Köhnə hesab (artıq işləmir) · ');
  retired.append(el('s',replacement.previousEmail||'Məlumat saxlanılmayıb'));box.append(retired);
  body.append(box);
 }

}

export function openSupportOrders({api,threadId,name,trigger,orderId=null,admin=false,valid=()=>true,detailAllowed=true}){
 const dialog=el('dialog',null,'ps-orders-dialog ps-staff-orders'),head=el('header'),title=el('h2'),close=button('✕',()=>dialog.close()),status=el('p'),body=el('div',null,'ps-orders-body');
 dialog.dataset.mobileInline='';
 close.setAttribute('aria-label','Bağla');
 title.id='ps-orders-'+crypto.randomUUID();dialog.setAttribute('aria-labelledby',title.id);title.textContent=name+' · '+t('customerOrders');
 const handle=el('div',null,'ps-order-handle');handle.setAttribute('aria-hidden','true');

 status.setAttribute('role','status');head.append(handle,title,close);dialog.append(head,status,body);
 const log=trigger?.closest('.ps-detail')?.querySelector('.ps-log'),logTop=log?.scrollTop,y=scrollY,overflow=document.body.style.overflow;
 let active=true,page=1,epoch=0,cache,filter='all';
 document.body.append(dialog);document.body.style.overflow='hidden';dialog.showModal();
 const current=turn=>active&&dialog.isConnected&&valid()&&turn===epoch;
 const mobile=matchMedia('(max-width: 767px)');
 let dragStart=null;
 handle.onpointerdown=e=>{if(mobile.matches){dragStart=e.clientY;handle.setPointerCapture(e.pointerId);}};
 handle.onpointermove=e=>{if(dragStart!==null)dialog.style.translate='0 '+Math.max(0,e.clientY-dragStart)+'px';};
 handle.onpointerup=e=>{if(dragStart!==null&&e.clientY-dragStart>70)dialog.close();dragStart=null;dialog.style.translate='';};
 handle.onpointercancel=()=>{dragStart=null;dialog.style.translate='';};

 dialog.addEventListener('close',()=>{active=false;epoch++;dialog.replaceChildren();dialog.remove();document.body.style.overflow=overflow;
  if(logTop!=null&&valid()&&log?.isConnected)log.scrollTop=logTop;window.scrollTo(0,y);
  if(trigger?.isConnected)trigger.focus({preventScroll:true});
  else if(valid())document.querySelector('.ps-staff-chat .ps-orders-open')?.focus({preventScroll:true});
  window.dispatchEvent(new Event('mirpanel:support-modal-closed'));
 },{once:true});
 dialog.addEventListener('click',e=>{const r=dialog.getBoundingClientRect();if(e.target===dialog&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))dialog.close();});
 function loading(){status.textContent=t('loading');body.replaceChildren();}
 function failed(retry){status.textContent=t('loadFailed');body.replaceChildren(button(t('retry'),retry));}
 async function list(reload=true){
  const turn=++epoch;loading();
  try{
   if(reload)cache=await api('orders',null,'?'+new URLSearchParams({id:threadId,page,filter,...(orderId?{focus:orderId}:{})}));
   if(!current(turn))return;
   const orders=cache.orders||[],total=cache.counts?.all??cache.total??((page-1)*20+orders.length);
   title.textContent=name+' · '+t('count',{n:total+(cache.more&&cache.total==null?'+':'')});status.textContent='';
   const filters=el('nav',null,'ps-order-filters');for(const [value,label] of [['all','Hamısı'],['active','Aktiv'],['ended','Bitib'],['cancelled','Ləğv']]){const count=cache.counts?.[value],b=button(count==null?label:label+' '+count,()=>{filter=value;page=1;orderId=null;void list();});b.setAttribute('aria-pressed',String(filter===value));filters.append(b);}body.append(filters);
   if(!orders.length)body.append(el('p','Bu müştərinin hələ sifarişi yoxdur.'));
   for(const order of orders){
    const row=el('article',null,'ps-order-accordion'),panel=el('div',null,'ps-order-details');
    panel.id='ps-order-details-'+crypto.randomUUID();panel.hidden=true;
    const card=button('',()=>void detail(order,card,panel));card.className='ps-order-card ps-order-accordion-trigger';
    card.disabled=!detailAllowed||!cache.canViewDetails||order.canViewDetails===false;
    if(card.disabled)card.title=t('detailDenied');
    card.setAttribute('aria-expanded','false');card.setAttribute('aria-controls',panel.id);
    const lines=orderLines(order),line=lines[0],label=el('span',null,'ps-order-accordion-label');
    const product=line.product||order.product_title||'—';
    label.append(el('strong',product+(lines.length>1?' +'+(lines.length-1):'')),
     el('small',[line.package||order.plan_name,order.adminAssigned&&order.amount==null?null:money(order.amount,order.currency)].filter(Boolean).join(' · ')));
    if(order.adminAssigned)label.append(el('small','Admin bağlayıb','ps-admin-tag'));
    if(order.hasReplacement)label.append(el('small','↻ Əvəzləmə','ps-replacement-new'));
    const chip=statusChip(order);
    if(order.completedBy)chip.textContent+=' · '+order.completedBy;
    card.append(artwork(line,product),label,chip);
    const ref=el('span',null,'ps-sheet-order-ref');
    if(order.order_code)ref.append(el('span','№'+order.order_code),copyControl(String(order.order_code),'Sifariş nömrəsini kopyala'));
    const summary=el('div',null,'ps-sheet-row-head');summary.append(card,ref);
    row.append(summary,panel);body.append(row);if(order.id===orderId&&!card.disabled){orderId=null;queueMicrotask(()=>void detail(order,card,panel));}
   }
   if(orders.length&&(!detailAllowed||!cache.canViewDetails))body.append(el('p',t('detailDenied')));
   if(page>1||cache.more){const pager=el('nav'),prev=button(t('previous'),()=>{page--;void list();}),next=button(t('next'),()=>{page++;void list();});
    prev.disabled=page<=1;next.disabled=!cache.more;pager.append(prev,el('span',t('page',{n:page})),next);body.append(pager);}
   dialog.scrollTop=0;
  }catch{if(current(turn))failed(()=>void list());}
 }
 async function detail(o,card,panel){
  const wasOpen=!panel.hidden;
  for(const p of body.querySelectorAll('.ps-order-details:not([hidden])')){
   p.hidden=true;p.replaceChildren();p.previousElementSibling.querySelector('.ps-order-accordion-trigger').setAttribute('aria-expanded','false');
  }
  const turn=++epoch;if(wasOpen)return;

  card.setAttribute('aria-expanded','true');panel.hidden=false;panel.append(el('p','Sifariş məlumatları yüklənir…'));
  try{const data=await api('order',null,'?'+new URLSearchParams({id:threadId,order:o.id}));
   if(!current(turn))return;panel.replaceChildren();renderDetail(data,panel);if(admin&&!window.MirpanelTeam&&!o.adminAssigned){const link=el('a','Admin kartında aç','mp-problem-button');link.href='/admin.html?paymentOrder='+encodeURIComponent(o.order_code)+'&orderId='+encodeURIComponent(o.id)+'#paymentOrders';panel.append(link);}
  }catch{if(current(turn))panel.replaceChildren(el('p','Sifariş məlumatları yüklənmədi.'),button('Yenidən cəhd et',()=>{panel.hidden=true;void detail(o,card,panel);}));}
 }
 void list();return dialog;
}
