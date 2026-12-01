import {createShop} from '../mirpanel-admin/shop.mjs';
import assert from 'node:assert/strict';import crypto from 'node:crypto';import {shopFixture} from './shop-test-fixture.mjs';import {adminDelivery} from '../mirpanel-admin/community/order-delivery.mjs';import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';import {customerSubscriptions,subscriptionReminderEntries} from '../mirpanel-admin/community/subscriptions.mjs';import {summarize} from '../mirpanel-admin/community/public/account-subscriptions.js';import {bakuDate,shiftCalendarDays} from '../mirpanel-admin/payment-order-lifecycle.mjs';
process.env.MIRPANEL_CART_V2_TEST='1';const f=await shopFixture(),{pool,shop,id}=f,today=bakuDate(),day=n=>shiftCalendarDays(today,n),owner='a'.repeat(64),security=createPaymentSecurity({encryptionKey:crypto.randomBytes(32).toString('base64'),tokenSecret:crypto.randomBytes(32).toString('base64')});let checks=0;const eq=(a,b)=>{assert.deepEqual(a,b);checks++;};
try{await f.db.exec(f.db.read('mirpanel-admin/community/subscriptions-migration.sql'));await pool.query("insert into wallet_accounts(user_id,cents) values('a',100000)");
 const p=f.catalog.products.find(p=>p.id==='ordinary');p.plans.push({id:'week',label:'7 gün',durationDays:7,price:1.12});
 async function make(product='ordinary',planIndex=0,expires=null){const q=await shop.quote({user:'a'},[{productId:product,planIndex,quantity:1}],owner),g=await shop.checkout({user:'a'},owner,{items:q.items.map(x=>({productId:x.productId,planIndex,quantity:1,termsVersion:x.termsVersion})),mode:'wallet',requestId:id(),consentAccepted:true});const d=await adminDelivery(pool,security,'synthetic',g.orderId,{requestId:id(),line:0,quantity:1,message:'Synthetic service'});if(expires)await pool.query('update public.payment_orders set service_expires_on=$2 where id=$1',[g.orderId,expires]);return g;}
 const week=await make('ordinary',1);await pool.query("update customer_order_deliveries set delivered_at=($2||'T12:00:00+04:00')::timestamptz where order_id=$1",[week.orderId,day(-8)]);
 const month=await make('ordinary',0,day(20)),endsToday=await make('ordinary',0,today),unknown=await make('ordinary');await pool.query("update public.payment_orders set duration_months=null,checkout_snapshot=jsonb_set(checkout_snapshot,'{items,0}',(checkout_snapshot->'items'->0)-'durationMonths'-'durationDays'||'{\"planName\":\"Tarixi müddət məlum deyil\"}'::jsonb) where id=$1",[unknown.orderId]);
 const closed=await make('unlimited',0,day(-1));f.catalog.products.find(p=>p.id==='unlimited').active=false;p.plans[1].active=false;
 const read=()=>customerSubscriptions(pool,'a',async()=>f.catalog,async()=>f.rpc('inventory_snapshot'));
 let data=await read(),weekly=data.subscriptions.find(x=>x.orderCode===week.orderCode);eq(data.subscriptions.length,5);eq(weekly.expired,true);eq(weekly.days,0);eq(weekly.expiresOn,day(-1));assert(weekly.renewUrl);checks++;
 eq(data.subscriptions.find(x=>x.orderCode===closed.orderCode).renewUrl,null);eq(data.subscriptions.find(x=>x.orderCode===unknown.orderCode).expiresOn,null);eq(data.subscriptions.find(x=>x.orderCode===endsToday.orderCode).expired,false);eq(summarize(data.subscriptions).active,2);eq(data.subscriptions.slice(-2).every(x=>x.expired),true);
 p.plans[0].durationDays=99;p.plans[0].months=99;eq((await read()).subscriptions.find(x=>x.orderCode===month.orderCode).expiresOn,day(20));
 eq((await customerSubscriptions(pool,'b',async()=>f.catalog,async()=>f.rpc('inventory_snapshot'))).subscriptions.length,0);
 // Renewed purchases appear separately, without replacing the old dates/label.
 const next=await make('ordinary',0,day(30));await pool.query("insert into subscription_renewals(checkout_id,source_id,user_id,line_index,base_expires_on,period_unit,period_count,order_id,expires_on) values($1,$2,'a',0,$3,'days',7,$4,$5)",[next.id,weekly.id,weekly.expiresOn,next.orderId,day(30)]);
 data=await read();eq(data.subscriptions.some(x=>x.orderCode===next.orderCode),true);weekly=data.subscriptions.find(x=>x.orderCode===week.orderCode);eq(weekly.expiresOn,day(-1));eq(weekly.plan,'7 gün');eq(weekly.renewalStatus,'renewed');eq((await subscriptionReminderEntries(pool,['a'])).find(x=>x.id===weekly.id).expiresOn,day(30));
 // Regression: the HTTP reader previously reloaded catalog outside the guarded history read.
 const unavailable=async()=>{throw Error('synthetic catalog outage');};
 const broken=createShop({context:async req=>({pool,user:req.user}),catalog:unavailable,snapshot:unavailable,store:f.store,config:{}});
 const degraded=await broken.subscriptions({user:'a'});eq(degraded.subscriptions.length,data.subscriptions.length);
 eq(degraded.subscriptions.map(x=>[x.id,x.expiresOn]),data.subscriptions.map(x=>[x.id,x.expiresOn]));
 eq(degraded.subscriptions.every(x=>x.options.length===0&&x.renewUrl===null),true);
 for(const [catalogRead,stockRead] of [[unavailable,()=>f.rpc('inventory_snapshot')],[async()=>f.catalog,unavailable]]){
  const r=await customerSubscriptions(pool,'a',catalogRead,stockRead);
  eq(r.subscriptions.map(x=>[x.id,x.expiresOn]),data.subscriptions.map(x=>[x.id,x.expiresOn]));eq(r.subscriptions.every(x=>x.options.length===0),true);
 }
 const priceFailure={query:(sql,args)=>/select product_id,plan_key,plan_signature,cents/.test(sql)?Promise.reject(Error('synthetic pricing outage')):pool.query(sql,args)};
 const priceRows=await customerSubscriptions(priceFailure,'a',async()=>f.catalog,()=>f.rpc('inventory_snapshot'));
 eq(priceRows.subscriptions.length,data.subscriptions.length);eq(priceRows.subscriptions.every(x=>x.options.length===0&&x.renewalCents===null),true);
 let catalogReads=0;
 const once=createShop({context:async req=>({pool,user:req.user}),catalog:async()=>{if(++catalogReads>1)throw Error('second catalog read');return f.catalog;},snapshot:()=>f.rpc('inventory_snapshot'),store:f.store,config:{}});
 eq((await once.subscriptions({user:'a'})).subscriptions.length,data.subscriptions.length);eq(catalogReads,1);
 const {subscriptionSources}=await import('../mirpanel-admin/community/subscriptions.mjs');
 const before=Date.now(),sources=await subscriptionSources(()=>new Promise(()=>{}),unavailable,25);
 eq(sources,{data:null,stock:null});assert(Date.now()-before<500);checks++;
 await assert.rejects(broken.subscriptions({}),e=>e.status===401);checks++;
 console.log(JSON.stringify({checks,expiredHistory:true,sevenDays:true,month:true,today:true,unknown:true,retiredProduct:true,immutableHistory:true,remindersUnchanged:true,otherUserExcluded:true,realOperations:0}));
}finally{await f.close();}
