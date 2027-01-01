// No fetch cache. Show no message text; verify current cookie ownership first.
self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
const openDb=()=>new Promise((resolve,reject)=>{const r=indexedDB.open('mirpanel-support-push',1);r.onupgradeneeded=()=>r.result.createObjectStore('shown');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
async function once(id){const db=await openDb();return new Promise(resolve=>{const t=db.transaction('shown','readwrite');t.objectStore('shown').add(true,id);t.oncomplete=()=>resolve(true);t.onabort=()=>resolve(false);});}
// The push carries only an id; the signed-in account of this browser decides whether anything is shown.
const orderCode=value=>/^[A-Za-z0-9-]{1,40}$/.test(value||'');
async function showOrder(d){
 if(!/^[a-f0-9-]{36}$/i.test(d.id||''))return;let v;
 try{const r=await fetch('/api/community/profile-push/check?event='+d.id,{credentials:'include',cache:'no-store'});if(!r.ok)return;v=await r.json();if(!v.allowed||!orderCode(v.order)||!await once(d.id))return;}catch{return;}
 await self.registration.showNotification(typeof v.title==='string'&&v.title?v.title.slice(0,120):'MirPanel',{body:v.text,icon:'/assets/logo.png',tag:'mirpanel-order-'+d.id,renotify:false,data:{order:v.order,card:v.card,subscription:v.subscription}});
}
self.addEventListener('push',event=>event.waitUntil((async()=>{let d;try{d=event.data.json();}catch{return;}if(d?.kind==='order')return showOrder(d);if(!/^[a-f0-9-]{36}$/i.test(d?.id||'')||!/^[a-f0-9-]{36}$/i.test(d?.thread||''))return;
 try{const r=await fetch('/api/community/support/push/check?id='+d.thread+'&event='+d.id,{credentials:'include',cache:'no-store'});if(!r.ok||!(await r.json()).allowed||!await once(d.id))return;}catch{return;}
 await self.registration.showNotification('MirPanel canlı dəstək',{body:'MirPanel dəstəyi sizə cavab verdi',icon:'/assets/logo.png',tag:'mirpanel-support-'+d.id,renotify:false,data:{thread:d.thread}});
})()));
self.addEventListener('notificationclick',e=>{e.notification.close();const {thread:id,order,card,subscription}=e.notification.data||{},path=/^[a-f0-9-]{36}$/i.test(subscription||'')?'/profil?tab=abuneliklerim&subscription='+subscription:/^[a-f0-9-]{36}$/i.test(card||'')?'/?chatCard='+card:orderCode(order)?'/profil?tab=sifarislerim&order='+order:/^[a-f0-9-]{36}$/i.test(id||'')?'/?support='+id:null;if(!path)return;e.waitUntil((async()=>{const url=self.location.origin+path,windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});for(const c of windows)if(new URL(c.url).origin===self.location.origin){await c.navigate(url);await c.focus();return;}await self.clients.openWindow(url);})());});
