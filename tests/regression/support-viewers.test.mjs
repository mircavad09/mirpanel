import assert from 'node:assert/strict';
import test from 'node:test';
import {existsSync,mkdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createSupportViewers} from '../../mirpanel-admin/community/support-viewers.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const modulePath=join(root,'mirpanel-admin','community','public');
const tab1='00000000-0000-4000-8000-000000000001',tab2='00000000-0000-4000-8000-000000000002';
const first='00000000-0000-4000-8000-000000000101',second='00000000-0000-4000-8000-000000000102';
const owner={name:'Mircavad Cavadzadə',avatar:'/community-assets/avatar-owner.webp'},staff={name:'Səmayə Cəfərzadə',avatar:null};

test('support viewer leases move, reject stale updates and expire without involving customer responses',()=>{
 let now=1000;const store=createSupportViewers(()=>now);
 store.update('owner',tab1,1,first,0,owner);
 store.update('staff',tab2,1,first,0,staff);
 assert.equal(store.snapshot([first])[first][0].avatar,owner.avatar);
 assert.equal(store.snapshot([first])[first].length,2);
 store.typing('staff',first,true);
 assert.equal(store.snapshot([first])[first][1].typingUntil,16000);
 store.update('staff',tab2,2,second,0,staff);
 store.update('staff',tab2,1,first,0,staff);
 assert.deepEqual(store.snapshot([first,second])[first].map(v=>v.key),['owner']);
 assert.equal(store.snapshot([first,second])[second][0].key,'staff');
 now+=60000;store.update('owner',tab1,1,first,60000);
 now+=60000;assert.equal(Object.keys(store.snapshot([first,second])).length,0);
 store.update('staff',tab2,3,second,0,staff);store.update('staff',tab2,4,null,0);
 assert.equal(store.snapshot([second])[second],undefined);
 const source=readFileSync(join(root,'mirpanel-admin','community','private-support.mjs'),'utf8');
 assert.doesNotMatch(source.split('export async function supportCustomer')[1].split('export async function supportListAvatar')[0],/supportViewers/);
});

