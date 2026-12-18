import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const server=spawn(process.execPath,['scripts/payment-orders-browser-fixture.mjs'],{env:{...process.env,PORT:'10093'},windowsHide:true,stdio:['ignore','pipe','pipe']});
await new Promise((resolve,reject)=>{server.stdout.on('data',x=>String(x).includes('Payment orders fixture')&&resolve());server.once('exit',()=>reject(Error('FIXTURE_EXITED')));});
let browser;
try{
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 for(const width of [375,1280]){
  const p=await browser.newPage({viewport:{width,height:850}});p.setDefaultTimeout(5000);
  await p.goto('http://127.0.0.1:10093');
  await p.evaluate(()=>{
   const s=window.__fixtureState,base=s.all[0];
   s.delivery=[{...base,id:'00000000-0000-4000-9000-000000001001',orderCode:'TEST-1001',status:'preparing',paymentConfirmed:true,deliveryPending:true,remainingDelivery:[1]}];
   s.all=[{...base,id:'00000000-0000-4000-9000-000000001002',orderCode:'TEST-1002',status:'completed',paymentConfirmed:true,deliveryPending:false,remainingDelivery:[0]}];
  });
  await p.locator('.navBtn[data-view=paymentOrders]').click();
  const pending=p.locator('[data-payment-order-id="00000000-0000-4000-9000-000000001001"]');
  await pending.waitFor();
  assert.equal(await pending.locator('[data-order-status-share]').count(),0);
  await p.locator('[data-payment-order-tab=all]').click();
  const completed=p.locator('[data-payment-order-id="00000000-0000-4000-9000-000000001002"]');
  await completed.waitFor();assert.equal(await completed.locator('[data-order-status-share]').count(),1);
  await p.close();
 }
 console.log('PASS only completed orders offer status sharing on 375/1280');
}finally{await browser?.close();server.kill();}
