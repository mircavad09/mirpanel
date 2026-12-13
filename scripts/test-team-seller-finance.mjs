import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';
import {createTeamStore} from '../mirpanel-admin/team/team-store.mjs';
import {sellerOrder} from '../mirpanel-admin/team/team-access.mjs';
import pg from '../mirpanel-admin/node_modules/pg/lib/index.js';
import {createSellerFinance,reconcileSellerSales,sellerFinanceSchema} from '../mirpanel-admin/team/seller-finance.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {signature} from '../mirpanel-admin/employee-security.mjs';
import {deleteNetflixRoom} from '../mirpanel-admin/community/netflix-room-stock.mjs';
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
 let time=new Date(),calls=0,offline=false;
 const finance=createSellerFinance({getPool:async()=>pool,loadCatalog:async()=>catalog,security:createPaymentSecurity(config),secret:config.tokenSecret,now:()=>time,
  fetchRates:async()=>{calls++;if(offline)throw Error('offline');return Response.json({result:'success',base_code:'USD',rates:{INR:80,PKR:280}});}});
 const price=(who,target,p,field,v)=>finance.save(who,target,{items:[{productId:p.id,signature:signature(p.plans[0]),[field]:v}]});
 const stock={productId:'netflix',index:0,planSignature:signature(netflix.plans[0]),netflixRoomCards:[{requestId:id(),email:'stock@example.test',password:'test-password',name:'1',pin:'0001'}]};
 await price(owner,a.id,netflix,'sellUsd',9);await price(a,null,netflix,'costUsd',7);
 const stocked=await finance.stock(a,stock),group=stocked.netflixBatch.groupIds[0],view=()=>finance.view(a,null,null);
 let report=await view();assert.deepEqual(report.today.USD,[9,7,2]);assert.equal(report.today.count,1);
 assert.deepEqual(report.today.INR,[720,560,160]);assert.deepEqual(report.today.PKR,[2520,1960,560]);assert.equal((2/9*100).toFixed(2),'22.22');
 console.log('T1 PASS');
 await price(owner,a.id,spotify,'sellUsd',2.2);await price(a,null,spotify,'costUsd',1.4);
 await saveProductMessage(pool,createPaymentSecurity(config),catalog,{productId:'spotify',message:'Synthetic Spotify instructions'});
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',10000)");
 const buyer={user:'a'},basket='a'.repeat(64),item={productId:'spotify',planIndex:0,quantity:1};
 const quote=await shop.quote(buyer,[item],basket);
 const draft=await shop.saveDraft(buyer,basket,{id:id(),productId:'spotify',planIndex:0,values:{email:'spotify@example.test',password:'synthetic-pass'},termsVersion:quote.items[0].termsVersion});
 const order=await shop.checkout(buyer,basket,{requestId:id(),mode:'wallet',items:[{...item,draftId:draft.draftId,termsVersion:quote.items[0].termsVersion}],consentAccepted:true});
 const delivery={requestId:id(),line:0,quantity:1,message:'Synthetic Spotify instructions'};
 await finance.deliver(a,order.orderId,delivery);
 report=await view();assert.deepEqual(report.today.USD,[11.2,8.4,2.8]);assert.equal(report.today.count,2);
 const {rows:[spotifySale]}=await pool.query("select sell_usd-cost_usd profit from seller_sales where product_id='spotify'");
 assert.equal(Number(spotifySale.profit),0.8);console.log('T2 PASS');
 await price(a,null,netflix,'costUsd',8);await price(owner,a.id,spotify,'sellUsd',5);
 await finance.stock(a,stock);await finance.deliver(a,order.orderId,delivery);
 await finance.stock(a,{...stock,netflixRoomCards:[{...stock.netflixRoomCards[0],requestId:id(),name:'2'}]});
 assert.equal((await view()).today.count,2);assert.deepEqual((await view()).today.USD,[11.2,8.4,2.8]);console.log('T3 PASS');
 for(const fn of [
  ()=>price(a,null,netflix,'sellUsd',9),()=>price(owner,a.id,netflix,'costUsd',2),()=>finance.view(a,other.id),()=>price(a,other.id,spotify,'costUsd',2),
  ()=>price(a,null,{id:'ordinary',plans:[{label:'1 ay'}]},'costUsd',2),()=>finance.view(k),()=>price(k,a.id,spotify,'sellUsd',8)
 ])await assert.rejects(fn,{status:403});
 console.log('T4 PASS');
 assert.deepEqual(Object.keys(report.products[0].plans[0]).sort(),['active','costUsd','name','sellUsd','signature','updatedAt']);
 assert.deepEqual(Object.keys(report).sort(),['currencies','exchange','month','monthly','products','today']);
 assert.doesNotMatch(JSON.stringify(await finance.orders(a,'all')),/paidCents|totalCents|profit|paymentSource|price|password/i);
 assert.deepEqual(sellerOrder({amount:11,currency:'AZN',items:[{title:'Netflix',unitCents:1100}],fieldLines:[{label:'Məbləğ',value:11}],paymentConfirmed:true}),{items:[{title:'Netflix'}],fieldLines:[],paymentConfirmed:true});
 console.log('T5 PASS');
 assert.equal(calls,1);offline=true;const original=time;time=new Date(+time+86400000);
 assert.deepEqual((await view()).exchange,{INR:80,PKR:280});await view();assert.equal(calls,2);time=original;
 console.log('T6 PASS');
 const rooms=(await pool.query('select id from netflix_room_units where group_id=$1',[group])).rows;
 for(const r of rooms)await deleteNetflixRoom(pool,'owner',r.id);
 await pool.query("update payment_orders set status='rejected' where id=$1",[order.orderId]);
 assert.equal((await view()).today.count,0);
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
  console.log('T7 PASS: stock removal, rejection and cancelled order');
 }else{
  console.log('T7 partial: stock removal and rejection; set MIRPANEL_SELLER_CANCEL_FIXTURE to test a cancelled order in a prepared local fixture');
 }
}finally{await f.close();}
