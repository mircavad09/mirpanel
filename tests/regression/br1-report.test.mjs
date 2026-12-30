// BR-1 (C10-C13): the month's report answers in time, waits for nobody outside, and keeps every kopek.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reportFixture,figures,ranges,supplierProducts} from './ms1-report-data.mjs';
import {createPaymentStore} from '../../mirpanel-admin/payment-store.mjs';

const month={count:1500,from:Date.parse('2026-12-01T00:00:00Z'),to:Date.parse('2026-12-30T10:00:00Z')};
const december={dateFrom:'2026-12-01',dateTo:'2026-12-30'};

test('1500 orders, 100 ms on every read and a slow supplier site: under two seconds, three connections at most',{timeout:90000},async()=>{
 const f=await reportFixture({...month,delay:100,databaseDelay:100,live:true});
 try{
  const store=f.store(createPaymentStore);
  for(const run of ['first','second']){
   f.seen.length=0;const from=performance.now(),stages={};
   const report=await f.report(store,december,{...f.facts,onStage:(name,ms)=>{stages[name]=Math.round(ms);}}),ms=performance.now()-from;
   assert(report.statistics.count>1000);
   assert(ms<2000,`${run}: ${Math.round(ms)} ms ${JSON.stringify(stages)}`);
   assert.equal(f.seen.filter(x=>x==='supplier').length,0,'the supplier is not asked while the owner waits');
   assert(f.seen.filter(x=>x==='db').length<=10,'database reads');
   for(const name of ['orders','waiting','refunds','supplierCharges','planCosts','statistics'])assert(name in stages,name);
  }
  assert(f.peak.connections<=3,'connections at once: '+f.peak.connections);
 }finally{await f.close();}
});

test('one read and the former many reads give the same report: stopped plans, renewals, old orders, filters, today',{timeout:110000},async()=>{
 const now=Date.now(),f=await reportFixture({count:700,from:now-75*864e5,to:now-6e4,live:true});
 try{
  const q=(sql,args)=>f.pool.query(sql,args),day=ms=>new Date(ms+4*36e5).toISOString().slice(0,10);
  await q('alter table public.payment_orders add column if not exists plan_stop_snapshot jsonb,add column if not exists plan_stopped_at timestamptz,add column if not exists recognized_amount numeric(14,2)');
  await q("alter table public.payment_orders disable trigger user");
  // Only what the reader uses of the renewal table (subscriptions-migration.sql): some renewals are finished, some are not.
  await q('create table if not exists mirpanel_community.subscription_renewals(order_id uuid,line_index int,expires_on date,base_expires_on date)');
  await q(`with n as (select id,amount,row_number() over(order by order_code) k from public.payment_orders)
   update public.payment_orders o set
    order_code=case when k%5=0 then 'MP-'||lpad(o.order_code,6,'0') else o.order_code end,
    plan_stop_snapshot=case when k%29=0 then '{"used":1,"months":3}'::jsonb when k%31=0 then '{"kind":"netflix_monthly_conversion","index":0,"months":3,"refundCents":120}'::jsonb end,
    plan_stopped_at=case when k%29=0 then o.created_at+interval '2 days' end,recognized_amount=case when k%29=0 then round(n.amount/3,2) end,
    checkout_snapshot=case when k%37=0 then o.checkout_snapshot-'items' when k%41=0 then null
     when k%43=0 then jsonb_set(o.checkout_snapshot,'{items,0}',(o.checkout_snapshot->'items'->0)||'{"renewalKind":"existing","renewalExpiresOn":"2027-02-01","renewalBaseExpiresOn":"2027-01-01"}') else o.checkout_snapshot end
   from n where n.id=o.id`);
  await q(`insert into mirpanel_community.subscription_renewals(order_id,line_index,expires_on,base_expires_on)
   select id,0,case when right(order_code,1)::int%2=0 then date '2027-02-01' end,date '2027-01-01' from public.payment_orders where checkout_snapshot->'items'->0->>'renewalKind'='existing'`);
  const planStopFacts=async ids=>new Map((await q("with facts as (select id,to_jsonb(o)-'checkout_snapshot' j from public.payment_orders o where id=any($1::uuid[])) select id,j->'plan_stop_snapshot' plan_stop_snapshot,j->>'plan_stopped_at' plan_stopped_at,j->>'recognized_amount' recognized_amount from facts where j->>'plan_stopped_at' is not null or j->'plan_stop_snapshot'->>'kind'='netflix_monthly_conversion'",[ids])).rows.map(row=>[row.id,row]));
  const {reportRows,...many}={...f.facts,planStopFacts},store=f.store(createPaymentStore);
  assert.equal(typeof reportRows,'function');
  const method=(await q('select method_id from public.payment_orders limit 1')).rows[0].method_id;
  const cases={month:{dateFrom:day(now-40*864e5),dateTo:day(now-11*864e5)},open:{dateFrom:day(now-20*864e5),dateTo:day(now)},day:{dateFrom:day(now-30*864e5),dateTo:day(now-30*864e5)},
   product:{dateFrom:day(now-40*864e5),dateTo:day(now),productId:'capcut'},duration:{dateFrom:day(now-40*864e5),dateTo:day(now),durationMonths:'3',preserveFilters:'true'},code:{dateFrom:day(now-60*864e5),dateTo:day(now),search:'MP-020'},method:{period:'all',methodId:method},all:{period:'all'},today:{tab:'today',period:'today'}};
  let stopped=0;
  for(const [name,query] of Object.entries(cases)){
   const [one,former]=[await f.report(store,query,{...many,reportRows}),await f.report(store,query,many)];
   assert.deepEqual(one,former,name);assert(one.statistics.count>0,name);
   stopped+=Number(one.statistics.revenue);
  }
  assert(stopped>0);
 }finally{await f.close();}
});

