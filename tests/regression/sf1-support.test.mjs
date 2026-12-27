import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import test from 'node:test';
import {completedByName} from '../../mirpanel-admin/team/seller-orders.mjs';
import {supportExpiryDetails,supportCompletionNames} from '../../mirpanel-admin/community/support-order-facts.mjs';
import {createReadQueue,receiptVisible} from '../../mirpanel-admin/community/public/support-read-receipts.js';
import {supportAdminFixture} from '../../scripts/support-admin-fixture.mjs';
import {supportStaff,supportCustomer} from '../../mirpanel-admin/community/private-support.mjs';
import {readOrderBell,orderChatHistory,latestOrderReceipts} from '../../mirpanel-admin/community/order-chat.mjs';

const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('order copy is independent of inline disclosure, 390 and 1280 px',{timeout:60000},async()=>{
 const {chromium}=await import(process.env.MIRPANEL_PLAYWRIGHT?pathToFileURL(process.env.MIRPANEL_PLAYWRIGHT).href:'playwright');
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 const out=process.env.MIRPANEL_SF1_SHOTS;
 const old=process.env.MIRPANEL_SF1_BASE;
 const path='mirpanel-admin/community/public/';
 try{
  if(out)await mkdir(out,{recursive:true});
  for(const before of old?[true,false]:[false])for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:844},reducedMotion:'reduce'});
   page.setDefaultTimeout(5000);
   await page.route('https://sf1.test/**',route=>{
    const file=new URL(route.request().url()).pathname.slice(1);
    if(!file)return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><meta charset=utf-8><link rel="stylesheet" href="/private-support.css"><body style="background:#111;color:#eee"><button id="open">Sifarişlər</button>
    <script type=module>
    import {openSupportOrders} from '/support-orders.js';
    window.MirpanelTeamI18n={dict:{az:{'chat.customerOrders':'Sifarişlər','chat.count':'{n} sifariş','chat.copyAll':'Hamısını kopyala','chat.instructions':'Təlimat','chat.hideInstructions':'Gizlət','chat.credentials':'Hesab','chat.copy':'Kopyala'}}};
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async v=>{window.copied=v}}});
    const orders=Array.from({length:6},(_,i)=>({id:String(i),order_code:15090+i,status:'completed',completedBy:'Test Seller',amount:5.49,currency:'AZN',created_at:'2026-12-15T20:16:00Z',items:[{product:i===1?'Çox uzun məhsul adı '.repeat(6):'Spotify Premium',package:'1 ay',quantity:1,delivered:1,supportExpiresOn:'2027-01-18',warrantyUntil:'2027-01-05'}]}));
    const api=async action=>action==='orders'?{orders,counts:{all:6,active:4,ended:2,cancelled:0},canViewDetails:true}:{...orders[0],dates:{created:orders[0].created_at,delivered:'2026-12-19T18:46:00Z'},payment:{confirmed:true,method:'wallet'},epointEvidence:{method:'apple-pay',rrn:'123456789012'},deliveries:[{fields:[{label:'E-poçt',value:'long-synthetic-address-for-layout-test@example.test'}],message:'https://example.test/help'}]};
    document.querySelector('#open').onclick=e=>openSupportOrders({api,threadId:'test',name:'Sınaq',trigger:e.target,admin:true});
    </script>`});
    if(!/^[\w-]+\.(js|css)$/.test(file))return route.abort();
    const body=before?execFileSync('git',['show',old+':'+path+file]):readFileSync(path+file);
    return route.fulfill({body,contentType:file.endsWith('css')?'text/css':'text/javascript'});
   });
   await page.goto('https://sf1.test/');
   await page.locator('#open').click();
   const d=page.locator('dialog'),trigger=d.locator('.ps-order-card').first();
   await trigger.waitFor();
   if(!before){
    await d.getByRole('button',{name:'Sifariş nömrəsini kopyala'}).first().click();
    assert.equal(await page.evaluate(()=>window.copied),'15090');
    assert.equal(await trigger.getAttribute('aria-expanded'),'false');
    await d.locator('.ps-sheet-copy-feedback').first().waitFor({state:'hidden'});
   }
   await trigger.click();
   await d.locator('details').first().waitFor();
   if(out)await page.screenshot({path:out+'/'+(before?'before':'after')+'-'+width+'.png'});
   if(!before){
    assert.equal(await d.locator('details').first().evaluate(el=>el.open),false);
    assert.equal(await d.locator('.ps-order-card').nth(1).isVisible(),true);
    assert.match(await d.innerText(),/Tamamlanıb · Test Seller/);
    assert.match(await d.innerText(),/18 yanvar/);
    assert.doesNotMatch(await d.innerText(),/Qənaət|Tamamladı/);
    assert(await d.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    assert(await d.locator('.ps-sheet-row-head').evaluateAll(rows=>rows.every(row=>{
     const a=row.querySelector('.ps-order-accordion-label').getBoundingClientRect(),b=row.querySelector('.ps-sheet-order-ref').getBoundingClientRect(),c=row.querySelector('.ps-sheet-chip').getBoundingClientRect();
     return a.right<=b.left&&b.bottom<=c.top;
    })));
    await d.locator('details summary').first().click();
    assert.equal(await d.locator('pre a').getAttribute('href'),'https://example.test/help');
    await page.keyboard.press('Escape');
    await d.waitFor({state:'detached'});
    assert.equal(await page.evaluate(()=>document.activeElement.id),'open');
   }
   await page.close();
  }
 }finally{await browser.close();}
});
test('only a recorded completion gets an attribution in the support popup',()=>{
 const strict={strict:true};
 assert.equal(completedByName({actor:'team-seller:synthetic',name:'Test Seller'},null,strict),'Test Seller');
 assert.equal(completedByName({actor:'team-staff:synthetic'},'Test Staff',strict),'Test Staff');
 assert.equal(completedByName({actor:'owner:synthetic'},null,strict),'Admin');
 assert.equal(completedByName({actor:'supplier:auto'},null,strict),'Avtomatik');
 assert.equal(completedByName({actor:'team-seller:synthetic'},null,strict),null);
 assert.equal(completedByName({actor:'unknown'},null,strict),null);
});
test('subscription term is reused, missing delivery stays blank, and vouchers have no expiration row',()=>{
 const base={id:'test',plan_name:'1 ay',duration_months:1};
 assert.deepEqual(supportExpiryDetails(base,[{orderId:'test',sourceLine:1,expiresOn:'2027-01-18'}]),['2027-01-18']);
 assert.deepEqual(supportExpiryDetails(base,[]),[null]);
 assert.deepEqual(supportExpiryDetails({id:'voucher',plan_name:'100 UC'},[]),[undefined]);
});
test('one batch preserves both original deliverers in order and excludes unknown names',async()=>{
 let calls=0;
 const db={query:async sql=>{
  if(sql.includes('to_regclass'))return {rows:[{deliveries:true}]};
  calls++;
  return {rows:[{order_id:'a',actor:'team-seller:one',name:'Test A'},{order_id:'a',actor:'team-staff:two',name:'Test B'},
   {order_id:'a',actor:'team-staff:two',name:'Test B'},{order_id:'b',actor:'unknown'}]};
 }};
 const names=await supportCompletionNames(db,['a','b']);
 assert.equal(calls,1);
 assert.deepEqual([...names.get('a')],['Test A','Test B']);
 assert(!names.has('b'));
});
test('message halfway into a chat viewport is read without scrolling to the bottom',()=>{
 const viewport={top:50,bottom:250,left:0,right:300};
 const visible=(top,bottom)=>receiptVisible({top,bottom,left:5,right:200,height:bottom-top},viewport);
 assert.equal(visible(25,75),true);
 assert.equal(visible(246,280),false);
 assert.equal(visible(255,280),false);
 assert.equal(visible(-120,170),true);
});
test('new visible messages flush after the in-flight request, and a failed card retries',async()=>{
 let next,attempt=0,scheduled,visible=true;
 const batches=[];
 const queue=createReadQueue(async batch=>{
  batches.push([...batch]);
  if(++attempt===1)await new Promise(resolve=>{next=resolve;});
  else if(attempt===2)throw Error('temporary');
 },()=>visible,{schedule:(fn,delay)=>{assert.equal(delay,1000);scheduled=fn;return 1;},cancel:()=>{}});
 queue.add('thread:one',1n);const first=queue.flush();
 queue.add('thread:one',2n);queue.add('card:one',1);
 await queue.flush();assert.equal(batches.length,1);
 next();await first;await tick();
 assert.deepEqual(batches[1],[['thread:one',2n],['card:one',1]]);
 visible=false;scheduled();await tick();assert.equal(batches.length,2);
 visible=true;queue.wake();await tick();assert.deepEqual(batches[2],batches[1]);
});
test('popup actions cannot nest copy in toggles, and cards publish receipts only when changed',()=>{
 const ui=readFileSync('mirpanel-admin/community/public/support-orders.js','utf8');
 assert.doesNotMatch(ui,/Qənaət|Tamamladı|← Sifarişlər/);
 assert.match(ui,/summary\.append\(card,ref\)/);
 assert.match(ui,/\['ended','Bitib'\]/);
 const server=readFileSync('mirpanel-admin/community/order-chat.mjs','utf8').split('export async function readOrderBell')[1];
 assert.match(server,/e\.read_at is null/);
 assert.match(server,/e\.user_id=\$1/);
 assert.match(server,/exists\(select 1 from changed\)/);
 assert.match(server,/pg_notify\('mirpanel_support_live'/);
});

test('PostgreSQL: pagination, distinct buckets, ownership and a single live notification',{timeout:60000},async()=>{
 const f=await supportAdminFixture(),db=f.pool,threadId=f.ids.a;
 let listener;
 try{
  await db.query("update customer_order_deliveries set actor='supplier:auto' where order_id=$1",[f.orders.a]);
  for(let i=0;i<22;i++)await f.order('a',{status:'reviewing'});
  await f.order('a',{status:'rejected',paid:false});
  await f.order('a',{status:'cancelled'});
  const orders=(filter,page)=>supportStaff(db,'owner','orders',{},{id:threadId,filter,page});
  const first=await orders('all',1);
  assert.deepEqual(first.counts,{all:25,active:22,ended:1,cancelled:2});
  const seen=new Set();
  for(const filter of ['active','ended','cancelled']){
   const data=await orders(filter,1);
   const items=data.more?data.orders.concat((await orders(filter,2)).orders):data.orders;
   assert.equal(items.length,first.counts[filter]);
   for(const item of items){assert(!seen.has(item.id));seen.add(item.id);}
   if(filter==='ended')assert.equal(items[0].completedBy,'Avtomatik');
  }
  assert.equal(seen.size,25);
  await db.query('update payment_orders set approved_at=now() where id=$1',[f.orders.a]);
  const history=await orderChatHistory(db,'a',{focus:'8001'});
  const card=history.items.find(item=>item.kind==='paid');
  assert(card);
  listener=await db.connect();
  await listener.query('listen mirpanel_support_live');
  const events=[];listener.on('notification',n=>events.push(JSON.parse(n.payload).thread));
  await readOrderBell(db,'b','order:'+card.id);
  await readOrderBell(db,'a','order:'+card.id);
  await readOrderBell(db,'a','order:'+card.id);
  await listener.query('select 1');
  assert.deepEqual(events,[threadId]);
  const receipt=await latestOrderReceipts(db,['a','b']);
  assert(!receipt.has('b'));
  assert((await supportStaff(db,'owner','thread',{},{id:threadId},{adminTimeline:true})).orderEvents.find(e=>e.id===card.id)?.customerRead);
  await assert.rejects(supportCustomer(db,f.identities.b,'read',{threadId,seq:'1'}),{status:404});
  assert.doesNotMatch(JSON.stringify(await supportCustomer(db,f.identities.a,'thread',{},{id:threadId})),/completedBy/);
 }finally{listener?.release();await f.close();}
});