test('two support sessions show viewers, preserve drafts and switch promptly with stale reads pending',{timeout:75000},async()=>{
 const pw=process.env.MIRPANEL_PLAYWRIGHT;
 const {chromium}=await import(pw?(pw.startsWith('file:')?pw:pathToFileURL(pw).href):'playwright');
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 const store=createSupportViewers(),offered=[];
 const threads=[{id:first,customer:'Elnarə Kərimova',status:'new',online:true,last_message:'Sifarişlərim bölməsinə daxil oldum.'},{id:second,customer:'Şəms Cabbarlı',status:'new',last_message:'Niyə bu qədər gec?'}];
 let stale,releaseStale,abortStale,abortObserved;
 const staleReady=new Promise(resolve=>{stale=resolve;});
 const staleGate=new Promise(resolve=>{releaseStale=resolve;});
 const aborted=new Promise(resolve=>{abortStale=resolve;});
 const shots=process.env.MIRPANEL_SUPPORT_VIEWERS_SHOTS;
 if(shots)mkdirSync(shots,{recursive:true});
 async function session(key,profile,width){
  const page=await browser.newPage({viewport:{width,height:850}});
  page.setDefaultTimeout(9000);
  const requests=[];
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url()),path=url.pathname;
   if(path==='/')return route.fulfill({contentType:'text/html',body:`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><body style="background:#0b0d12;color:#eee"><main></main><script type="module">
    import {mountSupportDesk} from '/community-assets/private-support-staff.js';
    window.desk=mountSupportDesk(document.querySelector('main'),{admin:true,api:async(action,body,query='',options={})=>{
      const reply=await fetch('/fixture/'+action+query,{...options,...(body?{method:'POST',body:JSON.stringify(body)}:{})});
      return reply.json();
    }});
   </script>`});
   if(path==='/community-assets/avatar-owner.webp')return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22"><rect width="22" height="22" fill="#a67e4e"/></svg>'});
   if(path.startsWith('/community-assets/')){
    const file=join(modulePath,path.slice('/community-assets/'.length));if(existsSync(file))return route.fulfill({path:file,contentType:path.endsWith('.css')?'text/css':'text/javascript'});
   }
   if(!path.startsWith('/fixture/')){
    const file=join(root,'mirpanel-admin','public',path.slice(1));
    if(existsSync(file))return route.fulfill({path:file,contentType:'text/javascript'});
    const shared=join(root,path.slice(1));
    if(existsSync(shared))return route.fulfill({path:shared,contentType:'text/javascript'});
    return route.fulfill({status:404,body:''});
   }
   const action=path.split('/').at(-1),q=url.searchParams;
   if(path.startsWith('/fixture/'))requests.push(action);
   if(action==='view'){
    const b=route.request().postDataJSON();store.update(key,b.tab,b.turn,b.threadId,b.idle,profile);
    offered.push({key,...b});
    return route.fulfill({json:{viewerKey:key,viewers:store.snapshot(b.threadId?[b.threadId]:[])}});
   }
   if(action==='list')return route.fulfill({json:{threads,actor:key,viewerKey:key,viewers:store.snapshot([first,second]),counts:{all:2},agents:[]}});
   if(action==='thread'){
    const id=q.get('id'),entry=threads.find(t=>t.id===id);
    if(key==='owner'&&id===second&&q.has('overview')&&!abortObserved){stale();await staleGate;}
    return route.fulfill({json:{thread:{id,status:'new',mode:'agent'},customerName:entry.customer,customerPresence:{online:entry.online},canReply:true,
     viewers:store.snapshot([id])[id]||[],messages:[{id:'msg-'+id,seq:'1',sender:'customer',body:entry.last_message,created_at:new Date().toISOString()}]}}).catch(()=>{});
   }
   if(action==='typing'){const b=route.request().postDataJSON();store.typing(key,b.threadId,b.active);}
   return route.fulfill({json:{ok:true}});
  });
  if(key==='owner')page.on('requestfailed',req=>{if(req.url().includes('id='+second)&&req.url().includes('overview')){abortObserved=true;abortStale();}});
  await page.goto('http://127.0.0.1:48394');
  await page.locator('.ps-thread').last().waitFor();
  return {page,requests};
 }
 try{
  const {page:a,requests}=await session('owner',owner,1280),{page:b}=await session('staff',staff,390);
  await b.locator('[data-thread-id="'+first+'"]').click();
  await b.locator('.ps-log').getByText(threads[0].last_message,{exact:true}).waitFor();
  await a.evaluate(()=>desk.refresh());
  await a.locator('[data-thread-id="'+first+'"] .ps-viewer-avatar').waitFor();
  await a.locator('[data-thread-id="'+first+'"]').click();
  await a.locator('.ps-log').getByText(threads[0].last_message,{exact:true}).waitFor();
  await a.locator('.ps-viewer-warning').getByText('⚠ '+staff.name+' də bu söhbətdədir',{exact:true}).waitFor();
  assert.equal(await a.locator('[data-thread-id="'+first+'"] .ps-viewer-avatar').count(),2);
  assert.equal(await a.locator('.ps-chat-title .ps-viewer-avatar img').count(),1);
  await b.evaluate(()=>desk.refresh());
  await b.locator('.ps-viewer-warning').filter({hasText:owner.name}).waitFor();
  for(const page of [a,b]){
   const avatars=await page.locator('.ps-viewer-heading .ps-viewer-avatar').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().top));
   assert.equal(avatars.length,2);
   assert.equal(avatars[0],avatars[1],'viewer avatars share the same row');
  }
  const beforeHide=offered.length;
  await b.evaluate(()=>{
   Object.defineProperty(document,'hidden',{configurable:true,value:true});
   document.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new Event('blur'));
  });
  await a.evaluate(()=>desk.refresh());
  assert.equal(await a.locator('.ps-viewer-warning').filter({hasText:staff.name}).count(),1);
  assert(!offered.slice(beforeHide).some(row=>row.key==='staff'&&row.threadId===null));
  await b.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));});
  await b.locator('textarea').fill('Test typing');
  await a.evaluate(()=>desk.refresh());
  await a.locator('.ps-viewer-warning').filter({hasText:'yazır…'}).waitFor();
  if(shots)await a.screenshot({path:join(shots,'support-1280.png')});
  await a.locator('textarea').fill('Saxlanılan qaralama');
  const listCount=requests.filter(name=>name==='list').length;
  await a.locator('[data-thread-id="'+second+'"]').click();
  await staleReady;
  await a.locator('.ps-chat-title').getByText(threads[1].customer,{exact:true}).waitFor();
  await a.locator('[data-thread-id="'+first+'"]').click();
  await aborted;releaseStale();
  assert.equal(await a.locator('textarea').inputValue(),'Saxlanılan qaralama');
  assert.equal(await a.locator('.ps-log').getByText(threads[0].last_message,{exact:true}).count(),1);
  assert.equal(requests.filter(name=>name==='list').length,listCount);
  const timings=[];
  await a.evaluate(()=>document.addEventListener('click',event=>{
   if(!event.target.closest('[data-thread-id]'))return;
   window.switchStarted=performance.now();
   requestAnimationFrame(()=>window.switchElapsed=performance.now()-window.switchStarted);
  },true));
  for(let i=0;i<10;i++){
   const row=threads[(i+1)%2];
   await a.locator('[data-thread-id="'+row.id+'"]').click();
   await a.locator('.ps-chat-title').getByText(row.customer,{exact:true}).waitFor();
   await a.evaluate(()=>new Promise(requestAnimationFrame));
   timings.push(await a.evaluate(()=>switchElapsed));
  }
  assert.ok(timings.every(ms=>ms<=300),JSON.stringify(timings));
  console.log('10 switches (click → paint, ms):',timings.map(Math.round).join(', '));
  await b.locator('.ps-back').click();
  await b.locator('[data-thread-id="'+second+'"]').click();
  await b.locator('.ps-chat-title').getByText(threads[1].customer,{exact:true}).waitFor();
  await b.locator('.ps-back').click();
  await b.evaluate(()=>desk.refresh());
  if(shots)await b.screenshot({path:join(shots,'support-390-list.png')});
  await b.locator('[data-thread-id="'+first+'"]').click();
  await b.locator('.ps-viewer-warning').filter({hasText:owner.name}).waitFor();
  if(shots)await b.screenshot({path:join(shots,'support-390-thread.png')});
  assert.equal(requests.filter(name=>name==='list').length,listCount);
  await a.setViewportSize({width:820,height:900});
  await a.locator('.ps-back').click();
  await a.locator('[data-thread-id="'+second+'"]').click();
  await a.locator('.ps-chat-title').getByText(threads[1].customer,{exact:true}).waitFor();
  assert.ok(offered.some(row=>row.key==='staff'&&row.threadId===null));
 }finally{releaseStale();await browser.close();}
});
