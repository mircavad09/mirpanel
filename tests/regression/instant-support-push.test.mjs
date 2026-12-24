import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createECDH} from 'node:crypto';
import {fork} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import pg from '../../mirpanel-admin/node_modules/pg/lib/index.js';
import {shopFixture} from '../../scripts/shop-test-fixture.mjs';
import {supportPushContent,recordAdminSupportPush} from '../../mirpanel-admin/admin-support-push.mjs';
import {createAdminPush} from '../../mirpanel-admin/admin-push.mjs';
import {createPaymentSecurity} from '../../mirpanel-admin/payment-security.mjs';
import {databasePool,workerDatabasePool,closeDatabasePool,poolStats} from '../../mirpanel-admin/database-pool.mjs';
import {ensurePrivateSupport,supportCustomer} from '../../mirpanel-admin/community/private-support.mjs';
import {createTeamStore} from '../../mirpanel-admin/team/team-store.mjs';
import {publishTopupNotice} from '../../mirpanel-admin/community/balance-chat.mjs';

if(process.argv.includes('--push-child')){
 process.once('message',async({connection,keys,binding})=>{
  const pool=new pg.Pool({...connection,max:6,options:'-c search_path=mirpanel_community,public'});
  const worker=createAdminPush({pool:async()=>pool,security:createPaymentSecurity(keys),binding,
   send:async(_,json)=>{await delay(25);process.send({id:JSON.parse(json).id});}});
  try{await worker.wakeSupport();}finally{await worker.stop();await pool.end();process.disconnect();}
 });
}else{
test('Apple displays the text in the notification body',()=>{
 assert.deepEqual(supportPushContent({name:'Test Nümunə',body:'Sınaq mətni'},'web.push.apple.com'),
  {title:'Test Nümunə',body:'Sınaq mətni',icon:'/push-icon-192.png'});
});

test('commits wake the main pool without polling; burst, retry, viewer leases and process races are safe',{timeout:45000},async()=>{
 const f=await shopFixture(),keys={encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')};
 const binding='a'.repeat(64),connection=new URL('postgresql://127.0.0.1');
 connection.port=f.connection.port;connection.username=f.connection.user;connection.pathname='/'+f.database;
 if(f.connection.password)connection.password=f.connection.password;
 const env={COMMUNITY_DATABASE_URL:connection.href,COMMUNITY_TEST:'true',PG_WORKER_POOL_MAX:'2',PG_WEB_POOL_MAX:'6'};
 const main=databasePool(env),bg=workerDatabasePool(env);
 const commit=new Map(),sent=[],attempted=[],holds=[];let pending,queryCount=0,failId,unblockTopup,unblockDevice,slowId,slowEndpoint;
 const wrapped={connect:()=>main.connect(),async query(...args){
  assert.equal(++queryCount,1);
  try{return await main.query(...args);}finally{queryCount--;}
 }};
 const worker=createAdminPush({pool:async()=>wrapped,workerPool:async()=>bg,security:createPaymentSecurity(keys),binding,
  send:async(subscription,json)=>{
   const p=JSON.parse(json);
   if(!p.kind&&unblockTopup){await unblockTopup.promise;return;}
   if(p.kind!=='support')return;
   const arrival={...p,wait:Date.now()-(commit.get(p.id)??Date.now()),device:new URL(subscription.endpoint).pathname};
   attempted.push(arrival);
   if(p.id===failId&&attempted.filter(x=>x.id===failId).length===1)throw Object.assign(Error('fixture'),{statusCode:503,headers:{'retry-after':'1'}});
   if(p.id===slowId&&arrival.device===slowEndpoint)await unblockDevice.promise;
   sent.push(arrival);
  }});
 const waitFor=async predicate=>{for(let i=0;i<700;i++){const value=predicate();if(value)return value;await delay(5);}throw Error('Fixture notification did not arrive');};
 const latch=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};
 const customerOptions={allowAI:false,onPanelPush:(id,at)=>{commit.set(id,at);return worker.wakeSupport(id,at);}};
 const send=async(user,thread,body,extra={},options=customerOptions)=>{
  const clientId=f.id();
  const data=await supportCustomer(main,{userId:user},'send',{threadId:thread,clientId,body,...extra},{},options);
  assert.equal(data.acceptedClientId,clientId);
  return (await main.query('select id from support_messages where thread_id=$1 and client_id=$2',[thread,clientId])).rows[0].id;
 };
 try{
  await f.pool.query('create table public.admin_sessions(token_hash text primary key,auth_binding text,expires_at timestamptz)');
  await f.pool.query(readFileSync('supabase/migrations/202611100003_admin_topup_push.sql','utf8'));
  await ensurePrivateSupport(main);
  await createTeamStore(async()=>main).ready();
  await f.pool.query("insert into \"user\"(id,name,email,\"emailVerified\") values('c','Test Nümunə','numune@example.com',true)");
  const threads={};
  for(const user of ['a','b','c'])threads[user]=(await supportCustomer(main,{userId:user},'start',{},{},{allowAI:false})).thread.id;
  const old=f.id();
  await main.query("insert into support_messages(id,thread_id,client_id,sender,body) values($1,$2,$3,'customer','legacy fixture')",[old,threads.a,f.id()]);
  const ecdh=createECDH('prime256v1');ecdh.generateKeys();
  const register=async(path,host='web.push.apple.com')=>worker.handle({request:{method:'POST'},response:{},scope:{hash:'b'.repeat(64),binding},owner:'owner',
   json:(_,status)=>assert.equal(status,200),body:async()=>({action:'register',subscription:{endpoint:'https://'+host+path,
    keys:{p256dh:ecdh.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')}}})});
  await register('/fixture');
  // A queued job for an older message remains in the DB but is never replayed.
  await main.query(`insert into admin_support_push_jobs(message_id,endpoint_hash,thread_id)
   select $1,endpoint_hash,$2 from admin_push_devices`,[old,threads.a]);
  const measurements=[];
  const measure=async(user,body)=>{
   const id=await send(user,threads[user],body);
   const event=await waitFor(()=>sent.find(x=>x.id===id));
   assert.equal(event.body,body);assert.doesNotMatch(event.title,/\n/);assert.ok(commit.has(id));measurements.push(event.wait);
   return id;
  };
  await measure('a','Normal fixture');
  holds.push(await bg.connect(),await bg.connect());
  pending=bg.query('select 1');
  assert.equal(poolStats(env).max,6);
  assert.ok(poolStats(env).waiting>=1);
  for(let i=0;i<30;i++)await measure(i%2?'c':'a','Fixture '+i);
  const sorted=measurements.slice(1).sort((a,b)=>a-b);
  const percentile=p=>sorted[Math.ceil(sorted.length*p)-1];
  assert.ok(percentile(.95)<=2000);
  console.log('Support fixture under background load (30): p50='+percentile(.5)+' ms; p95='+percentile(.95)+' ms');
  holds.splice(0).forEach(client=>client.release());await pending;
  const burstStart=Date.now();
  const burst=[];
  for(let i=0;i<3;i++)burst.push(await send('b',threads.b,'Burst '+i,i===1?{replyTo:burst[0]}:{}));
  assert.ok(Date.now()-burstStart<1000);
  await waitFor(()=>burst.every(id=>sent.some(x=>x.id===id)));
  assert.deepEqual(sent.filter(x=>burst.includes(x.id)).map(x=>[x.id,x.body]),burst.map((id,i)=>[id,'Burst '+i]));
  assert.ok(!sent.some(x=>x.id===old));
  // Setting an AFTER INSERT constraint which fails at commit proves that neither
  // the callback nor a worker scan can observe an uncommitted notification.
  await f.pool.query(`create function synthetic_push_rollback() returns trigger language plpgsql as $$
   begin if new.body='Synthetic rollback' then raise exception 'fixture rollback'; end if; return new; end $$;
   create constraint trigger synthetic_push_rollback after insert on support_messages deferrable initially deferred
   for each row execute function synthetic_push_rollback()`);
  const committed=commit.size;
  await assert.rejects(send('a',threads.a,'Synthetic rollback'),{code:'P0001'});
  await worker.wakeSupport();assert.equal(commit.size,committed);
  for(const [mime,expected] of [['image/jpeg','Şəkil göndərdi'],['application/pdf','Fayl göndərdi']]){
   const file=f.id();
   await main.query("insert into support_files(id,thread_id,client_id,uploader,mime,name,sha,bytes) values($1,$2,$3,'customer',$4,'fixture','fixture',$5)",[file,threads.b,f.id(),mime,Buffer.from([1])]);
   const id=await send('b',threads.b,'Attachment',{attachmentId:file});
   assert.equal((await waitFor(()=>sent.find(x=>x.id===id))).body,expected);
  }
  const clientId=f.id();
  const product=await supportCustomer(main,{userId:'b'},'product-request',{productName:'Synthetic product',clientId},{},customerOptions);
  assert.ok(product.productRequestId);
  const request=(await main.query('select message_id from support_product_requests where id=$1',[product.productRequestId])).rows[0].message_id;
  assert.match((await waitFor(()=>sent.find(x=>x.id===request))).body,/Synthetic product/);
  await assert.rejects(supportCustomer(main,{guestHash:'e'.repeat(64)},'send',{},{},customerOptions),{code:'SUPPORT_LOGIN_REQUIRED'});
  const lease={thread:threads.b,viewer:'owner',tab:f.id(),turn:1,idle:19000};
  await recordAdminSupportPush(main,'view',lease);
  const muted=await send('b',threads.b,'Active view');
  await worker.wakeSupport();assert.ok(!sent.some(x=>x.id===muted));
  await recordAdminSupportPush(main,'view',{...lease,turn:2,idle:20001});
  const idle=await send('b',threads.b,'Idle view');await waitFor(()=>sent.some(x=>x.id===idle));
  await recordAdminSupportPush(main,'view',{...lease,turn:3,thread:null,idle:0});
  // Queue the first message without a wake until the test has installed the 503 fixture.
  failId=await send('b',threads.b,'First attempt',{}, {allowAI:false});
  await worker.wakeSupport();
  assert.equal(attempted.filter(x=>x.id===failId).length,1);
  const next=await send('b',threads.b,'Second attempt');
  await waitFor(()=>sent.some(x=>x.id===next));assert.ok(!sent.some(x=>x.id===failId));
  await delay(1050);await worker.wakeSupport();
  assert.equal(sent.filter(x=>x.id===failId).length,1);assert.equal(sent.filter(x=>x.id===next).length,1);
  await register('/other','fcm.googleapis.com');
  slowEndpoint='/fixture';unblockDevice=latch();
  slowId=await send('a',threads.a,'Slow other device',{}, {allowAI:false});
  void worker.wakeSupport();
  await waitFor(()=>sent.some(x=>x.id===slowId&&x.device==='/other'));
  assert.ok(!sent.some(x=>x.id===slowId&&x.device===slowEndpoint));
  // The fast device must finish its own write before sampling the slow one.
  const fastDone=async()=> (await main.query("select count(*)::int n from admin_support_push_jobs where message_id=$1 and state='sent'",[slowId])).rows[0].n;
  for(let i=0;i<100&&!await fastDone();i++)await delay(10);
  assert.equal(await fastDone(),1);
  await waitFor(()=>queryCount===0&&poolStats(env).active===0);
  assert.equal(poolStats(env).active,0,'the outstanding device request holds no PostgreSQL connection');
  unblockDevice.resolve();await worker.wakeSupport();
  // Keep the top-up provider request in flight while support drains independently.
  const {id:topup}=await f.shop.topup({user:'a'},{amount:'20',methodId:f.method,requestId:f.id()});
  const receipt={path:'topup/'+topup+'/test.png',size:3,mimeType:'image/png'};
  f.files.set(receipt.path,Buffer.from('abc'));await f.shop.savedReceipt({user:'a'},null,'topup',topup,receipt);
  await f.shop.submitTopup({user:'a'},topup);
  const topupClient=await main.connect();
  try{await topupClient.query('begin');await publishTopupNotice(topupClient,{id:topup,user_id:'a',requested_cents:2000});await topupClient.query('commit');}
  catch(error){await topupClient.query('rollback');throw error;}finally{topupClient.release();}
  unblockTopup=latch();const both=worker.wake();
  for(let i=0;i<200;i++){const result=await main.query("select 1 from admin_topup_push where topup_id=$1 and state='sending'",[topup]);if(result.rowCount)break;if(i===199)assert.fail('Top-up fixture did not start');await delay(10);}
  const independent=await send('a',threads.a,'Independent support',{orderEventId:'topup:'+topup});
  await waitFor(()=>sent.some(x=>x.id===independent));unblockTopup.resolve();await both;
  // Race two fresh operating-system processes and a restart, with no periodic worker.
  const once=await send('b',threads.b,'Process race',{}, {allowAI:false});
  const runChild=()=>new Promise((resolve,reject)=>{
   const child=fork(new URL(import.meta.url),['--push-child'],{execArgv:[]});
   const received=[];child.on('message',event=>received.push(event.id));child.on('error',reject);
   const stop=setTimeout(()=>{child.kill();reject(Error('Child push drain timed out'));},9000);
   child.once('exit',status=>{clearTimeout(stop);status===0?resolve(received):reject(Error('Child push drain failed'));});
   child.send({connection:f.connection,keys,binding});
  });
  assert.deepEqual((await Promise.all([runChild(),runChild()])).flat().sort(),[once,once]);
  assert.deepEqual(await runChild(),[]);
 }finally{
  holds.splice(0).forEach(client=>client.release());unblockTopup?.resolve();unblockDevice?.resolve();
  await worker.stop();await closeDatabasePool(env);await f.close();
 }
});
}
