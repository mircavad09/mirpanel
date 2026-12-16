import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import pg from '../mirpanel-admin/node_modules/pg/lib/index.js';
import {ensureSchema,startupSchema} from '../mirpanel-admin/community/schema-setup.mjs';
import {ensureEpointFeeSchema} from '../mirpanel-admin/epoint-schema.mjs';
import {ensureEpointPurchases} from '../mirpanel-admin/epoint-purchase.mjs';
import {startupUnavailable} from '../mirpanel-admin/deploy-startup.mjs';

const key='deploy-process-fixture';
const sql='create table if not exists mirpanel_community.deploy_process_fixture(id int);';
const changed=sql+'\ncreate table if not exists mirpanel_community.deploy_process_fixture_v2(id int);';
const hash=s=>createHash('sha256').update(s).digest('hex');
const read=name=>readFile(new URL('../mirpanel-admin/community/'+name+'.sql',import.meta.url),'utf8');
const feeSource=async(name,edit)=>{const source=await read(name);return edit&&name==='payment-fees'?source.replace('PAYMENT_FEE_IMMUTABLE','PAYMENT_FEE_IMMUTABLE_SYNTHETIC_V2'):source;};
const holdSql="begin; set local idle_in_transaction_session_timeout='20s'; select pg_advisory_xact_lock(92700991); select 1 from mirpanel_community.deploy_process_fixture";

