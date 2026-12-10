import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';
import {createShop} from '../mirpanel-admin/shop.mjs';
import {acceptEpointResult} from '../mirpanel-admin/epoint-reconcile.mjs';
import {checkoutConsentVersion} from '../mirpanel-admin/community/public/checkout-consent.js';

process.env.MIRPANEL_CART_V2_TEST='1';
const env={EPOINT_PRODUCT_CARD_ENABLED:'true',EPOINT_CHECKOUT_ENABLED:'true',EPOINT_PUBLIC_KEY:'synthetic',EPOINT_PRIVATE_KEY:'synthetic',EPOINT_TOKEN_WIDGET_ENABLED:'true',EPOINT_APPLE_DOMAIN_VERIFIED:'true',EPOINT_APPLE_PAY_ENABLED:'true',EPOINT_GOOGLE_PAY_ENABLED:'true',EPOINT_BIRBANK_ENABLED:'true',EPOINT_PRODUCT_PURCHASES_ENABLED:'true'};
Object.assign(process.env,env);
const config={epointProductPaymentsEnabled:true,encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')};
const f=await shopFixture({paymentConfig:config}),{pool,id}=f,req={user:'a'},owner='a'.repeat(64);
const states=new Map();let issued=0,lookups=0,outage=false;
const send=async(url,{body})=>{
 const p=JSON.parse(Buffer.from(body.get('data'),'base64')),ref=p.order_id?.slice(6)||p.transaction?.slice(3);
 if(url.endsWith('wallet/status'))return Response.json({'10':'Birbank'});
 if(url.endsWith('get-status')){
  lookups++;
  if(outage)throw Error('Synthetic transport loss');
  const status=states.get(ref)||'new';
  return Response.json({transaction:'tx_'+ref,order_id:'mp_ep_'+ref,status,code:status==='success'?'000':null,amount:5,currency:'AZN'});
 }
 assert.match(url,/\/(?:request|wallet\/payment|token\/payment)$/);
 issued++;
 return Response.json({status:'success',transaction:'tx_'+ref,redirect_url:'https://epoint.az/test',payment:{merchant_order_id:p.order_id,total:5,transaction:'tx_'+ref,widget_url:'https://epoint.az/test'}});
};
const shop=createShop({context:async r=>({pool,user:r.user}),catalog:async()=>f.catalog,snapshot:()=>f.rpc('inventory_snapshot'),store:f.store,config,epointTransport:send});
const select=ref=>shop.paymentSelection(req,owner,ref,{force:true});
const due=ref=>pool.query("update epoint_checkout_requests set check_started_at=null,next_check_at=now() where id=$1",[ref]);
const countOrders=async()=>(await pool.query('select count(*)::int n from payment_orders')).rows[0].n;
try{
 for(const method of ['card','birbank','apple-pay','google-pay']){
  const productId='synthetic-'+method;
  f.catalog.products.push({...f.catalog.products[0],id:productId});
  const item={productId,planIndex:0,quantity:1},q=await shop.quote(req,[item],owner);
  const data={items:[{...item,termsVersion:q.items[0].termsVersion}],consentAccepted:true,expectedTotalCents:500,checkoutConsentVersion,documentPolicyVersion:q.documentPolicyVersion};
  const attempt=await shop.startProductPayment(req,owner,{...data,requestId:id(),epointMethod:method});
  const start={...data,requestId:id(),epointMethod:method==='card'?'birbank':'card',previousPayment:attempt.id};
  const before=issued,orders=await countOrders();
  // Reproduce an existing stuck cart whose old retry schedule is far out
  // and whose previous return was already recorded.
  await pool.query("update epoint_checkout_requests set customer_left_at=now()-interval '1 day',check_failures=10,next_check_at=now()+interval '15 minutes' where id=$1",[attempt.id]);
  const initialChecks=lookups;assert.equal((await select(attempt.id)).status,'pending');assert.equal(lookups,initialChecks+1);
  const firstDeadline=(await pool.query('select cart_return_check_until from epoint_checkout_requests where id=$1',[attempt.id])).rows[0].cart_return_check_until;
  const again=await select(attempt.id);assert.equal(again.recovery,'checking');assert.equal(lookups,initialChecks+1);
  assert.deepEqual((await pool.query('select cart_return_check_until from epoint_checkout_requests where id=$1',[attempt.id])).rows[0].cart_return_check_until,firstDeadline);
  outage=true;await due(attempt.id);
  const uncertain=await select(attempt.id);
  assert.equal(uncertain.status,'pending');assert.equal(uncertain.verificationUnavailable,true);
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
   states.set(attempt.id,'canceled');await due(attempt.id);
   const failed=await shop.paymentSelection(req,owner,attempt.id,{automatic:true});
   assert.equal(failed.status,'failed');assert.equal(failed.canSwitch,true);assert.equal(failed.consentAccepted,true);
   const results=await Promise.allSettled([shop.startProductPayment(req,owner,start),shop.startProductPayment(req,owner,start)]);
   assert(results.some(r=>r.status==='fulfilled'));assert.equal(issued,before+1);
   assert.equal((await pool.query('select count(*)::int n from epoint_checkout_requests where previous_attempt=$1',[attempt.id])).rows[0].n,1);
  }
  console.log('PASS '+method+': authoritative return, provider outage, no parallel charge; '+(method==='apple-pay'?'late success reuses the only order':'confirmed cancellation enables one replacement'));
 }
 assert.equal((await pool.query('select count(*)::int n from payment_orders where payment_confirmed')).rows[0].n,1);
}finally{await f.close();}
