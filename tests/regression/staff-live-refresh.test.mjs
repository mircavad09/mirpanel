// A live event that lands while the open conversation is still loading must not be lost:
// the running answer was read before the event, so the conversation is read once more.
import assert from 'node:assert/strict';
import test from 'node:test';
import {pathToFileURL} from 'node:url';
import {startTeamShell} from '../../scripts/team-shell-harness.mjs';
import {supportCustomer} from '../../mirpanel-admin/community/private-support.mjs';
import {orderChatHistory,readOrderBell} from '../../mirpanel-admin/community/order-chat.mjs';

test('staff conversation re-reads when an event arrives during a running read',{timeout:90000},async()=>{
 process.env.MIRPANEL_RUNTIME_ROLE='web';
 let id;
 const h=await startTeamShell({prepare:async pool=>{
  id=(await supportCustomer(pool,{userId:'a'},'start')).thread.id;
  await supportCustomer(pool,{userId:'a'},'send',{threadId:id,clientId:crypto.randomUUID(),body:'Sintetik müraciət'});
 }});
 const {chromium}=await import(process.env.MIRPANEL_PLAYWRIGHT?pathToFileURL(process.env.MIRPANEL_PLAYWRIGHT).href:'playwright');
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 try{
  const code=(await h.pool.query('select order_code from public.payment_orders where id=$1',[h.orders.ordinary])).rows[0].order_code;
  assert((await orderChatHistory(h.pool,'a',{focus:String(code)})).items.some(x=>x.kind==='paid'));
  const page=await browser.newPage({viewport:{width:1280,height:850}});
  page.setDefaultTimeout(12000);
  assert.equal((await page.request.post(h.base+'/api/login',{headers:{origin:h.base},data:h.ownerLogin})).status(),200);
  let hold=false,held,release,reads=0;
  const captured=new Promise(resolve=>{held=resolve;}),gate=new Promise(resolve=>{release=resolve;});
  await page.route(url=>url.pathname.endsWith('/support/thread'),async route=>{
   reads++;
   if(!hold)return route.continue();
   hold=false;
   const response=await route.fetch();   // the answer is taken before the customer reads the card
   held();await gate;
   await route.fulfill({response}).catch(()=>{});
  });
  await page.goto(h.base+'/admin.html#canli-destek',{waitUntil:'domcontentloaded'});
  await page.locator('.ps-thread[data-thread-id="'+id+'"]').click();
  const receipt=page.locator('[data-order-chat="'+h.orders.ordinary+':paid"] .mp-chat-order-receipt');
  await receipt.waitFor();
  assert.equal(await receipt.getAttribute('aria-label'),'Çatdırıldı');
  await page.waitForFunction(()=>window.mirpanelSupportStreamReady===true);
  // Start from a quiet panel: the opening reads are over.
  for(let seen=-1;seen!==reads;){seen=reads;await page.waitForTimeout(700);}

  hold=true;
  await h.pool.query("select pg_notify('mirpanel_support_live',$1)",[JSON.stringify({thread:id})]);
  await captured;
  const list=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/support/list'));
  await readOrderBell(h.pool,'a','order:'+h.orders.ordinary+':paid');
  await (await list).finished();
  // Let the page handle the list answer while the older conversation answer is still on its way.
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal((await h.pool.query("select read_at is not null read from mirpanel_community.order_chat_events where order_id=$1 and kind='paid'",[h.orders.ordinary])).rows[0].read,true);
  const before=reads;
  release();
  // At once, not at the panel's slow safety refresh (up to 15 s later).
  await page.locator('[data-order-chat="'+h.orders.ordinary+':paid"] .mp-chat-order-receipt.is-read').waitFor({timeout:4000});
  assert.equal(reads,before+1,'exactly one extra read, no loop');
 }finally{await browser.close();await h.close();}
});
