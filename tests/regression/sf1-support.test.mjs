import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {completedByName} from '../../mirpanel-admin/team/seller-orders.mjs';
import {supportExpiryDetails} from '../../mirpanel-admin/community/support-order-facts.mjs';
import {createReadQueue,receiptVisible} from '../../mirpanel-admin/community/public/support-read-receipts.js';
import {supportAdminFixture} from '../../scripts/support-admin-fixture.mjs';
import {supportStaff,supportCustomer} from '../../mirpanel-admin/community/private-support.mjs';
import {readOrderBell,orderChatHistory,latestOrderReceipts} from '../../mirpanel-admin/community/order-chat.mjs';

const tick=()=>new Promise(resolve=>setImmediate(resolve));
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
