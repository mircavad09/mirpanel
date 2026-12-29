// MS-1 (20, 21): the faster report gives the old figures to the kopek. The golden file was written by the code before MS-1 (e65d0b6d).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reportFixture,figures,ranges,catalog} from './ms1-report-data.mjs';
import {createPaymentStore} from '../../mirpanel-admin/payment-store.mjs';

const golden=JSON.parse(readFileSync(new URL('./ms1-report-golden.json',import.meta.url),'utf8'));

test('report: every product, plan, day, month and method equals the old report; the range is read once',{timeout:100000},async()=>{
 const f=await reportFixture();
 try{
  const store=f.store(createPaymentStore);
  for(const [name,query] of Object.entries(ranges)){
   f.seen.length=0;const now=figures(await f.report(store,query)),old=golden[name];
   for(const part of Object.keys(old))assert.deepEqual(now[part],old[part],name+' '+part);
   const database=f.seen.filter(x=>x==='db').length,rest=f.seen.length-database;
   assert(database<=20&&rest<=5,`${name}: ${database} database and ${rest} REST reads`); // the old October needed 117 and 16
  }
  assert(golden.noyabr.total[8]>0&&golden.noyabr.total[7]>0&&golden.noyabr.scope.every(n=>n>0),'the history covers estimates, missing costs, cancellations and waiting orders');
  // The months are not mixed up and nothing is remembered between them.
  assert.notDeepEqual(golden.oktyabr.total,golden.noyabr.total);
  // A refund written later is in the next answer for the closed month at once.
  const before=figures(await f.report(store,ranges.noyabr)),order=(await f.pool.query("select id,round(amount*100)::int cents from public.payment_orders where status='reviewing' and payment_confirmed and fulfillment_cancellation is null and created_at between '2026-11-10' and '2026-11-15' and payment_source='wallet' and id in (select order_id from mirpanel_community.customer_order_deliveries where delivered_at<'2026-11-20') order by id limit 1")).rows[0];
  await f.pool.query("insert into mirpanel_community.community_refunds select (jsonb_populate_record(null::mirpanel_community.community_refunds,jsonb_build_object('order_id',$1::text,'cents',$2::int,'user_id','a','actor_id','owner','request_id',gen_random_uuid(),'reason','Sınaq','created_at',now(),'id',gen_random_uuid()))).*",[order.id,100]);
  const after=figures(await f.report(store,ranges.noyabr)),cents=x=>Math.round(Number(x)*100);
  assert.equal(cents(after.total[5])-cents(before.total[5]),100,'refund');assert.equal(cents(before.total[2])-cents(after.total[2]),100,'sales');
 }finally{await f.close();}
});

test('today: the section and its counters keep their old rules',{timeout:60000},async()=>{
 const now=Date.now(),f=await reportFixture({count:200,from:now-2*864e5,to:now-6e4});
 try{
  const store=f.store(createPaymentStore),report=await f.report(store,{tab:'today',period:'today'});
  // The list walks the long way (every order asked separately); the report must land on the same orders.
  const list=await store.listOrders({tab:'today',period:'today',pageSize:'50',preserveFilters:'true'},catalog.products,f.facts);
  assert.equal(report.statistics.count,list.statistics.count);assert.equal(report.statistics.revenue,list.statistics.revenue);assert.equal(report.statistics.refund,list.statistics.refund);assert.equal(report.reportScope.listedCount,list.pagination.total);
  assert.equal(list.counts.today,list.pagination.total);assert(list.counts.delivery>0);
 }finally{await f.close();}
});
