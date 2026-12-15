import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash,randomBytes} from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';
import {readEpointPayment} from '../mirpanel-admin/epoint-checkout.mjs';
import {acceptEpointResult} from '../mirpanel-admin/epoint-reconcile.mjs';
import {verifyEpointResult} from '../mirpanel-admin/epoint-result.mjs';
import {drainEpointPurchases,ensureEpointPurchases} from '../mirpanel-admin/epoint-purchase.mjs';
import {saveReadyStock} from '../mirpanel-admin/community/ready-stock.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {signature} from '../mirpanel-admin/employee-security.mjs';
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
  if(url.endsWith('/get-status')){const s=provider.get(p.order_id)||{status:'new'};return Response.json({status:s.status,code:s.status==='success'?'000':null,amount:5,currency:'AZN',transaction:'tx_'+p.order_id,order_id:p.order_id});}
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

 // (a) Customer opens Epoint, returns without paying.
 const first=await shop.startProductPayment(req,owner,request());
 assert.equal(opened.length,1);assert.equal(opened[0],'mp_ep_'+first.id);
 assert.equal((await readEpointPayment(pool,'a',first.id)).status,'pending');
 const back=await shop.paymentSelection(req,owner,first.id,{force:true});
 assert.equal(back.status,'pending','browser return is not provider closure');
 assert.equal(await released(first.id),false);
 await assert.rejects(shop.startProductPayment(req,owner,request({previousPayment:first.id})),{code:'PAYMENT_PREVIOUS_PENDING'});
 await acceptEpointResult(pool,callback(first.id,'failed'),{env,send:epointTransport});
 assert.equal((await readEpointPayment(pool,'a',first.id)).status,'failed');
 assert.equal(await released(first.id),true,'reservation released');
 assert.equal((await shop.paymentSelection(req,owner,first.id,{observe:true})).canStartSeparate,false);
 // UI text that used to block checkout is gone.
 const ui=fs.readFileSync(new URL('../mirpanel-admin/community/public/shop-ui.js',import.meta.url),'utf8');
 for(const gone of ['Bankın yekun cavabı gözlənilir','bankda açıq qalacaq','Ayrıca yeni sifariş başlat'])assert.ok(!ui.includes(gone),'UI still shows: '+gone);
 assert.ok(ui.includes('Ödəniş ləğv edildi. Kartdan pul tutulmayıb.'));
 // New attempt is never blocked and uses a NEW order_id.
 const second=await shop.startProductPayment(req,owner,request({previousPayment:first.id}));
 assert.notEqual(second.id,first.id);assert.equal(opened.length,2);assert.equal(opened[1],'mp_ep_'+second.id);
 await assert.rejects(shop.startProductPayment(req,owner,request({previousPayment:second.id})),{code:'PAYMENT_PREVIOUS_PENDING'});
 assert.equal(opened.length,2);
 // A verified payment still completes the existing order once.
 provider.set('mp_ep_'+second.id,{status:'success'});
 await acceptEpointResult(pool,callback(second.id,'success'),{env,send:epointTransport});
 assert.equal((await readEpointPayment(pool,'a',second.id)).status,'success');
 await drainEpointPurchases(pool,config);
 assert.equal(await deliveries(first.id),0);
 assert.equal(await deliveries(second.id),1);
 assert.equal(await balance(),0,'normal success does not touch balance');
 const selection=await shop.paymentSelection(req,owner,second.id,{force:true});
 assert.equal(selection.status,'success');
 console.info=info;
 console.log('PASS: browser return keeps the link pending, verified failure releases stock, and verified success delivers once.');
}finally{console.info=info;await f.close();}
