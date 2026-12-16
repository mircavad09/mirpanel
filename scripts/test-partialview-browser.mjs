import assert from 'node:assert/strict';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const order={id:'fixture',orderCode:'25001',product:'Netflix Şəxsi',plan:'1 ay',quantity:2,amount:11.98,status:'preparing',paymentConfirmed:true,createdAt:'2026-12-16T10:00:00Z',
 cancellation:{mode:'completed_refund',full:false,refundCents:599,refundStatus:'wallet_refunded',reason:'Sınaq',at:'2026-12-16T11:00:00Z',lines:[{index:0,quantity:1,cents:599}],units:[{index:0,ordinal:0,deliveryId:'active'},{index:0,ordinal:1,cancelled:true}]},
 deliveries:[{id:'active',line:0,quantity:1}]};
try{
 for(const width of [375,1280]){
  const page=await browser.newPage({viewport:{width,height:820}});page.setDefaultTimeout(7000);
  const reads=[];
  await page.route('https://partialview.test/**',async route=>{
   const path=new URL(route.request().url()).pathname;
   if(path==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/browser-orders.css"><main class="account-panel"><div id="browserOrders"></div><p id="browserOrdersError" hidden></p><button id="browserOrdersMore" hidden>Daha çox</button></main><dialog id="browserReceipt"><button id="browserReceiptClose">Bağla</button><div id="browserReceiptContent"></div></dialog><script src="/browser-orders.js"></script>`});
   if(path==='/api/payments/my-orders')return route.fulfill({json:{accountId:'synthetic',orders:[order],nextCursor:null}});
   if(path.startsWith('/api/payments/my-orders/codes/')){reads.push(path);return route.fulfill({json:{email:'numune@example.com',password:'Test-Pass-123',text:'Sınaq',netflixRoom:{name:'1',code:'0001'}}});}
   if(path.endsWith('/inputs'))return route.fulfill({json:{accountId:'synthetic',orderId:'fixture',lines:[]}});
   if(path.startsWith('/api/'))return route.fulfill({json:{}});
   if(['/browser-orders.js','/browser-orders.css','/order-card-presentation.mjs','/order-info-request.js','/order-info-request.css'].includes(path))
    return route.fulfill({path:path.slice(1),contentType:path.endsWith('.css')?'text/css':'text/javascript'});
   return route.fulfill({status:404});
  });
  await page.goto('https://partialview.test/');
  const card=page.locator('[data-order-id=fixture]');
  await card.getByText('Qismən ləğv edildi',{exact:true}).waitFor();
  if(!await card.evaluate(n=>n.open))await card.locator('summary').first().click();
  await card.locator('[data-delivery=active]').getByText('numune@example.com',{exact:true}).waitFor();
  assert.deepEqual(reads,['/api/payments/my-orders/codes/active']);
  assert.equal(await card.locator('.browser-partial-disabled').count(),1);
  assert.equal(await card.locator('.browser-partial-disabled button,[data-retry-delivery],.browser-order-cancelled-unit').count(),0);
  assert.equal(await card.locator('[data-copy-delivery-field=profile]').count(),1);
  assert.match(await card.locator('.browser-order-header .browser-order-price').textContent(),/5,99.*11,98/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.close();console.log('T4 PASS',width);
 }
}finally{await browser.close();}
