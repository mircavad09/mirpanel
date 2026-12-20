import {playCheckoutSound} from '/checkout-sounds.js?v=bell-939-1';
import {orderNoticeTitle,orderNoticeQuote} from './order-notice-title.js?v=item-notices-1';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const code=/^[A-Za-z0-9-]{1,40}$/;
const bDate=new Intl.DateTimeFormat('az-AZ',{timeZone:'Asia/Baku',dateStyle:'short',timeStyle:'short'});
export function orderChatDestination(path,orderCode){
 if(!code.test(orderCode||''))return path;
 const target=new URL(path,location.origin);
 if(target.origin!==location.origin||!['/','/mehsul','/profil'].includes(target.pathname))return path;
 target.searchParams.set('chatOrder',orderCode);if(target.pathname==='/')target.searchParams.set('chatHome','1');return target.pathname+target.search;
}
export function readChatBell(id){
 if(!id)return;
 void fetch('/api/community/notifications/read',{method:'POST',credentials:'same-origin',keepalive:true,headers:{'content-type':'application/json'},body:JSON.stringify({messageId:'order:'+id})}).then(r=>{if(r.ok)document.dispatchEvent(new Event('community-tag-read'));}).catch(()=>{});
}
export function orderChatCard(event,{admin=false,reply,openOrder}={}){
 const paid=event.kind==='paid',cancelled=event.kind==='cancelled';
 const itemNotice=(paid&&(event.lines?.length>1||event.lines?.[0]?.itemIndex!=null))||event.kind==='replacement'||(event.kind==='completed'&&event.progress&&event.itemIndex!=null);
 const message=el('div',null,'mp-chat-order-message');message.dataset.orderChat=event.id;
 const card=el('article',null,'mp-chat-order');
 if(admin)card.dataset.orderStage=event.kind;else card.classList.add('mp-chat-order-customer');
 const sender=el('div','Bildiriş','mp-chat-order-sender'),badge=el('span',null,'mp-chat-order-bell');
 badge.setAttribute('aria-hidden','true');
 badge.innerHTML='<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 5-2 6-2 8h16c0-2-2-3-2-8m-8 11a2 2 0 0 0 4 0"/></svg>';
 message.append(sender,badge,card);
 if(reply&&event.kind!=='replacement'){
  message.classList.add('mp-chat-order-with-reply');
  const button=el('button',null,'mp-chat-order-reply');
  button.type='button';button.title='Cavab ver';
  button.setAttribute('aria-label','Cavab ver: '+orderNoticeQuote(event));
  button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m10 7-5 5 5 5M5 12h9a5 5 0 0 1 5 5v2"/></svg>';
  button.onclick=()=>reply({id:event.id,body:orderNoticeQuote(event),order:true});message.append(button);
 }
 const head=el('div',null,'mp-chat-order-head'),icon=el('span',null,'mp-chat-order-icon');
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','2');path.setAttribute('d',({paid:'M4 6h16v12H4zM4 10h16m-13 4h3',preparing:'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',completed:'m5 12 4 4 10-10',replacement:'M20 7H7l3-3m-3 3 3 3M4 17h13l-3-3m3 3-3 3',cancelled:'m6 6 12 12M18 6 6 18'})[event.kind]);svg.append(path);icon.append(svg);
 const title=el('div');title.append(el('strong',orderNoticeTitle(event)),el('time',bDate.format(new Date(event.at))));
 head.append(icon,title,el('small','№'+event.orderCode));card.append(head);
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
  if(current&&event.progress){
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
  card.append(action);
  const receipt=el('span','✓✓','mp-chat-order-receipt'+(event.customerRead?' is-read':''));
  receipt.setAttribute('aria-label',event.customerRead?'Oxundu':'Çatdırıldı');
  const footer=el('small',null,'mp-chat-order-time');footer.append(new Date(event.at).toLocaleTimeString('az-AZ',{timeZone:'Asia/Baku',hour:'2-digit',minute:'2-digit'}),' ',receipt);message.append(footer);
  return message;
 }
 if(!itemNotice){
  const lines=el('ul');for(const x of event.lines){const line=el('li');line.append(el('strong',x.title));if(x.plan)line.append(el('span',x.plan+(x.quantity>1?' · '+x.quantity+' ədəd':'')));lines.append(line);}card.append(lines);
 }
 const total=el('div',null,'mp-chat-order-total');total.append(el('span',paid?'Ödənildi':'Cəmi'),el('strong',(event.amount/100).toFixed(2).replace('.',',')+' '+(event.currency==='AZN'?'₼':event.currency)));if(Number.isSafeInteger(event.amount)&&(!itemNotice||paid))card.append(total);
 if(cancelled&&event.reason)card.append(el('p',event.reason,'mp-chat-order-reason'));
 const href='/profil?tab=sifarislerim&order='+encodeURIComponent(event.orderCode);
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
 let items=new Map(),pending=[],nextPage=null,running=false,generation=0,paused=false,routing=false,holdUntil=0;
 const path='/api/community/order-chat';
 const afterCheckout=()=>location.pathname==='/odenis'||location.pathname.startsWith('/odenis/epoint/')||
  Boolean(document.querySelector('[data-order-chat-success],[data-order-chat-pending]')?.getClientRects().length);
 const focusOrder=()=>{const focus=new URLSearchParams(location.search).get('chatOrder');return code.test(focus||'')?focus:null;};
 const permitted=()=>!paused&&!routing&&active()&&!document.hidden&&!afterCheckout()&&Date.now()>=holdUntil;
 const update=()=>changed([...items.values()].sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)||Number(a.kind==='completed')-Number(b.kind==='completed')),nextPage);
 async function req(url,body){
  const r=await fetch(url,{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(10000),...(body?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{})});
  if(!r.ok)throw Error();return r.json();
 }
 async function refresh(page=0){
  if(running||paused||!active()||document.hidden)return;
  running=true;const gen=generation;
  try{
   const focus=focusOrder(),params=new URLSearchParams({page:String(page)});if(focus)params.set('focus',focus);
   const d=await req(path+'?'+params);if(gen!==generation||paused||!active()||(account&&d.accountId!==account()))return;
   if(!page){pending=d.pending||[];if(!items.size)nextPage=d.nextPage;}
   else nextPage=d.nextPage;
   let altered=false;
   for(const event of [...(d.items||[]),...pending])if(!items.has(event.id)){items.set(event.id,event);altered=true;}
   if(!page&&permitted()&&location.pathname==='/'&&new URLSearchParams(location.search).get('chatHome')==='1'&&focus&&[...items.values()].some(e=>e.kind==='paid'&&e.orderCode===focus))void playCheckoutSound('order-home',focus);
   if(altered||page)update();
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
  }catch{}finally{running=false;if(gen!==generation&&active()&&!paused)queueMicrotask(()=>refresh());}
 }
 const wake=()=>void refresh();
 const timer=setInterval(wake,5000);
 window.addEventListener('focus',wake);document.addEventListener('visibilitychange',wake);
 window.addEventListener('mirpanel:route-leave',()=>{routing=true;});
 for(const event of ['mirpanel:route-ready','mirpanel:navigated'])window.addEventListener(event,()=>{routing=false;wake();});
 window.addEventListener('pagehide',()=>paused=true);window.addEventListener('pageshow',()=>{paused=false;routing=false;wake();});
 return {refresh:wake,restore(cards,page){items=new Map(cards.map(event=>[event.id,event]));nextPage=page;update();},
  snapshot:()=>({cards:[...items.values()],page:nextPage}),older:()=>{if(nextPage!==null)void refresh(nextPage);},reset(){generation++;items=new Map();pending=[];nextPage=null;holdUntil=0;update();wake();},stop(){paused=true;clearInterval(timer);}};
}
