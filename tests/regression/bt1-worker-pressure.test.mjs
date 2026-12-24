import test from 'node:test';
import assert from 'node:assert/strict';
import {adminDashboard,ensureDashboardIndexes} from '../../mirpanel-admin/community/admin-dashboard.mjs';
import {syncRoomSheetBatch} from '../../mirpanel-admin/community/netflix-room-sheet-sync.mjs';
import {writeNextSheetCustomerId} from '../../mirpanel-admin/community/netflix-sheet-customer-id.mjs';

test('dashboard burst leaves four slots for session, checkout and workers, without sharing a later result',async()=>{
 let running=0,peak=0,pending=0;
 const db={connect:async()=>({query:async()=>({rows:[{installed:true,acquired:true}]}),release(){}}),query:async sql=>{
  peak=Math.max(peak,++running);
  await new Promise(r=>setImmediate(r));running--;
  if(sql.includes('delivered_units'))pending++;
  if(sql.includes('to_regclass')&&sql.includes('customer_order_deliveries'))return {rows:[{name:true,cancellation:true,hold:true}]};
  if(sql.includes('delivered_units')){
   assert.doesNotMatch(sql,/to_jsonb\(o\)/);
   assert.match(sql,/o.fulfillment_cancellation is null/);
   assert.match(sql,/o.fulfillment_hold is distinct from 'renewal_scheduled'/);
   return {rows:[]};
  }
  return {rows:[{members:3,online:2,total:3,unpaid:0,cents:0,n:0}]};
 }};
 await ensureDashboardIndexes(db);
 const options={today:'2026-12-24'};
 const burst=await Promise.all(Array.from({length:4},()=>adminDashboard(db,options)));
 assert.equal(peak<=2,true,'peak='+peak);
 assert.equal(pending,1);
 assert.equal(burst.length,4);
 for(const data of burst){assert.equal(data.pendingOrders,0);assert.equal(data.stockWaiting,0);}
 await adminDashboard(db,options);
 assert.equal(pending,2);
});

test('Sheets preflight completes without a database client; the protected batch still checks its advisory lock',async()=>{
 const calls=[];
 const pool={query:async()=>({rowCount:1}),connect:async()=>{
  calls.push('connect');
  return {query:async sql=>{
   if(sql.includes('pg_try_advisory_xact_lock')){calls.push('lock');return {rows:[{locked:false}]};}
   calls.push(sql);
  },release(){calls.push('release');}};
 }};
 const client={async previewRooms(){calls.push('remote-read');},async open(){assert.fail('must not write when another worker owns the lock');}};
 const cursor=['group','key','room'];
 assert.equal(await syncRoomSheetBatch(pool,{},'synthetic',client,cursor),cursor);
 assert.deepEqual(calls,['remote-read','connect','begin','lock','rollback','release']);
 calls.length=0;
 pool.query=async()=>({rowCount:1});
 client.previewCustomerId=client.previewRooms;
 assert.equal(await writeNextSheetCustomerId(pool,{},client),false);
 assert.deepEqual(calls,['remote-read','connect','begin','lock','commit','release']);
 calls.length=0;
 pool.query=async()=>({rowCount:0});
 assert.equal(await writeNextSheetCustomerId(pool,{},client),false);
 assert.deepEqual(calls,[]);
});
