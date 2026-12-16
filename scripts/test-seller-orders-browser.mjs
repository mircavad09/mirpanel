import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const assets=new Set(['team-seller-finance.js','team-seller-balance.js','team-seller-finance.css','admin.css','synthetic.svg']);
const server=http.createServer(async(req,res)=>{
 const path=new URL(req.url,'http://fixture').pathname;
 if(path==='/synthetic.svg'){res.setHeader('content-type','image/svg+xml');return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="48" height="36"><rect width="48" height="36" rx="5" fill="#121212"/><text x="17" y="27" fill="#f35" font-size="24">N</text></svg>');}
 if(assets.has(path.slice(1))){res.setHeader('content-type',path.endsWith('.js')?'text/javascript':'text/css');return res.end(await fs.readFile('mirpanel-admin/public'+path));}
 res.setHeader('content-type','text/html; charset=utf-8');
 res.end(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/admin.css"><div style="padding:12px"><section id="orders"></section></div>
 <script type="module">
 import {mountSellerOrderTabs} from '/team-seller-finance.js';
 const money={USD:[9,7,2],INR:[720,560,160],PKR:[2520,1960,560]};
 const order={id:'synthetic',code:'SINAQ',state:'completed',createdAt:'2026-12-13T22:00:00Z',completedAt:'2026-12-13T22:41:00Z',day:'2026-12-14',customer:{name:'Synthetic Customer',id:'1001'},lines:[{id:'netflix',title:'Netflix',plan:'1 month',quantity:1,image:'/synthetic.svg',money}]};
 const request=async path=>{
   const tab=new URL(path,location.href).searchParams.get('tab');
   const pending=tab==='pending',cancelled=tab==='cancelled';
   return {currency:'INR',today:order.day,month:'2026-12',counts:{pending:1,today:1,all:1,cancelled:1},options:{products:[{id:'sample',title:'Synthetic product'}]},
    summary:{...money,count:1},
    items:[{...order,state:pending?'info':cancelled?'cancelled':'completed',canDeliver:pending,cancellation:cancelled?{actor:'customer',reason:'Sınaq səbəbi',at:order.createdAt}:null}],
    groups:[{...money,day:order.day,count:1}],report:pending||cancelled?null:{...money,count:1,breakdown:[{...money,productId:'netflix',title:'Netflix Şəxsi',plan:'1 ay',count:1}],archive:[{...money,month:'2026-11',count:1}]}};
 };
 mountSellerOrderTabs(document.querySelector('#orders'),request);
 </script>`);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port,out='outputs/seller-orders-segments';
await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try{
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(4000);
  await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{async writeText(value){window.copiedValue=value;}}}));
  await page.goto(origin);await page.getByText('№ SINAQ',{exact:true}).waitFor();
  assert.equal(await page.locator('[data-seller-tab]').count(),4);
  assert.deepEqual(await page.locator('[data-seller-tab] small').allTextContents(),['Pending','Today','All','Cancelled']);
  await page.locator('[data-seller-tab=today]').click();
  await page.locator('.sellerOrderBadge[data-state=completed]').getByText('✓ Completed',{exact:true}).waitFor();
  await page.getByRole('heading',{name:'Today · 14 December',exact:true}).waitFor();
  assert.equal(await page.locator('.teamOrderDayHead p').count(),0);
  const copy=page.locator('.sellerCompactNumber .sellerCopyButton');
  assert.equal(await copy.locator('svg').count(),1);assert.equal((await copy.boundingBox()).width,28);
  await copy.click();await page.getByText('Copied',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.copiedValue),'SINAQ');
  await page.getByText('Copied',{exact:true}).waitFor({state:'hidden'});
  await page.getByText('completed 02:41',{exact:true}).waitFor();
  await page.locator('.sellerOrderCard img').waitFor();
  assert.deepEqual(await page.locator('.sellerCurrentReport .sellerOrderMetric > small').allTextContents(),['Orders','Sales','Cost','Profit']);
  assert.equal(await page.locator('.sellerCurrentReport .sellerSecondCurrency').count(),0);
  await page.evaluate(()=>{window.MirpanelTeamPreferences={value:{second_currency:'PKR'}};});
  await page.locator('[data-seller-tab=today]').click();
  await page.locator('.sellerCurrentReport .sellerSecondCurrency').first().waitFor();
  assert.match(await page.locator('.sellerCurrentReport .sellerSecondCurrency').first().textContent(),/2.?520/);
  await page.getByText('Məhsul və plan üzrə ətraflı hesabat',{exact:true}).click();
  await page.getByText('Aylıq arxiv',{exact:true}).click();
  assert.equal(await page.locator('.sellerReportTable').count(),2);
  assert.equal(await page.locator('.sellerOrderSwitch').evaluate(n=>getComputedStyle(n).gridTemplateColumns.split(' ').length),4);
  assert.equal(await page.locator('.sellerCurrentReport .sellerOrderMetrics').evaluate(n=>getComputedStyle(n).gridTemplateColumns.split(' ').length),4);
  assert.equal(await page.locator('.sellerOrderDay').count(),1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.screenshot({path:out+'/seller-'+width+'.png',fullPage:true});
  await page.locator('[data-seller-tab=cancelled]').click();
  await page.getByText('Sınaq səbəbi',{exact:true}).waitFor();
  await page.close();
 }
 console.log('T9 PASS seller-orders-browser: 1440/390, report, localized date, Netflix card, cancellation');
}finally{await browser.close();await new Promise(r=>server.close(r));}
