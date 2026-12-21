const escape=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const sellerEmailPattern=/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/;
export const cleanSellerLabel=v=>String(v??'').replace(/[\x00-\x1f\x7f]/g,' ').replace(/\S+@\S+/g,'').replace(/\burgent(?:ly)?\b/gi,'').trim().slice(0,160);
const formatDate=day=>day.split('-').reverse().join('.');
const panel='https://mirpanel.com/team';
const muted='color:#bac1ce';
const orderTime=new Intl.DateTimeFormat('en-GB',{
 timeZone:'Asia/Baku',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'
});
function formatOrderTime(value){
 const {day,month,year,hour,minute}=Object.fromEntries(
  orderTime.formatToParts(new Date(value)).map(({type,value})=>[type,value]));
 return `${day}.${month}.${year} · ${hour}:${minute}`;
}
export function sellerImage(bytes,id,limit){
 if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>limit)return null;
 let ext;
 if(bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')))ext='png';
 else if(bytes.subarray(0,3).equals(Buffer.from('ffd8ff','hex')))ext='jpeg';
 else if(bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP')ext='webp';
 return ext?{filename:id+'.'+ext,content_type:'image/'+ext,content_id:id,content:bytes.toString('base64')}:null;
}
export function stockDigestMail(items,seller,english=seller.role==='seller'){
 const count=new Set(items.map(item=>item.productId)).size;
 const title=english?'Ready stock is low':'Hazır stok azalır';
 const subject='MirPanel · '+title+' ('+count+(english?' products)':' məhsul)');
 const labels=english?['Product','Plan','Remaining']:['Məhsul','Variant','Qalan say'];
 const url='https://mirpanel.com/'+(seller.role==='owner'?'admin':'team')+'#hazir-hesab-stoku';
 const button=english?'View stock':'Stoka bax';
 const rows=items.map(item=>[cleanSellerLabel(item.product),cleanSellerLabel(item.plan),item.count]);
 const cell=' style="padding:10px 8px;border-bottom:1px solid #303541;text-align:left;overflow-wrap:anywhere"';
 return {user:{email:seller.gmail},subject,textBody:[subject,labels.join(' | '),...rows.map(row=>row.join(' | ')),button+' '+url].join('\n'),
 htmlBody:`<!doctype html><html lang="${english?'en':'az'}"><meta name="viewport" content="width=device-width, initial-scale=1"><body style="margin:0;background:#0f1115;color:#f6f7fa;font:15px Arial,sans-serif"><div style="max-width:640px;margin:auto;padding:20px 12px"><h1 style="font-size:22px;color:#f5c400">${escape(subject)}</h1><table width="100%" cellspacing="0" style="table-layout:fixed;background:#1b1e25;border-radius:12px"><thead><tr>${labels.map(label=>'<th'+cell+'>'+escape(label)+'</th>').join('')}</tr></thead><tbody>${rows.map(row=>'<tr>'+row.map(value=>'<td'+cell+'>'+escape(value)+'</td>').join('')+'</tr>').join('')}</tbody></table><p><a href="${url}" style="display:inline-block;background:#f5c400;padding:12px;color:#101114;border-radius:8px;font-weight:bold;text-decoration:none">${escape(button)}</a></p></div></body></html>`};
}
export function sellerNoticeMail(kind,event,seller){
 if(kind==='stock'&&Array.isArray(event.items))return stockDigestMail(event.items,seller);
 const name=cleanSellerLabel([seller.first_name,seller.last_name].filter(Boolean).join(' '))||cleanSellerLabel(seller.login)||'Seller';
 const initials=name.split(/\s+/).slice(0,2).map(part=>Array.from(part)[0]).join('').toUpperCase();
 const avatar=sellerImage(seller.avatar,'seller-avatar',2*1024*1024);
 const attachments=avatar?[avatar]:[];
 const picture=avatar?'<img src="cid:seller-avatar" width="48" height="48" alt="" style="display:block;border:2px solid #f5c400;border-radius:50%;object-fit:cover">':
  '<div aria-hidden="true" style="width:48px;height:48px;line-height:48px;text-align:center;border-radius:50%;border:2px solid #f5c400;background:#292615;color:#f5c400;font-weight:bold">'+escape(initials)+'</div>';
 let subject,title,body,lines,button,section,footer='',badge='';
 if(kind==='order'){
  const product=cleanSellerLabel(event.product)||'Product',plan=cleanSellerLabel(event.plan)||'—';
  const shortProduct=product.replace(/\s*\(.+\)\s*$/u,'')||product;
  const time=formatOrderTime(event.createdAt);
  const note='A customer has just placed a new order. Please open your panel and activate it.';
  const rows=[['Order','#'+event.orderNo],['Product',product],['Plan',plan],['Quantity',event.quantity],['Time',time]];
  badge='● NEW ORDER';
  subject=`MirPanel · New order #${event.orderNo} — ${product}`;
  title=`🛒 You have a new ${shortProduct} order`;
  body=`<p>${escape(note)}</p><table width="100%" cellspacing="0" style="background:#1b1e25;border-radius:12px">`+
   rows.map(([label,value])=>`<tr><th scope="row" style="padding:8px 12px;text-align:left">${label}</th><td style="padding:8px 12px">${escape(value)}</td></tr>`).join('')+'</table>';
  lines=[note,...rows.map(([label,value])=>label+' '+value)];
  button='📦 Open order';
  section='sifarisler';
  footer="For security, the customer's login details are shown only in your panel, not in email.";
 }else if(kind==='test'){
  subject='MirPanel · Test notification';
  title='🔔 Test notification';
  lines=['This is a test of your MirPanel email notifications.'];
  body='<p>'+escape(lines[0])+'</p>';
  button='Open team panel';
  section='team-settings';
 }else if(kind==='stock'){
  const product=cleanSellerLabel(event.product)||'Product',plan=cleanSellerLabel(event.plan)||'Plan';
  const netflix=event.productId==='netflix';
  const count=Number.isSafeInteger(event.count)&&event.count>=0?event.count:0;
  const stockState=count?'is running low':'is out of stock';
  subject=netflix?'MirPanel · Netflix rooms are '+(count?'running low':'out of stock'):`MirPanel · ${product} (${plan}) ${stockState}`;
  title=netflix?'🔴 Netflix rooms are '+(count?'running low':'out of stock'):`🔴 ${product} ${stockState}`;
  const note=`Please add ${netflix?'Netflix rooms':product} to stock.`;
  body=`<div style="background:#1b1e25;border-radius:12px;padding:16px"><strong>${escape(product)}</strong> / ${escape(plan)}
    <span style="background:#55232b;color:#ffb4b9;border-radius:12px;padding:4px 8px">${count} left</span></div><p>${escape(note)}</p>`;
  lines=[product+' / '+plan+' · '+count+' left',note];
  button='➕ Add '+product+' stock';
  section='hazir-hesab-stoku';
 }else if(kind==='expiry'){
  const {day,accounts}=event;
  subject=`MirPanel · ${accounts.length} Netflix accounts expire today`;
  title=`📅 Expiring today — ${accounts.length}`;
  const note=`These Netflix accounts expire today (${formatDate(day)}):`;
  const cell=' style="padding:8px;border-bottom:1px solid #303541;text-align:left"';
  body=`<p>${escape(note)}</p><table width="100%" cellspacing="0"><thead><tr><th${cell}>Account</th><th${cell}>Rooms</th><th${cell}>Ends</th></tr></thead><tbody>`+
    accounts.map(a=>`<tr><td${cell}>${escape(a.account)}</td><td${cell}>${escape(a.rooms)}</td><td${cell}>${formatDate(day)}</td></tr>`).join('')+'</tbody></table>';
  lines=[note,'Account | Rooms | Ends',...accounts.map(a=>[a.account,a.rooms,formatDate(day)].join(' | '))];
  button='🔎 Log in and check';
  section='netflix-hesablari';
  footer='For security, passwords are not shown in email. You can see them in the panel.';
 }else if(kind==='balance'){
  subject='MirPanel · Your balance was topped up';
  title='💰 Your balance was topped up by admin';
  lines=['Added: +$'+event.amount,'New balance: $'+event.newBalance];
  body=`<div style="background:#173329;color:#a6f1c8;border-radius:12px;padding:16px"><strong>${escape(lines[0])}</strong><br>${escape(lines[1])}</div>`;
  if(event.receipt){
   const note='📎 Payment receipt (attached by admin):';
   attachments.push(event.receipt);lines.push(note);
   body+=`<p>${note}</p><img src="cid:seller-receipt" alt="Payment receipt" width="600" style="display:block;width:100%;max-width:600px;height:auto">`;
  }
  button='💼 View my balance';
  section='maya-deyeri-ve-qazanc';
  footer="If you don't recognise this, contact the admin.";
 }else throw Error('SELLER_NOTICE_KIND');
 const url=panel+'#'+section,greeting='Hi, '+name+' 👋';
 return {user:{email:seller.gmail},subject,textBody:[greeting,'Seller · MirPanel team',badge,title,...lines,button+' '+url,footer].filter(Boolean).join('\n'),attachments,
  htmlBody:`<!doctype html><html lang="en"><body style="margin:0;background:#0f1115;color:#f6f7fa;font:16px Arial,sans-serif">
  <div style="max-width:640px;margin:auto;padding:24px 16px">
    <table role="presentation" cellspacing="0"><tr><td>${picture}</td><td style="padding-left:14px"><strong>${escape(greeting)}</strong><br><span style="${muted}">Seller · MirPanel team</span></td></tr></table>
    ${badge?`<p style="display:inline-block;background:#173329;color:#a6f1c8;border-radius:999px;padding:6px 10px">${escape(badge)}</p>`:''}
    <h1 style="font-size:23px;margin:24px 0 16px">${escape(title)}</h1>${body}
    <p style="margin:26px 0"><a href="${url}" style="background:#f5c400;padding:13px 18px;border-radius:8px;color:#101114;text-decoration:none;font-weight:bold">${escape(button)}</a></p>
    ${footer?`<p style="${muted};font-size:13px">${escape(footer)}</p>`:''}
  </div></body></html>`};
}
