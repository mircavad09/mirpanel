import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {createAccountOrders} from '../mirpanel-admin/account-orders.mjs';
import {addCalendarMonthsMinusDay,bakuDate} from '../mirpanel-admin/payment-order-lifecycle.mjs';
import {readyStockView,saveReadyStock} from '../mirpanel-admin/community/ready-stock.mjs';
import {deliveryRecords,ownerCodes} from '../mirpanel-admin/community/order-delivery.mjs';
import {createShop} from '../mirpanel-admin/shop.mjs';
import {verifyEpointResult} from '../mirpanel-admin/epoint-result.mjs';
import {acceptEpointResult} from '../mirpanel-admin/epoint-reconcile.mjs';
import {drainEpointPurchases} from '../mirpanel-admin/epoint-purchase.mjs';
import {inventoryAvailability} from '../inventory-availability.mjs';

process.env.MIRPANEL_CART_V2_TEST='1';
const paymentConfig={epointProductPaymentsEnabled:true,encryptionKey:crypto.randomBytes(32).toString('base64'),tokenSecret:crypto.randomBytes(32).toString('base64')};
const f=await shopFixture({paymentConfig});
try{
 const {pool,db,id,store,catalog}=f,security=createPaymentSecurity(paymentConfig),owner='a'.repeat(64),buyer={user:'a'};
 for(const file of ['ready-stock-migration.sql','ready-stock-product-messages-migration.sql','netflix-room-stock.sql','netflix-room-restock.sql','netflix-room-sheets.sql','subscriptions-migration.sql','netflix-room-renewal.sql','netflix-room-legacy.sql'])
  await db.exec(db.read('mirpanel-admin/community/'+file));
 await db.exec(db.read('supabase/migrations/202611090902_product_sale_overrides.sql'));
 for(const file of ['netflix-room-sale.sql','ready-stock-sales.sql','netflix-room-form.sql'])await db.exec(db.read('mirpanel-admin/community/'+file));
 const product={id:'netflix',title:'Netflix Şəxsi',stockEnabled:true,formFields:[],plans:[{months:1,label:'1 ay',price:5}]};
 catalog.products.push(product);
 const item={productId:'netflix',planIndex:0,quantity:1};
 const inventory=async()=> (await f.rpc('inventory_snapshot')).find(x=>x.productId==='netflix');
 const saveDirect=card=>saveReadyStock(pool,security,paymentConfig.tokenSecret,catalog,'admin',{netflixRoomCards:[card]});
 const direct={requestId:id(),email:'sheet-off@example.test',password:'Synthetic-password',name:'Empty room',pin:'0012'};
 // A configured but disconnected Sheets integration must not be called.
 // Invalid config deliberately makes the old Sheets preflight fail immediately.
 process.env.NETFLIX_ROOM_SHEET_ID='isolated-disconnected';
 process.env.NETFLIX_ROOM_SHEET_SERVICE_ACCOUNT='not-json';
 const added=await saveDirect(direct);
 assert.equal(added.netflixBatch.sellable,1);
 assert.equal((await inventory()).available,1);
 assert.equal((await saveDirect(direct)).replayed,true);
 const saveAgain=changes=>saveDirect({...direct,requestId:id(),...changes});
 const duplicate=await saveAgain({email:direct.email.toUpperCase(),name:direct.name.toUpperCase()});
 assert.equal(duplicate.unchanged,1);assert.equal(duplicate.added,0);
 const newPassword='Synthetic-updated-password',newPin='0034';
 const password=await saveAgain({password:newPassword});
 assert.equal(password.updated,1);assert.equal(password.netflixBatch.sellable,1);
 const pin=await saveAgain({password:newPassword,pin:newPin});
 assert.equal(pin.updated,1);assert.deepEqual(pin.netflixBatch.roomIds,duplicate.netflixBatch.roomIds);
 const spare=await saveAgain({password:newPassword,name:'Extra room'});
 assert.equal(spare.added,1);assert.deepEqual(spare.netflixBatch.groupIds,[direct.requestId]);
 assert.equal((await inventory()).available,2);
 assert.equal((await saveDirect(direct)).replayed,true,'stale retry must not restore old credentials');
 const ready=await readyStockView(pool,catalog,[inventoryAvailability(product,await inventory())],security);
 const empty=ready.netflixRooms.find(r=>r.groupId===direct.requestId);
 assert.equal(empty.sellable,true);assert.equal(empty.deliveryId,null);assert.equal(empty.endsOn,null);
 delete process.env.NETFLIX_ROOM_SHEET_ID;
 delete process.env.NETFLIX_ROOM_SHEET_SERVICE_ACCOUNT;
 console.log('PASS: configured-but-unreachable Sheets did not block save; first DB/admin read shows stock immediately, replay and duplicate guard verified');

 const env={EPOINT_CHECKOUT_ENABLED:'true',EPOINT_PRODUCT_CARD_ENABLED:'true',EPOINT_PRODUCT_PURCHASES_ENABLED:'true',EPOINT_PUBLIC_KEY:'fixture',EPOINT_PRIVATE_KEY:'fixture'};
 Object.assign(process.env,env);
 const provider=async(url,{body})=>{
  assert.equal(url,'https://epoint.az/api/1/request');
  const payload=JSON.parse(Buffer.from(body.get('data'),'base64'));
  return Response.json({status:'success',transaction:'tx_'+payload.order_id.slice(6),redirect_url:'https://epoint.az/synthetic'});
 };
 const online=createShop({context:async r=>({pool,user:r.user}),catalog:async()=>catalog,snapshot:()=>f.rpc('inventory_snapshot'),store,config:paymentConfig,epointTransport:provider});
 const quote=await online.quote(buyer,[item],owner);
 const opened=await online.startProductPayment(buyer,owner,{items:[{...item,termsVersion:quote.items[0].termsVersion}],requestId:id(),epointMethod:'card',consentAccepted:true,expectedTotalCents:quote.totalCents});
 await assert.rejects(saveAgain({password:newPassword,pin:'0056'}),{status:409});
 const {rows:[purchase]}=await pool.query('select order_id from epoint_purchases where id=$1',[opened.id]);
 const deliveredCount=async()=> (await deliveryRecords(pool,[purchase.order_id])).length;
 assert.equal(await deliveredCount(),0,'opening the bank page must not deliver');
 const data=Buffer.from(JSON.stringify({order_id:'mp_ep_'+opened.id,transaction:'tx_'+opened.id,status:'success',code:'000',operation_code:100,amount:(quote.totalCents/100).toFixed(2)})).toString('base64');
 const signed=crypto.createHash('sha1').update(env.EPOINT_PRIVATE_KEY).update(data).update(env.EPOINT_PRIVATE_KEY).digest('base64');
 const confirmation=verifyEpointResult(Buffer.from(JSON.stringify({data,signature:signed})),'application/json',env.EPOINT_PRIVATE_KEY);
 await Promise.all([acceptEpointResult(pool,confirmation,{env,send:provider}),acceptEpointResult(pool,confirmation,{env,send:provider})]);
 await Promise.all([drainEpointPurchases(pool,paymentConfig),drainEpointPurchases(pool,paymentConfig)]);
 assert.equal(await deliveredCount(),1);
 assert.equal((await inventory()).available,1);
 const customerOrders=createAccountOrders({security,store,resolve:async r=>({userId:r.user,catalog:async()=>catalog,
  page:async()=> (await pool.query('select o.* from payment_orders o join community_order_owners a on a.order_id=o.id where a.user_id=$1 order by o.created_at desc',[r.user])).rows,
  deliveries:ids=>deliveryRecords(pool,ids),codes:d=>ownerCodes(pool,r.user,d)})});
 const order=(await customerOrders.list(buyer)).orders.find(o=>o.id===purchase.order_id);
 assert.equal(order.status,'completed');
 assert.equal(order.deliveries.length,1);
 const credentials=await customerOrders.codes(buyer,order.deliveries[0].id);
 assert.deepEqual(credentials.netflixRoom,{name:direct.name,code:newPin});
 assert.equal(credentials.password,newPassword);
 assert.match(JSON.stringify(credentials),/sheet-off@example\.test/);
 assert.equal((await pool.query('select delivery_id from netflix_room_units where id=$1',[empty.id])).rows[0].delivery_id,order.deliveries[0].id);
 await assert.rejects(customerOrders.codes({user:'b'},order.deliveries[0].id),{status:404});
 await assert.rejects(saveAgain({password:newPassword,pin:'0056'}),{status:409});
 const addedWhileAssigned=await saveAgain({password:newPassword,name:'Third room'});
 assert.equal(addedWhileAssigned.added,1);
 assert.equal((await pool.query('select delivery_id from netflix_room_units where id=$1',[empty.id])).rows[0].delivery_id,order.deliveries[0].id);
 assert.equal((await pool.query('select count(*)::int n from netflix_room_units where group_id=$1',[direct.requestId])).rows[0].n,3);
 const delivered=(await deliveryRecords(pool,[purchase.order_id]))[0];
 const subscription=(await online.subscriptions(buyer)).subscriptions.find(s=>s.id===delivered.id);
 assert.ok(subscription,'delivery creates a subscription for its owner');
 assert.equal(subscription.expiresOn,addCalendarMonthsMinusDay(bakuDate(new Date(delivered.delivered_at)),1));
 console.log('PASS: signed Epoint fixture delivers the same room once to the matching customer order with Sheets disabled; no manual confirmation or real charge');
}finally{await f.close();}
