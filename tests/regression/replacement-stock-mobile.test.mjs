import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const playwright=process.env.MIRPANEL_PLAYWRIGHT;
const {chromium}=await import(playwright?(playwright.startsWith('file:')?playwright:pathToFileURL(playwright).href):'playwright');
const assets=new Set(['ready-stock-browser.js','problem-stock-admin.js','problem-stock-modal.css','admin-mobile-v2.js','admin-mobile-v2.css','admin.css','ready-stock-admin.css']);
const server=createServer(async(req,res)=>{
 const name=new URL(req.url,'http://localhost').pathname.slice(1);
 if(!name){
  res.setHeader('Content-Type','text/html; charset=utf-8');
  return res.end(`<!doctype html><html><meta name="viewport" content="width=device-width,initial-scale=1">
   <link rel="stylesheet" href="/admin.css"><link rel="stylesheet" href="/ready-stock-admin.css"><link rel="stylesheet" href="/admin-mobile-v2.css">
   <main class="workspace"><button id="open">Open replacement</button></main>
   <script defer src="/admin-mobile-v2.js"></script><script type="module">
   import {createStockBrowser} from '/ready-stock-browser.js';
   import {openProblemStock} from '/problem-stock-admin.js';
   const rows=['alpha','beta'].map((id,i)=>({kind:'account',id,email:id+'@example.test',product:'Synthetic',plan:'1 month',bucket:'ready',manage:true,data:{createdAt:'2026-02-01T00:00:00Z',stock:i}}));
   window.requests=[];
   const stock=createStockBrowser({translate:x=>x,onAccountAction:(_row,action)=>{window.stockAction=action;},search:async(_product,q,sold)=>({matches:[],...(sold?{sold:{customerCount:2,results:[{type:'sale',id:'alpha',orderCode:'101',email:'numune@example.com',soldAt:'2026-02-01T00:00:00Z'},{type:'replacement',id:'beta',orderCode:'102',email:'numune@example.com',soldAt:'2026-02-02T00:00:00Z'}]}}:{})})});
   document.querySelector('main').append(stock.element);stock.update('capcut',rows);
   window.refreshStock=()=>stock.update('capcut',[rows[0],{...rows[1],data:{...rows[1].data,stock:42}}]);
   document.querySelector('#open').onclick=()=>openProblemStock({endpoint:'/mock',source:{id:'unit',kind:'account',productId:'capcut'},button:document.querySelector('#open'),translate:x=>x,productName:'Synthetic',api:async(_url,{body})=>{
    const r=JSON.parse(body);window.requests.push(r.action);
    if(r.action==='open')return {rows:[{deliveryId:'delivery',code:'101',customer:'Fixture',expiresOn:'2030-01-01'}]};
    if(r.action==='count')return {rows:[{deliveryId:'delivery',count:1}]};
    if(r.action==='reserve')return {rows:[{deliveryId:'delivery',id:'target',email:'numune@example.com',password:'Test-Pass-123',expiresAt:new Date(Date.now()+900000)}]};
    return {sent:0};
   }});
   </script></html>`);
 }
 if(!assets.has(name)){res.writeHead(204).end();return;}
 try{res.setHeader('Content-Type',name.endsWith('.css')?'text/css':'text/javascript');res.end(await readFile('mirpanel-admin/public/'+name));}
 catch{res.writeHead(404).end();}
});

test('ready stock action menu stays readable and dismissible at 375 and 1280 pixels',{timeout:30000},async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch(process.env.MIRPANEL_CHROME?{executablePath:process.env.MIRPANEL_CHROME}:process.platform==='win32'?{channel:'chrome'}:{});
 try{
  for(const width of [375,1280]){
   const page=await browser.newPage({viewport:{width,height:800}});
   page.setDefaultTimeout(3000);
   await page.goto('http://127.0.0.1:'+server.address().port);
   const card=page.locator('[data-stock-record="account:alpha"]');
   const trigger=card.locator('.readyAccountActionsMenu [aria-label]');
   const menu=card.locator('.readyAccountActionsItems');
   await trigger.click();
   const bounds=await menu.boundingBox();
   assert(bounds.width>=200&&bounds.x>=0&&bounds.x+bounds.width<=width);
   assert((await menu.getByRole('button',{name:'Müştəriyə ver'}).boundingBox()).width>=180);
   assert.equal(await menu.getByRole('button',{name:'Sil',exact:true}).evaluate(n=>getComputedStyle(n).whiteSpace),'nowrap');
   if(process.env.MIRPANEL_STOCK_MENU_SHOTS)await page.screenshot({path:join(process.env.MIRPANEL_STOCK_MENU_SHOTS,`stock-menu-${width}.png`)});
   await page.keyboard.press('Escape');await menu.waitFor({state:'hidden'});
   await trigger.click();
   await page.mouse.click(5,790);await menu.waitFor({state:'hidden'});
   await trigger.click();
   await menu.getByRole('button',{name:'Məlumatı kopyala'}).click();
   assert.equal(await page.evaluate(()=>window.stockAction),'copy');
   await menu.waitFor({state:'hidden'});
   await page.close();
  }
 }finally{await browser.close();await new Promise(r=>server.close(r));}
});

test('mobile stock refresh preserves card identity, sold search and stock reservation cancellation',{timeout:30000},async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch(process.env.MIRPANEL_CHROME?{executablePath:process.env.MIRPANEL_CHROME}:process.platform==='win32'?{channel:'chrome'}:{});
 try{
  const page=await browser.newPage({viewport:{width:390,height:800}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port);await page.locator('[data-stock-record="account:alpha"]').waitFor();
  await page.evaluate(()=>{window.firstCard=document.querySelector('[data-stock-record="account:alpha"]');window.refreshStock();});
  assert(await page.evaluate(()=>window.firstCard===document.querySelector('[data-stock-record="account:alpha"]')),'mobile refresh replaced unchanged card');
  await page.locator('[data-stock-tab=sold]').click();
  await page.locator('input[type=search]').fill('numune');
  await page.locator('.readyStockRecord.is-sold').first().waitFor();
  assert.equal(await page.getByText(/müştəriyə verilib/).count(),0);
  assert.equal(await page.locator('.readyStockSearchCard').count(),2);
  assert.equal(await page.getByText('✅ Hazırda müştəridədir',{exact:true}).count(),2);
  await page.locator('#open').click();
  const dialog=page.locator('.problemStockDialog');
  await dialog.getByRole('button',{name:'✗ Hesab həqiqətən xarabdır'}).click();
  await dialog.getByText('Stokda uyğun hesab: 1',{exact:true}).waitFor();
  await dialog.getByRole('button',{name:'📦 Stokdan'}).click();
  await dialog.getByText('Stok məlumatları dolduruldu.',{exact:true}).waitFor();
  assert.equal(await dialog.locator('input[name=email]').inputValue(),'numune@example.com');
  const box=await dialog.boundingBox();assert.equal(Math.round(box.width),390);assert(box.height<=800*.7+1);assert.equal(Math.round(box.y+box.height),800);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await dialog.locator('.mpMobileDialogClose:visible').count(),0);
  await dialog.locator('.problemStockHeading button').click();
  await page.waitForFunction(()=>window.requests.includes('release'));
  assert(!await page.evaluate(()=>window.requests.includes('send')));
  assert.deepEqual(errors,[]);
 }finally{await browser.close();await new Promise(r=>server.close(r));}
});
