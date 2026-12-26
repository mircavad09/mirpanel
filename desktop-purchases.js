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
export function supportIsOnline(now=new Date()){
 return Number(clock.formatToParts(now).find(part=>part.type==='hour')?.value)>=10;
}

document.addEventListener('click',event=>{
 if(!event.target.closest('.home-support-tile'))return;
 const open=()=>{const toggle=document.getElementById('aiSupportToggle');if(toggle?.getAttribute('aria-expanded')!=='true')toggle?.click();};
 if(document.getElementById('aiSupportToggle'))open();
 else document.querySelector('script[data-support-loader]')?.addEventListener('load',open,{once:true});
});
let lastHomeScroll=0;
window.addEventListener('scroll',()=>{
 const top=Math.max(0,window.scrollY);
 if(document.body.classList.contains('home-page')&&top!==lastHomeScroll){
  document.body.classList.toggle('home-support-scroll-down',top>lastHomeScroll&&top>48);
 }
 lastHomeScroll=top;
},{passive:true});

function updateSupportHours(root=document.querySelector('#homeHero .desktop-home-highlights')){
 if(!root || document.hidden)return;
 const status=root.querySelector('.home-support-state'),online=supportIsOnline();
 const message=online?'Operator onlayndır':'10:00-da qayıdır';
 if(status.textContent!==message)status.textContent=message;
 status.classList.toggle('is-online',online);
}
setInterval(()=>updateSupportHours(),15000);

const highlightData=new WeakMap();
function paintRepeat(root){
 const value=highlightData.get(root),figures=window.MirpanelInventory?.storefrontFigures?.();
 let selected=value;
 if(value&&!value.times){
  const original=figures?.find(product=>product.href===value.href);
  if(!original?.available)selected=figures?.filter(product=>product.available&&product.count>0&&product.price>0&&Number.isFinite(product.price))
    .sort((a,b)=>b.count-a.count||a.href.localeCompare(b.href))[0];
 }
 const soldOut=Boolean(selected?.times&&figures?.find(product=>product.href===selected.href)?.soldOut);
 const signature=selected?JSON.stringify([selected.href,selected.title,selected.price,selected.times,soldOut]):'';
 const old=root.querySelector('.repeat');
 if(old?.dataset.signature===signature)return;
 old?.remove();
 if(!selected)return;
 const tile=node('a','desktop-home-highlight repeat');
 tile.href=selected.href;
 tile.dataset.signature=signature;
 const capcut=selected.href==='/mehsul/capcut-pro';
 tile.classList.toggle('is-capcut',capcut);
 const copy=node('div','desktop-highlight-copy');
 copy.append(node('b','desktop-highlight-label',selected.times?'Yenidən al':'Ən çox alınan'),node('h2','home-highlight-title',selected.title));
 if(selected.times)copy.append(node('small','',selected.times+' dəfə almısınız'));
 if(soldOut)copy.append(node('strong','home-highlight-sold-out','Tükənib'));
 const price=node('div','desktop-highlight-price');
 price.append(node('strong','',selected.price.toFixed(2).replace('.',',')+' ₼'));
 copy.append(price);tile.append(copy);
 if(capcut||selected.image){
  const art=node('span','home-repeat-art'),image=node('img','');
  image.src=capcut?'/assets/home-shortcuts/capcut-highlight.png':selected.image;
  image.alt='';image.decoding='async';art.append(image);tile.append(art);
 }
 const arrow=node('span','desktop-highlight-arrow');arrow.setAttribute('aria-hidden','true');
 arrow.innerHTML='<svg viewBox="0 0 24 24"><path d="M7 17 17 7M7 7h10v10"/></svg>';tile.append(arrow);
 root.append(tile);
}
window.addEventListener('mirpanel:storefront-figures',()=>{
 const root=document.querySelector('#homeHero .desktop-home-highlights');
 if(root)paintRepeat(root);
});

export function mountHighlights(){
 const root=document.querySelector('#homeHero .desktop-home-highlights');
 if(document.hidden||!root)return;
 updateSupportHours(root);
 const currentUser=()=>window.mirpanelAccountProfile?.user_id||window.mirpanelAccountProfile?.id||'guest';
 const uid=currentUser();
 if(root.dataset.owner!==uid){highlightData.delete(root);root.querySelector('.desktop-home-highlight.repeat')?.remove();}
 if(root.dataset.pending===uid||root.dataset.owner===uid||root.dataset.attempt===uid&&Date.now()-Number(root.dataset.at)<60000)return;
 root.dataset.attempt=uid;root.dataset.at=Date.now();root.dataset.pending=uid;
 void (async()=>{
  try{
   const response=await fetch('/api/community/storefront-highlights',{credentials:'same-origin',signal:AbortSignal.timeout(10000)});
   if(!response.ok)return;
   const {repeat:value}=await response.json();
   if(root.dataset.pending!==uid||currentUser()!==uid||!root.isConnected)return;
   root.dataset.owner=uid;
   if(!value||!/^\/mehsul\/[a-z0-9_-]+$/i.test(value.href)||!Number.isFinite(value.price))return;
   highlightData.set(root,value);
   paintRepeat(root);
  }catch{}finally{if(root.dataset.pending===uid)delete root.dataset.pending;}
 })();
}
