// Uses the existing header bell and menu. Never creates another account control.
(()=>{'use strict';if(window.mirpanelCommunityNotices)return;window.mirpanelCommunityNotices=true;let user=null,stopped=false,pending=false,controller,timer;
 const sounds=import('/checkout-sounds.js?v=bell-939-1').catch(()=>null);
 const cartModule=import('/bell-cart.js?v=1').catch(()=>null);
 const art={cart:'M3 4h2l2 11h12l2-7H6m3 12h.01m8 0h.01',payment:'M3 5h18v14H3zM3 10h18m-14 5h4',preparing:'M6 3h12M6 21h12M7 3v4c0 2 5 5 5 5s5-3 5-5V3M7 21v-4c0-2 5-5 5-5s5 3 5 5v4',completed:'m5 12 4 4L19 6',cancelled:'m6 6 12 12M18 6 6 18',subscription:'M4 6h16v15H4zM8 3v6m8-6v6M4 11h16',expired:'M20 8a8 8 0 1 0 0 8m0-13v5h-5',product:'m12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5Z',announcement:'M4 9v6h5l10 4V5L9 9zm5 6 2 5',arrow:'m9 6 6 6-6 6'};
 const svg=kind=>{const ns='http://www.w3.org/2000/svg',s=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');p.setAttribute('d',art[kind]||art.announcement);s.append(p);return s;};
 const formatTime=new Intl.DateTimeFormat('az-AZ',{timeZone:'Asia/Baku',dateStyle:'short',timeStyle:'short'});
 let last=null,news=[],newsFetched=0,checkingCart=null,cartCheckedAt=0;
 function refreshCartPayment(cart,rows,recipient){
  if(!cart||!rows.length||checkingCart||Date.now()-cartCheckedAt<10000)return;
  const fingerprint=cart.cartIdentity(rows);let ref;
  try{for(const key of ['mirpanel.cart.checkout.v1','mirpanel.cart.token-checkout.v1']){
   const pending=JSON.parse(localStorage.getItem(key)||'null');if(pending?.cartFingerprint===fingerprint&&/^[a-f0-9-]{36}$/i.test(pending.id||'')){ref=pending.id;break;}
  }}catch{}
  if(!ref)return;cartCheckedAt=Date.now();
  checkingCart=fetch('/api/payments/shop/checkout?id='+encodeURIComponent(ref),{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(7000)})
   .then(r=>r.ok?r.json():null).then(result=>{if(user===recipient&&result?.id===ref&&result.paymentConfirmed===true&&cart.paidCartReminder(fingerprint,window.MirpanelCart?.read()||[],localStorage))void paint();})
   .catch(()=>{}).finally(()=>checkingCart=null);
 }
 function readNews(){try{return JSON.parse(localStorage.getItem('mirpanel.news.read:'+user)||'[]');}catch{return [];}}
 function markNews(id){try{localStorage.setItem('mirpanel.news.read:'+user,JSON.stringify([...new Set([...readNews(),id])].slice(-80)));}catch{}paint();}
 function newsLink(n){if(n.kind==='announcement'&&n.href==='/#mirpanel-announcement')return n.href;if(n.kind==='product'&&/^\/mehsul\/[a-z0-9-]+$/.test(n.href))return n.href;return null;}
 // Pictures of this site only; a missing file falls back to the line icon.
 function pictureUrl(src){if(!src)return null;try{const u=new URL(src,location.origin+'/');return u.origin===location.origin?u.href:null;}catch{return null;}}
 function makeRow(n,href,readId){
  const a=document.createElement('a'),body=document.createElement('span'),heading=document.createElement('strong'),icon=document.createElement('span'),arrow=document.createElement('span');a.className='account-row bell-row'+(n.unread?' notice-unread':'');a.href=href;
  if(readId)a.dataset.readNotice=readId;if(n.newsId)a.dataset.newsId=n.newsId;
  icon.className='bell-row-icon';icon.dataset.kind=n.kind||'announcement';icon.append(svg(n.kind));
  const picture=pictureUrl(n.image);if(picture){const img=document.createElement('img');img.src=picture;img.alt='';img.width=img.height=34;img.decoding='async';img.onerror=()=>{icon.classList.remove('has-picture');icon.replaceChildren(svg(n.kind));};icon.classList.add('has-picture');icon.replaceChildren(img);}heading.textContent=n.text;body.append(heading);
  const detail=[n.product,!n.image&&n.createdAt&&Number.isFinite(Date.parse(n.createdAt))?formatTime.format(new Date(n.createdAt)):''].filter(Boolean).join(' · ');
  if(detail){const sub=document.createElement('small');sub.textContent=detail;body.append(sub);}
  arrow.className='bell-row-arrow';arrow.append(svg('arrow'));a.append(icon,body,arrow);return a;
 }
 async function paint(){
  const recipient=user,d=last;if(!d||!recipient||stopped)return;const cart=await cartModule;if(recipient!==user)return;
  const rows=window.MirpanelCart?.read()||[],reminder=cart?.cartReminder(rows,localStorage);
  if(reminder)refreshCartPayment(cart,rows,recipient);
  const reads=new Set(readNews()),entries=news.filter(n=>newsLink(n)),unread=d.unread+entries.filter(n=>!reads.has(n.id)).length;
  badge(unread);const box=document.getElementById('accountNotifications');if(!box)return;
  const signature=JSON.stringify([d.items,unread,reminder,entries,[...reads]]);if(box.dataset.notices===signature&&box.firstChild)return;box.dataset.notices=signature;
  const title=document.createElement('h2');title.textContent='Bildirişlər';
  if(unread>0){const count=document.createElement('small');count.className='community-notice-unread';count.textContent=unread+' yeni';title.append(count);}
  const section=(label,children,empty)=>{const s=document.createElement('section'),h=document.createElement('h3');h.textContent=label;s.append(h,...children);if(!children.length){const p=document.createElement('p');p.textContent=empty;s.append(p);}return s;};
  const personal=d.items.map(n=>makeRow({...n,unread:!n.readAt},safeHref(n)||'/qrup?tag='+encodeURIComponent(n.messageId),safeHref(n)?n.messageId:null));
  if(reminder)personal.unshift(makeRow(reminder,reminder.href));
  const updates=entries.map(n=>makeRow({...n,newsId:n.id,unread:!reads.has(n.id),product:n.detail},newsLink(n)));
  const footer=document.createElement('a');footer.href='/profil?tab=sifarislerim';footer.className='bell-orders';footer.textContent='Bütün sifarişlərim';footer.append(svg('arrow'));
  box.replaceChildren(title,section('Sənin üçün',personal,'Hələ bildiriş yoxdur'),section('Yeniliklər',updates,'Hələ yenilik yoxdur'),footer);
 }
 const safeHref=n=>{if(!/^(?:replacement|order|subscription):/.test(String(n.messageId)))return null;try{const link=new URL(n.href,location.origin);return link.origin===location.origin&&link.pathname==='/profil'?link.pathname+link.search:null;}catch{return null;}};
 function badge(n){for(const target of document.querySelectorAll('.browser-bottom-nav [data-browser-nav=group],.account-bell')){target.querySelector('[data-tag-count]')?.remove();if(n>0){const b=document.createElement('b');b.dataset.tagCount='';b.textContent=n>9?'+9':String(n);b.setAttribute('aria-label',n+' oxunmamış bildiriş');target.append(b);}}}
 async function load(){
  if(!user||stopped||pending||document.hidden)return;
  pending=true;const recipient=user;controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),12000);
  try{
   const r=await fetch('/api/community/notifications',{credentials:'same-origin',cache:'no-store',signal:controller.signal});
   if(!r.ok)throw Error();const d=await r.json();if(stopped||recipient!==user)return;
   if(d.loginSound)void sounds.then(s=>{if(recipient===user&&!stopped)return s?.playCheckoutSound('login',d.loginSound);});
   last=d;void paint();
   if(Date.now()-newsFetched>60000){newsFetched=Date.now();void fetch('/publication-news.json',{signal:AbortSignal.timeout(6000)}).then(r=>r.ok?r.json():null).then(rows=>{if(Array.isArray(rows)){news=rows;void paint();}}).catch(()=>{});}
  }catch{if(recipient===user){const box=document.getElementById('accountNotifications');if(box&&!box.hidden&&!box.firstChild){const p=document.createElement('p');p.textContent='Bildirişlər yüklənmədi. Yenidən cəhd edin.';box.replaceChildren(p);}}}
  finally{clearTimeout(timeout);pending=false;if(recipient!==user&&user)void load();}
 }
 const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('mirpanel-community-notices'):null;
 window.addEventListener('mirpanel:route-ready',()=>{start();void load();});
 window.addEventListener('mirpanel:account',e=>{const next=e.detail?.user_id||null;if(next!==user){controller?.abort();user=next;last=null;badge(0);const box=document.getElementById('accountNotifications');if(box){delete box.dataset.notices;box.replaceChildren();}}if(user)void load();});
 document.addEventListener('click',e=>{
  if(e.target.closest('.account-bell'))void load();
  const link=e.target.closest('#accountNotifications a');if(!link)return;
  if(link.dataset.newsId)markNews(link.dataset.newsId);
  if(link.dataset.readNotice)void fetch('/api/community/notifications/read',{method:'POST',credentials:'same-origin',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({messageId:link.dataset.readNotice})}).then(r=>{if(r.ok){void load();channel?.postMessage('read');}}).catch(()=>{});
  document.getElementById('accountNotifications').hidden=true;document.querySelector('.account-bell')?.setAttribute('aria-expanded','false');
 });
 document.addEventListener('community-tag-read',()=>{void load();channel?.postMessage('read');});if(channel)channel.onmessage=()=>void load();
 window.addEventListener('mirpanel:cart',()=>void paint());
 window.addEventListener('storage',e=>{if(e.key==='mirpanel.cart.v1'||e.key==='mirpanel.bell-cart.v1'||e.key?.startsWith('mirpanel.news.read:'))void paint();});
 const start=()=>{clearInterval(timer);timer=setInterval(load,7000);};window.addEventListener('mirpanel:notification-refresh',()=>void load());document.addEventListener('visibilitychange',()=>{if(!document.hidden)void load();});window.addEventListener('pagehide',()=>{stopped=true;clearInterval(timer);controller?.abort();});window.addEventListener('pageshow',()=>{stopped=false;start();void load();});start();user=window.mirpanelAccountProfile?.user_id||null;void load();
})();
