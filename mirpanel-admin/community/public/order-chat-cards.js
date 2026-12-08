const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const code=/^[A-Za-z0-9-]{1,40}$/;
const bDate=new Intl.DateTimeFormat('az-AZ',{timeZone:'Asia/Baku',dateStyle:'short',timeStyle:'short'});
export function orderChatDestination(path,orderCode){
 if(!code.test(orderCode||''))return path;
 const target=new URL(path,location.origin);
 if(target.origin!==location.origin||!['/','/mehsul','/profil'].includes(target.pathname))return path;
 target.searchParams.set('chatOrder',orderCode);return target.pathname+target.search;
}
export function orderChatCard(event){
 const paid=event.kind==='paid',card=el('article',null,'mp-chat-order');card.dataset.orderChat=event.id;
 const head=el('div',null,'mp-chat-order-head'),icon=el('span',null,'mp-chat-order-icon');
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','2');path.setAttribute('d',paid?'M4 6h16v12H4zM4 10h16m-13 4h3':'m5 12 4 4 10-10');svg.append(path);icon.append(svg);
 const title=el('div');title.append(el('strong',paid?'Ödəniş qəbul edildi':'Sifariş tamamlandı'),el('time',bDate.format(new Date(event.at))));
 head.append(icon,title,el('small','№'+event.orderCode));card.append(head);
 const lines=el('ul');for(const x of event.lines){const line=el('li');line.append(el('strong',x.title));if(x.plan)line.append(el('span',x.plan+(x.quantity>1?' · '+x.quantity+' ədəd':'')));lines.append(line);}card.append(lines);
 const total=el('div',null,'mp-chat-order-total');total.append(el('span',paid?'Ödənildi':'Cəmi'),el('strong',(event.amount/100).toFixed(2).replace('.',',')+' '+(event.currency==='AZN'?'₼':event.currency)));card.append(total);
 const href='/profil?tab=sifarislerim&order='+encodeURIComponent(event.orderCode);
 const link=(text,url)=>{const node=el('a',text);node.href=url;node.dataset.nativeNavigation='';return node;};
 if(paid&&(event.hasTerms||event.warranties?.length)){
  const terms=el('section',null,'mp-chat-order-terms');terms.append(el('strong','Qəbul etdikləriniz'));
  if(event.warranties?.length)terms.append(el('div','Zəmanət: '+event.warranties.join(' · ')));
  if(event.hasTerms)terms.append(el('div','Ödəniş qaydaları və şərtlər qəbul edilib.'),link('Tam mətnə bax',href+'&accepted=1'));
  card.append(terms);
 }
 const action=link('Sifarişə bax →',href);action.className='mp-chat-order-link';card.append(action);return card;
}

export function orderChatFeed({changed,present,active}){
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
   const d=await req(path+'?'+params);if(gen!==generation||paused||!active())return;
   if(!page){pending=d.pending||[];if(!items.size)nextPage=d.nextPage;}
   else nextPage=d.nextPage;
   let altered=false;
   for(const event of [...(d.items||[]),...pending])if(!items.has(event.id)){items.set(event.id,event);altered=true;}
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
 return {refresh:wake,older:()=>{if(nextPage!==null)void refresh(nextPage);},reset(){generation++;items=new Map();pending=[];nextPage=null;holdUntil=0;update();wake();},stop(){paused=true;clearInterval(timer);}};
}
