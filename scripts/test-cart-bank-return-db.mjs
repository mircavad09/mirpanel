import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';
import {createShop} from '../mirpanel-admin/shop.mjs';
import {handleShop} from '../mirpanel-admin/shop-http.mjs';
import {acceptEpointResult} from '../mirpanel-admin/epoint-reconcile.mjs';
import {checkoutConsentVersion} from '../mirpanel-admin/community/public/checkout-consent.js';
import {readEpointPayment,startEpointCheckout} from '../mirpanel-admin/epoint-checkout.mjs';
import {verifyEpointResult} from '../mirpanel-admin/epoint-result.mjs';
import {paymentHistory} from '../mirpanel-admin/community/account-panel.mjs';

process.env.MIRPANEL_CART_V2_TEST='1';
const env={EPOINT_PRODUCT_CARD_ENABLED:'true',EPOINT_CHECKOUT_ENABLED:'true',EPOINT_PUBLIC_KEY:'synthetic',EPOINT_PRIVATE_KEY:'synthetic',EPOINT_TOKEN_WIDGET_ENABLED:'true',EPOINT_APPLE_DOMAIN_VERIFIED:'true',EPOINT_APPLE_PAY_ENABLED:'true',EPOINT_GOOGLE_PAY_ENABLED:'true',EPOINT_BIRBANK_ENABLED:'true',EPOINT_M10_ENABLED:'true',EPOINT_PRODUCT_PURCHASES_ENABLED:'true'};
Object.assign(process.env,env);
const config={epointProductPaymentsEnabled:true,encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')};
const f=await shopFixture({paymentConfig:config}),{pool,id}=f,req={user:'a'},owner='a'.repeat(64);
const states=new Map(),amounts=new Map();let issued=0,lookups=0,outage=false,wrongBirbankLink=false,delayNextOpen=false,finishBeforeOpening=null;
const send=async(url,{body})=>{
 const p=JSON.parse(Buffer.from(body.get('data'),'base64')),ref=p.order_id?.slice(6)||p.transaction?.slice(3);
 if(url.endsWith('wallet/status'))return Response.json({'10':'Birbank','9':'m10'});
 if(url.endsWith('get-status')){
  lookups++;
  if(outage)throw Error('Synthetic transport loss');
  const status=states.get(ref)||'new';
  return Response.json({transaction:'tx_'+ref,order_id:'mp_ep_'+ref,status,code:status==='success'?'000':null,amount:amounts.get(ref)??5,currency:'AZN'});
 }
 assert.match(url,/\/(?:request|wallet\/payment|token\/payment)$/);
 issued++;
 if(delayNextOpen){delayNextOpen=false;await new Promise(resolve=>setTimeout(resolve,900));}
 assert.equal(p.wallet_id==null,url.endsWith('/wallet/payment')===false);
 const amount=Number(p.amount);amounts.set(ref,amount);
 if(finishBeforeOpening){const finish=finishBeforeOpening;finishBeforeOpening=null;await finish(ref);}
 return Response.json({status:'success',transaction:'tx_'+ref,redirect_url:p.wallet_id===10?(wrongBirbankLink?'https://epoint.az/api/1/token/widget/wrong-method':'https://epoint.az/wallet/pay-with-wallet/bir_bank'):'https://epoint.az/test',payment:{merchant_order_id:p.order_id,total:amount,transaction:'tx_'+ref,widget_url:'https://epoint.az/test'}});
};
const shop=createShop({context:async r=>({pool,user:r.user}),catalog:async()=>f.catalog,snapshot:()=>f.rpc('inventory_snapshot'),store:f.store,config,epointTransport:send});
const select=ref=>shop.paymentSelection(req,owner,ref,{force:true});
const due=ref=>pool.query("update epoint_checkout_requests set check_started_at=null,next_check_at=now() where id=$1",[ref]);
const countOrders=async()=>(await pool.query('select count(*)::int n from payment_orders')).rows[0].n;
const history=async ref=>(await paymentHistory(pool,'a',new URLSearchParams())).items.find(row=>row.id===ref);
const finalHistory=async ref=>(await paymentHistory(pool,'a',new URLSearchParams({view:'final'}))).items.find(row=>row.id===ref);
function bankCallback(ref,status,code,amount='5.00'){
 const data=Buffer.from(JSON.stringify({order_id:'mp_ep_'+ref,transaction:'tx_'+ref,status,code,amount,operation_code:'100'})).toString('base64');
 const signature=createHash('sha1').update(env.EPOINT_PRIVATE_KEY+data+env.EPOINT_PRIVATE_KEY).digest('base64');
 return verifyEpointResult(Buffer.from(JSON.stringify({data,signature})),'application/json',env.EPOINT_PRIVATE_KEY);
}
try{
 {
  const query=pool.query;
  pool.query=function(statement,...args){
   if(typeof statement==='object'&&statement.text.includes('select cents from mirpanel_community.wallet_accounts'))return new Promise(()=>{});
   return query.call(this,statement,...args);
  };
  try{
   const q=await shop.quote(req,[{productId:'ordinary',planIndex:0,quantity:1}],owner);
   assert.equal(q.totalCents,500);assert.equal(q.balanceCents,null);assert.equal(q.balanceUnavailable,true);
   console.log('PASS a stalled balance read does not block an authoritative card quote');
  }finally{pool.query=query;}
 }
 for(const method of ['card','birbank','apple-pay','google-pay','m10']){
  const productId='synthetic-'+method;
  f.catalog.products.push({...f.catalog.products[0],id:productId});
  const item={productId,planIndex:0,quantity:1},q=await shop.quote(req,[item],owner);
  const data={items:[{...item,termsVersion:q.items[0].termsVersion}],consentAccepted:true,expectedTotalCents:500,checkoutConsentVersion,documentPolicyVersion:q.documentPolicyVersion};
  const attempt=await shop.startProductPayment(req,owner,{...data,requestId:id(),epointMethod:method});
  if(method==='birbank'){
   assert.equal(attempt.providerRedirect,'https://epoint.az/wallet/pay-with-wallet/bir_bank');
   const repeat=await shop.startProductPayment(req,owner,{...data,requestId:id(),epointMethod:method});
   assert.equal(repeat.id,attempt.id);assert.equal(repeat.providerRedirect,attempt.providerRedirect);
  }else assert.equal(attempt.providerRedirect,undefined);
  const start={...data,requestId:id(),epointMethod:method==='card'?'birbank':'card',previousPayment:attempt.id};
  const before=issued,orders=await countOrders();
  // Reproduce an existing stuck cart whose old retry schedule is far out
  // and whose previous return was already recorded.
  await pool.query("update epoint_checkout_requests set customer_left_at=now()-interval '1 day',check_failures=10,check_started_at=null,next_check_at=now()+interval '15 minutes' where id=$1",[attempt.id]);
  const initialChecks=lookups;assert.equal((await select(attempt.id)).status,'pending');assert.equal(lookups,initialChecks+1);
  // Browser Back has no provider outcome. An authenticated status read that
  // still returns "new" must not make the old payment unpayable locally.
  assert.equal((await pool.query('select result_status from epoint_checkout_requests where id=$1',[attempt.id])).rows[0].result_status,'new');
  assert.equal((await history(attempt.id)).statusLabel,'Ödəniş yoxlanılır');
  assert.equal(await finalHistory(attempt.id),undefined);
  assert.equal((await history(attempt.id)).statusDetail,undefined);
  const firstDeadline=(await pool.query('select cart_return_check_until from epoint_checkout_requests where id=$1',[attempt.id])).rows[0].cart_return_check_until;
  const again=await select(attempt.id);assert.equal(again.recovery,'checking');assert.equal(lookups,initialChecks+1);
  assert.deepEqual((await pool.query('select cart_return_check_until from epoint_checkout_requests where id=$1',[attempt.id])).rows[0].cart_return_check_until,firstDeadline);
  await assert.rejects(shop.startProductPayment(req,owner,start),{code:'PAYMENT_PREVIOUS_PENDING'});
  assert.equal(issued,before);assert.equal(await countOrders(),orders);
  outage=true;await due(attempt.id);
  const beforeObserve=lookups;
  assert.equal((await shop.paymentSelection(req,owner,attempt.id,{observe:true})).status,'pending');
  assert.equal(lookups,beforeObserve);
  const uncertain=await select(attempt.id);
  assert.equal(uncertain.status,'pending');assert.equal(uncertain.verificationUnavailable,true);
  assert.equal((await history(attempt.id)).statusLabel,'Ödəniş yoxlanılır');
  await assert.rejects(shop.startProductPayment(req,owner,start),{code:'PAYMENT_PREVIOUS_PENDING'});
  assert.equal(issued,before);assert.equal(await countOrders(),orders);
  await pool.query("update epoint_checkout_requests set cart_return_check_until=now()-interval '1 second',next_check_at=now() where id=$1",[attempt.id]);
  const afterBudget=lookups;assert.equal((await select(attempt.id)).recovery,'bank_pending');assert.equal(lookups,afterBudget);
  await pool.query("update epoint_checkout_requests set cart_return_check_until=now()+interval '90 seconds' where id=$1",[attempt.id]);
  outage=false;
  if(method==='apple-pay'){
   states.set(attempt.id,'success');await due(attempt.id);
   const callback={id:attempt.id,status:'success',transaction:'tx_'+attempt.id,cents:500,operationCode:'100'};
   await Promise.all([select(attempt.id),acceptEpointResult(pool,callback,{env,send}),acceptEpointResult(pool,callback,{env,send})]);
   assert.equal((await select(attempt.id)).status,'success');
   await assert.rejects(shop.startProductPayment(req,owner,start),{code:'PAYMENT_ALREADY_PAID'});
   assert.equal(issued,before);assert.equal(await countOrders(),orders);
  }else{
   if(method==='birbank'){
    // Status read keeps returning new; only the signed final callback can
    // resolve it immediately. A wrong amount and generic failure cannot.
    await assert.rejects(acceptEpointResult(pool,bankCallback(attempt.id,'error','180','5.01'),{env,send}),{status:409});
    await acceptEpointResult(pool,bankCallback(attempt.id,'error','005'),{env,send});
    assert.equal((await history(attempt.id)).status,'pending');
    outage=true;const beforeCallback=lookups;
    const terminal=bankCallback(attempt.id,'error','180');
    await Promise.all([acceptEpointResult(pool,terminal,{env,send}),acceptEpointResult(pool,terminal,{env,send})]);
    assert.equal(lookups,beforeCallback);assert.equal((await history(attempt.id)).statusLabel,'Uğursuz');
    outage=false;
   }else{states.set(attempt.id,'Canceled');await due(attempt.id);}
   const failed=await shop.paymentSelection(req,owner,attempt.id,{automatic:true});
   assert.equal(failed.status,'failed');assert.equal(failed.canSwitch,true);assert.equal(failed.consentAccepted,true);
   assert.equal((await history(attempt.id)).statusLabel,'Uğursuz');
   assert.equal((await history(attempt.id)).statusDetail,'Ödəniş tamamlanmadan geri qayıdıldı');
   const failedRow=await finalHistory(attempt.id);
   assert.equal(failedRow.statusLabel,'Uğursuz');assert.equal(failedRow.statusDetail,undefined);
   const beforeReplacement=lookups;
   const results=await Promise.allSettled([shop.startProductPayment(req,owner,start),shop.startProductPayment(req,owner,start)]);
   assert(results.some(r=>r.status==='fulfilled'));assert.equal(issued,before+1);
   assert.equal(lookups,beforeReplacement,'no provider status call for a verified closed predecessor');
   assert.equal((await pool.query('select count(*)::int n from epoint_checkout_requests where previous_attempt=$1',[attempt.id])).rows[0].n,1);
   const next=results.find(r=>r.status==='fulfilled').value;
   states.set(next.id,'success');await acceptEpointResult(pool,bankCallback(next.id,'success','000'),{env,send});
   const first=await history(attempt.id),second=await history(next.id);
   assert.equal(first.method,method);assert.equal(first.statusLabel,'Uğursuz');
   assert.equal(second.method,start.epointMethod);assert.equal(second.statusLabel,'Ödənilib');
   const newRow=await finalHistory(next.id);
   assert.equal(newRow.method,start.epointMethod);assert.equal(newRow.statusLabel,'Uğurlu');
  }
  console.log('PASS '+method+': authoritative return, provider outage, no parallel charge; '+(method==='apple-pay'?'late success reuses the only order':'confirmed cancellation enables one replacement'));
 }
 assert.equal((await pool.query('select count(*)::int n from payment_orders where payment_confirmed')).rows[0].n,5);
 {
  const item={productId:'finite',planIndex:0,quantity:1},q=await shop.quote(req,[item],owner);
  const payload={items:[{...item,termsVersion:q.items[0].termsVersion}],consentAccepted:true,expectedTotalCents:600,checkoutConsentVersion,documentPolicyVersion:q.documentPolicyVersion};
  const headers=new Map();let first;
  delayNextOpen=true;
  await handleShop({req:{...req,method:'POST'},res:{setHeader:(k,v)=>headers.set(k,v)},url:new URL('http://fixture/api/payments/shop/epoint'),shop,
   browserOrders:{ensure:()=>owner},rate:async()=>{},readBody:async()=>({...payload,requestId:id(),epointMethod:'birbank'}),json:(_req,_res,status,data)=>{assert.equal(status,200);first=data;}});
  const metrics=Object.fromEntries(headers.get('Server-Timing').split(', ').map(entry=>{const [phase,ms]=entry.split(';dur=');return [phase,Number(ms)];}));
  assert.ok(metrics['epoint-open']>=890&&metrics['epoint-wallets']>=0&&metrics.checkout>=metrics['epoint-open']+metrics['epoint-wallets']-0.2);
  console.log('TIMING HTTP Server-Timing: '+headers.get('Server-Timing')+'; MirPanel excluding provider '+(metrics.checkout-metrics['epoint-open']-metrics['epoint-wallets']).toFixed(1)+'ms');
  // Simulate the short interval after the verified terminal result was stored
  // but before the status worker released the only stock unit.
  await pool.query("update epoint_checkout_requests set result_status='error',result_code='180',customer_left_at=clock_timestamp() where id=$1",[first.id]);
  const reservation=()=>pool.query('select reservation_released_at from epoint_purchases where id=$1',[first.id]).then(r=>r.rows[0].reservation_released_at);
  assert.equal(await reservation(),null);
  const reads=lookups;
  const returned=await shop.paymentSelection(req,owner,first.id,{observe:true});
  assert.equal(returned.canSwitch,true);assert.equal(returned.quote.items[0].available,1);assert.equal(lookups,reads);
  assert(await reservation());
  assert.equal((await history(first.id)).statusDetail,'Ödəniş tamamlanmadan geri qayıdıldı');
  const next=await shop.startProductPayment(req,owner,{...payload,requestId:id(),epointMethod:'apple-pay',previousPayment:first.id});
  assert.equal(next.method,'apple-pay');assert.notEqual(next.id,first.id);
  console.log('PASS terminal observer releases the only stock unit before a Birbank → Apple Pay retry; provider and total timings are separable');
 }
 {
  const productId='apple-cancel-then-card';f.catalog.products.push({...f.catalog.products[0],id:productId});
  const item={productId,planIndex:0,quantity:1},q=await shop.quote(req,[item],owner);
  const payload={items:[{...item,termsVersion:q.items[0].termsVersion}],consentAccepted:true,expectedTotalCents:500,checkoutConsentVersion,documentPolicyVersion:q.documentPolicyVersion};
  const first=await shop.startProductPayment(req,owner,{...payload,requestId:id(),epointMethod:'apple-pay'});
  const reads=lookups;
  await acceptEpointResult(pool,bankCallback(first.id,'error','180'),{env,send});
  const terminal=await select(first.id);
  assert.equal(lookups,reads);assert.equal(terminal.canSwitch,true);assert.equal(terminal.consentAccepted,true);
  const next=await shop.startProductPayment(req,owner,{...payload,requestId:id(),epointMethod:'card',previousPayment:first.id});
  await acceptEpointResult(pool,bankCallback(next.id,'success','000'),{env,send});
  const old=await history(first.id),paid=await history(next.id);
  assert.equal(old.method,'apple-pay');assert.equal(old.statusLabel,'Uğursuz');
  assert.equal(paid.method,'card');assert.equal(paid.statusLabel,'Ödənilib');
  console.log('PASS Apple Pay confirmed cancellation requires no provider lookup; replacement card succeeds and history keeps both methods');
 }
 {
  const productId='stale-birbank-card-return';f.catalog.products.push({...f.catalog.products[0],id:productId});
  const item={productId,planIndex:0,quantity:1},q=await shop.quote(req,[item],owner);
  const payload={items:[{...item,termsVersion:q.items[0].termsVersion}],consentAccepted:true,expectedTotalCents:500,checkoutConsentVersion,documentPolicyVersion:q.documentPolicyVersion};
  const birbank=await shop.startProductPayment(req,owner,{...payload,requestId:id(),epointMethod:'birbank'});
  await acceptEpointResult(pool,bankCallback(birbank.id,'error','180'),{env,send});
  const card=await shop.startProductPayment(req,owner,{...payload,requestId:id(),epointMethod:'card',previousPayment:birbank.id});
  await acceptEpointResult(pool,bankCallback(card.id,'error','180'),{env,send});
  const before=issued;
  const retry=await shop.startProductPayment(req,owner,{...payload,requestId:id(),epointMethod:'card',previousPayment:birbank.id});
  assert.equal(retry.method,'card');assert.notEqual(retry.id,card.id);assert.equal(issued,before+1);
  assert.equal((await readEpointPayment(pool,'a',retry.id,{env})).redirect,'https://epoint.az/test');
  assert.equal((await finalHistory(birbank.id)).statusLabel,'Uğursuz');
  assert.equal((await finalHistory(card.id)).statusLabel,'Uğursuz');
  assert.equal((await pool.query('select previous_attempt from epoint_checkout_requests where id=$1',[retry.id])).rows[0].previous_attempt,card.id);
  console.log('PASS stale Birbank return skips a closed replacement card and receives a fresh card URL');
 }
 {
  const productId='unresolved-birbank-provider-opening';
  f.catalog.products.push({...f.catalog.products[0],id:productId});
  const item={productId,planIndex:0,quantity:1},q=await shop.quote(req,[item],owner);
  const payload={items:[{...item,termsVersion:q.items[0].termsVersion}],consentAccepted:true,expectedTotalCents:500};
  const bank=await shop.startProductPayment(req,owner,{...payload,requestId:id(),epointMethod:'birbank'});
  await shop.abandonPayment(req,owner,bank.id);
  await pool.query("update epoint_checkout_requests set state='declined',redirect_url=null where id=$1",[bank.id]);
  assert.equal((await shop.paymentSelection(req,owner,bank.id,{observe:true})).status,'pending');
  const next=await shop.checkout(req,owner,{...payload,requestId:id(),mode:'epoint',epointMethod:'card',previousPayment:bank.id});
  const before=issued;
  const open=()=>startEpointCheckout(pool,'a',{requestId:next.id,method:'card',previousPayment:bank.id},{purchaseId:next.id,env,send});
  await assert.rejects(open(),{code:'PAYMENT_PREVIOUS_PENDING'});
  assert.equal(issued,before);
  assert.equal(await finalHistory(bank.id),undefined);
  await acceptEpointResult(pool,bankCallback(bank.id,'error','180'),{env,send});
  assert.equal((await open()).state,'ready');
  assert.equal(issued,before+1);
  assert.equal((await finalHistory(bank.id)).statusLabel,'Uğursuz');
  console.log('PASS card provider opening independently requires a closed Birbank attempt');
 }
 {
  const productId='two-birbank-then-visa';
  f.catalog.products.push({...f.catalog.products[0],id:productId});
  const item={productId,planIndex:0,quantity:1},quote=await shop.quote(req,[item],owner);
  const payload={items:[{...item,termsVersion:quote.items[0].termsVersion}],consentAccepted:true,expectedTotalCents:500};
  const first=await shop.startProductPayment(req,owner,{...payload,requestId:id(),epointMethod:'birbank'});
  await acceptEpointResult(pool,bankCallback(first.id,'error','180'),{env,send});
  const second=await shop.startProductPayment(req,owner,{...payload,requestId:id(),epointMethod:'birbank',previousPayment:first.id});
  const active=await shop.paymentSelection(req,owner,first.id,{observe:true});
  assert.equal(active.id,second.id);assert.equal(active.canSwitch,false);
  assert.equal((await finalHistory(first.id)).statusLabel,'Uğursuz');
  assert.equal(await finalHistory(second.id),undefined);
  const card={...payload,requestId:id(),epointMethod:'card',previousPayment:active.id};
  const before=issued;
  await assert.rejects(shop.startProductPayment(req,owner,card),{code:'PAYMENT_PREVIOUS_PENDING',paymentRef:second.id});
  assert.equal(issued,before);
  await pool.query("update epoint_checkout_requests set candidate_transaction=null where id=$1",[second.id]);
  outage=true;
  const beforeCallback=lookups;
  await acceptEpointResult(pool,bankCallback(second.id,'Canceled',null),{env,send});
  assert.equal(lookups,beforeCallback,'signed cancellation binds the transaction without an unavailable status lookup');
  outage=false;
  const closed=await shop.paymentSelection(req,owner,second.id,{observe:true});
  assert.equal(closed.id,second.id);assert.equal(closed.canSwitch,true);
  assert.equal((await finalHistory(second.id)).statusLabel,'Uğursuz');
  const opened=await Promise.allSettled([shop.startProductPayment(req,owner,card),shop.startProductPayment(req,owner,card)]);
  const latest=opened.find(result=>result.status==='fulfilled')?.value;
  assert.equal(latest?.method,'card');assert.equal(issued,before+1);
  assert.equal((await readEpointPayment(pool,'a',latest.id,{env})).redirect,'https://epoint.az/test');
  console.log('PASS two Birbank attempts: checkout and final history agree on the second attempt before one Visa opening');
 }
 {
  const productId='birbank-cancel-during-open';
  f.catalog.products.push({...f.catalog.products[0],id:productId});
  const item={productId,planIndex:0,quantity:1},q=await shop.quote(req,[item],owner);
  finishBeforeOpening=ref=>acceptEpointResult(pool,bankCallback(ref,'Canceled',null),{env,send});
  let cancelled;
  await assert.rejects(shop.startProductPayment(req,owner,{items:[{...item,termsVersion:q.items[0].termsVersion}],consentAccepted:true,requestId:id(),expectedTotalCents:500,epointMethod:'birbank'}),error=>error.code==='PAYMENT_OPENING_DECLINED'&&!!(cancelled=error.paymentRef));
  const payment=await readEpointPayment(pool,'a',cancelled,{env});
  assert.equal(payment.status,'failed');assert.equal(payment.redirect,undefined);
  assert.equal((await finalHistory(cancelled)).statusLabel,'Uğursuz');
  console.log('PASS a signed cancellation during opening keeps the returned Birbank link closed');
 }
 {
  const productId='legacy-independent-birbank-attempts';
  f.catalog.products.push({...f.catalog.products[0],id:productId});
  const item={productId,planIndex:0,quantity:1},q=await shop.quote(req,[item],owner);
  const payload={items:[{...item,termsVersion:q.items[0].termsVersion}],consentAccepted:true,expectedTotalCents:500};
  const openLegacy=async()=>{
   const checkout=await shop.checkout(req,owner,{...payload,requestId:id(),mode:'epoint',epointMethod:'birbank'});
   await startEpointCheckout(pool,'a',{requestId:checkout.id,method:'birbank'},{purchaseId:checkout.id,env,send});
   return checkout;
  };
  const closed=await openLegacy(),active=await openLegacy();
  await acceptEpointResult(pool,bankCallback(closed.id,'Canceled',null),{env,send});
  let result=await shop.paymentSelection(req,owner,closed.id,{observe:true});
  assert.equal(result.id,active.id);assert.equal(result.status,'pending');assert.equal(result.canSwitch,false);
  assert.equal((await finalHistory(closed.id)).statusLabel,'Uğursuz');assert.equal(await finalHistory(active.id),undefined);
  const card={...payload,requestId:id(),epointMethod:'card',previousPayment:result.id};
  const before=issued;
  await assert.rejects(shop.startProductPayment(req,owner,card),{code:'PAYMENT_PREVIOUS_PENDING',paymentRef:active.id});
  await acceptEpointResult(pool,bankCallback(active.id,'Canceled',null),{env,send});
  result=await shop.paymentSelection(req,owner,active.id,{observe:true});
  assert.equal(result.id,active.id);assert.equal(result.canSwitch,true);
  assert.equal((await finalHistory(active.id)).statusLabel,'Uğursuz');
  const replacement=await shop.startProductPayment(req,owner,card);
  assert.equal(replacement.method,'card');assert.equal(issued,before+1);
  console.log('PASS legacy independent Birbank links: checkout observes the same attempt that blocks the Visa retry');
 }
 {
  const productId='explicit-separate-order';f.catalog.products.push({...f.catalog.products[0],id:productId});
  const item={productId,planIndex:0,quantity:1},q=await shop.quote(req,[item],owner);
  const payload={items:[{...item,termsVersion:q.items[0].termsVersion}],consentAccepted:true,expectedTotalCents:500};
  const old=await shop.startProductPayment(req,owner,{...payload,epointMethod:'birbank',requestId:id()});
  assert.equal((await shop.paymentSelection(req,owner,old.id,{observe:true})).canStartSeparate,true);
  const started=issued;
  await assert.rejects(shop.startProductPayment(req,owner,{...payload,epointMethod:'card',requestId:id(),previousPayment:old.id}),{code:'PAYMENT_PREVIOUS_PENDING'});
  await assert.rejects(shop.startProductPayment({user:'b'},'b'.repeat(64),{...payload,epointMethod:'card',requestId:id(),separateFrom:old.id}),{status:404});
  const separate={...payload,epointMethod:'card',separateFrom:old.id};
  const parallel=await Promise.allSettled([shop.startProductPayment(req,owner,{...separate,requestId:id()}),shop.startProductPayment(req,owner,{...separate,requestId:id()})]);
  const fresh=parallel.find(x=>x.status==='fulfilled').value;
  assert.notEqual(old.id,fresh.id);assert.equal(fresh.method,'card');assert.equal(issued,started+1);
  const retry=await shop.startProductPayment(req,owner,{...separate,requestId:id()});assert.equal(retry.id,fresh.id);
  assert.equal((await shop.paymentSelection(req,owner,old.id,{observe:true})).id,old.id);
  const observation=await shop.paymentSelection(req,owner,fresh.id,{observe:true});
  assert.equal(observation.id,fresh.id);assert.equal(observation.separateFrom,old.id);
  assert.equal(observation.status,'pending');assert.equal((await readEpointPayment(pool,'a',fresh.id,{env})).redirect,'https://epoint.az/test');
  await assert.rejects(shop.startProductPayment(req,owner,{...separate,requestId:id(),previousPayment:old.id}),{status:409});
  await assert.rejects(shop.startProductPayment(req,owner,{...separate,requestId:id(),epointMethod:'birbank',previousPayment:fresh.id}),{code:'PAYMENT_PREVIOUS_PENDING'});
  await assert.rejects(shop.checkout(req,owner,{...payload,mode:'wallet',separateFrom:old.id,requestId:id()}),{code:'PAYMENT_PREVIOUS_PENDING'});
  const beforeSettlement=await countOrders();
  for(const ref of [old.id,fresh.id,old.id,fresh.id])await acceptEpointResult(pool,bankCallback(ref,'success','000'),{env,send});
  const results=await Promise.all([shop.paymentSelection(req,owner,old.id,{observe:true}),shop.paymentSelection(req,owner,fresh.id,{observe:true})]);
  assert.deepEqual(results.map(x=>[x.id,x.status]),[[old.id,'success'],[fresh.id,'success']]);
  const again=await shop.startProductPayment(req,owner,{...separate,requestId:id()});assert.equal(again.id,fresh.id);
  assert.equal(await countOrders(),beforeSettlement);assert.equal(issued,started+1);
  console.log('PASS separate purchase: original stays independent, two tabs open one Visa, and delayed success settles each order once');
 }
 const productId='signed-birbank-success';f.catalog.products.push({...f.catalog.products[0],id:productId});
 const line={productId,planIndex:0,quantity:1},q=await shop.quote(req,[line],owner);
 const purchase={items:[{...line,termsVersion:q.items[0].termsVersion}],consentAccepted:true,expectedTotalCents:500};
 const winner=await shop.startProductPayment(req,owner,{...purchase,requestId:id(),epointMethod:'birbank'});
 outage=true;const beforeSigned=lookups,orders=await countOrders();
 const callback=bankCallback(winner.id,'success','000');
 await Promise.all([acceptEpointResult(pool,callback,{env,send}),acceptEpointResult(pool,callback,{env,send})]);
 assert.equal(lookups,beforeSigned);assert.equal((await select(winner.id)).status,'success');
 const row=await history(winner.id);assert.equal(row.statusLabel,'Ödənilib');assert.match(row.orderUrl,/order=/);
 await acceptEpointResult(pool,bankCallback(winner.id,'error','180'),{env,send});
 assert.equal((await history(winner.id)).status,'success');assert.equal(await countOrders(),orders);
 console.log('PASS Birbank signed success with lookup outage; stale cancellation cannot overwrite it');
 outage=false;wrongBirbankLink=true;
 const badProduct='birbank-wrong-provider-url';f.catalog.products.push({...f.catalog.products[0],id:badProduct});
 const badItem={productId:badProduct,planIndex:0,quantity:1},badQuote=await shop.quote(req,[badItem],owner);
 let badRef;
 await assert.rejects(shop.startProductPayment(req,owner,{...purchase,items:[{...badItem,termsVersion:badQuote.items[0].termsVersion}],requestId:id(),epointMethod:'birbank'}),e=>e.code==='PAYMENT_OPENING_UNKNOWN'&&!!(badRef=e.paymentRef));
 const bad=await readEpointPayment(pool,'a',badRef,{env});
 assert.equal(bad.method,'birbank');assert.equal(bad.redirect,undefined);assert.equal(bad.widget,undefined);
 console.log('PASS Birbank rejects a provider wallet URL of the wrong method');
}finally{await f.close();}
