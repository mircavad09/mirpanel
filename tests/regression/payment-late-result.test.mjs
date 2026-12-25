// A finished bank payment never blocks the next purchase, and a payment that is
// still open is never closed just because the customer came back to the cart.
// Synthetic customer, products and bank answers only. No network.
import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {shopFixture} from '../../scripts/shop-test-fixture.mjs';
import {createShop} from '../../mirpanel-admin/shop.mjs';
import {acceptEpointResult} from '../../mirpanel-admin/epoint-reconcile.mjs';
import {verifyEpointResult} from '../../mirpanel-admin/epoint-result.mjs';
import {drainEpointPurchases,ensureEpointPurchases,lateCreditKey} from '../../mirpanel-admin/epoint-purchase.mjs';
import {saveReadyStock} from '../../mirpanel-admin/community/ready-stock.mjs';
import {createPaymentSecurity} from '../../mirpanel-admin/payment-security.mjs';
import {markCustomerConfirmed} from '../../mirpanel-admin/epoint-late-payment.mjs';
import {signature} from '../../mirpanel-admin/employee-security.mjs';
import {handleShop} from '../../mirpanel-admin/shop-http.mjs';

process.env.MIRPANEL_CART_V2_TEST='1';
const env={EPOINT_PRODUCT_CARD_ENABLED:'true',EPOINT_CHECKOUT_ENABLED:'true',EPOINT_PUBLIC_KEY:'synthetic',EPOINT_PRIVATE_KEY:'synthetic',
 EPOINT_TOKEN_WIDGET_ENABLED:'true',EPOINT_APPLE_DOMAIN_VERIFIED:'true',EPOINT_APPLE_PAY_ENABLED:'true',EPOINT_PRODUCT_PURCHASES_ENABLED:'true',EPOINT_BIRBANK_ENABLED:'true'};
