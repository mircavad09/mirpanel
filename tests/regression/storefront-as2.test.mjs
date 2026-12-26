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
