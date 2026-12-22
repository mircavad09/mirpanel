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
const shortcut={ 'netflix-sexsi':'netflix','netflix-umumi':'netflix','spotify-premium':'spotify','capcut-pro':'capcut','amazon-prime-video':'prime','youtube-premium':'youtube'};
function purchaseIcon(item){
 const slug=item.href.split('/').at(-1),brand=shortcut[slug];
 return brand?['/assets/home-shortcuts/'+brand+'.svg',false]:item.image?['/assets/purchase-icons/'+slug+'.webp',true]:[];
}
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
   const [src,wide]=purchaseIcon(item);
   if(src){const logo=node('img','desktop-purchase-logo'+(wide?' is-wide':''));logo.alt='';logo.src=src;logo.width=wide?50:28;logo.height=28;logo.loading='lazy';logo.addEventListener('error',()=>{if(wide&&!logo.dataset.resized&&/^\/(?:assets|uploads)\//.test(item.image)){logo.dataset.resized='';logo.src='/cdn-cgi/image/width=100,height=56,fit=scale-down,format=auto'+item.image;return;}logo.remove();});a.append(logo);}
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
 if(document.hidden||!(desktop.matches?document.querySelector('.site-header-nav .desktop-purchases'):document.querySelector('#homePageView .home-mobile-purchases'))||pending||Date.now()-requestedAt<60000)return;
 requestedAt=Date.now();pending=true;
 try{
  const response=await fetch('/api/community/recent-purchases',{credentials:'omit',signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error('Purchases unavailable');
  const data=await response.json();if(!Array.isArray(data.purchases))throw Error('Invalid purchases');
  const prior=new Set(rows.map(signature));fresh=new Set(prior.size?data.purchases.map(signature).filter(key=>!prior.has(key)):[]);
  rows=data.purchases.slice(0,50);document.querySelectorAll('.desktop-purchases').forEach(draw);
 }catch{rows=[];document.querySelectorAll('.desktop-purchases').forEach(t=>{t.hidden=true;});}finally{pending=false;}
}
export function mountRecentPurchases(nav){
 const hero=document.querySelector('#homePageView #homeHero');
 const host=desktop.matches?nav:hero?.parentElement;
 if(!host)return;
 const mobile=!desktop.matches;
 if(!host.querySelector(mobile?'.home-mobile-purchases':'.desktop-purchases')){
  const ticker=node('section','desktop-purchases'+(mobile?' home-mobile-purchases':''));ticker.hidden=true;ticker.setAttribute('aria-label','Son al\u0131\u015flar');
  const viewport=node('div','desktop-purchases-window');
  ticker.append(node('strong','','Son al\u0131\u015flar'),viewport);
  if(mobile)host.prepend(ticker);else host.append(ticker);
  if(mobile)viewport.addEventListener('pointerdown',()=>viewport.classList.add('user-scroll'),{passive:true});
  viewport.addEventListener('focusin',e=>{if(e.target instanceof HTMLAnchorElement)e.target.scrollIntoView({block:'nearest',inline:'nearest'});});
  viewport.addEventListener('pointerleave',()=>{if(!viewport.contains(document.activeElement))draw(ticker);});
  viewport.addEventListener('focusout',()=>requestAnimationFrame(()=>{if(!viewport.matches(':focus-within,:hover'))draw(ticker);}));
  draw(ticker);
 }
 void refresh();
}
document.addEventListener('visibilitychange',refresh);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)mountHighlights();});
setInterval(refresh,60000);
export function mountHighlights(){
 const hero=document.getElementById('homeHero');if(document.hidden||!hero)return;
 let root=hero.querySelector('.desktop-home-highlights');
 if(!root){root=node('aside','desktop-home-highlights');root.hidden=true;hero.append(root);}
 const uid=window.mirpanelAccountProfile?.user_id||window.mirpanelAccountProfile?.id||'guest';
 if(root.dataset.pending===uid||root.dataset.owner===uid||root.dataset.attempt===uid&&Date.now()-Number(root.dataset.at)<60000)return;
 root.dataset.attempt=uid;root.dataset.at=Date.now();
 if(root.dataset.owner&&root.dataset.owner!==uid){root.replaceChildren();root.hidden=true;}
 root.dataset.pending=uid;
 void (async()=>{
  try{
   const response=await fetch('/api/community/storefront-highlights',{credentials:'same-origin',signal:AbortSignal.timeout(10000)});
   if(!response.ok||root.dataset.pending!==uid||!root.isConnected)return;
   const data=await response.json();
   if(root.dataset.pending!==uid||!root.isConnected)return;
   const money=value=>value.toFixed(2).replace('.',',')+' \u20bc';
   const tiles=[];
   for(const [key,value,label] of [
    ['featured',data.featured,'H\u0259ft\u0259nin se\u00e7imi'],
    ['repeat',data.repeat,data.repeat?.times?'Yenid\u0259n al':'\u018fn \u00e7ox al\u0131nan']
   ]){
    if(!value||!/^\/mehsul\/[a-z0-9_-]+$/i.test(value.href)||!Number.isFinite(value.price))continue;
    const tile=node('a','desktop-home-highlight '+key);tile.href=value.href;
    const copy=node('div','desktop-highlight-copy');copy.append(node('b','desktop-highlight-label',label),node('h2','',value.title));
    if(value.times)copy.append(node('small','',value.times+' d\u0259f\u0259 alm\u0131s\u0131n\u0131z'));
    const price=node('div','desktop-highlight-price');price.append(node('strong','',money(value.price)));
    if(value.oldPrice>value.price)price.append(node('s','',money(value.oldPrice)),node('b','','\u2212'+Math.round(100*(1-value.price/value.oldPrice))+'%'));
    copy.append(price);tile.append(copy);
    if(value.image){const image=node('img','');image.src=value.image;image.alt='';image.decoding='async';tile.append(image);}
    const arrow=node('span','desktop-highlight-arrow');arrow.setAttribute('aria-hidden','true');arrow.innerHTML='<svg viewBox="0 0 24 24"><path d="M7 17 17 7M7 7h10v10"/></svg>';tile.append(arrow);
    tiles.push(tile);
   }
   root.replaceChildren(...tiles);root.hidden=!tiles.length;root.dataset.owner=uid;
  }catch{}finally{if(root.dataset.pending===uid)delete root.dataset.pending;}
 })();
}
