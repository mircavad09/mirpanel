import fs from 'node:fs';import assert from 'node:assert/strict';import {spawn,execFileSync} from 'node:child_process';
import {chromium,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const out='outputs/admin-order-compact-20261205';fs.mkdirSync(out,{recursive:true});
const baseline='2c46b595126fe3393efb40414ca965bb63cc629e',oldCss=execFileSync('git',['-c','safe.directory='+process.cwd(),'show',baseline+':mirpanel-admin/public/admin.css']),oldJs=execFileSync('git',['-c','safe.directory='+process.cwd(),'show',baseline+':mirpanel-admin/public/payment-admin.js']);
const server=spawn(process.execPath,['scripts/payment-orders-browser-fixture.mjs'],{env:{...process.env,PORT:'10092',MIRPANEL_ORDER_LATENCY:'1'},stdio:['ignore','pipe','pipe'],windowsHide:true});
await new Promise((resolve,reject)=>{server.stdout.on('data',s=>String(s).includes('Payment orders fixture')&&resolve());server.once('exit',reject);});
const items=[{title:'Spotify Premium (Öz hesabınız)',planName:'1 Ay (Öz hesabınızda aktiv edilir)',quantity:1,unitCents:549},{title:'CapCut Pro — uzun paket adı və əlavə təqdimat məlumatı',planName:'Çoxməhsullu sınaq paketi',quantity:2,unitCents:499},{title:'PlayStation Kod TL — Türkiyə',planName:'Sınaq nominalı',quantity:1,unitCents:1000}];
const finance={saleCents:549,costCents:384,feeCents:16,profitCents:null,profitReason:'Yekun maliyyə hesabatı hələ hazırlanmayıb'};
const samples=Array.from({length:6},(_,i)=>({id:'00000000-0000-4000-9000-'+String(990+i).padStart(12,'0'),orderCode:'TEST-'+(990+i),customerId:'synthetic-customer-'+i,customerName:'Nümunə müştəri',customerNumber:100+i,productTitle:items[0].title,planName:items[0].planName,items:i===2?items:[i===1?items[1]:items[0]],amount:5.49,currency:'AZN',createdAt:'2026-12-05T10:15:00.000Z',paymentSource:'epoint',paymentMethodLabel:'Epoint',paymentConfirmed:i!==5,status:i===1?'completed':i===4?'cancelled':i===5?'reviewing':'approved',deliveryPending:i===0||i===2||i===3,remainingDelivery:i===1?[0]:i===2?[1,2,1]:[1],finance:i===1?{saleCents:499,costCents:85,feeCents:15,profitCents:399}:i===3?{saleCents:549,costCents:null,costReason:'Maya məlum deyil. Mövcud təsdiqlənmiş qeyd gözlənilir.',feeCents:null,feeReason:'Komissiya qeydi yoxdur.',profitCents:null,profitReason:'Maliyyə məlumatları natamamdır.'}:finance,...(i===2?{supplierProgress:{reason:'Təchizatçının nəticəsi yoxlanılır. '+('Uzun xəbərdarlıq tam görünməlidir. '.repeat(8))}}:{}),...(i===4?{cancellation:{reason:'Sintetik ləğv səbəbi',refundCents:549,refundStatus:'wallet_refunded'}}:{}),auditHistory:[]}));
let metrics=[];
try{for(const engine of [chromium,webkit]){const browser=await engine.launch(engine===chromium?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{});try{for(const width of [320,390,430,1024,1440,1920]){
 const page=await browser.newPage({viewport:{width,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));let phase='before';
 await page.addInitScript(()=>{window.clipboardWrites=[];Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>window.clipboardWrites.push(t)}});});
 await page.route('**/admin.css',r=>r.fulfill({contentType:'text/css',body:phase==='before'?oldCss:fs.readFileSync('mirpanel-admin/public/admin.css')}));
 await page.route('**/payment-admin.js',r=>r.fulfill({contentType:'text/javascript',body:phase==='before'?oldJs:fs.readFileSync('mirpanel-admin/public/payment-admin.js')}));
 await page.route('**/api/admin/payment-orders/*/share-image?*',r=>r.fulfill({contentType:'image/png',body:fs.readFileSync('assets/logo.png')}));
 await page.goto('http://127.0.0.1:10092');await page.locator('.navBtn[data-view=paymentOrders]').click();await page.locator('.paymentOrderAdminCard').first().waitFor();
 await page.evaluate(samples=>{document.querySelector('#paymentOrdersView').classList.add('cmsWorkspace');document.querySelector('.main').style.marginInlineStart=innerWidth>950?'238px':'0';const archive=document.createElement('button');archive.className='paymentOrderTab';archive.dataset.paymentOrderTab='cancelled';archive.innerHTML='Ləğv edilənlər (<span id="paymentCancelledCount">0</span>)';document.querySelector('.paymentOrderTabs').append(archive);window.__fixtureState.all=samples;window.__fixtureState.expiring=samples;window.__fixtureState.pending=samples;window.__fixtureState.delivery=samples.filter(x=>x.deliveryPending);const original=window.api;window.api=(path,opts)=>path.endsWith('/status-share')?Promise.resolve({title:'Sınaq sifarişi',paid:true,delivered:false,amountCents:549,currency:'AZN',items:[{title:'Sınaq məhsulu',plan:'Sınaq paketi',quantity:1}]}):path.endsWith('/details')?Promise.resolve({lines:[0,1,2].map(index=>({index,fields:[{label:'E-poçt',value:'••••@example.test'},{label:'Şifrə / kod',value:'••••••••'},{label:'Təlimat',value:'Sintetik məlumat; şəxsi məlumat yoxdur.\nSətir keçidləri saxlanılır.'}]}))}):original(path,opts);},samples);
 await page.locator('#paymentOrdersRefresh').click();const cards=page.locator('.paymentOrderAdminCard');await page.getByText('№ TEST-995',{exact:true}).waitFor();
 for(const c of await cards.all())if(await c.locator('[data-order-toggle]').getAttribute('aria-expanded')!=='true')await c.locator('[data-order-toggle]').click();
 const first=cards.first(),before=(await first.boundingBox()).height;
 if(engine===chromium&&[390,1440].includes(width))await first.screenshot({path:out+'/before-'+width+'.png'});
 phase='after';await page.addStyleTag({content:fs.readFileSync('mirpanel-admin/public/admin.css','utf8')});
 // Labels are the only markup change; replay that presentation change without reinitializing event listeners.
 await page.evaluate(()=>{for(const dt of document.querySelectorAll('.paymentOrderMoney dt'))dt.textContent=({'Müştərinin ödədiyi məbləğ':'Ödənilən məbləğ','Məhsulun alış mayası':'Alış mayası','Ödəniş komissiyası':'Komissiya'})[dt.textContent]||dt.textContent;});
 for(const card of await cards.all()){
  assert(await card.evaluate(n=>n.scrollWidth<=n.clientWidth&&n.scrollHeight<=n.clientHeight+1));
  const b=await card.locator('.paymentOrderFinance').boundingBox();if(width>=1024){assert(b.width>=320&&b.width<=380,JSON.stringify({width,financeWidth:b.width}));assert((await card.boundingBox()).width>650,'desktop fixture must exercise full-width card');}
  const money=card.locator('.paymentOrderMoney>div');assert.equal(await money.count(),4);const a=await money.nth(0).boundingBox(),c=await money.nth(1).boundingBox(),d=await money.nth(2).boundingBox();assert(Math.abs(a.y-c.y)<1&&d.y>a.y);
  assert.equal(await card.locator('.paymentOrderFinance').evaluate(n=>getComputedStyle(n).borderTopWidth),'0px');
  const share=await card.getByRole('button',{name:'Status üçün paylaş',exact:true}).boundingBox();assert(share.width<b.width-10);
  assert(await card.locator('.paymentOrderCustomer').getAttribute('href').then(x=>x.includes('topupUser=synthetic-customer-')));
 }
 const after=(await first.boundingBox()).height;if(width>=1024)assert(after<before-40,JSON.stringify({before,after,width}));metrics.push({engine:engine.name(),width,before,after});
 if(engine===chromium&&[390,1440].includes(width)){await first.screenshot({path:out+'/after-'+width+'.png'});await cards.nth(2).screenshot({path:out+'/after-long-'+width+'.png'});}
 await first.locator('[data-copy-order-id]').click();assert.equal((await page.evaluate(()=>window.clipboardWrites)).at(-1),'TEST-990');
 await first.locator('[data-copy-order-fields]').first().click();assert((await page.evaluate(()=>window.clipboardWrites)).at(-1).includes('••••@example.test'));
 await first.getByRole('button',{name:'Status üçün paylaş',exact:true}).click();const shareDialog=page.locator('.orderStatusShareDialog[open]');await shareDialog.locator('a[download]:visible').waitFor();assert(await shareDialog.locator('img').evaluate(n=>n.naturalWidth===1080&&n.naturalHeight===1920));await page.keyboard.press('Escape');await shareDialog.waitFor({state:'detached'});
 await first.locator('[data-order-toggle]').click();assert.equal(await first.locator('.paymentOrderCardDetails').isVisible(),false);await first.locator('[data-order-toggle]').click();assert.equal(await first.locator('.paymentOrderCardDetails').isVisible(),true);
 await page.locator('[data-payment-pending-stage=delivery]').click();await page.locator('[data-cancel-fulfillment]').first().waitFor();assert(await page.locator('[data-order-delivery]').first().isEnabled());
 for(const tab of ['today','all','cancelled','expiring']){
  const prior=await cards.first().getAttribute('data-order-render-version');await page.locator('[data-payment-order-tab="'+tab+'"]').click();await page.waitForFunction(prior=>document.querySelector('.paymentOrderAdminCard')?.dataset.orderRenderVersion!==prior,prior);
  const card=cards.first();if(await card.locator('[data-order-toggle]').getAttribute('aria-expanded')!=='true')await card.locator('[data-order-toggle]').click();assert(await card.evaluate(n=>n.scrollWidth<=n.clientWidth));
  if(width>=1024){const left=await card.locator('.paymentOrderCardDetails>dl:not(.paymentCancellationArchive)').boundingBox(),right=await card.locator('.paymentOrderFinance').boundingBox();assert(Math.abs(left.y-right.y)<1,tab+' finance must be beside product');}
 }
 const calls=await page.evaluate(()=>window.__fixtureState.calls);assert.equal(calls.filter(c=>c.method!=='GET').length,0);assert.deepEqual(errors,[]);
 console.log(engine.name(),width,'PASS compact 2x2, long/multi/unknown/completed/pending, copy, customer ID, collapse, actions; no writes');await page.close();
 }}finally{await browser.close();}}
 fs.writeFileSync(out+'/metrics.json',JSON.stringify(metrics,null,2));
}finally{server.kill();}
