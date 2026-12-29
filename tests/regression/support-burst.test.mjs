// Ten open panels and 30 conversation events in three seconds: one window never repeats a read that is still
// running or was made a moment ago, a hidden window leaves the list alone, and no message or card is lost.
import assert from 'node:assert/strict';
import test from 'node:test';
import {pathToFileURL} from 'node:url';
import {startTeamShell} from '../../scripts/team-shell-harness.mjs';
import {supportCustomer} from '../../mirpanel-admin/community/private-support.mjs';

test('SV-1: ten panels and 30 events: few reads, no POOL_BUSY, every message and card arrives',{timeout:110000},async()=>{
 process.env.MIRPANEL_RUNTIME_ROLE='web';
 const threads=[],customers=['a','b','burst-1','burst-2','burst-3'];
 const h=await startTeamShell({port:55471,prepare:async pool=>{
  for(const userId of customers){
   await pool.query('insert into mirpanel_community."user"(id,name,email,"emailVerified") values($1,$1,$2,true) on conflict do nothing',[userId,userId+'@example.test']);
   const id=(await supportCustomer(pool,{userId},'start')).thread.id;threads.push(id);
   await supportCustomer(pool,{userId},'send',{threadId:id,clientId:crypto.randomUUID(),body:'Sintetik başlanğıc'});
  }
 }});
 const {chromium}=await import(process.env.MIRPANEL_PLAYWRIGHT?pathToFileURL(process.env.MIRPANEL_PLAYWRIGHT).href:'playwright');
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 try{
  const signIn=await browser.newContext();
  assert.equal((await signIn.request.post(h.base+'/api/login',{headers:{origin:h.base},data:h.ownerLogin})).status(),200);
  const storageState=await signIn.storageState();
  // One browser profile opens at most six connections to a server, so every panel gets its own.
  const watch=()=>{
   let hidden=false;Object.defineProperty(document,'hidden',{get:()=>hidden});Object.defineProperty(document,'visibilityState',{get:()=>hidden?'hidden':'visible'});
   window.setHidden=value=>{hidden=value;document.dispatchEvent(new Event('visibilitychange'));};
   window.cards=[];
   new MutationObserver(list=>{for(const change of list)for(const node of change.addedNodes)if(node.classList?.contains('ps-alert'))window.cards.push([node.textContent,Date.now()]);}).observe(document,{childList:true,subtree:true});
  };
  const reads=Array.from({length:10},()=>({summary:0,list:0,thread:0,running:{},overlap:0})),failed=[];
  const open=async(count,index)=>{
   const context=await browser.newContext({viewport:{width:1280,height:850},storageState});await context.addInitScript(watch);
   const page=await context.newPage();page.setDefaultTimeout(30000);
   const kind=request=>new URL(request.url()).pathname.match(/\/support\/(summary|list|thread)$/)?.[1];
   page.on('request',request=>{const k=kind(request);if(!k)return;count[k]++;count.running[k]=(count.running[k]||0)+1;if(k!=='thread'&&count.running[k]>1)count.overlap++;});
   for(const end of ['requestfinished','requestfailed'])page.on(end,request=>{const k=kind(request);if(k)count.running[k]--;});
   page.on('response',response=>{if(response.status()>=500)failed.push(index+' '+response.status()+' '+new URL(response.url()).pathname);});
   // The real support code and the real server without the rest of the panel: ten full panels would test the computer.
   await page.route(url=>url.pathname==='/admin.html',route=>route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><html lang="az"><body><div class="topbar"></div><section id="liveSupportView"><header></header></section><script type="module" src="/admin-private-support.js"></script>'}));
   await page.goto(h.base+'/admin.html#canli-destek',{waitUntil:'domcontentloaded'});
   await page.locator('.ps-thread[data-thread-id="'+threads[index%5]+'"]').click();
   await page.waitForFunction(()=>window.mirpanelSupportStreamReady===true);
   return page;
  };
  const pages=await Promise.all(reads.map(open));
  // Ten panels also make their own slow safety reads, so "quiet" is: nothing is running and hardly anything is new.
  const quiet=async()=>{for(let seen=-9,now,left=8;left--;seen=now){now=reads.reduce((n,r)=>n+r.summary+r.list+r.thread,0);if(now-seen<=2&&reads.every(r=>Object.values(r.running).every(n=>n===0)))return;await pages[0].waitForTimeout(700);}};
  await quiet();
  const hidden=pages[9];await hidden.evaluate(()=>window.setHidden(true));
  await quiet();
  for(const r of reads)Object.assign(r,{summary:0,list:0,thread:0,overlap:0});
  const sentAt=new Map(),start=Date.now(),sending=[];
  for(let i=0;i<30;i++){
   const index=i%2;
   // Two customers write at once while the ten panels have five different conversations open.
   sending.push(supportCustomer(h.pool,{userId:customers[index]},'send',{threadId:threads[index],clientId:crypto.randomUUID(),body:'Hadisə-'+String(i).padStart(2,'0')}).then(()=>sentAt.set(i,Date.now())));
   await new Promise(resolve=>setTimeout(resolve,Math.max(0,start+(i+1)*100-Date.now())));
  }
  await Promise.all(sending);
  // Sent side by side, so the database decides which one is the last.
  const newest=await Promise.all([0,1].map(async i=>(await h.pool.query("select body from mirpanel_community.support_messages where thread_id=$1 and sender='customer' order by seq desc limit 1",[threads[i]])).rows[0].body));
  // The open conversation shows its last message, and every list shows the last one of both customers.
  await Promise.all(pages.slice(0,9).flatMap((page,index)=>[
   page.locator('.ps-thread',{hasText:newest[0]}).first().waitFor({timeout:8000}),page.locator('.ps-thread',{hasText:newest[1]}).first().waitFor({timeout:8000}),
   ...(index%5<2?[page.locator('.ps-log',{hasText:newest[index%5]}).first().waitFor({timeout:8000})]:[])]));
  await Promise.all(pages.map(page=>page.waitForFunction(()=>window.cards.length>=30,null,{timeout:15000})));
  const seconds=Math.ceil((Date.now()-start)/1000);
  await quiet();
  const total=reads.reduce((n,r)=>n+r.summary+r.list+r.thread,0);
  let slowest=0;
  for(const page of pages){
   const cards=await page.evaluate(()=>window.cards);
   assert.equal(cards.length,30,'one card for each message');
   for(let i=0;i<30;i++){
    const card=cards.find(([text])=>text.includes('Hadisə-'+String(i).padStart(2,'0')));assert(card,'card '+i);
    slowest=Math.max(slowest,card[1]-sentAt.get(i));
   }
  }
  console.info('SUPPORT_BURST',JSON.stringify({total,seconds,perPage:reads.map(r=>[r.summary,r.list,r.thread]),overlap:reads.reduce((n,r)=>n+r.overlap,0),slowestCardMs:slowest}));
  assert.deepEqual(failed,[]);
  assert(!h.logs.join('').includes('POOL_BUSY'));
  assert.equal(reads[9].list+reads[9].thread,0,'a hidden window leaves the list alone');
  assert.equal(reads.reduce((n,r)=>n+r.overlap,0),0,'one window never has the same read twice at once');
  // One read of list and notices a second at most, plus the first and the last one. The old panel made two for each.
  for(const r of reads.slice(0,9))assert(r.summary+r.list<=seconds+3,'reads per window '+JSON.stringify([r.summary,r.list,seconds]));
  // Shown again: the list catches up at once.
  await hidden.evaluate(()=>window.setHidden(false));
  await hidden.locator('.ps-thread',{hasText:newest[1]}).first().waitFor({timeout:5000});
 }finally{await browser.close();await h.close();}
});
