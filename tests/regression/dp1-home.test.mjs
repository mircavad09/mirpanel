import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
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

test('only versioned public assets may be cached; prices and HTML stay private',async()=>{
 const get=path=>onRequest({request:new Request('https://mirpanel.com'+path),next:async()=>new Response('fixture',{headers:{'Content-Type':path==='/'?'text/html':'text/javascript','Cache-Control':'no-store'}})});
 assert.match((await get('/stock-display-fix.js?v=dp1-home')).headers.get('Cache-Control'),/public, max-age=/);
 for(const path of ['/stock-display-fix.js','/api/payments/shop/prices?v=dp1-home','/'])
  assert.match((await get(path)).headers.get('Cache-Control'),/no-store/,path);
});
