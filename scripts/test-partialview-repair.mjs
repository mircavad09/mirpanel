import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import pg from '../mirpanel-admin/node_modules/pg/lib/index.js';
import {shopFixture} from './shop-test-fixture.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {ownerCodes} from '../mirpanel-admin/community/order-delivery.mjs';
import {createAccountOrders} from '../mirpanel-admin/account-orders.mjs';
import {ensurePartialNetflixRepair,repairPartialNetflixOrder,partialNetflixRepairPreview} from '../mirpanel-admin/community/partial-netflix-repair.mjs';
import {reportOrderFinance} from '../mirpanel-admin/payment-order-report.mjs';

const fixture=await shopFixture(),{pool,id,method}=fixture;
const security=createPaymentSecurity({encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')});
const log={info(){},warn(message){warnings.push(message);}},warnings=[];
const independent=new pg.Pool({...fixture.connection,options:'-c search_path=mirpanel_community,public'});
try{
 await pool.query(fixture.db.read('supabase/migrations/202611090911_fulfillment_cancellation.sql'));
 await pool.query('create table if not exists mirpanel_community.netflix_room_units(id uuid primary key,delivery_id uuid unique,availability text)');
 async function make(code){
  const orderId=id(),reservation=id(),deliveries=[id(),id()];
  await pool.query(`insert into payment_reservations(id,method_id,product_id,plan_id,amount,idempotency_key,expires_at)
   values($1,$2,'netflix','one',11.98,$3,now()+interval '10 minutes')`,[reservation,method,id()]);
  await pool.query(`insert into public.payment_orders(id,order_code,product_id,product_title,plan_name,quantity,amount,currency,status,payment_source,payment_confirmed,
   checkout_snapshot,receipt_bucket,receipt_path,receipt_mime,receipt_size,receipt_sha256,reservation_id,method_id,plan_id,consent_accepted,fulfillment_cancellation)
   values($1,$2,'netflix','Netflix Şəxsi','1 ay',2,11.98,'AZN','approved','card',true,'{}','synthetic',$3,'image/png',3,$4,$5,$6,'one',true,$7)`,
   [orderId,code,'synthetic/'+orderId,'a'.repeat(64),reservation,method,{mode:'completed_refund',full:false,retainDeliveredCost:true,refundCents:599,refundStatus:'wallet_refunded',lines:[{index:0,quantity:1,cents:599}]}]);
  await pool.query("insert into community_order_owners values($1,'a')",[orderId]);
  const rooms=[];
  for(const [n,delivery] of deliveries.entries()){
   const cipher=security.encryptSecret(JSON.stringify({id:delivery,order:orderId,line:0,email:'numune@example.com',password:'Test-Pass-123',message:'Sınaq',roomName:String(n+1),roomCode:'0001'}));
   await pool.query("insert into customer_order_deliveries(id,order_id,line_index,quantity,message_cipher,actor,delivered_at) values($1,$2,0,1,$3,'synthetic',now()+$4*interval '1 second')",[delivery,orderId,cipher,n]);
   const room=id();rooms.push(room);await pool.query("insert into netflix_room_units values($1,$2,'review')",[room,delivery]);
  }
  return {orderId,deliveries,rooms};
 }
 const a=await make('25001'),b=await make('25002'),foreign=await make('25003');
 // Already resolved foreign order: the old active room now belongs to its delivery.
 await pool.query("update public.payment_orders set fulfillment_cancellation=null where id=$1",[foreign.orderId]);
 const moved=id();
 await pool.query("insert into customer_order_deliveries(id,order_id,line_index,quantity,message_cipher,actor) values($1,$2,0,1,'synthetic','fixture')",[moved,foreign.orderId]);
 await pool.query("update netflix_room_units set delivery_id=$2 where id=$1",[b.rooms[0],moved]);
 const roomRows=async x=>(await pool.query('select delivery_id,availability from netflix_room_units where id=any($1::uuid[]) order by array_position($1,id)',[x.rooms])).rows;
 const before=await roomRows(b);
 assert.equal((await partialNetflixRepairPreview(pool,a.orderId)).repairAvailable,true);
 assert.deepEqual(await ensurePartialNetflixRepair(pool,log),['25001']);
 assert.deepEqual(await roomRows(a),[{delivery_id:a.deliveries[0],availability:'available'},{delivery_id:null,availability:'review'}]);
 assert.deepEqual(await ensurePartialNetflixRepair(independent,log),[]);
 assert.equal((await repairPartialNetflixOrder(pool,a.orderId,log)).repaired,false);
 assert.deepEqual(await roomRows(b),before);
 assert.deepEqual(warnings,['PARTIAL_REFUND_REPAIR_SKIPPED '+b.orderId]);
 const row=(await pool.query('select * from public.payment_orders where id=$1',[a.orderId])).rows[0];
 assert.equal(row.fulfillment_cancellation.units[0].deliveryId,a.deliveries[1]);
 assert.equal(reportOrderFinance({...row,cost_price_snapshot:'6.18',sale_price_snapshot:'11.98'},599).profit_snapshot,'2.90');
 assert.equal((await pool.query('select count(*)::int n from wallet_ledger')).rows[0].n,0);
 console.log('T1/T2 PASS: one repaired (25001), one skipped, idempotent, zero wallet rows');
 const api=createAccountOrders({security,resolve:async()=>({userId:'a',codes:delivery=>ownerCodes(pool,'a',delivery)})});
 assert.equal((await api.codes({},a.deliveries[0])).email,'numune@example.com');
 await assert.rejects(api.codes({},a.deliveries[1]),{status:404});
 console.log('T3 PASS: cancelled delivery credentials denied');
}finally{await independent.end();await fixture.close();}
