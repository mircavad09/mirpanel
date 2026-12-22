import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import test from 'node:test';
import {shopFixture} from '../../scripts/shop-test-fixture.mjs';
import {createPaymentSecurity} from '../../mirpanel-admin/payment-security.mjs';
import {signature} from '../../mirpanel-admin/employee-security.mjs';
import {saveReadyStock} from '../../mirpanel-admin/community/ready-stock.mjs';
import {deliveryRecords,ownerCodes,adminDelivery} from '../../mirpanel-admin/community/order-delivery.mjs';
import {refundCompletedOrder} from '../../mirpanel-admin/community/completed-order-refund.mjs';
import {createAccountOrders} from '../../mirpanel-admin/account-orders.mjs';
import {teamRule} from '../../mirpanel-admin/team/team-access.mjs';

test('completed cancellation returns only eligible allocated units in the refund transaction', {timeout:100000}, async()=>{
 process.env.MIRPANEL_CART_V2_TEST='1';
 const config={encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')};
 const f=await shopFixture({paymentConfig:config}),{pool,db,id,shop,catalog}=f;
 const security=createPaymentSecurity(config),buyer={user:'a'},other={user:'b'};
 const product={id:'netflix',title:'Netflix Şəxsi',stockEnabled:true,plans:[{months:1,label:'1 ay',price:5}]};
 catalog.products.push(product);
 const item=(productId,quantity=1)=>({productId,planIndex:0,quantity});
 const rows=async (sql,args)=>(await pool.query(sql,args)).rows;
 const quote=(orderId,lines)=>refundCompletedOrder(pool,'fixture-admin',orderId,{quote:true,lines});
 const cancel=(orderId,q)=>refundCompletedOrder(pool,'fixture-admin',orderId,{previewToken:q.previewToken,lines:q.selected,reason:'Sınaq ləğvi'});
 const balance=async()=>Number((await rows("select cents from wallet_accounts where user_id='a'"))[0].cents);
 const buy=async(who,items)=>{
  const hash=who.user.repeat(64),q=await shop.quote(who,items,hash);
  return shop.checkout(who,hash,{mode:'wallet',consentAccepted:true,requestId:id(),items:items.map(x=>({...x,termsVersion:q.items.find(y=>y.productId===x.productId&&y.planIndex===x.planIndex)?.termsVersion}))});
 };
 const roomCount=async()=>Number((await f.rpc('inventory_snapshot')).find(x=>x.productId==='netflix').available);
 const addRooms=names=>saveReadyStock(pool,security,config.tokenSecret,catalog,'fixture-admin',{netflixRoomCards:names.map(name=>({requestId:id(),email:'numune@example.com',password:'Test-Pass-123',name,pin:'0000'}))});
 try{
  for(const file of ['ready-stock-migration.sql','ready-stock-product-messages-migration.sql','netflix-room-stock.sql','netflix-room-restock.sql','netflix-room-sheets.sql','subscriptions-migration.sql','netflix-room-renewal.sql','netflix-room-legacy.sql'])
   await db.exec(db.read('mirpanel-admin/community/'+file));
  for(const file of ['202611090902_product_sale_overrides','202611090911_fulfillment_cancellation'])await db.exec(db.read('supabase/migrations/'+file+'.sql'));
  for(const file of ['netflix-room-sale.sql','ready-stock-sales.sql','netflix-room-form.sql'])await db.exec(db.read('mirpanel-admin/community/'+file));
  await pool.query("insert into wallet_accounts(user_id,cents) values('a',100000),('b',100000)");
  await addRooms(['1','3','5']);
  assert.equal(await roomCount(),3);
  const purchase=await buy(buyer,[item('netflix',3)]),orderId=purchase.orderId;
  const delivered=await deliveryRecords(pool,[orderId]);
  assert.equal(delivered.length,3);
  assert.equal(await roomCount(),0);
  const before=await balance(),q=await quote(orderId,[{index:0,quantity:3}]);
  const results=await Promise.allSettled([cancel(orderId,q),cancel(orderId,q)]);
  const applied=results.filter(r=>r.status==='fulfilled'&&!r.value.idempotent);
  assert.equal(applied.length,1);
  assert.equal(await balance(),before+1500);
  assert.equal(await roomCount(),3,'completed Netflix cancellation must restore the three rooms immediately');
  assert.equal(applied[0].value.stockReturn.returned,3);
  assert.equal(Number((await rows("select count(*) n from wallet_ledger where request_id=$1 and kind='purchase_refund'",[orderId]))[0].n),1);
  const api=createAccountOrders({security,resolve:async req=>({userId:req.user,codes:delivery=>ownerCodes(pool,req.user,delivery)})});
  for(const d of delivered)await assert.rejects(api.codes(buyer,d.id),{status:404});
  const another=await buy(other,[item('netflix',3)]);
  assert.equal(another.deliveryStatus,'completed');
  assert.equal(await roomCount(),0);
  for(const d of await deliveryRecords(pool,[another.orderId])){
   assert.equal((await api.codes(other,d.id)).email,'numune@example.com');
   await assert.rejects(api.codes(buyer,d.id),{status:404});
  }
  // This cancellation and checkout are queued behind exactly the same lock.
  const nextQuote=await quote(another.orderId,[{index:0,quantity:3}]);
  await addRooms(['7','9']);
  const racing=await Promise.allSettled([cancel(another.orderId,nextQuote),buy(buyer,[item('netflix',2)])]);
  assert.equal(racing[0].status,'fulfilled');assert.equal(racing[1].status,'fulfilled');
  assert.equal(racing[1].value.deliveryStatus,'completed');
  assert.equal(await roomCount(),3);
  const uniqueRooms=await rows("select count(distinct delivery_id)::int n,count(*) filter(where delivery_id is not null)::int bound from netflix_room_units");
  assert.equal(uniqueRooms[0].n,uniqueRooms[0].bound);

  await f.rpc('inventory_set_nullable_quantity',['ordinary',2,'fixture-admin',id(),0,null]);
  await saveReadyStock(pool,security,config.tokenSecret,catalog,'fixture-admin',{requestId:id(),productId:'ordinary',
   index:0,planSignature:signature(catalog.products[0].plans[0]),autoWallet:true,messages:['Sınaq hazır hesab 1','Sınaq hazır hesab 2']});
  const mixed=await buy(buyer,[item('ordinary',2),item('netflix',3)]);
  assert.equal(await roomCount(),0);
  const genericFree=async()=>Number((await rows("select count(*) n from ready_stock_units where product_id='ordinary' and delivery_id is null"))[0].n);
  const sales=async()=>Number((await f.rpc('inventory_snapshot')).find(x=>x.productId==='ordinary').available);
  assert.equal(await genericFree(),0);assert.equal(await sales(),0);
  const genericQuote=await quote(mixed.orderId,[{index:1,quantity:1}]);
  const mixedStock=await cancel(mixed.orderId,genericQuote);
  assert.equal(mixedStock.full,false);assert.equal(mixedStock.stockReturn.returned,1);
  assert.equal(await genericFree(),1);assert.equal(await sales(),1);
  assert.equal(await roomCount(),0,'uncancelled product stays allocated');
  const mixedDeliveries=await deliveryRecords(pool,[mixed.orderId]);
  const roomDeliveries=mixedDeliveries.filter(x=>x.line_index===0).map(x=>x.id);
  const roomRows=await rows('select id,delivery_id from netflix_room_units where delivery_id=any($1::uuid[]) order by id',[roomDeliveries]);
  await pool.query("update netflix_room_units set availability='review' where id=$1",[roomRows[0].id]);
  await pool.query("update netflix_room_units set stock_ends_on=public.payment_baku_date()-1 where id=$1",[roomRows[1].id]);
  const last=await quote(mixed.orderId,[{index:0,quantity:3}]),balanceBefore=await balance();
  await pool.query(`create function fixture_stock_failure() returns trigger language plpgsql as $$
   begin if old.delivery_id is not null and new.delivery_id is null then raise exception 'FIXTURE_STOCK_WRITE_FAILED';end if;return new;end$$;
   create trigger fixture_stock_failure before update on netflix_room_units for each row execute function fixture_stock_failure()`);
  await assert.rejects(cancel(mixed.orderId,last),/FIXTURE_STOCK_WRITE_FAILED/);
  assert.equal(await balance(),balanceBefore);assert.equal(await roomCount(),0);
  assert.equal((await rows("select fulfillment_cancellation->>'full' full from public.payment_orders where id=$1",[mixed.orderId]))[0].full,'false');
  await pool.query('create or replace function fixture_stock_failure() returns trigger language plpgsql as $$begin return new;end$$');
  const appliedLast=await cancel(mixed.orderId,last);
  assert.deepEqual(appliedLast.stockReturn,{returned:1,skipped:['review','expired']});
  assert.equal(await roomCount(),1);
  assert.deepEqual(await rows('select id,delivery_id from netflix_room_units where id=any($1::uuid[]) order by id',[roomRows.slice(0,2).map(x=>x.id)]),roomRows.slice(0,2));
  await addRooms(['11','13','15']);
  const source=await buy(other,[item('netflix',2)]),foreign=await buy(buyer,[item('netflix',1)]);
  const [protectedUnit,movedUnit]=await rows(`select r.id,r.delivery_id from netflix_room_units r join customer_order_deliveries d on d.id=r.delivery_id
   where d.order_id=$1 order by r.id`,[source.orderId]);
  await pool.query('create table if not exists mirpanel_community.problem_stock_deliveries (delivery_id uuid not null,old_unit_id uuid not null,created_at timestamptz default now())');
  await pool.query('insert into problem_stock_deliveries(delivery_id,old_unit_id) values($1,$2)',[protectedUnit.delivery_id,protectedUnit.id]);
  const [foreignDelivery]=await deliveryRecords(pool,[foreign.orderId]);
  await pool.query('update netflix_room_units set delivery_id=null where delivery_id=$1',[foreignDelivery.id]);
  await pool.query('update netflix_room_units set delivery_id=$2 where id=$1',[movedUnit.id,foreignDelivery.id]);
  const protectedResult=await cancel(source.orderId,await quote(source.orderId,[{index:0,quantity:2}]));
  assert.deepEqual(protectedResult.stockReturn,{returned:0,skipped:['replaced']});
  assert.equal((await rows('select delivery_id from netflix_room_units where id=$1',[movedUnit.id]))[0].delivery_id,foreignDelivery.id);
  const manual=await buy(buyer,[item('unlimited')]);
  await adminDelivery(pool,security,'fixture-admin',manual.orderId,{requestId:id(),line:0,quantity:1,message:'Sintetik əl təhvili'});
  const manualResult=await cancel(manual.orderId,await quote(manual.orderId,[{index:0,quantity:1}]));
  assert.deepEqual(manualResult.stockReturn,{returned:0,skipped:[]});
  const route='/api/admin/payment-orders/'+orderId+'/completed-refund';
  for(const method of ['GET','POST']){
   assert.equal(teamRule('staff',method,route,{},[]).allow,true);
   assert.equal(teamRule('seller',method,route,{},['netflix']).allow,false);
  }
 }finally{await f.close();}
});
