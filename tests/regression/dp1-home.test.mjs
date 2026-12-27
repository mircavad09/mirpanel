import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {chromium} from 'playwright';
import {onRequest} from '../../functions/_middleware.js';
import {createProductSalesRepository} from '../../mirpanel-admin/product-sales-repository.mjs';

test('homepage sales use a single bounded public snapshot',async()=>{
 const calls=[];
 const repo=createProductSalesRepository({rpc:async(name)=>{
  calls.push(name);
  return {data:name==='product_sales_revision'?1:{initializedAt:'fixture',baselines:[{product_id:'a',count:127}],real:[]}};
 }},{loadCatalog:async()=>({products:[{id:'a'},{id:'b',active:false}]})});
 assert.deepEqual(await repo.publicProducts(),{initialized:true,products:[{productId:'a',productTotal:127}]});
 assert.deepEqual(calls,['product_sales_revision','product_sales_snapshot']);
 const ui=readFileSync('stock-display-fix.js','utf8');
 assert.doesNotMatch(ui,/\/api\/product-sales\?productId=/);
 assert.match(ui,/setInterval\(hydrateHomeCardSales,15000\)/);
});

test('only content-addressed public assets may be cached; prices and HTML stay private',async()=>{
 const origin='https://mirpanel.com';
 let asset='fixture';
 const get=path=>onRequest({request:new Request(origin+path),next:async(input)=>{
  const source=input?new URL(input.url).pathname:path;
  return new Response(source==='/'?'<script src="/stock-display-fix.js?v=dp1-home"></script>':asset,{
   headers:{'Content-Type':source==='/'?'text/html':'text/javascript','Cache-Control':'no-store'}
  });
 }});
 const home=await (await get('/')).text();
 const versioned='/stock-display-fix.js?v=dp1-home&asset='+home.match(/asset=([a-f0-9]{64})/)[1];
 const response=await get(versioned);
 assert.match(response.headers.get('Cache-Control'),/public, max-age=.*immutable/);
 assert.equal(await response.text(),'fixture');
 asset='new deployment';
 const old=await get(versioned);
 assert.equal(old.status,307);
 assert.equal(old.headers.get('Location'),'/stock-display-fix.js?v=dp1-home');
 for(const path of ['/stock-display-fix.js?v=dp1-home','/api/payments/shop/prices?v=dp1-home','/'])
  assert.match((await get(path)).headers.get('Cache-Control'),/no-store/,path);
});

