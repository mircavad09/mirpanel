import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {shopFixture} from './shop-test-fixture.mjs';
import {createTeamStore} from '../mirpanel-admin/team/team-store.mjs';
import {createTeamHttp} from '../mirpanel-admin/team/team-http.mjs';
import {createTeamV2} from '../mirpanel-admin/team/team-v2.mjs';
import {createSellerFinance} from '../mirpanel-admin/team/seller-finance.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {adminUnifiedDelivery,customerStatus,deliveryRecords,ownerCodes} from '../mirpanel-admin/community/order-delivery.mjs';
import {saveProductMessage} from '../mirpanel-admin/community/ready-stock-product-messages.mjs';
import {signature} from '../mirpanel-admin/employee-security.mjs';

const base='df01d818',before=file=>execFileSync('git',['show',base+':'+file],{encoding:'utf8'}).replaceAll('\r\n','\n');
const source=async file=>(await fs.readFile(file,'utf8')).replaceAll('\r\n','\n');
for(const file of ['payment-api.mjs','shop.mjs','community/order-delivery.mjs','team/team-access.mjs','public/payment-admin.js','public/unified-delivery-admin.js','community/wallet.mjs']){
 const path='mirpanel-admin/'+file;
 try{assert.equal(await source(path),before(path),path);}catch(e){if(e.code!=='ENOENT')throw e;}
}
for(const [file,start,end] of [
 ['seller-finance.mjs','export const sellerFinanceSchema=','export function createSellerFinance'],
 ['seller-finance.mjs','function summarize(rows){',null],
 ['seller-orders.mjs','export function sellerOrderReport','export async function readSellerOrders']
]){
 const path='mirpanel-admin/team/'+file,section=s=>s.slice(s.indexOf(start),end?s.indexOf(end):s.length);
 assert.equal(section(await source(path)),section(before(path)));
}
console.log('Protected files and seller finance calculations unchanged');
process.env.MIRPANEL_CART_V2_TEST='1';
const config={encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')};
const f=await shopFixture({paymentConfig:config}),{pool,db,shop,catalog,id}=f;
console.log('Synthetic database ready');
const security=createPaymentSecurity(config),getPool=async()=>pool,store=createTeamStore(getPool);
const v2=createTeamV2(getPool,{security});
let wakes=0;
const finance=createSellerFinance({getPool,loadCatalog:async()=>catalog,security,secret:config.tokenSecret,onDelivered:()=>{wakes++;},
 fetchRates:async()=>Response.json({result:'success',base_code:'USD',rates:{INR:80,PKR:280}})});
const row=async key=>(await pool.query('select * from public.payment_orders where id=$1',[key])).rows[0];
const json=(res,status,value,headers={})=>{res.writeHead(status,{'content-type':'application/json',...headers});res.end(JSON.stringify(value));};
const readRawBody=async req=>{const parts=[];for await(const part of req)parts.push(part);return Buffer.concat(parts);};
const owner={role:'owner',login:'owner'},password='Test-Pass-123',email='numune@example.com',notices=[];
const prepared='Sintetik hazır mesaj 💛\n\n  İkinci sətir.\r\nSon sətir.';
const httpTeam=createTeamHttp({store,v2,finance,secret:'synthetic-fixture-not-a-production-secret',secure:false,json,readRawBody,sameOrigin:()=>true,safeEqual:(a,b)=>a===b,
 getOrder:async key=>{
  const o=await row(key);
  // The secondary lookup lacks the cart lines for this case; only the locked write query has full scope.
  return key===target?{...o,checkout_snapshot:{}}:o;
 },isOwnerSession:async req=>req.headers.cookie?.includes('fixtureOwner=1')===true,ownerMutation:()=>true,
 supportNotice:async(_,notice)=>{notices.push(notice);return true;}});
let target;
const files=new Set(['admin.css','payment-admin.js','team-seller-finance.js','team-seller-finance.css','team-i18n.js','team-v2.js','team-v2.css','admin-live-list.js']);
const server=http.createServer(async(req,res)=>{
 try{
  const u=new URL(req.url,'http://fixture'),path=u.pathname,name=path.slice(1);
  if(files.has(name)){const file='mirpanel-admin/public/'+name;res.setHeader('content-type',name.endsWith('.css')?'text/css':'text/javascript');return res.end(u.searchParams.has('before')?before(file):await source(file));}
  if(path==='/synthetic.svg'){res.setHeader('content-type','image/svg+xml');return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#087e54"/><circle cx="32" cy="32" r="13" fill="#fff"/></svg>');}
  if(path==='/'){
   const role=u.searchParams.get('role'),old=u.searchParams.has('before')?'?before=1':'';
   if(role==='owner')res.setHeader('Set-Cookie','fixtureOwner=1; Path=/');
   res.setHeader('content-type','text/html; charset=utf-8');
   return res.end(`<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/admin.css">
    <button class="navBtn" data-view="paymentOrders">Orders</button><main class="main"><section id="paymentOrdersView"><div class="cmsPanel">
    <select name="legacy-bank"><option>Bank</option></select><button data-payment-pending-stage="delivery">Pending delivery</button><div id="paymentOrdersStatus"></div><div id="paymentOrdersList"></div></div></section></main>
    <script>window.api=async(path,options)=>{const r=await fetch(path,options);return r.json();};window.toast=()=>{};
    ${role==='owner'?'':'window.MirpanelTeam={role:'+JSON.stringify(role)+',lang:"en",csrfToken:'+JSON.stringify(u.searchParams.get('csrf'))+'};'}</script>
    <script src="/team-i18n.js${old}"></script><script src="/admin-live-list.js"></script><script src="/payment-admin.js"></script><script src="/team-v2.js${old}"></script>
    ${role==='seller'?'<script type="module">import {mountSellerOrderTabs} from "/team-seller-finance.js";mountSellerOrderTabs(document.querySelector(".cmsPanel"));</script>':''}`);
  }
  if(path.startsWith('/api/team/')&&await httpTeam.handle(req,res,path))return;
  const gate=await httpTeam.gate(req,res,path);if(gate?.handled)return;
  const delivery=path.match(/^\/api\/admin\/payment-orders\/([\w-]+)\/delivery$/);
  if(delivery){
   if(!gate?.session&&!req.headers.cookie?.includes('fixtureOwner=1'))return json(res,403,{error:'No fixture session'});
   const input=req.method==='POST'?JSON.parse((await readRawBody(req)).toString()):null;
   return json(res,200,await adminUnifiedDelivery(pool,security,'owner',delivery[1],input,{productMessage:true,roomStockSecret:config.tokenSecret}));
  }
  if(path==='/fixture/customer-delivery'){
   const orderId=u.searchParams.get('id'),records=await deliveryRecords(pool,[orderId]);
   const owned=records[0]&&(await ownerCodes(pool,'a',records[0].id))[0];
   return json(res,200,{status:customerStatus(await row(orderId),records),message:owned&&JSON.parse(security.decryptSecret(owned.message_cipher)).message});
  }
  if(path==='/api/admin/payment-orders'){
   const orders=[{id:target,orderCode:'1001',productId:'spotify',productTitle:'Spotify Premium',planName:'1 month',amount:5,currency:'AZN',status:'approved',
    deliveryPending:true,paymentConfirmed:true,customerName:'Synthetic Buyer',createdAt:'2026-12-14T09:00:00Z',artwork:[{title:'Spotify Premium',image:'/synthetic.svg',quantity:1}]}];
   return json(res,200,{orders,permissions:{manage:true,fields:false},statistics:{},counts:{delivery:1},pagination:{total:1,page:1,totalPages:1},filters:{products:[],plans:[],methods:[]}});
  }
  return json(res,200,{csrfToken:'fixture'});
 }catch(e){return json(res,e.status||500,{error:e.message});}
});
let browser;
try{
 for(const name of ['ready-stock-migration','ready-stock-product-messages-migration','netflix-room-stock','netflix-room-restock','subscriptions-migration','netflix-room-renewal','netflix-room-legacy','netflix-room-sale','netflix-room-form'])
  await db.exec(db.read('mirpanel-admin/community/'+name+'.sql'));
 const plan={label:'Your own account · 1 month',months:1,price:6};
 catalog.products.push({id:'spotify',title:'Spotify Premium',image:'/synthetic.svg',plans:[plan]},{id:'netflix',title:'Netflix Private',stockEnabled:true,image:'/synthetic.svg',plans:[plan]});
 for(const [role,login,products] of [['seller','synthetic-seller',['spotify','netflix']],['seller','synthetic-other',['ordinary']],['staff','synthetic-staff',[]]]){
  await store.create(owner,{login,password,role,products});
 }
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',10000)");
 const checkout=async()=>{
  const buyer={user:'a'},basket='a'.repeat(64),line={productId:'spotify',planIndex:0,quantity:1};
  const quote=await shop.quote(buyer,[line],basket),termsVersion=quote.items[0].termsVersion;
  const {draftId}=await shop.saveDraft(buyer,basket,{id:id(),productId:'spotify',planIndex:0,values:{email,password},termsVersion});
  return (await shop.checkout(buyer,basket,{requestId:id(),mode:'wallet',items:[{...line,termsVersion,draftId}],consentAccepted:true})).orderId;
 };
 target=await checkout();const problematic=await checkout(),cancelled=await checkout(),ownerOrder=await checkout(),fallback=await checkout();
 const buyer={user:'a'},basket='a'.repeat(64),ordinary={productId:'ordinary',planIndex:0,quantity:1};
 const quote=await shop.quote(buyer,[ordinary],basket);
 const netflix=(await shop.checkout(buyer,basket,{requestId:id(),mode:'wallet',items:[{...ordinary,termsVersion:quote.items[0].termsVersion}],consentAccepted:true})).orderId;
 await pool.query("update public.payment_orders set product_id='netflix',product_title='Netflix Private',checkout_snapshot=jsonb_set(checkout_snapshot,'{items,0}',checkout_snapshot->'items'->0 || jsonb_build_object('productId','netflix','title','Netflix Private','netflixPurchase',true,'signature',$2::text)) where id=$1",[netflix,signature(plan)]);
 await saveProductMessage(pool,security,catalog,{productId:'spotify',message:prepared});
 console.log('Synthetic orders and owner message ready');
 // Legacy fixture represents a cancelled order with the rejected terminal status.
 await pool.query("update public.payment_orders set status='rejected',rejected_at=now(),rejection_reason='Synthetic cancellation' where id=$1",[cancelled]);
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 async function login(name){
  const auth=await fetch(origin+'/api/team/login',{method:'POST',body:JSON.stringify({login:name,password})});assert.equal(auth.status,200);
  const cookie=auth.headers.get('set-cookie').split(';')[0];
  const r=await fetch(origin+'/api/team/me',{headers:{cookie}});const {csrfToken}=await r.json();assert.ok(csrfToken);
  return {cookie,csrfToken};
 }
 const [seller,other,staff]=await Promise.all(['synthetic-seller','synthetic-other','synthetic-staff'].map(login));
 const get=(s,path)=>fetch(origin+path,{headers:{cookie:s.cookie},signal:AbortSignal.timeout(6000)});
 const getList=(s,q='pending')=>get(s,'/api/team/seller-orders?tab='+q).then(r=>r.json());
 const {items,options}=await getList(seller);assert.deepEqual(options.products.map(p=>p.id),['spotify','netflix']);
 assert.ok(items.some(o=>o.id===target&&o.lines[0].account.email===email&&o.lines[0].account.password===password));
 const raw=JSON.stringify(items);assert.doesNotMatch(raw,/"(?:bank|paymentMethod|paymentSource|amount|currency|fee|commission|unitCents)"|AZN|₼/i);
 assert.equal((await get(other,'/api/admin/payment-orders/'+target+'/delivery')).status,403);
 assert.ok(!(await getList(other,'all')).items.some(o=>o.id===target));
 assert.deepEqual((await getList(seller,'cancelled')).items.find(o=>o.id===cancelled).lines[0].account,{email:'••••',password:'••••'});
 const internalId=(await pool.query("select id from mirpanel_community.team_accounts where login='synthetic-seller'")).rows[0].id;
 await finance.stock({role:'seller',id:internalId},{productId:'netflix',index:0,planSignature:signature(plan),netflixRoomCards:[{requestId:id(),email,password,name:'1',pin:'0001'}]});
 console.log('Synthetic stock ready');
 const deliveryPath=key=>'/api/admin/payment-orders/'+key+'/delivery';
 const post=(s,key,extra={})=>fetch(origin+deliveryPath(key),{method:'POST',signal:AbortSignal.timeout(6000),headers:{cookie:s.cookie,'x-csrf-token':s.csrfToken,'content-type':'application/json'},body:JSON.stringify({requestId:id(),line:0,quantity:1,...extra})});
 assert.equal((await post(other,target)).status,403);
 assert.notEqual((await post({cookie:'',csrfToken:''},target)).status,200);
 assert.doesNotMatch(JSON.stringify(await finance.orders({role:'seller',id:internalId},'pending')),/Test-Pass-123/);
 assert.ok((await getList(seller,'pending&search=Reader')).items.some(o=>o.id===target));
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,timeout:8000});
 const page=await browser.newPage({viewport:{width:390,height:844}});page.setDefaultTimeout(4500);
 const makeCookie=(s)=>({origin,url:origin,name:s.cookie.split('=')[0],value:s.cookie.split('=')[1]});
 const cookies=async(p,s)=>{const {name,value}=makeCookie(s);await p.context().addCookies([{url:origin,name,value}]);};
 await cookies(page,seller);
 let calls=0;page.on('request',r=>{if(/\/delivery(?:\?|$)/.test(r.url()))calls++;});
 const shots=process.env.MIRPANEL_SELLER_MOBILE_SHOTS||'docs/seller-delivery-checks';await fs.mkdir(shots,{recursive:true});
 await page.goto(origin+'/?role=seller&csrf='+seller.csrfToken);
 const card=page.locator('[data-payment-order-id="'+target+'"]'),problem=page.locator('[data-payment-order-id="'+problematic+'"]');
 await card.waitFor();await card.locator('img').evaluate(n=>n.decode());
 assert.equal(await page.locator('.sellerOrderSwitch button').count(),4);
 assert.equal(await page.locator('.sellerOrderFilters select,[name=legacy-bank]').count(),0);
 assert.match(await card.innerText(),/№.*Reader A.*Quantity.*1 remaining.*numune@example\.com.*Test-Pass-123/s);
 assert.doesNotMatch(await page.locator('.sellerOrders').innerText(),/bank|commission|AZN|₼/i);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await card.locator('.sellerCardToggle').click();assert.equal(await card.locator('.sellerOrderDetails').isVisible(),false);
 await card.locator('.sellerCardToggle').click();
 await page.evaluate(()=>window.scrollTo(0,0));
 await page.screenshot({path:shots+'/orders.png',scale:'css'});
 await page.setViewportSize({width:1440,height:940});
 assert.equal(await card.locator('.sellerOrderDetails').isVisible(),true);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.setViewportSize({width:390,height:844});
 const sheet=page.locator('.sellerDeliverySheet'),open=()=>card.locator('[data-seller-deliver]').click();
 for(const action of ['button','x','escape','backdrop']){
  await open();await sheet.waitFor();
  assert.equal(await sheet.locator('textarea,input,select').count(),0);
  assert.equal(await sheet.locator('.sellerDeliveryMessage').textContent(),prepared);
  if(action==='button'){await sheet.screenshot({path:shots+'/deliver.png',scale:'css'});await sheet.getByRole('button',{name:'Close',exact:true}).last().click();}
  else if(action==='x')await sheet.getByRole('button',{name:'Close',exact:true}).first().click();
  else if(action==='escape')await page.keyboard.press('Escape');
  else await page.mouse.click(10,10);
  await sheet.waitFor({state:'detached'});
 }
 assert.equal(calls,0);
 await open();const confirm=sheet.getByRole('button',{name:/Confirm delivery/});
 const completed=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/delivery'));
 await confirm.evaluate(n=>{n.click();if(!n.disabled)throw Error('button not locked');n.click();});
 const delivered=await completed;const deliveredBody=await delivered.json();assert.equal(delivered.status(),200,JSON.stringify(deliveredBody));assert.equal(deliveredBody.status,'completed');assert.equal(calls,1);
 await card.getByText('✓ Delivered',{exact:true}).waitFor();
 const finished=(await getList(seller,'all')).items.find(o=>o.id===target);
 assert.deepEqual(finished.lines[0].account,{email:'••••',password:'••••'});
 assert.equal((await post(seller,target)).status,403);
 assert.equal((await (await get(staff,deliveryPath(target))).json()).status,'completed');
 const ownerSession={cookie:'fixtureOwner=1'};
 assert.equal((await (await get(ownerSession,deliveryPath(target))).json()).status,'completed');
 const customer=key=>fetch(origin+'/fixture/customer-delivery?id='+key).then(r=>r.json());
 assert.deepEqual(await customer(target),{status:'completed',message:prepared});
 assert.equal(wakes,1);
 console.log('T1 PASS: scoped seller POST 200, staff/owner and customer completed');
 const preview=await (await get(ownerSession,deliveryPath(ownerOrder))).json();
 assert.equal(preview.lines[0].message,prepared);
 assert.equal((await post(ownerSession,ownerOrder,{mode:'credentials',message:preview.lines[0].message,email,password})).status,200);
 assert.deepEqual(await customer(ownerOrder),await customer(target));
 const jobs=await pool.query(`select d.order_id,count(*)::int count,bool_and(n.event_key='delivery:'||d.id) same
 from mirpanel_community.customer_order_deliveries d join mirpanel_community.customer_order_mail n on n.delivery_id=d.id
 where d.order_id=any($1::uuid[]) group by d.order_id`,[[target,ownerOrder]]);
 assert.equal(jobs.rows.length,2);assert.ok(jobs.rows.every(r=>r.count===1&&r.same));
 await pool.query("delete from mirpanel_community.ready_stock_product_messages where product_id='spotify'");
 assert.equal((await post(seller,fallback,{message:'Ignored client text'})).status,200);
 assert.equal((await customer(fallback)).message,'Təhvil məlumatları sifarişə əlavə edildi.');
 console.log('T2–T3 PASS: exact stored bytes, owner parity, one mail job per delivery, and known owner fallback');
 const counts=(await pool.query("select (select count(*)::int from mirpanel_community.customer_order_deliveries where order_id=$1) deliveries,(select count(*)::int from mirpanel_community.seller_sales where target_id=$1 and status='active') sales",[target])).rows[0];
 assert.deepEqual(counts,{deliveries:1,sales:1});
 console.log('T4 PASS: wrong scope/completed denied; double click creates one delivery and sale');
 const n=await post(seller,netflix,{mode:'netflix-stock'});assert.equal(n.status,200,JSON.stringify(await n.clone().json()));
 assert.equal((await customer(netflix)).status,'completed');
 assert.equal((await pool.query("select count(*)::int n from mirpanel_community.netflix_room_units u join mirpanel_community.customer_order_deliveries d on d.id=u.delivery_id where d.order_id=$1",[netflix])).rows[0].n,1);
 console.log('T6 PASS: Netflix room stock delivered once');
 await page.locator('[data-seller-tab=pending]').click();
 const financeBefore=await pool.query('select count(*)::int count,coalesce(sum(cents),0)::text total from mirpanel_community.wallet_accounts');
 const ledgerBefore=await pool.query('select count(*)::int count from mirpanel_community.wallet_ledger');
 await problem.locator('[data-team-problem]').click();
 const report=page.locator('dialog .teamProblemForm');await report.waitFor();
 assert.equal(await report.locator('select').count(),0);
 assert.equal(await report.locator('[aria-pressed=true]').textContent(),'🔑 Incorrect password');
 await page.locator('.sellerOrderSheet').screenshot({path:shots+'/problem.png',scale:'css'});
 await report.getByRole('button',{name:'Report',exact:true}).click();
 await problem.getByText('Waiting for customer',{exact:true}).waitFor();
 // CB-1: the customer gets the request card (tests/regression/cb1-card.test.mjs) in place of a text message.
 assert.equal(notices.length,0);
 assert.deepEqual((await pool.query('select reason,status from mirpanel_community.order_info_requests where order_id=$1',[problematic])).rows,[{reason:'password',status:'waiting_customer'}]);
 assert.deepEqual((await pool.query('select count(*)::int count from mirpanel_community.wallet_ledger')).rows,ledgerBefore.rows);
 assert.deepEqual((await pool.query('select count(*)::int count,coalesce(sum(cents),0)::text total from mirpanel_community.wallet_accounts')).rows,financeBefore.rows);
 assert.equal((await row(problematic)).refund_state,(await row(target)).refund_state);
 await v2.customerUpdate('a',problematic,{password:'Test-Pass-123-updated'});
 const updated=(await getList(seller)).items.find(o=>o.id===problematic);assert.equal(updated.state,'pending');assert.equal(updated.lines[0].account.password,'Test-Pass-123-updated');
 console.log('Wrong-password regression PASS; no ledger/balance change');
 await page.close();
 for(const role of ['owner','staff']){
  const orderDom=[];
  for(const old of [true,false]){
   const p=await browser.newPage({viewport:{width:1440,height:940}});p.setDefaultTimeout(4500);
   if(role==='staff')await cookies(p,staff);
   await p.goto(origin+'/?role='+role+(old?'&before=1':'')+'&csrf='+staff.csrfToken);
   await p.locator('.navBtn').click();
   const order=p.locator('[data-payment-order-id="'+target+'"]');await order.locator('[data-team-problem]').waitFor();
   orderDom.push(await order.evaluate(n=>n.outerHTML));await p.close();
  }
  assert.equal(orderDom[0],orderDom[1],role);
 }
 console.log('T5 PASS: owner and staff card DOM matches the base commit');
}finally{
 await browser?.close();if(server.listening){server.closeAllConnections();await new Promise(r=>server.close(r));}await f.close();
}
