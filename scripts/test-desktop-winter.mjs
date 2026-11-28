import fs from 'node:fs';import http from 'node:http';import path from 'node:path';import zlib from 'node:zlib';import assert from 'node:assert/strict';
import {extractAdminState} from '../mirpanel-admin/core.mjs';
import {chromium,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const data=extractAdminState(fs.readFileSync('app.js','utf8')),out='outputs/desktop-winter';fs.mkdirSync(out,{recursive:true});let checks=0;
const eq=(a,b)=>{assert.deepEqual(a,b);checks++;};
const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://local');let file=u.pathname==='/'?'index.html':u.pathname==='/mehsul'?'mehsul.page':u.pathname.slice(1);if(u.pathname.startsWith('/community-assets/'))file='mirpanel-admin/community/public/'+u.pathname.slice(18);
 try{if(file.includes('..'))throw Error();const b=fs.readFileSync(file);res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp'})[path.extname(file)]||'text/html; charset=utf-8');res.end(b);}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
try{for(const engine of [chromium,webkit]){const browser=await engine.launch({headless:true,...(engine===chromium?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{})});
 try{for(const width of [320,390,430,1024,1280,1440,1920]){
  const page=await browser.newPage({viewport:{width,height:1000}}),requests=[],errors=[];await page.clock.install();await page.addInitScript(()=>{const set=window.setTimeout,clear=window.clearTimeout,ids=new Set();window.__winterTimers=ids;window.setTimeout=(fn,ms,...args)=>{let id;const tracked=new Error().stack.includes('/snow.js');id=set(()=>{ids.delete(id);fn(...args);},ms);if(tracked)ids.add(id);return id;};window.clearTimeout=id=>{ids.delete(id);return clear(id);};});page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/snow\.js|winter-decor|\/winter\//.test(r.url()))requests.push(new URL(r.url()).pathname);});
  await page.route('**/*',r=>{const u=new URL(r.request().url()),json=d=>r.fulfill({json:d});
   if(u.pathname==='/api/payments/inventory')return json({products:data.products.map(p=>({productId:p.id,available:20,scope:'product',canOrder:true,plans:p.plans.map((_,i)=>({planKey:String(i),active:true,tracked:true,available:20,canOrder:true}))}))});
   if(u.pathname==='/api/payments/shop/quote')return json({items:[],totalCents:0,balanceCents:0});
   if(u.pathname.startsWith('/api/'))return json({});
   if(u.origin!==origin)return r.abort();return r.continue();});
  for(const url of ['/','/mehsul']){
   await page.goto(origin+url,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>!!document.querySelector('.site-header'));
   if(width<1000){await page.clock.runFor(12000);eq(requests.length,0);eq(await page.locator('#mirpanel-winter,#mirpanel-winter-flight').count(),0);eq(await page.evaluate(()=>__winterTimers.size),0);continue;}
   await page.locator('#mirpanel-winter').waitFor({state:'attached'});await page.waitForFunction(()=>!!document.querySelector('link[data-winter-style]')?.sheet);
   eq(await page.locator('#mirpanel-winter').count(),1);eq(await page.locator('#mirpanel-winter-flight').count(),1);
   eq(await page.locator('#mirpanel-winter').evaluate(n=>getComputedStyle(n).pointerEvents),'none');eq(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   eq(await page.locator('.winter-sign').isVisible(),width>=1760);
   await page.clock.runFor(10500);await page.waitForFunction(()=>document.querySelector('#mirpanel-winter-flight').getAnimations().length===1);
   const variants=[];
   for(let i=0;i<3;i++){
    await page.waitForFunction(()=>document.querySelector('#mirpanel-winter-flight').getAnimations().length===1);const flight=page.locator('#mirpanel-winter-flight');variants.push(await flight.evaluate(n=>({direction:n.dataset.direction,path:n.dataset.path,duration:n.getAnimations()[0].effect.getTiming().duration,facing:n.style.getPropertyValue('--winter-facing')})));
    eq(await flight.evaluate(n=>getComputedStyle(n).pointerEvents),'none');
    if(width===1920&&url==='/'){await flight.evaluate(n=>{n.getAnimations()[0].pause();n.getAnimations()[0].currentTime=2000;});await page.screenshot({path:`${out}/${engine.name()}-${width}-flight-${i}.png`});}
    await flight.evaluate(async n=>{const a=n.getAnimations()[0];a.finish();await a.finished;});await page.clock.runFor(50);await page.waitForFunction(()=>document.querySelector('#mirpanel-winter-flight').hidden);await page.clock.runFor(6100);
   }
   eq(variants.map(x=>x.direction),['right','left','right']);eq(variants.map(x=>x.path),['horizontal','diagonal','diagonal']);eq(variants.every(x=>x.duration===4000),true);eq(variants.map(x=>x.facing),['1','-1','1']);
   eq(await page.evaluate(()=>__winterTimers.size<=1),true);
   if(width===1920&&url==='/'){
    await page.locator('#cartHeaderLink').click();await page.locator('dialog.mir-cart-drawer[open]').waitFor();eq(await page.locator('#mirpanel-winter-flight').evaluate(n=>n.hidden),true);eq(await page.evaluate(()=>__winterTimers.size),0);await page.getByRole('button',{name:'Səbəti bağla',exact:true}).click();await page.clock.runFor(300);
    await page.locator('#aiSupportToggle').click();await page.locator('#aiSupportPanel').waitFor();eq(await page.locator('#mirpanel-winter-flight').evaluate(n=>n.hidden),true);await page.locator('#aiSupportClose').click();await page.clock.runFor(300);
   }
   // Actual native dialog, cart and support layers hide and stop the flight.
   await page.evaluate(()=>{const d=document.createElement('dialog');d.id='winterTestDialog';d.textContent='İzolə edilmiş pəncərə';document.body.append(d);d.showModal();});await page.waitForFunction(()=>document.querySelector('#mirpanel-winter-flight').hidden);eq(await page.locator('#mirpanel-winter-flight').evaluate(n=>n.getAnimations().length),0);await page.evaluate(()=>document.getElementById('winterTestDialog').remove());
   await page.emulateMedia({reducedMotion:'reduce'});await page.clock.runFor(15000);eq(await page.locator('#mirpanel-winter-flight').evaluate(n=>n.getAnimations().length),0);eq(await page.evaluate(()=>__winterTimers.size),0);eq(await page.locator('#mirpanel-winter').count(),1);await page.emulateMedia({reducedMotion:'no-preference'});
   // Simulated visibility transition checks handler cleanup without claiming a physical device.
   await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));});await page.clock.runFor(15000);eq(await page.locator('#mirpanel-winter-flight').evaluate(n=>n.getAnimations().length),0);await page.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));});
   await page.setViewportSize({width:390,height:844});await page.waitForFunction(()=>!document.getElementById('mirpanel-winter'));await page.clock.runFor(15000);eq(await page.locator('#mirpanel-winter-flight').count(),0);eq(await page.evaluate(()=>__winterTimers.size),0);await page.setViewportSize({width,height:1000});await page.locator('#mirpanel-winter').waitFor({state:'attached'});eq(await page.locator('#mirpanel-winter').count(),1);
   if(url==='/')await page.screenshot({path:`${out}/${engine.name()}-${width}.png`});
   await page.evaluate(()=>{history.pushState({},'','/hesab');dispatchEvent(new Event('mirpanel:route-change'));});eq(await page.locator('#mirpanel-winter').count(),0);await page.evaluate(()=>{history.pushState({},'','/');dispatchEvent(new Event('mirpanel:route-change'));});await page.locator('#mirpanel-winter').waitFor({state:'attached'});
  }
  eq(errors,[]);await page.close();console.log(JSON.stringify({engine:engine.name(),width,mobileAssetRequests:width<1000?requests.length:undefined,scoped:true}));
 }
 }finally{await browser.close();}}
const files=['snow.js','winter-decor.css','assets/winter/forest.svg','assets/winter/sign.svg','assets/winter/sleigh.svg'];console.log(JSON.stringify({checks,resources:files.map(file=>({file,bytes:fs.statSync(file).size,gzip:zlib.gzipSync(fs.readFileSync(file)).length})),productionWrites:0}));
}finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