test('a price that only the supplier knows: the saved one is used at once, a new one is asked for behind the answer',{timeout:60000},async()=>{
 const f=await reportFixture({count:60,from:Date.parse('2026-12-01T00:00:00Z'),to:Date.parse('2026-12-20T10:00:00Z'),live:true});
 try{
  const product=supplierProducts[0],plan=product.plans[0],id=plan.supplier.productId;
  const {rows:[order]}=await f.pool.query("select o.id from public.payment_orders o where o.status='reviewing' and o.payment_confirmed and o.fulfillment_cancellation is null and jsonb_array_length(o.checkout_snapshot->'items')=1 and exists(select 1 from mirpanel_community.customer_order_deliveries d where d.order_id=o.id) limit 1");
  await f.pool.query('alter table public.payment_orders disable trigger user');
  await f.pool.query("update public.payment_orders set cost_price_snapshot=null,cost_lines_snapshot=null,quantity=1,checkout_snapshot=jsonb_set(checkout_snapshot,'{items,0}',(checkout_snapshot->'items'->0)||$2) where id=$1",[order.id,JSON.stringify({productId:product.id,sourcePlanKey:plan.id,quantity:1})]);
  const saved=azn=>f.pool.query('insert into mirpanel_community.epinby_catalog_costs values($1,$2) on conflict(supplier_product_id) do update set cost=excluded.cost',[id,JSON.stringify({provider:'epinby',productId:id,amount:azn,azn,currency:'AZN',checkedAt:'2026-12-01T00:00:00.000Z'})]);
  await saved('2.35');
  const store=f.store(createPaymentStore),line=r=>r.costReview.find(x=>x.estimatedCost==='2.35');
  f.seen.length=0;const report=await f.report(store,december),asked=f.seen.indexOf('supplier');
  assert(line(report),'the last checked price');
  await new Promise(r=>setTimeout(r,900));
  assert.equal(f.seen.filter(x=>x==='supplier').length,1,'one group is asked again, not all fourteen; first at '+asked);
 }finally{await f.close();}
});

test('the live line names the stages; the figures file is the old one',()=>{
 const api=readFileSync('mirpanel-admin/payment-api.mjs','utf8');
 assert.match(api,/ORDER_REPORT_TIME',JSON\.stringify\(\{ms:[^}]*stages\}\)/);
 assert.match(readFileSync('mirpanel-admin/server.mjs','utf8'),/reportOrderRows: async filters=>/);
 const golden=JSON.parse(readFileSync('tests/regression/ms1-report-golden.json','utf8'));
 assert.deepEqual(Object.keys(golden),Object.keys(ranges));assert.equal(typeof figures,'function');
});
