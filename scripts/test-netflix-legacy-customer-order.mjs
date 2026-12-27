// Admin-bound ("əvvəlki satış") Netflix sale as the customer sees it.
// Synthetic users and accounts only; throwaway database.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {bakuDate,shiftCalendarDays,addCalendarMonthsMinusDay} from '../mirpanel-admin/payment-order-lifecycle.mjs';
import {saveNetflixRooms} from '../mirpanel-admin/community/netflix-room-stock.mjs';
import {assignLegacyRoom,withLegacyHistory} from '../mirpanel-admin/community/netflix-room-legacy.mjs';
import {customerSubscriptions} from '../mirpanel-admin/community/subscriptions.mjs';
import {createAccountOrders} from '../mirpanel-admin/account-orders.mjs';
import {createCustomerOrderMailer} from '../mirpanel-admin/community/order-delivery.mjs';

process.env.MIRPANEL_CART_V2_TEST='1';
const f=await shopFixture();
try{
 const {pool,db,id}=f;
 await db.exec(db.read('supabase/migrations/202611090904_topup_emails.sql'));
 for(const file of ['ready-stock-product-messages-migration.sql','netflix-room-stock.sql','netflix-room-restock.sql','netflix-room-sheets.sql','subscriptions-migration.sql','netflix-room-renewal.sql','netflix-room-legacy.sql'])
  await db.exec(db.read('mirpanel-admin/community/'+file));
 const security=createPaymentSecurity({encryptionKey:crypto.randomBytes(32).toString('base64'),tokenSecret:crypto.randomBytes(32).toString('base64')});
 const date=days=>shiftCalendarDays(bakuDate(),days);
 const catalog={products:[{id:'netflix',title:'Netflix Şəxsi',stockEnabled:true,formFields:[],plans:[
  {label:'1 ay',months:1,price:'7.99'},{label:'3 ay',months:3,price:'21.99'},{label:'6 ay',months:6,price:'39.99'}]}]};
 await saveNetflixRooms(pool,security,crypto.randomBytes(32),'synthetic:owner',{requestId:id(),email:'netflix@example.test',password:'synthetic-pass',endsOn:date(400),
  rooms:[1,2,3,4].map(n=>({name:String(n),pin:String(n).repeat(4)}))});
 const rooms=(await pool.query('select id from mirpanel_community.netflix_room_units order by room_name')).rows.map(r=>r.id);
 const bind=input=>assignLegacyRoom(pool,security,catalog,{action:'confirm',userId:'a',...input});
 const counter=async()=>(await pool.query('select last_number::text n from public.payment_order_number_counter')).rows[0].n;

 // 1. Numeric order number from the shared counter; term from the package.
 const before=await counter();
 const first=await bind({id:rooms[0],planIndex:0});
 assert.match(first.orderCode,/^\d+$/);assert.equal(first.orderCode,String(Number(before)+1));
 const saved=(await pool.query('select paid_until::text,amount::text,plan_name from mirpanel_community.netflix_room_legacy where order_number=$1',[first.orderCode])).rows[0];
 assert.equal(saved.paid_until,addCalendarMonthsMinusDay(bakuDate(),1));
 assert.ok(saved.paid_until<shiftCalendarDays(bakuDate(),32),'1 month must not become ~4 months');
 assert.equal(saved.amount,'7.99');assert.equal(saved.plan_name,'1 ay');
 // Typed date and price win over the package defaults.
 const second=await bind({id:rooms[1],planIndex:1,price:'19.50',paidUntil:date(80)});
 const s2=(await pool.query('select paid_until::text,amount::text from mirpanel_community.netflix_room_legacy where order_number=$1',[second.orderCode])).rows[0];
 assert.deepEqual(s2,{paid_until:date(80),amount:'19.50'});
 await assert.rejects(bind({id:rooms[2]}),{status:400});

 // 2. Existing LEG rows get a number from the migration.
 const third=await bind({id:rooms[2],planIndex:0});
 await pool.query("update mirpanel_community.netflix_room_legacy set order_number=null,plan_index=null,plan_name=null,plan_key=null,duration_months=null,amount=null where order_number=$1",[third.orderCode]);
 await db.exec(db.read('mirpanel-admin/community/netflix-room-legacy.sql'));
 const historical=(await pool.query('select order_number::text,paid_until::text from mirpanel_community.netflix_room_legacy where room_id=$1',[rooms[2]])).rows[0];
 const migrated=historical.order_number;
 assert.match(migrated,/^\d+$/);assert.ok(Number(migrated)>Number(second.orderCode));

 // 3. Customer orders: ordinary completed order card.
 const orders=createAccountOrders({security,store:f.store,resolve:async()=>withLegacyHistory(pool,'a',{
  userId:'a',catalog:async()=>catalog,page:async()=>[],owned:async()=>null,byCode:async()=>null,deliveries:async()=>[],codes:async()=>[]})});
 const list=(await orders.list(null,null,null)).orders;
 const card=list.find(o=>o.orderCode===first.orderCode);
 assert.ok(card,'listed under its numeric number');
 assert.equal(card.status,'completed');assert.equal(card.amount,7.99);assert.equal(card.expiresOn,undefined);
 assert.equal(card.items.length,1);
 assert.deepEqual([card.items[0].planName,card.items[0].unitCents,card.items[0].quantity,card.items[0].deliveredQuantity,card.items[0].fulfillmentStatus,card.items[0].expiresOn],['1 ay',799,1,1,'completed',null]);
 assert.equal(list.find(o=>o.orderCode===second.orderCode).amount,19.5);
 const old=list.find(o=>o.orderCode===migrated);
 assert.equal(old.items[0].planName,'');assert.equal(old.amount,null,'an unpriced legacy assignment must not inherit a catalog price');
 assert.equal(old.items[0].expiresOn,historical.paid_until,'an unclassified package still shows its saved end date');
 assert.doesNotMatch(JSON.stringify(list),/LEG[0-9a-f]{8}|Əvvəlki satış|admin tərəfindən|Ödənilib:/);
 assert.ok((await orders.list(null,null,first.orderCode)).orders.some(o=>o.orderCode===first.orderCode));
 assert.equal((await orders.codes(null,card.id)).netflixRoom.code,'1111');

 // 4. Subscriptions: active now, moves to ended once its date has passed.
 const subs=async()=>(await customerSubscriptions(pool,'a',async()=>catalog,async()=>[])).subscriptions;
 let entry=(await subs()).find(x=>x.orderCode===first.orderCode);
 assert.equal(entry.plan,'1 ay');assert.equal(entry.expired,false);assert.equal(entry.expiresOn,saved.paid_until);
 await pool.query('update mirpanel_community.netflix_room_legacy set paid_until=$2 where order_number=$1',[first.orderCode,date(-2)]);
 entry=(await subs()).find(x=>x.orderCode===first.orderCode);
 assert.equal(entry.expired,true);assert.equal(entry.days,0);assert.equal(entry.expiresOn,date(-2));assert.equal(entry.plan,'1 ay');

 // 5. The same "order ready" email as a normal delivery.
 const queued=(await pool.query("select event_key from mirpanel_community.customer_order_mail where legacy_id is not null order by event_key")).rows;
 assert.equal(queued.length,3);
 const sent=[];
 const mailer=createCustomerOrderMailer(pool,async(kind,m)=>{sent.push(m);return {id:'synthetic-'+sent.length};},'https://example.test',{loadCatalog:async()=>catalog});
 await mailer.wake();
 const mail=sent.find(m=>m.subject.includes('№'+second.orderCode));
 assert.ok(mail,'mail for the bound order');assert.equal(mail.subject,'Sifarişiniz hazırdır — Sifariş №'+second.orderCode);
 assert.equal(mail.user.email,'a@example.test');assert.match(mail.textBody,/3 ay/);assert.doesNotMatch(mail.textBody,/LEG|1111|synthetic-pass/);
 assert.equal((await pool.query("select count(*)::int n from mirpanel_community.customer_order_mail where legacy_id is not null and state='accepted'")).rows[0].n,3);
 assert.equal((await pool.query('select count(*)::int n from public.payment_orders')).rows[0].n,0);
 console.log('PASS: numeric number, package term/price, migration backfill, completed 1/1 card without expiry strip, subscriptions active/ended, ready email');
}finally{await f.close();}
