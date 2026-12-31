import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('AS-2 shares the 1440 px storefront width and keeps the carousel controls over the image',async()=>{
 const [header,home,cards]=await Promise.all(['desktop-header.css','home-sections.css','catalog-card.css'].map(path=>readFile(path,'utf8')));
 assert.match(header,/--storefront-column:\s*min\(1440px,\s*calc\(100% - 40px\)\)/);
 assert.doesNotMatch(header+cards,/1240px/);
 assert.match(home,/aspect-ratio:\s*2\.4\s*\/\s*1/);
 assert.match(home,/--home-hero-gap:\s*16px/);
});

import {chromium,webkit} from 'playwright';
import catalogCard from '../../catalog-card.js';

test('AS-2 renders the signed-in balance control, ranked sales and available recommendations',{timeout:60000},async()=>{
 const products=Array.from({length:5},(_,i)=>({id:'p'+i,title:'Fixture '+i,plans:[{price:5+i}]}));
 const markup=products.map((p,i)=>catalogCard.render(p,i,'/mehsul/'+p.id,p.title,5+i,(5+i)+' ₼')).join('');
 for(const engine of [chromium,webkit]){
  const browser=await engine.launch(engine===chromium&&process.platform==='win32'?{channel:'chrome'}:{});
  try{
   const context=await browser.newContext({viewport:{width:1920,height:900}});
   const page=await context.newPage();
   await page.route('http://127.0.0.1:49382/**',async route=>{
    const {pathname}=new URL(route.request().url());
    if(pathname==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:
     '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/desktop-header.css"><link rel="stylesheet" href="/home-sections.css"><link rel="stylesheet" href="/catalog-card.css"><body class="home-page">'+
     '<header class="site-header"><div class="site-header-inner"><form class="site-header-search"><input></form><nav class="site-header-nav"></nav><div class="site-header-tools"><div class="account-header-controls"><button class="account-toggle">Test</button></div></div></div></header>'+
     '<section id="homeHero"><div id="heroSlider"><div class="slide active"><img alt="" data-banner-fit="cover"></div></div><aside class="desktop-home-highlights"><button class="desktop-home-highlight home-support-tile"><span class="home-support-state"></span></button></aside></section>'+
     '<main id="home-products"><div id="grid"><div class="home-section-grid">'+markup+'</div></div></main>'+
     '<script>window.mirpanelAccountProfile={id:"fixture",balanceCents:801}; window.MirpanelNavigation={go:path=>window.balanceTarget=path}; window.MirpanelInventory={storefrontFigures:()=>window.figures};window.figures=[{href:"/mehsul/p0",soldOut:true,available:false},{href:"/mehsul/p1",title:"Available fixture",available:true,count:20,price:7}];</script>'+
     '<script src="/catalog-card.js"></script><script src="/desktop-header.js"></script><script>const cards=document.querySelectorAll(".homeProductCard");cards.forEach((card,i)=>card.toggleAttribute("data-cart-available",i>0));MirpanelCatalogCard.paintSalesRank(cards,new Map([["p0",100],["p1",9],["p2",6],["p3",4],["p4",2]]));</script>'});
    if(pathname==='/api/community/storefront-highlights')return route.fulfill({json:{repeat:{href:'/mehsul/p0',title:'Sold fixture',price:8}}});
    if(/\.(css|js)$/.test(pathname))return route.fulfill({contentType:pathname.endsWith('.css')?'text/css':'text/javascript',body:await readFile('.'+pathname)});
    return route.fulfill({status:204});
   });
   await page.goto('http://127.0.0.1:49382/');
   await page.getByText('Available fixture').waitFor();
   assert.equal(await page.getByText('Sold fixture').count(),0);
   const plus=page.locator('.desktop-add-icon');
   await plus.waitFor();
   assert.equal(await plus.textContent(),'+');
   assert.deepEqual(await plus.evaluate(n=>{const css=getComputedStyle(n);return [css.color,css.backgroundColor,n.getBoundingClientRect().width];}),['rgb(23, 23, 23)','rgb(255, 210, 0)',22]);
   await plus.click();
   assert.equal(await page.evaluate(()=>window.balanceTarget),'/balans');
   assert.equal(await page.locator('[data-sales-top]').count(),3);
   assert.equal(await page.locator('[data-product-id="p0"]').getAttribute('data-sales-top'),null);
   const hero=await page.locator('#homeHero').boundingBox();
   const banner=await page.locator('#heroSlider').boundingBox();
   const side=await page.locator('.desktop-home-highlights').boundingBox();
   assert.equal(hero.width,1440);
   assert(Math.abs(banner.width-953)<4,JSON.stringify({hero,banner,side}));
   assert(Math.abs(banner.height-398)<4);
   assert(Math.abs(side.x-banner.x-banner.width-16)<1);
   await page.evaluate(()=>{window.figures=window.figures.map(p=>({...p,available:false}));window.dispatchEvent(new Event('mirpanel:storefront-figures'));});
   assert.equal(await page.locator('.desktop-home-highlight.repeat').count(),0);
  }finally{await browser.close();}
 }
});

