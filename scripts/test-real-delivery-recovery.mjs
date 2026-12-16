import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import pg from '../mirpanel-admin/node_modules/pg/lib/index.js';
import {shopFixture} from './shop-test-fixture.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {retainedDeliverySQL} from '../mirpanel-admin/community/completed-refund-units.mjs';
import {adminUnifiedDelivery,deliveryRecords,ownerCodes} from '../mirpanel-admin/community/order-delivery.mjs';
import {scanUnreadableDeliveries} from '../mirpanel-admin/community/delivery-credential-recovery.mjs';
import {refundCompletedOrder} from '../mirpanel-admin/community/completed-order-refund.mjs';
import {createAccountOrders} from '../mirpanel-admin/account-orders.mjs';

const f=await shopFixture(),{pool,id,method}=f;
const independent=new pg.Pool({...f.connection,options:'-c search_path=mirpanel_community,public'});
const security=createPaymentSecurity({encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')});
const email='numune@example.com',password='Test-Pass-123',log={info(){}};
try{
 await pool.query(f.db.read('supabase/migrations/202611090911_fulfillment_cancellation.sql'));
 const nulls=(await pool.query(`select ${retainedDeliverySQL('o','d')} retained from (select null::jsonb fulfillment_cancellation) o cross join (select gen_random_uuid() id,1 quantity)d`)).rows;
 assert.equal(nulls[0].retained,true);
 async function seed(code,{product='netflix',quantity=1,status='approved',partial=false}={}){
  const order=id(),reservation=id();
  await pool.query(`insert into payment_reservations(id,method_id,product_id,plan_id,amount,idempotency_key,expires_at)
   values($1,$2,$3,'one',5.99,$4,now()+interval '10 minutes')`,[reservation,method,product,id()]);
  await pool.query(`insert into public.payment_orders(id,order_code,product_id,product_title,plan_name,quantity,amount,currency,status,payment_source,payment_confirmed,
   checkout_snapshot,receipt_bucket,receipt_path,receipt_mime,receipt_size,receipt_sha256,reservation_id,method_id,plan_id,consent_accepted,fulfillment_cancellation)
   values($1,$2,$3,'Synthetic product','1 ay',$4,5.99,'AZN',$5,'card',true,'{}','synthetic',$6,'image/png',3,$7,$8,$9,'one',true,$10)`,
   [order,code,product,quantity,status,'synthetic/'+order,'a'.repeat(64),reservation,method,partial?{mode:'completed_refund',full:false,units:[]}:null]);
  await pool.query("insert into community_order_owners values($1,'a')",[order]);
  return order;
 }
 async function delivered(order,fields){
  const delivery=id();
  const cipher=security.encryptSecret(JSON.stringify({id:delivery,order,line:0,message:'Sınaq',...fields}));
  await pool.query("insert into customer_order_deliveries(id,order_id,line_index,quantity,message_cipher,actor) values($1,$2,0,1,$3,'test')",[delivery,order,cipher]);return delivery;
 }
 const normal=await seed('25101'),partial=await seed('25102',{quantity:2,partial:true}),broken=await seed('25103');
 const credentials={email,password,roomName:'1',roomCode:'0001'};
 const active=await delivered(normal,credentials),activePartial=await delivered(partial,credentials),removed=await delivered(partial,credentials),invalid=await delivered(broken,{});
 await pool.query("update public.payment_orders set fulfillment_cancellation=jsonb_set(fulfillment_cancellation,'{units}',$2) where id=$1",[partial,JSON.stringify([{index:0,ordinal:1,deliveryId:removed}])]);
 const api=createAccountOrders({security,resolve:async()=>({userId:'a',codes:did=>ownerCodes(pool,'a',did)})});
 assert.equal((await api.codes({},active)).email,email);
 assert.equal((await api.codes({},activePartial)).email,email);await assert.rejects(api.codes({},removed),{status:404});
 console.log('PASS: JSON null and retained partial room credentials');
 const pending=await seed('25104',{product:'ordinary'});
 const requestId=id();
 await assert.rejects(adminUnifiedDelivery(pool,security,'owner',pending,{requestId,line:0,quantity:1,mode:'credentials',message:'Instruction only'}),{code:'DELIVERY_CREDENTIAL_MISSING'});
 assert.deepEqual(await deliveryRecords(pool,[pending]),[]);
 assert.equal((await adminUnifiedDelivery(pool,security,'owner',pending,null)).status,'preparing');
 assert.equal((await pool.query('select count(*)::int n from customer_order_mail where delivery_id=$1',[requestId])).rows[0].n,0);
 console.log('PASS: invalid credentials roll back delivery and mail');
 assert.deepEqual(await scanUnreadableDeliveries(pool,security,log),['25103']);
 assert.deepEqual(await scanUnreadableDeliveries(independent,security,log),[]);
 assert.deepEqual(await deliveryRecords(pool,[broken]),[]);
 await assert.rejects(api.codes({},invalid),{status:404});
 assert.equal((await pool.query('select count(*)::int n from wallet_ledger')).rows[0].n,0);
 const quote=await refundCompletedOrder(pool,'fixture',broken,{quote:true,lines:[{index:0,quantity:1}]});
 const confirmation={previewToken:quote.previewToken,lines:quote.selected,reason:'Sınaq'};
 const refund=await refundCompletedOrder(pool,'fixture',broken,confirmation);
 assert.equal(refund.refundCents,599);
 await assert.rejects(refundCompletedOrder(pool,'fixture',broken,confirmation),{status:409});
 assert.deepEqual((await pool.query("select cents::int from wallet_ledger where kind='purchase_refund'")).rows,[{cents:599}]);
 console.log('PASS: scan requeues 1 synthetic order (25103); rerun is a no-op; existing refund 599, repeat 409');
}finally{await independent.end();await f.close();}
