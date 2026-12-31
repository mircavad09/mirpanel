const paths={refresh:'M20 7v5h-5 M4 17v-5h5 M5 8a8 8 0 0 1 13-2l2 3 M19 16a8 8 0 0 1-13 2l-2-3',bolt:'m13 2-9 12h7l-1 8 10-12h-7l1-8z',hand:'M8 13V5a1 1 0 0 1 2 0v5-7a1 1 0 0 1 2 0v7-5a1 1 0 0 1 2 0v5-3a1 1 0 0 1 2 0v7a6 6 0 0 1-6 6H9c-2 0-3-1-4-3l-2-4a1 1 0 0 1 2-1l3 3'};
export const renewalIcon=(name='refresh')=>`<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const dateParts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const dayNumber=ts=>Math.floor((ts+14400000)/86400000);
export function renewalDate(value){
 const end=typeof value==='number'?value:Date.parse(value);
 if(!Number.isFinite(end))return null;
 const p=Object.fromEntries(dateParts.formatToParts(end).map(x=>[x.type,x.value]));
 return {end,date:`${p.day}.${p.month}.${p.year}`,time:`${p.hour}:${p.minute}`};
}
const months=['yanvar','fevral','mart','aprel','may','iyun','iyul','avqust','sentyabr','oktyabr','noyabr','dekabr'];
const dayText=value=>{const d=renewalDate(value);if(!d)return '';const [day,month]=d.date.split('.');return Number(day)+' '+months[Number(month)-1];};
const copyIcon='<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>';
const copy=(value,label)=>`<button type="button" class="moCopy" data-copy-value="${esc(value)}" aria-label="${esc(label)} kopyala" title="${esc(label)} kopyala">${copyIcon}</button>`;
const rows=list=>`<dl class="moRows">${list.filter(Boolean).map(([label,value,extra=''])=>`<div><dt>${esc(label)}</dt><dd>${esc(value)}${extra}</dd></div>`).join('')}</dl>`;
const column=(title,body,cls='')=>`<section class="moCol${cls}"><h4>${title}</h4>${body}</section>`;
// The seller's own list keeps its closed lines; the owner and the worker see the same card as every other order.
export const renewalOrderCard=(row,now=Date.now(),options={})=>renewalCard(row,now,{...options,compact:true});
export function renewalCard(row,now=Date.now(),{open=false,key='',compact=false}={}){
 const end=renewalDate(row.dueAt),paid=renewalDate(row.paidAt);
 const confirmed=!!paid||['paid_waiting','awaiting_delivery','delivered'].includes(row.state);
 const automatic=row.method==='new_account';
 // A midnight transition belongs to the day following the final paid day.
 const midnight=end&&(end.end+14400000)%86400000===0;
 const lastPaid=midnight?renewalDate(end.end-1):end;
 const days=lastPaid?dayNumber(lastPaid.end)-dayNumber(now):null;
 const over=!!end&&end.end<=now;
 const remain=days===null?'':over?'Bitdi':days===0?'Bu gün bitir':days===1?'Sabah bitir':days+' gün qalıb';
 const waiting=row.state==='paid_waiting'||['authorized','needs_funds','blocked'].includes(row.state);
 // Uploaded pictures live on the public site, not on the panel's own address.
 let image='';
 try{const u=new URL(row.image||'','https://mirpanel.com/');if(row.image&&u.protocol==='https:'&&!u.username&&!u.password)image=`<img src="${esc(u.href)}" alt="" width="72" height="41" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;}catch{}
 const problemOrderId=['paid_waiting','awaiting_delivery'].includes(row.state)&&(row.orderId||(!Object.hasOwn(row,'orderId')&&row.orderCode));
 const number=row.orderCode||row.sourceOrderCode,id='renewalDetails-'+esc(key||number||'');
 const status=confirmed?(row.state==='awaiting_delivery'?'Təhvil gözləyir':'Yenilənib'):row.state==='unrenewed'||over?'Bitib':row.status||'';
 const amount=Number.isSafeInteger(row.cents)?(row.cents/100).toFixed(2).replace('.',',')+' ₼':'';
 const next=waiting&&row.method?automatic?(row.stockAvailable===true?'Stok var → avtomatik təhvil':'Stok yoxdur → Gözləyənlərə keçir'):'Gözləyənlərə keçir':'';
 const actions=[
  problemOrderId?`<button type="button" class="btn teamProblemButton" data-renewal-problem="${esc(problemOrderId)}">Problem bildir</button>`:'',
  row.state==='paid_waiting'&&row.orderId?`<button type="button" class="btn danger" data-renewal-cancel="${esc(row.orderId)}">Ləğv et</button>`:''].join('');
 const payment=row.payment;
 if(compact){
  const fact=(label,value,extra='')=>value?`<div><span>${esc(label)}</span><b>${esc(value)}${extra}</b></div>`:'';
  const take=(value,label)=>`<button type="button" class="moCopyText" data-copy-value="${esc(value)}" aria-label="${esc(label)} kopyala"><em>Kopyala</em></button>`;
  const facts=[fact('Ödənilib',paid?dayText(row.paidAt):confirmed?'Bəli':'Xeyr'),row.sourceOrderCode?fact('Köhnə sifariş','№ '+row.sourceOrderCode,take(row.sourceOrderCode,'Köhnə sifariş nömrəsini')):'',
   lastPaid?fact('Son gün',dayText(lastPaid.end)):'',fact('Müştəri ID',row.customerId),payment?.rrn?fact('RRN',payment.rrn,take(payment.rrn,'RRN')):'',payment?.transaction?fact('Əməliyyat',payment.transaction,take(payment.transaction,'Əməliyyat')):'','<div class="moMore" data-account-facts></div>'].join('');
  const plain=row.state==='delivered'?row.orderId?'':row.status||'Təhvil verilib.':row.state==='unrenewed'||row.state==='cancelled'?'Yenilənməyib.':'Hələ təhvil verilməyib.';
  const shown=confirmed&&row.state==='awaiting_delivery'?'preparing':confirmed?'completed':'ended';
  return `<article class="paymentOrderAdminCard moCard moOrder renewalCard" data-renewal-key="${esc(key)}"${number?` data-order-code="${esc(number)}"`:''}${problemOrderId?` data-payment-order-id="${esc(problemOrderId)}"`:''}>
   <div class="moHead">${number?`<button type="button" class="paymentOrderCardNumber" data-copy-value="${esc(number)}" title="Nömrəni kopyala">№ ${esc(number)}</button>`:''}
    <div class="paymentOrderCardMeta"><span class="statusPill status-${shown}">${esc(status)}</span></div>
    <div class="moWhen">${end?`<time datetime="${esc(row.dueAt)}">${esc(dayText(row.dueAt))}, ${end.time}</time>`:''}<small class="renewalDays"${days!==null&&days<=1&&!over?' data-urgency="high"':''}>${esc(remain)}</small></div>
    <button type="button" class="paymentOrderCardToggle" data-renewal-toggle aria-label="Sifariş № ${esc(number||'')}" aria-expanded="${open}" aria-controls="${id}"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button></div>
   <div class="moDetails" id="${id}"${open?'':' hidden'}><div class="moBody${amount?'':' noPay'}"><div class="moMain">
    <div class="moGoods"><div class="paymentOrderArtwork" data-pictures="1"><div class="paymentOrderArtworkUnit"><div class="paymentOrderArtworkFrame"><span aria-hidden="true">${esc(String(row.title||'?').trim().charAt(0))}</span>${image}</div></div></div><div class="moNames"><b><span class="paymentOrderProductName">${esc(row.title)}</span></b><small class="paymentOrderPackage">${[row.plan,row.method?automatic?'avtomatik təhvil':'əl ilə təhvil':''].filter(Boolean).map(esc).join(' · ')}</small></div></div>
    ${row.state==='delivered'&&row.orderId?`<div class="moAccounts"><section class="moGiven"><h4>Verilən hesab</h4><div class="deliveredAccountHost moAccount" data-delivered-account-id="${esc(row.orderId)}"></div></section></div>`:`<p class="moText renewalStock" data-stock="${row.stockAvailable===true?'yes':'no'}">${esc([plain,next&&'Bitəndə: '+next].filter(Boolean).join(' '))}</p>`}
    <div class="moWho">${row.customer?`<span>Müştəri <b class="moCustomer">${esc(row.customer)}</b></span>`:''}${payment?.method?`<span>Ödəniş <b class="moMethod">${esc(payment.method)}</b></span>`:''}<details class="moInfo"><summary>Ətraflı</summary><div class="moFacts">${facts}</div></details></div></div>
    ${amount?`<div class="moPay"><div class="isPaid"><small>${confirmed?'Ödənilib':'Məbləğ'}</small><b>${esc(amount)}</b></div></div>`:''}<div class="paymentOrderActions moActions">${actions}</div></div></div>
   <p class="moShut">${[row.title,row.customer,amount].filter(Boolean).map(esc).join(' · ')}</p></article>`;
 }
 return `<article class="moCard renewalCard" data-renewal-key="${esc(key)}"${problemOrderId?` data-payment-order-id="${esc(problemOrderId)}"`:''}>
  <div class="moRow">
   <div class="paymentOrderArtwork"><div class="paymentOrderArtworkFrame"><span aria-hidden="true">${esc(String(row.title||'?').trim().charAt(0))}</span>${image}</div></div>
   <div class="moCell moName"><b>${esc(row.title)}</b><small>${esc(row.plan)}</small></div>
   <div class="moCell moWho">${row.customer?`<b>${esc(row.customer)}</b>`:''}<small>${number?`<span class="paymentOrderCardNumber">№ ${esc(number)}</span>${copy(number,'Sifariş nömrəsini')}`:''}</small></div>
   <div class="moCell moWhen"><b class="renewalDays"${days!==null&&days<=1&&!over?' data-urgency="high"':''}>${esc(remain)}</b><small>${end?`<time datetime="${esc(row.dueAt)}">${esc(dayText(row.dueAt))}, ${end.time}</time>`:''}</small></div>
   <div class="moCell moSum"><b>${esc(amount)}</b><small class="renewalMethod">${row.method?automatic?'avtomatik təhvil':'əl ilə təhvil':''}</small></div>
   <div class="paymentOrderCardMeta"><span class="statusPill status-${confirmed?row.state==='awaiting_delivery'?'preparing':'completed':'ended'}">${esc(status)}</span></div>
   <button type="button" class="paymentOrderCardToggle" data-renewal-toggle aria-label="Sifariş № ${esc(number||'')}" aria-expanded="${open}" aria-controls="${id}"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>
  </div>
  <div class="moDetails" id="${id}"${open?'':' hidden'}>
   ${column('Yenilənmə',rows([
    ['Ödənilib',paid?dayText(row.paidAt):confirmed?'Bəli':'Xeyr'],
    row.sourceOrderCode?['Köhnə sifariş','№ '+row.sourceOrderCode,copy(row.sourceOrderCode,'Köhnə sifariş nömrəsini')]:null,
    next?['Bitəndə',next]:null,
    lastPaid?['Son gün',dayText(lastPaid.end)]:null,
    row.customerId?['Müştəri ID',row.customerId]:null]),automatic?` renewalStock" data-stock="${row.stockAvailable===true?'yes':'no'}`:'')}
   ${payment?column('Ödəniş',rows([['Üsul',payment.method],payment.rrn?['RRN',payment.rrn,copy(payment.rrn,'RRN')]:null,payment.transaction?['Əməliyyat',payment.transaction,copy(payment.transaction,'Əməliyyat')]:null])):''}
   ${row.state==='delivered'&&row.orderId?column('Verilən hesab',`<div class="deliveredAccountHost moAccount" data-delivered-account-id="${esc(row.orderId)}"></div>`):
    column('Təhvil',`<p class="moText">${row.state==='delivered'?esc(row.status||'Təhvil verilib.'):row.state==='unrenewed'||row.state==='cancelled'?'Yenilənməyib.':'Hələ təhvil verilməyib.'}</p>`)}
   ${actions?`<div class="paymentOrderActions moActions">${actions}</div>`:''}
  </div></article>`;
}

export function ensureRenewalCardStyle(){
 const href='/community-assets/renewal-card.css?v=sk-1';
 if(!document.querySelector('link[data-renewal-card-style]')){
  const link=document.createElement('link');
  link.rel='stylesheet';link.href=href;link.dataset.renewalCardStyle='';document.head.append(link);
 }
}
