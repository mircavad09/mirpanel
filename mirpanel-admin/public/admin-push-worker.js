/* This worker never caches authenticated admin pages or API responses. */
const validId=id=>typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id);
const panelPath=panel=>panel==='admin'?'/admin.html':panel==='team'?'/team':null;
const windows=()=>self.clients.matchAll({type:'window',includeUncontrolled:true});
async function noticeIcon(value){
 const fallback='/push-icon-192.png';
 if(typeof value!=='string'||value===fallback)return fallback;
 try{
  const url=new URL(value,self.location.origin);
  if(url.origin!==self.location.origin||url.username||url.password||url.hash||
    !['/api/admin/community/support/avatar','/api/team/panel/admin/community/support/avatar'].includes(url.pathname)||
    !validId(url.searchParams.get('id')))return fallback;
  const r=await fetch(url.href,{credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(1500)});
  await r.body?.cancel();
  if(r.ok&&r.headers.get('content-type')?.startsWith('image/'))return url.pathname+url.search;
 }catch{}
 return fallback;
}
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('push',event=>event.waitUntil((async()=>{
 let data;try{data=event.data.json();}catch{return;}
 if(!validId(data?.id)||typeof data.title!=='string'||typeof data.body!=='string')return;
 const support=data.kind==='support',test=data.kind==='test',topup=!data.kind||data.kind==='topup',service=data.kind==='service';
 if(support&&(!validId(data.threadId)||!panelPath(data.panel))||!support&&!test&&!topup&&!service)return;
 // A valid push is always visible. Eligibility, expiry and deduplication belong on the sender.
 await self.registration.showNotification(data.title,{
  body:data.body,tag:support?'mirpanel-support-'+data.id:'mirpanel-'+(test?'test-':service?'service-':'topup-')+data.id,renotify:support,
  data:support?{supportThread:data.threadId,panel:data.panel}:topup?{topup:data.id}:service?{service:true}:{},icon:await noticeIcon(data.icon)
 });
 if(topup)for(const client of await windows())client.postMessage({type:'mirpanel-topup',id:data.id});
})()));
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 const {topup:id,supportThread,panel,service}=event.notification.data||{};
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
 if(!validId(id)&&service!==true)return;
 event.waitUntil((async()=>{
  const url=new URL(service===true?'/admin.html#xidmet-odenisleri':'/admin.html?topup='+id+'&topupAction=approve',self.location.origin).href;
  const clients=await windows();
  const admin=clients.find(c=>new URL(c.url).pathname==='/admin.html');
  if(admin){await admin.navigate(url);await admin.focus().catch(()=>{});}
  else await self.clients.openWindow(url);
 })());
});
