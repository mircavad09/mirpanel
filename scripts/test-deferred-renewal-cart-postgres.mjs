import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {adminDelivery} from '../mirpanel-admin/community/order-delivery.mjs';
import {ensureScheduledRenewals,createScheduledRenewalWorker} from '../mirpanel-admin/community/scheduled-renewals.mjs';

// An actual cart checkout, not the older direct scheduleRenewal API.
// All credentials, funds and orders are synthetic and local.
process.env.MIRPANEL_CART_V2_TEST='1';
const config={allowLegacyRenewalCheckout:false,encryptionKey:crypto.randomBytes(32).toString('base64'),tokenSecret:crypto.randomBytes(32).toString('base64')};
const f=await shopFixture({paymentConfig:config}),{shop,pool,id,catalog,db}=f,a={user:'a'},hash='a'.repeat(64);
const security=createPaymentSecurity(config);
let worker;
try{
 for(const file of ['ready-stock-migration.sql','subscriptions-migration.sql'])await db.exec(db.read('mirpanel-admin/community/'+file));
 await ensureScheduledRenewals(pool);
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',100000)");
 const product={id:'capcut',title:'CapCut fixture',active:true,plans:[{id:'month',label:'1 ay',months:1,price:5}]};
 catalog.products.push(product);
 const ordinary={productId:product.id,planIndex:0,quantity:1};
 ordinary.termsVersion=(await shop.quote(a,[ordinary],hash)).items[0].termsVersion;
 const old=await shop.checkout(a,hash,{items:[ordinary],mode:'wallet',requestId:id(),consentAccepted:true});
 await adminDelivery(pool,security,'synthetic',old.orderId,{requestId:id(),line:0,quantity:1,message:'Synthetic existing account'});
 const source=(await shop.subscriptions(a)).subscriptions.find(s=>s.orderCode===old.orderCode);
 assert(source&&source.days>0);
 const picked=await shop.renewal(a,{action:'cart-select',sourceId:source.id,productId:product.id,expiresOn:source.expiresOn,planIndex:0},hash);
 const saved=await shop.saveDraft(a,hash,{id:picked.draftId,productId:product.id,planIndex:0,values:{},termsVersion:picked.termsVersion,renewalKind:'existing',renewalId:source.id,renewalExpiresOn:source.expiresOn});
 const item={productId:product.id,planIndex:0,quantity:1,draftId:saved.draftId,lineId:saved.lineId,termsVersion:saved.termsVersion};
 const count=async()=>Number((await pool.query('select count(*) n from public.payment_orders')).rows[0].n);
 const balance=async()=>Number((await pool.query("select cents from wallet_accounts where user_id='a'")).rows[0].cents);
 const before=await count(),funds=await balance();
 await shop.checkout(a,hash,{items:[item],mode:'wallet',requestId:id(),consentAccepted:true});
 worker=createScheduledRenewalWorker(pool,async()=>catalog,()=>security);
 await worker.wake();
 const {rows}=await pool.query('select state,new_order_id from scheduled_renewals where source_id=$1',[source.id]);
 console.log(JSON.stringify({ordersBefore:before,ordersAfter:await count(),scheduledCount:rows.length,paidCents:funds-await balance()}));
 assert.equal(await balance(),funds-500,'Exactly one payment');
 assert.equal(await count(),before,'Before expiry a paid renewal must not create a payment_orders row');
 assert.equal(rows.length,1,'One scheduled renewal');
 assert.equal(rows[0].state,'paid_waiting');
 assert.equal(rows[0].new_order_id,null,'No new order ID exists before expiry');
 console.log('PASS future cart renewal: payment only, scheduled renewal, no order');
}finally{
 await worker?.stop();
 await f.close();
}
