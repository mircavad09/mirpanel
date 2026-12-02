import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';
import {startEpointCheckout,readEpointPayment} from '../mirpanel-admin/epoint-checkout.mjs';
import {reconcileEpoint,acceptEpointResult} from '../mirpanel-admin/epoint-reconcile.mjs';
import {recordPurchaseStatus,drainEpointPurchases} from '../mirpanel-admin/epoint-purchase.mjs';
import {cancellationEvidence,orderCancellationInfo} from '../mirpanel-admin/order-cancellation-info.mjs';
import {orderPaymentView} from '../mirpanel-admin/order-payment-view.mjs';
import {orderRefundView} from '../mirpanel-admin/order-refund-view.mjs';
process.env.MIRPANEL_CART_V2_TEST='1';
const env={EPOINT_PUBLIC_KEY:'synthetic',EPOINT_PRIVATE_KEY:'synthetic',EPOINT_PRODUCT_PURCHASES_ENABLED:'true',EPOINT_PRODUCT_CARD_ENABLED:'true',EPOINT_CHECKOUT_ENABLED:'true'};
Object.assign(process.env,env);
const config={epointProductPaymentsEnabled:true,encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')};
const f=await shopFixture({paymentConfig:config}),{pool,shop,id}=f,owner='a'.repeat(64);let creates=0,lookups=0,checks=0;
const eq=(a,b)=>{assert.deepEqual(a,b);checks++;};
try{
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',501)");f.catalog.products[0].plans[0].price=4.99;
 const q=await shop.quote({user:'a'},[{productId:'ordinary',planIndex:0,quantity:1}],owner);
 const g=await shop.checkout({user:'a'},owner,{mode:'epoint',epointMethod:'card',items:[{productId:'ordinary',planIndex:0,quantity:1,termsVersion:q.items[0].termsVersion}],consentAccepted:true,requestId:id(),expectedTotalCents:499});
 const transaction='synthetic_'+g.id;let status='new',code=null;
 const send=async url=>{if(url.endsWith('/get-status')){lookups++;await new Promise(r=>setTimeout(r,15));return Response.json({status,code,amount:'4.99',transaction,order_id:'mp_ep_'+g.id});}creates++;return Response.json({status:'success',transaction,redirect_url:'https://epoint.az/synthetic'});};
 await startEpointCheckout(pool,'a',{requestId:g.id,method:'card'},{env,send,purchaseId:g.id});await reconcileEpoint(pool,g.id,{env,send,force:true});
 // A local reservation timeout is not provider failure.
 await pool.query("update epoint_purchases set created_at=now()-interval '16 minutes' where id=$1",[g.id]);
 await drainEpointPurchases(pool,config);
 const row=async()=>{const o=(await pool.query('select * from public.payment_orders where id=$1',[g.orderId])).rows[0];o.cancellation_audit=(await cancellationEvidence(pool,[g.orderId])).get(g.orderId);return o;};
 eq((await row()).checkout_snapshot.epointPayment.providerStatus,'new');eq(orderPaymentView(await row()).state,'unpaid');
 status='error';code='TIMEOUT';await reconcileEpoint(pool,g.id,{env,send,force:true});
 let o=await row();eq(o.payment_confirmed,false);eq(orderPaymentView(o).state,'expired');eq(orderCancellationInfo(o,'rejected').code,'provider_link_expired');
 eq(orderRefundView(o,{walletRefundCents:0,providerStatus:'error'}).state,'not_created_expired_link');
 status='error';code='3DS_AUTH_FAIL';await reconcileEpoint(pool,g.id,{env,send,force:true});eq((await readEpointPayment(pool,'a',g.id,{env})).failureReason,'authentication_failed');eq((await pool.query('select result_code from epoint_checkout_requests where id=$1',[g.id])).rows[0].result_code,'3DS_AUTH_FAIL');
 status='error';code='TIMEOUT';await reconcileEpoint(pool,g.id,{env,send,force:true});o=await row();
 const observed=orderCancellationInfo(o,'rejected').at;
 await reconcileEpoint(pool,g.id,{env,send,force:true});eq(orderCancellationInfo(await row(),'rejected').at,observed);
 // Re-project the old generic snapshot without rewriting it.
 o.checkout_snapshot.epointPayment.cancellationInfo={source:'verified-provider-status',code:'provider_failed',reason:'Generic old failure',at:observed};delete o.checkout_snapshot.epointPayment.providerCode;
 eq(orderCancellationInfo(o,'rejected').code,'provider_link_expired');
 await pool.query("delete from public.payment_audit_log where entity_id=$1 and action='order.epoint_status'",[g.orderId]);
 eq((await cancellationEvidence(pool,[g.orderId])).get(g.orderId).code,'TIMEOUT');
 eq((await pool.query("select count(*)::int n from wallet_ledger where request_id=any($1::uuid[])",[[g.id,g.orderId]])).rows[0].n,0);
 // A delayed verified success can supersede the expired link; a stale failure cannot supersede success.
 status='success';code='000';await pool.query("update epoint_checkout_requests set next_check_at=now()-interval '1 second' where id=$1",[g.id]);
 const before=lookups;await Promise.all(Array.from({length:8},()=>reconcileEpoint(pool,g.id,{env,send})));eq(lookups,before+1);
 eq(orderPaymentView(await row()).state,'paid');eq((await row()).payment_confirmed,true);
 await Promise.all([recordPurchaseStatus(pool,g.id,'error','TIMEOUT'),acceptEpointResult(pool,{id:g.id,transaction,cents:499,status:'failed',operationCode:'100'},{env,send})]);
 const restarted=new pool.constructor({...pool.options,max:1});try{await reconcileEpoint(restarted,g.id,{env,send,force:true});await recordPurchaseStatus(restarted,g.id,'error','TIMEOUT');}finally{await restarted.end();}
 eq(orderPaymentView(await row()).state,'paid');eq(orderCancellationInfo(await row(),'preparing'),null);
 eq((await pool.query('select result_status from epoint_checkout_requests where id=$1',[g.id])).rows[0].result_status,'success');
 eq((await pool.query("select count(*)::int n from public.payment_audit_log where entity_id=$1 and action='order.epoint_paid'",[g.orderId])).rows[0].n,1);
 eq((await pool.query('select count(*)::int n from customer_order_deliveries where order_id=$1',[g.orderId])).rows[0].n,0);
 eq((await pool.query("select cents from wallet_accounts where user_id='a'")).rows[0].cents,'501');eq(creates,1);
 console.log(JSON.stringify({checks,localTimeoutNotBankFailure:true,providerTimeoutTyped:true,historicalReadOnlyProjection:true,lateSuccess:true,staleFailureBlocked:true,parallelLookups:true,restart:true,realPayments:0,realRefunds:0,realDeliveries:0}));
}finally{await f.close();}
