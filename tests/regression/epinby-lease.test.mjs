// The EpinBy queue waits for the supplier without holding a database connection, and still sends one order
// and makes one delivery when two servers overlap, when the lease runs out and when a server dies half way.
import assert from 'node:assert/strict';
import test from 'node:test';
import {randomBytes} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {shopFixture} from '../../scripts/shop-test-fixture.mjs';
import {createShop} from '../../mirpanel-admin/shop.mjs';
import {createEpinbyOrders} from '../../mirpanel-admin/epinby-orders.mjs';
import {createPaymentSecurity} from '../../mirpanel-admin/payment-security.mjs';
import {ensureEpointPurchases,drainEpointPurchases} from '../../mirpanel-admin/epoint-purchase.mjs';
import {startEpointCheckout} from '../../mirpanel-admin/epoint-checkout.mjs';
import {acceptEpointResult} from '../../mirpanel-admin/epoint-reconcile.mjs';
import {databasePool,poolStats,closeDatabasePool,runInBackground,runForRoute} from '../../mirpanel-admin/database-pool.mjs';

const OLD_LOCK=714025099;
async function site(){
 process.env.MIRPANEL_CART_V2_TEST='1';
 const env={EPOINT_PRODUCT_CARD_ENABLED:'true',EPOINT_CHECKOUT_ENABLED:'true',EPOINT_PUBLIC_KEY:'synthetic',EPOINT_PRIVATE_KEY:'synthetic',EPOINT_PRODUCT_PURCHASES_ENABLED:'true'};
 Object.assign(process.env,env);
 const config={epointProductPaymentsEnabled:true,encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')};
 const f=await shopFixture({paymentConfig:config}),{pool,db,id,catalog,rpc}=f,security=createPaymentSecurity(config);
 const sent=new Map(),state={creates:0,replays:0,hook:null};
 const supplier={provider:'epinby',productId:51,gameId:3,categoryId:2,type:'VOUCHER',fields:[]};
 catalog.products.push({id:'synthetic_voucher',title:'Synthetic 1800 UC',active:true,plans:[{id:'epinby_51',label:'1800 UC',price:41.99,supplier}]});
 const transport=name=>async p=>{
  await state.hook?.(name,p.path.split('/').at(-1),'before');
  if(p.path.endsWith('/getMe'))return {success:true,data:{balance:'1000',currency:'USD'}};
  if(p.path.endsWith('/products'))return {success:true,data:[{id:51,game_id:3,category_id:2,type:'VOUCHER',fields:[],price:'22',currency:'USD',stock_status:'FINITE',stock_count:104}],meta:{current_page:1,last_page:1}};
  if(p.path.endsWith('/orders'))return {success:true,data:[...sent.values()]};
  if(/\/order\/\d+$/.test(p.path))return {success:true,data:[...sent.values()].find(o=>String(o.order_id)===p.path.split('/').at(-1))};
  assert(p.path.endsWith('/order'));assert.equal(p.idempotencyHeader,'X-Idempotency-Key');
  if(sent.has(p.reference))state.replays++;
  else{state.creates++;sent.set(p.reference,{order_id:9000+state.creates,client_order_id:p.reference,product_id:51,qty:1,status:'COMPLETED',price:'22',currency:'USD',delivery:['SYNTHETIC VOUCHER '+state.creates]});}
  await state.hook?.(name,'order','after');
  return {success:true,data:sent.get(p.reference)};
 };
 for(const x of ['202611090901_api_integrations','202611090902_api_integration_drafts','202611090903_epinby_connection','202611110002_epinby_execution','202611160020_epinby_finance','202611090911_fulfillment_cancellation'])await db.exec(db.read('supabase/migrations/'+x+'.sql'));
 for(const x of ['ready-stock-migration.sql','ready-stock-product-messages-migration.sql','product-sales-delivery.sql','product-sales-baselines.sql'])await db.exec(db.read('mirpanel-admin/community/'+x));
 await ensureEpointPurchases(pool);
 await pool.query("update epinby_connection set api_key_cipher=$1,webhook_secret_cipher=$1,last_status='confirmed',currency='USD'",[security.encryptSecret('synthetic')]);
 const worker=(name,on=pool,options={})=>createEpinbyOrders({pool:async()=>on,security,loadCatalog:async()=>catalog,transport:transport(name),callbackUrl:'https://example.test/api/webhooks/epinby',...options});
 await worker('setup').synchronize(pool);
 const shop=createShop({context:async r=>({pool,user:r.user}),catalog:async()=>catalog,snapshot:()=>rpc('inventory_snapshot'),store:f.store,config,epinbyTransport:transport('shop')});
 async function buy(){
  const items=[{productId:'synthetic_voucher',planIndex:0,quantity:1}],hash='a'.repeat(64),q=await shop.quote({user:'a'},items,hash);
  const g=await shop.checkout({user:'a'},hash,{items:[{...items[0],termsVersion:q.items[0].termsVersion}],mode:'epoint',epointMethod:'card',requestId:id(),consentAccepted:true});
  const transaction='synthetic_'+g.id;
  const send=async url=>Response.json(url.endsWith('/get-status')?{status:'success',code:'000',transaction,amount:41.99,currency:'AZN',order_id:'mp_ep_'+g.id}:{status:'success',transaction,redirect_url:'https://epoint.az/synthetic'});
  await startEpointCheckout(pool,'a',{method:'card',requestId:g.id},{env,send,purchaseId:g.id});
  await acceptEpointResult(pool,{id:g.id,transaction,status:'success',cents:4199,currency:'AZN'},{env,send});
  await drainEpointPurchases(pool,config);
  return g.orderId;
 }
 const due=()=>pool.query("update epinby_order_units set next_at=now()");
 const tick=async(w,n=1)=>{for(let i=0;i<n;i++){await due();await w.drain();}};
 const delivered=async order=>(await pool.query('select count(*)::int n from customer_order_deliveries where order_id=$1',[order])).rows[0].n;
 const unit=async order=>(await pool.query('select u.id,u.state,u.reason,u.external_id from epinby_order_units u join api_dispatches d on d.id=u.dispatch_id where d.order_id=$1',[order])).rows[0];
 const url=new URL('postgresql://127.0.0.1');url.port=f.connection.port;url.username=f.connection.user;url.pathname='/'+f.database;if(f.connection.password)url.password=f.connection.password;
 return {f,pool,state,worker,buy,due,tick,delivered,unit,env:{COMMUNITY_TEST:'true',COMMUNITY_DATABASE_URL:url.href}};
}

test('SV-1: a supplier answer that takes 5 seconds holds no connection; customers and the panel are served',{timeout:60000},async()=>{
 const s=await site(),live=databasePool(s.env);
 try{
  const order=await s.buy();
  let slow=false,samples=[],served=0;
  s.state.hook=async(name,path,when)=>{
   if(name!=='slow'||path!=='order'||when!=='after')return;
   slow=true;const until=Date.now()+5000;
   while(Date.now()<until){
    samples.push(poolStats(s.env).active);
    // Six at once is the whole pool: a held connection would leave one of them waiting.
    await Promise.all(Array.from({length:6},(_,i)=>runForRoute(i<4?'/api/shop/quote':'/api/admin/orders',()=>live.query('select 1')).then(()=>served++)));
    await wait(200);
   }
  };
  await s.due();await runInBackground(()=>s.worker('slow',live).drain(),'integrations');
  assert(slow);assert(samples.length>10);
  assert.deepEqual([...new Set(samples)],[0],'no connection is held while the supplier is silent');
  assert.equal(served,samples.length*6);
  await s.tick(s.worker('slow',live),2);
  assert.equal(s.state.creates,1);assert.equal(await s.delivered(order),1);
 }finally{await closeDatabasePool(s.env);await s.f.close();}
});

test('SV-1: one order and one delivery with two servers, the old lock, a lost lease and a dead server',{timeout:90000},async()=>{
 const s=await site(),{pool,state}=s;let old;
 try{
  // 1. Two new servers at the same time.
  let order=await s.buy();
  const a=s.worker('a'),b=s.worker('b');
  await s.due();await Promise.all([a.drain(),b.drain()]);await s.tick(a,2);await s.tick(b,2);
  assert.equal(state.creates,1);assert.equal(await s.delivered(order),1);

  // 2. The previous release is in the middle of its pass: it holds the session lock only.
  order=await s.buy();
  old=await pool.connect();
  await old.query('select pg_advisory_lock($1)',[OLD_LOCK]);
  await s.tick(a,2);assert.equal(state.creates,1,'the new server waits for the old one');
  assert.equal(await s.unit(order),undefined,'it does not touch the order either');
  await old.query('select pg_advisory_unlock($1)',[OLD_LOCK]);

  // 3. The old server starts its pass after the new one claimed the order, before the order is sent.
  let taken=false;
  state.hook=async(name,path,when)=>{if(name==='a'&&path==='products'&&when==='before'&&!taken){taken=true;await old.query('select pg_advisory_lock($1)',[OLD_LOCK]);}};
  await s.tick(a);assert(taken);
  assert.equal(state.creates,1,'nothing is sent while the old server works');
  assert.equal((await s.unit(order)).state,'queued','the order is not lost');
  await old.query('select pg_advisory_unlock($1)',[OLD_LOCK]);old.release();old=null;state.hook=null;
  await s.tick(a,3);assert.equal(state.creates,2);assert.equal(await s.delivered(order),1);

  // 4. The lease runs out while the first server waits; the second takes over.
  order=await s.buy();let handed=false;
  state.hook=async(name,path,when)=>{
   if(name!=='a'||path!=='products'||when!=='before'||handed)return;
   handed=true;await pool.query("update epinby_worker_lease set until_at=clock_timestamp()-interval '1 second'");
   await s.tick(b,2);
  };
  await s.tick(a);assert(handed);state.hook=null;
  assert(state.creates<=3);
  await Promise.all([s.tick(a,3),s.tick(b,3)]);await s.tick(a,2);
  assert.equal(state.creates,3);assert.equal(await s.delivered(order),1);

  // 5. A server dies after the supplier took the order and before the answer was saved.
  order=await s.buy();let reached;const gone=new Promise(resolve=>{reached=resolve;});
  state.hook=(name,path,when)=>name==='dead'&&path==='order'&&when==='after'?(reached(),new Promise(()=>{})):null;
  await s.due();void s.worker('dead').drain();await gone;state.hook=null;
  assert.equal(state.creates,4);
  await s.tick(b);assert.equal(await s.delivered(order),0,'the lease of the dead server still counts');
  await pool.query("update epinby_worker_lease set until_at=clock_timestamp()-interval '1 second'");
  await Promise.all([s.tick(a,3),s.tick(b,3)]);await s.tick(b,2);
  assert.equal(state.creates,4);assert.equal(state.replays,0,'no second request was made for any order');
  assert.equal(await s.delivered(order),1);
  assert.equal((await pool.query('select count(*)::int n,count(distinct external_id)::int e from epinby_order_units')).rows[0].n,4);
 }finally{old?.release(true);await s.f.close();}
});
