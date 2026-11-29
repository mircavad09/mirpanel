import assert from 'node:assert/strict';import {supportAdminFixture} from './support-admin-fixture.mjs';import {readOrderRefundEvidence,orderRefundView} from '../mirpanel-admin/order-refund-view.mjs';import {readCustomerView} from '../mirpanel-admin/community/customer-view-data.mjs';
const f=await supportAdminFixture();let checks=0;const eq=(a,b)=>{assert.deepEqual(a,b);checks++;};
try{
 const snapshotBefore=(await f.pool.query('select id,status,amount,payment_confirmed,checkout_snapshot from public.payment_orders order by id')).rows;
 const ledgerBefore=(await f.pool.query('select * from wallet_ledger order by id')).rows;
 const evidence=await readOrderRefundEvidence(f.pool,'a',[f.orders.a,f.orders.e]);eq(evidence.size,1);eq(evidence.get(f.orders.a).walletRefundCents,0);eq((await readOrderRefundEvidence(f.pool,'b',[f.orders.a])).size,0);
 const unpaid={payment_source:'epoint',payment_confirmed:false,checkout_snapshot:{epointPayment:{}}},paid={...unpaid,payment_confirmed:true},e={walletRefundCents:0,paidAt:null,providerStatus:'error'};
 eq(orderRefundView(unpaid,e).state,'not_created_unconfirmed');eq(orderRefundView(paid,e).state,'not_recorded');eq(orderRefundView(unpaid,{...e,providerStatus:'returned'}).state,'provider_review');eq(orderRefundView({...unpaid,checkout_snapshot:{epointPayment:{attemptAbandoned:true}}},{...e,providerStatus:'new'}).state,'unresolved');
 eq(orderRefundView(paid,{...e,walletRefundCents:549,walletRefundedAt:'2026-11-28T15:00:00Z'}),{state:'wallet_refunded',destination:'mirpanel',cents:549,at:'2026-11-28T15:00:00Z',message:'Məbləğ MirPanel balansınıza qaytarılıb'});
 eq(orderRefundView(paid,{...e,providerRecordedRefundCents:549}).destination,'provider');eq(orderRefundView({...paid,fulfillment_cancellation:{refundStatus:'card_pending'}},e).state,'bank_pending');eq(orderRefundView(unpaid).state,'unknown');
 await Promise.all(Array.from({length:8},()=>readOrderRefundEvidence(f.pool,'a',[f.orders.a])));eq((await f.pool.query('select id,status,amount,payment_confirmed,checkout_snapshot from public.payment_orders order by id')).rows,snapshotBefore);eq((await f.pool.query('select * from wallet_ledger order by id')).rows,ledgerBefore);
 await f.pool.query('alter table public.payment_orders drop constraint payment_orders_payment_source_check');
 await f.pool.query("update public.payment_orders set payment_source='epoint',status='reviewing',payment_confirmed=false,checkout_snapshot=jsonb_set(checkout_snapshot,'{epointPayment}',$2::jsonb) where id=$1",[f.orders.a,JSON.stringify({providerStatus:'error',cancelled:true,state:'awaiting_payment'})]);
 const preview=await readCustomerView(f.pool,'a','/api/payments/my-orders',{security:f.security,catalog:async()=>({products:[]}),store:{}});eq(preview.orders.find(o=>o.id===f.orders.a).refund.state,'not_created_unconfirmed');
 // Synthetic refund fact for evidence-only verification; no real refund call.
 await f.pool.query("insert into wallet_accounts(user_id,cents) values('a',549) on conflict(user_id) do update set cents=549");
 await f.pool.query("insert into wallet_ledger(actor_id,user_id,request_id,kind,cents,before_cents,after_cents,reason) values('a','a',$1,'purchase_refund',549,0,549,'Synthetic evidence only')",[f.orders.a]);
 const r=await readOrderRefundEvidence(f.pool,'a',[f.orders.a]);eq(r.get(f.orders.a).walletRefundCents,549);eq(!!r.get(f.orders.a).walletRefundedAt,true);
 const pg=await f.pool.query("select to_regclass('mirpanel_community.topup_finance_facts') t");if(!pg.rows[0].t)await f.pool.query("create table mirpanel_community.topup_finance_facts(source text,operation_id uuid,kind text,cents bigint,occurred_at timestamptz)");
 await f.pool.query("insert into mirpanel_community.topup_finance_facts values('epoint',$1,'refund',200,now())",[f.orders.a]);eq((await readOrderRefundEvidence(f.pool,'a',[f.orders.a])).get(f.orders.a).providerRecordedRefundCents,200);
 console.log(JSON.stringify({checks,ownerScoped:true,parallelReadsNoMoneyWrites:true,noRefundForUnconfirmedPayment:true,bankAndWalletSeparate:true,productionWrites:0}));
}finally{await f.close();}