test('first paint starts the private price read early and reserves the mobile purchase strip',async()=>{
 const source=readFileSync('index.html','utf8');
 const response=await onRequest({request:new Request('https://mirpanel.com/'),
  next:async request=>new Response(request?'fixture':source,{headers:{'Content-Type':request?'text/javascript':'text/html'}})
 });
 const html=await response.text();
 assert.match(html,/mirpanelHomePriceRequest=fetch\('\/api\/payments\/shop\/prices',\{credentials:'same-origin',cache:'no-store'/);
 assert(html.indexOf('mirpanelHomePriceRequest=fetch')<html.indexOf('/app.js?v='));
 assert(html.indexOf('/app.js?v=')<html.indexOf('/customer-pricing.js?v='));
 assert.match(html,/#hero-section:not\(:has\(>\.home-mobile-purchases:not\(\[hidden\]\)\)\)::before\{[^}]*height:44px/);
 assert.match(readFileSync('customer-pricing.js','utf8'),/delete window\.mirpanelHomePriceRequest/);
});

test('the first account event shares the pending price request for that session',async()=>{
 const window=new EventTarget();
 const document=new EventTarget();
 document.documentElement={hasAttribute:()=>true};
 document.getElementById=()=>null;
 document.querySelectorAll=()=>[];
 let resolve;
 window.mirpanelHomePriceRequest=new Promise(done=>{resolve=done;});
 runInNewContext(readFileSync('customer-pricing.js','utf8'),{window,document,Event});
 const initial=window.MirpanelPricing.refresh();
 window.dispatchEvent(new CustomEvent('mirpanel:account',{detail:{id:'fixture'}}));
 const simultaneous=window.MirpanelPricing.refresh();
 resolve({accountId:'fixture',prices:[{productId:'netflix',planIndex:0,cents:310,standardCents:599}]});
 await Promise.all([initial,simultaneous]);
 const products=window.MirpanelPricing.attach([{id:'netflix',plans:[{price:5.99}]}]);
 assert.equal(products[0].plans[0].price,3.10);
});

test('390 px purchase strip occupies the same space before and after it loads',async()=>{
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 try{
  const page=await browser.newPage({viewport:{width:390,height:900}});
  const home=readFileSync('index.html','utf8');
  const homepageStyle=home.match(/<style>\s*html\[data-home-prices-pending\][\s\S]*?<\/style>/)[0];
  await page.setContent(`<!doctype html><meta name="viewport" content="width=device-width">
   ${homepageStyle}<style>${readFileSync('desktop-header.css','utf8')}</style>
   <body class="home-page"><div id="homePageView"><div id="hero-section">
   <section id="homeHero" style="height:280px"></section></div><section id="products-section">Məhsullar</section></div>`);
  const positions=()=>page.evaluate(()=>['hero-section','homeHero','products-section'].map(
   id=>document.getElementById(id).getBoundingClientRect().top));
  const before=await positions();
  assert.equal(before[1]-before[0],44);
  await page.evaluate(()=>{
   const ticker=document.createElement('section');
   ticker.className='desktop-purchases home-mobile-purchases';
   document.getElementById('hero-section').prepend(ticker);
  });
  assert.deepEqual(await positions(),before);
 }finally{await browser.close();}
});

test('visible prices follow the current session through guest, login, expiry and account switch',async()=>{
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 try{
  const page=await browser.newPage();
  const js=readFileSync('customer-pricing.js','utf8');
  const transport=readFileSync('request-lifecycle.mjs','utf8');
  const replies=[];
  await page.route('**/*',route=>{
   const path=new URL(route.request().url()).pathname;
   if(path==='/customer-pricing.js')return route.fulfill({body:js,contentType:'text/javascript; charset=utf-8'});
   if(path==='/request-lifecycle.mjs')return route.fulfill({body:transport,contentType:'text/javascript'});
   if(path==='/api/payments/shop/prices')return new Promise(resolve=>replies.push(data=>resolve(route.fulfill(data))));
   return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><meta charset=utf-8>
    <div class="catalog-grid"><article data-product-id="netflix"><div class="homeCardPrices"><strong>5.99 ₼</strong></div></article></div>
    <script src="/customer-pricing.js"></script>`});
  });
  const response=(accountId,cents)=>({json:{accountId,prices:[{productId:'netflix',planIndex:0,standardCents:599,cents}]}});
  async function reply(data){
   await expectRequests(1);
   await replies.shift()(data);
  }
  async function expectRequests(count){
   const deadline=Date.now()+3000;
   while(replies.length<count&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,10));
   assert.equal(replies.length,count);
  }
  const price=page.locator('.homeCardPrices strong');
  const show=value=>page.waitForFunction(text=>{
   const label=document.querySelector('.homeCardPrices strong');
   return label.textContent===text&&getComputedStyle(label).visibility==='visible'&&label.getClientRects().length>0;
  },value,{timeout:3000});
  const account=id=>page.evaluate(id=>window.dispatchEvent(new CustomEvent('mirpanel:account',{detail:id?{id}:null})),id);
  await page.goto('https://prices.test/');
  await reply(response(null,599));await show('5.99 ₼');
  await account('a');await reply(response('a',310));await show('3.10 ₼');
  await page.evaluate(()=>{void window.MirpanelPricing.refresh();});
  await reply({status:401,body:''});await show('5.99 ₼');
  await account('a');await reply(response('a',310));await show('3.10 ₼');
  await page.evaluate(()=>{void window.MirpanelPricing.refresh();});await expectRequests(1);
  const stale=replies.shift();
  await account('b');await show('5.99 ₼');await reply(response('b',415));await show('4.15 ₼');
  await Promise.all([page.waitForEvent('requestfinished',r=>r.url().endsWith('/shop/prices')),stale(response('a',310))]);
  assert.equal(await price.textContent(),'4.15 ₼');
  await page.evaluate(()=>{void window.MirpanelPricing.refresh();});await reply(response(null,599));await show('5.99 ₼');
  await account('b');await reply(response('b',415));await show('4.15 ₼');
  await page.evaluate(()=>{void window.MirpanelPricing.refresh();});await reply(response('a',310));await show('5.99 ₼');
 }finally{await browser.close();}
});
