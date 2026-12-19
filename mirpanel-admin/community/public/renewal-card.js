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
export function renewalCard(row,now=Date.now()){
 const end=renewalDate(row.dueAt),paid=renewalDate(row.paidAt);
 const confirmed=!!paid||['paid_waiting','awaiting_delivery','delivered'].includes(row.state);
 const automatic=row.method==='new_account';
 // A midnight transition belongs to the day following the final paid day.
 const midnight=end&&(end.end+14400000)%86400000===0;
 const lastPaid=midnight?renewalDate(end.end-1):end;
 const days=lastPaid?dayNumber(lastPaid.end)-dayNumber(now):null;
 const remain=days===null?'':end.end<=now?'Bitdi':days===0?'Bu gün bitir':days===1?'Sabah bitir · 1 gün':days+' gün qalıb';
 const daysInPeriod=Math.max(1,(row.periodCount||1)*(row.periodUnit==='months'?30:1));
 const progress=end?Math.round(Math.min(100,Math.max(0,100-100*(end.end-now)/(daysInPeriod*86400000)))):0;
 const waiting=row.state==='paid_waiting'||['authorized','needs_funds','blocked'].includes(row.state);
 let image='';
 try{const u=new URL(row.image||'',location.origin);if(row.image&&['http:','https:'].includes(u.protocol))image=`<img src="${esc(u.href)}" width="36" height="36" alt="" loading="lazy">`;}catch{}
 const problemOrderId=['paid_waiting','awaiting_delivery'].includes(row.state)&&(row.orderId||(!Object.hasOwn(row,'orderId')&&row.orderCode));
 return `<article class="renewalCard${end?' hasExpiry':''}"${problemOrderId?` data-payment-order-id="${esc(problemOrderId)}"`:''}>
  <div class="renewalRowDetails"><div class="renewalCardTop">
   ${row.orderCode?`<strong>№ ${esc(row.orderCode)}</strong>`:''}
   ${confirmed?`<span class="renewalTag">${renewalIcon()} Yenilənib</span>`:''}
  </div>
  ${confirmed?`<small>${paid?'Ödənilib · '+esc(paid.date):'Ödənilib'}</small>`:row.status?`<small>${esc(row.status)}</small>`:''}
  <div class="renewalCardProduct">${image}<div><strong>${esc(row.title)}</strong><small>${esc(row.plan)}</small></div></div>
  ${row.sourceOrderCode?`<small>Köhnə sifariş № ${esc(row.sourceOrderCode)}</small>`:''}
  ${row.customer?`<small>${esc(row.customer)}${row.customerId?' · ID '+esc(row.customerId):''}</small>`:''}
  ${row.method?`<span class="renewalTag renewalTagMethod">${renewalIcon(automatic?'bolt':'hand')} ${automatic?'Avtomatik təhvil':'Əl ilə'}</span>`:''}
  ${problemOrderId?`<button type="button" class="btn teamProblemButton" data-renewal-problem="${esc(problemOrderId)}">Problem bildir</button>`:''}</div>
  ${end?`<aside class="renewalExpiry"><span>Hesabın bitmə vaxtı</span><time datetime="${esc(row.dueAt)}">${lastPaid.date}<small>${midnight?'Ertəsi gün 00:00':end.time}, Bakı vaxtı</small></time>
   <strong class="renewalDays" data-urgency="${days<=1?'high':days<=5?'soon':'normal'}">${remain}</strong>
   <progress max="100" value="${progress}" aria-label="Abunəliyin keçən müddəti"></progress>
   ${waiting&&row.method?`<small class="renewalStock"${automatic?` data-stock="${row.stockAvailable===true?'yes':'no'}"`:''}>${automatic?(row.stockAvailable===true?'Stok var → avtomatik təhvil':'Stok yoxdur → Gözləyən sifarişlər'):'Bitəndə → Gözləyən sifarişlər'}</small>`:''}
   ${row.state==='paid_waiting'&&row.orderId?`<button class="btn danger" data-renewal-cancel="${esc(row.orderId)}">Ləğv et</button>`:''}</aside>`:''}</article>`;
}

export function ensureRenewalCardStyle(){
 const href='/community-assets/renewal-card.css?v=renewal-deferred-1';
 if(!document.querySelector('link[data-renewal-card-style]')){
  const link=document.createElement('link');
  link.rel='stylesheet';link.href=href;link.dataset.renewalCardStyle='';document.head.append(link);
 }
}
