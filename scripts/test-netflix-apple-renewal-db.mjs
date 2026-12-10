import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';
import {createShop} from '../mirpanel-admin/shop.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {adminDelivery} from '../mirpanel-admin/community/order-delivery.mjs';
import {bakuDate,shiftCalendarDays} from '../mirpanel-admin/payment-order-lifecycle.mjs';
import {reconcileEpoint} from '../mirpanel-admin/epoint-reconcile.mjs';

process.env.MIRPANEL_CART_V2_TEST='1';
Object.assign(process.env,{EPOINT_PRODUCT_CARD_ENABLED:'true',EPOINT_CHECKOUT_ENABLED:'true',EPOINT_PUBLIC_KEY:'synthetic',EPOINT_PRIVATE_KEY:'synthetic',EPOINT_TOKEN_WIDGET_ENABLED:'true',EPOINT_APPLE_DOMAIN_VERIFIED:'true',EPOINT_APPLE_PAY_ENABLED:'true',EPOINT_PRODUCT_PURCHASES_ENABLED:'true'});
const config={epointProductPaymentsEnabled:true,encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')};
const f=await shopFixture({paymentConfig:config}),{pool,id}=f,req={user:'a'},owner='a'.repeat(64),security=createPaymentSecurity(config);
let launches=0,bankCalls=0,outage=false;
const results=new Map();
const send=async(url,options)=>{
 const p=JSON.parse(Buffer.from(options.body.get('data'),'base64').toString());
 const ref=p.order_id?.slice(6)||p.transaction?.slice(3);
 if(url.endsWith('get-status')){bankCalls++;if(outage)throw Error('Synthetic transport unavailable');const status=results.get(ref)||'new';return Response.json({transaction:'tx_'+ref,order_id:'mp_ep_'+ref,status,code:status==='success'?'000':status==='error'?'canceled':status==='failed'?'005':null,amount:5.99,currency:'AZN'});}
 launches++;return Response.json({status:'success',transaction:'tx_'+ref,redirect_url:'https://epoint.az/test',payment:{merchant_order_id:p.order_id,total:5.99,transaction:'tx_'+ref,widget_url:'https://epoint.az/test'}});
};
const shop=createShop({context:async r=>({pool,user:r.user}),catalog:async()=>f.catalog,snapshot:()=>f.rpc('inventory_snapshot'),store:f.store,config,epointTransport:send});
const subscription=async source=>(await shop.subscriptions(req)).subscriptions.find(x=>x.id===source);
const settle=ref=>reconcileEpoint(pool,ref,{user:'a',force:true,send});
try{
 for(const file of ['ready-stock-migration.sql','subscriptions-migration.sql'])await f.db.exec(f.db.read('mirpanel-admin/community/'+file));
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',599)");
 f.catalog.products.push({id:'netflix',title:'Netflix Şəxsi',active:true,plans:[{months:1,price:5.99,label:'1 aylıq'}]});
 const base={productId:'netflix',planIndex:0,quantity:1},q=await shop.quote(req,[base],owner);
 const origin=await shop.checkout(req,owner,{items:[{...base,termsVersion:q.items[0].termsVersion}],mode:'wallet',requestId:id(),consentAccepted:true});
 await adminDelivery(pool,security,'fixture',origin.orderId,{requestId:id(),line:0,quantity:1,message:'Synthetic Netflix'});
 const expiresOn=shiftCalendarDays(bakuDate(),5);
 await pool.query('update payment_orders set service_expires_on=$2 where id=$1',[origin.orderId,expiresOn]);
 const source=(await shop.subscriptions(req)).subscriptions[0].id;
 const draft=await shop.renewal(req,{action:'cart-select',sourceId:source,productId:'netflix',planIndex:0,expiresOn,roomChanges:{roomName:'Synthetic Room',roomCode:'0012'}},owner);
 const items=[{...base,draftId:draft.draftId,lineId:draft.lineId,termsVersion:draft.termsVersion}],body={items,mode:'epoint',epointMethod:'apple-pay',expectedTotalCents:599,consentAccepted:true};
 // Simulate an interrupted launch before a provider request exists.
 const unused=await shop.checkout(req,owner,{...body,requestId:id()});
 await pool.query("update shop_lines set snapshot=snapshot#-'{renewal,flow}' where checkout_id=$1",[unused.id]);
 assert.equal((await subscription(source)).appleRenewalPayment.state,'retry');
 const restored=await shop.paymentSelection(req,owner,unused.id);
 assert.equal(restored.status,'failed');assert.equal(restored.canSwitch,true);assert.equal(restored.items[0].draftId,draft.draftId);
 assert.equal(launches,0);
 const ongoing=await shop.startProductPayment(req,owner,{...body,requestId:id(),previousPayment:unused.id});
 assert.equal(launches,1);assert.equal((await subscription(source)).appleRenewalPayment.state,'pending');
 const attempt=()=>shop.startProductPayment(req,owner,{...body,epointMethod:'card',requestId:id(),previousPayment:ongoing.id});
 await assert.rejects(attempt(),e=>e.code==='PAYMENT_PREVIOUS_PENDING');
 outage=true;await assert.rejects(attempt(),e=>e.code==='PAYMENT_PREVIOUS_PENDING');outage=false;
 assert.equal(launches,1);
 const past=shiftCalendarDays(bakuDate(),-1);
 async function moveExpiry(date){
  await pool.query('update payment_orders set service_expires_on=$2 where id=$1',[origin.orderId,date]);
  await pool.query('update subscription_renewals set base_expires_on=$2 where source_id=$1',[source,date]);
 }
 async function checkDue(ref){await pool.query('update epoint_checkout_requests set next_check_at=now() where id=$1',[ref]);}
 await moveExpiry(past);
 await checkDue(ongoing.id);
 outage=true;
 assert.equal((await subscription(source)).expiredRenewalPaymentId,ongoing.id);
 outage=false;
 results.set(ongoing.id,'canceled');
 await checkDue(ongoing.id);
 const beforeChecks=bankCalls;
 const afterCancel=await Promise.all([subscription(source),subscription(source)]);
 assert.equal(bankCalls,beforeChecks+1);
 const cancelled=afterCancel.find(row=>row.renewalStatus==='failed');
 assert(cancelled?.expired);assert.equal(cancelled.openRenewal,undefined);
 assert.equal((await subscription(source)).expiredRenewalPaymentId,undefined);
 await moveExpiry(expiresOn);
 assert.equal((await subscription(source)).appleRenewalPayment.state,'retry');
 const selection=await shop.paymentSelection(req,owner,ongoing.id,{force:true});
 assert.equal(selection.status,'failed');assert.equal(selection.quote.balanceCents,0);
 assert.equal((await shop.getDraft(req,owner,draft.draftId)).values.roomCode,'0012');
 const parallel=await Promise.allSettled([attempt(),attempt()]);const replacement=parallel.find(r=>r.status==='fulfilled')?.value;
 assert(replacement);assert.equal(launches,2);
 assert.equal((await pool.query('select count(*)::int n from epoint_checkout_requests where previous_attempt=$1',[ongoing.id])).rows[0].n,1);
 await moveExpiry(past);
 results.set(replacement.id,'success');await checkDue(replacement.id);
 const paidExpired=await subscription(source);
 assert.equal(paidExpired.openRenewal.paid,true);assert.equal(paidExpired.expiredRenewalPaymentId,undefined);
 await settle(replacement.id);await moveExpiry(expiresOn);
 const after=await subscription(source);assert.equal(after.renewalStatus,'renewal_waiting');assert.equal(after.expiresOn,expiresOn);assert.equal(after.openRenewal.paid,true);
 assert.equal((await pool.query('select count(*)::int n from subscription_renewals r join payment_orders o on o.id=r.order_id where r.source_id=$1 and o.payment_confirmed',[source])).rows[0].n,1);
 assert.equal((await pool.query('select cents::int from wallet_accounts where user_id=$1',['a'])).rows[0].cents,0);
 assert(bankCalls>0);console.log('PASS: interrupted launch, provider pending/outage, confirmed cancellation, retained draft and 0012, zero-balance card retry, parallel checkout, repeated success, single paid renewal');
}finally{await f.close();}
