import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import * as poolModule from '../../mirpanel-admin/database-pool.mjs';
import {shopFixture} from '../../scripts/shop-test-fixture.mjs';
import {readFileSync} from 'node:fs';

test('BT-2: release the summary connection before sorting and reacquire with fresh access for page details',()=>{
 const orders=readFileSync('mirpanel-admin/team/seller-orders.mjs','utf8');
 const finance=readFileSync('mirpanel-admin/team/seller-finance.mjs','utf8');
 assert.match(orders,/await releaseSummary\?\.\(\)/);
 assert.ok(orders.indexOf('await releaseSummary?.()')<orders.indexOf('const orders=scoped.flatMap'));
 assert.match(finance,/readPage:work=>tx\(pool,async client=>/);
 assert.match(finance,/await access\(client,actor\)/);
});

test('BT-2: panel and workers cannot borrow the last two seats; customers pass queued panel work', {timeout:30000},async()=>{
 const {databasePool,closeDatabasePool,workerDatabasePool,poolStats,runForRoute}=poolModule;
 const f=await shopFixture(),url=new URL('postgresql://127.0.0.1');
 url.port=f.connection.port;url.username=f.connection.user;url.pathname='/'+f.database;
 if(f.connection.password)url.password=f.connection.password;
 const env={COMMUNITY_TEST:'true',COMMUNITY_DATABASE_URL:url.href};
 const pool=databasePool(env),worker=workerDatabasePool(env),held=[];
 const route=(path,work)=>runForRoute?runForRoute(path,work):work();
 const panel=()=>route('/api/team/seller-orders',()=>pool.connect());
 let queued;
 try{
  held.push(await worker.connect(),await worker.connect(),await panel(),await panel());
  const order=[];
  queued=Promise.allSettled(Array.from({length:4},async()=>{const c=await panel();order.push('panel');c.release();}));
  await delay(50);
  assert.equal(poolStats(env).active,4);
  assert.equal(poolStats(env).waiting,4);
  const nested=await route('/api/admin/community/dashboard',()=>pool.query('select 1').catch(e=>e.code));
  assert.equal(nested,'POOL_BUSY');
  const start=performance.now();
  await Promise.all(['/api/payments/shop/prices','/api/payments/shop/quote','/api/auth/get-session','/api/payments/epoint/result'].map(path=>route(path,async()=>{
   await pool.query('select 1');order.push('customer');
  })));
  assert.ok(performance.now()-start<300);
  assert.deepEqual(order,['customer','customer','customer','customer']);
  assert.equal(poolStats(env).background,2);
  assert.equal(poolStats(env).active,4);
  await delay(10000);
  await route('/api/payments/shop/checkout',()=>pool.query('select 1'));
 }finally{
  held.forEach(c=>c.release());await queued;await closeDatabasePool(env);await f.close();
 }
});

test('BT-2: non-numeric owner errors never become HTTP status codes',async()=>{
 const service=await import('../../mirpanel-admin/community/service.mjs');
 assert.equal(service.ownerErrorStatus({status:'failed'}),503);
 assert.equal(service.ownerErrorStatus({status:403}),403);
 assert.equal(service.ownerErrorStatus({status:0}),503);
 assert.match(readFileSync('mirpanel-admin/community/service.mjs','utf8'),/ownerErrorStatus\(e\)/);
});
