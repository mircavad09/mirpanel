import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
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
