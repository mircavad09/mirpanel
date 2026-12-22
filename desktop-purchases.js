const desktop=matchMedia('(min-width:1024px)');
const zone='Asia/Baku';
const clock=new Intl.DateTimeFormat('az-AZ',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const day=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'});
const older=new Intl.DateTimeFormat('az-AZ',{timeZone:zone,day:'numeric',month:'long'});
const node=(tag,cls,value)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(value)el.textContent=value;return el;};
function time(at){
 const age=Math.max(0,Date.now()-at),now=new Date();
 if(age<60000)return 'indic\u0259';
 if(age<3600000)return Math.floor(age/60000)+' d\u0259q \u0259vv\u0259l';
 if(day.format(at)===day.format(now))return clock.format(at);
 if(day.format(at)===day.format(new Date(+now-86400000)))return 'd\u00fcn\u0259n '+clock.format(at);
 return older.format(at);
}
let rows=[],requestedAt=-Infinity,pending,fresh=new Set();
const signature=p=>JSON.stringify([p.name,p.href,p.at]);
function draw(ticker){
 const viewport=ticker.querySelector('.desktop-purchases-window');
 if(viewport.matches(':hover,:focus-within'))return;
 ticker.hidden=!rows.length;
 const track=node('div','desktop-purchases-track');
 for(let copy=0;copy<2;copy++){
  const group=node('div','desktop-purchases-group');
  if(copy)group.setAttribute('aria-hidden','true');
  for(const item of rows){
   if(!/^\/mehsul\/[a-z0-9_-]+$/i.test(item.href))continue;
   const at=new Date(item.at);if(!Number.isFinite(+at))continue;
   const a=node('a','desktop-purchase');a.href=item.href;
   if(copy)a.tabIndex=-1;
   if(fresh.has(signature(item))||Date.now()-at<60000)a.classList.add('new');
   if(item.image){const logo=node('img','desktop-purchase-logo');logo.alt='';logo.src=item.image;logo.width=logo.height=20;logo.loading='lazy';a.append(logo);}
   a.append(node('span','desktop-purchase-name',item.name+' \u00b7 '+item.title),node('time','',time(at)));
   if(a.classList.contains('new'))a.append(node('b','','YEN\u0130'));
   group.append(a);
  }
  track.append(group);
 }
 track.style.setProperty('--purchase-duration',Math.max(18,rows.length*6)+'s');
 viewport.replaceChildren(track);
}
async function refresh(){
 if(!desktop.matches||document.hidden||!document.querySelector('.desktop-purchases')||pending||Date.now()-requestedAt<60000)return;
 requestedAt=Date.now();pending=true;
 try{
  const response=await fetch('/api/community/recent-purchases',{credentials:'omit',signal:AbortSignal.timeout(10000)});
  if(!response.ok)return;
  const data=await response.json();if(!Array.isArray(data.purchases))return;
  const prior=new Set(rows.map(signature));fresh=new Set(prior.size?data.purchases.map(signature).filter(key=>!prior.has(key)):[]);
  rows=data.purchases.slice(0,50);document.querySelectorAll('.desktop-purchases').forEach(draw);
 }catch{}finally{pending=false;}
}
export function mountRecentPurchases(nav){
 if(!desktop.matches)return;
 if(!nav.querySelector('.desktop-purchases')){
  const ticker=node('section','desktop-purchases');ticker.hidden=true;ticker.setAttribute('aria-label','Son al\u0131\u015flar');
  const viewport=node('div','desktop-purchases-window');
  ticker.append(node('strong','','Son al\u0131\u015flar'),viewport);nav.append(ticker);
  viewport.addEventListener('focusin',e=>{if(e.target instanceof HTMLAnchorElement)e.target.scrollIntoView({block:'nearest',inline:'nearest'});});
  viewport.addEventListener('pointerleave',()=>{if(!viewport.contains(document.activeElement))draw(ticker);});
  viewport.addEventListener('focusout',()=>requestAnimationFrame(()=>{if(!viewport.matches(':focus-within,:hover'))draw(ticker);}));
  draw(ticker);
 }
 void refresh();
}
document.addEventListener('visibilitychange',refresh);
setInterval(refresh,60000);
