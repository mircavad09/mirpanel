const node=(tag,text)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;return e;};
const missing='Məlumat saxlanmayıb';
const date=value=>{const n=Date.parse(value);return Number.isFinite(n)?new Intl.DateTimeFormat('az-AZ',{timeZone:'Asia/Baku',dateStyle:'short',timeStyle:'short'}).format(n)+' (Bakı vaxtı)':missing;};
const money=(value,currency='AZN')=>value==null?missing:Number(value).toFixed(2).replace('.',',')+' '+(currency==='AZN'?'₼':currency);
const labels={completed:'Tamamlandı',preparing:'Təhvil gözlənilir',reviewing:'Ödəniş yoxlanılır',cancelled:'Ləğv edildi',rejected:'Rədd edildi',expired:'Vaxtı bitdi',approved:'Ödəniş təsdiqləndi',new_receipt_requested:'Yeni çek gözlənilir'};
const btn=(text,fn)=>{const b=node('button',text);b.type='button';b.className='btn';b.onclick=fn;return b;};
function icon(kind){const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');const p=document.createElementNS(s.namespaceURI,'path');p.setAttribute('d',kind==='copy'?'M8 8h12v13H8z M16 8V3H3v13h5':kind==='hide'?'M3 3l18 18 M9 5c6-2 11 7 11 7s-2 4-5 6 M6 6c-3 2-4 6-4 6s5 8 12 7':'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0');s.append(p);return s;}
function links(pre,text){
 let cursor=0;for(const m of text.matchAll(/https?:\/\/[^\s<>"'`]+/giu)){
  let href=m[0];while(/[.,!?;:…]$/.test(href)||/[)\]}]$/.test(href)&&href.split(href.at(-1)).length>href.split({')':'(',']':'[','}':'{'}[href.at(-1)]).length)href=href.slice(0,-1);
  try{const url=new URL(href);if(!['https:','http:'].includes(url.protocol))continue;}catch{continue;}
  pre.append(text.slice(cursor,m.index));const a=node('a',href);a.href=href;a.target='_blank';a.rel='noopener noreferrer';pre.append(a);cursor=m.index+href.length;
 }pre.append(text.slice(cursor));
}
async function copy(text,status){try{await navigator.clipboard.writeText(text);status.textContent='Kopyalandı';}catch{status.textContent='Kopyalama alınmadı. Yenidən cəhd edin.';}}
function fieldRow(field,status){
 const row=node('div'),label=node('strong',field.label),value=node('input');row.className='wu-order-field';value.readOnly=true;value.value=field.value??'';value.type=field.sensitive?'password':'text';value.setAttribute('aria-label',field.label);value.autocomplete='off';
 row.append(label,value);if(field.sensitive){let shown=false;const toggle=btn('',()=>{shown=!shown;value.type=shown?'text':'password';toggle.replaceChildren(icon(shown?'hide':'eye'));toggle.setAttribute('aria-label',field.label+(shown?' gizlət':' göstər'));});toggle.append(icon('eye'));toggle.setAttribute('aria-label',field.label+' göstər');row.append(toggle);}
 const clipboard=btn('',()=>copy(field.value,status));clipboard.append(icon('copy'));clipboard.setAttribute('aria-label',field.label+' kopyala');row.append(clipboard);return row;
}
function section(title){const s=node('section');s.className='wu-order-section';s.append(node('h3',title));return s;}

