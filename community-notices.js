// Uses the existing header bell and menu. Never creates another account control.
(()=>{'use strict';if(window.mirpanelCommunityNotices)return;window.mirpanelCommunityNotices=true;let user=null,stopped=false,pending=false,controller,timer;
 const sounds=import('/checkout-sounds.js?v=bell-939-1').catch(()=>null);
 const safeHref=n=>{if(!/^(?:replacement|order|subscription):/.test(String(n.messageId)))return null;try{const link=new URL(n.href,location.origin);return link.origin===location.origin&&link.pathname==='/profil'?link.pathname+link.search:null;}catch{return null;}};
 function badge(n){for(const target of document.querySelectorAll('.browser-bottom-nav [data-browser-nav=group],.account-bell')){target.querySelector('[data-tag-count]')?.remove();if(n>0){const b=document.createElement('b');b.dataset.tagCount='';b.textContent=n>9?'+9':String(n);b.setAttribute('aria-label',n+' oxunmamış bildiriş');target.append(b);}}}
 async function load(){
  if(!user||stopped||pending||document.hidden)return;
  pending=true;const recipient=user;controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),12000);
  try{
   const r=await fetch('/api/community/notifications',{credentials:'same-origin',cache:'no-store',signal:controller.signal});
   if(!r.ok)throw Error();const d=await r.json();if(stopped||recipient!==user)return;
   if(d.loginSound)void sounds.then(s=>{if(recipient===user&&!stopped)return s?.playCheckoutSound('login',d.loginSound);});
   badge(d.unread);
   const box=document.getElementById('accountNotifications');if(!box)return;
   const signature=JSON.stringify([d.items,d.unread]);if(box.dataset.notices===signature&&box.firstChild)return;box.dataset.notices=signature;
   const title=document.createElement('h2');title.textContent='Bildirişlər';
   if(d.unread>0){const count=document.createElement('small');count.className='community-notice-unread';count.textContent=d.unread+' yeni';title.append(count);}
   const nodes=[title];
   if(!d.items.length){const p=document.createElement('p');p.textContent='Hələ bildiriş yoxdur';nodes.push(p);}
   for(const n of d.items){
    const a=document.createElement('a'),href=safeHref(n);a.className='account-row'+(n.readAt?'':' notice-unread');a.href=href||'/qrup?tag='+encodeURIComponent(n.messageId);if(href)a.dataset.readNotice=n.messageId;
    const text=document.createElement('span');text.textContent=n.text;a.append(text);
    if(n.product){const small=document.createElement('small');small.textContent=n.product;a.append(small);}nodes.push(a);
   }
   box.replaceChildren(...nodes);
  }catch{if(recipient===user){const box=document.getElementById('accountNotifications');if(box&&!box.hidden&&!box.firstChild){const p=document.createElement('p');p.textContent='Bildirişlər yüklənmədi. Yenidən cəhd edin.';box.replaceChildren(p);}}}
  finally{clearTimeout(timeout);pending=false;if(recipient!==user&&user)void load();}
 }
 const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('mirpanel-community-notices'):null;
 window.addEventListener('mirpanel:route-ready',()=>{start();void load();});
 window.addEventListener('mirpanel:account',e=>{const next=e.detail?.user_id||null;if(next!==user){controller?.abort();user=next;badge(0);const box=document.getElementById('accountNotifications');if(box){delete box.dataset.notices;box.replaceChildren();}}if(user)void load();});
 document.addEventListener('click',e=>{
  if(e.target.closest('.account-bell'))void load();
  const link=e.target.closest('#accountNotifications a');if(!link)return;
  if(link.dataset.readNotice)void fetch('/api/community/notifications/read',{method:'POST',credentials:'same-origin',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({messageId:link.dataset.readNotice})}).then(r=>{if(r.ok){void load();channel?.postMessage('read');}}).catch(()=>{});
  document.getElementById('accountNotifications').hidden=true;document.querySelector('.account-bell')?.setAttribute('aria-expanded','false');
 });
 document.addEventListener('community-tag-read',()=>{void load();channel?.postMessage('read');});if(channel)channel.onmessage=()=>void load();
 const start=()=>{clearInterval(timer);timer=setInterval(load,7000);};window.addEventListener('mirpanel:notification-refresh',()=>void load());document.addEventListener('visibilitychange',()=>{if(!document.hidden)void load();});window.addEventListener('pagehide',()=>{stopped=true;clearInterval(timer);controller?.abort();});window.addEventListener('pageshow',()=>{stopped=false;start();void load();});start();user=window.mirpanelAccountProfile?.user_id||null;void load();
})();
