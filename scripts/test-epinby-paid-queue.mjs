import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';
import {createShop} from '../mirpanel-admin/shop.mjs';
import {createEpinbyOrders} from '../mirpanel-admin/epinby-orders.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {ensureEpointPurchases,drainEpointPurchases} from '../mirpanel-admin/epoint-purchase.mjs';
import {startEpointCheckout} from '../mirpanel-admin/epoint-checkout.mjs';
import {acceptEpointResult} from '../mirpanel-admin/epoint-reconcile.mjs';
import {adminDelivery,ownerCodes} from '../mirpanel-admin/community/order-delivery.mjs';
process.env.MIRPANEL_CART_V2_TEST='1';
const env={EPOINT_PRODUCT_CARD_ENABLED:'true',EPOINT_CHECKOUT_ENABLED:'true',EPOINT_PUBLIC_KEY:'synthetic',EPOINT_PRIVATE_KEY:'synthetic',EPOINT_PRODUCT_PURCHASES_ENABLED:'true'};
Object.assign(process.env,env);
const config={epointProductPaymentsEnabled:true,encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')};
const f=await shopFixture({paymentConfig:config}),{pool,db,id,catalog,rpc}=f,security=createPaymentSecurity(config);
let balance='0.5',price='22.5335',stock=104,creates=0,mode='normal',reads=0;
const orders=new Map(),supplier={provider:'epinby',productId:51,gameId:3,categoryId:2,type:'VOUCHER',fields:[]};
catalog.products.push({id:'synthetic_voucher',title:'Synthetic 1800 UC',active:true,plans:[{id:'epinby_51',label:'1800 UC',price:41.99,supplier}]});
const transport=async p=>{
 if(p.path.endsWith('/getMe')){reads++;return {success:true,data:{balance,currency:'USD'}};}
 if(p.path.endsWith('/products'))return {success:true,data:[{id:51,game_id:3,category_id:2,type:'VOUCHER',fields:[],price,currency:'USD',stock_status:'FINITE',stock_count:stock}],meta:{current_page:1,last_page:1}};
 if(p.path.endsWith('/orders'))return {success:true,data:[...orders.values()]};
 if(/\/order\/\d+$/.test(p.path))return {success:true,data:[...orders.values()].find(o=>String(o.order_id)===p.path.split('/').at(-1))};
 if(p.path.endsWith('/order')){
  assert.equal(p.body.product_id,51);assert.equal(p.body.qty,1);assert.equal(p.idempotencyHeader,'X-Idempotency-Key');
  if(orders.has(p.reference))return {success:true,data:orders.get(p.reference)};
  creates++;balance=String(Number(balance)-Number(price));
  const data={order_id:9000+creates,client_order_id:p.reference,product_id:51,qty:1,status:'COMPLETED',price,currency:'USD',delivery:['SYNTHETIC PRIVATE VOUCHER']};
  orders.set(p.reference,data);if(mode==='lost')throw Error('Synthetic timeout after debit');return {success:true,data};
 }throw Error('Unexpected synthetic endpoint');
};
const worker=()=>createEpinbyOrders({pool:async()=>pool,security,loadCatalog:async()=>catalog,transport,callbackUrl:'https://example.test/api/webhooks/epinby'});
const shop=createShop({context:async r=>({pool,user:r.user}),catalog:async()=>catalog,snapshot:()=>rpc('inventory_snapshot'),store:f.store,config,epinbyTransport:transport});
const req={user:'a'},owner='a'.repeat(64);
async function buy(){
 const items=[{productId:'synthetic_voucher',planIndex:0,quantity:1}],q=await shop.quote(req,items,owner);
 const g=await shop.checkout(req,owner,{items:[{...items[0],termsVersion:q.items[0].termsVersion}],mode:'epoint',epointMethod:'card',requestId:id(),consentAccepted:true});
 const transaction='synthetic_'+g.id;
 const send=async url=>Response.json(url.endsWith('/get-status')?{status:'success',code:'000',transaction,amount:41.99,currency:'AZN',order_id:'mp_ep_'+g.id}:{status:'success',transaction,redirect_url:'https://epoint.az/synthetic'});
 await startEpointCheckout(pool,'a',{method:'card',requestId:g.id},{env,send,purchaseId:g.id});
 await acceptEpointResult(pool,{id:g.id,transaction,status:'success',cents:4199,currency:'AZN'},{env,send});
 return g;
}
const due=()=>pool.query("update epinby_order_units set next_at=now();update epoint_purchases set next_delivery_at=now()");
const count=async o=>(await pool.query('select count(*)::int n from customer_order_deliveries where order_id=$1',[o.orderId])).rows[0].n;
async function tick(n=1){for(let i=0;i<n;i++){await due();await worker().drain();}}
try{
 for(const x of ['202611090901_api_integrations','202611090902_api_integration_drafts','202611090903_epinby_connection','202611110002_epinby_execution','202611160020_epinby_finance','202611090911_fulfillment_cancellation'])await db.exec(db.read('supabase/migrations/'+x+'.sql'));
 for(const x of ['ready-stock-migration.sql','ready-stock-product-messages-migration.sql','product-sales-delivery.sql','product-sales-baselines.sql'])await db.exec(db.read('mirpanel-admin/community/'+x));
 await ensureEpointPurchases(pool);
 await pool.query("update epinby_connection set api_key_cipher=$1,webhook_secret_cipher=$2,last_status='confirmed',currency='USD'",[security.encryptSecret('synthetic'),security.encryptSecret('synthetic')]);
 const w=worker();await w.synchronize(pool);
 const a=await buy();await drainEpointPurchases(pool,config);
 assert.equal((await pool.query('select state from epoint_purchases where order_id=$1',[a.orderId])).rows[0].state,'ready','supplier queue is not mistaken for an admin takeover');
 await tick(3);assert.equal(creates,0);assert.equal(await count(a),0);
 assert.equal((await pool.query('select state from api_dispatches where order_id=$1',[a.orderId])).rows[0].state,'waiting_balance');
 balance='38.1911';price='22.5335';
 await due();await Promise.all([worker().drain(),worker().drain()]);await tick(3);
 assert.equal(creates,1);assert.equal(await count(a),1);
 const codes=await ownerCodes(pool,'a',(await pool.query('select id from customer_order_deliveries where order_id=$1',[a.orderId])).rows[0].id);assert.equal(codes.length,1);
 assert.equal((await ownerCodes(pool,'b',codes[0].id)).length,0);
 const charge=(await pool.query('select supplier_charge from epinby_order_units where external_id=$1',['9001'])).rows[0].supplier_charge;
 assert.equal(charge.amount,'22.5335');assert.equal(charge.azn,'38.30695');
 const b=await buy();await drainEpointPurchases(pool,config);await tick(2);assert.equal(creates,1,'limited funds cannot buy next order');
 balance='100';stock=0;await tick(2);assert.equal(creates,1);stock=104;price='23.0000';mode='lost';await tick();assert.equal(creates,2);mode='normal';await tick(4);assert.equal(creates,2);assert.equal(await count(b),1);
 const manual=await buy();await drainEpointPurchases(pool,config);
 await adminDelivery(pool,security,'synthetic-admin',manual.orderId,{requestId:id(),line:0,quantity:1,mode:'credentials',message:'SYNTHETIC MANUAL',stopAutomatic:true},{manualOverride:true});
 await tick(3);assert.equal(creates,2);assert.equal(await count(manual),1);
 assert(reads>0);console.log(JSON.stringify({passed:true,realSupplierCalls:0,creates,epointQueueRecovered:true,balanceResumeOnce:true,privateVoucher:true,stockWaiting:true,currentExecutionPrice:true,restartAfterDebit:true,manualSkipped:true}));
}finally{await f.close();}
