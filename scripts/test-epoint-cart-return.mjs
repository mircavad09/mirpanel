import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash,randomBytes} from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';
import {readEpointPayment} from '../mirpanel-admin/epoint-checkout.mjs';
import {acceptEpointResult} from '../mirpanel-admin/epoint-reconcile.mjs';
import {verifyEpointResult} from '../mirpanel-admin/epoint-result.mjs';
import {drainEpointPurchases,ensureEpointPurchases,lateCreditKey} from '../mirpanel-admin/epoint-purchase.mjs';
import {saveReadyStock} from '../mirpanel-admin/community/ready-stock.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {signature} from '../mirpanel-admin/employee-security.mjs';
import {markCustomerConfirmed} from '../mirpanel-admin/epoint-late-payment.mjs';
import {createShop} from '../mirpanel-admin/shop.mjs';

process.env.MIRPANEL_CART_V2_TEST='1';
const env={EPOINT_PRODUCT_CARD_ENABLED:'true',EPOINT_CHECKOUT_ENABLED:'true',EPOINT_PUBLIC_KEY:'synthetic-public',EPOINT_PRIVATE_KEY:'synthetic-private',EPOINT_PRODUCT_PURCHASES_ENABLED:'true'};
Object.assign(process.env,env);
const config={epointProductPaymentsEnabled:true,encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')};
const f=await shopFixture({paymentConfig:config}),{pool,id}=f,owner='a'.repeat(64),req={user:'a'};
const logs=[];const info=console.info;console.info=(...a)=>{logs.push(a.join(' '));};
try{
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',0)");
 await ensureEpointPurchases(pool);
 await pool.query(f.db.read('mirpanel-admin/community/payment-history-number-migration.sql'));
 await f.db.exec(f.db.read('mirpanel-admin/community/ready-stock-migration.sql'));
 await saveReadyStock(pool,createPaymentSecurity(config),config.tokenSecret,f.catalog,'synthetic',{productId:'ordinary',index:0,planSignature:signature(f.catalog.products[0].plans[0]),requestId:id(),autoWallet:true,messages:Array.from({length:5},(_,i)=>'Synthetic isolated account '+i)});

 // Synthetic Epoint: never reaches the network.
 const provider=new Map(),opened=[];
 const epointTransport=async(url,options)=>{
  const p=JSON.parse(Buffer.from(options.body.get('data'),'base64'));
  if(url.endsWith('/get-status')){const order=p.order_id||p.transaction.slice(3),s=provider.get(order)||{status:'new'};return Response.json({status:s.status,code:s.status==='success'?'000':null,amount:5,currency:'AZN',transaction:'tx_'+order,order_id:order});}
  opened.push(p.order_id);provider.set(p.order_id,{status:'new'});
  return Response.json({status:'success',transaction:'tx_'+p.order_id,redirect_url:'https://epoint.az/synthetic-card'});
 };
 const shop=createShop({context:async r=>({pool,user:r.user}),catalog:async()=>f.catalog,snapshot:()=>f.rpc('inventory_snapshot'),store:f.store,config,epointTransport});
 const quote=await shop.quote(req,[{productId:'ordinary',planIndex:0,quantity:1}],owner);
 const item={productId:'ordinary',planIndex:0,quantity:1,termsVersion:quote.items[0].termsVersion};
 const request=extra=>({items:[item],epointMethod:'card',requestId:id(),expectedTotalCents:500,consentAccepted:true,...extra});
 const balance=async()=>Number((await pool.query("select cents from wallet_accounts where user_id='a'")).rows[0].cents);
 const released=async ref=>!!(await pool.query('select reservation_released_at from epoint_purchases where id=$1',[ref])).rows[0].reservation_released_at;
 const deliveries=async ref=>(await pool.query('select count(*)::int n from customer_order_deliveries d join epoint_purchases p on p.order_id=d.order_id where p.id=$1',[ref])).rows[0].n;
 const callback=(ref,status)=>{const data=Buffer.from(JSON.stringify({order_id:'mp_ep_'+ref,transaction:'tx_mp_ep_'+ref,status,code:status==='success'?'000':'051',operation_code:'100',amount:'5.00',currency:'AZN'})).toString('base64');
  return verifyEpointResult(Buffer.from(JSON.stringify({data,signature:createHash('sha1').update(env.EPOINT_PRIVATE_KEY+data+env.EPOINT_PRIVATE_KEY).digest('base64')})),'application/json',env.EPOINT_PRIVATE_KEY);};

 // (a) Customer opens Epoint and returns while the bank has no final answer.
 const first=await shop.startProductPayment(req,owner,request());
 assert.equal(opened.length,1);assert.equal(opened[0],'mp_ep_'+first.id);
 assert.equal((await readEpointPayment(pool,'a',first.id)).status,'pending');
 // Reading the state closes nothing. An approved payment stays open and
 // no second payment starts while its result is unknown.
 provider.set('mp_ep_'+first.id,{status:'server_error'});
 const back=await shop.paymentSelection(req,owner,first.id,{force:true});
 assert.equal(back.status,'pending');assert.equal(await released(first.id),false,'reservation kept');
 await markCustomerConfirmed(pool,'a',first.id);
 assert.equal((await shop.abandonPayment(req,owner,first.id)).confirming,true);
 await assert.rejects(shop.startProductPayment(req,owner,request({previousPayment:first.id})),{code:'PAYMENT_PREVIOUS_PENDING'});
 assert.equal(opened.length,1,'no second payment while the result is unknown');
 // Page opened, nothing approved: the return (GQ-1) closes it and frees the basket.
 await pool.query('update epoint_checkout_requests set customer_confirmed_at=null where id=$1',[first.id]);
 const left=await shop.abandonPayment(req,owner,first.id);
 assert.equal(left.closed,true);assert.equal(await released(first.id),true,'reservation released by the return');
 // The bank's own final "no" changes nothing for the customer.
 provider.set('mp_ep_'+first.id,{status:'failed'});await acceptEpointResult(pool,callback(first.id,'failed'),{env,send:epointTransport});
 assert.equal((await readEpointPayment(pool,'a',first.id)).status,'failed');
 assert.equal(await released(first.id),true,'reservation released');
 // UI text that used to block checkout is gone.
 const ui=fs.readFileSync(new URL('../mirpanel-admin/community/public/shop-ui.js',import.meta.url),'utf8');
 for(const gone of ['Bankın yekun cavabı gözlənilir','bankda açıq qalacaq','Ayrıca yeni sifariş başlat'])assert.ok(!ui.includes(gone),'UI still shows: '+gone);
 assert.ok(ui.includes('Ödəniş tamamlanmadı. Kartdan pul tutulmayıb. Yenidən cəhd edə bilərsiniz.'));
 // After a final answer the new attempt is not blocked and uses a NEW order_id.
 const second=await shop.startProductPayment(req,owner,request({previousPayment:first.id}));
 assert.notEqual(second.id,first.id);assert.equal(opened.length,2);assert.equal(opened[1],'mp_ep_'+second.id);
 // The status question itself is enough: no callback is needed.
 provider.set('mp_ep_'+second.id,{status:'expired'});
 const third=await shop.startProductPayment(req,owner,request({previousPayment:second.id}));
 assert.notEqual(third.id,second.id);assert.equal(opened[2],'mp_ep_'+third.id);
 assert.equal((await readEpointPayment(pool,'a',second.id)).status,'failed');assert.equal(await released(second.id),true);

 // (b) A late signed success for a closed attempt is credited to balance once.
 // This is the state left by the earlier release, which closed on return.
 await pool.query("update epoint_checkout_requests set abandoned_at=clock_timestamp(),abandon_reason='customer_returned' where id=$1",[first.id]);
 provider.set('mp_ep_'+first.id,{status:'success'});
 for(let i=0;i<3;i++)await acceptEpointResult(pool,callback(first.id,'success'),{env,send:epointTransport});
 assert.equal(await balance(),500,'late success credited exactly once');
 assert.equal((await pool.query("select count(*)::int n from wallet_ledger where user_id='a' and request_id=$1",[lateCreditKey(first.id)])).rows[0].n,1);
 assert.equal((await pool.query("select count(*)::int n from public.payment_orders where id=(select order_id from epoint_purchases where id=$1) and payment_confirmed",[first.id])).rows[0].n,0);
 assert.equal(await deliveries(first.id),0,'closed attempt is not delivered');
 assert.ok(logs.some(l=>l.startsWith('LATE_SUCCESS_CREDITED')));
 assert.equal((await readEpointPayment(pool,'a',first.id)).status,'failed');

 // (c) A normal success completes the order.
 provider.set('mp_ep_'+third.id,{status:'success'});
 await acceptEpointResult(pool,callback(third.id,'success'),{env,send:epointTransport});
 assert.equal((await readEpointPayment(pool,'a',third.id)).status,'success');
 await drainEpointPurchases(pool,config);
 assert.equal(await deliveries(third.id),1);
 assert.equal(await balance(),500,'normal success does not touch balance');
 const selection=await shop.paymentSelection(req,owner,third.id,{force:true});
 assert.equal(selection.status,'success');
 console.info=info;
 console.log('PASS: a return closes an opened payment, an approved one stays protected; new attempts use a new order_id; late success credited once; normal success delivered.');
}finally{console.info=info;await f.close();}
