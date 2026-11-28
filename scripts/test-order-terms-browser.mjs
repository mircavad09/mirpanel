import fs from 'node:fs';
import http from 'node:http';
import assert from 'node:assert/strict';
import {createOrderTermsReader} from '../mirpanel-admin/order-terms.mjs';
import {chromium,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const products=['canva','prime'].map(id=>({id,title:id==='canva'?'Canva Premium':'Amazon Prime Video',active:true,confirmationModal:{enabled:true,description:'Published '+id+' terms'},plans:[1,6,12].map(months=>({id:id+'-'+months,label:months+' aylıq',price:months+1,formFields:[{key:'email',type:'email',label:'Email',required:true}]}))}));
let mode='ok',calls=0,quoteCalls=0,writes=0,checks=0,delay=0;
const reader=createOrderTermsReader({catalog:async()=>({products}),ttl:0});
const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value));};
const server=http.createServer(async(req,res)=>{try{
 const u=new URL(req.url,'http://local'),p=u.pathname;
 if(p==='/api/payments/shop/terms'){
  calls++;if(mode==='timeout')return;
  if(delay)await new Promise(r=>setTimeout(r,delay));
  if(mode==='html'){res.writeHead(503,{'Content-Type':'text/html'});return res.end('<h1>Unavailable</h1>');}
  if(mode==='invalid')return json(res,200,{items:[]});
  if(Number(mode))return json(res,Number(mode),{error:'Synthetic read failure',code:'ORDER_TERMS_SOURCE_UNAVAILABLE',requestId:'11111111-1111-4111-8111-111111111111'});
  return json(res,200,await reader(u.searchParams.get('productId'),Number(u.searchParams.get('planIndex'))));
 }
 if(p==='/api/payments/shop/quote'){quoteCalls++;return json(res,503,{error:'Synthetic inventory database unavailable'});}
 if(req.method!=='GET'){writes++;return json(res,405,{error:'No writes in this fixture'});}
 if(p.startsWith('/api/'))return json(res,200,{});
 if(p==='/test'){
  res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(`<!doctype html><meta name="viewport" content="width=device-width"><style>body{margin:0;background:#090909;color:#fff;font:16px system-ui}main{padding:14px;min-height:2400px}</style><main><a href="/test?again=1">Daxili keçid</a><div id="pp-plans-container">${[1,6,12].map((m,i)=>`<button class="pp-plan-label" onclick="currentPlanIdx=${i}">${m} aylıq</button>`).join('')}</div><button id="pp-order-btn">İndi al</button><button id="cartAddProduct">Səbətə əlavə et</button></main><script>const DATA={products:${JSON.stringify(products)}};let currentProduct=DATA.products.find(p=>p.id===${JSON.stringify(u.searchParams.get('product')||'canva')}),currentPlanIdx=0;const saved=[{productId:'existing',quantity:2}];window.MirpanelCart={apiVersion:7,read:()=>saved,checkout:()=>saved,set(){},clear(){},commitDraft(){throw Error('Unexpected draft')},open(){}};</script>${u.searchParams.has('direct')?'<script type="module">import {startCartEntry} from "/community-assets/cart-entry.js";for(const id of ["pp-order-btn","cartAddProduct"])document.getElementById(id).onclick=()=>startCartEntry(currentProduct,currentProduct.plans[currentPlanIdx]);window.entryReady=true;</script>':'<script src="/order-confirmation.js"></script>'}`);
 }
 const file=p.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+p.slice(18):p.slice(1);
 if(file.includes('..')||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}
 res.setHeader('Content-Type',/\.m?js$/.test(file)?'text/javascript':file.endsWith('.css')?'text/css':'image/png');res.end(fs.readFileSync(file));
}catch(e){json(res,e.status||503,{error:'Synthetic source unavailable',code:e.code});}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const eq=(a,b)=>{assert.deepEqual(a,b);checks++;};
fs.mkdirSync('outputs/order-terms',{recursive:true});
try{for(const engine of [chromium,webkit]){
 const browser=await engine.launch({headless:true,...(engine===chromium?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{})});
 try{for(const width of [320,390,430,1440]){
  const page=await browser.newPage({viewport:{width,height:844},hasTouch:width<500});page.setDefaultTimeout(7000);mode='ok';delay=0;
  for(const product of ['canva','prime']){
   await page.goto(origin+'/test?product='+product);await page.waitForFunction(()=>!!window.MirpanelCart);
   for(const i of [0,1,2]){
    await page.locator('.pp-plan-label').nth(i).click();
    for(const id of ['pp-order-btn','cartAddProduct']){
     await page.locator('#'+id).evaluate(b=>{b.click();b.click();});
     const dialog=page.locator('dialog.cart-entry[open]');await dialog.locator('.cart-entry-terms').waitFor();eq(await dialog.count(),1);
     eq(await dialog.getByRole('button',{name:'Təsdiqləyirəm'}).isDisabled(),true);
     await dialog.getByRole('checkbox').check();await dialog.getByRole('button',{name:'Təsdiqləyirəm'}).click();
     await dialog.getByRole('textbox',{name:'Email'}).fill('synthetic@example.invalid');
     eq(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
     if(product==='canva'&&i===0&&id==='pp-order-btn')await page.screenshot({path:`outputs/order-terms/${engine.name()}-${width}.png`});
     await dialog.getByRole('button',{name:'Bağla'}).click();await page.waitForFunction(()=>!document.querySelector('dialog.cart-entry'));eq(await page.evaluate(()=>document.body.classList.contains('orderConfirmationActive')),false);
    }
   }
  }
  await page.mouse.wheel(0,600);await page.waitForFunction(()=>scrollY>0);eq(await page.evaluate(()=>MirpanelCart.read()[0].quantity),2);
  await page.reload();await page.locator('#pp-order-btn').click();await page.locator('.cart-entry-terms').waitFor();await page.keyboard.press('Escape');
  console.log(JSON.stringify({engine:engine.name(),width,products:2,packages:3,bothButtons:true,noOverflow:true,closeScroll:true}));await page.close();
 }
 // Real read deadline and bounded retry, without changing the financial API.
 const page=await browser.newPage({viewport:{width:390,height:844}});page.setDefaultTimeout(14000);
 for(const failure of ['401','403','429','500','503','html','invalid','timeout']){
  mode=failure;calls=0;await page.goto(origin+'/test?direct=1');await page.waitForFunction(()=>window.entryReady);await page.locator('#pp-order-btn').click();
  const dialog=page.locator('dialog.cart-entry[open]');await dialog.locator('.cart-entry-error').filter({hasText:failure==='401'||failure==='403'||failure==='429'?'Synthetic':'Sifariş şərtlərini almaq mümkün olmadı.'}).waitFor();
  eq(calls,['500','503','timeout'].includes(failure)?2:1);eq(await dialog.locator('.cart-entry-terms,input').count(),0);
  mode='ok';await dialog.getByRole('button',{name:'Yenidən cəhd et'}).click();await dialog.locator('.cart-entry-terms').waitFor();
  eq(await page.evaluate(()=>MirpanelCart.read()[0].quantity),2);await page.keyboard.press('Escape');
 }
 mode='ok';delay=350;await page.goto(origin+'/test');await page.locator('#cartAddProduct').click();await page.locator('.cart-entry-terms').waitFor();delay=0;
 await page.close();
 }finally{await browser.close();}
}eq(quoteCalls,0);eq(writes,0);console.log(JSON.stringify({checks,financialWrites:writes,quoteCalls,boundedRetry:true}));
}finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
