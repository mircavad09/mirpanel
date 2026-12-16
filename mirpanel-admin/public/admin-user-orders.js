import {orderBadgeIcon} from '/order-card-presentation.mjs?v=partialview-1';
import {renderOrderDetail} from '/community-assets/order-detail-view.js?v=netflix-manual-history-1';
const node=(tag,text)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;return e;};
const missing='Məlumat saxlanmayıb';
const date=value=>{const n=Date.parse(value);return Number.isFinite(n)?new Intl.DateTimeFormat('az-AZ',{timeZone:'Asia/Baku',dateStyle:'short',timeStyle:'short'}).format(n)+' (Bakı vaxtı)':missing;};
const money=(value,currency='AZN')=>value==null?missing:Number(value).toFixed(2).replace('.',',')+' '+(currency==='AZN'?'₼':currency);
const labels={completed:'Tamamlandı',preparing:'Təhvil gözlənilir',reviewing:'Ödəniş yoxlanılır',cancelled:'Ləğv edildi',rejected:'Rədd edildi',expired:'Vaxtı bitdi',approved:'Ödəniş təsdiqləndi',new_receipt_requested:'Yeni çek gözlənilir'};
const btn=(text,fn)=>{const b=node('button',text);b.type='button';b.className='btn';b.onclick=fn;return b;};
export function renderUserOrders({target,orders,user,call,valid,initialState={}}){
 const tools=node('div'),search=node('input'),filter=node('select'),list=node('div');tools.className='wu-order-tools';list.className='wu-order-list';search.type='search';search.placeholder='Sifariş nömrəsi və məhsul';search.setAttribute('aria-label',search.placeholder);search.dataset.orderSearch='';search.value=initialState.orderSearch||'';filter.dataset.orderStatus='';filter.setAttribute('aria-label','Sifariş statusu');
 const badges=new Set(orders.map(o=>o.presentation?.label||o.statusLabel||labels[o.status]||missing));
 for(const title of ['Bütün statuslar',...badges]){
  const option=node('option',title);option.value=title==='Bütün statuslar'?'':title;filter.append(option);
 }
 filter.value=badges.has(initialState.orderStatus)?initialState.orderStatus:'';
 const expanded=new Set();
 function draw(){
  list.replaceChildren();
  for(const o of orders){
   const badge=o.presentation||{state:o.status,label:o.statusLabel||labels[o.status]||missing};
   if(filter.value&&badge.label!==filter.value)continue;
   const lines=o.items?.length?o.items:[{product:o.product_title,package:o.plan_name,quantity:o.quantity}];
   const needle=search.value.trim().toLocaleLowerCase('az');
   if(needle&&![o.order_code,o.product_title,...lines.flatMap(l=>[l.product,l.package])]
    .some(value=>String(value??'').toLocaleLowerCase('az').includes(needle)))continue;
   const card=node('details'),head=node('summary'),art=node('span'),heading=node('div'),meta=node('div');
   card.className='wu-profile-order';head.className='wu-profile-order-head';art.className='wu-profile-order-art';
   heading.className='wu-profile-order-heading';meta.className='wu-profile-order-meta';
   art.textContent='▧';art.setAttribute('aria-hidden','true');
   const artwork=lines.find(line=>line.image);
   if(artwork){
    const img=node('img');img.alt='';img.loading='lazy';
    const imageUrl=value=>{try{const url=new URL(value,'https://mirpanel.com/');return /^https?:$/.test(url.protocol)?url.href:null;}catch{return null;}};
    const src=imageUrl(artwork.image);
    if(src){img.src=src;art.replaceChildren(img);img.onerror=()=>{
     const fallback=artwork.imageFallback&&imageUrl(artwork.imageFallback);
     if(fallback&&img.src!==fallback)img.src=fallback;else art.textContent='▧';
    };}
   }
   const pill=node('span');pill.className='wu-profile-order-badge';pill.dataset.status=badge.state;
   pill.innerHTML=orderBadgeIcon(badge);pill.append(document.createTextNode(badge.label));
   meta.append(pill,node('strong','№ '+o.order_code),node('time',date(o.created_at)));
   heading.append(meta,node('strong',o.product_title||lines[0]?.product||missing));
   const price=node('strong',money(o.amount,o.currency));price.className='wu-profile-order-price';
   const arrow=node('span');arrow.className='wu-profile-order-arrow';arrow.setAttribute('aria-hidden','true');
   head.append(art,heading,price,arrow);card.append(head);
   const body=node('div');body.className='wu-profile-order-body';
   for(const line of lines){
    const row=node('section');row.className='wu-profile-order-line';
    const facts=node('p',[line.package||missing,(line.quantity??'—')+' ədəd',
     line.unitCents==null?null:money(line.unitCents/100,o.currency)].filter(Boolean).join(' · '));
    const done=Number(line.delivered)||0,qty=Number(line.quantity)||0;
    const progress=line.cancelled?'Təhvil: '+done+'/'+qty+' · Ləğv: '+line.cancelled:
     done>=qty&&qty?'Təhvil verildi · '+done+'/'+qty:
     done?'Qismən təhvil verildi · '+done+'/'+qty:
     ['cancelled','canceled','rejected','expired','failed','returned','abandoned'].includes(badge.state)?
      'Bu məhsul üzrə təhvil qeydi yoxdur.':'Təhvil məlumatı hazır olduqda burada görünəcək';
    const state=node('p',progress);state.className='wu-profile-order-delivery';
    row.append(node('strong',line.product||missing),facts);
    if(o.expiresOn)row.append(node('p','Ödənilmiş müddətin sonu: '+o.expiresOn.split('-').reverse().join('.')));
    row.append(state);body.append(row);
   }
   const foot=node('div');foot.className='wu-profile-order-total';
   foot.append(node('span','Cəmi'),node('strong',money(o.amount,o.currency)));
   if(o.id)foot.append(btn('Sifariş detalları',()=>openOrder(o,head)));
   body.append(foot);card.append(body);
   card.open=expanded.has(o.id);
   card.ontoggle=()=>{if(card.isConnected){if(card.open)expanded.add(o.id);else expanded.delete(o.id);}};
   list.append(card);
  }
  if(!list.childNodes.length)list.append(node('p','Sifariş tapılmadı.'));
 }
 search.oninput=draw;filter.onchange=draw;tools.append(search,filter);target.append(tools,list);draw();
 async function openOrder(order,opener){
  if(!order.id||!valid())return;const dialog=node('dialog');dialog.className='wu-dialog wu-order-dialog';dialog.setAttribute('aria-label','Sifariş № '+order.order_code);const body=node('div'),notice=node('p'),header=node('header'),close=btn('← Sifarişlərə qayıt',()=>{dialog.close();cleanup();});notice.setAttribute('role','status');header.append(node('h2','Sifariş № '+order.order_code),close);dialog.append(header,notice,body);document.body.append(dialog);
  const y=scrollY;let active=true;
  function cleanup(){if(!active)return;active=false;dialog.replaceChildren();dialog.remove();window.scrollTo(0,y);opener.focus({preventScroll:true});}
  dialog.addEventListener('close',cleanup,{once:true});
  dialog.addEventListener('cancel',event=>{event.preventDefault();dialog.close();cleanup();});
  const current=()=>active&&dialog.isConnected&&valid();dialog.showModal();
  async function read(){body.replaceChildren(node('p','Yüklənir…'));try{const data=await call('/users/'+encodeURIComponent(user.id)+'/orders/'+encodeURIComponent(order.id));if(!current())return;body.replaceChildren();
   renderOrderDetail(data,body,notice);
   if(!data.legacy&&window.MirpanelUnifiedDelivery&&typeof window.api==='function'){
    const session=await window.api('/api/session').catch(()=>null);if(!current()||session?.role!=='admin')return;
    const complete=data.status==='completed',deliver=btn(complete?'Tamamlanıb':'Təhvil et',()=>window.MirpanelUnifiedDelivery.open(order.id,{api:window.api,apply:()=>void read(),toast:message=>{notice.textContent=message;}}));
    deliver.className='btn primary';deliver.disabled=complete||!data.payment?.confirmed||['cancelled','rejected','expired'].includes(data.status);body.prepend(deliver);
   }
  }catch(e){if(current())body.replaceChildren(node('p',e.message),btn('Yenidən cəhd et',read));}}
  await read();
 }
}
