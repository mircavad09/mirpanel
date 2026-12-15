import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';
import {createShop} from '../mirpanel-admin/shop.mjs';
import {acceptEpointResult} from '../mirpanel-admin/epoint-reconcile.mjs';
import {verifyEpointResult} from '../mirpanel-admin/epoint-result.mjs';
import {orderPaymentView} from '../mirpanel-admin/order-payment-view.mjs';
import {paymentHistory} from '../mirpanel-admin/community/account-panel.mjs';

process.env.MIRPANEL_CART_V2_TEST='1';
const env={EPOINT_PRODUCT_CARD_ENABLED:'true',EPOINT_CHECKOUT_ENABLED:'true',EPOINT_PUBLIC_KEY:'synthetic',EPOINT_PRIVATE_KEY:'synthetic',
 EPOINT_TOKEN_WIDGET_ENABLED:'true',EPOINT_APPLE_DOMAIN_VERIFIED:'true',EPOINT_APPLE_PAY_ENABLED:'true',EPOINT_PRODUCT_PURCHASES_ENABLED:'true',EPOINT_BIRBANK_ENABLED:'true'};
Object.assign(process.env,env);
const config={epointProductPaymentsEnabled:true,encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')};
const f=await shopFixture({paymentConfig:config}),{pool,id}=f,owner='a'.repeat(64),req={user:'a'};
const states=new Map();let opens=0,lookups=0,opening='ready';
const send=async(url,options)=>{
 const payload=JSON.parse(Buffer.from(options.body.get('data'),'base64'));
 if(url.endsWith('wallet/status'))return Response.json({'10':'Birbank'});
 const ref=payload.order_id?.slice(6)||payload.transaction?.slice(3),transaction='tx_'+ref;
 if(url.endsWith('get-status')){
  lookups++;let status=states.get(ref)||'new';if(status==='unavailable')throw Error('Isolated transport failure');
  if(status==='merchant-only'){if(payload.transaction)return Response.json({status:'server_error',message:'record not found'});status='success';}
  return Response.json({transaction,order_id:'mp_ep_'+ref,status,code:status==='success'?'000':status==='canceled'?'180':null,amount:'5.49',currency:'AZN'});
 }
 assert.equal(Number(payload.amount??payload.total),5.49);opens++;
 if(opening==='declined')return Response.json({status:'error',code:'TEST_DECLINE'});
 if(opening==='missing-link')return Response.json({status:'success',transaction,redirect_url:null});
 if(opening==='lost-response')throw Error('Synthetic opening transport failure');
 return Response.json({status:'success',transaction,redirect_url:payload.wallet_id===10?'https://epoint.az/wallet/pay-with-wallet/bir_bank':'https://epoint.az/test',payment:{merchant_order_id:payload.order_id,total:5.49,transaction,widget_url:'https://epoint.az/test'}});
};
const shop=createShop({context:async r=>({pool,user:r.user}),catalog:async()=>f.catalog,snapshot:()=>f.rpc('inventory_snapshot'),store:f.store,config,epointTransport:send});
const balance=async()=>Number((await pool.query("select cents from wallet_accounts where user_id='a'")).rows[0].cents);
const debitCount=async()=>Number((await pool.query("select count(*) from wallet_ledger where kind='purchase_debit'")).rows[0].count);
const paidCount=async()=>Number((await pool.query("select count(*) from public.payment_orders where payment_confirmed is true")).rows[0].count);
const elapsed=ref=>pool.query("update epoint_checkout_requests set check_started_at=now()-interval '20 seconds',next_check_at=clock_timestamp() where id=$1",[ref]);
const callback=ref=>acceptEpointResult(pool,{id:ref,status:'success',transaction:'tx_'+ref,cents:549,operationCode:'100'},{env,send});
// Synthetic only: mocked Epoint status (states), synthetic user 'a', synthetic products.
try{
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',5000)");
 const open=async sku=>{f.catalog.products.push({id:sku,title:sku,active:true,plans:[{label:'Test',price:5.49}]});
  const item={productId:sku,planIndex:0,quantity:1},q=await shop.quote(req,[item],owner);
  const buy={items:[{...item,termsVersion:q.items[0].termsVersion}],consentAccepted:true,expectedTotalCents:549};
  const {id:ref}=await shop.startProductPayment(req,owner,{...buy,epointMethod:'card',requestId:id()});return {ref,buy};};
 // T3 — Epoint unreachable → 409 with the clear message, balance untouched, attempt stays open.
 {const {ref,buy}=await open('t3');states.set(ref,'unavailable');const b0=await balance(),d0=await debitCount();
  await assert.rejects(shop.checkout(req,owner,{...buy,mode:'wallet',requestId:id()}),e=>e.status===409&&e.code==='PAYMENT_PREVIOUS_PENDING'&&/hələ açıqdır/.test(e.message));
  assert.equal(await balance(),b0);assert.equal(await debitCount(),d0);
  assert.notEqual((await pool.query('select abandon_reason from epoint_checkout_requests where id=$1',[ref])).rows[0].abandon_reason,'customer_returned');
  states.set(ref,'failed');await shop.checkout(req,owner,{...buy,mode:'wallet',requestId:id()}).catch(()=>{});console.log('PASS T3 Epoint error → 409, balance unchanged');}
 // T2 — Epoint says paid → no balance debit, PAYMENT_ALREADY_PAID.
 {const {ref,buy}=await open('t2');states.set(ref,'success');const b0=await balance(),d0=await debitCount();
  await assert.rejects(shop.checkout(req,owner,{...buy,mode:'wallet',requestId:id()}),e=>e.code==='PAYMENT_ALREADY_PAID');
  assert.equal(await balance(),b0);assert.equal(await debitCount(),d0);console.log('PASS T2 Epoint paid → no debit');}
 // Signed expired-link callback omits amount and operation, but matches the already bound transaction.
 let t1;{const {ref,buy}=await open('t1');const b0=await balance(),d0=await debitCount(),p0=await paidCount();
  await assert.rejects(shop.checkout(req,owner,{...buy,mode:'wallet',requestId:id()}),{code:'PAYMENT_PREVIOUS_PENDING',paymentRef:ref});
  assert.equal((await shop.abandonPayment(req,owner,ref)).closed,false);
  assert.equal(await balance(),b0);
  const data=Buffer.from(JSON.stringify({order_id:'mp_ep_'+ref,status:'failed',message:'Linkin müddəti bitib',transaction:'tx_'+ref})).toString('base64');
  const signature=createHash('sha1').update(env.EPOINT_PRIVATE_KEY).update(data).update(env.EPOINT_PRIVATE_KEY).digest('base64');
  states.set(ref,'unavailable');
  await acceptEpointResult(pool,verifyEpointResult(Buffer.from(JSON.stringify({data,signature})),'application/json',env.EPOINT_PRIVATE_KEY),{env,send});
  assert.equal((await shop.paymentSelection(req,owner,ref,{observe:true})).openingExpired,true);
  const g=await shop.checkout(req,owner,{...buy,mode:'wallet',requestId:id()});assert.ok(g&&g.id);
  assert.equal(await debitCount(),d0+1);assert.equal(await paidCount(),p0+1);assert.equal(await balance(),b0-549);
  const q=(await pool.query('select result_code,result_status from epoint_checkout_requests where id=$1',[ref])).rows[0];assert.equal(q.result_code,'TIMEOUT');assert.equal(q.result_status,'error');
  t1={ref};console.log('PASS B1 signed expiry → wallet paid once, even with get-status unavailable');}
 {const {ref,buy}=await open('b2');const d0=await debitCount();
  assert.equal((await shop.abandonPayment(req,owner,ref)).status,'pending');
  states.set(ref,'canceled');await elapsed(ref);
  assert.equal((await shop.abandonPayment(req,owner,ref)).closed,true);
  await shop.checkout(req,owner,{...buy,mode:'wallet',requestId:id(),previousPayment:ref});
  assert.equal(await debitCount(),d0+1);console.log('PASS B2 active protected; provider-confirmed cancellation unblocks wallet');}
 {const {ref,buy}=await open('expired-no-callback'),d0=await debitCount();
  await pool.query("update shop_checkouts set expires_at=now()-interval '1 minute' where id=$1",[ref]);
  await assert.rejects(shop.checkout(req,owner,{...buy,mode:'wallet',requestId:id()}),{code:'PAYMENT_PREVIOUS_PENDING',paymentRef:ref});
  states.set(ref,'expired');await elapsed(ref);
  const checks=lookups;
  await shop.checkout(req,owner,{...buy,mode:'wallet',requestId:id()});
  assert.equal(lookups,checks+1);assert.equal(await debitCount(),d0+1);
  console.log('PASS B1 fallback: expired local checkout is still blocked until get-status confirms expiry');}
 // T4 — late signed success for the closed attempt → no second order (existing late-success rule).
 {const p0=await paidCount();states.set(t1.ref,'success');await callback(t1.ref).catch(()=>{});
  assert.equal((await pool.query('select count(*)::int n from epoint_excess_payments where payment_id=$1',[t1.ref])).rows[0].n,1);
  assert.equal(await paidCount(),p0,'no second confirmed order');console.log('PASS T4 late callback → no second order');}
 // T5 — two parallel wallet payments for the same cart → only one debit.
 {f.catalog.products.push({id:'t5',title:'t5',active:true,plans:[{label:'Test',price:5.49}]});const item={productId:'t5',planIndex:0,quantity:1},q=await shop.quote(req,[item],owner);
  const buy={items:[{...item,termsVersion:q.items[0].termsVersion}],consentAccepted:true,expectedTotalCents:549,mode:'wallet'};const d0=await debitCount(),b0=await balance();
  const p0=await paidCount(),r=await Promise.all(Array.from({length:20},()=>shop.checkout(req,owner,{...buy,requestId:id()})));
  assert.equal(new Set(r.map(x=>x.id)).size,1);assert.equal(await paidCount(),p0+1);assert.equal(await debitCount(),d0+1);assert.equal(await balance(),b0-549);console.log('PASS B4 twenty parallel clicks → one confirmed order and debit');}
 console.log('test-wallet-after-epoint-open PASS');
}finally{await f.close();}
