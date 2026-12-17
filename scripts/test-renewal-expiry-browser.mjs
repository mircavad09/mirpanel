import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';

const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 for(const width of [375,1280]){
  const page=await browser.newPage({viewport:{width,height:860}});
  page.setDefaultTimeout(6000);
  await page.clock.install({time:new Date('2026-12-17T10:00:00+04:00')});
  await page.route('https://renewal.test/**',async route=>{
   const path=new URL(route.request().url()).pathname;
   if(path==='/admin')return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
    <link rel="stylesheet" href="/admin.css"><div id="paymentOrdersView">
    <button data-payment-order-tab="renewals">Yenilənənlər</button><div id="paymentOrdersStatus"></div><div id="paymentOrdersList"></div></div>
    <script>window.toast=()=>{};window.api=async url=>url.includes('/community/renewals?')?
     {rows:[{title:'Synthetic Prime',plan:'1 ay',sourceOrderCode:'25001',dueAt:'2026-12-20T10:00:00+04:00',periodUnit:'months',periodCount:1,status:'Gözləyir',customer:'Sınaq'}],
     counts:{all:1},page:1,pages:1,total:1,policies:[]}: {orders:[],counts:{},filters:{products:[],plans:[],methods:[]},pagination:{page:1,totalPages:1},permissions:{},selection:{ids:[]}};</script>
    <script src="/payment-admin.js"></script>`});
   if(path==='/admin.css'||path==='/payment-admin.js')return route.fulfill({contentType:path.endsWith('.css')?'text/css':'text/javascript',body:await readFile('mirpanel-admin/public'+path)});
   return route.fulfill({status:404});
  });
  await page.goto('https://renewal.test/admin');
  await page.locator('[data-payment-order-tab="renewals"]').click();
  const box=page.locator('.renewalExpiry');
  assert.equal(await box.locator('time').textContent(),'Bitir: 20.12.2026, Bakı vaxtı');
  assert.equal(await box.locator('[data-urgency]').getAttribute('data-urgency'),'normal');
  const bounds=await page.locator('.hasExpiry').evaluate(node=>{
   const text=node.children[0].getBoundingClientRect(),date=node.children[1].getBoundingClientRect();
   return {below:date.top>=text.bottom,right:date.left>=text.right,overflow:document.documentElement.scrollWidth>innerWidth};
  });
  assert.equal(width<600?bounds.below:bounds.right,true);
  assert.equal(bounds.overflow,false);
  console.log('PASS renewal card '+width+' px');
  await page.close();
 }
}finally{await browser.close();}
