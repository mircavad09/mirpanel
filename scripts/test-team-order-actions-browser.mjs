import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {shopFixture} from './shop-test-fixture.mjs';
import {createTeamStore} from '../mirpanel-admin/team/team-store.mjs';
import {createSellerFinance} from '../mirpanel-admin/team/seller-finance.mjs';
import {createTeamV2} from '../mirpanel-admin/team/team-v2.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {signature} from '../mirpanel-admin/employee-security.mjs';
import {adminUnifiedDelivery} from '../mirpanel-admin/community/order-delivery.mjs';
import {saveProductMessage} from '../mirpanel-admin/community/ready-stock-product-messages.mjs';

process.env.MIRPANEL_CART_V2_TEST='1';
const config={encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')};
const f=await shopFixture({paymentConfig:config}),{pool,db,shop,catalog,id}=f,security=createPaymentSecurity(config),getPool=async()=>pool;
const actors={},orders=[],requests=[],message='Synthetic delivery instructions',accounts={email:'test@example.com',password:'Test-Pass-123'};
const actions=createTeamV2(getPool,{security});
const finance=createSellerFinance({getPool,loadCatalog:async()=>catalog,security,secret:config.tokenSecret,
 fetchRates:async()=>Response.json({result:'success',base_code:'USD',rates:{INR:80,PKR:280}})});
const files=new Set(['admin.css','admin-live-list.js','payment-admin.js','unified-delivery-admin.js','team-i18n.js','team-shell.js','team-v2.js','team-v2.css','team-seller-finance.js','team-seller-finance.css']);
const emit=(res,data,status=200)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(data));};
const read=async req=>{const chunks=[];for await(const chunk of req)chunks.push(chunk);return JSON.parse(Buffer.concat(chunks).toString());};
const deliveryOptions={productMessage:true,roomStockSecret:config.tokenSecret};
const row=async key=>(await pool.query('select * from public.payment_orders where id=$1',[key])).rows[0];
const deliveryFor=(role,actor,key,body)=>role==='seller'&&body?finance.deliver(actor,key,body):adminUnifiedDelivery(pool,security,actor.login,key,body,deliveryOptions);
const server=http.createServer(async(req,res)=>{
 try{
  const u=new URL(req.url,'http://fixture'),file=u.pathname.slice(1);
  if(files.has(file)){res.setHeader('content-type',file.endsWith('css')?'text/css':'text/javascript');return res.end(await fs.readFile('mirpanel-admin/public/'+file));}
  if(file==='synthetic.svg'){res.setHeader('content-type','image/svg+xml');return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#b21"/></svg>');}
  const role=u.searchParams.get('role')||req.headers.cookie?.match(/fixtureRole=(staff|seller)/)?.[1]||'staff',actor=actors[role];
  if(file==='api/team/seller-orders')return emit(res,await finance.orders(actor,u.searchParams.get('tab')||'pending'));
  if(file==='api/team/info-requests')return emit(res,{requests:await actions.states((u.searchParams.get('ids')||'').split(','))});
  if(file==='api/admin/payment-orders'){
   const current=await Promise.all(orders.filter(o=>o.role==='staff').map(async o=>({...o,state:(await deliveryFor(role,actor,o.id,null)).status})));
   const pending=current.filter(o=>o.state!=='completed'),grouped=u.searchParams.get('tab')==='today';
   const visible=grouped?current.filter(o=>o.state==='completed'):pending;
   return emit(res,{permissions:{manage:true,fields:false},orders:visible.map(o=>({
    id:o.id,orderCode:o.code,productId:o.product,productTitle:o.title,planName:'1 month',quantity:1,amount:5,currency:'AZN',
    createdAt:o.createdAt,completedAt:o.state==='completed'?o.createdAt:null,status:o.state==='completed'?'completed':'approved',
    deliveryPending:o.state!=='completed',paymentConfirmed:true,customerName:'Synthetic Buyer',paymentMethodLabel:'Birbank',
    items:[{productId:o.product,title:o.title,planName:'1 month',quantity:1,unitCents:500,image:'/synthetic.svg'}]})),
    counts:{pending:0,delivery:pending.length,pendingTotal:pending.length,today:current.length-pending.length},
    statistics:{days:[{date:current[0]?.createdAt.slice(0,10),count:visible.length,revenue:530,cost:430,profit:100}]},
    pagination:{page:1,totalPages:1,total:visible.length},filters:{products:[],plans:[],methods:[]}});
  }
  const match=file.match(/^api\/(?:admin\/payment-orders|team\/orders)\/([\w-]+)\/(delivery|problem)$/);
  if(match){
   const [,key,action]=match;
   const body=req.method==='POST'?await read(req):null;
   requests.push({role,method:req.method,path:u.pathname,key,action,body});
   if(action==='delivery')return emit(res,await deliveryFor(role,actor,key,body));
   return emit(res,{...await actions.report(actor,await row(key),body),customerLinked:true});
  }
  if(file.startsWith('api/'))return emit(res,{});
  res.setHeader('Set-Cookie','fixtureRole='+role+'; Path=/');
  res.setHeader('content-type','text/html; charset=utf-8');
  res.end(`<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/admin.css">
   <nav class="nav"><button data-view="paymentOrders" class="navBtn">Orders</button></nav>
   <main class="main"><section id="paymentOrdersView" class="workspace"><div class="cmsPanel">
   <button data-payment-pending-stage="delivery">Awaiting delivery</button><button data-payment-order-tab="today">Completed today</button>
   <span id="paymentOrdersStatus"></span><div id="paymentOrdersList"></div></div></section></main>
   <script>window.MirpanelTeam={role:${JSON.stringify(role)},lang:'en',login:'synthetic',routes:[['GET','^/api/admin/payment-orders'],['POST','^/api/admin/payment-orders']],views:[['paymentOrders','Orders']],csrfToken:'synthetic'};
   window.toast=message=>{const p=document.createElement('p');p.dataset.fixtureToast='';p.textContent=message;document.body.append(p)};
   window.api=async(path,options)=>{const r=await fetch(path,options);const data=await r.json();if(!r.ok)throw Object.assign(new Error(data.error),{status:r.status});return data;};
   </script><script src="/team-i18n.js"></script><script src="/team-shell.js"></script><script src="/admin-live-list.js"></script>
   <script src="/unified-delivery-admin.js"></script><script src="/payment-admin.js"></script><script src="/team-v2.js"></script>
   ${role==='seller'?'<script type="module">import {mountSellerOrderTabs} from "/team-seller-finance.js";mountSellerOrderTabs(document.querySelector(".cmsPanel"));</script>':''}`);
 }catch(e){emit(res,{error:e.message},e.status||500);}
});
let browser;
try{
 for(const name of ['ready-stock-migration','ready-stock-product-messages-migration','netflix-room-stock','netflix-room-restock','subscriptions-migration','netflix-room-renewal','netflix-room-legacy','netflix-room-sale','netflix-room-form'])
  await db.exec(db.read('mirpanel-admin/community/'+name+'.sql'));
 const owner={role:'owner',login:'owner'},store=createTeamStore(getPool),plan={label:'1 month',months:1,price:6};
 for(const role of ['seller','staff']){
  const login='synthetic-'+role;
  actors[role]={id:(await store.create(owner,{role,login,password:accounts.password,products:role==='seller'?['netflix','spotify']:[]})).id,login,role};
 }
 catalog.products.push({id:'netflix',title:'Netflix Private',stockEnabled:true,image:'/synthetic.svg',plans:[plan]},
  {id:'spotify',title:'Spotify Premium',image:'/synthetic.svg',plans:[plan]});
 await finance.stock(actors.seller,{productId:'netflix',index:0,planSignature:signature(plan),
  netflixRoomCards:[1,2].map(n=>({requestId:id(),email:accounts.email,password:accounts.password,name:String(n),pin:'000'+n}))});
 await saveProductMessage(pool,security,catalog,{productId:'spotify',message});
 await finance.save(owner,actors.seller.id,{items:['netflix','spotify'].map(productId=>({productId,signature:signature(plan),sellUsd:3.4}))});
 await finance.save(actors.seller,null,{items:['netflix','spotify'].map(productId=>({productId,signature:signature(plan),costUsd:2.82}))});
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',10000),('b',10000)");
 for(const role of ['seller','staff'])for(const [i,product] of ['netflix','spotify','spotify'].entries()){
  const buyerId=role==='seller'?'a':'b',buyer={user:buyerId},basket=buyerId.repeat(64);
  const line={productId:product==='netflix'?'ordinary':product,planIndex:0,quantity:1};
  const quote=await shop.quote(buyer,[line],basket),termsVersion=quote.items[0].termsVersion;
  const draft=product==='spotify'?await shop.saveDraft(buyer,basket,{id:id(),productId:line.productId,planIndex:line.planIndex,values:accounts,termsVersion}):null;
  const {orderId}=await shop.checkout(buyer,basket,{requestId:id(),mode:'wallet',items:[{...line,termsVersion,...(draft?{draftId:draft.draftId}:{})}],consentAccepted:true});
  const title=product==='netflix'?'Netflix Private':'Spotify Premium';
  if(product==='netflix')await pool.query("update public.payment_orders set product_id='netflix',product_title=$3,checkout_snapshot=jsonb_set(checkout_snapshot,'{items,0}',checkout_snapshot->'items'->0 || jsonb_build_object('productId','netflix','title',$3::text,'netflixPurchase',true,'signature',$2::text)) where id=$1",[orderId,signature(plan),title]);
  const order=await row(orderId);orders.push({id:orderId,code:order.order_code,createdAt:order.created_at.toISOString(),title,product,role,report:i===2});
 }
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const [role,width] of [['seller',1440],['staff',390]]){
  const page=await browser.newPage({viewport:{width,height:950}});page.setDefaultTimeout(4000);
  await page.goto('http://127.0.0.1:'+server.address().port+'/?role='+role);
  if(role==='staff'){
   await page.locator('.navBtn[data-view=paymentOrders]').click();
   await page.locator('[data-payment-pending-stage=delivery]').click();
  }
  for(const o of orders.filter(x=>x.role===role)){
   const card=page.locator('[data-payment-order-id="'+o.id+'"]');
   await card.waitFor().catch(async e=>{throw Error(role+' '+o.product+' order did not render: '+await page.locator('main').innerText(),{cause:e});});
   if(role==='staff'){
    await card.and(page.locator('[data-team-compact]')).waitFor();
    const toggle=card.locator('[data-order-toggle]');
    if(await toggle.getAttribute('aria-expanded')==='false')await toggle.click();
    assert.equal(await card.locator('.paymentOrderMoney').count(),0);
   }else await card.locator('.sellerOrderMetrics').waitFor();
   if(o.report){
    await card.getByRole('button',{name:'Report a problem',exact:true}).click();
    const dialog=page.locator('dialog[open] .teamProblemForm');await dialog.waitFor();
    await dialog.locator('[name=reason]').selectOption('password');
    await dialog.locator('[name=note]').fill('Synthetic request');
    await dialog.locator('[type=submit]').click();await dialog.waitFor({state:'hidden'});
    await card.locator('.statusPill').filter({hasText:'Waiting for customer'}).waitFor();
    const observed=requests.filter(r=>r.key===o.id&&r.method==='POST');
    assert.equal(observed.length,1);
    assert.equal(observed[0].path,'/api/team/orders/'+o.id+'/problem');
    assert.deepEqual(observed[0].body,{reason:'password',note:'Synthetic request'});
    assert.equal((await actions.states([o.id]))[o.id].status,'waiting_customer');
   }else{
    await card.getByRole('button',{name:'Deliver',exact:true}).click();
    const dialog=page.locator('dialog[data-payment-delivery-dialog][open]');await dialog.waitFor();
    await dialog.locator('[name=line] option').waitFor({state:'attached'});
    if(o.product==='spotify'){
     await dialog.locator('[name=message]').fill(message);
     await dialog.locator('[name=email]').fill(accounts.email);
     await dialog.locator('[name=password]').fill(accounts.password);
    }else assert.equal(await dialog.locator('[name=mode]').isVisible(),false);
    await page.waitForFunction(()=>!document.querySelector('dialog[data-payment-delivery-dialog][open] [type=submit]')?.disabled);
    const [delivered]=await Promise.all([
     page.waitForResponse(r=>r.url().endsWith('/'+o.id+'/delivery')&&r.request().method()==='POST'),
     dialog.locator('[type=submit]').click()
    ]);
    assert.equal((await delivered.json()).status,'completed');
    await dialog.waitFor({state:'hidden'});await card.waitFor({state:'detached'});
    assert.equal((await deliveryFor(role,actors[role],o.id,null)).status,'completed');
    const observed=requests.filter(r=>r.key===o.id);
    assert.deepEqual(observed.map(r=>r.method),['GET','POST']);
    assert.ok(observed.every(r=>r.path==='/api/admin/payment-orders/'+o.id+'/delivery'));
    const {requestId,...body}=observed[1].body;
    assert.match(requestId,/^[0-9a-f-]{36}$/);
    assert.deepEqual(body,o.product==='netflix'?{line:0,quantity:1,mode:'netflix-stock'}:
      {line:0,quantity:1,mode:'credentials',provided:false,stopAutomatic:false,renewalApplied:false,message,...accounts});
   }
  }
  if(role==='seller'){
   await page.locator('[data-seller-tab=today]').click();
   await page.getByText('✓ Delivered',{exact:true}).first().waitFor();
   const pills=page.locator('.teamOrderDayPills').first();
   for(const label of ['Sales','Cost','Profit'])await pills.getByText(new RegExp(label+' \\$')).waitFor();
  }else{
   // Fixture-only completed projection to exercise the day header even when staff is restricted to pending in production.
   await page.locator('[data-payment-order-tab=today]').click();
   const day=page.locator('[data-finance-day]').first();await day.waitFor();
   assert.match(await day.textContent(),/^2 (?:sifariş|orders)$/);
   assert.equal(await page.locator('.paymentOrderMoney').count(),0);
  }
  console.log(role+' PASS: stock Netflix and manual Spotify delivery, problem report and role-specific money visibility');
  await page.close();
 }
}finally{
 await browser?.close();if(server.listening){server.closeAllConnections();await new Promise(r=>server.close(r));}await f.close();
}
