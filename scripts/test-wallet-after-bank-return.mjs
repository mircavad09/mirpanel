import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';
import {createShop} from '../mirpanel-admin/shop.mjs';
import {acceptEpointResult} from '../mirpanel-admin/epoint-reconcile.mjs';

process.env.MIRPANEL_CART_V2_TEST='1';
const env={EPOINT_PRODUCT_CARD_ENABLED:'true',EPOINT_CHECKOUT_ENABLED:'true',EPOINT_PUBLIC_KEY:'synthetic',EPOINT_PRIVATE_KEY:'synthetic',
 EPOINT_TOKEN_WIDGET_ENABLED:'true',EPOINT_APPLE_DOMAIN_VERIFIED:'true',EPOINT_APPLE_PAY_ENABLED:'true',EPOINT_PRODUCT_PURCHASES_ENABLED:'true'};
Object.assign(process.env,env);
const config={epointProductPaymentsEnabled:true,encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')};
const f=await shopFixture({paymentConfig:config}),{pool,id}=f,owner='a'.repeat(64),req={user:'a'};
const states=new Map();let opens=0;
const send=async(url,options)=>{
 const payload=JSON.parse(Buffer.from(options.body.get('data'),'base64'));
 const ref=payload.order_id?.slice(6)||payload.transaction?.slice(3),transaction='tx_'+ref;
 if(url.endsWith('get-status')){
  const status=states.get(ref)||'new';if(status==='unavailable')throw Error('Isolated transport failure');
  return Response.json({transaction,order_id:'mp_ep_'+ref,status,code:status==='success'?'000':status==='canceled'?'180':null,amount:'5.49',currency:'AZN'});
 }
 assert.equal(Number(payload.amount??payload.total),5.49);opens++;
 return Response.json({status:'success',transaction,redirect_url:'https://epoint.az/test',payment:{merchant_order_id:payload.order_id,total:5.49,transaction,widget_url:'https://epoint.az/test'}});
};
const shop=createShop({context:async r=>({pool,user:r.user}),catalog:async()=>f.catalog,snapshot:()=>f.rpc('inventory_snapshot'),store:f.store,config,epointTransport:send});
const balance=async()=>Number((await pool.query("select cents from wallet_accounts where user_id='a'")).rows[0].cents);
const debitCount=async()=>Number((await pool.query("select count(*) from wallet_ledger where kind='purchase_debit'")).rows[0].count);
const paidCount=async()=>Number((await pool.query("select count(*) from public.payment_orders where payment_confirmed is true")).rows[0].count);
const callback=ref=>acceptEpointResult(pool,{id:ref,status:'success',transaction:'tx_'+ref,cents:549,operationCode:'100'},{env,send});
try{
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',549)");
 for(const [sku,method,final] of [['return-cancel','card','canceled'],['return-fail','card','failed'],['return-late','apple-pay','success']]){
  f.catalog.products.push({id:sku,title:'Test product '+sku,active:true,plans:[{label:'Test',price:5.49}]});
  const original={productId:sku,planIndex:0,quantity:1},q=await shop.quote(req,[original],owner);
  assert.equal(q.balanceCents,549);assert.equal(q.totalCents,549);
  const purchase={items:[{...original,termsVersion:q.items[0].termsVersion}],consentAccepted:true,expectedTotalCents:549};
  const start=await shop.startProductPayment(req,owner,{...purchase,requestId:id(),epointMethod:method});
  const ref=start.id,initialPaid=await paidCount(),initialDebits=await debitCount(),beforeOpens=opens;
  await shop.abandonPayment(req,owner,ref); // equivalent to leaving the payment window
  for(const status of ['new','unavailable']){
   states.set(ref,status);
   const result=await shop.paymentSelection(req,owner,ref,{force:true});
   assert.equal(result.status,'pending');assert.equal(result.canSwitch,false);
   const wallet={...purchase,mode:'wallet',requestId:id()};
   await assert.rejects(shop.checkout(req,owner,{...wallet,previousPayment:ref}),{code:'PAYMENT_PREVIOUS_PENDING'});
   await assert.rejects(shop.checkout(req,owner,{...wallet,requestId:id()}),{code:'PAYMENT_PREVIOUS_PENDING',paymentRef:ref});
   await assert.rejects(shop.startProductPayment(req,owner,{...purchase,requestId:id(),epointMethod:'card',previousPayment:ref}),{code:'PAYMENT_PREVIOUS_PENDING'});
   assert.equal(await balance(),549);assert.equal(opens,beforeOpens);
  }
  states.set(ref,final);
  if(final==='success'){
   const debit=shop.checkout(req,owner,{...purchase,mode:'wallet',requestId:id(),previousPayment:ref}).catch(e=>assert.equal(e.code,'PAYMENT_PREVIOUS_PENDING'));
   await Promise.all([callback(ref),callback(ref),debit]);
   assert.equal((await shop.paymentSelection(req,owner,ref,{force:true})).id,ref);
   assert.equal((await shop.checkout(req,owner,{...purchase,mode:'wallet',requestId:id()})).id,ref);
   assert.equal(await debitCount(),initialDebits);assert.equal(await balance(),549);
  }else{
   const resolved=await shop.paymentSelection(req,owner,ref,{force:true});
   assert.equal(resolved.status,'failed');assert.equal(resolved.canSwitch,true);
   const wallet={...purchase,mode:'wallet',requestId:id(),previousPayment:ref};
   const results=await Promise.all([shop.checkout(req,owner,wallet),shop.checkout(req,owner,wallet),
    shop.checkout(req,owner,{...wallet,requestId:id(),previousPayment:null})]);
   assert.equal(new Set(results.map(x=>x.id)).size,1);
   assert.equal(await debitCount(),initialDebits+1);assert.equal(await balance(),0);
   assert.equal((await shop.paymentSelection(req,owner,ref)).id,results[0].id);
   if(final==='failed'){
    states.set(ref,'success');
    await Promise.all([callback(ref),callback(ref)]);
    const excess=(await pool.query('select * from epoint_excess_payments where payment_id=$1',[ref])).rows;
    assert.equal(excess.length,1);assert.equal(excess[0].winner_order_id,results[0].orderId);
    assert.equal(await debitCount(),initialDebits+1);assert.equal(await balance(),0);
   }
  }
  assert.equal(await paidCount(),initialPaid+1);
  await pool.query("update wallet_accounts set cents=549 where user_id='a'"); // fixture reset only
 }
 console.log('PASS: 5.49 AZN balance/basket; Card cancellation/failure, Apple Pay open/unknown/late verified success, tab without a reference, repeated clicks/callbacks; one confirmed order and at most one wallet debit');
}finally{await f.close();}
