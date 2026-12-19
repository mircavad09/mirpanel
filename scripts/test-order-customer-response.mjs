import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {orderResponseTimes,compareResponseOrders,WAITING_CUSTOMER} from '../mirpanel-admin/team/order-info-state.mjs';
import {createTeamStore} from '../mirpanel-admin/team/team-store.mjs';
import {createTeamV2} from '../mirpanel-admin/team/team-v2.mjs';
import {adminDelivery} from '../mirpanel-admin/community/order-delivery.mjs';
import {cancelFulfillment} from '../mirpanel-admin/community/fulfillment-cancellation.mjs';
import {allocateReadyStock} from '../mirpanel-admin/community/ready-stock.mjs';
registerHooks({load(url,ctx,next){
 const entry=next(url,ctx);
 return url.endsWith('/community/owner-auth.mjs')?{...entry,source:String(entry.source).replace(/export const OWNER_EMAIL='[^']+';/,"export const OWNER_EMAIL='owner@example.test';")}:entry;
}});
const {supportAdminFixture}=await import('./support-admin-fixture.mjs');
const f=await supportAdminFixture(),{pool,security}=f;
try{
 await createTeamStore(async()=>pool).list();
 const v2=createTeamV2(async()=>pool,{security}),actor={id:null,role:'owner',login:'synthetic'};
 const ids=[await f.order('a',{title:'Spotify Premium (Öz hesabınız)'}),await f.order('a',{title:'CapCut'})];
 const load=async list=>(await pool.query('select * from public.payment_orders where id=any($1::uuid[])',[list])).rows;
 const sorted=async list=>{
  const rows=await load(list),map=await orderResponseTimes(pool,list);
  return rows.sort((a,b)=>compareResponseOrders(a,b,map)).map(row=>row.id);
 };
 const [own,stock]=ids;
 await pool.query("update public.payment_orders set created_at=clock_timestamp()-interval '2 hours',approved_at=clock_timestamp()-interval '2 hours' where id=$1",[own]);
 await pool.query("update public.payment_orders set created_at=clock_timestamp()-interval '1 hour',approved_at=clock_timestamp()-interval '1 hour' where id=$1",[stock]);
 await v2.report(actor,(await load([own]))[0],{reason:'password',note:'Sınaq'});
 assert.deepEqual(await sorted(ids),[stock,own]);
 assert.equal((await v2.states([own]))[own].statusLabel.az,WAITING_CUSTOMER);
 await assert.rejects(adminDelivery(pool,security,'synthetic',own,{requestId:f.id(),line:0,quantity:1,message:'Sınaq'}),{status:409,message:WAITING_CUSTOMER});
 await pool.query('create table if not exists mirpanel_community.ready_stock_release(id boolean primary key,enabled boolean)');
 await pool.query('insert into mirpanel_community.ready_stock_release values(true,true) on conflict do nothing');
 await v2.report(actor,(await load([stock]))[0],{reason:'other',note:'Sınaq'});
 const c=await pool.connect();try{
  await c.query('begin');
  assert.equal(await allocateReadyStock(c,()=>{throw Error('Must not allocate');},stock,[]),undefined);
  await c.query('rollback');
 }finally{c.release();}
 assert.equal((await pool.query('select count(*)::int n from mirpanel_community.customer_order_deliveries where order_id=$1',[stock])).rows[0].n,0);
 await pool.query("update mirpanel_community.order_info_requests set problem_requested_at=clock_timestamp()-interval '1 minute' where order_id=$1",[stock]);
 await v2.customerUpdate('a',own,{password:'Test-Pass-123'});
 assert.equal((await sorted(ids))[0],own);
 const next=[await f.order('a'),await f.order('a')];
 await pool.query("update public.payment_orders set created_at=clock_timestamp()+interval '1 minute',approved_at=clock_timestamp()+interval '1 minute' where id=any($1::uuid[])",[next]);
 assert.equal((await sorted([...ids,...next]))[2],own);
 await v2.report(actor,(await load([own]))[0],{reason:'password',note:'Sınaq'});
 assert.deepEqual((await sorted([...ids,...next])).slice(2),[own,stock]);
 const times=await orderResponseTimes(pool,ids);
 assert(times.get(own).requested_at&&times.get(own).responded_at);
 const pendingCancel=next[0];
 for(const orderId of [own,pendingCancel]){
  const preview=await cancelFulfillment(pool,'synthetic',orderId,null);
  assert.equal(preview.full,true);
  assert.equal((await cancelFulfillment(pool,'synthetic',orderId,{previewToken:preview.previewToken,reason:'Sınaq'})).ok,true);
 }
 console.log('PASS cancellation for waiting and preparing');
 const mixed=await f.order('a');
 const snapshot={cartVersion:2,items:[{productId:'capcut',title:'Synthetic CapCut',planName:'1 month',quantity:1},{productId:'spotify',title:'Synthetic Spotify',planName:'3 months',quantity:2}]};
 await pool.query('update public.payment_orders set checkout_snapshot=$2 where id=$1',[mixed,JSON.stringify(snapshot)]);
 const mixedOrder=(await load([mixed]))[0],scope=mixed+':1:1';
 await assert.rejects(v2.report(actor,mixedOrder,{reason:'password',note:'Sınaq',productLineId:own+':1:1'}),{status:400});
 await assert.rejects(v2.report(actor,mixedOrder,{reason:'password',note:'Sınaq'}),{status:400});
 assert.equal((await v2.passwordDefaults(mixedOrder)).products.length,3);
 await v2.report(actor,mixedOrder,{reason:'password',note:'Sınaq',productLineId:scope});
 const request=(await v2.customerRequests('a')).find(r=>r.orderId===mixed);
 assert.equal(request.product,'Synthetic Spotify');
 assert.equal(request.productLineId,scope);
 await assert.rejects(v2.customerUpdate('a',mixed,{password:'Test-Pass-123',productLineId:own+':1:1'}),{status:400});
 await v2.customerUpdate('a',mixed,{password:'Test-Pass-123',productLineId:scope});
 console.log('PASS mixed order, distinct account slot, rejects foreign line and stores only selected response');
 const deliveredId=await f.order('a',{title:'Sınaq məhsulu'});
 await v2.report(actor,(await load([deliveredId]))[0],{reason:'other',note:'Sınaq'});
 await v2.customerUpdate('a',deliveredId,{email:'numune@example.com'});
 await adminDelivery(pool,security,'synthetic',deliveredId,{requestId:f.id(),line:0,quantity:1,message:'Sınaq təhvil'});
 assert.equal((await pool.query('select count(*)::int n from mirpanel_community.customer_order_deliveries where order_id=$1',[deliveredId])).rows[0].n,1);
 const held=await f.order('a',{title:'Spotify Premium (Öz hesabınız)'});
 await pool.query('alter table public.payment_orders add column if not exists fulfillment_hold text, add column if not exists release_at timestamptz');
 await pool.query("update public.payment_orders set fulfillment_hold='renewal_scheduled',release_at=clock_timestamp()+interval '7 days',checkout_snapshot=$2 where id=$1",
  [held,{cartVersion:2,items:[{productId:'spotify',title:'Synthetic Spotify',planName:'1 month',quantity:1,renewalKind:'existing'}]}]);
 const heldFields=async()=>(await pool.query('select fulfillment_hold,release_at::text from public.payment_orders where id=$1',[held])).rows[0];
 const before=await heldFields();
 await v2.report(actor,(await load([held]))[0],{reason:'password',note:'Sınaq'});
 assert.equal((await v2.states([held]))[held].statusLabel.az,WAITING_CUSTOMER);
 const correction=(await v2.customerRequests('a')).find(r=>r.orderId===held);
 assert.equal(correction.reason,'password');
 assert.deepEqual(await heldFields(),before);
 await v2.customerUpdate('a',held,{password:'Test-Pass-123'});
 assert.equal((await v2.states([held]))[held].customerUpdated,true);
 assert.deepEqual(await heldFields(),before);
 assert.equal((await pool.query('select count(*)::int n from mirpanel_community.customer_order_deliveries where order_id=$1',[held])).rows[0].n,0);
 console.log('PASS waiting labels, direct delivery guard, automatic allocation guard, response order, two newer orders, repeated report, historical response timestamp');
}finally{await f.close();}
