import fs from 'node:fs';import assert from 'node:assert/strict';import {execFileSync} from 'node:child_process';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {existingAdminCredentials} from './support-authorized-access.mjs';
const host='https://mirpanel-frankfurt.onrender.com',out='../../outputs/order-finance-share-20261203';fs.mkdirSync(out,{recursive:true});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}),ctx=await browser.newContext({baseURL:host});
const proof={readOnly:true,realPayments:0,orderWrites:0,screens:[]};
try{
 assert.equal((await ctx.request.post('/api/login',{data:await existingAdminCredentials()})).status(),200);
 const r=await ctx.request.get('/api/admin/payment-orders?tab=all&period=all&sort=newest&page=1');assert.equal(r.status(),200);const list=await r.json();
 if(process.argv.includes('--baseline')){proof.count=list.pagination.total;fs.writeFileSync(out+'/baseline.json',JSON.stringify(proof));console.log(JSON.stringify(proof));}
 else{
  const expected=execFileSync('git',['-c','safe.directory='+process.cwd().replaceAll('\\','/'),'rev-parse','HEAD'],{encoding:'utf8'}).trim();const health=await(await ctx.request.get('/__deployment/health')).json();assert.equal(health.commit,expected);proof.commit=expected;
  const order=list.orders.find(o=>o.finance?.profitCents!=null&&!o.cancellation);assert(order,'Completed financial sample required');
  const endpoint='/api/admin/payment-orders/'+order.id;const share=await ctx.request.get(endpoint+'/status-share');assert.equal(share.status(),200);const data=await share.json();assert.equal(data.title,'Uğurla təhvil verildi!');assert.deepEqual(Object.keys(data).sort(),['title','paid','delivered','amountCents','currency','items'].sort());
  for(const item of ['logo',0]){const image=await ctx.request.get(endpoint+'/share-image?item='+item);assert.equal(image.status(),200);assert.match(image.headers()['content-type'],/^image\//);}
  const guest=await browser.newContext();proof.guestHttp=(await guest.request.get(host+endpoint+'/status-share')).status();assert.equal(proof.guestHttp,401);await guest.close();
  for(const width of [390,1440]){
   const page=await ctx.newPage();await page.setViewportSize({width,height:1000});const blocked=[];
   await page.route('**/*',route=>{if(['GET','HEAD','OPTIONS'].includes(route.request().method()))return route.continue();blocked.push(new URL(route.request().url()).pathname);return route.abort();});
   await page.goto('/admin.html?reportOrder='+encodeURIComponent(order.orderCode)+'&reportId='+order.id+'#paymentOrders',{waitUntil:'domcontentloaded'});
   // Use the ordinary history filters, never a business mutation.
   await page.locator('[data-payment-order-tab=all]').click();await page.locator('#paymentOrderSearch').fill(order.orderCode);await page.locator('#paymentOrderPeriod').selectOption('all');await page.locator('#paymentOrderFilters').evaluate(n=>n.requestSubmit());
   const card=page.locator('[data-payment-order-id="'+order.id+'"]');await card.waitFor({timeout:60000});if(await card.locator('[data-order-toggle]').getAttribute('aria-expanded')!=='true')await card.locator('[data-order-toggle]').click();
   assert.equal(await card.locator('.paymentOrderMoney>div').count(),4);assert.match(await card.locator('.orderMoney-gain dd,.orderMoney-loss dd').innerText(),/₼/);
   const file=out+'/live-admin-masked-'+width+'.png';await card.screenshot({path:file,mask:[card.locator('[data-order-line-fields],.paymentOrderCustomer'),card.locator('.paymentOrderCardDetails>dl>div').filter({hasText:'Müştəri'})]});proof.screens.push(file);
   await card.getByRole('button',{name:'Status üçün paylaş',exact:true}).click();const dialog=page.locator('.orderStatusShareDialog[open]');await dialog.locator('a[download]:visible').waitFor({timeout:60000});assert.equal(await dialog.locator('img').evaluate(n=>n.naturalWidth===1080&&n.naturalHeight===1920),true);
   const screenshot=out+'/live-preview-'+width+'.png';await dialog.screenshot({path:screenshot});proof.screens.push(screenshot);await page.keyboard.press('Escape');assert.equal(blocked.length,0);await page.close();
  }
  proof.fourFinanceRows=true;proof.pngDimensions='1080x1920';proof.privatePayloadExcluded=true;fs.writeFileSync(out+'/live-proof.json',JSON.stringify(proof,null,2));console.log(JSON.stringify(proof));
 }
}finally{await ctx.request.post('/api/logout',{data:{}}).catch(()=>{});await browser.close();}
