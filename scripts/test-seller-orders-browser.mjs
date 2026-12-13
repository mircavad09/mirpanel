import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const assets=new Set(['team-seller-finance.js','team-seller-finance.css','admin.css']);
const server=http.createServer(async(req,res)=>{
 const path=new URL(req.url,'http://fixture').pathname;
 if(assets.has(path.slice(1))){res.setHeader('content-type',path.endsWith('.js')?'text/javascript':'text/css');return res.end(await fs.readFile('mirpanel-admin/public'+path));}
 res.setHeader('content-type','text/html; charset=utf-8');
 res.end(`<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/admin.css"><div style="padding:12px"><section id="orders"></section></div>
 <script type="module">
 import {mountSellerOrderTabs} from '/team-seller-finance.js';
 const money={USD:[9,7,2],INR:[720,560,160],PKR:[2520,1960,560]};
 const order={id:'synthetic',code:'SINAQ',state:'completed',createdAt:'2026-12-14T06:00:00Z',day:'2026-12-14',customer:{name:'Sınaq müştərisi',id:'1001'},completedBy:'Sınaq satıcısı',bank:'Sınaq bankı',lines:[{id:'sample',title:'Sınaq məhsulu',plan:'1 ay',quantity:1,money}]};
 const request=async path=>{
   const tab=new URL(path,location.href).searchParams.get('tab');
   const pending=tab==='pending',cancelled=tab==='cancelled';
   return {currency:'INR',month:'2026-12',counts:{pending:1,today:1,all:1,cancelled:1},options:{products:[{id:'sample',title:'Sınaq məhsulu'}],plans:['1 ay'],banks:['Sınaq bankı']},
    items:[{...order,state:pending?'info':cancelled?'cancelled':'completed',canDeliver:pending,cancellation:cancelled?{actor:'customer',reason:'Sınaq səbəbi',at:order.createdAt,returnedCents:125}:null}],
    groups:[{...money,day:order.day,count:1}],report:pending||cancelled?null:{...money,count:1,breakdown:[],archive:[]}};
 };
 mountSellerOrderTabs(document.querySelector('#orders'),request);
 </script>`);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port,out='docs/seller-orders-checks';
await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try{
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(4000);
  await page.goto(origin);await page.getByText('№SINAQ',{exact:true}).waitFor();
  assert.equal(await page.locator('[data-seller-tab]').count(),4);
  await page.getByRole('button',{name:'Təhvil et'}).waitFor();
  await page.getByRole('button',{name:/Bu gün tamamlananlar/}).click();
  await page.getByRole('heading',{name:'Bu günün hesabatı'}).waitFor();
  await page.getByText('Sınaq müştərisi · #1001').waitFor();
  await page.getByText('Tamamladı: Sınaq satıcısı').waitFor();
  assert.equal(await page.locator('.sellerOrderSwitch').evaluate(n=>getComputedStyle(n).gridTemplateColumns.split(' ').length),width===390?2:4);
  assert.equal(await page.locator('.sellerOrderReport .sellerOrderMetrics').evaluate(n=>getComputedStyle(n).gridTemplateColumns.split(' ').length),width===390?2:4);
  assert.equal(await page.locator('.sellerOrderDay').count(),1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.screenshot({path:out+'/seller-'+width+'.png',fullPage:true});
  await page.getByRole('button',{name:/Ləğv edilənlər/}).click();
  await page.getByText('Müştəri ləğv etdi',{exact:true}).waitFor();
  await page.close();
 }
 console.log('T5 PASS seller-orders-browser: 1440/390, report, days, card details, cancellation');
}finally{await browser.close();await new Promise(r=>server.close(r));}
