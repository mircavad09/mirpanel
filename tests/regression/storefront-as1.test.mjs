import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {chromium,webkit} from 'playwright';
import catalogCard from '../../catalog-card.js';

const home=await readFile('index.html','utf8');
const support=home.match(/<aside class="desktop-home-highlights"[\s\S]*?<\/aside>/)?.[0];
const card=catalogCard.render({id:'sample',image:'/fixture.png',bestSeller:true,plans:[{price:2,regularPrice:10}]},
 0,'/mehsul/sample','A very long synthetic product name for overflow testing',2,'2.00 ₼');

test('AS-1 support stays visible through errors and account switches; hero and cards fit supported widths',{timeout:110000},async()=>{
 assert(support);
 for(const engine of [chromium,webkit]){
  const browser=await engine.launch(engine===chromium&&process.platform==='win32'?{channel:'chrome'}:{});
  try{
   const page=await browser.newPage({viewport:{width:390,height:900},reducedMotion:'reduce'});
   let repeat=null,error=true;
   const pageErrors=[];
   page.on('pageerror',e=>pageErrors.push(e.message));
   await page.route('http://127.0.0.1:49381/**',async route=>{
    const {pathname}=new URL(route.request().url());
    if(pathname==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
     ${['style','desktop-header','home-sections','catalog-card'].map(name=>'<link rel="stylesheet" href="/'+name+'.css">').join('')}
     <body class="home-page"><div id="homePageView"><section id="homeHero" class="home-banner-layout"><div id="heroSlider"><div class="slide active"></div></div>${support}</section>
     <main id="home-products"><div id="grid"><div class="home-section-grid">${card.repeat(5)}</div></div></main></div>
     <button hidden id="aiSupportToggle" aria-expanded="false" onclick="this.setAttribute('aria-expanded','true')"></button>
     <script type="module">import {mountHighlights,supportIsOnline} from '/desktop-purchases.js';window.mountHighlights=mountHighlights;window.supportIsOnline=supportIsOnline;mountHighlights();</script>`});
    if(pathname==='/api/community/storefront-highlights')return route.fulfill(error?{status:500,json:{}}:{json:{repeat}});
    if(/\.(css|js)$/.test(pathname))return route.fulfill({contentType:pathname.endsWith('.css')?'text/css':'text/javascript',body:await readFile('.'+pathname)});
    return route.fulfill({status:204});
   });
   await page.clock.setFixedTime(new Date('2026-12-25T05:59:00Z'));
   await page.goto('http://127.0.0.1:49381/');
   await page.waitForFunction(()=>!!window.mountHighlights);
   const button=page.locator('.home-support-tile');
   await button.waitFor({timeout:5000});
   assert.equal(await page.locator('.home-support-state').textContent(),'10:00-da qayıdır');
   assert.deepEqual(await page.evaluate(()=>['05:59','06:00','19:59','20:00'].map(t=>window.supportIsOnline(new Date('2026-12-25T'+t+':00Z')))),[false,true,true,false]);
   await button.click();
   assert.equal(await page.locator('#aiSupportToggle').getAttribute('aria-expanded'),'true');
   error=false;repeat={title:'Synthetic product',href:'/mehsul/sample',price:5.49,times:3};
   await page.evaluate(()=>{window.mirpanelAccountProfile={id:'fixture-buyer'};window.mountHighlights()});
   await page.getByText('3 dəfə almısınız').waitFor();
   const shots=process.env.MIRPANEL_AS1_SHOTS;if(shots)await mkdir(shots,{recursive:true});
   const first=page.locator('.homeProductCard').first();
   for(const width of [390,768,1024,1280,1366,1440,1920]){
    await page.setViewportSize({width,height:900});
    const layout=await page.evaluate(()=>{
     const hero=document.querySelector('#homeHero'),banner=document.querySelector('#heroSlider'),tiles=document.querySelector('.desktop-home-highlights');
     return {overflow:document.documentElement.scrollWidth>innerWidth,hero:hero.getBoundingClientRect().width,sideHeight:tiles.getBoundingClientRect().height,
      bannerHeight:banner.getBoundingClientRect().height,grid:getComputedStyle(document.querySelector('.home-section-grid')).gridTemplateColumns.split(' ').length};
    });
    assert.equal(layout.overflow,false,JSON.stringify(layout));
    assert.equal(layout.grid,width>=1280?5:width>=1024?4:2);
    if(width>=1024){assert(Math.abs(layout.sideHeight-layout.bannerHeight)<2,JSON.stringify(layout));assert.equal(layout.hero,Math.min(1440,width-40));}
    if(shots)await page.screenshot({path:shots+'/'+engine.name()+'-'+width+'.png'});
   }
   await first.hover();
   assert(await first.locator('.homeCardBuyText').isVisible());
   await first.locator('.imgWrap').evaluate(n=>n.insertAdjacentHTML('beforeend','<span class="homeCardInstant">Anında</span>'));
   assert(await first.locator('.homeCardInstant').isVisible());
   assert.equal(await first.locator('.homeCardLabels').isVisible(),false);
   await first.evaluate(n=>n.setAttribute('data-home-sold-out',''));
   assert(await first.locator('.homeCardSoldOut').isVisible());
   assert.equal(await first.locator('.homeCardAdd').isVisible(),false);
   assert.equal(await first.locator('.homeCardImageLink').getAttribute('href'),'/mehsul/sample');
   repeat=null;
   await page.evaluate(()=>{window.mirpanelAccountProfile={id:'fixture-new'};window.mountHighlights()});
   assert.equal(await page.locator('.desktop-home-highlight.repeat').count(),0);
   assert.deepEqual(pageErrors,[]);
  }finally{await browser.close();}
 }
});
