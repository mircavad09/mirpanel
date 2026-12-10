import assert from 'node:assert/strict';import crypto from 'node:crypto';
import {exactExpiry,ensureRenewalTiming,reconcileRenewalTiming,createExactRenewalWorker} from '../mirpanel-admin/community/renewal-timing.mjs';
import {renewalDueAt,renewalPresentations,paidRenewalLinks} from '../mirpanel-admin/community/renewal-contract.mjs';
import {linkOwnerConfirmedRenewal} from '../mirpanel-admin/community/renewal-recovery.mjs';
import {customerStatus,adminDelivery,adminPendingDeliveries} from '../mirpanel-admin/community/order-delivery.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {shopFixture} from './shop-test-fixture.mjs';
process.env.MIRPANEL_CART_V2_TEST='1';let assertions=0;const check=(a,b)=>{assert.deepEqual(a,b);assertions++;};
const at='2026-12-11T18:45:30.000Z',snapshot={items:[{productId:'synthetic',quantity:1,renewalKind:'existing',renewalTimingVersion:1,renewalDueAt:at}]};
for(const [offset,due]of [[-1,false],[0,true],[1,true]])check(renewalPresentations(snapshot,Date.parse(at)+offset)[0].due,due);
check(renewalDueAt('2026-12-11'),null);check(renewalPresentations({items:[{...snapshot.items[0],renewalTimingVersion:undefined}]},Date.parse(at)+1)[0].needsReview,true);
check(renewalPresentations({items:[{...snapshot.items[0],renewalDueAt:null}]},Date.parse(at)+1)[0].due,false);
check(exactExpiry({expiresOn:'2026-12-11',explicitAt:at}),{at,source:'saved-service-expiry'});
check(exactExpiry({expiresOn:'2026-12-11',deliveredAt:'2026-11-12T19:50:09.525Z',period:{unit:'months',count:1}}).source,'delivery-period-date-conflict');
check(exactExpiry({expiresOn:'2026-12-12',deliveredAt:'2026-11-12T19:50:09.525Z',period:{unit:'months',count:1}}).at,'2026-12-12T19:50:09.525Z');
check(exactExpiry({expiresOn:'2026-12-11'}).at,null);
check(customerStatus({status:'reviewing',payment_confirmed:true,checkout_snapshot:{items:[{...snapshot.items[0],renewalDueAt:new Date(Date.now()+3600000).toISOString()}]}},[]),'renewal_waiting');
const config={encryptionKey:crypto.randomBytes(32).toString('base64'),tokenSecret:crypto.randomBytes(32).toString('base64')};
const f=await shopFixture({paymentConfig:config}),{pool,shop,id,catalog,db}=f,security=createPaymentSecurity(config),a={user:'a'},hash='a'.repeat(64);
try{
 for(const file of ['supabase/migrations/202611090911_fulfillment_cancellation.sql','mirpanel-admin/community/ready-stock-migration.sql','mirpanel-admin/community/subscriptions-migration.sql'])await db.exec(db.read(file));
 await ensureRenewalTiming(pool);
 catalog.products.push({id:'capcut',title:'SINAQ Spotify',active:true,plans:[{id:'month',label:'1 ay',price:5,months:1}]});
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',100000)");
 const member=(await pool.query("select member_number from community_member_numbers where user_id='a'")).rows[0]?.member_number;
 async function buy(){await pool.query("update shop_checkouts set submitted_at=clock_timestamp()-interval '1 minute' where mode='wallet'");const q=(await shop.quote(a,[{productId:'capcut',planIndex:0,quantity:1}],hash)).items[0];return shop.checkout(a,hash,{requestId:id(),mode:'wallet',consentAccepted:true,items:[{productId:'capcut',planIndex:0,quantity:1,termsVersion:q.termsVersion}]});}
 const old=await buy();await adminDelivery(pool,security,'fixture',old.orderId,{requestId:id(),line:0,quantity:1,message:'Synthetic account'});
 await pool.query("update payment_orders set service_expires_on='2026-12-11' where id=$1",[old.orderId]);
 await pool.query("update payment_orders set checkout_snapshot=jsonb_set(checkout_snapshot,'{items,0,serviceExpiresAt}',to_jsonb($2::text)) where id=$1",[old.orderId,at]);
 const fresh=await buy(),ordinary=await buy();
 const counts=async()=> (await pool.query("select (select cents from wallet_accounts where user_id='a') balance,(select count(*) from payment_orders) orders,(select count(*) from customer_order_deliveries) deliveries")).rows[0];
 const before=await counts(),args={orderCode:fresh.orderCode,sourceOrderCode:old.orderCode,memberNumber:member,actor:'fixture',evidence:'Isolated owner confirmation'};
 check((await linkOwnerConfirmedRenewal(pool,args)).changed,true);check((await linkOwnerConfirmedRenewal(pool,args)).changed,false);
 check(await counts(),before);
 check((await paidRenewalLinks(pool,'a',[old.orderCode])).get(old.orderCode+':1'),fresh.orderCode);
 check((await paidRenewalLinks(pool,'b',[old.orderCode])).size,0);
 check((await pool.query('select checkout_snapshot from payment_orders where id=$1',[ordinary.orderId])).rows[0].checkout_snapshot.items[0].renewalKind,undefined);
 // A delayed provider confirmation must not release an unpaid record.
 await pool.query("update payment_orders set payment_source='card',receipt_bucket='isolated',receipt_path='synthetic.png',receipt_mime='image/png',receipt_size=1,receipt_sha256=repeat('a',64),payment_confirmed=false where id=$1",[fresh.orderId]);
 await reconcileRenewalTiming(pool,{now:Date.parse(at)+500});check((await pool.query('select state from renewal_execution_timing where order_id=$1',[fresh.orderId])).rows[0].state,'closed');
 await pool.query("update payment_orders set payment_source='wallet',receipt_bucket=null,receipt_path=null,receipt_mime=null,receipt_size=null,receipt_sha256=null,payment_confirmed=true where id=$1",[fresh.orderId]);
 await reconcileRenewalTiming(pool,{now:Date.parse(at)-1});
 check((await pool.query('select state from renewal_execution_timing where order_id=$1',[fresh.orderId])).rows[0].state,'waiting');
 const updated=(await pool.query('select * from payment_orders where id=$1',[fresh.orderId])).rows[0];
 check(renewalPresentations(updated.checkout_snapshot,Date.parse(at)-1)[0].due,false);
 // A direct request must not bypass the boundary (wall clock is before fixture expiry).
 if(Date.now()<Date.parse(at)){await assert.rejects(adminDelivery(pool,security,'fixture',fresh.orderId,{requestId:id(),line:0,quantity:1,completeRenewal:true,renewalApplied:true}),/vaxtı hələ/);assertions++;check((await adminPendingDeliveries(pool,[fresh.orderId])).includes(fresh.orderId),false);}
 await Promise.all([reconcileRenewalTiming(pool,{now:Date.parse(at)}),reconcileRenewalTiming(pool,{now:Date.parse(at)})]);
 let timing=(await pool.query('select * from renewal_execution_timing where order_id=$1',[fresh.orderId])).rows[0];check(timing.state,'due');check(Number(timing.lag_ms),0);
 await reconcileRenewalTiming(pool,{now:Date.parse(at)+10000}); // restart/repeated event
 check(Number((await pool.query('select count(*) n from public.payment_audit_log where entity_id=$1 and action=\'subscription.execution_timing\' and metadata->>\'state\'=\'due\'',[fresh.orderId])).rows[0].n),1);
 check(await counts(),before);
 // Cancellation cannot re-enter the queue, and unknown instants cannot become due.
 await pool.query('update payment_orders set fulfillment_cancellation=$2::jsonb where id=$1',[fresh.orderId,{full:true}]);await reconcileRenewalTiming(pool,{now:Date.parse(at)+20000});
 check((await pool.query('select state from renewal_execution_timing where order_id=$1',[fresh.orderId])).rows[0].state,'closed');
 await pool.query("update payment_orders set fulfillment_cancellation=null where id=$1",[fresh.orderId]);
 await pool.query("update payment_orders set checkout_snapshot=checkout_snapshot #- '{items,0,serviceExpiresAt}' where id=$1",[old.orderId]);
 await reconcileRenewalTiming(pool,{now:Date.parse(at)+86400000});check((await pool.query('select state from renewal_execution_timing where order_id=$1',[fresh.orderId])).rows[0].state,'review');
 const reviewAudit=(await pool.query("select count(*)::int n from public.payment_audit_log where entity_id=$1 and action='subscription.execution_timing'",[fresh.orderId])).rows[0].n;
 await reconcileRenewalTiming(pool,{now:Date.parse(at)+86400001});check((await pool.query("select count(*)::int n from public.payment_audit_log where entity_id=$1 and action='subscription.execution_timing'",[fresh.orderId])).rows[0].n,reviewAudit);
 check(await counts(),before);
 // Real timer measurement, no provider or business-operation endpoint is involved.
 const deadline=Date.now()+180,observed=[];let resolve;const done=new Promise(r=>resolve=r);
 const worker=createExactRenewalWorker(null,{maxDiscoveryMs:5000,reconcile:async()=>{if(Date.now()>=deadline){observed.push(Date.now()-deadline);resolve();return {next:null};}return {next:deadline};}});
 await Promise.race([done,new Promise((_,reject)=>setTimeout(()=>reject(Error('Timer did not wake')),2000))]);worker.stop();check(observed.length,1);
 console.log(JSON.stringify({assertions,isolatedQueueLagMs:observed[0],boundaryBeforeAtAfter:true,restartAndParallel:true,unknownTimeHeld:true,ownerLinkIdempotent:true,newBusinessOperations:0}));
}finally{await f.close();}
