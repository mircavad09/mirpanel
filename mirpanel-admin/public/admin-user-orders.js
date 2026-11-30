import {renderOrderDetail} from '/community-assets/order-detail-view.js?v=compact-order-20261128';
const node=(tag,text)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;return e;};
const missing='Məlumat saxlanmayıb';
const date=value=>{const n=Date.parse(value);return Number.isFinite(n)?new Intl.DateTimeFormat('az-AZ',{timeZone:'Asia/Baku',dateStyle:'short',timeStyle:'short'}).format(n)+' (Bakı vaxtı)':missing;};
const money=(value,currency='AZN')=>value==null?missing:Number(value).toFixed(2).replace('.',',')+' '+(currency==='AZN'?'₼':currency);
const labels={completed:'Tamamlandı',preparing:'Təhvil gözlənilir',reviewing:'Ödəniş yoxlanılır',cancelled:'Ləğv edildi',rejected:'Rədd edildi',expired:'Vaxtı bitdi',approved:'Ödəniş təsdiqləndi',new_receipt_requested:'Yeni çek gözlənilir'};
const btn=(text,fn)=>{const b=node('button',text);b.type='button';b.className='btn';b.onclick=fn;return b;};
export function renderUserOrders({target,orders,user,call,valid,initialState={}}){
 const tools=node('div'),search=node('input'),filter=node('select'),list=node('div');tools.className='wu-order-tools';list.className='wu-order-list';search.type='search';search.placeholder='Sifariş nömrəsi və məhsul';search.setAttribute('aria-label',search.placeholder);search.dataset.orderSearch='';search.value=initialState.orderSearch||'';filter.dataset.orderStatus='';filter.setAttribute('aria-label','Sifariş statusu');
 for(const [value,title]of [['','Bütün statuslar'],...Object.entries(labels)]){const option=node('option',title);option.value=value;filter.append(option);}filter.value=initialState.orderStatus||'';
 function draw(){list.replaceChildren();for(const o of orders){if(filter.value&&o.status!==filter.value)continue;const lines=o.items?.length?o.items:[{product:o.product_title,package:o.plan_name,quantity:o.quantity}];if(search.value&&!JSON.stringify([o.order_code,...lines.map(l=>[l.product,l.package])]).toLocaleLowerCase('az').includes(search.value.toLocaleLowerCase('az')))continue;
  const b=btn('',()=>openOrder(o));b.className='wu-order-card';const top=node('div'),items=node('div'),bottom=node('div');top.append(node('strong','№ '+o.order_code),node('span',o.statusLabel||labels[o.status]||'Vəziyyət qeydə alınmayıb'));
  for(const line of lines)items.append(node('p',(line.product||missing)+' · '+(line.package||missing)+' · '+(line.quantity??'—')+' ədəd'));
  bottom.append(node('time',date(o.created_at)),node('strong',money(o.amount,o.currency)));b.append(top,items,bottom);list.append(b);
 }if(!list.childNodes.length)list.append(node('p','Sifariş tapılmadı.'));}
 search.oninput=draw;filter.onchange=draw;tools.append(search,filter);target.append(tools,list);draw();
 async function openOrder(order){
  if(!order.id)return;const dialog=node('dialog');dialog.className='wu-dialog wu-order-dialog';dialog.setAttribute('aria-label','Sifariş № '+order.order_code);const body=node('div'),notice=node('p'),header=node('header'),close=btn('← Sifarişlərə qayıt',()=>{dialog.close();cleanup();});notice.setAttribute('role','status');header.append(node('h2','Sifariş № '+order.order_code),close);dialog.append(header,notice,body);document.body.append(dialog);
  const y=scrollY;let active=true;
  function cleanup(){if(!active)return;active=false;dialog.replaceChildren();dialog.remove();window.scrollTo(0,y);orderButton()?.focus({preventScroll:true});}
  dialog.addEventListener('close',cleanup,{once:true});
  dialog.addEventListener('cancel',event=>{event.preventDefault();dialog.close();cleanup();});
  function orderButton(){return [...list.querySelectorAll('button')].find(b=>b.textContent.startsWith('№ '+order.order_code));}
  const current=()=>active&&dialog.isConnected&&valid();dialog.showModal();
  async function read(){body.replaceChildren(node('p','Yüklənir…'));try{const data=await call('/users/'+encodeURIComponent(user.id)+'/orders/'+encodeURIComponent(order.id));if(!current())return;body.replaceChildren();
   renderOrderDetail(data,body,notice);
   if(window.MirpanelUnifiedDelivery&&typeof window.api==='function'){
    const session=await window.api('/api/session').catch(()=>null);if(!current()||session?.role!=='admin')return;
    const complete=data.status==='completed',deliver=btn(complete?'Tamamlanıb':'Təhvil et',()=>window.MirpanelUnifiedDelivery.open(order.id,{api:window.api,apply:()=>void read(),toast:message=>{notice.textContent=message;}}));
    deliver.className='btn primary';deliver.disabled=complete||!data.payment?.confirmed||['cancelled','rejected','expired'].includes(data.status);body.prepend(deliver);
   }
  }catch(e){if(current())body.replaceChildren(node('p',e.message),btn('Yenidən cəhd et',read));}}
  await read();
 }
}
