import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {registerHooks} from 'node:module';
import {createOrderMailTransport} from '../mirpanel-admin/community/order-mail-transport.mjs';
import {createSellerNotifications} from '../mirpanel-admin/team/seller-notifications.mjs';
import {subscribeSellerOrders} from '../mirpanel-admin/team/seller-order-event.mjs';
import {createTeamStore} from '../mirpanel-admin/team/team-store.mjs';
import {createTeamSettings} from '../mirpanel-admin/team/team-settings.mjs';
import {createTeamNotifyWorker} from '../mirpanel-admin/team/team-notify-worker.mjs';

registerHooks({load(url,context,nextLoad){
 const entry=nextLoad(url,context);
 if(!url.endsWith('/community/owner-auth.mjs'))return entry;
 return {...entry,source:String(entry.source).replace(/export const OWNER_EMAIL='[^']+';/,"export const OWNER_EMAIL='owner@example.test';")};
}});
process.env.MIRPANEL_CART_V2_TEST='1';
const epointEnv={EPOINT_PRODUCT_PURCHASES_ENABLED:'true',EPOINT_CHECKOUT_ENABLED:'true',
 EPOINT_BIRBANK_ENABLED:'true',EPOINT_PUBLIC_KEY:'synthetic',EPOINT_PRIVATE_KEY:'synthetic'};
Object.assign(process.env,epointEnv);
const {shopFixture}=await import('./shop-test-fixture.mjs');
const {createShop}=await import('../mirpanel-admin/shop.mjs');
const {verifyEpointResult}=await import('../mirpanel-admin/epoint-result.mjs');
const {acceptEpointResult}=await import('../mirpanel-admin/epoint-reconcile.mjs');
const f=await shopFixture();
const {pool,id,shop}=f;
const address='numune@example.com',password='Test-Pass-123';
const req={user:'a'},owner='a'.repeat(64);
const requests=[],logs=[];
let transportFails=false;
const send=createOrderMailTransport({
 ORDER_MAIL_PROVIDER:'resend',ORDER_MAIL_FROM:'synthetic-notification@mirpanel.com',ORDER_MAIL_RESEND_API_KEY:'synthetic'
},null,{fetcher:async(url,options)=>{
 assert.equal(url,'https://api.resend.com/emails');
 const mail=JSON.parse(options.body);
 assert.deepEqual(mail.to,[address]);
 assert.equal(mail.cc,undefined);
 assert.equal(mail.bcc,undefined);
 requests.push(mail);
 return transportFails?Response.json({}, {status:503}):Response.json({id:'synthetic-'+requests.length});
}});
const worker=createSellerNotifications({pool,send,log:(...args)=>logs.push(args)});
const firstNotification=Promise.withResolvers();
const notifications=[];
subscribeSellerOrders(pool,reference=>{
 const notification=(notifications.length===0?firstNotification.promise:Promise.resolve())
  .then(()=>worker.enqueueNewOrder(reference));
 notifications.push(notification);
 return notification;
});
const team=createTeamStore(async()=>pool),actor={login:'synthetic-owner',role:'owner'};
const job=async(seller,order)=>(await pool.query(
 'select status,reason,payload from seller_notifications where key=$1',['order:'+seller+':'+order]
 )).rows[0];
async function checkout(productId){
 const item={productId,planIndex:0,quantity:1};
 const quote=await shop.quote(req,[item],owner);
 return shop.checkout(req,owner,{items:[{...item,termsVersion:quote.items[0].termsVersion}],
  mode:'wallet',requestId:id(),consentAccepted:true});
}
try{
 const products=['ordinary','finite','unlimited'];
 const seller=await team.create(actor,{login:'synthetic.seller',role:'seller',products,gmail:address,password});
 const staff=await team.create(actor,{login:'synthetic.staff',role:'staff',gmail:'staff@example.test',password});
 await team.create(actor,{login:'synthetic.other',role:'seller',products:['zero'],gmail:'other@example.test',password});
 await pool.query('insert into team_product_access(account_id,product_id) values($1,$2)',[staff.id,'ordinary']);
 await pool.query('create table if not exists team_profiles(account_id uuid primary key,first_name text,last_name text,avatar bytea)');
 await pool.query("insert into team_profiles values($1,'Test','Seller',decode('89504e470d0a1a0a','hex'))",[seller.id]);
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',3500)");
 await pool.query('update "user" set email=$1,name=$2 where id=$3',['buyer@example.test','Synthetic Buyer','a']);
 const legacy=[];
 const settings=createTeamSettings({getPool:async()=>pool,origin:'https://mirpanel-frankfurt.onrender.com',
  send:async(_,mail)=>{legacy.push(mail);},enqueueTest:worker.enqueueTest});
 await settings.pool();
 await pool.query(`insert into team_notify_settings(account_id,email,email_verified_at,notify_order)
  values($1,$2,now()-interval '1 day',true)`,[seller.id,address]);
 await pool.query('update team_accounts set gmail=null where id=$1',[seller.id]);
 await worker.initialize();
 const first=await checkout('ordinary');
 assert.equal(first.paymentConfirmed,true);
 assert.equal(notifications.length,1);
 assert.equal(await job(seller.id,first.orderId),undefined);
 firstNotification.resolve();
 await notifications[0];
 assert.equal((await job(seller.id,first.orderId)).status,'queued');
 const {rows:[{n}]}=await pool.query("select count(*)::int n from seller_notifications where kind='order'");
 assert.equal(n,1);
 await worker.dispatch();
 assert.equal(requests.length,1);
 assert.equal((await job(seller.id,first.orderId)).status,'sent');
 assert(logs.some(([event])=>event==='SELLER_NOTIFICATION_SENT kind=order'));
 console.log('T11 passed: committed checkout sends only to the assigned seller');

 const event={product:'Ordinary',plan:'Monthly',quantity:1,customer:'Synthetic Buyer',profit:2};
 const legacyWorker=createTeamNotifyWorker({settings,finance:{
  orders:async()=>({items:[{id:first.orderId,state:'pending',createdAt:new Date().toISOString(),
   customer:{name:event.customer},lines:[{id:'ordinary',title:event.product,plan:event.plan,quantity:1,money:{USD:[9,7,2]}}]}]})
 },now:()=>new Date('2026-12-15T09:00:00Z')});
 await legacyWorker.wake();
 for(const account of [seller,staff])assert.equal(await settings.notify(account.id,'order',first.orderId,event),false);
 assert.deepEqual(legacy,[]);
 assert.equal(requests.length,1);
 assert.match(requests[0].subject,/^MirPanel · New order #/);
 assert.doesNotMatch(JSON.stringify(requests),/Yeni sifariş|Mənfəət|Profit|Synthetic Buyer|onrender\.com/i);
 console.log('T1–T2 passed: one English email, no legacy email or private order data for seller/staff');

 await worker.enqueueNewOrder({orderId:first.orderId});
 await worker.dispatch();
 assert.equal(requests.length,1);
 console.log('T12 passed: replay leaves one email');

 await pool.query('update owner_identity set verified_email=$1 where id=true',[address]);
 const second=await checkout('finite');
 await notifications.at(-1);
 await worker.dispatch();
 assert.deepEqual(await job(seller.id,second.orderId),{status:'skipped',reason:'OWNER_ADDRESS',payload:{}});
 assert.equal(requests.length,1);
 await pool.query('update owner_identity set verified_email=$1 where id=true',['owner@example.test']);
 console.log('T13 passed: owner email is skipped and never sent');

 const [mail]=requests;
 assert.equal(mail.subject,`MirPanel · New order #${first.orderCode} — Synthetic ordinary`);
 const {rows:[{expected_time}]}=await pool.query(`select to_char(created_at at time zone 'Asia/Baku',
  'DD.MM.YYYY "·" HH24:MI') expected_time from public.payment_orders where id=$1`,[first.orderId]);
 for(const body of [mail.html,mail.text]){
  assert(body.includes('Hi, Test Seller 👋'));
  assert(body.includes('● NEW ORDER'));
  assert(body.includes('https://mirpanel.com/team#sifarisler'));
  assert(body.includes(expected_time));
  assert(!/buyer@example\.test|Synthetic Buyer|Test-Pass-123|5[.,]00|AZN|profit|urgent/i.test(body));
 }
 assert(mail.html.includes('cid:seller-avatar'));
 console.log('T14 passed: English HTML and text, Baku time, and no buyer or financial details');

 transportFails=true;
 const third=await checkout('unlimited');
 assert.equal(third.paymentConfirmed,true);
 await notifications.at(-1);
 await worker.dispatch();
 assert.equal(requests.length,2);
 assert(logs.some(([event])=>event==='SELLER_NOTIFICATION_FAILED kind=order code=SEND_RESULT_UNKNOWN'));
 assert.equal((await job(seller.id,third.orderId)).status,'uncertain');
 assert.equal((await pool.query("select payment_confirmed from public.payment_orders where id=$1",[third.orderId])).rows[0].payment_confirmed,true);
 assert.equal(Number((await pool.query("select cents from wallet_accounts where user_id='a'")).rows[0].cents),1800);
 console.log('T15 passed: simulated Resend failure leaves the committed order and payment intact');

 transportFails=false;
 const bank=async(url,{body}={})=>{
  if(url.endsWith('wallet/status'))return Response.json({'10':'Birbank'});
  assert(url.endsWith('/wallet/payment'));
  const request=JSON.parse(Buffer.from(body.get('data'),'base64'));
  return Response.json({status:'success',transaction:'tx_'+request.order_id.slice(6),
   redirect_url:'https://epoint.az/wallet/pay-with-wallet/bir_bank'});
 };
 const bankShop=createShop({context:async()=>({pool,user:'b'}),catalog:async()=>f.catalog,
  snapshot:()=>f.rpc('inventory_snapshot'),store:f.store,epointTransport:bank,
  config:{epointProductPaymentsEnabled:true,encryptionKey:randomBytes(32).toString('base64'),
   tokenSecret:randomBytes(32).toString('base64')}});
 const item={productId:'ordinary',planIndex:0,quantity:1};
 const quote=await bankShop.quote({},[item],owner);
 const attempt=await bankShop.startProductPayment({},owner,{items:[{...item,termsVersion:quote.items[0].termsVersion}],
  requestId:id(),consentAccepted:true,expectedTotalCents:500,epointMethod:'birbank'});
 const {rows:[payment]}=await pool.query('select order_id from epoint_purchases where id=$1',[attempt.id]);
 assert.equal(await job(seller.id,payment.order_id),undefined);
 const data=Buffer.from(JSON.stringify({order_id:'mp_ep_'+attempt.id,transaction:'tx_'+attempt.id,
  status:'success',code:'000',amount:'5.00',operation_code:'100'})).toString('base64');
 const key=epointEnv.EPOINT_PRIVATE_KEY;
 const signature=createHash('sha1').update(key+data+key).digest('base64');
 const result=verifyEpointResult(Buffer.from(JSON.stringify({data,signature})),'application/json',key);
 await Promise.all([acceptEpointResult(pool,result,{env:epointEnv,send:bank}),
  acceptEpointResult(pool,result,{env:epointEnv,send:bank})]);
 await Promise.all(notifications);
 assert.equal((await job(seller.id,payment.order_id)).status,'queued');
 const bankSent=requests.length;
 await worker.dispatch();
 assert.equal((await job(seller.id,payment.order_id)).status,'sent');
 assert.equal(requests.length,bankSent+1);
 console.log('T11–T12 additional: signed Birbank success queues once, unpaid attempt queues nothing');
 assert.deepEqual(await settings.sendTest({...seller,role:'seller'}),{ok:true,queued:true});
 await worker.dispatch();
 assert(logs.some(([event])=>event==='SELLER_NOTIFICATION_SENT kind=test'));
 assert.match(requests.at(-1).subject,/Test notification/);
 console.log('T5 PASS: verified address, queued test, mock Resend and SENT logs');
}finally{
 worker.stop();
 await f.close();
}
