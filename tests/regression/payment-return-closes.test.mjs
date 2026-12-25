// GQ-1: coming back from the bank page closes that attempt for the customer and
// every method opens at once; money that arrives later is never lost or doubled.
// Synthetic customer, products and bank answers only. No network.
import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {shopFixture} from '../../scripts/shop-test-fixture.mjs';
import {createShop} from '../../mirpanel-admin/shop.mjs';
import {acceptEpointResult,reconcileEpoint} from '../../mirpanel-admin/epoint-reconcile.mjs';
import {verifyEpointResult} from '../../mirpanel-admin/epoint-result.mjs';
import {leaveEpointPayment,readEpointCheckout,startEpointCheckout} from '../../mirpanel-admin/epoint-checkout.mjs';
import {recordWidgetIssue} from '../../mirpanel-admin/epoint-widget-diagnostics.mjs';
import {drainEpointPurchases,ensureEpointPurchases,lateCreditKey} from '../../mirpanel-admin/epoint-purchase.mjs';
import {customerPaymentHistory} from '../../mirpanel-admin/customer-payment-history.mjs';
import {ensurePrivateSupport} from '../../mirpanel-admin/community/private-support.mjs';
import {adminDelivery} from '../../mirpanel-admin/community/order-delivery.mjs';
import {saveReadyStock} from '../../mirpanel-admin/community/ready-stock.mjs';
import {createPaymentSecurity} from '../../mirpanel-admin/payment-security.mjs';
import {signature} from '../../mirpanel-admin/employee-security.mjs';

process.env.MIRPANEL_CART_V2_TEST='1';
const env={EPOINT_PRODUCT_CARD_ENABLED:'true',EPOINT_CHECKOUT_ENABLED:'true',EPOINT_PUBLIC_KEY:'synthetic',EPOINT_PRIVATE_KEY:'synthetic',
 EPOINT_TOKEN_WIDGET_ENABLED:'true',EPOINT_APPLE_DOMAIN_VERIFIED:'true',EPOINT_APPLE_PAY_ENABLED:'true',EPOINT_PRODUCT_PURCHASES_ENABLED:'true',EPOINT_BIRBANK_ENABLED:'true'};
