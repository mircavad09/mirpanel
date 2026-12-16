const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const t=(key,values={})=>{
 const name='chat.'+key,i18n=window.MirpanelTeamI18n;
 return (i18n?.t(name)??'Translation unavailable').replace(/\{(\w+)\}/g,(match,k)=>Object.hasOwn(values,k)?values[k]:match);
};
const lang=()=>window.MirpanelTeamI18n?.lang()||'az';
const money=(n,c='AZN')=>n==null?'—':Number(n).toFixed(2).replace('.',lang()==='az'?',':'.')+' '+(c==='AZN'?'₼':c);
const azMonths=['yanvar','fevral','mart','aprel','may','iyun','iyul','avqust','sentyabr','oktyabr','noyabr','dekabr'];
function date(value){
 const stamp=Date.parse(value);
 if(!Number.isFinite(stamp))return '—';
 const locale=lang(),options={timeZone:'Asia/Baku',day:'numeric',month:'long',hour:'2-digit',minute:'2-digit',hourCycle:'h23'};
 if(locale!=='az')return new Intl.DateTimeFormat(locale,options).format(stamp);
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{...options,month:'numeric'}).formatToParts(stamp).map(({type,value})=>[type,value]));
 return parts.day+' '+azMonths[Number(parts.month)-1]+', '+parts.hour+':'+parts.minute;
}
const button=(text,fn)=>{const b=el('button',text);b.type='button';b.onclick=fn;return b;};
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
 const cancelled=['cancelled','canceled','rejected','expired','failed'].includes(order.status);
 const partial=/qismən/i.test(order.statusLabel||'');
 const state=cancelled?'cancelled':partial?'partial':order.status==='completed'?'delivered':'deliveryWaiting';
 return el('span',t(state),'ps-sheet-chip is-'+state);
}
function orderCard(o,line,{detail=false}={}){
 const title=line.product||o.product_title||'—',art=el('span',title.trim().charAt(0).toUpperCase(),'ps-sheet-art');
 if(line.image)try{
  const url=new URL(line.image,location.origin);
  if(['https:','http:'].includes(url.protocol)){const img=el('img');img.alt='';img.src=url.href;img.onerror=()=>img.remove();art.append(img);}
 }catch{}
 const content=el('span',null,'ps-sheet-product'),top=el('span',null,'ps-sheet-product-top'),meta=el('small');
 const amount=o.items?.length>1?(line.unitCents==null?null:line.unitCents*(line.quantity||1)/100):o.amount;
 top.append(el('strong',title),el('strong',money(amount,o.currency),'ps-sheet-price'));
 meta.textContent=['№ '+o.order_code,line.package||o.plan_name,line.quantity==null?null:t('quantity',{n:line.quantity})].filter(Boolean).join(' · ');
 const chips=el('span',null,'ps-sheet-chips');chips.append(statusChip(o));
 if(!detail){
  const method=methodName(o.payment?.method||o.paymentMethod||o.method_name_snapshot||'');
  chips.append(el('span',method||(o.paymentConfirmed?t('paid'):t('unpaid')),'ps-sheet-chip'));
 }
 content.append(top,meta);if(!detail)content.append(el('time',date(o.created_at)));content.append(chips);
 const card=el('span',null,'ps-sheet-item');card.append(art,content);return card;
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
function renderDetail(data,body,status){
 const copy=async text=>{try{await navigator.clipboard.writeText(text);status.textContent=t('copied');}catch{status.textContent=t('copyFailed');}};
 const facts=el('dl',null,'ps-sheet-facts'),name=data.customer?.name||t('customer'),label=(key,value)=>{const row=el('div');row.append(el('dt',t(key)),el('dd',value));return row;};
 for(const line of orderLines(data))body.append(orderCard(data,line,{detail:true}));
 facts.append(label('customer',[name,data.customer?.memberNumber?'#'+data.customer.memberNumber:null].filter(Boolean).join(' · ')),
  label('payment',supportPaymentText(data.payment)),label('orderDate',date(data.dates?.created||data.created_at)),label('deliveryDate',date(data.dates?.delivered)));
 body.append(facts);
 const fieldNames={'E-poçt':'email','Şifrə':'password','Otaq adı':'room','Otaq kodu (PIN)':'pin','Kod':'code'};
 function fieldRow(field){
  const label=fieldNames[field.label]?t(fieldNames[field.label]):field.label,row=el('div',null,'ps-sheet-field'),value=el('input');
  value.readOnly=true;value.type=field.sensitive?'password':'text';value.autocomplete='off';value.value=field.value||'';value.setAttribute('aria-label',label);
  row.append(el('strong',label),value);
  if(field.sensitive){const eye=button('👁',()=>{value.type=value.type==='password'?'text':'password';eye.setAttribute('aria-label',t(value.type==='password'?'show':'hide')+' · '+label);});eye.setAttribute('aria-label',t('show')+' · '+label);row.append(eye);}
  const clip=button(t('copy'),()=>void copy(value.value));clip.setAttribute('aria-label',t('copy')+' · '+label);row.append(clip);return row;
 }
 const submitted=(data.customerFields||[]).flatMap(l=>l.fields||[]);
 if(submitted.length){const section=el('details',null,'ps-sheet-history');section.append(el('summary',t('submitted')),...submitted.map(fieldRow));body.append(section);}
 const account=el('section',null,'ps-sheet-account');account.append(el('h3',t('credentials')));
 if(!data.deliveries?.length)account.append(el('p',t('noDelivery')));
 for(const delivery of data.deliveries||[]){
  const card=el('div',null,'ps-sheet-delivery');account.append(card);
  if(delivery.unavailable){card.append(el('p',t('unavailable')));continue;}
  if(data.deliveries.length>1)card.append(el('strong',data.items?.[delivery.line]?.product||''));
  const fields=delivery.fields||[],all=[...fields.map(f=>f.value).filter(Boolean),delivery.message].filter(Boolean);
  for(const field of fields)card.append(fieldRow(field));
  if(delivery.message){
   const instructions=el('details');instructions.append(el('summary',t('instructions')),instructionText(delivery.message));
   instructions.ontoggle=()=>{instructions.firstChild.textContent=t(instructions.open?'hideInstructions':'instructions');};card.append(instructions);
  }
  if(all.length){const copyAll=button(t('copyAll'),()=>void copy(all.join('\n')));copyAll.className='ps-sheet-copy-all';card.append(copyAll);}
 }
 body.append(account);
 const history=el('details',null,'ps-sheet-history'),rows=el('dl',null,'ps-sheet-facts');
 history.append(el('summary',t('history')));
 for(const [key,source] of [['confirmedDate','confirmed'],['completedDate','completed'],['cancelledDate','cancelled']])rows.append(label(key,date(data.dates?.[source])));
 if(data.cancellation?.reason)rows.append(label('cancellation',data.cancellation.reason));
 history.append(rows);body.append(history);
}

export function openSupportOrders({api,threadId,name,trigger,valid=()=>true,detailAllowed=true}){
 const dialog=el('dialog',null,'ps-orders-dialog ps-staff-orders'),head=el('header'),title=el('h2'),close=button('✕',()=>dialog.close()),status=el('p'),body=el('div',null,'ps-orders-body');
 const back=button(t('backOrders'),()=>void list(false));back.hidden=true;close.setAttribute('aria-label',t('close'));
 title.id='ps-orders-'+crypto.randomUUID();dialog.setAttribute('aria-labelledby',title.id);title.textContent=name+' · '+t('customerOrders');
 status.setAttribute('role','status');head.append(back,title,close);dialog.append(head,status,body);
 const log=trigger?.closest('.ps-detail')?.querySelector('.ps-log'),logTop=log?.scrollTop,y=scrollY,overflow=document.body.style.overflow;
 let active=true,page=1,epoch=0,cache;
 document.body.append(dialog);document.body.style.overflow='hidden';dialog.showModal();
 const current=turn=>active&&dialog.isConnected&&valid()&&turn===epoch;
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
  const turn=++epoch;back.hidden=true;title.hidden=false;dialog.classList.remove('is-detail');loading();
  try{
   if(reload)cache=await api('orders',null,'?'+new URLSearchParams({id:threadId,page}));
   if(!current(turn))return;
   const orders=cache.orders||[],total=cache.total??((page-1)*20+orders.length);
   title.textContent=name+' · '+t('count',{n:total+(cache.more&&cache.total==null?'+':'')});status.textContent='';
   if(!orders.length)body.append(el('p',t('noOrders')));
   for(const order of orders){
    const card=button('',()=>void detail(order));card.className='ps-order-card';
    card.disabled=!detailAllowed||!cache.canViewDetails||order.canViewDetails===false;
    if(card.disabled)card.title=t('detailDenied');
    for(const line of orderLines(order))card.append(orderCard(order,line));
    body.append(card);
   }
   if(orders.length&&(!detailAllowed||!cache.canViewDetails))body.append(el('p',t('detailDenied')));
   if(page>1||cache.more){const pager=el('nav'),prev=button(t('previous'),()=>{page--;void list();}),next=button(t('next'),()=>{page++;void list();});
    prev.disabled=page<=1;next.disabled=!cache.more;pager.append(prev,el('span',t('page',{n:page})),next);body.append(pager);}
   dialog.scrollTop=0;
  }catch{if(current(turn))failed(()=>void list());}
 }
 async function detail(o){
  const turn=++epoch;back.hidden=false;title.hidden=true;dialog.classList.add('is-detail');loading();
  try{const data=await api('order',null,'?'+new URLSearchParams({id:threadId,order:o.id}));
   if(!current(turn))return;status.textContent='';renderDetail(data,body,status);dialog.scrollTop=0;
  }catch{if(current(turn))failed(()=>void detail(o));}
 }
 void list();return dialog;
}
