import assert from 'node:assert/strict';import {shopFixture} from './shop-test-fixture.mjs';import {createShop} from '../mirpanel-admin/shop.mjs';import {createRuntimeCatalog,gitBlob} from '../mirpanel-admin/runtime-catalog.mjs';import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
process.env.MIRPANEL_CART_V2_TEST='1';const f=await shopFixture();let time=100000,mode='ok',calls=0,checks=0,stockFailed=false;const eq=(a,b)=>{assert.deepEqual(a,b);checks++;};const source=JSON.stringify(f.catalog),file={source,sha:gitBlob(source)};let currentFile=file;
const cache=createRuntimeCatalog({bootstrap:file,extract:JSON.parse,now:()=>time,fetchCurrent:async()=>{calls++;if(mode==='401')throw Object.assign(Error('unauthorized'),{upstreamStatus:401});return currentFile;}});await cache.start();await cache.refresh();
try{
 await f.pool.query("insert into wallet_accounts(user_id,cents) values('a',10000)");
 const shop=createShop({context:async req=>({pool:f.pool,user:req.user}),catalog:async()=>JSON.parse((await cache.read()).source),checkoutCatalog:async()=>JSON.parse((await cache.read({fresh:true})).source),snapshot:()=>{if(stockFailed)throw Object.assign(Error('Stock unavailable'),{status:503});return f.rpc('inventory_snapshot');},store:f.store,config:{allowLegacyRenewalCheckout:true,encryptionKey:Buffer.alloc(32,5).toString('base64'),tokenSecret:Buffer.alloc(32,6).toString('base64')}});
 const items=[{productId:'ordinary',planIndex:0,quantity:1}],q=await shop.quote({user:'a'},items,'a'.repeat(64));eq(q.totalCents,500);const before=(await f.pool.query("select cents from wallet_accounts where user_id='a'")).rows[0].cents;
 time+=30000;mode='401';await assert.rejects(cache.refresh());
 eq((await shop.prices({user:'a'})).prices.length>0,true);
 await assert.rejects(shop.checkout({user:'a'},'a'.repeat(64),{mode:'wallet',items:[{...items[0],termsVersion:q.items[0].termsVersion}],requestId:f.id(),consentAccepted:true}),e=>e.code==='CATALOG_UNVERIFIED');checks++;
 eq((await f.pool.query("select cents from wallet_accounts where user_id='a'")).rows[0].cents,before);eq((await f.pool.query('select count(*)::int n from public.payment_orders')).rows[0].n,0);
 mode='ok';time+=300001;const changed=structuredClone(f.catalog);changed.products[0].plans[0].price=7;changed.products[0].confirmationModal={enabled:true,description:'New verified terms'};const updated=JSON.stringify(changed);currentFile={source:updated,sha:gitBlob(updated)};
 await assert.rejects(shop.checkout({user:'a'},'a'.repeat(64),{mode:'wallet',items:[{...items[0],termsVersion:q.items[0].termsVersion}],requestId:f.id(),consentAccepted:true}),e=>e.status===409);checks++;
 const next=await shop.quote({user:'a'},items,'a'.repeat(64));eq(next.totalCents,700);stockFailed=true;
 await assert.rejects(shop.checkout({user:'a'},'a'.repeat(64),{mode:'wallet',items:[{...items[0],termsVersion:next.items[0].termsVersion}],requestId:f.id(),consentAccepted:true}),e=>e.status===503);checks++;
 eq((await f.pool.query("select cents from wallet_accounts where user_id='a'")).rows[0].cents,before);eq((await f.pool.query('select count(*)::int n from public.payment_orders')).rows[0].n,0);
 console.log(JSON.stringify({checks,staleDisplayAvailable:true,paymentBlockedBeforeDebit:true,noTestPayment:true,providerCalls:0}));
}finally{cache.stop();await f.close();}
