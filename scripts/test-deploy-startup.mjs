import assert from 'node:assert/strict';
import http from 'node:http';
import pg from '../mirpanel-admin/node_modules/pg/lib/index.js';
import {shopFixture} from './shop-test-fixture.mjs';
import {ensureSchema,startupSchema} from '../mirpanel-admin/community/schema-setup.mjs';
import {createDeployStartup,installDeployShutdown} from '../mirpanel-admin/deploy-startup.mjs';

const f=await shopFixture();
const independent=new pg.Pool({...f.connection,max:4,options:'-c search_path=mirpanel_community,public'});
const writes=[];
const observe=pool=>({
 query:(...args)=>pool.query(...args),
 async connect(){
  const c=await pool.connect();
  return {query(...args){if(/\bcreate\s+(?:table|index)\b/i.test(args[0]))writes.push(args[0]);return c.query(...args);},release:error=>c.release(error)};
 }
});
const a=observe(f.pool),b=observe(independent);
const source='create table if not exists mirpanel_community.deploy_startup_fixture(id int);';
const schema=pool=>startupSchema(()=>ensureSchema(pool,'deployment-fixture-v1',source));
let startup,server;
try{
 await schema(a);
 const initial=writes.length;
 await schema(b);
 assert.equal(writes.length,initial,'second process executes no DDL');console.log('L1 PASS');
 const index='mirpanel_community.deploy_startup_fixture_idx';
 const opts={cooldownMs:1000,indexes:[[index,'create index concurrently if not exists deploy_startup_fixture_idx on mirpanel_community.deploy_startup_fixture(id)']]};
 const acquired=await f.pool.connect();
 await acquired.query('begin;select pg_advisory_xact_lock(92700991);select * from mirpanel_community.deploy_startup_fixture');
 const warnings=[];
 let done;
 const deferred=createDeployStartup({retryMs:1200,log:{warn:(...x)=>warnings.push(x.join(' '))},prepare:()=>ensureSchema(b,'deployment-fixture-v2',source+'\n-- v2',opts)});
 done=deferred.start();
 try{
  await Promise.all(Array.from({length:12},()=>independent.query('select count(*) from mirpanel_community.deploy_startup_fixture')));
  await new Promise(resolve=>setTimeout(resolve,800));
  assert.equal(deferred.ready(),false);
  assert.deepEqual(warnings,['SCHEMA_DEFERRED name=deployment-fixture-v2']);
  assert.equal(writes.length,initial);
 }finally{await acquired.query('rollback');acquired.release();}
 await Promise.race([done,new Promise((_,reject)=>setTimeout(()=>reject(Error('Deferred schema did not become ready: '+warnings.join(', '))),8000).unref())]);
 assert.equal(deferred.ready(),true);await deferred.stop();
 assert.equal(writes.length,initial+1);
 assert.equal((await f.pool.query("select count(*)::int n from runtime_schema_versions where name='deployment-fixture-v2'")).rows[0].n,1);
 assert.equal((await f.pool.query('select indisvalid from pg_index where indexrelid=to_regclass($1)',[index])).rows[0].indisvalid,true);
 console.log('L2/L3 PASS: independent pools; long transaction, nonblocking traffic, deferred setup and one applied version');
 let resolveStart,requestEntered,releaseRequest;
 const started=new Promise(r=>{resolveStart=r;});
 const entered=new Promise(r=>{requestEntered=r;});
 const unblock=new Promise(r=>{releaseRequest=r;});
 server=http.createServer(async(req,res)=>{
  if(req.url==='/healthz'){res.statusCode=startup.ready()?200:503;return res.end();}
  requestEntered();await unblock;await f.pool.query('select 1');res.end('drained');
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port,at=Date.now();
 startup=createDeployStartup({prepare:()=>schema(a),delay:()=>10000,workers:[{name:'synthetic',start:()=>resolveStart(Date.now())}]});
 assert.equal((await fetch(base+'/healthz')).status,503);
 await startup.start();assert.equal((await fetch(base+'/healthz')).status,200);
 assert.ok((await started)-at>=10000);console.log('L4 PASS');
 const ongoing=fetch(base+'/test').then(r=>r.text());await entered;
 let exitCode;
 const signal=installDeployShutdown(server,startup,()=>independent.end(),{exit:code=>{exitCode=code;}});
 const stamp=Date.now();
 process.once('SIGTERM',signal);process.emit('SIGTERM');
 assert.equal(server.listening,false);releaseRequest();assert.equal(await ongoing,'drained');
 await signal();assert.equal(exitCode,0);assert.ok(Date.now()-stamp<25000);
 console.log('L5 PASS: SIGTERM handler closes listener and drains an in-flight request before pool close');
}finally{
 await startup?.stop();if(server?.listening)await new Promise(r=>server.close(r));
 if(!independent.ending)await independent.end();await f.close();
}
