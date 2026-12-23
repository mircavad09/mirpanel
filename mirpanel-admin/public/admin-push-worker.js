/* This worker never caches authenticated admin pages or API responses. */
const validId=id=>typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id);
const panelPath=panel=>panel==='admin'?'/admin.html':panel==='team'?'/team':null;
const windows=()=>self.clients.matchAll({type:'window',includeUncontrolled:true});
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('push',event=>event.waitUntil((async()=>{
 let data;try{data=event.data.json();}catch{return;}
 if(!validId(data?.id)||typeof data.title!=='string'||typeof data.body!=='string')return;
 const support=data.kind==='support',test=data.kind==='test',topup=!data.kind||data.kind==='topup';
 if(support&&(!validId(data.threadId)||!panelPath(data.panel))||!support&&!test&&!topup)return;
 // A valid push is always visible. Eligibility, expiry and deduplication belong on the sender.
 await self.registration.showNotification(data.title,{
  body:data.body,tag:support?'mirpanel-support-'+data.threadId:'mirpanel-'+(test?'test-':'topup-')+data.id,renotify:false,
  data:support?{supportThread:data.threadId,panel:data.panel}:topup?{topup:data.id}:{},icon:'/push-icon-192.png'
 });
 if(topup)for(const client of await windows())client.postMessage({type:'mirpanel-topup',id:data.id});
})()));
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 const {topup:id,supportThread,panel}=event.notification.data||{};
 if(validId(supportThread)&&panelPath(panel)){
  event.waitUntil((async()=>{
   const url=new URL(panelPath(panel),self.location.origin);
   url.searchParams.set('supportThread',supportThread);
   url.hash='canli-destek';
   const client=(await windows()).find(c=>{const current=new URL(c.url);return current.origin===url.origin&&current.pathname===url.pathname;});
   if(client){
    client.postMessage({type:'mirpanel-support-open',supportThread});
    await client.focus();
   }else await self.clients.openWindow(url.href);
  })());
  return;
 }
 if(!validId(id))return;
 event.waitUntil((async()=>{
  const url=new URL('/admin.html?topup='+id+'&topupAction=approve',self.location.origin).href;
  const clients=await windows();
  const admin=clients.find(c=>new URL(c.url).pathname==='/admin.html');
  if(admin){await admin.navigate(url);await admin.focus().catch(()=>{});}
  else await self.clients.openWindow(url);
 })());
});
