import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {registerHooks} from 'node:module';
import {createTeamStore} from '../mirpanel-admin/team/team-store.mjs';
import {createTeamV2} from '../mirpanel-admin/team/team-v2.mjs';
import {createTeamSettings,OWNER_NOTIFY_ID} from '../mirpanel-admin/team/team-settings.mjs';
import {createSellerNotifications} from '../mirpanel-admin/team/seller-notifications.mjs';
import {createSellerFinance} from '../mirpanel-admin/team/seller-finance.mjs';
import {createSellerBalance} from '../mirpanel-admin/team/seller-balance.mjs';
import {recordCompletedSellerSale} from '../mirpanel-admin/team/seller-sale-hook.mjs';
import {recordDelivery} from '../mirpanel-admin/community/order-delivery.mjs';
import {withDatabaseTransaction} from '../mirpanel-admin/database-pool.mjs';
import {signature} from '../mirpanel-admin/employee-security.mjs';
import {completedByName} from '../mirpanel-admin/team/seller-orders.mjs';

for(const [actor,expected] of [
 ['team-seller:fixture','Satıcı'],['seller:fixture','Satıcı'],
 ['stock:auto','Avtomatik'],['card:auto','Avtomatik'],['wallet:auto','Avtomatik'],
 ['team-staff:fixture','İşçi'],['owner','Admin'],[undefined,'Admin']
])assert.equal(completedByName({actor}),expected);
assert.equal(completedByName({actor:'team-staff:fixture',name:'Example Staff'},'Earlier name'),'Example Staff');
assert.equal(completedByName({actor:'team-staff:fixture'},'Example Staff'),'Example Staff');
console.log('PASS: completedBy names and all actor fallbacks');