test('AS-2 touch swipe moves the carousel without opening its link or reacting to a vertical drag',async()=>{
 const app=await readFile('app.js','utf8');
 const init=app.slice(app.indexOf('let disposeSlider;'),app.indexOf('window.initSlider = initSlider;'));
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await page.setContent('<div id="heroSlider" style="touch-action:pan-y"><a class="slide active" href="#one">One</a><a class="slide" href="#two">Two</a><a class="slide" href="#three">Three</a></div>');
  await page.addScriptTag({content:init+'\ninitSlider();'});
  const swipe=async(dx,dy)=>page.evaluate(([dx,dy])=>{
   const slide=document.querySelector('.slide.active');
   const emit=(type,x,y)=>slide.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerType:'touch',pointerId:21,isPrimary:true,clientX:x,clientY:y}));
   emit('pointerdown',180,30);emit('pointerup',180+dx,30+dy);
  },[dx,dy]);
  await swipe(-110,8);
  assert.equal(await page.locator('.slide.active').textContent(),'Two');
  await page.locator('.slide.active').dispatchEvent('click',{detail:1});
  assert.equal(new URL(page.url()).hash,'');
  await swipe(3,110);
  assert.equal(await page.locator('.slide.active').textContent(),'Two');
  await swipe(115,0);
  assert.equal(await page.locator('.slide.active').textContent(),'One');
  await page.locator('.slide.active').dispatchEvent('click',{detail:0});
  assert.equal(new URL(page.url()).hash,'#one');
 }finally{await browser.close();}
});
test('A focused banner link stays active until keyboard focus leaves it',async()=>{
 const app=await readFile('app.js','utf8');
 const init=app.slice(app.indexOf('let disposeSlider;'),app.indexOf('window.initSlider = initSlider;'));
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 try{
  const page=await browser.newPage();
  await page.clock.install();
  await page.setContent('<div id="heroSlider"><a class="slide active" href="#one">One</a><a class="slide" href="#two">Two</a></div><button id="outside">Outside</button>');
  await page.addScriptTag({content:init+'\ninitSlider();'});
  await page.keyboard.press('Tab');
  assert.equal(await page.locator('.slide:focus').count(),1);
  await page.clock.fastForward(5500);
  assert.equal(await page.locator('.slide:focus').getAttribute('aria-hidden'),'false');
  await page.locator('#outside').focus();
  await page.clock.fastForward(5500);
  assert.equal(await page.locator('.slide.active').textContent(),'Two');
 }finally{await browser.close();}
});
test('Reduced motion pauses banner rotation while preserving manual navigation',async()=>{
 const app=await readFile('app.js','utf8');
 const init=app.slice(app.indexOf('let disposeSlider;'),app.indexOf('window.initSlider = initSlider;'));
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 try{
  const page=await browser.newPage({reducedMotion:'reduce'});
  await page.clock.install();
  await page.setContent('<div id="heroSlider"><a class="slide active" href="#one">One</a><a class="slide" href="#two">Two</a></div>');
  await page.addScriptTag({content:init+'\ninitSlider();'});
  const active=page.locator('.slide.active');
  await page.clock.fastForward(5500);
  assert.equal(await active.textContent(),'One');
  await page.locator('.hero-next').click();
  assert.equal(await active.textContent(),'Two');
  await page.clock.fastForward(5500);
  assert.equal(await active.textContent(),'Two');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.waitForFunction(()=>document.querySelector('.hero-progress').getAnimations().length>0,null,{timeout:3000});
  await page.clock.fastForward(5500);
  assert.equal(await active.textContent(),'One');
 }finally{await browser.close();}
});
test('Catalog highlights only the current filter when a separate category page is linked',async()=>{
 const source=await readFile('catalog-listing.js','utf8');
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 try{
  const page=await browser.newPage();
  await page.route('https://catalog.test/**',route=>route.request().resourceType()==='document'
   ?route.fulfill({contentType:'text/html',body:'<meta charset=utf-8><nav aria-label="Məhsul kateqoriyaları"><a data-catalog-category="ai" href="/mehsul?category=ai">AI</a><a data-catalog-category="ps" href="/kateqoriya/playstation-oyunlari">PS</a></nav><div class="catalog-grid"></div><script type="application/json" id="catalogCartProducts">[]</script>'})
   :route.fulfill({contentType:'application/javascript',body:'export const instantPlanIndices=()=>[],inventoryAvailability=()=>({});'}));
  await page.goto('https://catalog.test/mehsul');
  await page.addScriptTag({content:source.slice(source.lastIndexOf('(async function(){'))});
  await page.waitForSelector('.catalog-filter-tabs',{timeout:5000});
  for(const query of ['','?category=ai','?delivery=instant','']){
   await page.evaluate(q=>{history.replaceState({},'','/mehsul'+q);window.dispatchEvent(new Event('popstate'));},query);
   for(const selector of ['a.active','a[aria-current="true"]']){
    assert.deepEqual(await page.locator('nav '+selector).evaluateAll(links=>links.map(a=>a.getAttribute('href'))),['/mehsul'+query]);
   }
  }
 }finally{await browser.close();}
});
