// /sifarislerim "Yeni məlumatı qeyd et": request shown on the order card, new password sent, status becomes "Təsdiq gözlənilir".
// Static page + mocked API (synthetic values only).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const read=n=>fs.readFileSync(new URL('../'+n,import.meta.url),'utf8');
const html=read('sifarislerim.html');
assert.ok(html.includes('/order-info-request.js?v=')&&html.includes('/order-info-request.css?v='),'orders page loads the info-request module');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 const page=await browser.newPage({viewport:{width:375,height:700}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 let posted=null,headers=null;
 await page.route('https://shop.test/**',async r=>{const u=new URL(r.request().url()),type=t=>t+'; charset=utf-8';
  if(u.pathname==='/')return r.fulfill({contentType:type('text/html'),body:'<!doctype html><html><head><link rel="stylesheet" href="/order-info-request.css"></head><body><article data-order-id="o1"><b>Sifariş 971</b></article><article data-order-id="o2"><b>Sifariş 972</b></article><script src="/order-info-request.js"></script></body></html>'});
  if(u.pathname==='/order-info-request.js')return r.fulfill({contentType:type('text/javascript'),body:read('order-info-request.js')});
  if(u.pathname==='/order-info-request.css')return r.fulfill({contentType:type('text/css'),body:read('order-info-request.css')});
  if(u.pathname==='/api/payments/my-orders/info-requests')return r.fulfill({contentType:'application/json',body:JSON.stringify({requests:[{orderId:'o1',status:'waiting_customer',statusLabel:'Məlumat gözlənilir',message:'Şifrəniz yanlışdır. Yeni şifrəni yazın.',fields:['password']}]})});
  if(u.pathname==='/api/payments/my-orders/o1/info-request'){posted=r.request().postDataJSON();headers=r.request().headers();return r.fulfill({contentType:'application/json',body:'{"ok":true,"statusLabel":"Təsdiq gözlənilir"}'});}
  return r.fulfill({status:404,body:''});});
 await page.goto('https://shop.test/');
 const box=page.locator('[data-order-id="o1"] [data-info-request]');await box.waitFor();
 assert.equal(await page.locator('[data-order-id="o2"] [data-info-request]').count(),0,'only the requested order gets the box');
 assert.match(await box.innerText(),/Şifrəniz yanlışdır[\s\S]*Yeni şifrə/);assert.equal(await box.locator('.order-info-request-send').textContent(),'Davam et');
 assert.equal(await box.locator('input[name=email]').count(),0,'only the requested field');
 await page.screenshot({path:new URL('../outputs/team-panels-v2/customer-info-request-375.png',import.meta.url).pathname.slice(1)});
 await box.locator('input[name=password]').fill('Synthetic-pass-1');await box.locator('.order-info-request-send').click();
 await page.locator('[data-order-id="o1"] .order-info-request-done').waitFor();
 assert.deepEqual(posted,{password:'Synthetic-pass-1'});assert.equal(headers['content-type'],'application/json');
 assert.match(await page.locator('[data-order-id="o1"] .order-info-request-done').textContent(),/təhvil gözləyir/);
 assert.equal(await page.locator('[data-order-id="o1"] input').count(),0,'value not kept in the page');
 assert.deepEqual(errors,[]);
 console.log('PASS: order info request (customer page)');
}finally{await browser.close();}