process.env.MIRPANEL_CART_V2_TEST='1';
registerHooks({load(url,context,next){
 const entry=next(url,context);
 return url.endsWith('/community/owner-auth.mjs')?{...entry,source:String(entry.source).replace(/export const OWNER_EMAIL='[^']+';/,"export const OWNER_EMAIL='owner@example.test';")}:entry;
}});
const {shopFixture}=await import('./shop-test-fixture.mjs');
const {createPaymentSecurity}=await import('../mirpanel-admin/payment-security.mjs');
const config={encryptionKey:crypto.randomBytes(32).toString('base64'),tokenSecret:crypto.randomBytes(32).toString('base64')};
const security=createPaymentSecurity(config);
const fixture=await shopFixture({paymentConfig:config});
const {pool,db,catalog,id,shop}=fixture;
const role={role:'owner',login:'owner'},address='numune@example.com';
try{
 for(const name of ['ready-stock-migration','ready-stock-product-messages-migration','netflix-room-stock','netflix-room-restock','subscriptions-migration','netflix-room-renewal','netflix-room-legacy','netflix-room-sale','netflix-room-form'])
  await db.exec(db.read('mirpanel-admin/community/'+name+'.sql'));
 const netflix={id:'netflix',title:'Netflix',stockEnabled:true,plans:[{label:'1 ay',months:1,price:8}]};
 catalog.products.push(netflix);
 const store=createTeamStore(async()=>pool),v2=createTeamV2(async()=>pool);
 const make=(login,accountRole,gmail)=>store.create(role,{login,role:accountRole,gmail,products:accountRole==='seller'?['ordinary','netflix']:[],password:'Test-Pass-123'});
 const seller={...await make('synthetic-seller','seller',address),role:'seller'},staff=await make('synthetic-staff','staff');
 await v2.saveProfile(seller,{firstName:'Example',lastName:'Seller'});
 await v2.saveProfile({id:staff.id,role:'staff'},{firstName:'Example',lastName:'Staff'});
 const finance=createSellerFinance({getPool:async()=>pool,loadCatalog:async()=>catalog,security,secret:crypto.randomBytes(32).toString('base64'),fetchRates:async()=>Response.json({})});
 await createSellerBalance({getPool:async()=>pool}).ready();
 await finance.save(role,seller.id,{items:[{productId:'netflix',signature:signature(netflix.plans[0]),sellUsd:2}]});
 const stock=await finance.stock(seller,{productId:'netflix',index:0,planSignature:signature(netflix.plans[0]),
  netflixRoomCards:[{requestId:id(),email:address,password:'Test-Pass-123',name:'Synthetic room',pin:'0012'}]});
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',100000)");
 const ownerRoomId=id(),ownerGroupId=id();
 await pool.query(`insert into netflix_room_groups(id,fingerprint,account_key,account_cipher,starts_on,ends_on,created_by)
  select $1,fingerprint,account_key,account_cipher,starts_on,ends_on,'owner' from netflix_room_groups where id=$2`,[ownerGroupId,stock.netflixBatch.groupIds[0]]);
 await pool.query(`insert into netflix_room_units(id,group_id,account_key,room_name,room_key,pin_cipher)
  select $1,$2,account_key,'Owner room','owner-room',pin_cipher from netflix_room_units where id=$3`,[ownerRoomId,ownerGroupId,stock.netflixBatch.roomIds[0]]);
 const newOrder=async(product='ordinary')=>{
  const buyer={user:'a'},browser=crypto.randomBytes(32).toString('hex'),item={productId:'ordinary',planIndex:0,quantity:1};
  const quote=await shop.quote(buyer,[item],browser);
  const {orderId:key}=await shop.checkout(buyer,browser,{requestId:id(),mode:'wallet',consentAccepted:true,items:[{...item,termsVersion:quote.items[0].termsVersion}]});
  await pool.query("update shop_checkouts set submitted_at=clock_timestamp()-interval '11 seconds' where order_id=$1",[key]);
  if(product==='ordinary')return key;
  const current=catalog.products.find(p=>p.id===product);
  await pool.query('update payment_orders set product_id=$2,checkout_snapshot=$3 where id=$1',[key,product,
   {productId:product,planName:current.plans[0].label,signature:signature(current.plans[0])}]);
  return key;
 };
 async function complete(key,actor,roomId){
  await withDatabaseTransaction(pool,async c=>{
   const delivery=id();
   await recordDelivery(c,security,actor,key,delivery,0,1,'Synthetic delivery');
   if(roomId)await c.query('update netflix_room_units set delivery_id=$2 where id=$1',[roomId,delivery]);
   const {rows:[row]}=await c.query('select * from payment_orders where id=$1',[key]);
   const {rows:records}=await c.query('select * from customer_order_deliveries where order_id=$1',[key]);
   await recordCompletedSellerSale(c,row,records,catalog);
   await recordCompletedSellerSale(c,row,records,catalog);
  });
 }
 async function financeRows(key){
  const {rows:[counts]}=await pool.query(`select
   (select count(*)::int from seller_balance_ledger where order_id=$1) ledger,
   (select count(*)::int from seller_sales where target_id=$1) sales`,[key]);
  return counts;
 }
 const ownerSpotify=await newOrder();
 assert((await finance.orders(seller,'pending')).items.some(o=>o.id===ownerSpotify));
 await complete(ownerSpotify,'owner');
 assert.deepEqual(await financeRows(ownerSpotify),{ledger:0,sales:0});
 for(const tab of ['pending','today','all'])assert(!(await finance.orders(seller,tab)).items.some(o=>o.id===ownerSpotify));
 const sellerStock=await newOrder('netflix');
 await complete(sellerStock,'owner',stock.netflixBatch.roomIds[0]);
 assert.deepEqual(await financeRows(sellerStock),{ledger:1,sales:1});
 assert.equal((await pool.query('select seller_id from seller_balance_ledger where order_id=$1',[sellerStock])).rows[0].seller_id,seller.id);
 assert(!(await finance.orders(seller,'all')).items.some(o=>o.id===sellerStock));
 const ownerRoom=await newOrder('netflix');
 await complete(ownerRoom,'team-seller:'+seller.id,ownerRoomId);
 const staffOrder=await newOrder();
 await complete(staffOrder,'team-staff:'+staff.id);
 const sellerOrder=await newOrder();
 await complete(sellerOrder,'team-seller:'+seller.id);
 assert.equal((await financeRows(ownerRoom)).ledger,0);
 console.log('PASS: owner-stock seller delivery debits zero, seller-stock owner delivery debits once');
 const actors=await v2.orderActors([ownerSpotify,sellerStock,ownerRoom,staffOrder,sellerOrder]);
 assert.equal(actors[ownerSpotify].completedBy,'Admin');
 assert.equal(actors[staffOrder].completedBy,'Example Staff');
 assert.equal(actors[sellerOrder].completedBy,'Example Seller');
 assert.equal((await finance.orders(seller,'all')).items.find(o=>o.id===sellerOrder).completedBy,'Example Seller');
 console.log('T1–T4 PASS');

 const mail=[],logs=[];
 const send=async(_kind,message)=>{mail.push(message);return {id:'synthetic'};};
 const log=value=>logs.push(value);
 const settings=createTeamSettings({getPool:async()=>pool,send,log,origin:'https://mirpanel.com'});
 await settings.pool();
 const owner={id:OWNER_NOTIFY_ID,role:'owner'};
 await settings.save(owner,{sound_chat:true});
 assert.equal((await settings.get(owner)).sound_chat,true);
 await pool.query(`insert into team_notify_settings(account_id,email,email_verified_at) values($1,$2,now())`,[seller.id,address]);
 const date=new Date('2026-12-16T06:00:00Z');
 let count=4,observation=0;
 const worker=createSellerNotifications({pool,send,log,now:()=>date,
  readStock:async()=>({observedAt:new Date(+date+observation++*1000).toISOString(),items:[{stockKey:'fixture',productId:'ordinary',product:'Spotify',plan:'Monthly',count}]}),
  readRegistry:async()=>({accounts:[{email:address,endsOn:'2026-12-16',rooms:1}]})});
 await settings.save(seller,{stock_threshold:3});
 const orderPending=await newOrder();
 await worker.enqueueNewOrder({orderId:orderPending});await worker.dispatch();
 assert.equal(mail.length,0);assert(logs.includes('NOTIFY_SKIPPED_DISABLED kind=order'));
 await settings.save(seller,{notify_order:true});
 const enabledOrder=await newOrder();
 await worker.enqueueNewOrder({orderId:enabledOrder});await worker.dispatch();
 assert.equal(mail.length,1);
 await worker.enqueueNewOrder({orderId:await newOrder()});
 await settings.save(seller,{notify_order:false});await worker.dispatch();assert.equal(mail.length,1);
 await settings.save(seller,{notify_stock:true});
 await worker.observe();await worker.dispatch();assert.equal(mail.length,1);
 count=3;await worker.observe();await worker.dispatch();assert.equal(mail.length,2);
 assert.match(mail.at(-1).textBody,/3 left/);
 count=4;await worker.observe();
 count=3;await worker.observe();
 await settings.save(seller,{notify_stock:false});await worker.dispatch();assert.equal(mail.length,2);
 await settings.save(seller,{notify_expiry:true});await worker.expiry();
 const queuedExpiry=(await pool.query("select status from seller_notifications where kind='expiry' and seller_id=$1",[seller.id])).rows[0];
 assert.equal(queuedExpiry?.status,'queued');
 await settings.save(seller,{notify_expiry:false});await worker.dispatch();assert.equal(mail.length,2);
 for(const kind of ['stock','expiry','daily']){
  const data={count:3,product:'Spotify',account:address,endsOn:'2026-12-16',orders:1};
  await settings.save(seller,{['notify_'+kind]:false});
  assert.equal(await settings.notify(seller.id,kind,'disabled-2',data),false);
  assert(logs.includes('NOTIFY_SKIPPED_DISABLED kind='+kind));
  const before=mail.length;
  await settings.save(seller,{['notify_'+kind]:true});
  assert.equal(await settings.notify(seller.id,kind,'enabled',data),true);
  assert.equal(mail.length,before+1);
 }
 console.log('T5–T6 PASS');
}finally{await fixture.close();}
