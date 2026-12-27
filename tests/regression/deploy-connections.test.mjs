// A deploy runs the old and the new server together on a database that grants 15 connections.
// Real server.mjs processes, a stand-in pooler with the same limit and the same error. Synthetic data only.
import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {overlapHarness,sessionPooler,sleep} from './deploy-overlap-harness.mjs';
import {createShop} from '../../mirpanel-admin/shop.mjs';
import {ensureEpointPurchases} from '../../mirpanel-admin/epoint-purchase.mjs';
import {saveReadyStock} from '../../mirpanel-admin/community/ready-stock.mjs';
import {supportStaff} from '../../mirpanel-admin/community/private-support.mjs';
import {createPaymentSecurity} from '../../mirpanel-admin/payment-security.mjs';
import {signature} from '../../mirpanel-admin/employee-security.mjs';
import {databasePool,workerDatabasePool,closeDatabasePool,poolStats} from '../../mirpanel-admin/database-pool.mjs';
import {createDeployStartup} from '../../mirpanel-admin/deploy-startup.mjs';

const quiet={info(){},warn(){}};
let h,pool,a,b,live,shop;
const count=async(sql,args=[])=>Number((await pool.query(sql,args)).rows[0].n);
const until=async(check,ms,label)=>{const end=Date.now()+ms;for(;;){const value=await check();if(value)return value;assert.ok(Date.now()<end,label);await sleep(50);}};

// The browser's EventSource: it waits for "retry" and connects again by itself.
function eventSource(open){
 return class{
  constructor(){this.handlers={};this.retry=3000;void this.run();}
  addEventListener(name,fn){this.handlers[name]=fn;}
  close(){this.closed=true;this.abort?.abort();}
  async run(){while(!this.closed){try{
   this.abort=new AbortController();const r=await open(this.abort.signal);if(!r.ok)throw Error('HTTP '+r.status);
   let text='';for await(const part of r.body){text+=Buffer.from(part).toString();let at;while((at=text.indexOf('\n\n'))>=0){const block=text.slice(0,at);text=text.slice(at+2);
    const retry=block.match(/^retry: (\d+)/m),name=block.match(/^event: (.+)$/m)?.[1];if(retry)this.retry=Number(retry[1]);if(name)this.handlers[name]?.({data:'{}'});}}
  }catch{}if(this.closed)return;this.onerror?.();await sleep(this.retry);}}
 };
}
const chat={target:null,seen:[],opened:0};
const chatFetch=(path,init={})=>fetch(chat.target.base+'/api/community/support/'+path,{...init,headers:h.headers(h.users[0],init.headers)});
async function chatSend(body){
 // The same message identifier on every attempt, like support-outbox.js.
 const clientId=crypto.randomUUID();
 for(const pause of [500,1000,3000,7000,0]){
  try{const r=await chatFetch('send',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({threadId:chat.thread,clientId,body})});if(r.ok)return;if(r.status<500)throw Object.assign(Error('CHAT '+r.status+' '+await r.text()),{final:true});}catch(e){if(e.final)throw e;}
  await sleep(pause);
 }
 throw Error('CHAT_NOT_SENT');
}

async function openPayment(sku){
 const product={id:sku,title:sku,active:true,plans:[{label:'1 aylıq',months:1,price:5}]};h.f.catalog.products.push(product);
 await saveReadyStock(pool,createPaymentSecurity(h.keys),h.keys.tokenSecret,h.f.catalog,'synthetic',{productId:sku,index:0,planSignature:signature(product.plans[0]),requestId:crypto.randomUUID(),autoWallet:true,messages:[1,2,3].map(i=>sku+' synthetic account '+i)});
 const req={user:h.users[1].id,headers:{}},owner='b'.repeat(64),item={productId:sku,planIndex:0,quantity:1},q=await shop.quote(req,[item],owner);
 return (await shop.startProductPayment(req,owner,{items:[{...item,termsVersion:q.items[0].termsVersion}],consentAccepted:true,expectedTotalCents:500,epointMethod:'birbank',requestId:crypto.randomUUID()})).id;
}
const deliveries=ref=>count('select count(*) n from customer_order_deliveries d join epoint_purchases p on p.order_id=d.order_id where p.id=$1',[ref]);
const paid=ref=>count('select count(*) n from epoint_purchases where id=$1 and paid_at is not null',[ref]);
const credits=()=>count("select count(*) n from wallet_ledger where user_id=$1",[h.users[1].id]);

