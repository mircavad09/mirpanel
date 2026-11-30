import assert from 'node:assert/strict';import crypto from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {startEpointCheckout} from '../mirpanel-admin/epoint-checkout.mjs';import {reconcileEpoint} from '../mirpanel-admin/epoint-reconcile.mjs';
import {paymentHistory} from '../mirpanel-admin/community/account-panel.mjs';import {readCustomerView} from '../mirpanel-admin/community/customer-view-data.mjs';
import {customerOrderConfirmed,customerOrderSummary} from '../mirpanel-admin/customer-order-eligibility.mjs';
import {adminUnifiedDelivery} from '../mirpanel-admin/community/order-delivery.mjs';
process.env.MIRPANEL_CART_V2_TEST='1';const key=crypto.randomBytes(32).toString('base64'),secret=crypto.randomBytes(32).toString('base64');
const env={EPOINT_PUBLIC_KEY:'test',EPOINT_PRIVATE_KEY:'test',EPOINT_CHECKOUT_ENABLED:'true',EPOINT_TOKEN_WIDGET_ENABLED:'true',EPOINT_PRODUCT_CARD_ENABLED:'true',EPOINT_PRODUCT_PURCHASES_ENABLED:'true',EPOINT_APPLE_PAY_ENABLED:'true',EPOINT_APPLE_DOMAIN_VERIFIED:'true',EPOINT_GOOGLE_PAY_ENABLED:'true',EPOINT_BIRBANK_ENABLED:'true'};Object.assign(process.env,env);
const f=await shopFixture({paymentConfig:{epointProductPaymentsEnabled:true,encryptionKey:key,tokenSecret:secret}}),{pool,shop,id}=f,owner='a'.repeat(64),security=createPaymentSecurity({encryptionKey:key,tokenSecret:secret});let checks=0;const eq=(a,b)=>{assert.deepEqual(a,b);checks++;};
try{
 await f.db.exec(f.db.read('supabase/migrations/202611090911_fulfillment_cancellation.sql'));
 const read=path=>readCustomerView(pool,'a',path,{catalog:async()=>f.catalog,security,store:f.store});
 const attempts=[];let state='new',code=null,network=false,tx;
 const send=async url=>{if(network)throw Error('Synthetic transport timeout');if(url.endsWith('wallet/status'))return Response.json({'10':'BirBank'});if(url.endsWith('get-status'))return Response.json({transaction:tx,order_id:'mp_ep_'+current.id,status:state,code,amount:5,currency:'AZN'});return Response.json({status:'success',transaction:tx,widget_url:'https://epoint.az/synthetic',redirect_url:'https://epoint.az/synthetic'});};let current;
 const quote=await shop.quote({user:'a'},[{productId:'ordinary',planIndex:0,quantity:1}],owner),line={productId:'ordinary',planIndex:0,quantity:1,termsVersion:quote.items[0].termsVersion};
 for(const outcome of ['pending','expired','failed','abandoned','late','success','refunded']){
  current=await shop.checkout({user:'a'},owner,{items:[line],mode:'epoint',epointMethod:'card',requestId:id(),expectedTotalCents:500,consentAccepted:true});tx='synthetic_'+current.id;state='new';code=null;
  await startEpointCheckout(pool,'a',{requestId:current.id,method:'card'},{env,send,purchaseId:current.id});
  if(['expired','failed'].includes(outcome)){state='error';code=outcome==='expired'?'TIMEOUT':'005';}
  if(['success','refunded'].includes(outcome)){state='success';code='000';}
  await reconcileEpoint(pool,current.id,{env,send,force:true});
  if(outcome==='abandoned')await pool.query("update epoint_checkout_requests set abandoned_at=now() where id=$1",[current.id]);
  if(outcome==='late'){
   const before=await read('/api/payments/my-orders');eq(before.orders.some(o=>o.id===current.orderId),false);
   network=true;await assert.rejects(reconcileEpoint(pool,current.id,{env,send,force:true}));network=false;
   eq((await paymentHistory(pool,'a',new URLSearchParams())).items.find(x=>x.id===current.id).status,'pending');
   await pool.query("update public.payment_reservations set status='expired' where id=(select reservation_id from public.payment_orders where id=$1)",[current.orderId]);
   state='success';code='000';await reconcileEpoint(pool,current.id,{env,send,force:true});await reconcileEpoint(pool,current.id,{env,send,force:true});
   state='error';code='TIMEOUT';await reconcileEpoint(pool,current.id,{env,send,force:true});
  }
  if(outcome==='refunded')await pool.query("update public.payment_orders set fulfillment_cancellation=$2 where id=$1",[current.orderId,{full:true,lines:[{index:0,quantity:1}],reason:'Synthetic refund',refundCents:500,refundStatus:'wallet_refunded'}]);
  attempts.push({outcome,...current});
 }
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',10000) on conflict(user_id) do update set cents=10000");
 const wallet=await shop.checkout({user:'a'},owner,{items:[line],mode:'wallet',requestId:id(),expectedTotalCents:500,consentAccepted:true});
 const list=await read('/api/payments/my-orders');eq(list.orders.length,4);eq(list.orders.every(o=>o.paymentConfirmed===true),true);
 // More than a page of newer unpaid attempts must not hide real orders or
 // create empty pages/counts. Seed technical records only in this local DB.
 for(let n=0;n<25;n++){const g=await shop.checkout({user:'a'},owner,{items:[line],mode:'epoint',epointMethod:'card',requestId:id(),expectedTotalCents:500,consentAccepted:true});await pool.query("update public.payment_orders set created_at=now()+interval '1 minute' where id=$1",[g.orderId]);await pool.query("update epoint_purchases set created_at=now()-interval '1 day' where id=$1",[g.id]);}
 eq((await read('/api/payments/my-orders')).orders.length,4);eq((await read('/api/payments/my-orders')).nextCursor,null);
 for(const a of attempts){eq(list.orders.some(o=>o.id===a.orderId),['late','success','refunded'].includes(a.outcome));const target=await read('/api/payments/my-orders?order='+a.orderCode);eq(target.orders.some(o=>o.id===a.orderId),['late','success','refunded'].includes(a.outcome));}
 const summary=await customerOrderSummary(pool,'a');eq(summary.orderCount,4);eq((await read('/api/community/profile-summary')).orderCount,4);
 const history=await paymentHistory(pool,'a',new URLSearchParams());eq(history.totalCount,32);eq(history.items.filter(x=>x.status==='success').length,3);
 const expired=history.items.find(x=>x.id===attempts.find(a=>a.outcome==='expired').id);eq(expired.statusLabel,'Ödəniş keçidinin müddəti bitib');eq(expired.continueUrl,undefined);eq(expired.orderUrl,undefined);assert(expired.supportUrl.includes(expired.id));checks++;
 for(const row of history.items.filter(x=>x.status!=='success')){eq(row.orderUrl,undefined);assert(['Ödəniş gözlənilir','Ödəniş tamamlanmadı','Ödəniş keçidinin müddəti bitib'].includes(row.statusLabel));checks++;}
 eq(list.orders.find(o=>o.id===wallet.orderId).status,'preparing');await adminUnifiedDelivery(pool,security,'synthetic',wallet.orderId,{requestId:id(),line:0,quantity:1,mode:'service',provided:true});eq((await read('/api/payments/my-orders')).orders.find(o=>o.id===wallet.orderId).status,'completed');
 const other=await readCustomerView(pool,'b','/api/payments/my-orders',{catalog:async()=>f.catalog,security,store:f.store});eq(other.orders.length,0);
 eq((await pool.query('select count(*)::int n from public.payment_orders where id=any($1::uuid[])',[attempts.map(a=>a.orderId)])).rows[0].n,7);
 const failedIds=attempts.filter(a=>['pending','expired','failed','abandoned'].includes(a.outcome)).map(a=>a.orderId);eq((await pool.query('select count(*)::int n from customer_order_mail where order_id=any($1::uuid[])',[failedIds])).rows[0].n,0);eq((await pool.query('select count(*)::int n from customer_order_deliveries where order_id=any($1::uuid[])',[failedIds])).rows[0].n,0);
 eq(customerOrderConfirmed({payment_source:'epoint',status:'completed',payment_confirmed:false}),false);eq(customerOrderConfirmed({payment_source:'wallet',status:'approved',payment_confirmed:false}),false);eq(customerOrderConfirmed({status:'approved'}),true);
 console.log(JSON.stringify({checks,paidOnlyHistory:true,pendingExpiredFailedAbandoned:true,lateSuccessOnce:true,wallet:true,refundHistory:true,summaryMatches:true,noUnpaidDeliveryMail:true,realProviderCalls:0}));
}finally{await f.close();}
