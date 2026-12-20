import test from 'node:test';
import assert from 'node:assert/strict';
import {quoteNetflixMonthlyRefund} from '../../mirpanel-admin/netflix-monthly-refund-quote.mjs';

test('3-month refund exposes the 11 AZN proposal within the approved rounding band',()=>{
 const quote=quoteNetflixMonthlyRefund({cents:1649n,months:3,deliveredOn:'2026-12-01',today:'2026-12-19'});
 assert.equal(quote.roundedCents,1100n);
 assert.equal(quote.maximumWholeCents,1099n);
 assert.equal(quote.canApply,true);
 assert.equal(quote.cutoff,'2027-01-01T00:00:00+04:00');
});

test('6-month refund at the exact cap and expired first month cut off tomorrow',()=>{
 const quote=quoteNetflixMonthlyRefund({cents:2400n,months:6,deliveredOn:'2026-10-12',today:'2026-12-19'});
 assert.equal(quote.canApply,true);
 assert.equal(quote.roundedCents,2000n);
 assert.equal(quote.refundMonths,5);
 assert.equal(quote.cutoff,'2026-12-20T00:00:00+04:00');
});

test('known prior credit is applied once when computing the remaining amount',()=>{
 const input={cents:1650n,months:3,deliveredOn:'2026-12-01',today:'2026-12-19'};
 assert.equal(quoteNetflixMonthlyRefund({...input,alreadyRefundedCents:400n}).differenceCents,700n);
 assert.equal(quoteNetflixMonthlyRefund({...input,alreadyRefundedCents:1100n}).differenceCents,0n);
 assert.equal(quoteNetflixMonthlyRefund({...input,alreadyRefundedCents:1200n}).canApply,false);
});

import pg from '../../mirpanel-admin/node_modules/pg/lib/index.js';
import {randomUUID} from 'node:crypto';
import {convertNetflixMonthly} from '../../mirpanel-admin/netflix-monthly-refund.mjs';
import {reportOrderFinance} from '../../mirpanel-admin/payment-order-report.mjs';
import {roomPaidPeriod} from '../../mirpanel-admin/community/netflix-room-paid-period.mjs';
import {trackFixturePool} from './close-fixture-pool.mjs';