before(async()=>{
 Object.assign(process.env,{EPOINT_PRODUCT_CARD_ENABLED:'true',EPOINT_CHECKOUT_ENABLED:'true',EPOINT_PUBLIC_KEY:'synthetic',EPOINT_PRIVATE_KEY:'synthetic',EPOINT_PRODUCT_PURCHASES_ENABLED:'true',EPOINT_BIRBANK_ENABLED:'true'});
 h=await overlapHarness();pool=h.pool;
 await ensureEpointPurchases(pool);
 const bank=async(url,options)=>{const p=JSON.parse(Buffer.from(options.body.get('data'),'base64'));if(url.endsWith('wallet/status'))return Response.json({'10':'Birbank'});
  return Response.json({status:'success',transaction:'tx_'+p.order_id.slice(6),redirect_url:'https://epoint.az/wallet/pay-with-wallet/bir_bank'});};
 shop=createShop({context:async r=>({pool,user:r.user}),catalog:async()=>h.f.catalog,snapshot:()=>h.f.rpc('inventory_snapshot'),store:h.f.store,config:{epointProductPaymentsEnabled:true,...h.keys},epointTransport:bank});
 a=await h.start('old');
 chat.target=a;
 const started=await(await chatFetch('start',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).json();chat.thread=started.thread.id;
 globalThis.window=globalThis;globalThis.document={hidden:false,addEventListener(){},removeEventListener(){}};globalThis.addEventListener??=()=>{};globalThis.removeEventListener??=()=>{};
 globalThis.EventSource=eventSource(signal=>{chat.opened++;return chatFetch('events',{signal});});
 const {supportLiveFeed}=await import('../../mirpanel-admin/community/public/support-live-client.js');
 live=supportLiveFeed('/api/community/support/events',async()=>{const r=await chatFetch('thread?id='+chat.thread);if(r.ok)chat.seen=(await r.json()).messages.map(m=>m.body);});
 await until(()=>live.ready,10000,'chat stream');
});
after(async()=>{live?.stop();await h?.close();});

test('old and new server under customer load: no refused connection, at most 13 in use',async()=>{
 await chatSend('mesaj 1');await until(()=>chat.seen.includes('mesaj 1'),8000,'first message');
 h.pooler.peak=h.pooler.open;
 const starting=h.start('new').then(s=>{b=s;}),rate=16;let i=0;
 // Long enough for every background worker of the new server to start (first one after 10-20 s).
 const load=await h.load(()=>b&&i++%2?b:a,{seconds:32,rate});await starting;
 console.log('OVERLAP',JSON.stringify({requests:load.requests,p95:Math.round(load.p95),peak:h.pooler.peak,refused:h.pooler.refused}));
 assert.deepEqual(load.failures,[]);assert.equal(h.pooler.refused,0);assert.ok(h.pooler.peak<=13,'peak '+h.pooler.peak);
 assert.equal(a.errors()+b.errors(),0);
});

test('SIGTERM: a started payment is finished, the chat moves to the new server, every connection is closed',async()=>{
 const ref=await openPayment('deploy-pay'),blocker=await pool.connect();let release=true;
 try{
  await blocker.query('begin');await blocker.query('select id from epoint_checkout_requests where id=$1 for update',[ref]);
  let answered=null;const payment=h.callback(a,ref).then(r=>answered=r);
  await until(()=>count("select count(*) n from pg_stat_activity where datname=current_database() and wait_event_type='Lock'"),5000,'payment waits inside the database');
  const began=Date.now(),opened=chat.opened;
  chat.target=b;a.sigterm();
  const during=chatSend('mesaj 2');
  await sleep(1500);
  assert.equal(answered,null);assert.equal(a.exit,null,'the server waits for the payment');
  await assert.rejects(fetch(a.base+'/healthz'),'no new request is accepted');
  await blocker.query('commit');blocker.release();release=false;
  await payment;assert.deepEqual(answered,{status:200,body:{ok:true}});
  assert.equal(await a.exited,0);assert.ok(Date.now()-began<20000,'stopped in '+(Date.now()-began)+' ms');
  await until(()=>count("select count(*) n from pg_stat_activity where datname=current_database() and state='idle in transaction'").then(n=>n===0),3000,'no open transaction');
  assert.ok(h.pooler.open<=6,'only the new server is connected: '+h.pooler.open);
  assert.equal(await paid(ref),1);await until(()=>deliveries(ref).then(n=>n===1),15000,'delivered once');
  // The chat: a message sent while the server changed and one written by the operator while the stream was down.
  await during;await supportStaff(pool,'owner','claim',{threadId:chat.thread,requestId:crypto.randomUUID()});await supportStaff(pool,'owner','send',{threadId:chat.thread,clientId:crypto.randomUUID(),body:'operator cavabı'});
  await until(()=>chat.opened>opened&&live.ready&&chat.seen.includes('operator cavabı'),12000,'chat reconnects');
  await chatSend('mesaj 3');await until(()=>chat.seen.includes('mesaj 3'),8000,'message after the deploy');
  assert.deepEqual(chat.seen.filter(x=>/^mesaj|^operator/.test(x)),['mesaj 1','mesaj 2','operator cavabı','mesaj 3']);
 }finally{if(release){await blocker.query('rollback').catch(()=>{});blocker.release();}}
});

test('a payment result that cannot reach the database is not acknowledged; the repeat completes it once',async()=>{
 const ref=await openPayment('deploy-retry'),before=await credits(),limit=h.pooler.limit;
 // The database drops every connection and grants no new one.
 h.pooler.limit=0;h.pooler.cut();
 await until(async()=>h.pooler.open===0&&await b.poolSize()===0,3000,'server has removed all disconnected clients');
 assert.equal(b.exit,null,'HTTP must survive a dropped database connection');
 const failed=await h.callback(b,ref);
 assert.equal(failed.status,503);assert.notEqual(failed.body.ok,true);assert.equal(await paid(ref),0);
 h.pooler.limit=limit;
 await until(()=>b.log.includes('DATABASE_CONNECTION_UNAVAILABLE'),3000,'child wrote the connection failure');
 assert.match(b.log,/DATABASE_CONNECTION_UNAVAILABLE \{"active":\d+,"idle":\d+,"waiting":\d+,"max":6,"background":\d+\}/);
 const repeats=await Promise.all([h.callback(b,ref),h.callback(b,ref),h.callback(b,ref)]);
 assert.ok(repeats.some(r=>r.status===200));assert.equal((await h.callback(b,ref)).status,200);
 await until(()=>deliveries(ref).then(n=>n>=1),15000,'delivered');await sleep(500);
 assert.equal(await paid(ref),1);assert.equal(await deliveries(ref),1);assert.equal(await credits(),before);
});

test('one pool: background work is limited, the login is retried, a statement never is, nothing leaks',async()=>{
 const pooler=await sessionPooler({host:h.f.connection.host,port:h.f.connection.port}),c=h.f.connection;
 const env={COMMUNITY_TEST:'true',COMMUNITY_DATABASE_URL:`postgres://${c.user}${c.password?':'+encodeURIComponent(c.password):''}@127.0.0.1:${pooler.port}/${h.f.database}`,PG_WEB_POOL_MAX:'20'};
 const holds=[];
 const web=databasePool(env,{log:{info(){},warn(type,data){if(type==='DATABASE_HOLD')holds.push(JSON.parse(data));}}}),worker=workerDatabasePool(env);
 try{
  assert.equal(web.options.max,6,'a setting cannot raise the limit');
  const diagnostic=await web.connect();
  try{await diagnostic.query('select pg_sleep(1.05)');}finally{diagnostic.release();}
  assert.equal(holds.length,1);
  assert.deepEqual(Object.keys(holds[0]),['name','ms','waiting']);
  assert.equal(holds[0].name,'web');assert.ok(holds[0].ms>1000);
  // Background jobs keep to two connections, so customers are served at once.
  const jobs=Array.from({length:6},()=>worker.query('select pg_sleep(0.6)'));await sleep(250);
  assert.equal(poolStats(env).background,2);
  const at=performance.now();await Promise.all([1,2,3].map(()=>web.query('select 1')));assert.ok(performance.now()-at<400);
  await Promise.all(jobs);
  // Two jobs that each hold a connection and need another one do not block each other.
  await Promise.all([1,2].map(async()=>{const held=await worker.connect();try{await sleep(100);await worker.query('select 1');}finally{held.release();}}));
  // No free place for a moment: the login is repeated and the statement runs once.
  await web.query('create table if not exists mirpanel_community.pool_fixture(id int)');
  // Disconnect a checked-out socket between statements, not just an idle one.
  const active=await web.connect();
  try{
   await active.query('select 1');
   const lost=new Promise(resolve=>active.once('end',resolve));
   pooler.cut();
   await Promise.race([lost,sleep(3000).then(()=>{throw Error('socket did not close');})]);
   await assert.rejects(active.query('select 1'));
  }finally{active.release();}
  assert.equal(poolStats(env).active,0);
  await until(()=>poolStats(env).idle===0,3000,'idle sockets have also closed');
  assert.equal((await web.query('select 1 n')).rows[0].n,1);
  pooler.limit=0;pooler.cut();await until(()=>poolStats(env).idle===0,3000,'idle connections closed');assert.equal(poolStats(env).idle,0);
  setTimeout(()=>{pooler.limit=15;},700);
  await web.query('insert into mirpanel_community.pool_fixture values(1)');
  assert.ok(pooler.refused>0);assert.equal((await web.query('select count(*)::int n from mirpanel_community.pool_fixture')).rows[0].n,1);
  // A statement that fails, whatever its error looks like, is reported and not repeated.
  await web.query("create sequence if not exists mirpanel_community.pool_fixture_runs");
  await assert.rejects(web.query("do $$ begin perform nextval('mirpanel_community.pool_fixture_runs'); raise exception 'EMAXCONNSESSION' using errcode='53300'; end $$"));
  assert.equal(Number((await web.query('select last_value n from mirpanel_community.pool_fixture_runs')).rows[0].n),1);
  // Long load with errors and rollbacks: every connection comes back.
  await Promise.all(Array.from({length:400},async(_,i)=>{const from=i%3?web:worker;
   if(i%4===0){const client=await from.connect();try{await client.query('begin');await client.query('select 1');await client.query('rollback');}finally{client.release();}}
   else if(i%7===0)await assert.rejects(from.query('select 1/0'));else await from.query('select pg_sleep(0.002)');}));
  const end=poolStats(env);assert.deepEqual([end.active,end.waiting,end.background],[0,0,0]);assert.ok(pooler.peak<=6);
 }finally{await closeDatabasePool(env);await until(()=>pooler.open===0,3000,'closed');await pooler.close();}
});

test('workers start one after another; a slow one does not hold back the rest',async()=>{
 const order=[],together=[];let running=0;
 const worker=(name,ms)=>({name,start:async()=>{order.push(name);together.push(++running);await sleep(ms);running--;}});
 const startup=createDeployStartup({prepare:async()=>{},delay:()=>10,gapMs:5,maxStartMs:300,log:quiet,workers:[worker('one',40),worker('two',40),worker('slow',900),worker('four',10)]});
 await startup.start();// Read what each start saw: a 50 ms poll can miss the moment when exactly two have started.
 await until(()=>order.length>=3,2000,'third');assert.deepEqual(together.slice(0,3),[1,1,1]);
 await until(()=>order.includes('four'),800,'after the slow one');assert.deepEqual(order,['one','two','slow','four']);await startup.stop();
});