Object.assign(process.env,env);
const config={epointProductPaymentsEnabled:true,encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')};
const owner='a'.repeat(64),req={user:'a',headers:{}};
let f,pool,id,shop,opened=0;const bank=new Map();
const send=async(url,options)=>{
 const p=JSON.parse(Buffer.from(options.body.get('data'),'base64'));
 if(url.endsWith('wallet/status'))return Response.json({'10':'Birbank'});
 const ref=p.order_id?.slice(6)||p.transaction?.slice(3),transaction='tx_'+ref;
 if(url.endsWith('get-status')){
  const status=bank.get(ref)||'new';if(status==='silent')throw Error('Synthetic bank silence');
  return Response.json({transaction,order_id:'mp_ep_'+ref,status,code:status==='success'?'000':null,amount:'5.00',currency:'AZN'});
 }
 opened++;return Response.json({status:'success',transaction,redirect_url:p.wallet_id===10?'https://epoint.az/wallet/pay-with-wallet/bir_bank':'https://epoint.az/test',
  payment:{merchant_order_id:p.order_id,total:5,transaction,widget_url:'https://epoint.az/test'}});
};
const callback=(ref,status,extra={})=>{
 const data=Buffer.from(JSON.stringify({order_id:'mp_ep_'+ref,transaction:'tx_'+ref,status,...(status==='success'?{code:'000'}:{}),operation_code:'100',amount:'5.00',currency:'AZN',...extra})).toString('base64');
 const signed=createHash('sha1').update(env.EPOINT_PRIVATE_KEY+data+env.EPOINT_PRIVATE_KEY).digest('base64');
 return acceptEpointResult(pool,verifyEpointResult(Buffer.from(JSON.stringify({data,signature:signed})),'application/json',env.EPOINT_PRIVATE_KEY),{env,send});
};
const count=async(sql,args=[])=>Number((await pool.query(sql,args)).rows[0].n);
const balance=()=>count("select cents n from wallet_accounts where user_id='a'");
const credits=ref=>count("select count(*) n from wallet_ledger where user_id='a' and request_id=$1",[lateCreditKey(ref)]);
const delivered=ref=>count('select count(*) n from customer_order_deliveries d join epoint_purchases p on p.order_id=d.order_id where p.id=$1',[ref]);
const paidOrders=()=>count('select count(*) n from public.payment_orders where payment_confirmed is true');
async function basket(sku,{stock=0}={}){
 const product={id:sku,title:sku,active:true,plans:[{label:'1 aylıq',months:1,price:5}]};f.catalog.products.push(product);
 if(stock)await saveReadyStock(pool,createPaymentSecurity(config),config.tokenSecret,f.catalog,'synthetic',{productId:sku,index:0,planSignature:signature(product.plans[0]),requestId:id(),autoWallet:true,messages:Array.from({length:stock},(_,i)=>sku+' synthetic account '+i)});
 const item={productId:sku,planIndex:0,quantity:1},q=await shop.quote(req,[item],owner);
 return {items:[{...item,termsVersion:q.items[0].termsVersion}],consentAccepted:true,expectedTotalCents:500};
}
const pay=(buy,method='birbank',extra={})=>shop.startProductPayment(req,owner,{...buy,epointMethod:method,requestId:id(),...extra});
const wallet=(buy,extra={})=>shop.checkout(req,owner,{...buy,mode:'wallet',requestId:id(),...extra});
// The state the 14 live payments were left in: closed on return, then paid.
async function legacyLateCredit(buy){
 const {id:ref}=await pay(buy);
 await pool.query("update epoint_checkout_requests set result_status='failed',result_code='customer_returned',abandoned_at=clock_timestamp(),abandon_reason='customer_returned',result_checked_at=clock_timestamp() where id=$1",[ref]);
 bank.set(ref,'success');await callback(ref,'success');
 assert.equal(await credits(ref),1);
 return ref;
}
before(async()=>{
 f=await shopFixture({paymentConfig:config});({pool,id}=f);
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',0)");
 await ensureEpointPurchases(pool);
 await pool.query(f.db.read('mirpanel-admin/community/payment-history-number-migration.sql'));
 await f.db.exec(f.db.read('mirpanel-admin/community/ready-stock-migration.sql'));
 shop=createShop({context:async r=>({pool,user:r.user}),catalog:async()=>f.catalog,snapshot:()=>f.rpc('inventory_snapshot'),store:f.store,config,epointTransport:send});
});
after(()=>f?.close());

test('a) a success 27 s after opening completes the order although the customer came back after 4 s',async()=>{
 const buy=await basket('late-a',{stock:2}),b0=await balance(),{id:ref}=await pay(buy);
 // Return to the cart while the bank still says "new" (manual check and automatic check).
 const back=await shop.paymentSelection(req,owner,ref,{force:true});
 assert.equal(back.status,'pending');assert.equal(back.canResume,true);
 assert.equal((await shop.paymentSelection(req,owner,ref,{automatic:true})).status,'pending');
 assert.equal((await pool.query('select reservation_released_at from epoint_purchases where id=$1',[ref])).rows[0].reservation_released_at,null);
 await pool.query("update epoint_checkout_requests set created_at=created_at-interval '27 seconds' where id=$1",[ref]);
 bank.set(ref,'success');await callback(ref,'success');
 await drainEpointPurchases(pool,config);await drainEpointPurchases(pool,config);
 assert.equal((await shop.paymentSelection(req,owner,ref)).status,'success');
 assert.equal(await delivered(ref),1);assert.equal(await credits(ref),0);assert.equal(await balance(),b0);
});

test('b) money credited to the balance: the wallet purchase passes at once',async()=>{
 const buy=await basket('late-b'),ref=await legacyLateCredit(buy);
 const shown=await shop.paymentSelection(req,owner,ref);
 const b0=await balance(),p0=await paidOrders(),g=await wallet(buy,{previousPayment:ref});
 assert.ok(g.orderId);assert.equal(await balance(),b0-500);assert.equal(await paidOrders(),p0+1);
 assert.equal(shown.creditedCents,500);assert.equal(shown.status,'failed');
});

test('b2) after a credit every electronic method opens, and later purchases are new orders',async()=>{
 for(const method of ['card','birbank','apple-pay']){
  const buy=await basket('late-b2-'+method);await legacyLateCredit(buy);
  const agent=method==='apple-pay'?{user:'a',headers:{'user-agent':'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'}}:req;
  const o0=opened,next=await shop.startProductPayment(agent,owner,{...buy,epointMethod:method,requestId:id()});
  assert.ok(next.id);assert.equal(opened,o0+1,method);
 }
 const buy=await basket('late-b2-again'),ref=await legacyLateCredit(buy);
 await pool.query("update wallet_accounts set cents=cents+5000 where user_id='a'");
 const one=await wallet(buy);
 await pool.query("update shop_checkouts set created_at=created_at-interval '1 day',submitted_at=submitted_at-interval '1 day' where id in ($1,$2)",[ref,one.id]);
 assert.notEqual((await wallet(buy)).id,one.id,'a credited attempt must not return yesterday\'s order');
});

test('c) TIMEOUT, canceled and reversed open a new payment at once',async()=>{
 for(const [name,status,extra] of [['timeout','failed',{message:'Linkin müddəti bitib'}],['canceled','failed',{message:'canceled'}],['reversed','returned',{}]]){
  const buy=await basket('final-'+name),{id:ref}=await pay(buy);
  bank.set(ref,status==='returned'?'returned':'error');await callback(ref,status,extra);
  const o0=opened,next=await pay(buy,'card',{previousPayment:ref});
  assert.notEqual(next.id,ref,name);assert.equal(opened,o0+1,name);
 }
});

// GQ-1: an opened page alone no longer blocks (payment-return-closes.test.mjs).
// Protected is the payment the customer already approved.
test('d) approved without a final bank answer: no second payment by any method',async()=>{
 for(const answer of ['silent','new']){
  const buy=await basket('open-'+answer),{id:ref}=await pay(buy);bank.set(ref,answer);await markCustomerConfirmed(pool,'a',ref);
  const o0=opened,p0=await paidOrders(),b0=await balance();
  for(const attempt of [()=>pay(buy,'card'),()=>pay(buy,'card',{previousPayment:ref}),()=>wallet(buy),()=>wallet(buy,{previousPayment:ref})])
   await assert.rejects(attempt(),e=>e.status===409&&['PAYMENT_PREVIOUS_PENDING','PAYMENT_METHOD_PENDING'].includes(e.code)&&e.paymentRef===ref,answer);
  assert.equal(opened,o0);assert.equal(await paidOrders(),p0);assert.equal(await balance(),b0);
  const shown=await shop.paymentSelection(req,owner,ref,{force:true});
  assert.equal(shown.status,'pending');assert.equal(shown.confirming,true);assert.equal(shown.canResume,false);
  bank.set(ref,'failed');await callback(ref,'failed',{message:'canceled'});
  assert.notEqual((await pay(buy,'card')).id,ref,'opens as soon as the bank says no');
 }
});

test('e) repeated callbacks and parallel requests: one order, one credit, one product',async()=>{
 const buy=await basket('twice-e',{stock:3}),{id:ref}=await pay(buy);bank.set(ref,'success');
 const p0=await paidOrders();
 await Promise.all([callback(ref,'success'),callback(ref,'success')]);await callback(ref,'success');
 await Promise.all([drainEpointPurchases(pool,config),drainEpointPurchases(pool,config)]);
 assert.equal(await paidOrders(),p0+1);assert.equal(await delivered(ref),1);assert.equal(await credits(ref),0);
 const again=await basket('twice-e2'),late=await legacyLateCredit(again);
 await Promise.all([callback(late,'success'),callback(late,'success')]);
 assert.equal(await credits(late),1);
 const p1=await paidOrders(),b1=await balance();
 const both=await Promise.all([wallet(again,{previousPayment:late}),wallet(again,{previousPayment:late})]);
 assert.equal(new Set(both.map(x=>x.id)).size,1);assert.equal(await paidOrders(),p1+1);assert.equal(await balance(),b1-500);
});

test('f) a success after a bank cancellation is recorded once and never blocks',async()=>{
 // Nothing else was bought: the paid order itself is completed.
 const buy=await basket('cancel-f',{stock:2}),{id:ref}=await pay(buy);
 bank.set(ref,'error');await callback(ref,'failed',{message:'canceled'});
 bank.set(ref,'success');const p0=await paidOrders(),b0=await balance();
 await callback(ref,'success');await callback(ref,'success');await drainEpointPurchases(pool,config);
 assert.equal(await paidOrders(),p0+1);assert.equal(await delivered(ref),1);assert.equal(await balance(),b0);
 // The same basket was already bought another way: the money goes to the balance once.
 await pool.query("update wallet_accounts set cents=cents+500 where user_id='a'");
 const other=await basket('cancel-f2'),{id:old}=await pay(other);
 bank.set(old,'error');await callback(old,'failed',{message:'canceled'});
 await wallet(other,{previousPayment:old});
 const b1=await balance(),p1=await paidOrders();bank.set(old,'success');
 await Promise.all([callback(old,'success'),callback(old,'success')]);await callback(old,'success');
 assert.equal(await credits(old),1);assert.equal(await balance(),b1+500);assert.equal(await paidOrders(),p1);
});

test('g) two tabs and Back: a finished previousPayment of another basket is ignored',async()=>{
 const first=await basket('tab-g1'),ref=await legacyLateCredit(first);
 const second=await basket('tab-g2');
 assert.ok((await wallet(second,{previousPayment:ref})).orderId);
 const third=await basket('tab-g3');
 assert.ok((await pay(third,'card',{previousPayment:ref})).id);
 // Both tabs keep the credited reference for the same basket; only one order is made.
 const same=await basket('tab-g4'),credited=await legacyLateCredit(same),p0=await paidOrders();
 const tab1=await wallet(same,{previousPayment:credited}),tab2=await wallet(same,{previousPayment:credited});
 assert.equal(tab1.id,tab2.id);assert.equal(await paidOrders(),p0+1);
 // A reference whose payment is being confirmed is not "stale": it stays protected.
 const open=await basket('tab-g5'),{id:pending}=await pay(open);await markCustomerConfirmed(pool,'a',pending);
 await assert.rejects(wallet(await basket('tab-g6'),{previousPayment:pending}),e=>e.status===409);
});

test('409 log names the blocking payment, its status and age, without customer data',async()=>{
 const buy=await basket('log-409'),{id:ref}=await pay(buy);bank.set(ref,'silent');await markCustomerConfirmed(pool,'a',ref);
 const lines=[],original=console.error;console.error=(...a)=>lines.push(a.join(' '));
 try{
  await assert.rejects(handleShop({req:{...req,method:'POST'},res:{},url:new URL('http://local/api/payments/shop/checkout'),shop,browserOrders:{ensure:()=>owner,read:()=>owner},
   rate:async()=>{},readBody:async()=>({...buy,mode:'wallet',requestId:id()}),json:()=>{},config}),{code:'PAYMENT_PREVIOUS_PENDING'});
 }finally{console.error=original;}
 const entry=JSON.parse(lines.find(x=>x.startsWith('Shop API')).slice('Shop API '.length));
 assert.equal(entry.blocking.ref,ref);assert.equal(entry.blocking.status,'new');assert.ok(entry.blocking.ageSeconds>=0);
 assert.deepEqual(Object.keys(entry.blocking).sort(),['ageSeconds','ref','state','status']);
});