Object.assign(process.env,env);
const config={epointProductPaymentsEnabled:true,encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')};
const owner='a'.repeat(64),req={user:'a',headers:{'user-agent':'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'}};
let f,pool,id,shop,opened=0,lookups=0,held=0;const bank=new Map(),amounts=new Map();
const send=async(url,options)=>{
 const p=JSON.parse(Buffer.from(options.body.get('data'),'base64'));
 if(url.endsWith('wallet/status'))return Response.json({'10':'Birbank'});
 const ref=p.order_id?.slice(6)||p.transaction?.slice(3),transaction='tx_'+ref;
 if(url.endsWith('get-status')){
  lookups++;held=Math.max(held,pool.totalCount-pool.idleCount);
  const status=bank.get(ref)||'new';
  if(status==='silent')throw Error('Synthetic bank silence');
  if(status==='hang')return new Promise(()=>{});
  return Response.json({transaction,order_id:'mp_ep_'+ref,status,code:status==='success'?'000':null,amount:amounts.get(ref)||'5.00',currency:'AZN'});
 }
 opened++;amounts.set(ref,Number(p.amount??p.total??5).toFixed(2));
 return Response.json({status:'success',transaction,redirect_url:p.wallet_id===10?'https://epoint.az/wallet/pay-with-wallet/bir_bank':'https://epoint.az/test',
  payment:{merchant_order_id:p.order_id,total:p.amount,transaction,widget_url:'https://epoint.az/test'}});
};
const callback=(ref,status='success')=>{
 const data=Buffer.from(JSON.stringify({order_id:'mp_ep_'+ref,transaction:'tx_'+ref,status,...(status==='success'?{code:'000'}:{}),operation_code:'100',amount:amounts.get(ref),currency:'AZN'})).toString('base64');
 const signed=createHash('sha1').update(env.EPOINT_PRIVATE_KEY+data+env.EPOINT_PRIVATE_KEY).digest('base64');
 return acceptEpointResult(pool,verifyEpointResult(Buffer.from(JSON.stringify({data,signature:signed})),'application/json',env.EPOINT_PRIVATE_KEY),{env,send});
};
const count=async(sql,args=[])=>Number((await pool.query(sql,args)).rows[0].n);
const balance=()=>count("select cents n from wallet_accounts where user_id='a'");
const credits=ref=>count("select count(*) n from wallet_ledger where user_id='a' and request_id=$1",[lateCreditKey(ref)]);
const debits=()=>count("select count(*) n from wallet_ledger where user_id='a' and kind='purchase_debit'");
const paidOrders=()=>count('select count(*) n from public.payment_orders where payment_confirmed is true');
const deliveries=()=>count('select count(*) n from customer_order_deliveries');
const notices=()=>count("select count(*) n from support_messages m join support_threads t on t.id=m.thread_id where t.user_id='a' and m.request_hash='late-payment-credit'");
const row=async ref=>(await pool.query('select * from epoint_checkout_requests where id=$1',[ref])).rows[0];
const drain=async()=>{await drainEpointPurchases(pool,config);await drainEpointPurchases(pool,config);};
const pay=(buy,method='apple-pay',extra={})=>shop.startProductPayment(req,owner,{...buy,epointMethod:method,requestId:id(),...extra});
const wallet=(buy,extra={})=>shop.checkout(req,owner,{...buy,mode:'wallet',requestId:id(),...extra});
const back=ref=>shop.abandonPayment(req,owner,ref);
const money=cents=>pool.query("update wallet_accounts set cents=$1 where user_id='a'",[cents]);
async function basket(sku,{stock=0}={}){
 const product={id:sku,title:sku,active:true,plans:[{label:'1 aylıq',months:1,price:5}]};f.catalog.products.push(product);
 if(stock!==null&&stock>=0)await saveStock(product,stock);
 const item={productId:sku,planIndex:0,quantity:1},q=await shop.quote(req,[item],owner);
 return {items:[{...item,termsVersion:q.items[0].termsVersion}],consentAccepted:true,expectedTotalCents:500};
}
const saveStock=(product,n)=>n?saveReadyStock(pool,createPaymentSecurity(config),config.tokenSecret,f.catalog,'synthetic',{productId:product.id,index:0,planSignature:signature(product.plans[0]),requestId:id(),autoWallet:true,messages:Array.from({length:n},(_,i)=>product.id+' synthetic account '+i+' '+id())}):null;
const newShop=()=>createShop({context:async r=>({pool,user:r.user}),catalog:async()=>f.catalog,snapshot:()=>f.rpc('inventory_snapshot'),store:f.store,config,epointTransport:send});
before(async()=>{
 f=await shopFixture({paymentConfig:config});({pool,id}=f);
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',0),('b',0) on conflict do nothing");
 await ensureEpointPurchases(pool);await ensurePrivateSupport(pool);
 await pool.query(f.db.read('mirpanel-admin/community/payment-history-number-migration.sql'));
 await f.db.exec(f.db.read('mirpanel-admin/community/ready-stock-migration.sql'));
 shop=newShop();
});
after(()=>f?.close());

test('a) opened page, back: every method and the same method again open a new attempt',async()=>{
 for(const method of ['birbank','card','apple-pay','wallet']){
  const buy=await basket('any-'+method),{id:ref}=await pay(buy);
  const closed=await back(ref);assert.equal(closed.closed,true,method);assert.equal(closed.status,'failed');
  const shown=await shop.paymentSelection(req,owner,ref,{observe:true});
  assert.equal(shown.status,'failed');assert.equal(shown.closedByCustomer,true);assert.equal(shown.canResume,false);assert.ok(shown.quote,'price is ready');
  assert.deepEqual(shown.items.map(x=>[x.productId,x.quantity]),[['any-'+method,1]]);
  if(method==='wallet'){await money(500);const g=await wallet(buy,{previousPayment:ref});assert.ok(g.orderId);assert.equal(await balance(),0);continue;}
  const o0=opened,next=await pay(buy,method,{previousPayment:ref});
  assert.notEqual(next.id,ref);assert.equal(next.method,method);assert.equal(opened,o0+1);
 }
});

test('a2) no client request at all (closed tab, new entry): the server closes the old attempt itself',async()=>{
 for(const method of ['card','wallet']){
  const buy=await basket('tab-'+method),{id:ref}=await pay(buy);
  if(method==='wallet'){await money(500);assert.ok((await wallet(buy)).orderId);}
  else assert.notEqual((await pay(buy,'card')).id,ref);
  assert.equal((await row(ref)).abandon_reason,'customer_closed');
 }
});

test('the bank status is kept as the bank gave it and stock is released once',async()=>{
 const buy=await basket('bank-status'),{id:ref}=await pay(buy);
 await back(ref);const first=await pool.query('select reservation_released_at from epoint_purchases where id=$1',[ref]);
 assert.ok(first.rows[0].reservation_released_at);
 const l0=lookups;await back(ref);await Promise.all([back(ref),back(ref)]);
 assert.equal(lookups,l0,'a closed attempt is not checked again by repeated returns');
 assert.deepEqual((await pool.query('select reservation_released_at from epoint_purchases where id=$1',[ref])).rows,first.rows);
 const saved=await row(ref);assert.equal(saved.result_status,'new');assert.equal(saved.abandon_reason,'customer_closed');
 assert.equal(await count("select count(*) n from public.payment_audit_log where action='payment.attempt_abandoned' and metadata->>'paymentId'=$1",[ref]),1);
});

test('d) already paid when the customer comes back: the order is shown, nothing is cancelled',async()=>{
 const buy=await basket('paid-back',{stock:1}),{id:ref}=await pay(buy);bank.set(ref,'success');
 const p0=await paidOrders(),result=await back(ref);
 assert.equal(result.status,'success');assert.equal(result.closed,false);assert.equal((await row(ref)).abandoned_at,null);
 assert.equal((await shop.paymentSelection(req,owner,ref,{observe:true})).status,'success');assert.equal(await paidOrders(),p0+1);
});

test('e) approved, result missing: not closed, no second payment, the result arrives by itself',async()=>{
 for(const how of ['processing','signal']){
  const buy=await basket('confirming-'+how,{stock:1}),{id:ref}=await pay(buy);
  if(how==='processing')bank.set(ref,'processing');else await recordWidgetIssue(pool,'a',{ref,code:'confirmed'});
  const result=await back(ref);assert.equal(result.confirming,true,how);assert.equal(result.closed,false);
  const shown=await shop.paymentSelection(req,owner,ref,{observe:true});assert.equal(shown.status,'pending');assert.equal(shown.confirming,true);assert.equal(shown.canResume,false);
  await money(5000);const o0=opened,d0=await debits();
  for(const attempt of [()=>pay(buy,'card'),()=>pay(buy,'card',{previousPayment:ref}),()=>pay(buy,'apple-pay',{previousPayment:ref}),()=>wallet(buy),()=>wallet(buy,{previousPayment:ref})])
   await assert.rejects(attempt(),e=>e.status===409&&e.code==='PAYMENT_PREVIOUS_PENDING'&&/təsdiqlənir, yenidən ödəməyin/.test(e.message),how);
  assert.equal(opened,o0);assert.equal(await debits(),d0);assert.equal((await pool.query('select reservation_released_at r from epoint_purchases where id=$1',[ref])).rows[0].r,null);
  bank.set(ref,'success');await callback(ref);
  assert.equal((await shop.paymentSelection(req,owner,ref,{observe:true})).status,'success');assert.equal(await credits(ref),0);
 }
});

test('e2) the approval signal belongs to the owner and a refused one opens again',async()=>{
 const buy=await basket('confirming-no'),{id:ref}=await pay(buy);
 await assert.rejects(recordWidgetIssue(pool,'b',{ref,code:'confirmed'}),{status:404});assert.equal((await row(ref)).customer_confirmed_at,null);
 await recordWidgetIssue(pool,'a',{ref,code:'confirmed'});bank.set(ref,'failed');await callback(ref,'failed');
 assert.notEqual((await pay(buy,'card',{previousPayment:ref})).id,ref);
 // Half an hour later the bank still says that nothing was paid.
 const again=await basket('confirming-old'),{id:old}=await pay(again);await recordWidgetIssue(pool,'a',{ref:old,code:'confirmed'});
 await pool.query("update epoint_checkout_requests set customer_confirmed_at=clock_timestamp()-interval '31 minutes' where id=$1",[old]);
 assert.equal((await back(old)).closed,true);
});

test('f) closed, paid another way, then the old payment succeeds: one order, one delivery, one credit, one message',async()=>{
 for(const method of ['wallet','card','apple-pay']){
  const buy=await basket('late-'+method,{stock:3}),{id:ref}=await pay(buy);await back(ref);await drain();await money(500);
  const p0=await paidOrders(),d0=await deliveries(),n0=await notices();
  if(method==='wallet')await wallet(buy,{previousPayment:ref});
  else{const next=await pay(buy,method,{previousPayment:ref});bank.set(next.id,'success');await callback(next.id);}
  await drain();const b0=await balance();assert.equal(await paidOrders(),p0+1);assert.equal(await deliveries(),d0+1,method);
  bank.set(ref,'success');await Promise.all([callback(ref),callback(ref)]);await callback(ref);await reconcileEpoint(pool,ref,{env,send,force:true});await drain();
  assert.equal(await balance(),b0+500,method);assert.equal(await credits(ref),1);assert.equal(await paidOrders(),p0+1);assert.equal(await deliveries(),d0+1);assert.equal(await notices(),n0+1);
  assert.equal((await row(ref)).result_status,'success','the real bank status is stored');
 }
});

test('f2) paid with a changed basket, or from another device without the reference: still no second order',async()=>{
 const buy=await basket('changed',{stock:3}),{id:ref}=await pay(buy);await back(ref);await money(1000);
 const two={...buy,items:[{...buy.items[0],quantity:2}],expectedTotalCents:1000};await wallet(two);
 const p0=await paidOrders(),b0=await balance();bank.set(ref,'success');await callback(ref);await drain();
 assert.equal(await paidOrders(),p0);assert.equal(await balance(),b0+500);assert.equal(await credits(ref),1);
});

test('f3) both electronic attempts are paid, the closed one first: one order and one credit',async()=>{
 const buy=await basket('both',{stock:3}),{id:ref}=await pay(buy);await back(ref);
 await drain();const next=await pay(buy,'card',{previousPayment:ref}),p0=await paidOrders(),b0=await balance(),d0=await deliveries();
 bank.set(ref,'success');await callback(ref);bank.set(next.id,'success');await Promise.all([callback(next.id),callback(next.id)]);await drain();
 assert.equal(await paidOrders(),p0+1);assert.equal(await deliveries(),d0+1);assert.equal(await balance(),b0+500);assert.equal(await credits(next.id),1);assert.equal(await credits(ref),0);
});

test('late success and a balance purchase at the same moment never give two orders',async()=>{
 for(let i=0;i<4;i++){
  const buy=await basket('race-'+i,{stock:3}),{id:ref}=await pay(buy);await back(ref);await money(500);bank.set(ref,'success');
  const p0=await paidOrders();
  await Promise.allSettled([wallet(buy,{previousPayment:ref}),callback(ref),callback(ref)]);await callback(ref);await drain();
  assert.equal(await paidOrders(),p0+1);
  // Either the order took the bank money (500 left) or the balance did and was credited back.
  assert.equal(await balance(),500);
 }
});

test('rule 91: nothing else was paid → the order is completed; without stock → the balance',async()=>{
 const buy=await basket('alone',{stock:1}),{id:ref}=await pay(buy);await back(ref);
 const b0=await balance(),d0=await deliveries(),p0=await paidOrders();bank.set(ref,'success');await callback(ref);await drain();
 assert.equal(await paidOrders(),p0+1);assert.equal(await deliveries(),d0+1);assert.equal(await balance(),b0);assert.equal(await credits(ref),0);
 const g=await shop.get(req,owner,ref);assert.equal(g.paymentConfirmed,true);assert.ok(!g.items.some(x=>['rejected','expired','cancelled'].includes(x.status)));
 const empty=await basket('empty',{stock:1}),{id:gone}=await pay(empty);await back(gone);
 await pool.query("delete from ready_stock_units where product_id='empty'");
 const b1=await balance(),p1=await paidOrders();bank.set(gone,'success');await callback(gone);await callback(gone);await drain();
 assert.equal(await balance(),b1+500);assert.equal(await credits(gone),1);assert.equal(await paidOrders(),p1);
});

test('rule 91 with counted stock: the last unit is taken again, or the money goes to the balance',async()=>{
 const item={productId:'finite',planIndex:0,quantity:1};
 const read=async()=>({items:[{...item,termsVersion:(await shop.quote(req,[item],owner)).items[0].termsVersion}],consentAccepted:true,expectedTotalCents:600});
 const free=()=>count("select count(*) n from public.employee_stock_units where product_id='finite' and state='AVAILABLE'");
 assert.equal(await free(),1);
 const {id:ref}=await pay(await read());assert.equal(await free(),0);await back(ref);assert.equal(await free(),1,'released once');
 await money(600);const g=await wallet(await read(),{separateFrom:undefined});assert.ok(g.orderId);assert.equal(await free(),0);
 const b0=await balance();bank.set(ref,'success');await callback(ref);assert.equal(await balance(),b0+600);
 await f.rpc('inventory_set_nullable_quantity',['finite',1,'synthetic-admin',id(),Number((await pool.query("select version from public.product_inventory_policies where product_id='finite'")).rows[0].version),null]);
 await pool.query("update shop_checkouts set created_at=created_at-interval '2 days',submitted_at=submitted_at-interval '2 days' where user_id='a'");
 const {id:alone}=await pay(await read());await back(alone);bank.set(alone,'success');const p0=await paidOrders();await callback(alone);
 assert.equal(await paidOrders(),p0+1);assert.equal(await free(),0,'the unit is reserved for the completed order');assert.equal(await credits(alone),0);
});

test('g) two tabs, five fast taps and a server restart: one new attempt, one debit',async()=>{
 const buy=await basket('taps'),{id:ref}=await pay(buy);await back(ref);
 const o0=opened,key=id();
 const taps=await Promise.allSettled(Array.from({length:5},()=>shop.startProductPayment(req,owner,{...buy,epointMethod:'card',requestId:key,previousPayment:ref})));
 shop=newShop();
 const other=await Promise.allSettled([pay(buy,'card',{previousPayment:ref}),pay(buy,'card',{previousPayment:ref})]);
 const ids=new Set([...taps,...other].filter(x=>x.status==='fulfilled').map(x=>x.value.id));
 assert.equal(ids.size,1);assert.equal(opened,o0+1);
 const w=await basket('taps-wallet'),{id:old}=await pay(w);await money(2000);const d0=await debits();
 const same=id(),results=await Promise.allSettled([...Array.from({length:5},()=>shop.checkout(req,owner,{...w,mode:'wallet',requestId:same,previousPayment:old})),wallet(w,{previousPayment:old}),wallet(w,{previousPayment:old})]);
 assert.ok(results.some(x=>x.status==='fulfilled'));assert.equal(await debits(),d0+1);assert.equal(await balance(),1500);
});

test('h) the bank does not answer: closed within the limit, background tracking goes on, no connection is held',async()=>{
 for(const mode of ['silent','hang']){
  const buy=await basket('mute-'+mode),{id:ref}=await pay(buy);bank.set(ref,mode);held=0;
  const started=Date.now(),closed=await back(ref);
  assert.equal(closed.closed,true);assert.ok(Date.now()-started<4500,'took '+(Date.now()-started)+' ms');assert.equal(held,0,'no database connection during the bank check');
  assert.notEqual((await pay(buy,'card',{previousPayment:ref})).id,ref);
  const saved=await row(ref);assert.equal(saved.result_status,'new');assert.equal(saved.recovery_hold,false);assert.ok(saved.next_check_at);
  // The background check later learns the real result.
  bank.set(ref,'failed');await pool.query('update epoint_checkout_requests set next_check_at=clock_timestamp() where id=$1',[ref]);
  await reconcileEpoint(pool,ref,{env,send});assert.equal((await row(ref)).result_status,'failed');
 }
});

test('j) another account can neither see nor close the attempt',async()=>{
 const buy=await basket('foreign'),{id:ref}=await pay(buy);
 await assert.rejects(shop.abandonPayment({user:'b',headers:{}},owner,ref),{status:404});
 await assert.rejects(leaveEpointPayment(pool,'b',ref,{env,send}),{status:404});
 assert.equal((await row(ref)).abandoned_at,null);
});

test('payment history: "Ləğv edilib", counted as failed, nothing to continue',async()=>{
 const buy=await basket('history'),{id:ref}=await pay(buy);
 const read=async view=>customerPaymentHistory(pool,'a',new URLSearchParams(view==='final'?{view}:{}),{numbered:false,finalOnly:view==='final'});
 const before=(await read('final')).summary.failed;await back(ref);
 for(const view of ['final','all']){
  const list=await read(view),item=list.items.find(x=>x.id===ref);
  assert.ok(item,view);assert.equal(item.statusLabel,'Ləğv edilib');assert.equal(item.status,'failed');assert.equal(item.continueUrl,undefined);assert.equal(item.switchUrl,undefined);
 }
 assert.equal((await read('final')).summary.failed,before+1);
});

test('the same basket bought again on another day is a new order, not the old one',async()=>{
 const buy=await basket('again'),{id:ref}=await pay(buy);await back(ref);await money(2000);
 const first=await wallet(buy,{previousPayment:ref});
 await pool.query("update shop_checkouts set created_at=created_at-interval '20 minutes',submitted_at=submitted_at-interval '20 minutes' where id in ($1,$2)",[ref,first.id]);
 assert.notEqual((await wallet(buy)).id,first.id);
 // The ten-second double-tap guard is a separate, older rule.
 await pool.query("update shop_checkouts set created_at=created_at-interval '20 minutes',submitted_at=submitted_at-interval '20 minutes' where user_id='a'");
 const card=await pay(buy,'card');assert.ok(card.id&&!card.settled,'a card purchase is not answered with the old order');
});

test('top-up follows the same rule: closed, any method again, late money added once',async()=>{
 const start=(method,previousPayment)=>{const ref=id();return startEpointCheckout(pool,'a',{requestId:ref,method,amount:'7.00',...(previousPayment?{previousPayment}:{})},{env,send}).then(r=>({...r,ref}));};
 const one=await start('apple-pay');const left=await leaveEpointPayment(pool,'a',one.ref,{env,send});
 assert.equal(left.status,'failed');assert.equal(left.canSwitch,true);assert.equal(left.closedByCustomer,true);
 const two=await start('birbank',one.ref);assert.equal(two.state,'ready');
 const b0=await balance();bank.set(two.ref,'success');await callback(two.ref);assert.equal(await balance(),b0+700);
 bank.set(one.ref,'success');await Promise.all([callback(one.ref),callback(one.ref)]);await callback(one.ref);
 assert.equal(await balance(),b0+1400,'the second real payment is on the balance exactly once');
 // Approved but unfinished: not closed, no second top-up.
 const three=await start('apple-pay');await recordWidgetIssue(pool,'a',{ref:three.ref,code:'confirmed'});
 assert.equal((await leaveEpointPayment(pool,'a',three.ref,{env,send})).confirming,true);
 await assert.rejects(start('birbank',three.ref),{code:'PAYMENT_PREVIOUS_PENDING'});
 bank.set(three.ref,'success');await callback(three.ref);assert.equal((await readEpointCheckout(pool,'a',three.ref)).status,'success');
 // Paid already when leaving.
 const four=await start('apple-pay');bank.set(four.ref,'success');assert.equal((await leaveEpointPayment(pool,'a',four.ref,{env,send})).status,'success');
});

test('renewal follows the same rule: closed, renewed by another method once, the late success goes to the balance',async()=>{
 for(const file of ['ready-stock-migration.sql','subscriptions-migration.sql'])await f.db.exec(f.db.read('mirpanel-admin/community/'+file));
 const buy=await basket('capcut');await money(1000);const source=await wallet(buy);
 await adminDelivery(pool,createPaymentSecurity(config),'synthetic',source.orderId,{requestId:id(),line:0,quantity:1,message:'synthetic entitlement'});
 await pool.query("update public.payment_orders set service_expires_on=(now() at time zone 'Asia/Baku')::date+5 where id=$1",[source.orderId]);
 await pool.query("update shop_checkouts set created_at=created_at-interval '20 minutes',submitted_at=submitted_at-interval '20 minutes' where user_id='a'");
 const mine=async()=>(await shop.subscriptions(req)).subscriptions.find(x=>x.orderCode===source.orderCode);
 const renew=async()=>{
  const s=await mine(),terms=await shop.renewal(req,{action:'existing-quote',sourceId:s.id,productId:'capcut',planIndex:0,expiresOn:s.expiresOn},owner);
  const item=await shop.saveDraft(req,owner,{id:id(),productId:'capcut',planIndex:0,values:{},termsVersion:terms.termsVersion,renewalId:s.id,renewalExpiresOn:s.expiresOn,renewalKind:'existing'});
  const line={productId:'capcut',planIndex:0,quantity:1,draftId:item.id||item.draftId},q=await shop.quote(req,[line],owner);
  return {items:[{...line,termsVersion:q.items[0].termsVersion}],consentAccepted:true,expectedTotalCents:q.totalCents};
 };
 const order=await renew(),{id:ref}=await pay(order);
 assert.equal((await mine()).openRenewal?.unpaidAttempt,true);
 // Approved: the packages stay closed. Only opened: opening them again ends the attempt.
 await pool.query('update epoint_checkout_requests set customer_confirmed_at=now() where id=$1',[ref]);
 const s=await mine();assert.equal((await shop.renewal(req,{action:'options',sourceId:s.id},owner)).openRenewal?.confirming,true);
 await pool.query('update epoint_checkout_requests set customer_confirmed_at=null where id=$1',[ref]);
 assert.equal((await shop.renewal(req,{action:'options',sourceId:s.id},owner)).openRenewal,undefined);
 assert.ok((await row(ref)).abandoned_at);
 await money(2000);const paid=await wallet(await renew(),{previousPayment:ref});assert.equal(paid.paymentConfirmed??true,true);
 const orders=await paidOrders(),b=await balance(),d=await debits();
 bank.set(ref,'success');await Promise.all([callback(ref),callback(ref)]);await drain();
 assert.equal(await paidOrders(),orders,'no second renewal');assert.equal(await debits(),d);
 assert.equal(await credits(ref),1);assert.equal(await balance(),b+order.expectedTotalCents);
});