if(process.argv.includes('--child')){
 let pool,held;
 process.on('message',async ({id,kind,connection,edit})=>{
  const out={id,pid:process.pid,ddl:0,adopts:0};
  try{
   pool??=new pg.Pool({...connection,max:3,connectionTimeoutMillis:2500,options:'-c lock_timeout=100ms -c statement_timeout=5000'});
   if(kind==='hold'){
    held=await pool.connect();await held.query(holdSql);
    out.backend=(await held.query('select pg_backend_pid() pid')).rows[0].pid;
   }else if(kind==='traffic'){
    out.codes=[];
    for(let i=0;i<24;i++){
     try{await pool.query('insert into mirpanel_community.deploy_process_fixture values($1)',[i]);await pool.query('select count(*) from mirpanel_community.deploy_process_fixture');}
     catch(e){out.codes.push(e.code);}
     await new Promise(resolve=>setTimeout(resolve,30));
    }
   }else if(kind==='release'){
    await held.query('rollback');held.release();held=null;
   }else{
    const tracked={
     query:(...args)=>pool.query(...args),
     async connect(){
      const c=await pool.connect();
      return {query(...args){const text=args[0];if(/\bcreate\s+(?:table|trigger)\b/i.test(text))out.ddl++;if(text==='select true as installed')out.adopts++;return c.query(...args);},release(error){c.release(error);}};
     }
    };
    out.backend=(await pool.query('select pg_backend_pid() pid')).rows[0].pid;
    if(kind==='fee')await startupSchema(()=>ensureEpointFeeSchema(tracked,name=>feeSource(name,edit)));
    else await startupSchema(()=>ensureSchema(tracked,key,edit?changed:sql,{adopt:'select true as installed'}));
   }
  }catch(e){out.code=e.code||e.name;out.cause=e.cause?.code;out.message=e.message;}
  process.send(out);
 });
}else{
 const {shopFixture}=await import('./shop-test-fixture.mjs');
 const f=await shopFixture(),children=new Set();
 const launch=()=>{
  const child=fork(fileURLToPath(import.meta.url),['--child'],{stdio:['ignore','ignore','inherit','ipc']});
  children.add(child);
  let n=0;
  return {child,run(kind,edit=false){return new Promise((resolve,reject)=>{
   const id=++n,timer=setTimeout(()=>{child.kill();reject(Error('Process timeout: '+kind));},9000);
   child.once('message',out=>{clearTimeout(timer);assert.equal(out.id,id);resolve(out);});
   child.send({id,kind,edit,connection:f.connection});
  });}};
 };
 const version=async name=>(await f.pool.query('select version from mirpanel_community.runtime_schema_versions where name=$1',[name])).rows[0]?.version;
 const ok=out=>{assert.equal(out.code,undefined,JSON.stringify(out));return out;};
 try{
  // Bootstrap without adoption so the first SQL body is applied.
  await ensureSchema(f.pool,key,sql);
  const a=launch(),b=launch();
  const held=ok(await a.run('hold'));
  const same=ok(await b.run('schema'));
  assert.notEqual(held.pid,same.pid);assert.notEqual(held.backend,same.backend);
  assert.equal(same.ddl,0);assert.equal(same.adopts,0);assert.equal(await version(key),hash(sql));
  const [blocked,traffic]=await Promise.all([b.run('schema',true),a.run('traffic')]);
  assert.equal(blocked.code,'SCHEMA_DEFERRED');assert.equal(blocked.ddl,0);assert.equal(blocked.adopts,0);
  assert.deepEqual(ok(traffic).codes,[]);assert.equal(await version(key),hash(sql));
  assert.deepEqual(startupUnavailable('/api/payments/shop/checkout',false),{code:'SCHEMA_NOT_READY',error:'Ödəniş müvəqqəti əlçatmazdır, bir az sonra yenidən cəhd edin'});
  assert.deepEqual(startupUnavailable('/api/payments/epoint/result',false),startupUnavailable('/api/payments/shop/checkout',false));
  assert.equal(startupUnavailable('/api/payments/shop/checkout',true),null);
  console.log('L2 PASS: two OS processes / PostgreSQL backends; 48 traffic statements, 55P03=0; same hash 0 DDL; changed hash deferred');
  ok(await a.run('release'));
  const retry=launch();
  const installed=ok(await retry.run('schema',true));
  assert.equal(installed.ddl,1);assert.equal(installed.adopts,0);assert.equal(await version(key),hash(changed));
  assert.equal(ok(await launch().run('schema',true)).ddl,0);
  assert.ok((await f.pool.query("select to_regclass('mirpanel_community.deploy_process_fixture_v2') as present")).rows[0].present);
  console.log('L3 PASS: one-line SQL change applied exactly once and recorded as SHA-256');

  await ensureEpointPurchases(f.pool);
  const feeKey='epoint-result-fees-v1';
  const original=hash((await Promise.all(['topup-finance','payment-fees'].map(read))).join('\n'));
  const revised=hash((await Promise.all(['topup-finance','payment-fees'].map(name=>feeSource(name,true)))).join('\n'));
  assert.notEqual(original,revised);assert.equal(await version(feeKey),original);
  assert.equal(ok(await launch().run('fee')).ddl,0);
  assert.equal(ok(await launch().run('fee',true)).ddl,1);
  assert.equal(await version(feeKey),revised);
  const trigger=async()=> (await f.pool.query(`select t.tgenabled,p.prosrc from pg_trigger t join pg_proc p on p.oid=t.tgfoid
   where t.tgrelid='mirpanel_community.payment_fee_snapshots'::regclass and t.tgname='payment_fee_immutable'`)).rows[0];
  assert.match((await trigger()).prosrc,/PAYMENT_FEE_IMMUTABLE_SYNTHETIC_V2/);
  assert.equal(ok(await launch().run('fee',true)).ddl,0);

  // Deliberate corruption in the disposable fixture only; deploy code uses the existing SQL.
  await f.pool.query('alter table mirpanel_community.payment_fee_snapshots disable trigger payment_fee_immutable');
  assert.equal((await trigger()).tgenabled,'D');
  assert.equal(ok(await launch().run('fee',true)).ddl,1);
  assert.equal((await trigger()).tgenabled,'O');assert.equal(await version(feeKey),revised);
  assert.equal(ok(await launch().run('fee',true)).ddl,0);
  await f.pool.query('update mirpanel_community.runtime_schema_versions set name=$2 where name=$1',[feeKey,'prior-fixture-fees']);
  await f.pool.query('alter table mirpanel_community.payment_fee_snapshots disable trigger payment_fee_immutable');
  assert.equal(ok(await launch().run('fee',true)).ddl,1,'initial adoption must reject a disabled guard');
  assert.equal((await trigger()).tgenabled,'O');assert.equal(await version(feeKey),revised);
  console.log('HASH/GUARDS PASS: edited payment-fees.sql deployed once; disabled trigger restored at unchanged hash and rejected on initial adoption');
 }finally{
  for(const child of children)if(child.exitCode===null)child.kill();
  await f.close();
 }
}
