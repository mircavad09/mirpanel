import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';
import {createTeamStore} from '../mirpanel-admin/team/team-store.mjs';
import {sellerOrder} from '../mirpanel-admin/team/team-access.mjs';
import pg from '../mirpanel-admin/node_modules/pg/lib/index.js';
import {createSellerFinance,reconcileSellerSales,sellerFinanceSchema} from '../mirpanel-admin/team/seller-finance.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {signature} from '../mirpanel-admin/employee-security.mjs';
import {adminUnifiedDelivery} from '../mirpanel-admin/community/order-delivery.mjs';
import {saveReadyStock} from '../mirpanel-admin/community/ready-stock.mjs';
import {saveProductMessage} from '../mirpanel-admin/community/ready-stock-product-messages.mjs';

process.env.MIRPANEL_CART_V2_TEST='1';
const config={encryptionKey:crypto.randomBytes(32).toString('base64'),tokenSecret:crypto.randomBytes(32).toString('base64')};
const f=await shopFixture({paymentConfig:config});
try{
 const {pool,db,id,catalog,shop}=f;
 for(const name of ['ready-stock-migration','ready-stock-product-messages-migration','netflix-room-stock','netflix-room-restock','subscriptions-migration','netflix-room-renewal','netflix-room-legacy','netflix-room-sale','netflix-room-form'])
  await db.exec(db.read('mirpanel-admin/community/'+name+'.sql'));
 const sellerStore=createTeamStore(async()=>pool),owner={role:'owner',login:'owner'};
 const seller=await sellerStore.create(owner,{login:'seller-test',password:'synthetic-pass',role:'seller',products:['netflix','spotify']});
 const other=await sellerStore.create(owner,{login:'seller-other',password:'synthetic-pass',role:'seller',products:['spotify']});
 const staff=await sellerStore.create(owner,{login:'staff-test',password:'synthetic-pass',role:'staff'});
 const a={role:'seller',id:seller.id},k={role:'staff',id:staff.id};
 const netflix={id:'netflix',title:'Netflix',stockEnabled:true,image:'/netflix.png',plans:[{label:'1 ay',months:1,price:11}]};
 const spotify={id:'spotify',title:'Spotify',image:'/spotify.png',plans:[{label:'1 ay',months:1,price:6}]};
 catalog.products.push(netflix,spotify);
 let time=new Date(),calls=0,offline=false;const security=createPaymentSecurity(config);
 const finance=createSellerFinance({getPool:async()=>pool,loadCatalog:async()=>catalog,security,secret:config.tokenSecret,now:()=>time,
  fetchRates:async()=>{calls++;if(offline)throw Error('offline');return Response.json({result:'success',base_code:'USD',rates:{INR:80,PKR:280}});}});
 const price=(who,target,p,field,v)=>finance.save(who,target,{items:[{productId:p.id,signature:signature(p.plans[0]),[field]:v}]});
 const stock={productId:'netflix',index:0,planSignature:signature(netflix.plans[0]),netflixRoomCards:[{requestId:id(),email:'stock@example.test',password:'test-password',name:'1',pin:'0001'}]};
 await price(owner,a.id,netflix,'sellUsd',9);await price(a,null,netflix,'costUsd',7);
 const stocked=await finance.stock(a,stock),group=stocked.netflixBatch.groupIds[0],view=()=>finance.view(a,null,null);
 assert.equal((await pool.query('select 1 from seller_sales')).rowCount,0);
 await pool.query("insert into seller_sales(id,account_id,product_id,plan_signature,source,ref_id,target_id,sell_usd,cost_usd) values($1,$2,'netflix',$3,'stock','synthetic-old-stock',$4,9,7)",[id(),a.id,stock.planSignature,group]);
 assert.equal((await view()).today.count,0);
 assert.equal((await pool.query("select status from seller_sales where source='stock'")).rows[0].status,'cancelled');
 console.log('T4 PASS: legacy stock cancelled and no sale on intake');
 await price(owner,a.id,spotify,'sellUsd',2.2);await price(a,null,spotify,'costUsd',1.4);
 await saveProductMessage(pool,createPaymentSecurity(config),catalog,{productId:'spotify',message:'Synthetic Spotify instructions'});
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',10000),('b',10000)");
 const buyer={user:'a'},basket='a'.repeat(64),item={productId:'spotify',planIndex:0,quantity:1};
 async function checkout(productId,buyerId='a'){
  const buyer={user:buyerId},basket=buyerId.repeat(64);
  const line={...item,productId},quote=await shop.quote(buyer,[line],basket),termsVersion=quote.items[0].termsVersion;
  const draft=productId==='spotify'?await shop.saveDraft(buyer,basket,{id:id(),productId,planIndex:0,values:{email:'test@example.com',password:'Test-Pass-123'},termsVersion}):null;
  return shop.checkout(buyer,basket,{requestId:id(),mode:'wallet',items:[{...line,...(draft?{draftId:draft.draftId}:{}),termsVersion}],consentAccepted:true});
 }
 async function netflixOrder(buyerId){
  const {orderId}=await checkout('ordinary',buyerId);
  await pool.query("update public.payment_orders set product_id='netflix',product_title='Netflix',checkout_snapshot=jsonb_set(checkout_snapshot,'{items,0}',checkout_snapshot->'items'->0 || jsonb_build_object('productId','netflix','title','Netflix','netflixPurchase',true,'signature',$2::text)) where id=$1",[orderId,stock.planSignature]);
  return orderId;
 }
 const netflixId=await netflixOrder();
 const pendingBefore=(await finance.orders(a,'pending')).counts.pending;
 const ownerDeliver=orderId=>adminUnifiedDelivery(pool,security,'owner',orderId,{requestId:id(),line:0,quantity:1,mode:'netflix-stock'},{roomStockSecret:config.tokenSecret});
 assert.equal((await ownerDeliver(netflixId)).status,'completed');
 const after=await finance.orders(a,'today');
 assert.equal(after.counts.pending,pendingBefore-1);
 assert.equal(after.items.find(x=>x.id===netflixId)?.state,'completed');
 assert.equal(after.items.find(x=>x.id===netflixId)?.completedBy,'Admin');
 let report=await view();assert.deepEqual(report.today.USD,[9,7,2]);assert.equal(report.today.count,1);
 assert.deepEqual(report.today.INR,[720,560,160]);assert.deepEqual(report.today.PKR,[2520,1960,560]);
 console.log('T1 PASS: owner completes seller Netflix from room stock');
 await saveReadyStock(pool,security,config.tokenSecret,catalog,'owner',{netflixRoomCards:[{...stock.netflixRoomCards[0],requestId:id(),email:'owner-synthetic@example.test'}]});
 const ownerId=await netflixOrder('b');assert.notEqual(ownerId,netflixId);assert.equal((await ownerDeliver(ownerId)).status,'completed');
 assert.equal((await pool.query('select 1 from seller_sales where target_id=$1',[ownerId])).rowCount,0);
 console.log('T3 PASS: own owner stock uncredited');
 const order=await checkout('spotify');
 const delivery={requestId:id(),line:0,quantity:1,message:'Synthetic Spotify instructions'};
 await finance.deliver(a,order.orderId,delivery);
 report=await view();assert.deepEqual(report.today.USD,[11.2,8.4,2.8]);assert.equal(report.today.count,2);
 const {rows:[spotifySale]}=await pool.query("select sell_usd-cost_usd profit from seller_sales where product_id='spotify'");
 assert.equal(Number(spotifySale.profit),0.8);console.log('T2 PASS');
 await price(a,null,netflix,'costUsd',8);await price(owner,a.id,spotify,'sellUsd',5);
 await finance.stock(a,stock);await finance.deliver(a,order.orderId,delivery);
 await finance.stock(a,{...stock,netflixRoomCards:[{...stock.netflixRoomCards[0],requestId:id(),name:'2'}]});
 assert.equal((await view()).today.count,2);assert.deepEqual((await view()).today.USD,[11.2,8.4,2.8]);
 for(const fn of [
  ()=>price(a,null,netflix,'sellUsd',9),()=>price(owner,a.id,netflix,'costUsd',2),()=>finance.view(a,other.id),()=>price(a,other.id,spotify,'costUsd',2),
  ()=>price(a,null,{id:'ordinary',plans:[{label:'1 ay'}]},'costUsd',2),()=>finance.view(k),()=>price(k,a.id,spotify,'sellUsd',8)
 ])await assert.rejects(fn,{status:403});
 assert.deepEqual(Object.keys(report.products[0].plans[0]).sort(),['active','costUsd','name','sellUsd','signature','updatedAt']);
 assert.deepEqual(Object.keys(report).sort(),['currencies','exchange','month','monthly','products','today']);
 assert.doesNotMatch(JSON.stringify(await finance.orders(a,'all')),/"(?:amount|paidCents|totalCents|profit|paymentSource|price|password|unitCents|costPriceSnapshot|profitSnapshot)"\s*:/i);
 assert.deepEqual(sellerOrder({amount:11,currency:'AZN',items:[{title:'Netflix',unitCents:1100}],fieldLines:[{label:'Məbləğ',value:11}],paymentConfirmed:true}),{items:[{title:'Netflix'}],fieldLines:[],paymentConfirmed:true});
 console.log('T6 PASS: owner financial fields absent');
 assert.equal(calls,1);offline=true;const original=time;time=new Date(+time+86400000);
 assert.deepEqual((await view()).exchange,{INR:80,PKR:280});await view();assert.equal(calls,2);time=original;
 const failed=await checkout('spotify','b'),warnings=[],warn=console.warn;
 const wrapped={query:(...args)=>pool.query(...args),connect:async()=>{const c=await pool.connect();return {query:(sql,...args)=>sql.includes('insert into mirpanel_community.seller_sales')?c.query('select * from nonexistent_seller_sale_fixture'):c.query(sql,...args),release:()=>c.release()};}};
 console.warn=(...args)=>warnings.push(args);
 try{
  const broken=createSellerFinance({getPool:async()=>wrapped,loadCatalog:async()=>catalog,security,secret:config.tokenSecret,fetchRates:async()=>Response.json({})});
  assert.equal((await broken.deliver(a,failed.orderId,{...delivery,requestId:id()})).status,'completed');
 }finally{console.warn=warn;}
 assert.ok(warnings.some(w=>w[0]==='seller_sale_record_failed'));
 assert.equal((await pool.query('select 1 from customer_order_deliveries where order_id=$1',[failed.orderId])).rowCount,1);
 console.log('T7 PASS: sale hook SQL error rolls back only its savepoint');
 await pool.query("update payment_orders set status='rejected' where id=$1",[order.orderId]);
 assert.equal((await view()).today.count,1);
 assert.equal((await pool.query("select count(*)::int n from seller_sales where status='cancelled'")).rows[0].n,2);
 const prepared=process.env.MIRPANEL_SELLER_CANCEL_FIXTURE;
 if(prepared){
  assert.match(prepared,/^mirpanel_shop_\d+_[a-f0-9]{6}$/);
  assert.equal(f.connection.host,'127.0.0.1');
  const c=new pg.Client({...f.connection,database:prepared});await c.connect();
  try{
   await c.query('begin');
   await c.query(sellerFinanceSchema);
   const existing=(await c.query('select id from public.payment_orders limit 1')).rows[0];assert.ok(existing,'Prepared fixture needs one synthetic order');
   const saleId=id(),account=id();
   await c.query("insert into mirpanel_community.seller_sales(id,account_id,product_id,plan_signature,source,ref_id,target_id) values($1,$2,'spotify','demo','order',$3,$4)",[saleId,account,saleId,existing.id]);
   await c.query("update public.payment_orders set status='cancelled',fulfillment_cancellation=jsonb_build_object('full',true) where id=$1",[existing.id]);
   await reconcileSellerSales(c,account);
   assert.equal((await c.query('select status from mirpanel_community.seller_sales where id=$1',[saleId])).rows[0].status,'cancelled');
  }finally{await c.query('rollback');await c.end();}
  console.log('T5 PASS: rejection and cancelled order');
 }else{
  console.log('T5 partial: set MIRPANEL_SELLER_CANCEL_FIXTURE to test a cancelled order in a prepared local fixture');
 }
 for(const tab of ['pending','today','all','cancelled']){
  const r=await finance.orders(a,tab);assert.equal(r.counts[tab],r.items.length);
 }
 console.log('T8 PASS: each tab count matches result length');
}finally{await f.close();}
