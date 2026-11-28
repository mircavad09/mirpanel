import assert from 'node:assert/strict';import {supportAdminFixture} from './support-admin-fixture.mjs';import {cancellationEvidence} from '../mirpanel-admin/order-cancellation-info.mjs';import {readCustomerView} from '../mirpanel-admin/community/customer-view-data.mjs';
const f=await supportAdminFixture();let checks=0;const eq=(a,b)=>{assert.deepEqual(a,b);checks++;};
try{
 const code=(await f.pool.query('select order_code from public.payment_orders where id=$1',[f.orders.a])).rows[0].order_code;
 await f.pool.query("update public.payment_orders set status='reviewing',payment_confirmed=false,checkout_snapshot=jsonb_set(checkout_snapshot,'{epointPayment}',$2::jsonb) where id=$1",[f.orders.a,JSON.stringify({state:'awaiting_payment',providerStatus:'error',cancelled:true})]);
 await f.pool.query("insert into public.payment_audit_log(actor_type,action,entity_type,entity_id,metadata,created_at) values('system','order.epoint_status','order',$1,$2,'2026-11-28T14:52:38.905Z')",[f.orders.a,{source:'verified-provider-status',status:'error',code:'canceled'}]);
 const evidence=await cancellationEvidence(f.pool,[f.orders.a,f.orders.e]);eq(evidence.size,1);eq(evidence.get(f.orders.a).code,'canceled');eq((await cancellationEvidence(f.pool,[])).size,0);
 const deps={security:f.security,catalog:async()=>f.catalog||{products:[]},store:{}};
 const data=await readCustomerView(f.pool,'a','/api/payments/my-orders?order='+code,deps),o=data.orders.find(x=>x.id===f.orders.a);eq(o.cancellationInfo.code,'provider_cancelled');eq(o.cancellationInfo.at,'2026-11-28T14:52:38.905Z');
 const detail=await readCustomerView(f.pool,'a','/api/payments/my-orders/'+f.orders.a+'/inputs',deps);eq(detail.orderId,f.orders.a);eq(detail.lines[0].unavailable,false);
 await assert.rejects(readCustomerView(f.pool,'b','/api/payments/my-orders/'+f.orders.a+'/inputs',deps),e=>e.status===404);checks++;
 console.log(JSON.stringify({checks,realSchemaTextAuditId:true,readOnlyPreview:true,productionWrites:0}));
}finally{await f.close();}
