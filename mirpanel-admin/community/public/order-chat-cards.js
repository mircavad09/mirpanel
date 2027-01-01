import {playCheckoutSound} from '/checkout-sounds.js?v=bell-939-1';
import {orderNoticeTitle,orderNoticeQuote} from './order-notice-title.js?v=ss-1';
import {orderInfoCard,orderInfoStep} from './order-info-card.js?v=cb-1';
import {supportDate} from './support-staff-display.js?v=ms-1';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const code=/^[A-Za-z0-9-]{1,40}$/;
const money=c=>(Number(c)/100).toFixed(2).replace('.',',')+' ₼';
const stamp=at=>supportDate(at);
const noticePaths={paid:'M4 6h16v12H4zM4 10h16m-13 4h3',completed:'m5 12 4 4 10-10',cancelled:'m6 6 12 12M18 6 6 18',added:'M12 5v14M5 12h14',removed:'M5 12h14'};
export function createNoticeMotion(){
 const seen=new Map();let latest=0,initialized=false;
 return (events,{history=false}={})=>{
  const animated=new Set();let high=latest;
  for(const e of events){const at=Date.parse(e.changedAt||e.at)||0,key=e.status||e.kind,old=seen.get(e.id);
   if(initialized&&!history&&(old!==undefined?old!==key:at>latest))animated.add(e.id);
   seen.set(e.id,key);high=Math.max(high,at);
  }
  latest=high;initialized=true;return animated;
 };
}
export function createNoticeWave(){
 let id,at,started;
 return events=>{
  let latest=null;
  for(const event of events)if(!latest||Date.parse(event.changedAt||event.at)>=Date.parse(latest.changedAt||latest.at))latest=event;
  if(!latest){id=undefined;return ()=>undefined;}
  const now=performance.now(),time=latest.changedAt||latest.at;
  if(id!==latest.id||at!==time){id=latest.id;at=time;started=now;}
  const delay=.5-(now-started)/1000;
  return event=>event===latest?delay:undefined;
 };
}
function noticeIcon(kind,animate=false,wave){
 const node=el('span',null,'mp-chat-order-icon mp-notice-icon');node.dataset.noticeIcon=kind;
 if(animate)node.classList.add('mp-notice-enter');
 if(wave!==undefined&&kind!=='reviewing'){node.classList.add('mp-notice-wave');node.style.setProperty('--mp-wave-delay',wave+'s');}
 const path=noticePaths[kind];
 node.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(kind==='reviewing'?'<circle cx="12" cy="12" r="9"/><path class="mp-clock-hand" d="M12 7v5l3 2"/>':`<path pathLength="1" d="${path}"/>`)+'</svg>';
 return node;
}
const receiptCache=new Map();
async function receiptFor(event,topupAction,refresh=false){
 const key=(topupAction?'owner:':'customer:')+event.topupId;
 const existing=receiptCache.get(key);if(!refresh&&existing&&Date.now()<existing.until)return existing.promise;
 const promise=(async()=>{let d;if(topupAction)d=await topupAction({action:'receipt',id:event.topupId});else{const r=await fetch('/api/payments/shop/topup/receipt?id='+encodeURIComponent(event.topupId),{credentials:'same-origin',cache:'no-store'});if(!r.ok)throw Error('Qəbz artıq mövcud deyil');d=await r.json();}
  const url=new URL(d.url,location.origin);if(url.protocol!=='https:'||!url.hostname.endsWith('.supabase.co'))throw Error('Qəbz artıq mövcud deyil');return url.href;})();
 receiptCache.set(key,{promise,until:Date.now()+45000});return promise;
}
function dialogShell(title,cls){
 const dialog=el('dialog',null,'mp-topup-dialog '+cls),box=el('div',null,'mp-topup-dialog-box'),head=el('header'),close=el('button','×');close.type='button';close.setAttribute('aria-label','Bağla');close.onclick=()=>dialog.close();head.append(el('strong',title),close);box.append(head);dialog.append(box);document.body.append(dialog);
 dialog.onclick=e=>{if(e.target===dialog)dialog.close();};dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();return {dialog,box};
}
function receiptButton(event,{admin,topupAction}){
 const label=admin?'Müştərinin çeki':'Ödəniş qəbziniz';
 if(event.receiptAvailable===false)return el('span','Qəbz artıq mövcud deyil','mp-topup-missing mp-chat-order-link');
 if(!event.receiptAvailable)return null;
 const button=el('button','Qəbzə bax →','mp-topup-receipt mp-chat-order-link');button.type='button';
 const pdf=event.receiptMime==='application/pdf';
 button.onclick=async()=>{const {box}=dialogShell(label,'mp-receipt-lightbox'),loading=el('p','Yüklənir…');box.append(loading);try{const url=await receiptFor(event,topupAction,true),media=el(pdf?'iframe':'img');media.title=label;media.referrerPolicy='no-referrer';if(!pdf)media.alt=label;media.src=url;loading.replaceWith(media);media.onerror=()=>media.replaceWith(el('p','Qəbz artıq mövcud deyil'));if(pdf){const link=el('a','PDF qəbzi aç');link.href=url;link.target='_blank';link.rel='noopener noreferrer';link.referrerPolicy='no-referrer';box.append(link);}}catch{loading.textContent='Qəbz artıq mövcud deyil';}};
 return button;
}
function approvalDialog(event,{topupAction,customerName,onDecision}){
 const {dialog,box}=dialogShell(money(event.amount)+' balansa əlavə edilsin?','mp-topup-decision');
 box.append(el('p','Əvvəl pulun kartınıza gəldiyini yoxlayın.'));
 const form=el('form'),error=el('p','','mp-topup-error');
 form.append(el('p','Müştəri · '+customerName),el('p','Balans: '+money(event.currentBalance)+' → '+money(event.currentBalance+event.amount)));
 const buttons=el('div',null,'mp-topup-actions'),back=el('button','Geri'),submit=el('button','Bəli, əlavə et','is-approve');back.type='button';back.onclick=()=>dialog.close();submit.type='submit';buttons.append(back,submit);form.append(error,buttons);box.append(form);
 form.onsubmit=async e=>{e.preventDefault();if(submit.disabled)return;submit.disabled=true;try{await topupAction({action:'approve',id:event.topupId});dialog.close();await onDecision?.();}catch(err){error.textContent=err.message||'Əməliyyat alınmadı.';submit.disabled=false;if(err.status===409){await onDecision?.();dialog.close();}}};
}
function topupCard(event,options){
 const {admin=false,animate=false,wave,topupAction}=options,approved=event.status==='approved',rejected=event.status==='rejected';
 const message=noticeMessage(event,options);if(animate)message.classList.add('mp-topup-arrive');
 const card=el('article',null,'mp-chat-order mp-chat-order-items mp-topup-card'),head=el('div',null,'mp-chat-order-head'),title=el('div'),amount=el('strong',(approved?'+':'')+money(event.amount),approved?'mp-topup-positive':'');
 card.dataset.topupStatus=event.status;
 title.append(el('strong',approved?(admin?'Balans artırıldı':'Balansınız artırıldı'):rejected?'Balans ləğv edildi':admin?'Balans artırma':'Qəbziniz yoxlanılır'),el('time',stamp(event.changedAt||event.at)));
 head.append(noticeIcon(approved?'completed':rejected?'cancelled':'reviewing',animate,wave),title,amount);card.append(head);
 const body=el('div',null,'mp-chat-order-items-body mp-topup-body');
 if(!approved&&!rejected){
  body.append(el('p',admin?'Qəbzi yoxlayıb təsdiqləyin':'Təkrar göndərməyin'));
  if(event.canDecide&&topupAction){
   const actions=el('div',null,'mp-topup-actions'),cancel=el('button','Ləğv et','is-reject'),approve=el('button','Tamamla','is-approve');
   cancel.type=approve.type='button';approve.onclick=()=>approvalDialog(event,options);
   cancel.onclick=()=>{
    const form=el('form',null,'mp-topup-inline'),reason=el('textarea'),error=el('p','','mp-topup-error'),choices=el('div',null,'mp-topup-presets'),buttons=el('div',null,'mp-topup-actions');
    const back=el('button','Geri'),send=el('button','Ləğv et','is-reject');back.type='button';send.type='submit';
    reason.maxLength=1000;reason.setAttribute('aria-label','Səbəb (istəyə görə)');reason.oninput=()=>{for(const b of choices.children)b.setAttribute('aria-pressed',String(b.textContent===reason.value));};
    for(const preset of ['Köçürmə kartımıza gəlməyib','Məbləğ fərqlidir','Çek oxunmur']){const b=el('button',preset);b.type='button';b.onclick=()=>{reason.value=reason.value===preset?'':preset;reason.oninput();};choices.append(b);}reason.oninput();
    back.onclick=()=>{form.replaceWith(actions);options.onEditorClose?.();};
    form.onsubmit=async e=>{e.preventDefault();if(send.disabled)return;send.disabled=back.disabled=reason.readOnly=true;for(const b of choices.children)b.disabled=true;error.textContent='';try{await topupAction({action:'reject',id:event.topupId,reason:reason.value.trim()});}catch(err){if(err.status!==409){error.textContent=err.message||'Əməliyyat alınmadı.';send.disabled=back.disabled=reason.readOnly=false;for(const b of choices.children)b.disabled=false;return;}}form.replaceWith(error);try{await options.onDecision?.();}catch{error.textContent='Kartı yeniləmək alınmadı.';}};
    buttons.append(back,send);form.append(el('strong','Səbəb (istəyə görə)'),el('p','Yazsanız, müştəri görəcək'),choices,reason,error,buttons);actions.replaceWith(form);back.focus();
   };
   actions.append(cancel,approve);body.append(actions);
  }
 }else if(approved){
  if(event.before!=null&&event.after!=null){const balance=el('div',null,'mp-topup-balances');balance.append(el('strong',money(event.before)),el('span','→'),el('strong',money(event.after)));body.append(balance);}
  body.append(el('p',admin?'✓ Tamamladı: '+(event.actor||'Admin'):'✓ Balansınız istifadəyə hazırdır','is-ready'));
 }else{
  if(event.reason?.trim())body.append(el('strong','Səbəb'),el('p',event.reason,'mp-topup-reason'));
  else body.append(el('p',admin?'Səbəb yazılmayıb':'Müraciətiniz ləğv edildi.'));
  if(admin)body.append(el('p','Ləğv etdi: '+(event.actor||'Admin')));
 }
 card.append(body);const receipt=receiptButton(event,options);if(receipt)card.append(receipt);
 message.append(card);return message;
}
// A manual balance change or a refund without a cancelled order: amount and the new balance, no reason and no name.
function balanceCard(event,options){
 const message=noticeMessage(event,options),card=el('article',null,'mp-chat-order mp-balance-card'),head=el('div',null,'mp-chat-order-head'),title=el('div');
 card.dataset.itemNotice=event.kind;
 if(!options.admin)card.classList.add('mp-chat-order-customer');
 title.append(el('strong',orderNoticeTitle(event)),el('span',event.kind==='refund'?money(event.cents)+' balansınıza qaytarıldı':'Yeni balans: '+money(event.after),'mp-balance-after'));
 const icon=noticeIcon(event.cents<0?'removed':'added',options.animate,options.wave);
 head.append(icon,title);card.append(head);message.append(card);return message;
}
// "Not expired yet": one plain sentence from the system. Nobody is named and nothing is asked.
function waitCard(event,options){
 const message=noticeMessage(event,options),card=el('article',event.text,'mp-chat-order mp-wait-card');
 card.dataset.itemNotice='wait';message.append(card);return message;
}
export function orderChatDestination(path,orderCode){
 if(!code.test(orderCode||''))return path;
 const target=new URL(path,location.origin);
 if(target.origin!==location.origin||!['/','/mehsul','/profil'].includes(target.pathname))return path;
 target.searchParams.set('chatOrder',orderCode);if(target.pathname==='/')target.searchParams.set('chatHome','1');return target.pathname+target.search;
}
export function readChatBell(id){
 if(!id)return Promise.resolve(false);
 const body=Array.isArray(id)?{orderMessageIds:id.map(value=>'order:'+value)}:{messageId:'order:'+id};
 return fetch('/api/community/notifications/read',{method:'POST',credentials:'same-origin',keepalive:true,signal:AbortSignal.timeout(10000),headers:{'content-type':'application/json'},body:JSON.stringify(body)}).then(r=>{if(r.ok)document.dispatchEvent(new Event('community-tag-read'));return r.ok;}).catch(()=>false);
}
function noticeMessage(event,{admin=false,reply}){
 const message=el('div',null,'mp-chat-order-message');message.dataset.orderChat=event.id;
 if(admin)message.classList.add('is-staff');
 const sender=el('div','Bildiriş','mp-chat-order-sender'),badge=el('span',null,'mp-chat-order-bell');
 badge.setAttribute('aria-hidden','true');
 badge.innerHTML='<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 5-2 6-2 8h16c0-2-2-3-2-8m-8 11a2 2 0 0 0 4 0"/></svg>';
 message.append(sender,badge);
 if(reply){
  message.classList.add('mp-chat-order-with-reply');
  const button=el('button',null,'mp-chat-order-reply');
  button.type='button';button.title='Cavab ver';
  button.setAttribute('aria-label','Cavab ver: '+orderNoticeQuote(event));
  button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m10 7-5 5 5 5M5 12h9a5 5 0 0 1 5 5v2"/></svg>';
  button.onclick=()=>reply({id:event.id,body:orderNoticeQuote(event),order:true});message.append(button);
 }
 const footer=el('small',null,'mp-chat-order-time');
 footer.append(el('time',new Date(event.changedAt||event.at).toLocaleTimeString('az-AZ',{timeZone:'Asia/Baku',hour:'2-digit',minute:'2-digit'})));
 if(admin){const receipt=el('span','✓✓','mp-chat-order-receipt'+(event.customerRead?' is-read':''));receipt.setAttribute('aria-label',event.customerRead?'Oxundu':'Çatdırıldı');footer.append(receipt);}
 message.append(footer);return message;
}
export function orderChatCard(event,options={}){
 const {admin=false,openOrder,animate=false,wave}=options;
 if(event.kind==='topup')return topupCard(event,options);
 if(event.kind==='info')return orderInfoCard(event,options);
 if(['balance','refund'].includes(event.kind))return balanceCard(event,options);
 if(event.kind==='wait')return waitCard(event,options);
 const paid=event.kind==='paid',cancelled=event.kind==='cancelled';
 const itemNotice=(paid&&(event.lines?.length>1||event.lines?.[0]?.itemIndex!=null))||event.kind==='replacement'||(event.kind==='completed'&&event.progress&&(event.itemIndex!=null||event.lines?.length===1));
 const message=noticeMessage(event,options),card=el('article',null,'mp-chat-order');message.append(card);
 if(admin)card.dataset.orderStage=event.kind;else card.classList.add('mp-chat-order-customer');
 const head=el('div',null,'mp-chat-order-head'),icon=el('span',null,'mp-chat-order-icon');
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','2');path.setAttribute('d',({paid:'M4 6h16v12H4zM4 10h16m-13 4h3',preparing:'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',completed:'m5 12 4 4 10-10',replacement:'M20 7H7l3-3m-3 3 3 3M4 17h13l-3-3m3 3-3 3',cancelled:'m6 6 12 12M18 6 6 18'})[event.kind]);svg.append(path);icon.append(svg);
 if(noticePaths[event.kind]){const replacement=noticeIcon(event.kind,animate,wave);icon.className=replacement.className;icon.dataset.noticeIcon=event.kind;icon.style.cssText=replacement.style.cssText;icon.replaceChildren(...replacement.childNodes);}
 const title=el('div');title.append(el('strong',orderNoticeTitle(event)),el('time',supportDate(event.at)));
 head.append(icon,title);if(event.orderCode)head.append(el('small','№'+event.orderCode));card.append(head);
 if(itemNotice){
  card.classList.add('mp-chat-order-items');
  card.dataset.itemNotice=event.kind;
  const lines=event.lines||[],current=lines.find(line=>line.itemIndex===event.itemIndex);
  const body=el('div',null,'mp-chat-order-items-body'),heading=el('div',null,'mp-chat-order-items-heading');
  const name=current?[current.title,current.plan].filter(Boolean).join(' · '):lines.map(line=>line.title).join(' + ');
  heading.append(el('strong',name||'Məhsul'));
  if(!current&&(paid||lines.length>1))heading.append(el('span',lines.length+' məhsul','mp-chat-order-items-count'));
  body.append(heading);
  if(paid)for(const line of lines){
   body.append(el('div',[line.title,line.plan].filter(Boolean).join(' · ')+(line.quantity>1?' · '+line.quantity+' ədəd':''),'mp-chat-order-item-row'));
  }
  if(event.kind==='replacement')body.append(el('div','Yeni hesab məlumatları sifarişinizdədir · müddət dəyişmir','mp-chat-order-item-row'));
  if(current&&event.progress?.ready===1&&event.progress.total===1&&lines.length===1){
   body.append(el('div','✓ Təhvil verildi · 1/1','mp-chat-order-item-progress is-ready'));
  }else if(current&&event.progress){
   const {ready,total,states}=event.progress;
   const ordered=[current,...lines.filter(line=>line!==current)];
   for(const line of ordered){
    const state=states[line.itemIndex];
    const detail={delivered:'təhvil verildi',earlier:'əvvəl verilib',preparing:'hazırlanır'}[state];
    if(detail)body.append(el('div',(state==='preparing'?'⏳ ':'✓ ')+line.title+' · '+detail,
     'mp-chat-order-item-row'+(state==='preparing'?'':' is-ready')));
   }
   body.append(el('div',(ready===total?'Sifariş tam tamamlandı · ':'')+ready+'/'+total+(ready===total?'':' hazır'),
    'mp-chat-order-item-progress'+(ready===total?' is-ready':'')));
  }
  card.append(body);
 }
 if(admin){
  if(event.kind==='replacement'){
   svg.setAttribute('stroke-width','2.4');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');
   path.setAttribute('d','M20 12a8 8 0 0 1-14 5.3M4 12a8 8 0 0 1 14-5.3M18 3v4h-4M6 21v-4h4');
  }
  const product=el('div',null,'mp-chat-order-compact');product.append(el('strong',event.lines?.[0]?.title||'Məhsul'),el('span',(event.lines?.length||0)+' məhsul'));
  if(!itemNotice)card.append(product,el('p',event.reason||event.lines?.[0]?.plan||'','mp-chat-order-summary'));
  const action=el(openOrder?'button':'a','Sifarişə bax →','mp-chat-order-link');
  if(openOrder){action.type='button';action.onclick=()=>openOrder(event.orderId,action);}
  else{action.href='/admin.html?'+new URLSearchParams({paymentOrder:event.orderCode,orderId:event.orderId})+'#paymentOrders';action.dataset.nativeNavigation='';action.target='_blank';action.rel='noopener';}
  if(event.orderId)card.append(action);
  return message;
 }
 if(!itemNotice){
  const lines=el('ul');for(const x of event.lines){const line=el('li');line.append(el('strong',x.title));if(x.plan)line.append(el('span',x.plan+(x.quantity>1?' · '+x.quantity+' ədəd':'')));lines.append(line);}card.append(lines);
 }
 const total=el('div',null,'mp-chat-order-total');total.append(el('span',paid?'Ödənildi':'Cəmi'),el('strong',(event.amount/100).toFixed(2).replace('.',',')+' '+(event.currency==='AZN'?'₼':event.currency)));if(Number.isSafeInteger(event.amount)&&(!itemNotice||paid))card.append(total);
 if(cancelled&&Number.isSafeInteger(event.refundCents)&&event.refundCents>0){
  const refund=el('div',null,'mp-chat-order-total');refund.append(el('span','Balansınıza qaytarılıb'),el('strong',(event.refundCents/100).toFixed(2).replace('.',',')+' ₼'));card.append(refund);
 }
 if(cancelled&&event.reason)card.append(el('p',event.reason,'mp-chat-order-reason'));
 const href='/profil?tab=sifarislerim'+(event.orderCode?'&order='+encodeURIComponent(event.orderCode):'');
 const link=(text,url)=>{const node=el('a',text);node.href=url;node.dataset.nativeNavigation='';if(admin){node.target='_blank';node.rel='noopener';}else if(event.kind!=='replacement')node.addEventListener('click',()=>readChatBell(event.id));return node;};
 if(paid&&(event.hasTerms||event.warranties?.length)){
  const terms=el('section',null,'mp-chat-order-terms');terms.append(el('strong','Qəbul etdikləriniz'));
  if(event.warranties?.length)terms.append(el('div','Zəmanət: '+event.warranties.join(' · ')));
  if(event.hasTerms){terms.append(el('div','Ödəniş qaydaları və şərtlər qəbul edilib.'));if(!admin)terms.append(link('Tam mətnə bax',href+'&accepted=1'));}
  card.append(terms);
 }
 const adminHref='/admin.html?'+new URLSearchParams({paymentOrder:event.orderCode,orderId:event.orderId})+'#paymentOrders';
 const action=link('Sifarişə bax →',admin?adminHref:href);action.className=itemNotice?'mp-chat-order-link':'mp-chat-order-link mp-chat-order-button';card.append(action);return message;
}