test('actual wallet refund, isolated line, repeated operation, hold excluded, no bank transfer',async()=>{
 const port=Number(process.env.MIRPANEL_SHOP_TEST_PORT);
 assert.ok(port>1024&&port<65536);
 const conf={host:'127.0.0.1',port,user:process.env.MIRPANEL_SHOP_TEST_USER||'shop_test',connectionTimeoutMillis:2000,statement_timeout:15000};
 const database='netflix_convert_'+randomUUID().replaceAll('-','');
 const control=new pg.Client({...conf,database:'postgres'});
 await control.connect();await control.query('create database '+database);
 const pool=new pg.Pool({...conf,database});
 const closePool=trackFixturePool(pool);
 try{
  await pool.query(`create schema mirpanel_community;
   create function public.payment_baku_date() returns date language sql as $$select '2026-12-20'::date$$;
   create table payment_orders(id uuid primary key,order_code text,status text,currency text,quantity int,amount numeric,
    payment_confirmed boolean,product_id text,plan_name text,duration_months int,checkout_snapshot jsonb,
    fulfillment_cancellation jsonb,fulfillment_hold text,service_expires_on date,expiry_notification_on date,
    plan_stop_snapshot jsonb,recognized_amount numeric,voided_amount numeric,plan_stop_reason text,updated_at timestamptz);
   create table mirpanel_community.community_order_owners(order_id uuid,user_id text);
   create table mirpanel_community.community_member_numbers(user_id text,member_number int);
   create table mirpanel_community.owner_identity(id boolean,user_id text);
   create table mirpanel_community.customer_order_deliveries(id uuid,order_id uuid,line_index int,quantity int,delivered_at timestamptz);
   create table mirpanel_community.netflix_room_units(id uuid,delivery_id uuid);
   create table mirpanel_community.scheduled_renewals(source_order_id uuid,new_order_id uuid,source_id uuid,state text);
   create table mirpanel_community.subscription_renewals(order_id uuid,source_id uuid);
   create table mirpanel_community.community_refunds(order_id uuid primary key,cents integer);
   create table mirpanel_community.wallet_accounts(user_id text primary key,cents bigint default 0);
   create table mirpanel_community.wallet_ledger(id bigint generated always as identity primary key,actor_id text,user_id text,request_id uuid,
    cents bigint,before_cents bigint,after_cents bigint,reason text,kind text,unique(actor_id,request_id));
   create table payment_audit_log(actor_type text,actor_ref text,action text,entity_type text,entity_id uuid,metadata jsonb);
   insert into mirpanel_community.owner_identity values(true,'fixture-owner');
   insert into mirpanel_community.community_member_numbers values('fixture-customer',801);
   insert into mirpanel_community.wallet_accounts values('fixture-customer',600);`);
  const id=randomUUID(),delivery=randomUUID(),room=randomUUID();
  const netflix={productId:'netflix',title:'Netflix',planName:'3 Ay',durationMonths:3,quantity:1,unitCents:1649};
  const prime={productId:'prime',title:'Prime',planName:'1 Ay',durationMonths:1,quantity:1,unitCents:500};
  const items=[prime,netflix];
  await pool.query(`insert into payment_orders(id,order_code,status,currency,quantity,amount,payment_confirmed,product_id,plan_name,checkout_snapshot)
    values($1,'90001','reviewing','AZN',2,21.49,true,'__cart__','cart',$2)`,[id,{items}]);
  await pool.query('insert into mirpanel_community.community_order_owners values($1,$2)',[id,'fixture-customer']);
  await pool.query("insert into mirpanel_community.customer_order_deliveries values($1,$2,1,1,'2026-11-11T08:00:00+04:00')",[delivery,id]);
  await pool.query('insert into mirpanel_community.netflix_room_units values($1,$2)',[room,delivery]);
  const expected={code:'90001',member:'801',months:3,cents:1649,oldExpiry:'2027-02-10'};
  await pool.query("insert into mirpanel_community.scheduled_renewals values($1,null,$2,'paid_waiting')",[id,delivery]);
  await assert.rejects(convertNetflixMonthly(pool,expected),{code:'CONVERSION_REVIEW'});
  await pool.query("update mirpanel_community.scheduled_renewals set state='cancelled'");
  const quote=await convertNetflixMonthly(pool,expected);
  assert.equal(quote.refundCents,1100);
  assert.equal(quote.cutoffAt,'2026-12-21T00:00:00+04:00');
  const [first,again]=await Promise.all([convertNetflixMonthly(pool,{...expected,quote},{apply:true}),convertNetflixMonthly(pool,{...expected,quote},{apply:true})]);
  assert.equal(first.ledgerId,again.ledgerId);
  const saved=(await pool.query('select * from payment_orders where id=$1',[id])).rows[0];
  assert.deepEqual(saved.checkout_snapshot.items[0],prime);
  assert.equal(saved.checkout_snapshot.items[1].durationMonths,1);
  const period=roomPaidPeriod({delivery_id:delivery,user_id:'fixture-customer',line_index:1,checkout_snapshot:saved.checkout_snapshot,
   delivered_at:'2026-11-11T08:00:00+04:00',plan_stop_snapshot:saved.plan_stop_snapshot});
  assert.equal(period.expiresOn,'2026-12-20');
  const balance=(await pool.query('select cents from mirpanel_community.wallet_accounts')).rows[0];
  assert.equal(Number(balance.cents),1700);
  const {rows:[entry]}=await pool.query('select count(*)::int count,sum(cents)::int total from mirpanel_community.wallet_ledger');
  assert.deepEqual(entry,{count:1,total:1100});
  assert.equal(Number(saved.recognized_amount),10.49);
  const finance=reportOrderFinance({...saved,cart_items:saved.checkout_snapshot.items,cost_price_snapshot:'12.00',
   cost_lines_snapshot:[{unitCost:'3.00',quantity:1},{unitCost:'9.00',quantity:1}]},1100);
  assert.equal(finance.sale_price_snapshot,'10.49');
  assert.equal(finance.cost_price_snapshot,'6.00');
 }finally{try{await closePool();await control.query('drop database '+database);}finally{await control.end();}}
});
