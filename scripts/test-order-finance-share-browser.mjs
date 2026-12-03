import fs from 'node:fs';import assert from 'node:assert/strict';import {spawn} from 'node:child_process';
import {chromium,firefox,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {orderShare,orderFinance} from '../mirpanel-admin/admin-order-presentation.mjs';
const out='../../outputs/order-finance-share-20261203';fs.mkdirSync(out,{recursive:true});
const fixture=spawn(process.execPath,['scripts/payment-orders-browser-fixture.mjs'],{env:{...process.env,PORT:'10087'},stdio:['ignore','pipe','pipe'],windowsHide:true});
await new Promise((resolve,reject)=>{fixture.stdout.on('data',b=>String(b).includes('Payment orders fixture')&&resolve());fixture.once('exit',reject);});
const logo=fs.readFileSync('assets/logo.png'),product=fs.readFileSync('uploads/products/free-fire-cover.webp');const results=[];
try{for(const [name,engine]of [['chrome',chromium],['firefox',firefox],['webkit',webkit]]){
 const browser=await engine.launch(engine===chromium?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{});
 try{for(const width of [320,390,430,1440]){
  const page=await browser.newPage({viewport:{width,height:width===320?568:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/admin/payment-orders/*/share-image?*',r=>r.fulfill({contentType:r.request().url().endsWith('logo')?'image/png':'image/webp',body:r.request().url().endsWith('logo')?logo:product}));
  await page.goto('http://127.0.0.1:10087');await page.locator('.navBtn[data-view=paymentOrders]').click();await page.locator('.paymentOrderAdminCard').first().waitFor();
  if(name==='chrome'&&width===390)await page.evaluate(()=>{window.sharedCalls=0;Object.defineProperty(navigator,'canShare',{value:()=>true});Object.defineProperty(navigator,'share',{value:async data=>{window.sharedCalls++;window.sharedFile={name:data.files[0].name,type:data.files[0].type};}});});
  const raw={amount:'24.99',currency:'AZN',status:'completed',payment_confirmed:true,payment_source:'epoint',product_id:'free-fire',product_title:'Free Fire',plan_name:'6160 Almaz',quantity:1,checkout_snapshot:{epointPayment:{paid:true,feeCents:75}},cost_price_snapshot:'21.78'};
  const finance=orderFinance(raw,{cost_price_snapshot:'21.78',profit_snapshot:'2.46',payment_fee_snapshot:'0.75'}),payload=orderShare(raw,[],true);
  await page.evaluate(({finance,payload})=>{const state=window.__fixtureState;state.pending=[{...state.pending[0],paymentConfirmed:true,status:'completed',finance,productTitle:'Free Fire',planName:'6160 Almaz'}];const original=window.api;window.api=(path,options)=>path.endsWith('/status-share')?Promise.resolve(payload):original(path,options);}, {finance,payload});
  await page.locator('#paymentOrdersRefresh').click();const card=page.locator('.paymentOrderAdminCard').first();if(await card.locator('[data-order-toggle]').getAttribute('aria-expanded')!=='true')await card.locator('[data-order-toggle]').click();
  assert.equal(await card.locator('.paymentOrderMoney>div').count(),4);await card.locator('.orderMoney-gain dd').waitFor({timeout:5000}).catch(async e=>{console.log(JSON.stringify({name,width,finance:await card.locator('.paymentOrderMoney').innerText(),errors}));throw e;});assert.equal(await card.locator('.orderMoney-gain dd').evaluate(n=>getComputedStyle(n).color),'rgb(65, 223, 160)');
  const bounds=await card.evaluate(n=>({sw:n.scrollWidth,cw:n.clientWidth,over:[...n.querySelectorAll('*')].filter(e=>e.getBoundingClientRect().right>n.getBoundingClientRect().right+1).map(e=>[e.tagName,e.className,e.getBoundingClientRect().width])}));assert.ok(!bounds.over.length,JSON.stringify({name,width,bounds}));
  if(name==='chrome'&&[390,1440].includes(width))await card.screenshot({path:out+'/admin-fixture-'+width+'.png'});
  await card.getByRole('button',{name:'Status üçün paylaş',exact:true}).click();const dialog=page.locator('.orderStatusShareDialog[open]');await dialog.locator('a[download]:visible').waitFor({timeout:30000});
  assert.equal(await dialog.locator('img').evaluate(n=>n.naturalWidth===1080&&n.naturalHeight===1920),true);assert.equal(await dialog.evaluate(n=>n.getBoundingClientRect().width<=innerWidth-30&&n.getBoundingClientRect().height<=innerHeight-30),true);
  const download=page.waitForEvent('download');await dialog.getByText('Şəkli yüklə',{exact:true}).click();const file=await download;if(name==='chrome'&&width===1440)await file.saveAs(out+'/status-sample-1080x1920.png');
  if(name==='chrome'&&width===390){assert.equal(await page.evaluate(()=>window.sharedCalls),0);await dialog.getByRole('button',{name:'Paylaş',exact:true}).click();assert.equal(await page.evaluate(()=>window.sharedCalls),1);assert.deepEqual(await page.evaluate(()=>window.sharedFile),{name:'mirpanel-status.png',type:'image/png'});}
  if(name==='chrome'&&[390,1440].includes(width))await dialog.screenshot({path:out+'/preview-fixture-'+width+'.png'});await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
  // Error leaves the card unchanged, without a fake downloadable result.
  await page.route('**/api/admin/payment-orders/*/share-image?*',r=>r.fulfill({status:503,body:'Unavailable'}));
  await card.getByRole('button',{name:'Status üçün paylaş',exact:true}).click();await page.getByText(/Şəkil hazırlana bilmədi/).waitFor();assert.equal(await page.locator('.orderStatusShareDialog a[download]').isVisible(),false);await page.keyboard.press('Escape');
  const calls=await page.evaluate(()=>window.__fixtureState.calls);assert.equal(calls.filter(x=>x.method!=='GET').length,0);assert.deepEqual(errors,[]);
  results.push({name,width,png:true,download:true,noWrites:true});await page.close();
 }}finally{await browser.close();}
}console.log(JSON.stringify({passed:results.length,results,synthetic:true}));
}finally{fixture.kill();}
