import test from 'node:test';
import assert from 'node:assert/strict';
import {supportPushContent} from '../../mirpanel-admin/admin-support-push.mjs';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {runInNewContext} from 'node:vm';
import {chromium} from 'playwright';
const id='11111111-1111-4111-8111-111111111111';
const assets=new URL('../../mirpanel-admin/',import.meta.url);

test('Apple title has no line break or unread counter; message is in the body',()=>{
 const message={name:'Test Nümunə',body:'Giriş\nalınmır',unread:12};
 assert.deepEqual(supportPushContent(message,'web.push.apple.com'),{
  title:'Test Nümunə',body:'Giriş alınmır',icon:'/push-icon-192.png'
 });
 assert.deepEqual(supportPushContent(message,'other.invalid'),{
  title:'Test Nümunə',body:'Giriş alınmır',icon:'/push-icon-192.png'
 });
});

test('graphemes, full name limit, privacy, attachments, guest and problem notice',()=>{
 const emoji='👩‍💻',message=emoji.repeat(121);
 const apple=supportPushContent({name:'Ə'.repeat(70),body:message},'web.push.apple.com');
 assert.equal(apple.title,'Ə'.repeat(60));
 assert.equal(apple.body,emoji.repeat(120));
 assert.deepEqual(supportPushContent({body:'numune@example.com 050 123 45 67'}),{
  title:'Qonaq',body:'… …',icon:'/push-icon-192.png'
 });
 for(const [data,expected] of [[{mime:'image/png',attachment_id:true},'Şəkil göndərdi'],
  [{attachment_id:true},'Fayl göndərdi'],[{problem:true,order_code:'15742'},'Problem bildirdi · №15742']])
  assert.equal(supportPushContent(data).body,expected);
});

test('worker renders empty body, validates same-origin avatar, keeps top-up and click routes',async()=>{
 const handlers={},shown=[],opened=[],messages=[],requests=[];
 const origin='https://panel.invalid';
 const self={location:{origin},addEventListener:(type,fn)=>handlers[type]=fn,
  clients:{matchAll:async()=>[{url:origin+'/login.html',postMessage:m=>messages.push(m)}],openWindow:async url=>opened.push(url)},
  registration:{showNotification:async(title,options)=>shown.push({...options,title})}};
 let avatarOK=false;
 runInNewContext(readFileSync(new URL('public/admin-push-worker.js',assets),'utf8'),{
  self,URL,AbortSignal,fetch:async(url,options)=>{requests.push({url,options});return new Response(null,{status:avatarOK?200:403,headers:{'content-type':'image/webp'}});}
 });
 const fire=(type,e)=>new Promise((resolve,reject)=>handlers[type]({...e,waitUntil:p=>p.then(resolve,reject)}));
 const base={kind:'support',id,threadId:id,panel:'team',title:'Test Nümunə\nSınaq',body:''};
 const push=data=>fire('push',{data:{json:()=>({...base,...data})}});
 await push({icon:'https://outside.invalid/a'});
 assert.equal(shown[0].body,'');assert.equal(requests.length,0);assert.equal(shown[0].icon,'/push-icon-192.png');
 const avatar='/api/team/panel/admin/community/support/avatar?id='+id;
 await push({icon:avatar});assert.equal(shown[1].icon,'/push-icon-192.png');
 avatarOK=true;await push({icon:avatar});assert.equal(shown[2].icon,avatar);
 assert.equal(requests[0].options.credentials,'same-origin');
 assert.equal(shown[2].tag,'mirpanel-support-'+id);
 const secondId='22222222-2222-4222-8222-222222222222';
 await push({id:secondId,title:'Test Nümunə',body:'İkinci sınaq'});
 assert.equal(shown[3].tag,'mirpanel-support-'+secondId);
 assert.equal(shown[3].renotify,true);
 assert.equal(shown[3].body,'İkinci sınaq');
 await fire('notificationclick',{notification:{close(){},data:shown[2].data}});
 assert.equal(new URL(opened[0]).searchParams.get('supportThread'),id);
 await push({kind:'topup',title:'Balans',body:'Test'});
 assert.equal(shown.filter(x=>x.tag==='mirpanel-topup-'+id).length,1);
 assert.equal(messages.filter(x=>x.type==='mirpanel-topup').length,1);
});

test('two real tabs wait for registration; only unregistered devices create a page alert',async()=>{
 const sound=`export const messageCanSound=(_,sender)=>sender==='customer';export const soundSetting=()=>true;
  export const queueNotice=()=>window.sounds++;`;
 const server=createServer((req,res)=>{
  const path=new URL(req.url,'http://local').pathname;
  if(path==='/')return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end('<!doctype html><meta charset=utf-8>');
  if(path==='/notification-sounds.js')return res.writeHead(200,{'Content-Type':'text/javascript'}).end(sound);
  const filename=path.slice(1);
  if(!['support-notifications.js','support-notice-content.js'].includes(filename))return res.writeHead(404).end();
  res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'}).end(readFileSync(new URL('community/public/'+filename,assets)));
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
  const ctx=await browser.newContext(),shown=[],sounds=[];
  await ctx.exposeBinding('captureNotice',(_,title,options)=>shown.push({title,...options}));
  await ctx.addInitScript(()=>{
   window.sounds=0;window.registered=new Promise(resolve=>{window.finishCheck=resolve;});
   window.adminPhonePushRegistered=()=>window.registered;
   Object.defineProperty(window,'Notification',{value:class {
    static permission='granted';
    constructor(){throw Error('Use service worker');}
   }});
   Object.defineProperty(navigator,'serviceWorker',{value:{
    getRegistration:async()=>({showNotification:(title,options)=>window.captureNotice(title,options)})
   }});
  });
  const tabs=await Promise.all([ctx.newPage(),ctx.newPage()]);
  for(const page of tabs){
   await page.goto('http://127.0.0.1:'+server.address().port);
   await page.evaluate(async()=>{
    const {createSupportNotifier}=await import('/support-notifications.js');
    window.notifier=createSupportNotifier(document.createElement('button'),document.createElement('span'),null);
    await window.notifier.update({actor:'fixture',event_seq:'1'});
   });
  }
  const updates=seq=>Promise.all(tabs.map((page,index)=>page.evaluate(({seq,id,index})=>{
   Object.defineProperty(document,'hidden',{value:index===1,configurable:true});
   return window.notifier.update({actor:'fixture',event_seq:String(seq),events:[
    {id,seq:String(seq),thread_id:id,customer:'Test Nümunə',sender:'customer',body:'Test mesajı'}
   ]});
  },{seq,id,index})));
  await updates(2);
  assert.equal(shown.length,0);
  await Promise.all(tabs.map(page=>page.evaluate(()=>window.finishCheck(true))));
  await updates(3);
  sounds.push(...await Promise.all(tabs.map(page=>page.evaluate(()=>window.sounds))));
  assert.equal(sounds.reduce((a,b)=>a+b,0),2);
  assert.equal(shown.length,0);
  await Promise.all(tabs.map(page=>page.evaluate(()=>{window.registered=Promise.resolve(false);})));
  await updates(4);
  // Flush the exposed binding by waiting for the alert it records.
  for(let n=0;shown.length===0&&n<40;n++)await new Promise(resolve=>setTimeout(resolve,25));
  assert.equal(shown.length,1);
  assert.equal(shown[0].title,'Test Nümunə');
  assert.equal(shown[0].body,'Test mesajı');
  assert.equal(shown[0].tag,'mirpanel-support-'+id);
 }finally{await browser?.close();server.closeAllConnections();server.close();}
});
