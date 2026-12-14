import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTeamStore} from '../mirpanel-admin/team/team-store.mjs';
import {createOrderMailTransport} from '../mirpanel-admin/community/order-mail-transport.mjs';
import {createSellerNotifications,readSellerStockSnapshot,sellerStockInterval,sellerStockObservations} from '../mirpanel-admin/team/seller-notifications.mjs';
import {sellerStockChanged} from '../mirpanel-admin/community/seller-stock-events.mjs';

registerHooks({load(url,context,nextLoad){
 const entry=nextLoad(url,context);
 if(!url.endsWith('/community/owner-auth.mjs'))return entry;
 return {...entry,source:String(entry.source).replace(/export const OWNER_EMAIL='[^']+';/,"export const OWNER_EMAIL='owner@example.test';")};
}});
const {shopFixture}=await import('./shop-test-fixture.mjs');
const f=await shopFixture();
const {pool}=f;
const address='numune@example.com';
const actor={login:'synthetic-owner',role:'owner'};
const store=createTeamStore(async()=>pool);
const account=async(login,role,products=[],gmail=null)=>store.create(actor,{login,gmail,role,products,password:'synthetic-test'});
const logs=[], requests=[];
let now=Date.parse('2026-12-15T05:59:00Z'),rooms=2,registry=[],fail=false;
const readStock=async(db=pool)=>{
 const {rows:[{inventory}]}=await db.query('select public.inventory_snapshot() inventory');
 return {observedAt:new Date(now).toISOString(),items:sellerStockObservations(f.catalog,inventory,new Map(),rooms)};
};
const env={ORDER_MAIL_PROVIDER:'resend',ORDER_MAIL_FROM:'support@mirpanel.com',ORDER_MAIL_RESEND_API_KEY:'synthetic'};
const send=createOrderMailTransport(env,null,{fetcher:async(url,options)=>{
 assert.equal(url,'https://api.resend.com/emails');
 const message=JSON.parse(options.body);
 assert.deepEqual(message.to,[address]);assert.equal(message.cc,undefined);assert.equal(message.bcc,undefined);
 assert.equal(message.reply_to,undefined);assert.equal(message.from,'MirPanel <support@mirpanel.com>');
 requests.push({message,key:options.headers['Idempotency-Key']});
 return fail?Response.json({}, {status:503}):Response.json({id:'synthetic-'+requests.length});
}});
const make=options=>createSellerNotifications({pool,send,readStock,readRegistry:async()=>({accounts:registry}),now:()=>new Date(now),log:(...args)=>logs.push(args),...options});
let worker=make();
const tick=async()=>{now+=1000;await worker.observe();await worker.expiry();await worker.dispatch();};
const stock=async(product,quantity)=>{
 const row=(await f.rpc('inventory_snapshot')).find(item=>item.productId===product);
 return f.rpc('inventory_set_nullable_quantity',[product,quantity,actor.login,f.id(),row?.version||0,null]);
};
const audit=async where=>(await pool.query('select seller_id,kind,status,reason from mirpanel_community.seller_notifications where '+where)).rows;
try{
 await pool.query('create table if not exists mirpanel_community.netflix_room_sellable(id uuid primary key)');
 await pool.query('create table if not exists mirpanel_community.team_profiles(account_id uuid primary key,first_name text,last_name text,avatar bytea)');
 await pool.query('create table if not exists mirpanel_community.ready_stock_plans(product_id text,plan_key text,plan_signature text,auto_wallet boolean)');
 await pool.query('create table if not exists mirpanel_community.ready_stock_units(product_id text,plan_key text,plan_signature text,delivery_id uuid)');
 const seller=await account('synthetic.seller','seller',['finite','netflix'],address);
 const staff=await account('synthetic.staff','staff');
 const other=await account('synthetic.other','seller',['zero']);
 const blocked=await account('synthetic.blocked','seller',['finite']);
 await store.update(actor,blocked.id,{blocked:true});
 const missing=await account('synthetic.missing','seller',['finite']);
 await pool.query('insert into mirpanel_community.team_product_access(account_id,product_id) values($1,$2)',[staff.id,'finite']);
 await tick();
 assert.equal(requests.length,0);
 await stock('finite',0);
 await tick();
 assert.equal(requests.length,1);
 assert.match(requests[0].message.subject,/is out of stock$/);
 assert.deepEqual((await audit("kind='stock' and status='sent'")).map(r=>r.seller_id),[seller.id]);
 assert.deepEqual(new Set((await audit("kind='stock' and status='skipped'")).map(r=>r.seller_id)),new Set([blocked.id,missing.id]));
 await pool.query("update mirpanel_community.owner_identity set verified_email=$1 where id=true",[address]);
 assert.equal((await worker.sendSellerBalanceTopUp({sellerId:seller.id,amount:1,newBalance:2})).status,'skipped');
 assert((await audit("reason='OWNER_ADDRESS'")).some(r=>r.seller_id===seller.id));
 await pool.query('delete from mirpanel_community.owner_identity where id=true');
 console.log('T1 passed: one seller only, blocked and missing audited, no copies');
 await tick();
 worker=make();
 await tick();
 assert.equal(requests.length,1);
 await stock('finite',2);await tick();
 await stock('finite',0);await tick();
 assert.equal(requests.length,2);
 assert.notEqual(requests[0].key,requests[1].key);
 console.log('T2 passed: durable deduplication and restock transition');
 await stock('zero',1);await tick();
 await stock('zero',0);await tick();
 assert.equal(requests.length,2);
 assert((await audit("kind='stock' and status='skipped'")).some(r=>r.seller_id===other.id));
 await stock('finite',1);await tick();
 await stock('finite',0);now+=1000;await worker.observe();
 await store.update(actor,seller.id,{products:['netflix']});
 await worker.dispatch();
 assert.equal(requests.length,2);
 assert((await audit("reason='PRODUCT_ACCESS_REVOKED'")).some(r=>r.seller_id===seller.id));
 await store.update(actor,seller.id,{products:['finite','netflix']});
 console.log('T3 passed: unrelated product cannot notify the seller');
 f.catalog.products.push({id:'netflix',title:'Netflix',active:true,plans:[{label:'1 month',durationMonths:1,price:5},{label:'3 months',durationMonths:3,price:15}]});
 await tick();rooms=0;await tick();
 assert.equal(requests.length,3);
 assert.equal(requests[2].message.subject,'MirPanel · Netflix rooms are out of stock');
 assert.match(requests[2].message.html,/no free rooms left/);
 now=Date.parse('2026-12-15T06:00:00Z');
 registry=[1,2,3].map(rooms=>({email:address,rooms,endsOn:'2026-12-15',password:'private-fixture-value',pin:'private-pin-value'}));
 await tick();
 assert.equal(requests.length,4);
 const expiry=requests[3].message;
 assert.equal(expiry.subject,'MirPanel · 3 Netflix accounts expire today');
 const tbody=expiry.html.match(/<tbody>(.*?)<\/tbody>/s)[1];
 assert.equal((tbody.match(/<tr>/g)||[]).length,3);
 assert.match(expiry.html,/15\.12\.2026/);
 assert(!expiry.html.includes('private-fixture'));
 await tick();assert.equal(requests.length,4);
 console.log('T4 passed: one Baku 10:00 email with three credential-free rows');
 const receipt=Buffer.from('89504e470d0a1a0a','hex');
 await worker.sendSellerBalanceTopUp({sellerId:seller.id,amount:'5',newBalance:'12.5'});
 await worker.sendSellerBalanceTopUp({sellerId:seller.id,amount:'7',newBalance:'19.50',receiptImage:receipt});
 await worker.dispatch();
 assert.equal(requests.length,6);
 const balances=requests.slice(4).map(r=>r.message);
 assert.equal(balances.filter(b=>b.html.includes('cid:seller-receipt')).length,1);
 assert.equal(balances.flatMap(b=>b.attachments).filter(a=>a.content_id==='seller-receipt').length,1);
 assert(balances.some(b=>b.html.includes('Added: +$5.00')&&b.html.includes('New balance: $12.50')));
 assert.equal((await worker.sendSellerBalanceTopUp({sellerId:staff.id,amount:1,newBalance:2})).status,'skipped');
 console.log('T5 passed: queued balance templates with and without receipt, staff skipped');
 assert(requests.every(({message})=>!/\burgent(?:ly)?\b|private-fixture|private-pin|<img[^>]+https?:/i.test(message.subject+message.html+message.text)));
 assert.match(requests[0].message.html,/>S<\/div>/);
 await pool.query('insert into mirpanel_community.team_profiles(account_id,first_name,last_name,avatar) values($1,$2,$3,$4)',[seller.id,'Sample','Seller',receipt]);
 await worker.sendSellerBalanceTopUp({sellerId:seller.id,amount:1,newBalance:2});await worker.dispatch();
 assert.match(requests[6].message.html,/Hi, Sample Seller/);
 assert.match(requests[6].message.html,/cid:seller-avatar/);
 assert.equal(requests[6].message.attachments[0].content_id,'seller-avatar');
 console.log('T6 passed: English copy, initials and CID avatar, no product logos or secrets');
 fail=true;
 await stock('finite',1);await tick();
 await stock('finite',0);await tick();
 const current=(await readStock()).items.find(i=>i.productId==='finite');
 assert.equal(current.count,0);
 assert(logs.some(l=>l.includes('SEND_RESULT_UNKNOWN')));
 assert.equal((await audit("status='uncertain' and kind='stock'")).length,1);
 const sentAttempts=requests.length;await tick();assert.equal(requests.length,sentAttempts);
 console.log('T7 passed: provider failure logged and stock change remains committed');

 fail=false;now=Date.parse('2026-12-15T08:00:00Z');
 const meter={queries:[],connections:0,active:0,peak:0};
 const meteredPool={
  query:(sql,...args)=>{meter.queries.push(sql);return pool.query(sql,...args);},
  async connect(){
   const db=await pool.connect();
   meter.connections++;meter.active++;meter.peak=Math.max(meter.peak,meter.active);
   return {query:(sql,...args)=>{meter.queries.push(sql);return db.query(sql,...args);},
    release:error=>{meter.active--;db.release(error);}};
  }
 };
 const timers=new Map();
 let timerId=0;
 function timer(fn,delay,repeat){const id=++timerId;timers.set(id,{id,fn,at:now+delay,repeat});return id;}
 const clock={setTimeout:(fn,delay)=>timer(fn,delay,0),setInterval:(fn,delay)=>timer(fn,delay,delay),
  clearTimeout:id=>timers.delete(id),clearInterval:id=>timers.delete(id)};
 async function advance(ms){
  const end=now+ms;
  for(;;){
   const next=[...timers.values()].filter(t=>t.at<=end).sort((a,b)=>a.at-b.at||a.id-b.id)[0];
   if(!next)break;
   now=next.at;
   if(next.repeat)next.at+=next.repeat;else timers.delete(next.id);
   await next.fn();
  }
  now=end;
 }
 let observations=0,hydrations=0,decorations=0;
 const supplier={hydrate:()=>{hydrations++;throw Error('UNEXPECTED_HYDRATE');},decorate:(_catalog,rows)=>{decorations++;return rows;}};
 worker=make({pool:meteredPool,clock,loadCatalog:()=>f.catalog,readStock:async(db,relations,catalog)=>{
  observations++;
  return readSellerStockSnapshot(db,relations,catalog,{supplierStock:supplier,now:()=>new Date(now)});
 }});
 await worker.initialize();
 assert.equal(meter.queries.filter(sql=>sql.includes('to_regclass')).filter(sql=>sql.includes('team_profiles')).length,1);
 await stock('finite',1);
 meter.queries.length=0;meter.connections=0;meter.peak=0;
 await worker.observe();
 assert.equal(meter.queries.length,7);
 assert.equal(meter.connections,1);
 assert.equal(meter.peak,1);
 assert(!meter.queries.some(sql=>sql.includes('to_regclass')));
 meter.queries.length=0;meter.connections=0;
 await advance(1000);
 await worker.observe();
 assert.equal(meter.queries.length,6);
 assert.equal(meter.connections,1);
 assert(!meter.queries.some(sql=>sql.includes('jsonb_array_elements')));
 console.log('SQL stock state: 6 queries unchanged, 7 on new baseline; pool peak:',meter.peak);
 observations=0;decorations=0;
 await worker.start();
 assert.equal(sellerStockInterval(''),300000);
 assert.equal(sellerStockInterval('999'),120000);
 assert.equal(sellerStockInterval('450000'),450000);
 await advance(60000);
 await stock('finite',0);
 const beforeBurst=requests.length;
 for(let i=0;i<5;i++){sellerStockChanged();if(i<4)await advance(100);}
 await advance(9999);
 assert.equal(observations,0);assert.equal(requests.length,beforeBurst);
 await advance(1);
 assert.equal(observations,1);assert.equal(requests.length,beforeBurst+1);
 console.log('T9 passed: five sale signals, ten-second debounce, one observation and one email');
 await advance(529600);
 assert.equal(observations,3);assert.equal(hydrations,0);assert.equal(decorations,3);
 assert(!meter.queries.some(sql=>sql.includes('to_regclass')));
 console.log('T8 passed: 10 virtual minutes, two interval checks plus one event; zero hydrations');
 await pool.query("delete from mirpanel_community.team_accounts where role='seller'");
 await worker.sellerAccountsChanged();
 meter.queries.length=0;meter.connections=0;
 await worker.observe();await worker.expiry();await worker.dispatch();
 sellerStockChanged();await advance(600000);
 assert.equal(meter.queries.length,0);assert.equal(meter.connections,0);
 console.log('T10 passed: zero SQL and zero connections without sellers; idle dispatch issues zero SQL');
 worker.stop();
}finally{await f.close();}
