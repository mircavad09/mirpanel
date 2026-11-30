// Isolated database only. All supplier/provider calls are forbidden or synthetic.
import assert from 'node:assert/strict';
import {shopFixture} from './shop-test-fixture.mjs';
import {requireCheckoutAccount,checkoutVerificationMessage} from '../mirpanel-admin/checkout-account.mjs';
import {startEpointCheckout,readEpointCheckout,readEpointPayment} from '../mirpanel-admin/epoint-checkout.mjs';
import {acceptEpointResult} from '../mirpanel-admin/epoint-reconcile.mjs';
import {receiptFixture} from './receipt-gate-fixture.mjs';
import {createPaymentSystem} from '../mirpanel-admin/payment-api.mjs';
process.env.MIRPANEL_CART_V2_TEST='1';
const env={EPOINT_CHECKOUT_ENABLED:'true',EPOINT_PRODUCT_PURCHASES_ENABLED:'true',EPOINT_PRODUCT_CARD_ENABLED:'true',EPOINT_GOOGLE_PAY_ENABLED:'true',EPOINT_APPLE_PAY_ENABLED:'true',EPOINT_APPLE_DOMAIN_VERIFIED:'true',EPOINT_TOKEN_WIDGET_ENABLED:'true',EPOINT_BIRBANK_ENABLED:'true',EPOINT_M10_ENABLED:'true',EPOINT_PUBLIC_KEY:'synthetic',EPOINT_PRIVATE_KEY:'synthetic'};Object.assign(process.env,env);
const f=await shopFixture(),{pool,shop,id}=f,owner='a'.repeat(64);let checks=0,providerCalls=0;
const eq=(a,b)=>{assert.deepEqual(a,b);checks++;},denied=async(fn,status,code)=>{await assert.rejects(fn,e=>e.status===status&&e.code===code);checks++;};
const forbidden=async()=>{providerCalls++;throw Error('No live provider allowed');};
try{
 await pool.query('insert into "user"(id,name,email,"emailVerified") values(\'unverified\',\'Synthetic\',\'unverified@example.test\',false)');
 const items=[{productId:'ordinary',planIndex:0,quantity:1}],quote=await shop.quote({},items,owner);eq(quote.items.length,1);const b={items:[{...items[0],termsVersion:quote.items[0].termsVersion}],requestId:id(),consentAccepted:true,expectedTotalCents:500};
 const before=async()=>({reservations:(await pool.query('select count(*)::int n from public.payment_reservations')).rows[0].n,orders:(await pool.query('select count(*)::int n from public.payment_orders')).rows[0].n,ledger:(await pool.query('select count(*)::int n from wallet_ledger')).rows[0].n,checkouts:(await pool.query('select count(*)::int n from shop_checkouts')).rows[0].n});const initial=await before();
 for(const [user,status,code] of [[null,401,'CHECKOUT_LOGIN_REQUIRED'],['unverified',403,'CHECKOUT_EMAIL_UNVERIFIED']]){
  for(const mode of ['wallet','card','epoint'])await denied(()=>shop.checkout({user},owner,{...b,requestId:id(),mode,methodId:f.method,epointMethod:'card'}),status,code);
  for(const method of ['card','apple-pay','google-pay','birbank','m10']){
   await denied(()=>shop.startProductPayment({user},owner,{...b,requestId:id(),epointMethod:method}),status,code);
   await denied(()=>startEpointCheckout(pool,user,{requestId:id(),method,amount:'5.00'},{env,send:forbidden}),status,code);
  }
 }
 eq(await before(),initial);eq(providerCalls,0);
 const legacy=await receiptFixture({createSystem:options=>createPaymentSystem({...options,accountForCheckout:req=>requireCheckoutAccount(pool,req.headers['x-test-user']||null)})});
 try{for(const [user,status,code] of [[null,401,'CHECKOUT_LOGIN_REQUIRED'],['unverified',403,'CHECKOUT_EMAIL_UNVERIFIED']])for(const path of ['/reservations','/orders']){
  const response=await fetch(legacy.origin+'/api/payments'+path,{method:'POST',headers:{Origin:legacy.origin,'Content-Type':'application/json',...(user?{'x-test-user':user}:{})},body:'{}'});eq(response.status,status);eq((await response.json()).code,code);
 }eq(legacy.state.reservationCalls,0);eq(legacy.state.orderCalls,0);eq(legacy.state.uploadCalls,0);}finally{legacy.server.closeAllConnections();await new Promise(r=>legacy.server.close(r));}
 // Neither a client flag nor a cached session copy can authorize the database user.
 await denied(()=>shop.checkout({user:'unverified',emailVerified:true},owner,{...b,mode:'wallet'}),403,'CHECKOUT_EMAIL_UNVERIFIED');
 await assert.rejects(requireCheckoutAccount(pool,'unverified'),e=>e.message===checkoutVerificationMessage);checks++;
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',2000)");
 const req={user:'a'},requestId=id();const [one,two]=await Promise.all([shop.checkout(req,owner,{...b,requestId,mode:'wallet'}),shop.checkout(req,owner,{...b,requestId,mode:'wallet'})]);eq(one.id,two.id);eq(one.paymentConfirmed,true);eq((await pool.query("select cents from wallet_accounts where user_id='a'")).rows[0].cents,'1500');eq((await pool.query("select count(*)::int n from wallet_ledger where kind='purchase_debit'")).rows[0].n,1);
 // Fixture-only revocation models an old account/current DB change. Existing
 // paid history remains readable; new checkout must use the new DB value.
 const existing=id();await startEpointCheckout(pool,'a',{requestId:existing,method:'google-pay',amount:'5.00'},{env,send:async(url,options)=>{const p=JSON.parse(Buffer.from(options.body.get('data'),'base64'));return Response.json({status:'success',payment:{merchant_order_id:p.order_id,total:5,transaction:'tx_'+existing,widget_url:'https://epoint.az/synthetic'}});}});
 await pool.query('update "user" set "emailVerified"=false where id=\'a\'');
 eq((await shop.get(req,owner,one.id)).paymentConfirmed,true);eq((await shop.submit(req,owner,one.id)).paymentConfirmed,true);
 await denied(()=>shop.checkout(req,owner,{...b,requestId:id(),mode:'wallet'}),403,'CHECKOUT_EMAIL_UNVERIFIED');
 await denied(()=>readEpointPayment(pool,'a',existing),403,'CHECKOUT_EMAIL_UNVERIFIED');eq((await readEpointCheckout(pool,'a',existing)).status,'pending');await acceptEpointResult(pool,{id:existing,status:'success',transaction:'tx_'+existing,cents:500,operationCode:'100'},{env,send:async()=>Response.json({status:'success',code:'000',transaction:'tx_'+existing,order_id:'mp_ep_'+existing,amount:5,currency:'AZN'})});eq((await readEpointPayment(pool,'a',existing)).status,'success');
 eq(providerCalls,0);console.log(JSON.stringify({checks,guestAndUnverifiedBlocked:true,allMethods:true,currentDatabaseEvidence:true,paidHistoryPreserved:true,parallelDebitOnce:true,realPayments:0,realSupplierCalls:0}));
}finally{await f.close();}
