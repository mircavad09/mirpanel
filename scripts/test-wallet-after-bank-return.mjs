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
try{
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',549)");
 for(const scenario of ['signed-callback','missing-transaction-index']){
  f.catalog.products.push({id:scenario,title:scenario,active:true,plans:[{label:'Test',price:5.49}]});
  const item={productId:scenario,planIndex:0,quantity:1},q=await shop.quote(req,[item],owner);
  const before=await paidCount(),debits=await debitCount();
  const purchase={items:[{...item,termsVersion:q.items[0].termsVersion}],epointMethod:'card',consentAccepted:true,expectedTotalCents:549};
  const {id:ref}=await shop.startProductPayment(req,owner,{...purchase,requestId:id()});
  if(scenario==='signed-callback'){
   states.set(ref,'unavailable');
   const data=Buffer.from(JSON.stringify({order_id:'mp_ep_'+ref,status:'success',transaction:'tx_'+ref,code:'000',operation_code:100,amount:'5.49'})).toString('base64');
   const signature=createHash('sha1').update(env.EPOINT_PRIVATE_KEY).update(data).update(env.EPOINT_PRIVATE_KEY).digest('base64');
   const result=verifyEpointResult(Buffer.from(JSON.stringify({data,signature})),'application/json',env.EPOINT_PRIVATE_KEY);
   const precedingLookups=lookups;
   await Promise.all([acceptEpointResult(pool,result,{env,send}),acceptEpointResult(pool,result,{env,send})]);
   assert.equal(lookups,precedingLookups);
  }else{
   await pool.query("update epoint_checkout_requests set result_status='success' where id=$1",[ref]);
   states.set(ref,'merchant-only');
   const beforeLookup=lookups;
   assert.equal((await shop.paymentSelection(req,owner,ref,{force:true})).status,'success');
   assert.equal(lookups,beforeLookup+2);
  }
  const {rows:[row]}=await pool.query('select o.*, p.paid_at from public.payment_orders o join epoint_purchases p on p.order_id=o.id where p.id=$1',[ref]);
  assert(row.payment_confirmed);assert.equal(row.checkout_snapshot.epointPayment.confirmedAt,new Date(row.paid_at).toISOString());
  assert.match(orderPaymentView(row).confirmedAtBaku,/^\d{2}\.\d{2}\.\d{4} \d{2}:\d{2}:\d{2}$/);
  assert.equal(await paidCount(),before+1);assert.equal(await debitCount(),debits);
 }
 console.log('PASS: signed callback outage, merchant-ID recovery, duplicate confirmation, persisted Baku time');
 for(const method of ['birbank','apple-pay']){
  const sku='old-interrupted-'+method;
  f.catalog.products.push({id:sku,title:sku,active:true,plans:[{label:'Test',price:5.49}]});
  const item={productId:sku,planIndex:0,quantity:1},q=await shop.quote(req,[item],owner);
  const buy={items:[{...item,termsVersion:q.items[0].termsVersion}],epointMethod:method,consentAccepted:true,expectedTotalCents:549};
  let ref;opening='lost-response';
  await assert.rejects(shop.startProductPayment(req,owner,{...buy,requestId:id()}),err=>!!(ref=err.paymentRef)&&err.code==='PAYMENT_OPENING_UNKNOWN');
  const beforeLookup=lookups,beforeDebit=await debitCount(),beforePaid=await paidCount();
  states.set(ref,'unavailable');
  assert.equal((await shop.paymentSelection(req,owner,ref,{force:true})).verificationUnavailable,true);
  assert.equal(lookups,beforeLookup+1);
  await assert.rejects(shop.checkout(req,owner,{...buy,mode:'wallet',requestId:id()}),{code:'PAYMENT_PREVIOUS_PENDING'});
  await elapsed(ref);states.set(ref,'canceled');
  assert.equal((await shop.paymentSelection(req,owner,ref,{force:true})).cancelled,true);
  assert.equal(await balance(),549);
  const wallet={...buy,mode:'wallet',requestId:id(),previousPayment:ref};
  const [a,b]=await Promise.all([shop.checkout(req,owner,wallet),shop.checkout(req,owner,{...wallet,requestId:id()})]);
  assert.equal(a.id,b.id);assert.equal(await debitCount(),beforeDebit+1);assert.equal(await paidCount(),beforePaid+1);assert.equal(await balance(),0);
  await pool.query("update wallet_accounts set cents=549 where user_id='a'");
 }
 for(const scenario of ['declined','missing-link','lost-response']){
  const sku='card-opening-'+scenario;
  f.catalog.products.push({id:sku,title:sku,active:true,plans:[{label:'Test',price:5.49}]});
  const item={productId:sku,planIndex:0,quantity:1},quote=await shop.quote(req,[item],owner);
  const buy={items:[{...item,termsVersion:quote.items[0].termsVersion}],epointMethod:'card',consentAccepted:true,expectedTotalCents:549};
  const requestId=id(),before=opens;let ref;
  opening=scenario;
  await assert.rejects(shop.startProductPayment(req,owner,{...buy,requestId}),error=>{
   ref=error.paymentRef;return !!ref&&error.code===(scenario==='declined'?'PAYMENT_OPENING_DECLINED':'PAYMENT_OPENING_UNKNOWN');
  });
  const saved=(await pool.query('select state,redirect_url,candidate_transaction from epoint_checkout_requests where id=$1',[ref])).rows[0];
  assert.equal(saved.redirect_url,null);
  assert.equal(saved.candidate_transaction,scenario==='missing-link'?'tx_'+ref:null);
  assert.equal(saved.state,scenario==='declined'?'declined':'creating');
  const projected=await shop.paymentSelection(req,owner,ref,{force:true});
  assert.equal(projected.canResume,false);
  assert.equal(projected.canSwitch,scenario==='declined');
  if(scenario!=='declined'){
   await assert.rejects(shop.startProductPayment(req,owner,{...buy,requestId:id(),previousPayment:ref}),{code:'PAYMENT_PREVIOUS_PENDING'});
   await assert.rejects(shop.checkout(req,owner,{...buy,requestId:id(),mode:'wallet'}),{code:'PAYMENT_PREVIOUS_PENDING'});
   assert.equal(opens,before+1);
   states.set(ref,'canceled');await elapsed(ref);
   assert.equal((await shop.paymentSelection(req,owner,ref,{force:true})).status,'failed');
  }
  opening='ready';
  const next=await shop.startProductPayment(req,owner,{...buy,requestId:id(),previousPayment:ref});
  assert.notEqual(next.id,ref);assert.equal(opens,before+2);
  assert.equal((await shop.paymentSelection(req,owner,next.id)).canResume,true);
 }
 for(const [sku,method,final] of [['return-cancel','birbank','canceled'],['return-fail','card','failed'],['return-late','apple-pay','success']]){
  f.catalog.products.push({id:sku,title:'Test product '+sku,active:true,plans:[{label:'Test',price:5.49}]});
  const original={productId:sku,planIndex:0,quantity:1},q=await shop.quote(req,[original],owner);
  assert.equal(q.balanceCents,549);assert.equal(q.totalCents,549);
  const purchase={items:[{...original,termsVersion:q.items[0].termsVersion}],consentAccepted:true,expectedTotalCents:549};
  const start=await shop.startProductPayment(req,owner,{...purchase,requestId:id(),epointMethod:method});
  const ref=start.id,initialPaid=await paidCount(),initialDebits=await debitCount(),beforeOpens=opens;
  await shop.abandonPayment(req,owner,ref); // equivalent to leaving the payment window
  for(const status of ['new','unavailable']){
   states.set(ref,status);
   await elapsed(ref);
   const result=await shop.paymentSelection(req,owner,ref,{force:true});
   assert.equal(result.status,'pending');assert.equal(result.canSwitch,false);assert.equal(result.verificationUnavailable,status==='unavailable');
   const wallet={...purchase,mode:'wallet',requestId:id()};
   await assert.rejects(shop.checkout(req,owner,{...wallet,previousPayment:ref}),{code:'PAYMENT_PREVIOUS_PENDING'});
   await assert.rejects(shop.checkout(req,owner,{...wallet,requestId:id()}),{code:'PAYMENT_PREVIOUS_PENDING',paymentRef:ref});
   await assert.rejects(shop.startProductPayment(req,owner,{...purchase,requestId:id(),epointMethod:'card',previousPayment:ref}),{code:'PAYMENT_PREVIOUS_PENDING'});
   assert.equal(await balance(),549);assert.equal(opens,beforeOpens);
  }
  states.set(ref,final);
  if(final==='success'){
   const debit=shop.checkout(req,owner,{...purchase,mode:'wallet',requestId:id(),previousPayment:ref}).catch(e=>assert.ok(['PAYMENT_PREVIOUS_PENDING','PAYMENT_ALREADY_PAID'].includes(e.code)));
   await Promise.all([callback(ref),callback(ref),debit]);
   assert.equal((await shop.paymentSelection(req,owner,ref,{force:true})).id,ref);
   assert.equal((await shop.checkout(req,owner,{...purchase,mode:'wallet',requestId:id()})).id,ref);
   assert.equal(await debitCount(),initialDebits);assert.equal(await balance(),549);
  }else{
   await elapsed(ref);
   await pool.query("update epoint_checkout_requests set next_check_at=now()+interval '15 minutes' where id=$1",[ref]);
   assert.equal((await shop.paymentSelection(req,owner,ref)).status,'pending','baseline: normal read waits for the worker even after provider cancellation');
   const beforeBackoff=lookups;
   assert.equal((await shop.paymentSelection(req,owner,ref,{automatic:true})).status,'pending');
   assert.equal(lookups,beforeBackoff,'automatic polling respects provider failure backoff');
   await pool.query('update epoint_checkout_requests set next_check_at=clock_timestamp() where id=$1',[ref]);
   const beforeLookup=lookups;
   const [a,b]=await Promise.all([shop.paymentSelection(req,owner,ref,{automatic:true}),shop.paymentSelection(req,owner,ref,{automatic:true})]);
   assert.equal(lookups,beforeLookup+1,'shared database lease coalesces two return tabs');
   assert.ok([a,b].some(response=>response.status==='failed'));
   const resolved=await shop.paymentSelection(req,owner,ref,{force:true});
   assert.equal(resolved.cancelled,final==='canceled');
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
    // Paid from the balance meanwhile: the refused payment's late money goes to the balance once, no second order.
    assert.equal(excess.length,0);assert.equal((await pool.query('select paid_at from epoint_purchases where id=$1',[ref])).rows[0].paid_at,null);
    assert.equal(await debitCount(),initialDebits+1);assert.equal(await balance(),549);
   }
  }
  assert.equal(await paidCount(),initialPaid+1);
  await pool.query("update wallet_accounts set cents=549 where user_id='a'"); // fixture reset only
 }
 f.catalog.products.push({id:'birbank-retry',title:'Synthetic retry',active:true,plans:[{label:'Test',price:5.49}]});
 const line={productId:'birbank-retry',planIndex:0,quantity:1},q=await shop.quote(req,[line],owner);
 const buy={items:[{...line,termsVersion:q.items[0].termsVersion}],consentAccepted:true,expectedTotalCents:549,epointMethod:'birbank'};
 const original=await shop.startProductPayment(req,owner,{...buy,requestId:id()});
 states.set(original.id,'canceled');
 const final=await shop.paymentSelection(req,owner,original.id,{force:true});
 assert.equal(final.cancelled,true);assert.deepEqual(final.items,buy.items);
 const beforeRetry=opens;
 const next={...buy,previousPayment:original.id};
 const retries=await Promise.allSettled([shop.startProductPayment(req,owner,{...next,requestId:id()}),shop.startProductPayment(req,owner,{...next,requestId:id()})]);
 const winner=retries.find(r=>r.status==='fulfilled')?.value;
 assert.ok(winner);assert.equal(opens,beforeRetry+1);
 const recovered=await shop.startProductPayment(req,owner,{...next,requestId:id()});
 assert.equal(recovered.id,winner.id);assert.equal(opens,beforeRetry+1);
 const current=await shop.paymentSelection(req,owner,original.id,{force:true});
 assert.equal(current.id,winner.id);assert.equal(current.status,'pending');
 const beforePaid=await paidCount();
 states.set(winner.id,'success');
 await Promise.all([callback(winner.id),callback(winner.id)]);
 assert.equal(await paidCount(),beforePaid+1);
 assert.equal((await shop.paymentSelection(req,owner,winner.id)).status,'success');
 assert.equal((await shop.paymentSelection(req,owner,original.id)).id,winner.id);
 for(const [price,scenario] of [[5.49,'direct'],[5.50,'direct'],[5.49,'unissued'],[5.50,'unissued'],[5.49,'stale-ancestor']]){
  const sku='wallet-'+scenario+'-'+price;
  f.catalog.products.push({id:sku,title:sku,active:true,plans:[{label:'Test',price}]});
  await pool.query("update wallet_accounts set cents=600 where user_id='a'");
  const original={productId:sku,planIndex:0,quantity:1},quote=await shop.quote(req,[original],owner);
  const checkout={items:[{...original,termsVersion:quote.items[0].termsVersion}],consentAccepted:true,expectedTotalCents:Math.round(price*100)};
  let oldRef;
  if(scenario==='stale-ancestor'){
   const start=await shop.startProductPayment(req,owner,{...checkout,requestId:id(),epointMethod:'birbank'});oldRef=start.id;
   states.set(oldRef,'canceled');assert.equal((await shop.paymentSelection(req,owner,oldRef,{force:true})).status,'failed');
   const newer=await shop.startProductPayment(req,owner,{...checkout,requestId:id(),epointMethod:'card',previousPayment:oldRef});
   states.set(newer.id,'canceled');assert.equal((await shop.paymentSelection(req,owner,oldRef,{force:true})).id,newer.id);
  }
  if(scenario==='unissued'){
   const interrupted=await shop.checkout(req,owner,{...checkout,mode:'epoint',epointMethod:'birbank',requestId:id()});
   assert.equal((await pool.query('select 1 from epoint_checkout_requests where id=$1',[interrupted.id])).rowCount,0);
   if(price===5.49){
    const result=await shop.paymentSelection(req,'b'.repeat(64),interrupted.id,{force:true});
    assert.equal(result.status,'failed');assert.equal(result.openingFailed,true);
    await assert.rejects(shop.paymentSelection({user:'b'},owner,interrupted.id),{status:404});
   }
  }
  const beforeOpen=opens,beforeDebit=await debitCount(),beforePaid=await paidCount();
  const orders=await Promise.all(['a','b'].map(key=>shop.checkout(req,key.repeat(64),{...checkout,mode:'wallet',requestId:id(),previousPayment:key==='a'?oldRef:undefined})));
  assert.equal(orders[0].id,orders[1].id);
  const {items}=await paymentHistory(pool,'a',new URLSearchParams({view:'final'}));
  const walletPayment=items.find(row=>row.id===orders[0].id);
  assert.equal(walletPayment.method,'wallet');
  assert.equal(walletPayment.statusLabel,'Uğurlu');
  assert.equal(await balance(),600-checkout.expectedTotalCents);
  assert.equal(opens,beforeOpen);assert.equal(await debitCount(),beforeDebit+1);assert.equal(await paidCount(),beforePaid+1);
 }
 console.log('PASS: 5.49 AZN balance/basket; Card cancellation/failure, Apple Pay open/unknown/late verified success, tab without a reference, repeated clicks/callbacks; one confirmed order and at most one wallet debit, plus one Birbank retry across two tabs');
}finally{await f.close();}