export function orderChatFeed({changed,present,active,account}){
 let items=new Map(),pending=[],nextPage=null,running=false,again=false,generation=0,paused=false,routing=false,holdUntil=0,loaded=false;
 const path='/api/community/order-chat';
 const afterCheckout=()=>location.pathname==='/odenis'||location.pathname.startsWith('/odenis/epoint/')||
  Boolean(document.querySelector('[data-order-chat-success],[data-order-chat-pending]')?.getClientRects().length);
 const focusOrder=()=>{const focus=new URLSearchParams(location.search).get('chatOrder');return code.test(focus||'')?focus:null;};
 const permitted=()=>!paused&&!routing&&active()&&!document.hidden&&!afterCheckout()&&Date.now()>=holdUntil;
 const update=(history=true)=>changed([...items.values()].sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)||Number(a.kind==='completed')-Number(b.kind==='completed')),nextPage,history);
 async function req(url,body){
  const r=await fetch(url,{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(10000),...(body?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{})});
  if(!r.ok)throw Error();return r.json();
 }
 // A card with a form changes in place: answered, delivered or read.
 const newer=event=>{const old=items.get(event.id);return event.kind==='info'&&orderInfoStep(event)>=orderInfoStep(old)&&JSON.stringify(event)!==JSON.stringify(old);};
 async function refresh(page=0){
  if(running||paused||!active()||document.hidden)return;
  running=true;const gen=generation;
  try{
   const focus=focusOrder(),params=new URLSearchParams({page:String(page)});if(focus)params.set('focus',focus);
   const d=await req(path+'?'+params);if(gen!==generation||paused||!active()||(account&&d.accountId!==account()))return;
   if(!page){pending=d.pending||[];if(!items.size)nextPage=d.nextPage;}
   else nextPage=d.nextPage;
   let altered=false;
   for(const event of [...(d.items||[]),...pending])if(!items.has(event.id)||event.at!==items.get(event.id).at&&!pending.includes(event)||newer(event)){items.set(event.id,event);altered=true;}
   if(!page&&permitted()&&location.pathname==='/'&&new URLSearchParams(location.search).get('chatHome')==='1'&&focus&&[...items.values()].some(e=>e.kind==='paid'&&e.orderCode===focus))void playCheckoutSound('order-home',focus);
   if(altered||page||!loaded)update(!loaded||!!page);loaded=true;
   if(!page&&permitted()&&pending.length){
    // Two tabs can see the same candidate; only the server's winning claim
    // has permission to reveal it or play sound.
    for(const candidate of pending){
     if(!permitted())break;
     const {event}=await req(path+'/shown',{id:candidate.id});
     if(gen!==generation||paused||!active())return;
     if(!event)continue;
     items.set(event.id,event);
     if(permitted()){present(event);holdUntil=Date.now()+3500;}
     break;
    }
   }
  }catch{}finally{running=false;if((again||gen!==generation)&&active()&&!paused){again=false;queueMicrotask(()=>refresh());}}
 }
 const wake=()=>void refresh();
 const timer=setInterval(wake,15000);
 window.addEventListener('focus',wake);document.addEventListener('visibilitychange',wake);
 window.addEventListener('mirpanel:route-leave',()=>{routing=true;});
 for(const event of ['mirpanel:route-ready','mirpanel:navigated'])window.addEventListener(event,()=>{routing=false;wake();});
 window.addEventListener('pagehide',()=>paused=true);window.addEventListener('pageshow',()=>{paused=false;routing=false;wake();});
 return {refresh(){if(running)again=true;else wake();},patch(id,changes){const old=items.get(id);if(old&&orderInfoStep({...old,...changes})>orderInfoStep(old)){items.set(id,{...old,...changes});update(false);}},restore(cards,page){items=new Map(cards.map(event=>[event.id,event]));nextPage=page;update();},
  snapshot:()=>({cards:[...items.values()],page:nextPage}),older:()=>{if(nextPage!==null)void refresh(nextPage);},reset(){generation++;items=new Map();pending=[];nextPage=null;holdUntil=0;loaded=false;update();wake();},stop(){paused=true;clearInterval(timer);}};
}
