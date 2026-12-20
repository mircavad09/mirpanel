import test from 'node:test';
import assert from 'node:assert/strict';
import {planStopAmounts} from '../../mirpanel-admin/order-plan-stop.mjs';

test('3-month stop recognizes one month and never rounds away cents',()=>{
 const row=planStopAmounts({totalCents:1650n,months:3,start:'2026-11-23',today:'2026-12-19'});
 assert.deepEqual(row,{months:3,used:1,remainingMonths:2,expiresOn:'2026-12-22',retained:'5.50',voided:'11.00'});
});

test('6-month stop counts the next begun month at midnight Baku',()=>{
 const base={totalCents:2000n,months:6,start:'2026-01-31'};
 assert.equal(planStopAmounts({...base,today:'2026-02-27'}).used,1);
 const row=planStopAmounts({...base,today:'2026-02-28'});
 assert.equal(row.used,2);
 assert.equal(row.expiresOn,'2026-03-30');
 assert.equal(row.retained,'6.67');
 assert.equal(row.voided,'13.33');
 const last=planStopAmounts({...base,today:'2026-07-02'});
 assert.equal(last.used,6);
 assert.equal(last.voided,'0.00');
});


import pg from '../../mirpanel-admin/node_modules/pg/lib/index.js';
import {randomUUID} from 'node:crypto';
import {changeOrderPlan,ensureOrderPlanStop} from '../../mirpanel-admin/order-plan-stop.mjs';
import {reportOrderFinance} from '../../mirpanel-admin/payment-order-report.mjs';
import {trackFixturePool} from './close-fixture-pool.mjs';

test('PostgreSQL stop, replay and same-day undo affect only the selected plan', async()=>{
 const port=Number(process.env.MIRPANEL_SHOP_TEST_PORT);
 assert.ok(port>1024&&port<65536,'Use the disposable test database');
 const config={host:'127.0.0.1',port,user:process.env.MIRPANEL_SHOP_TEST_USER||'shop_test',connectionTimeoutMillis:2000,statement_timeout:15000};
 const database='plan_stop_'+randomUUID().replaceAll('-','');
 const control=new pg.Client({...config,database:'postgres'});
 await control.connect();
 await control.query('create database '+database);
 const pool=new pg.Pool({...config,database});
 const closePool=trackFixturePool(pool);
 try{
  await pool.query(`create schema mirpanel_community;
   create table public.payment_orders(id uuid primary key,status text,amount numeric,currency text,completed_at timestamptz,
     duration_months int,plan_name text,checkout_snapshot jsonb,fulfillment_cancellation jsonb,service_expires_on date,expiry_notification_on date);
   create table mirpanel_community.customer_order_deliveries(id uuid primary key,order_id uuid,delivered_at timestamptz);
   create table mirpanel_community.subscription_renewals(order_id uuid,source_id uuid);
   create table mirpanel_community.scheduled_renewals(source_id uuid,source_order_id uuid,state text);
   create table public.payment_audit_log(actor_type text,actor_ref text,action text,entity_type text,entity_id uuid,metadata jsonb);
   create table mirpanel_community.wallet_probe(cents integer);
   insert into mirpanel_community.wallet_probe values(600);`);
  await ensureOrderPlanStop(pool);
  const id=randomUUID(),other=randomUUID();
  await pool.query(`insert into public.payment_orders values
   ($1,'completed',16.50,'AZN','2026-11-23T10:00:00+04:00',3,'3 Ay','{}',null,'2027-02-22','2027-02-21'),
   ($2,'completed',30.00,'AZN','2026-11-23T10:00:00+04:00',6,'6 Ay','{}',null,'2027-05-22','2027-05-21');
  `,[id,other]);
  const now=new Date('2026-12-19T20:00:00+04:00'),actor='synthetic-owner';
  await assert.rejects(changeOrderPlan(pool,id,{},now),{status:403});
  const preview=await changeOrderPlan(pool,id,{actor},now);
  const [first,repeat]=await Promise.all([changeOrderPlan(pool,id,{action:'stop',actor,expected:preview},now),
    changeOrderPlan(pool,id,{action:'stop',actor,expected:preview},now)]);
  assert.ok(first.stopped&&repeat.stopped);
  assert.ok(first.replayed||repeat.replayed);
  const active=(await pool.query('select * from public.payment_orders where id=$1',[id])).rows[0];
  assert.equal(active.status,'completed');
  assert.equal(active.plan_stop_snapshot.cutoffAt,'2026-12-23T00:00:00+04:00');
  assert.equal(active.expiry_notification_on,null);
  assert.equal(active.recognized_amount,'5.50');
  assert.equal(active.voided_amount,'11.00');
  const finance=reportOrderFinance({...active,cost_price_snapshot:'9.00'});
  assert.equal(finance.cost_price_snapshot,'3.00');
  assert.equal(finance.profit_snapshot,'2.50');
  assert.equal((await pool.query('select cents from mirpanel_community.wallet_probe')).rows[0].cents,600);
  assert.equal((await pool.query('select plan_stopped_at from public.payment_orders where id=$1',[other])).rows[0].plan_stopped_at,null);
  assert.equal((await pool.query('select count(*)::int n from public.payment_audit_log')).rows[0].n,1);
  await assert.rejects(changeOrderPlan(pool,id,{action:'undo',actor},new Date('2026-12-20T00:00:00+04:00')),{status:409});
  await changeOrderPlan(pool,id,{action:'undo',actor},now);
  const undone=(await pool.query('select service_expires_on::text,expiry_notification_on::text,recognized_amount from public.payment_orders where id=$1',[id])).rows[0];
  assert.deepEqual(undone,{service_expires_on:'2027-02-22',expiry_notification_on:'2027-02-21',recognized_amount:null});
 }finally{
  try{await closePool();await control.query('drop database '+database);}finally{await control.end();}
 }
});
