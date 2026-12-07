import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';
import {startEpointCheckout,readEpointPayment,resolveEpointReturn} from '../mirpanel-admin/epoint-checkout.mjs';
import {acceptEpointResult} from '../mirpanel-admin/epoint-reconcile.mjs';
import {verifyEpointResult,settleEpointResult} from '../mirpanel-admin/epoint-result.mjs';
import {drainEpointPurchases,ensureEpointPurchases,recordPurchaseStatus} from '../mirpanel-admin/epoint-purchase.mjs';
import {saveReadyStock} from '../mirpanel-admin/community/ready-stock.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {signature} from '../mirpanel-admin/employee-security.mjs';
import {reportOrderFinance} from '../mirpanel-admin/payment-order-report.mjs';
import {paymentHistory} from '../mirpanel-admin/community/account-panel.mjs';
import {createShop} from '../mirpanel-admin/shop.mjs';
process.env.MIRPANEL_CART_V2_TEST='1';
const env={EPOINT_PRODUCT_CARD_ENABLED:'true',EPOINT_CHECKOUT_ENABLED:'true',EPOINT_PUBLIC_KEY:'synthetic-direct-public',EPOINT_PRIVATE_KEY:'synthetic-private',EPOINT_TOKEN_WIDGET_ENABLED:'true',EPOINT_APPLE_DOMAIN_VERIFIED:'true',EPOINT_APPLE_PAY_ENABLED:'true',EPOINT_GOOGLE_PAY_ENABLED:'true',EPOINT_BIRBANK_ENABLED:'true',EPOINT_M10_ENABLED:'true',EPOINT_PRODUCT_PURCHASES_ENABLED:'true'};
Object.assign(process.env,env);
const config={epointProductPaymentsEnabled:true,encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')};
const f=await shopFixture({paymentConfig:config}),{pool,shop,id}=f,owner='a'.repeat(64),req={user:'a'};
let checks=0;const eq=(a,b)=>{assert.deepEqual(a,b);checks++;};
try{
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',2000)");
 await ensureEpointPurchases(pool);await ensureEpointPurchases(pool);
 await pool.query(f.db.read('mirpanel-admin/community/payment-history-number-migration.sql'));
 await f.db.exec(f.db.read('mirpanel-admin/community/ready-stock-migration.sql'));
 await saveReadyStock(pool,createPaymentSecurity(config),config.tokenSecret,f.catalog,'synthetic',{productId:'ordinary',index:0,planSignature:signature(f.catalog.products[0].plans[0]),requestId:id(),autoWallet:true,messages:Array.from({length:15},(_,i)=>'Synthetic isolated account '+i)});
 const quote=await shop.quote(req,[{productId:'ordinary',planIndex:0,quantity:1}],owner);
 const ordinary={productId:'ordinary',planIndex:0,quantity:1,termsVersion:quote.items[0].termsVersion};
 const wallet=await shop.checkout(req,owner,{items:[ordinary],mode:'wallet',requestId:id(),consentAccepted:true});eq(wallet.paymentConfirmed,true);
 const balance=async()=>Number((await pool.query("select cents from wallet_accounts where user_id='a'")).rows[0].cents);
 eq(await balance(),1500);
 for(const method of ['card','apple-pay','google-pay','birbank','m10']){
  const body={items:[{...ordinary,quantity:2}],mode:'epoint',epointMethod:method,requestId:id(),consentAccepted:true,expectedTotalCents:1000};
  const [g,h]=await Promise.all([shop.checkout(req,owner,body),shop.checkout(req,owner,body)]);eq(g.id,h.id);eq(g.paymentConfirmed,false);eq(g.totalCents,1000);
  eq((await pool.query('select count(*)::int n from customer_order_deliveries where order_id=$1',[g.orderId])).rows[0].n,0);
  await assert.rejects(pool.query("update payment_orders set payment_confirmed=true where id=$1",[g.orderId]),/EPOINT_PAYMENT_NOT_CONFIRMED/);checks++;
  const transaction='synthetic_'+g.id;let creates=0,status='new',badAmount=false;
  const send=async(url,options)=>{
   const p=JSON.parse(Buffer.from(options.body.get('data'),'base64'));
   if(url.endsWith('/wallet/status'))return Response.json({'9':'m10','10':'Birbank'});
   if(url.endsWith('/get-status'))return Response.json({status,code:status==='success'?'succeeded':'000',amount:badAmount?11:10,currency:'AZN',transaction,order_id:'mp_ep_'+g.id});
   creates++;eq(Number(p.amount),10);eq(p.order_id,'mp_ep_'+g.id);
   return Response.json(method.endsWith('-pay')?{status:'success',payment:{transaction,merchant_order_id:'mp_ep_'+g.id,total:10,widget_url:'https://epoint.az/synthetic-widget'}}:{status:'success',transaction,redirect_url:'https://epoint.az/synthetic-wallet'});
  };
  const start=()=>startEpointCheckout(pool,'a',{method,requestId:g.id},{env,send,purchaseId:g.id});
  await Promise.all([start(),start()]);eq(creates,1);
  const page=await readEpointPayment(pool,'a',g.id);eq(page.purpose,'purchase');eq(page.cents,1000);eq(page.status,'pending');
  await assert.rejects(readEpointPayment(pool,'b',g.id),{status:404});checks++;
  await assert.rejects(startEpointCheckout(pool,'a',{method,requestId:g.id,amount:'10'},{env,send}),{status:409});checks++;
  const callback=(overrides={})=>{const data=Buffer.from(JSON.stringify({order_id:'mp_ep_'+g.id,transaction,status:'success',operation_code:'100',amount:'10.00',currency:'AZN',...overrides})).toString('base64');return verifyEpointResult(Buffer.from(JSON.stringify({data,signature:createHash('sha1').update(env.EPOINT_PRIVATE_KEY+data+env.EPOINT_PRIVATE_KEY).digest('base64')})),'application/json',env.EPOINT_PRIVATE_KEY);};
  await assert.rejects(acceptEpointResult(pool,callback({amount:'11'}),{env,send}),{status:409});checks++;
  status='failed';await acceptEpointResult(pool,callback(),{env,send});eq((await readEpointPayment(pool,'a',g.id)).status,'failed');eq(await balance(),1500);eq((await shop.get(req,owner,g.id)).items[0].status,'rejected');
  const event=(await pool.query("select checkout_snapshot->'epointPayment'->'cancellationInfo' event from public.payment_orders where id=$1",[g.orderId])).rows[0]?.event;
  eq(event.source,'verified-provider-status');eq(Number.isFinite(Date.parse(event.at)),true);eq(event.code,'provider_failed');
  await recordPurchaseStatus(pool,g.id,'failed','100');eq((await pool.query("select checkout_snapshot->'epointPayment'->'cancellationInfo' event from public.payment_orders where id=$1",[g.orderId])).rows[0].event.at,event.at);
  status='success';badAmount=true;await assert.rejects(acceptEpointResult(pool,callback(),{env,send}),{status:409});checks++;badAmount=false;
  await Promise.all(Array.from({length:8},()=>acceptEpointResult(pool,callback(),{env,send})));
  const paid=await readEpointPayment(pool,'a',g.id);eq(paid.status,'success');eq(paid.orderId,g.orderId);eq(await balance(),1500);
  eq((await pool.query('select fee_cents from epoint_purchases where id=$1',[g.id])).rows[0].fee_cents,30);
  eq((await pool.query("select count(*)::int n from wallet_ledger where request_id=$1",[g.id])).rows[0].n,0);
  await settleEpointResult(pool,callback());eq(await balance(),1500);
  await assert.rejects(settleEpointResult(pool,{...callback(),transaction:'different-real-payment-'+g.id}),{status:409});checks++;
  eq((await pool.query('select count(*)::int n from customer_order_deliveries where order_id=$1',[g.orderId])).rows[0].n,0);
  await Promise.all([drainEpointPurchases(pool,config),drainEpointPurchases(pool,config)]);
  eq((await pool.query('select sum(quantity)::int n from customer_order_deliveries where order_id=$1',[g.orderId])).rows[0].n,2);
  await drainEpointPurchases(pool,config);
  eq((await pool.query('select sum(quantity)::int n from customer_order_deliveries where order_id=$1',[g.orderId])).rows[0].n,2);
  eq((await shop.get(req,owner,g.id)).deliveryStatus,'completed');eq((await readEpointPayment(pool,'a',g.id)).deliveryStatus,'completed');
  const order=(await pool.query('select * from payment_orders where id=$1',[g.orderId])).rows[0];
  const finance=reportOrderFinance({...order,cost_price_snapshot:'2.00',cost_lines_snapshot:null});
  eq(finance.cost_price_snapshot,'2.00');eq(finance.payment_fee_snapshot,'0.30');eq(finance.profit_snapshot,'7.70');
  const history=await paymentHistory(pool,'a',new URLSearchParams());eq(history.items.some(x=>x.id===g.id&&x.kind==='order'&&x.status==='success'&&x.method===method),true);
  eq((await paymentHistory(pool,'b',new URLSearchParams())).items.some(x=>x.id===g.id),false);
 }
 // A late verified payment may allocate only real remaining stock, once,
 // even after its old inventory reservation expired. It is never wallet credit.
 const late=await shop.checkout(req,owner,{items:[ordinary],mode:'epoint',epointMethod:'birbank',requestId:id(),consentAccepted:true});
 await pool.query("update epoint_purchases set created_at=now()-interval '11 minutes' where id=$1",[late.id]);
 await drainEpointPurchases(pool,config);
 eq(!!(await pool.query('select reservation_released_at from epoint_purchases where id=$1',[late.id])).rows[0].reservation_released_at,true);
 const lateTransaction='synthetic_late_'+late.id;
 await startEpointCheckout(pool,'a',{requestId:late.id,method:'birbank'},{env,purchaseId:late.id,send:async url=>Response.json(url.endsWith('/wallet/status')?{'10':'Birbank'}:{transaction:lateTransaction,redirect_url:'https://epoint.az/synthetic'})});
 await acceptEpointResult(pool,{id:late.id,cents:500,status:'success',transaction:lateTransaction,operationCode:'100'},{env,send:async()=>Response.json({transaction:lateTransaction,status:'success',code:'000',amount:5,currency:'AZN'})});
 eq((await readEpointPayment(pool,'a',late.id)).fulfillmentState,'awaiting_stock');
 await drainEpointPurchases(pool,config);
 eq((await pool.query('select count(*)::int n from customer_order_deliveries where order_id=$1',[late.orderId])).rows[0].n,1);
 await drainEpointPurchases(pool,config);eq((await pool.query('select count(*)::int n from customer_order_deliveries where order_id=$1',[late.orderId])).rows[0].n,1);
 eq(await balance(),1500);
 // Second real payment is accounted separately but cancellation hold forbids
 // both direct and background allocation, with no refund or wallet mutation.
 const held=await shop.checkout(req,owner,{items:[ordinary],mode:'epoint',epointMethod:'birbank',requestId:id(),consentAccepted:true});
 await pool.query("insert into fulfillment_holds(order_id,reason,actor) values($1,'Synthetic cancellation request','synthetic-owner')",[held.orderId]);
 const heldTx='held_'+held.id;
 await startEpointCheckout(pool,'a',{requestId:held.id,method:'birbank'},{env,purchaseId:held.id,send:async url=>Response.json(url.endsWith('/wallet/status')?{'10':'Birbank'}:{transaction:heldTx,redirect_url:'https://epoint.az/synthetic'})});
 await acceptEpointResult(pool,{id:held.id,cents:500,status:'success',transaction:heldTx,operationCode:'100'},{env,send:async()=>Response.json({transaction:heldTx,order_id:'mp_ep_'+held.id,status:'success',code:'succeeded',amount:5})});
 await Promise.all([drainEpointPurchases(pool,config),drainEpointPurchases(pool,config)]);
 eq((await readEpointPayment(pool,'a',held.id)).status,'success');eq((await pool.query('select count(*)::int n from customer_order_deliveries where order_id=$1',[held.orderId])).rows[0].n,0);eq(await balance(),1500);
 await assert.rejects(pool.query("insert into customer_order_deliveries(id,order_id,line_index,quantity,message_cipher,actor) values($1,$2,0,1,'synthetic','test:auto')",[id(),held.orderId]),/FULFILLMENT_ON_HOLD/);checks++;
 await assert.rejects(shop.checkout(req,owner,{items:[{...ordinary,productId:'zero'}],mode:'epoint',epointMethod:'birbank',requestId:id(),consentAccepted:true}),{status:409});checks++;
 await pool.query("update shop_checkouts set created_at=now()-interval '1 minute',submitted_at=case when submitted_at is not null then now()-interval '1 minute' end");
 const count=Number((await pool.query('select count(*) n from epoint_purchases')).rows[0].n);
 let starts=0,startId,apiStatus='new',apiCode=null;const apiShop=createShop({context:async r=>({pool,user:r.user}),catalog:async()=>f.catalog,snapshot:()=>f.rpc('inventory_snapshot'),store:f.store,config,epointTransport:async url=>{
  if(url.endsWith('/wallet/status'))return Response.json({'10':'Birbank'});if(url.endsWith('/get-status'))return Response.json({status:apiStatus,code:apiCode||(apiStatus==='error'?'canceled':apiStatus==='success'?'succeeded':null),amount:5,transaction:'synthetic_api_tx',order_id:'mp_ep_'+startId});starts++;
  return Response.json({status:'success',transaction:'synthetic_api_tx',redirect_url:'https://epoint.az/synthetic-api'});
 }});
 const request={items:[ordinary],epointMethod:'birbank',requestId:id(),expectedTotalCents:500,consentAccepted:true};
 const parallel=await Promise.allSettled([apiShop.startProductPayment(req,owner,request),apiShop.startProductPayment(req,owner,request)]);
 const start1=parallel.find(x=>x.status==='fulfilled').value;startId=start1.id;
 for(const result of parallel)if(result.status==='rejected'){eq(result.reason.status,409);}
 const start2=await apiShop.startProductPayment(req,owner,request);eq(start1.id,start2.id);eq(starts,1);eq(await balance(),1500);
 await assert.rejects(apiShop.startProductPayment({user:'b'},owner,request),{status:403});checks++;
 await assert.rejects(apiShop.startProductPayment(req,owner,{...request,requestId:id(),expectedTotalCents:1}),{status:409});checks++;
 eq(starts,1);
 await ensureEpointPurchases(pool);eq(Number((await pool.query('select count(*) n from epoint_purchases')).rows[0].n),count+1);
 // New UUIDs with the same method reuse the active purchase; switching is covered separately.
 eq((await apiShop.startProductPayment(req,owner,{...request,requestId:id()})).id,start1.id);eq(starts,1);
 eq((await pool.query('select payment_confirmed from payment_orders where id=(select order_id from epoint_purchases where id=$1)',[start1.id])).rows[0].payment_confirmed,false);
 // A fresh signed-provider cancellation is the only safe replacement here.
 apiStatus='error';const replacementRequest=id();const replacement=await apiShop.startProductPayment(req,owner,{...request,epointMethod:'card',requestId:replacementRequest});assert.notEqual(replacement.id,start1.id);checks++;eq(starts,2);
 eq((await pool.query('select count(*)::int n from customer_order_deliveries where order_id=(select order_id from epoint_purchases where id=$1)',[replacement.id])).rows[0].n,0);
 eq(await balance(),1500);
 apiCode='TIMEOUT';startId=replacement.id;await assert.rejects(apiShop.startProductPayment(req,owner,{...request,epointMethod:'card',requestId:replacementRequest}),e=>e.code==='PAYMENT_LINK_EXPIRED');checks++;const expired=await readEpointPayment(pool,'a',replacement.id);eq(expired.openingExpired,true);eq(expired.status,'failed');eq(starts,2);apiCode=null;
 // This is a ready-account package, not a manual service with no stock policy.
 await saveReadyStock(pool,createPaymentSecurity(config),config.tokenSecret,f.catalog,'synthetic',{productId:'unlimited',index:0,planSignature:signature(f.catalog.products.find(p=>p.id==='unlimited').plans[0]),requestId:id(),autoWallet:true,messages:[]});
 const bundleQuote=await shop.quote(req,[ordinary,{productId:'unlimited',planIndex:0,quantity:1}],owner);
 const bundleItems=bundleQuote.items.map(x=>({productId:x.productId,planIndex:x.planIndex,quantity:x.quantity,termsVersion:x.termsVersion}));
 const bundle=await shop.checkout(req,owner,{items:bundleItems,mode:'epoint',epointMethod:'google-pay',requestId:id(),expectedTotalCents:1100,consentAccepted:true});
 eq(bundle.items.length,2);
 const bundleTx='synthetic_bundle_'+bundle.id;
 await startEpointCheckout(pool,'a',{method:'google-pay',requestId:bundle.id},{env,purchaseId:bundle.id,send:async()=>Response.json({status:'success',payment:{merchant_order_id:'mp_ep_'+bundle.id,total:11,transaction:bundleTx,widget_url:'https://epoint.az/synthetic-bundle'}})});
 await acceptEpointResult(pool,{id:bundle.id,status:'success',transaction:bundleTx,cents:1100,operationCode:'100'},{env,send:async()=>Response.json({status:'success',transaction:bundleTx,amount:11,code:'000',currency:'AZN',order_id:'mp_ep_'+bundle.id})});
 await drainEpointPurchases(pool,config);eq((await readEpointPayment(pool,'a',bundle.id)).status,'success');eq(await balance(),1500);
 eq((await pool.query('select sum(quantity)::int n from customer_order_deliveries where order_id=$1',[bundle.orderId])).rows[0].n,1);
 eq((await readEpointPayment(pool,'a',bundle.id)).fulfillmentState,'awaiting_stock');
 const unlimited=f.catalog.products.find(p=>p.id==='unlimited');await saveReadyStock(pool,createPaymentSecurity(config),config.tokenSecret,f.catalog,'synthetic',{productId:'unlimited',index:0,planSignature:signature(unlimited.plans[0]),requestId:id(),autoWallet:true,messages:['Synthetic replenished account']});
 await pool.query("update epoint_purchases set next_delivery_at=now() where id=$1",[bundle.id]);await Promise.all([drainEpointPurchases(pool,config),drainEpointPurchases(pool,config)]);eq((await pool.query('select sum(quantity)::int n from customer_order_deliveries where order_id=$1',[bundle.orderId])).rows[0].n,2);eq((await readEpointPayment(pool,'a',bundle.id)).fulfillmentState,'ready');
 await drainEpointPurchases(pool,config);eq((await pool.query('select sum(quantity)::int n from customer_order_deliveries where order_id=$1',[bundle.orderId])).rows[0].n,2);
 const finiteQuote=await shop.quote(req,[{productId:'finite',planIndex:0,quantity:1}],owner);
 const finite={productId:'finite',planIndex:0,quantity:1,termsVersion:finiteQuote.items[0].termsVersion};
 const races=await Promise.allSettled([id(),id()].map(requestId=>shop.checkout(req,owner,{items:[finite],mode:'epoint',epointMethod:'birbank',requestId,consentAccepted:true,expectedTotalCents:600})));
 eq(races.filter(x=>x.status==='fulfilled').length,1);eq(races.filter(x=>x.status==='rejected'&&x.reason.status===409).length,1);eq(await balance(),1500);
 eq((await f.rpc('inventory_snapshot')).find(x=>x.productId==='finite').available,0);
 const resolved=await resolveEpointReturn(pool,'a');eq(resolved.candidates.length>0,true);eq((await resolveEpointReturn(pool,'b')).candidates.length,0);await assert.rejects(resolveEpointReturn(pool,null),{status:401});checks++;
 console.log(JSON.stringify({checks,realProviderCalls:0,realPayments:0,walletUnchangedOnDirectPurchase:true}));
}finally{await f.close();}
