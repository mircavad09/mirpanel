import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {databasePool,closeDatabasePool,withDatabaseTransaction} from '../mirpanel-admin/database-pool.mjs';
import {createAdminSessions} from '../mirpanel-admin/admin-sessions.mjs';
import {createTeamStore} from '../mirpanel-admin/team/team-store.mjs';
import {createSellerFinance} from '../mirpanel-admin/team/seller-finance.mjs';
import {ensureSchema} from '../mirpanel-admin/community/schema-setup.mjs';
import {ensurePrivateSupport,supportStaff,supportCustomer} from '../mirpanel-admin/community/private-support.mjs';
import {SupportEvents} from '../mirpanel-admin/community/support-events.mjs';
import {createCatalogStorage} from '../mirpanel-admin/runtime-catalog-storage.mjs';
import {shopFixture} from './shop-test-fixture.mjs';

const f=await shopFixture();
const url=new URL('postgres://127.0.0.1');
Object.assign(url,{port:String(f.connection.port),username:f.connection.user,password:f.connection.password||'',pathname:'/'+f.database});
const env={COMMUNITY_DATABASE_URL:url.href,COMMUNITY_TEST:'true',MIRPANEL_PG_POOL_MAX:'4'};
const pool=databasePool(env);
const assertDrained=()=>{
 assert.equal(pool.waitingCount,0);
 assert(pool.totalCount<=4&&pool.totalCount>0);
 assert.equal(pool.idleCount,pool.totalCount);
};
try{
 assert.equal(databasePool(env),pool);
 assert.equal(pool.options.connectionTimeoutMillis,5000);
 assert.equal(pool.options.idleTimeoutMillis,10000);
 await pool.query('create table if not exists mirpanel_community.customer_read_staff(user_id text primary key,active boolean,support boolean)');
 const team=createTeamStore(async()=>pool),member=await team.create({role:'owner',login:'fixture-owner'},
  {login:'fixture-staff',role:'staff',password:'Test-Pass-123'});
 await ensurePrivateSupport(pool);
 const sessionId='a'.repeat(64),clock=Date.now();
 let calls=0;
 const sessionOptions={username:'fixture',password:'Test-Pass-123',secret:'fixture'};
 const admin=createAdminSessions({...sessionOptions,client:{rpc:async()=>{calls++;await pool.query('select 1');return {data:{expiresAt:new Date(clock+60000).toISOString()}};}}});
 const start=await supportCustomer(pool,{userId:'a'},'start');
 await supportCustomer(pool,{userId:'a'},'send',{threadId:start.thread.id,clientId:f.id(),body:'Synthetic support question'});
 let writes=0,leases=0;
 const originalQuery=pool.query.bind(pool);
 pool.query=(sql,...args)=>{if(String(sql).includes('last_seen_at)'))writes++;return originalQuery(sql,...args);};
 const checkout=pool.connect.bind(pool);
 pool.connect=(...args)=>{leases++;return checkout(...args);};
 const workload=Array.from({length:200},(_,i)=>i%3===0?admin.read(sessionId):i%3===1?team.heartbeat(member.id,30):supportStaff(pool,'owner','list'));
 const result=await Promise.all(workload);
 assert.equal(result.filter((_,i)=>i%3===0).length,calls);
 assert(result.filter((_,i)=>i%3===0).every(r=>r?.role==='admin'));
 assert(result.filter((_,i)=>i%3===1).every(Boolean));assert.equal(writes,1);
 assert(result.filter((_,i)=>i%3===2).every(r=>r.threads.length===1));
 assert(leases<100,'heartbeat and support list work must be coalesced');
 assertDrained();
 const seller=await team.create({role:'owner',login:'fixture-owner'},
  {login:'fixture-seller',role:'seller',password:'Test-Pass-123',products:['ordinary']});
 let started,release;
 const rateRequest=new Promise(resolve=>{started=resolve;}),rateRelease=new Promise(resolve=>{release=resolve;});
 const finance=createSellerFinance({getPool:async()=>pool,loadCatalog:async()=>{await pool.query('select 1');return {products:[]};},
  fetchRates:async()=>{started();await rateRelease;return Response.json({result:'success',rates:{INR:80,PKR:280}});}});
 const sellerReads=Promise.all(Array.from({length:8},()=>finance.orders({role:'seller',id:seller.id},'pending')));
 await Promise.race([rateRequest,sellerReads]);
 try{await pool.query('select 1');assertDrained();}finally{release();}
 await sellerReads;assertDrained();
 console.log('T1 PASS: 200 session/heartbeat/support calls, one heartbeat write, waiting=0, idle=total, max=4');

 const before=pool.totalCount;
 const failing=()=>withDatabaseTransaction(pool,c=>c.query('select 1/0'));
 for(let i=0;i<5;i++)await assert.rejects(failing(),{code:'22012'});
 const catalog=createCatalogStorage(env);
 await assert.rejects(catalog.save({sha:'fixture-error',source:null,verifiedAt:new Date().toISOString()}),{code:'23502'});
 for(let i=0;i<3;i++)await assert.rejects(supportStaff(pool,'owner','list',{}, {filter:'bad'}),{status:400});
 await assert.rejects(team.resetLoginLock({role:'owner'},f.id()),{status:404});
 const now=Date.now(),failed=await supportStaff(pool,'owner','count');assert.equal(failed.unanswered,1);
 await assert.rejects(ensureSchema(pool,'fixture-failure','select 1/0'),{code:'22012'});
 assert.equal(pool.totalCount,before);assertDrained();
 const events=new SupportEvents(pool);
 const response=Object.assign(new EventEmitter(),{writeHead(){},write(){},end(){this.emit('close');}});
 await events.open({},response,async()=>null);
 assert.equal(pool.idleCount,pool.totalCount-1);
 response.end();
 for(let i=0;i<30&&pool.idleCount!==pool.totalCount;i++)await delay(60);
 assertDrained();await events.close();
 const retries=[];
 let attempts=0;
 const retrying=createAdminSessions({...sessionOptions,wait:async ms=>retries.push(ms),client:{rpc:async()=>++attempts===1?
  {error:{code:'PGRST003'}}:{data:{expiresAt:new Date(now+60000).toISOString()}}}});
 assert.equal((await retrying.read(sessionId)).role,'admin');assert.deepEqual(retries,[300]);assert.equal(attempts,2);
 attempts=0;
 const blocked=createAdminSessions({...sessionOptions,wait:async()=>assert.fail('write retries are not allowed'),
  client:{rpc:async()=>{attempts++;return {error:{code:'PGRST003'}};}}});
 await assert.rejects(blocked.touch(sessionId),{code:'ADMIN_SESSION_STORE_UNAVAILABLE'});assert.equal(attempts,1);
 console.log('T2 PASS: transaction, catalog, support, team and schema failure paths drained; SSE close releases; read retries once');

 const source='create table if not exists mirpanel_community.test_schema_once(id int)';
 let setup=0;
 await Promise.all(Array.from({length:100},()=>ensureSchema(pool,'fixture-once',source,{seed:async()=>{setup++;}})));
 assert.equal(setup,1);const afterSetup=leases;
 await Promise.all(Array.from({length:100},()=>ensureSchema(pool,'fixture-once',source)));
 assert.equal(leases,afterSetup);assertDrained();
 console.log('T3 PASS: 100 concurrent schema calls, one setup; no later checkout');
}finally{await closeDatabasePool(env);await f.close();}
