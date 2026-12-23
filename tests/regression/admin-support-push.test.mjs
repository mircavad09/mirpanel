import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../../mirpanel-admin/public/admin-push-worker.js',import.meta.url),'utf8');
const id='11111111-1111-4111-8111-111111111111';
const origin='https://mirpanel-frankfurt.onrender.com';
function fixture(window){
 const listeners={}, notices=[],opened=[];
 const self={location:{origin},addEventListener:(type,fn)=>{listeners[type]=fn;},
  registration:{showNotification:async(title,options)=>{notices.push({title,...options});}},
  clients:{matchAll:async()=>window?[window]:[],openWindow:async(url)=>opened.push(url)}};
 runInNewContext(source,{self,URL});
 async function fire(type,event){
  let pending;
  listeners[type]({...event,waitUntil(promise){pending=promise;}});
  await pending;
 }
 return {notices,opened,fire};
}

test('every valid push shows a notification; repeat support pushes keep a stable tag',async()=>{
 const {notices,fire}=fixture();
 const support={kind:'support',id,threadId:id,panel:'team',title:'Nümunə',body:'Test'};
 for(const data of [support,support,{id,title:'Balans',body:'Test',createdAt:0},{kind:'test',id,title:'Sınaq',body:'Test'}]){
  await fire('push',{data:{json:()=>data}});
 }
 assert.equal(notices.length,4);
 assert.equal(notices[0].tag,notices[1].tag);
});

test('support tap routes internally and reuses the team panel without reloading',async()=>{
 const events=[];
 const {opened,fire}=fixture({url:origin+'/team',postMessage:e=>events.push(e),focus:async()=>{}});
 const click=data=>fire('notificationclick',{notification:{data,close(){}}});
 await click({supportThread:id,panel:'team',url:'https://example.com'});
 assert.equal(events[0]?.supportThread,id);
 assert.deepEqual(opened,[]);
 await click({supportThread:id,panel:'https://example.com'});
 assert.equal(events.length,1);
 assert.deepEqual(opened,[]);
 const noWindow=fixture();
 await noWindow.fire('notificationclick',{notification:{data:{supportThread:id,panel:'admin'},close(){}}});
 const url=new URL(noWindow.opened[0]);
 assert.equal(url.origin,origin);
 assert.equal(url.pathname,'/admin.html');
 assert.equal(url.searchParams.get('supportThread'),id);
});

test('login, owner and team home-screen manifests have distinct routes and real PNG icons',()=>{
 const asset=name=>readFileSync(new URL('../../mirpanel-admin/public/'+name,import.meta.url));
 const identities=new Set();
 for(const [file,entry] of [['admin.webmanifest','/admin.html'],['team.webmanifest','/team'],['panel-login.webmanifest','/login.html?app=1']]){
  const manifest=JSON.parse(asset(file));
  assert.equal(manifest.start_url,entry);
  assert.equal(manifest.display,'standalone');
  identities.add(manifest.id);
  assert.deepEqual(manifest.icons.map(i=>i.sizes),['192x192','512x512']);
  for(const icon of manifest.icons){
   const png=asset(icon.src.slice(1)),size=Number(icon.sizes.split('x')[0]);
   assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
   assert.equal(png.readUInt32BE(16),size);
   assert.equal(png.readUInt32BE(20),size);
  }
 }
 assert.equal(identities.size,3);
 const touch=asset('push-icon-180.png');
 assert.equal(touch.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 assert.equal(touch.readUInt32BE(16),180);
 assert.equal(touch.readUInt32BE(20),180);
});
