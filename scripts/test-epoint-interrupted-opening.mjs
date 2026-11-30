import assert from 'node:assert/strict';import {randomBytes} from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';import {startEpointCheckout,readEpointCheckout,readEpointPayment} from '../mirpanel-admin/epoint-checkout.mjs';
import {reconcileEpoint,startEpointReconciliation,acceptEpointResult} from '../mirpanel-admin/epoint-reconcile.mjs';
process.env.MIRPANEL_CART_V2_TEST='1';
const env={EPOINT_PUBLIC_KEY:'synthetic',EPOINT_PRIVATE_KEY:'synthetic',EPOINT_CHECKOUT_ENABLED:'true',EPOINT_PRODUCT_CARD_ENABLED:'true',EPOINT_PRODUCT_PURCHASES_ENABLED:'true',EPOINT_TOKEN_WIDGET_ENABLED:'true',EPOINT_APPLE_DOMAIN_VERIFIED:'true',EPOINT_APPLE_PAY_ENABLED:'true',EPOINT_GOOGLE_PAY_ENABLED:'true',EPOINT_BIRBANK_ENABLED:'true',EPOINT_M10_ENABLED:'true'};Object.assign(process.env,env);
const config={epointProductPaymentsEnabled:true,encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')},f=await shopFixture({paymentConfig:config}),{pool,shop,id}=f,owner='a'.repeat(64);let checks=0,realCreates=0;
const eq=(a,b)=>{assert.deepEqual(a,b);checks++;};
try{
 for(const method of ['apple-pay','birbank','card','google-pay','m10'])for(const purpose of ['topup','purchase']){
  let g,cents=500,creates=0,status='new',mismatch=false;
  if(purpose==='purchase'){const q=await shop.quote({user:'a'},[{productId:'ordinary',planIndex:0,quantity:1},{productId:'unlimited',planIndex:0,quantity:1}],owner);cents=q.totalCents;g=await shop.checkout({user:'a'},owner,{mode:'epoint',epointMethod:method,requestId:id(),consentAccepted:true,expectedTotalCents:cents,items:q.items.map(x=>({productId:x.productId,planIndex:0,quantity:x.quantity,termsVersion:x.termsVersion}))});}
  const ref=g?.id||id(),transaction='synthetic_'+ref;
  const send=async(url,o)=>{const p=JSON.parse(Buffer.from(o.body.get('data'),'base64'));if(url.endsWith('/wallet/status'))return Response.json({'9':'m10','10':'Birbank'});if(url.endsWith('/get-status'))return Response.json({status,code:status==='success'?'000':null,transaction,amount:cents/100,currency:'AZN',order_id:mismatch?'mp_ep_wrong':'mp_ep_'+ref});creates++;eq(Number(p.amount),cents/100);eq(p.order_id,'mp_ep_'+ref);return Response.json(method.endsWith('-pay')?{status:'success',payment:{merchant_order_id:p.order_id,total:cents/100,transaction,widget_url:null}}:{status:'success',transaction,redirect_url:null});};
  const opts={env,send,...(g?{purchaseId:g.id}:{})};await assert.rejects(startEpointCheckout(pool,'a',{requestId:ref,amount:'5',method},opts),{status:503});checks++;
  const saved=async()=>(await pool.query('select state,candidate_transaction,redirect_url,provider_issue from epoint_checkout_requests where id=$1',[ref])).rows[0];eq((await saved()).state,'creating');eq((await saved()).candidate_transaction,transaction);eq((await saved()).redirect_url,null);
  await startEpointCheckout(pool,'a',{requestId:ref,amount:'5',method},opts);eq(creates,1);
  await reconcileEpoint(pool,ref,{env,send,force:true});eq((await readEpointCheckout(pool,'a',ref)).status,'pending');eq((await saved()).redirect_url,null);assert(!(await readEpointPayment(pool,'a',ref)).redirect);checks++;
  mismatch=true;await assert.rejects(reconcileEpoint(pool,ref,{env,send,force:true}),{status:409});checks++;mismatch=false;status='success';
  const restart=new pool.constructor({...pool.options,max:2});try{await reconcileEpoint(restart,ref,{env,send,force:true});await Promise.all(Array.from({length:4},()=>acceptEpointResult(restart,{id:ref,status:'success',transaction,cents,operationCode:'100'},{env,send})));}finally{await restart.end();}
  eq((await readEpointCheckout(pool,'a',ref)).status,'success');eq(creates,1);eq((await saved()).redirect_url,null);
  eq((await pool.query("select count(*)::int n from wallet_ledger where request_id=$1 and kind='topup_credit'",[ref])).rows[0].n,purpose==='topup'?1:0);
  if(g){eq((await pool.query('select payment_confirmed from public.payment_orders where id=$1',[g.orderId])).rows[0].payment_confirmed,true);eq((await pool.query('select count(*)::int n from customer_order_deliveries where order_id=$1',[g.orderId])).rows[0].n,0);}
 }
 // A request whose creation response was lost has no transaction yet. Recover
 // from its verified callback, never by inventing a lookup or creating another payment.
 const ref=id(),transaction='lost_'+ref;let creates=0;
 const send=async(url)=>{if(!url.endsWith('/get-status')){creates++;throw Error('Synthetic response loss');}return Response.json({status:'success',code:'000',transaction,amount:5,currency:'AZN',order_id:'mp_ep_'+ref});};
 await assert.rejects(startEpointCheckout(pool,'a',{requestId:ref,amount:'5',method:'card'},{env,send}),{status:503});
 await pool.query("update epoint_checkout_requests set created_at=now()-interval '1 minute' where id=$1",[ref]);await reconcileEpoint(pool,ref,{env,send,force:true});eq((await readEpointCheckout(pool,'a',ref)).status,'pending');await acceptEpointResult(pool,{id:ref,status:'success',transaction,cents:500,operationCode:'100'},{env,send});eq((await readEpointCheckout(pool,'a',ref)).status,'success');eq(creates,1);
 // The actual timer selects creating/no-link operations even while m10 is disabled.
 const pending=id(),tx='worker_'+pending;await assert.rejects(startEpointCheckout(pool,'a',{requestId:pending,amount:'5',method:'m10'},{env,send:async url=>Response.json(url.endsWith('/wallet/status')?{'9':'m10'}:{transaction:tx,redirect_url:null})}),{status:503});
 const original=globalThis.fetch;let lookups=0;globalThis.fetch=async()=>{lookups++;return Response.json({status:'new',transaction:tx,amount:5,currency:'AZN',order_id:'mp_ep_'+pending});};let stop;try{stop=startEpointReconciliation(async()=>pool,{env:{...env,EPOINT_M10_ENABLED:'false'}});for(let i=0;i<50&&!lookups;i++)await new Promise(r=>setTimeout(r,20));assert(lookups>0);checks++;}finally{stop?.();await new Promise(r=>setTimeout(r,80));globalThis.fetch=original;}
 console.log(JSON.stringify({checks,allFiveMethods:true,topupAndMultiProduct:true,missingLinkNeverRecreated:true,lostResponseRecovered:true,workerIndependentOfUI:true,restart:true,oneCredit:true,zeroDirectWalletCredits:true,realProviderCalls:realCreates,realPayments:0,realDeliveries:0}));
}finally{await f.close();}
