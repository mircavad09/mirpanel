import test from 'node:test';
import assert from 'node:assert/strict';
import {createEpinbyOrders} from '../../mirpanel-admin/epinby-orders.mjs';
import {shopFixture} from '../../scripts/shop-test-fixture.mjs';

test('BT-2: catalog network wait occupies no seat and 459 mappings take one bulk statement',async()=>{
 let checkedOut=0,atRead,writes=0,units=0;
 const connection={last_status:'confirmed',webhook_secret_cipher:'fixture',api_key_cipher:'synthetic'};
 const db={
  async connect(){checkedOut++;return {query:db.query,release(){checkedOut--;}};},
  async query(sql,params){
   // The worker lease: its table is installed and the claim succeeds.
   if(sql.includes('pg_try_advisory_xact_lock(92700991)'))return {rows:[{acquired:true}]};
   if(sql.includes('insert into mirpanel_community.epinby_worker_lease'))return {rows:[{id:true}],rowCount:1};
   if(sql.includes('to_regclass'))return {rows:[{n:true}]};
   if(sql.includes('epinby_connection'))return {rows:[connection]};
   if(sql.includes('insert into mirpanel_community.api_mappings')){
    writes++;units+=sql.includes('jsonb_to_recordset')?JSON.parse(params[0]).length:1;
   }
   return {rows:[]};
  }
 };
 const orders=createEpinbyOrders({pool:async()=>db,loadCatalog:async()=>{
  atRead=checkedOut;
  return {products:Array.from({length:459},(_,n)=>({id:'epinby_'+(n+1),plans:[{id:'single'}],supplier:{provider:'epinby',productId:n+1,type:'VOUCHER',fields:[]}}))};
 },transport:async()=>assert.fail('empty synthetic queue must not call supplier')});
 await orders.drain();
 assert.equal(checkedOut,0);
 assert.equal(atRead,0);
 assert.equal(units,459);
 assert.equal(writes,1);
});

test('BT-2: PostgreSQL catalog refresh preserves last-plan settings, inactive rows and skips identical updates',async()=>{
 const f=await shopFixture();
 try{
  await f.pool.query(f.db.read('supabase/migrations/202611090901_api_integrations.sql').split('create table mirpanel_community.api_dispatches')[0]);
  await f.pool.query('create table mirpanel_community.epinby_order_units(id int);create table mirpanel_community.epinby_connection(id boolean,last_status text,api_key_cipher text,webhook_secret_cipher text)');
  await f.pool.query("insert into mirpanel_community.epinby_connection values(true,'confirmed','synthetic','synthetic')");
  const fixture={id:'epinby_1',plans:[{id:'one'},{id:'two',active:false},{id:'one',active:false}],supplier:{provider:'epinby',productId:1,type:'VOUCHER',fields:[]}};
  const worker=createEpinbyOrders({pool:async()=>f.pool,loadCatalog:async()=>({products:[fixture]})});
  const projection=()=>f.pool.query('select plan_key,active,settings,ctid::text pos from api_mappings order by plan_key').then(r=>r.rows);
  await worker.synchronize(f.pool);
  const initial=await projection();
  assert.deepEqual(initial.map(x=>[x.plan_key,x.active,x.settings.type]),[['one',false,'VOUCHER'],['two',false,'VOUCHER']]);
  await worker.synchronize(f.pool);
  assert.deepEqual(await projection(),initial);
  fixture.plans[2].active=true;
  await worker.synchronize(f.pool);
  const after=await projection();
  assert.equal(after[0].active,true);
  assert.deepEqual(after[1],initial[1]);
 }finally{await f.close();}
});
