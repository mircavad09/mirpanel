import assert from 'node:assert/strict';import crypto from 'node:crypto';import {shopFixture} from './shop-test-fixture.mjs';import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';import {adminUnifiedDelivery} from '../mirpanel-admin/community/order-delivery.mjs';import {orderProcurementCost} from '../mirpanel-admin/order-procurement-cost.mjs';import {readEpinbyOrderCosts} from '../mirpanel-admin/epinby-finance.mjs';import {finance,summarize} from '../mirpanel-admin/admin-topup-report.mjs';
process.env.MIRPANEL_CART_V2_TEST='1';const f=await shopFixture(),{pool,shop,id}=f,owner='a'.repeat(64),sec=createPaymentSecurity({encryptionKey:crypto.randomBytes(32).toString('base64'),tokenSecret:crypto.randomBytes(32).toString('base64')});let checks=0;const eq=(a,b)=>{assert.deepEqual(a,b);checks++;};
try{
 await f.db.exec(f.db.read('supabase/migrations/202611090911_fulfillment_cancellation.sql'));
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',100000)");
 async function make(){const q=await shop.quote({user:'a'},[{productId:'ordinary',planIndex:0,quantity:1}],owner),o=await shop.checkout({user:'a'},owner,{items:[{productId:'ordinary',planIndex:0,quantity:1,termsVersion:q.items[0].termsVersion}],mode:'wallet',requestId:id(),consentAccepted:true});await adminUnifiedDelivery(pool,sec,'test-admin',o.orderId,{requestId:id(),line:0,quantity:1,mode:'service',provided:true});return o.orderId;}
 const order=await make(),other=await make(),before=(await pool.query('select cents from wallet_accounts where user_id=$1',['a'])).rows[0].cents;
 const d=(await orderProcurementCost(pool,order,'test-admin')).deliveries[0];assert(d);checks++;
 const input={requestId:id(),deliveryId:d.id,expectedRevision:d.revision,reference:'synthetic-voucher-1',cost:{confirmed:true,purchaseSource:'other',amount:'9.0033',currency:'USD',exchangeRate:'1.70',purchasedAt:'2026-11-30T08:27:10Z',note:'Synthetic only'}};
 await Promise.all([orderProcurementCost(pool,order,'test-admin',input),orderProcurementCost(pool,order,'test-admin',input)]);eq((await pool.query("select count(*)::int n from public.payment_audit_log where entity_id=$1 and action='order.procurement_cost_saved'",[order])).rows[0].n,1);
 const saved=(await orderProcurementCost(pool,order,'test-admin')).deliveries[0];eq(saved.cost_evidence.azn,'15.30561');eq(saved.cost_evidence.reference,input.reference);
 await assert.rejects(orderProcurementCost(pool,order,'test-admin',{...input,cost:{...input.cost,amount:'10'}}),e=>e.status===409);checks++;
 await assert.rejects(orderProcurementCost(pool,order,'test-admin',{...input,requestId:id()}),e=>e.status===409);checks++;
 const d2=(await orderProcurementCost(pool,other,'test-admin')).deliveries[0];await assert.rejects(orderProcurementCost(pool,other,'test-admin',{...input,requestId:id(),deliveryId:d2.id,expectedRevision:d2.revision}),e=>e.status===409);checks++;
 const evidence=await readEpinbyOrderCosts(pool,[order]);eq(evidence.get(order).get(0)[0].supplier_charge.azn,'15.30561');eq((await pool.query('select cents from wallet_accounts where user_id=$1',['a'])).rows[0].cents,before);
 const base={source:'epoint',purpose:'purchase',gross_cents:1000,payment_confirmed:true,settled_at:'2026-11-30T00:00:00Z',provider_transaction:'t',basis_points:300};
 for(const refund of [0,300,1000]){const row=finance({...base,refund_cents:refund});eq(row.net_cents,1000-refund-30);const r=summarize([row]);eq(r.calculatedGrossCents,1000);eq(r.refundCents,refund);}
 const summary=summarize([finance(base),finance({...base,id:'other',basis_points:null,provider_observed_status:'returned'})]);eq(summary.grossCents,2000);eq(summary.calculatedGrossCents,1000);eq(summary.uncalculatedGrossCents,1000);eq(summary.unquantifiedReturnCount,1);eq(summary.refundCents,0);eq(summary.unquantifiedReturnGrossCents,1000);
 const own=await make();await pool.query("update public.payment_orders set cost_price_snapshot=3.84,cost_source='approval_snapshot' where id=$1",[own]);
 const initial=(await orderProcurementCost(pool,own,'test-admin')).deliveries[0];eq(initial.title,'Synthetic ordinary');eq(initial.currentCost.amount,'3.84');eq(initial.epinby,false);
 const correction={requestId:id(),deliveryId:initial.id,expectedRevision:initial.revision,cost:{confirmed:true,purchaseSource:'manual',amount:'3.50',currency:'AZN',note:'Confirmed admin correction'}};
 await assert.rejects(orderProcurementCost(pool,own,'test-admin',{...correction,cost:{...correction.cost,note:''}}),{status:400});checks++;
 await Promise.all([orderProcurementCost(pool,own,'test-admin',correction),orderProcurementCost(pool,own,'test-admin',correction)]);
 const corrected=(await orderProcurementCost(pool,own,'test-admin')).deliveries[0];eq(corrected.currentCost.amount,'3.50');eq(corrected.currentCost.exchangeRate,'1');eq(corrected.currentCost.purchasedAt,null);
 const log=(await pool.query("select metadata from public.payment_audit_log where entity_id=$1 and action='order.procurement_cost_saved'",[own])).rows;eq(log.length,1);eq(log[0].metadata.previousEffectiveCost.amount,'3.84');eq(log[0].metadata.reason,correction.cost.note);
 eq((await pool.query('select cost_price_snapshot from public.payment_orders where id=$1',[own])).rows[0].cost_price_snapshot,'3.84');

 // Multiple deliveries: correction must preserve the other unit's snapshot.
 const mq=await shop.quote({user:'a'},[{productId:'ordinary',planIndex:0,quantity:2}],owner),mg=await shop.checkout({user:'a'},owner,{items:[{productId:'ordinary',planIndex:0,quantity:2,termsVersion:mq.items[0].termsVersion}],mode:'wallet',requestId:id(),consentAccepted:true});
 await pool.query("update public.payment_orders set cost_price_snapshot=4,cost_source='approval_snapshot' where id=$1",[mg.orderId]);
 for(let i=0;i<2;i++)await adminUnifiedDelivery(pool,sec,'test-admin',mg.orderId,{requestId:id(),line:0,quantity:1,mode:'service',provided:true});
 const md=(await orderProcurementCost(pool,mg.orderId,'test-admin')).deliveries;eq(md.length,2);eq(md.map(x=>x.currentCost.amount),['2','2']);
 await orderProcurementCost(pool,mg.orderId,'test-admin',{requestId:id(),deliveryId:md[0].id,expectedRevision:md[0].revision,cost:{confirmed:true,purchaseSource:'manual',amount:'3',currency:'AZN',note:'One unit corrected'}});
 const me=await readEpinbyOrderCosts(pool,[mg.orderId]),mo=(await pool.query('select * from public.payment_orders where id=$1',[mg.orderId])).rows[0],{reportOrderFinance}=await import('../mirpanel-admin/payment-order-report.mjs');eq(reportOrderFinance({...mo,cart_items:mo.checkout_snapshot.items},0,me.get(mg.orderId)).cost_price_snapshot,'5.00');
 // Automatic supplier evidence remains immutable and is counted once after override.
 for(const m of ['202611090901_api_integrations','202611090902_api_integration_drafts','202611090903_epinby_connection','202611110002_epinby_execution','202611160020_epinby_finance'])await f.db.exec(f.db.read('supabase/migrations/'+m+'.sql'));
 const auto=await make(),ad=(await orderProcurementCost(pool,auto,'test-admin')).deliveries[0],supplier='e91bb000-0000-4000-8000-000000000001',dispatch=id(),charge={amount:'1',currency:'USD',exchangeRate:'1.70',azn:'1.70',source:'supplier_charge'};
 await pool.query("insert into api_suppliers(id,name,base_url,key_cipher,test_path) values($1,'Synthetic','https://epinby.com','synthetic','/api/v1/getMe')",[supplier]);await pool.query("insert into api_dispatches(id,order_id,line_index,supplier_id,settings,state) values($1,$2,0,$3,$4,'delivered')",[dispatch,auto,supplier,{provider:'epinby',productId:90001}]);await pool.query("insert into epinby_order_units(id,dispatch_id,unit_index,body_cipher,state,external_id,supplier_charge) values($1,$2,0,'synthetic','delivered','synthetic-1',$3)",[ad.id,dispatch,charge]);
 const av=(await orderProcurementCost(pool,auto,'test-admin')).deliveries[0];eq(av.epinby,true);eq(av.currentCost.azn,'1.70');
 await orderProcurementCost(pool,auto,'test-admin',{requestId:id(),deliveryId:ad.id,expectedRevision:av.revision,cost:{confirmed:true,purchaseSource:'epinby_auto',amount:'1.1',currency:'USD',exchangeRate:'1.70',purchasedAt:'2026-11-30T08:27:10Z',note:'Corrected documented charge'}});
 const ae=await readEpinbyOrderCosts(pool,[auto]);eq(ae.get(auto).get(0).filter(x=>x.state==='delivered').length,1);eq((await pool.query('select supplier_charge from epinby_order_units where id=$1',[ad.id])).rows[0].supplier_charge,charge);eq((await orderProcurementCost(pool,auto,'test-admin')).deliveries[0].epinby,true);

 // A skipped Epinby dispatch with no execution unit still identifies its line.
 // It does not prove a price: only explicit documented manual cost can fill it.
 const stopped=await make();await pool.query("insert into api_dispatches(id,order_id,line_index,supplier_id,settings,state) values($1,$2,0,$3,$4,'skipped')",[id(),stopped,supplier,{provider:'epinby',productId:3439}]);
 const sd=(await orderProcurementCost(pool,stopped,'test-admin')).deliveries[0];eq(sd.epinby,true);eq(sd.currentCost,null);
 await assert.rejects(orderProcurementCost(pool,stopped,'test-admin',{requestId:id(),deliveryId:sd.id,expectedRevision:sd.revision,cost:{confirmed:true,purchaseSource:'epinby_auto',amount:'22.5335',currency:'USD',exchangeRate:'1.70',purchasedAt:'2026-11-30T15:16:05Z',note:'No automatic purchase proof'}}),e=>e.status===400);checks++;
 const recovery={requestId:id(),deliveryId:sd.id,expectedRevision:sd.revision,reference:'synthetic-134038',cost:{confirmed:true,purchaseSource:'epinby_manual',amount:'22.5335',currency:'USD',exchangeRate:'1.70',purchasedAt:'2026-11-30T15:16:05Z',note:'Owner confirmed 1800 UC purchase; synthetic provider evidence'}};
 await Promise.all([orderProcurementCost(pool,stopped,'test-admin',recovery),orderProcurementCost(pool,stopped,'test-admin',recovery)]);
 const restored=(await orderProcurementCost(pool,stopped,'test-admin')).deliveries[0];eq(restored.cost_evidence.azn,'38.30695');eq(restored.cost_evidence.reference,'synthetic-134038');
 eq((await pool.query("select count(*)::int n from public.payment_audit_log where entity_id=$1 and action='order.procurement_cost_saved'",[stopped])).rows[0].n,1);
 eq((await pool.query('select count(*)::int n from customer_order_deliveries where order_id=$1',[stopped])).rows[0].n,1);
 eq((await pool.query('select count(*)::int n from epinby_order_units u join api_dispatches d on d.id=u.dispatch_id where d.order_id=$1',[stopped])).rows[0].n,0);
 eq((await pool.query('select state from api_dispatches where order_id=$1',[stopped])).rows[0].state,'skipped');

 await pool.query('alter table public.payment_orders add column if not exists cost_lines_snapshot jsonb');
 const mixedQ=await shop.quote({user:'a'},[{productId:'ordinary',planIndex:0,quantity:1},{productId:'unlimited',planIndex:0,quantity:1}],owner),mixed=await shop.checkout({user:'a'},owner,{items:mixedQ.items.map(x=>({productId:x.productId,planIndex:0,quantity:1,termsVersion:x.termsVersion})),mode:'wallet',requestId:id(),consentAccepted:true});
 await pool.query("update public.payment_orders set cost_lines_snapshot=$2,cost_price_snapshot=3.50,cost_source='approval_snapshot' where id=$1",[mixed.orderId,JSON.stringify([{unitCost:'1.20',quantity:1,source:'approval_snapshot'},{unitCost:'2.30',quantity:1,source:'approval_snapshot'}])]);
 for(let i=0;i<2;i++)await adminUnifiedDelivery(pool,sec,'test-admin',mixed.orderId,{requestId:id(),line:i,quantity:1,mode:'service',provided:true});
 const mixedD=(await orderProcurementCost(pool,mixed.orderId,'test-admin')).deliveries;eq(new Set(mixedD.map(d=>d.title)).size,2);eq(mixedD.map(d=>d.currentCost.amount),['1.20','2.30']);
 await orderProcurementCost(pool,mixed.orderId,'test-admin',{requestId:id(),deliveryId:mixedD[0].id,expectedRevision:mixedD[0].revision,cost:{confirmed:true,purchaseSource:'manual',amount:'1.30',currency:'AZN',note:'One product corrected'}});
 const mixedE=await readEpinbyOrderCosts(pool,[mixed.orderId]),mixedO=(await pool.query('select * from public.payment_orders where id=$1',[mixed.orderId])).rows[0];eq(reportOrderFinance({...mixedO,cart_items:mixedO.checkout_snapshot.items},0,mixedE.get(mixed.orderId)).cost_price_snapshot,'3.60');
 console.log(JSON.stringify({checks,costReplayAndParallel:true,duplicatePurchaseBlocked:true,walletUnchanged:true,partialAndFullRefunds:true,unknownRefundNotInvented:true,productionWrites:0}));
}finally{await f.close();}