const safeImage=(src,avatar=false)=>{
 if(avatar&&typeof src==='string'&&/^data:image\/webp;base64,[a-z0-9+/]+=*$/i.test(src)){const img=node('img');img.src=src;img.alt='';return img;}
 try{const u=new URL(src,location.origin);if(!src||!['http:','https:'].includes(u.protocol))return null;
 if(avatar&&u.origin!==location.origin)return null;
 if(avatar&&!/^\/(api\/community\/media\/|community-assets\/avatar-)/.test(u.pathname))return null;
 const img=node('img');img.src=u.href;img.alt='';img.loading='lazy';img.onerror=()=>img.remove();return img;}catch{return null;}
};
function mark(kind){
 const paths={check:'M5 12l4 4L19 6',clock:'M12 8v5l3 2 M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0',cross:'M6 6l12 12 M18 6L6 18',wallet:'M3 6h17v14H3z M3 6V4h15v2 M15 11h6v5h-6z',card:'M3 5h18v14H3z M3 9h18 M6 15h4',calendar:'M4 5h16v16H4z M4 9h16 M8 3v4 M16 3v4',box:'M3 7l9-4 9 4v10l-9 4-9-4z M3 7l9 4 9-4 M12 11v10',user:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21v-3a8 6 0 0 1 16 0v3'};
 const svg=icon('copy');svg.firstChild.setAttribute('d',paths[kind]||paths.box);return svg;
}
const styled=(tag,text,cls)=>{const n=node(tag,text);n.className=cls;return n;};
function ensureStyle(){if(document.querySelector('link[data-order-detail-style]'))return;const css=node('link');css.rel='stylesheet';css.href=new URL('./order-detail.css?v=compact-order-20261128',import.meta.url).href;css.dataset.orderDetailStyle='';document.head.append(css);}
export function renderOrderDetail(data,body,notice){
 ensureStyle();const root=styled('div',null,'od-detail');body.append(root);
 const facts=section('Sifariş və ödəniş');facts.classList.add('od-summary');
 const top=styled('div',null,'od-top'),person=styled('div',null,'od-person'),avatar=styled('span',null,'od-avatar'),name=data.customer?.name||'Müştəri';
 avatar.textContent=name.split(/\s+/).filter(Boolean).map(s=>s[0]).slice(0,2).join('');
 const photo=safeImage(data.customer?.avatarUrl,true);if(photo){photo.onerror=()=>photo.remove();avatar.append(photo);}
 const personText=node('div');personText.append(styled('strong',name,'od-name'));if(data.customer?.memberNumber)personText.append(styled('small','Müştəri № '+data.customer.memberNumber,'od-muted'));person.append(avatar,personText);
 const partial=/qismən/i.test(data.statusLabel||''),failed=['cancelled','canceled','rejected','expired','failed'].includes(data.status),done=data.status==='completed'&&!partial;
 const statusText=partial?data.statusLabel:done?'Tamamlanıb':data.status==='preparing'?'Hazırlanır':failed?(['cancelled','canceled'].includes(data.status)?'Ləğv edildi':'Uğursuz'):(data.statusLabel||'Gözləyir');
 const badge=styled('span',null,'od-badge '+(done?'od-success':failed?'od-danger':'od-waiting'));badge.append(mark(done?'check':failed?'cross':'clock'),node('span',statusText));
 top.append(person,badge);facts.append(top,styled('strong','Sifariş № '+data.order_code,'od-order-number'));
 const products=styled('div',null,'od-products'),multi=data.items.length>1;
 for(const line of data.items){
  const card=styled('article',null,'od-product'),image=styled('div',null,'od-product-image'),img=safeImage(line.image);
  if(img){img.onerror=()=>image.replaceChildren(mark('box'));image.append(img);}else image.append(mark('box'));
  const text=styled('div',null,'od-product-text');text.append(node('strong',line.product||missing),styled('span',[line.package,line.quantity!=null?line.quantity+' ədəd':null].filter(Boolean).join(' · '),'od-muted'));
  const cents=line.unitCents!=null&&line.quantity!=null?line.unitCents*line.quantity:null;
  if(multi||line.quantity>1)text.append(styled('small','Vahid qiyməti: '+money(line.unitCents==null?null:line.unitCents/100,data.currency),'od-muted'));
  if((line.cancelled||0)>0||((line.delivered||0)>0&&line.delivered<line.quantity))text.append(styled('small','Təhvil: '+(line.delivered||0)+' / '+(line.quantity??'—')+((line.cancelled||0)>0?' · Ləğv: '+line.cancelled:''),'od-progress'));
  const price=styled('strong',money(multi?(cents==null?null:cents/100):data.amount,data.currency),'od-price');price.setAttribute('aria-label',multi?'Sətir cəmi':'Sifarişin cəmi');card.append(image,text,price);products.append(card);
 }
 facts.append(products);if(multi){const total=styled('div',null,'od-total');total.append(node('span','Cəmi'),styled('strong',money(data.amount,data.currency),'od-price'));facts.append(total);}
 const pay=styled('div',null,'od-payment'),method=styled('span',null,'od-method'),paymentState=styled('span',null,data.payment.confirmed?'od-paid':'od-unpaid');
 method.append(mark(data.payment.method==='MirPanel balansı'?'wallet':'card'),node('span',(data.payment.method||'Ödəniş üsulu saxlanmayıb')+(data.payment.last4?' · •••• '+data.payment.last4:'')));
 paymentState.append(mark(data.payment.confirmed?'check':failed?'cross':'clock'),node('span',data.payment.confirmed?'Ödənilib':data.payment.status||'Ödəniş gözlənilir'));if(!data.legacy)pay.append(method);pay.append(paymentState);facts.append(pay);root.append(facts);
 const dates=styled('div',null,'od-dates');
 const compactDate=value=>{const n=Date.parse(value);if(!Number.isFinite(n))return null;const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',day:'numeric',month:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(n).map(x=>[x.type,x.value]));const months=['yanvar','fevral','mart','aprel','may','iyun','iyul','avqust','sentyabr','oktyabr','noyabr','dekabr'];return parts.day+' '+months[Number(parts.month)-1]+' '+parts.year+', '+parts.hour+':'+parts.minute;};
 for(const [key,label]of[['created','Sifariş'],['delivered','Təhvil']]){const d=compactDate(data.dates?.[key]);if(d){const row=node('p');row.append(mark(key==='created'?'calendar':'box'),node('span',label+': '+d));dates.append(row);}}
 if(/^\d{4}-\d{2}-\d{2}$/.test(data.expiresOn||'')){const row=node('p');row.append(mark('calendar'),node('span','Ödənilmiş müddətin sonu: '+data.expiresOn.split('-').reverse().join('.')));dates.append(row);}
 const extra=[['confirmed','Ödəniş təsdiqi'],['completed','Tamamlanma'],['cancelled','Ləğv / rədd']].filter(([key])=>compactDate(data.dates?.[key]));
 if(extra.length){const history=node('details');history.className='od-history';history.append(node('summary','Ətraflı tarixçə'));for(const[key,label]of extra)history.append(node('p',label+': '+compactDate(data.dates[key])));dates.append(history);}if(dates.childNodes.length)root.append(dates);
 const inputs=(data.customerFields||[]).filter(line=>line.fields?.length);if(inputs.length){const s=section('Sifariş zamanı təqdim edilən məlumatlar');s.classList.add('od-fields');for(const line of inputs){if(data.items.length>1)s.append(node('h4',data.items[line.index]?.product||'Məhsul'));for(const field of line.fields)s.append(fieldRow(field,notice));}root.append(s);}
 const delivery=section('Təhvil məlumatları');delivery.classList.add('od-delivery');
 if(!data.deliveries.length)delivery.append(styled('p',failed?'Bu sifariş üzrə təhvil qeydi yoxdur.':'Təhvil məlumatları hazır olduqda burada görünəcək.','od-muted'));
 for(const item of data.deliveries){const card=styled('article',null,'od-delivery-item');if(data.items.length>1||data.deliveries.length>1)card.append(node('h4',data.items[item.line]?.product||'Məhsul'));
 if(item.quantity>1||data.deliveries.length>1)card.append(styled('small',item.quantity+' ədəd'+(compactDate(item.at)?' · '+compactDate(item.at):''),'od-muted'));
 if(item.unavailable)card.append(node('p','Təhvil məlumatı açıla bilmədi.'));else{for(const field of item.fields)card.append(fieldRow(field,notice));if(item.message){const pre=node('pre'),show=btn('Mesaj və təlimatı göstər',()=>{pre.hidden=!pre.hidden;show.textContent=pre.hidden?'Mesaj və təlimatı göstər':'Mesaj və təlimatı gizlət';});pre.hidden=true;links(pre,item.message);const actions=styled('div',null,'od-instruction-actions');actions.append(show,btn('Mesajı kopyala',()=>copy(item.message,notice)));card.append(actions,pre);}else if(data.customerFieldsRestricted)card.append(styled('small','Təlimat bu rol üçün bağlıdır.','od-muted'));}delivery.append(card);}root.append(delivery);
 if(data.cancellation||data.refundedCents>0){const cancelled=section('Ləğv və geri ödəniş');cancelled.classList.add('od-cancellation');if(data.cancellation?.reason){const reason=node('p');links(reason,data.cancellation.reason);cancelled.append(reason);}if(data.refundedCents>0)cancelled.append(node('strong','Faktiki geri qaytarılıb: '+money(data.refundedCents/100,data.currency)));if(data.cancellation?.refundStatus==='card_pending')cancelled.append(node('p','Kart üzrə geri ödəniş gözlənilir; geri qaytarılmış sayılmır.'));root.append(cancelled);}
}
