import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';

test('V3 uses shared purchases and highlights on mobile and expands desktop packages without scrolling',async()=>{
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
  const errors=[],requests=[];let repeatTimes=0,unavailable=false;page.on('pageerror',e=>errors.push(e.message));
  const home=await readFile('index.html','utf8');
  const support=home.match(/<aside class="desktop-home-highlights"[\s\S]*?<\/aside>/)[0];
  await page.route('**/*',async route=>{
   const path=new URL(route.request().url()).pathname;
   if(path==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/desktop-header.css"><link rel="stylesheet" href="/product-page.css"><link rel="stylesheet" href="/home-sections.css"><body class="home-page"><div id="homePageView"><div id="hero-section"><section id="homeHero"><div id="heroSlider"></div>'+support+'</section></div></div><body><script>window.MirpanelInventory={storefrontFigures:()=>[{href:"/mehsul/spotify-premium",available:true,count:50}]};</script><script type="module">import {mountRecentPurchases,mountHighlights} from "/desktop-purchases.js";mountRecentPurchases(document.createElement("nav"));mountHighlights();</script>'});
   if(path==='/api/community/recent-purchases'){requests.push(path);return route.fulfill(unavailable?{status:503,json:{}}:{json:{purchases:Array.from({length:50},(_,i)=>({name:'Long Fixture N.',title:'Spotify Premium (Öz hesabınız)',href:'/mehsul/spotify-premium',image:'/example.png',at:new Date(Date.now()-1000*i).toISOString()}))}});}
   if(path==='/api/community/storefront-highlights'){const item={title:'Long Fixture Product Name',href:'/mehsul/spotify-premium',image:'/example.png',price:5.49};return route.fulfill({json:{featured:item,repeat:repeatTimes?{...item,times:repeatTimes}:item}});}
   if(/\.(?:css|m?js|svg)$/.test(path))return route.fulfill({body:await readFile('.'+path),contentType:path.endsWith('.css')?'text/css':path.endsWith('.svg')?'image/svg+xml':'text/javascript'});
   return route.fulfill({status:204});
  });
  await page.goto('http://127.0.0.1:47725/');
  for(const width of [360,390,430,768]){
   await page.setViewportSize({width,height:844});
   const ticker=page.locator('.home-mobile-purchases');await ticker.waitFor({timeout:4000});
   assert.equal((await ticker.boundingBox()).height,44);
   assert.equal(await ticker.locator('.desktop-purchases-group').first().locator('a').count(),50);
   const logo=ticker.locator('img').first();assert.equal((await logo.boundingBox()).width,28);assert.equal((await logo.boundingBox()).height,28);assert.match(await logo.getAttribute('src'),/spotify\.svg/);
   assert.equal(await page.locator('.desktop-home-highlight').count(),2);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
  assert.equal(requests.length,1);
  const label=page.locator('.desktop-home-highlight.repeat .desktop-highlight-label');assert.equal(await label.textContent(),'Ən çox alınan');
  const own=async id=>page.evaluate(async id=>{window.mirpanelAccountProfile={id};const {mountHighlights}=await import('/desktop-purchases.js');mountHighlights();},id);
  await own('signed-no-purchases');await page.waitForFunction(()=>document.querySelector('.desktop-home-highlights')?.dataset.owner==='signed-no-purchases');assert.equal(await label.textContent(),'Ən çox alınan');
  repeatTimes=3;await own('signed-repeat');await page.waitForFunction(()=>document.querySelector('.desktop-home-highlights')?.dataset.owner==='signed-repeat');assert.equal(await label.textContent(),'Yenidən al');
  await page.setViewportSize({width:1920,height:1080});
  await page.evaluate(async()=>{document.body.insertAdjacentHTML('beforeend','<div id="productPageView" class="product-page-root"><div id="pp-plans-container">'+Array.from({length:8},(_,i)=>`<button class="pp-plan-label" type="button">Package ${i+1}</button>`).join('')+'</div></div>');const {mountPlanScroll}=await import('/product-plan-scroll.mjs');mountPlanScroll(document.querySelector('#pp-plans-container'));});
  await page.waitForFunction(()=>document.querySelectorAll('.pp-plan-label[data-v3-plan-folded]').length===4);
  const rows=page.locator('.pp-plan-label:visible');assert.equal(await rows.count(),4,JSON.stringify(await page.locator('#pp-plans-container').evaluate(n=>({width:innerWidth,style:getComputedStyle(n.lastElementChild).display,sheets:[...document.styleSheets].map(s=>s.href)}))));
  await page.getByRole('button',{name:'Daha 4 paket ↓'}).click();assert.equal(await rows.count(),8);
  assert.equal(await page.locator('#pp-plans-container').evaluate(n=>n.scrollHeight<=n.clientHeight+1),true);
  assert.deepEqual(errors,[]);
  unavailable=true;await page.setViewportSize({width:390,height:844});await Promise.all([page.waitForResponse(r=>r.url().endsWith('/api/community/recent-purchases')&&r.status()===503),page.reload()]);
  assert.equal(await page.locator('.home-mobile-purchases').isVisible(),false);assert.equal(await page.locator('#homeHero').isVisible(),true);
 }finally{await browser.close();}
});
