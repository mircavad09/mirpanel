// Admin "İdarə paneli" counters. Throwaway DB, synthetic users (a/b @example.test).
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {setMarketingPreference,marketingVersion} from '../mirpanel-admin/community/marketing-preferences.mjs';
import {adminDashboard,notificationConsents} from '../mirpanel-admin/community/admin-dashboard.mjs';

process.env.MIRPANEL_CART_V2_TEST='1';
const f=await shopFixture();
try{
 const {pool}=f;
 const security=createPaymentSecurity({encryptionKey:crypto.randomBytes(32).toString('base64'),tokenSecret:crypto.randomBytes(32).toString('base64')});
 const consent=(user,enabled,source='welcome')=>setMarketingPreference(pool,security,user,{enabled,version:marketingVersion,source});

 // 1. Notification consent counter: real e-mail consent, live increments, withdrawals excluded.
 assert.equal((await notificationConsents(pool,security)).total,0);
 await consent('a',true);
 let stats=await notificationConsents(pool,security);
 assert.deepEqual([stats.total,stats.today],[1,1]);
 assert.equal(stats.recent[0].email,'a@example.test');assert.ok(stats.recent[0].at);
 await consent('b',true);
 assert.equal((await notificationConsents(pool,security)).total,2,'second activation adds 1');
 await consent('b',false,'profile');
 stats=await notificationConsents(pool,security);
 assert.equal(stats.total,1,'withdrawn consent is not counted');assert.ok(!stats.recent.some(x=>x.email==='b@example.test'));
 // A changed address invalidates the old consent, as for campaign eligibility.
 await pool.query(`update mirpanel_community."user" set email='a2@example.test' where id='a'`);
 assert.equal((await notificationConsents(pool,security)).total,0);
 await pool.query(`update mirpanel_community."user" set email='a@example.test' where id='a'`);

 // 2. Pending orders: paid and awaiting delivery vs. unpaid attempts.
 const c=await pool.connect();
 const order=async({status,source,paid,delivered=false})=>{
  const id=crypto.randomUUID(),code=String(100000+Math.floor(Math.random()*800000));
  await c.query(`insert into public.payment_orders(id,order_code,reservation_id,method_id,product_id,product_title,plan_id,plan_name,amount,consent_accepted,status,payment_source,payment_confirmed,
    receipt_bucket,receipt_path,receipt_mime,receipt_size,receipt_sha256,checkout_snapshot)
   values($1,$2,$3,$4,'synthetic','Synthetic product','0','1 ay',5,true,$5,$6,$7,$8,$9,$10,$11,$12,'{}')`,
   [id,code,crypto.randomUUID(),crypto.randomUUID(),status,source,paid,
    ...(source==='card'?['receipts','synthetic/'+id+'.png','image/png',10,'a'.repeat(64)]:[null,null,null,null,null])]);
  await c.query('insert into mirpanel_community.community_order_owners(order_id,user_id) values($1,$2)',[id,'a']);
  if(delivered)await c.query(`insert into mirpanel_community.customer_order_deliveries(id,order_id,line_index,quantity,message_cipher,actor) values($1,$2,0,1,'synthetic','synthetic')`,[crypto.randomUUID(),id]);
  return id;
 };
 try{
  await c.query('set session_replication_role=replica');
  await order({status:'approved',source:'wallet',paid:true});
  await order({status:'reviewing',source:'wallet',paid:true});
  await order({status:'approved',source:'wallet',paid:true,delivered:true});
  for(let i=0;i<3;i++)await order({status:'reviewing',source:'card',paid:false});
  await order({status:'new_receipt_requested',source:'card',paid:false});
  await order({status:'rejected',source:'card',paid:false});
 }finally{await c.query('set session_replication_role=origin');c.release();}
 await pool.query('create table if not exists community_customer_activity(user_id text primary key,last_seen timestamptz)');
 await pool.query('create table if not exists community_presence(session_id text, user_id text, tab_id text,last_seen timestamptz)');
 const data=await adminDashboard(pool,{security});
 assert.equal(data.orders,8);
 assert.equal(data.pendingOrders,2,'only paid orders still awaiting delivery');
 assert.equal(data.unpaidAttempts,4,'unpaid attempts counted separately');
 assert.equal(data.notifications.total,1);
 assert.equal(data.sales.today.orders,3);assert.equal(data.sales.today.cents,1500);assert.equal(data.sales.week.length,7);
 assert.equal(data.recentOrders.length,8);assert.ok(data.recentOrders.every(o=>/^\d+$/.test(o.code)));
 assert.equal(typeof data.expiringSoon,'number');
 assert.doesNotMatch(JSON.stringify(data.recentOrders),/example\.test/,'no e-mail in the orders table');
 console.log('PASS: e-mail consent counter (+1 per activation, withdrawals/changed address excluded, today/recent list), paid-waiting vs unpaid split, sales/recent orders');
}finally{await f.close();}
