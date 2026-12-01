import fs from 'node:fs';import assert from 'node:assert/strict';import crypto from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';import {createShop} from '../mirpanel-admin/shop.mjs';import {createEpinbyOrders} from '../mirpanel-admin/epinby-orders.mjs';import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';import {extractAdminState} from '../mirpanel-admin/core.mjs';import {pubgGroups} from './pubg-package-split.mjs';
process.env.MIRPANEL_CART_V2_TEST='1';const f=await shopFixture(),{pool,db,catalog,id,rpc}=f;
const config={encryptionKey:crypto.randomBytes(32).toString('base64'),tokenSecret:crypto.randomBytes(32).toString('base64')},security=createPaymentSecurity(config);
const products=extractAdminState(fs.readFileSync('app.js','utf8')).products.filter(p=>pubgGroups.some(g=>g.id===p.id));
// Sale activation and prices exist ONLY in this disposable local fixture.
for(const p of products){for(const plan of p.plans){plan.active=true;plan.price=5;}catalog.products.push(p);}
const all=products.flatMap(p=>p.plans),orders=new Map(),seen=[];let mode='ok';
const transport=async r=>{
 if(r.path.endsWith('/getMe'))return {success:true,data:{balance:'1000',currency:'USD'}};
 if(r.path.endsWith('/products'))return {success:true,data:all.map(p=>({id:p.supplier.productId,name:p.label,game_id:4,category_id:32,type:'TOPUP',fields:p.supplier.fields,price:'1',currency:'USD',stock_status:mode==='stock'?'OUT_OF_STOCK':'INFINITE',supports_player_validation:true})),meta:{current_page:1,last_page:1}};
 if(r.path.endsWith('/validate-player')){if(mode==='invalid')throw Object.assign(Error('Synthetic invalid ID'),{supplierStatus:404,supplierCode:'PLAYER_NOT_FOUND'});return {success:true,data:{nickname_verified:true,player_name:'Synthetic player'}};}
 if(r.path.endsWith('/order')){assert.equal(r.body.player_id,'000123');assert.equal(r.body.qty,1);assert.equal(r.body.server_id,undefined);assert.equal(r.body.password,undefined);assert.equal(r.idempotencyHeader,'X-Idempotency-Key');assert(!orders.has(r.reference));seen.push(r.body.product_id);const data={order_id:8000+seen.length,client_order_id:r.reference,product_id:r.body.product_id,status:'COMPLETED',price:'1',currency:'USD',qty:1};orders.set(r.reference,data);if(mode==='lost')throw Error('Synthetic lost reply');return {success:true,data};}
 if(r.path.endsWith('/orders'))return {success:true,data:[...orders.values()]};
 if(/\/order\/\d+$/.test(r.path))return {success:true,data:[...orders.values()].find(x=>String(x.order_id)===r.path.split('/').at(-1))};
 throw Error('Unexpected isolated endpoint');
};
const worker=()=>createEpinbyOrders({pool:async()=>pool,security,loadCatalog:async()=>catalog,callbackUrl:'https://synthetic.invalid/callback',transport});
const tick=async(n=1)=>{for(let i=0;i<n;i++){await pool.query('update epinby_order_units set next_at=now()');await worker().drain();}};
try{
 for(const file of ['product-sales-delivery.sql','product-sales-baselines.sql'])await db.exec(db.read('mirpanel-admin/community/'+file));
 for(const file of ['202611090901_api_integrations','202611090902_api_integration_drafts','202611090903_epinby_connection','202611110002_epinby_execution','202611160020_epinby_finance','202611090911_fulfillment_cancellation'])await db.exec(db.read('supabase/migrations/'+file+'.sql'));
 await pool.query("update epinby_connection set api_key_cipher=$1,webhook_secret_cipher=$2,last_status='confirmed',currency='USD'",[security.encryptSecret('synthetic'),security.encryptSecret('synthetic')]);await pool.query("insert into wallet_accounts(user_id,cents) values('a',100000)");
 const shop=createShop({context:async req=>({pool,user:req.user}),catalog:async()=>catalog,snapshot:()=>rpc('inventory_snapshot'),store:f.store,config,epinbyTransport:transport});await worker().synchronize(pool);
 for(const p of products)for(let index=0;index<p.plans.length;index++){
  const plan=p.plans[index],items=[{productId:p.id,planIndex:index,quantity:1,details:{player_id:'000123'}}];mode='invalid';await assert.rejects(worker().preflight(pool,p,plan,1,items[0].details,index));mode='ok';
  const q=await shop.quote({user:'a'},items,'a'.repeat(64)),payload={mode:'wallet',items:items.map((x,i)=>({...x,termsVersion:q.items[i].termsVersion})),requestId:id(),consentAccepted:true};const order=await shop.checkout({user:'a'},'a'.repeat(64),payload);await shop.checkout({user:'a'},'a'.repeat(64),payload);
  mode=plan.id==='epinby_888'?'lost':'ok';await Promise.all([worker().drain(),worker().drain()]);mode='ok';await tick(4);
  assert.equal(seen.filter(s=>s===plan.supplier.productId).length,1);assert.equal((await pool.query('select count(*)::int n from customer_order_deliveries where order_id=$1',[order.orderId])).rows[0].n,1);
 }
 assert.equal(seen.length,15);
 // An already-paid old UC order keeps its captured supplier contract even
 // after the plan moves out of that product. It is never converted to a new order.
 const old={id:'pubg_mobile',title:'Synthetic old UC container',active:true,plans:[structuredClone(products[0].plans[1])]};catalog.products.push(old);await worker().synchronize(pool);
 const oldItems=[{productId:old.id,planIndex:0,quantity:1,details:{player_id:'000123'}}],q=await shop.quote({user:'a'},oldItems,'a'.repeat(64));
 const historical=await shop.checkout({user:'a'},'a'.repeat(64),{mode:'wallet',items:oldItems.map((x,i)=>({...x,termsVersion:q.items[i].termsVersion})),requestId:id(),consentAccepted:true});
 old.plans=[];await worker().synchronize(pool);await tick(5);
 assert.equal(seen.length,16);assert.equal((await pool.query('select count(*)::int n from customer_order_deliveries where order_id=$1',[historical.orderId])).rows[0].n,1);await tick(2);assert.equal(seen.length,16);
 console.log(JSON.stringify({skuFlows:15,requiredPlayerIdPreserved:true,wrongIdBlocked:true,onePurchaseAndDeliveryPerSku:true,parallelAndCheckoutReplay:true,lostResponseRestartRecovery:true,oldPaidOrderSurvivesMove:true,realProviderPurchases:0}));
}finally{await f.close();}
