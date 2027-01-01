import assert from 'node:assert/strict';
import {globSync,readFileSync} from 'node:fs';
import test from 'node:test';
import {chromium} from 'playwright';
import {stableProductActionsHTML} from '../../product-actions.mjs';
import {onRequest} from '../../functions/_middleware.js';

const read=path=>readFileSync(path,'utf8').replace(/\r\n/g,'\n');
const assets=[
 'browser-nav.js','cart-ready.js','cart-store.css','cart-store.js','catalog-card.css','catalog-card.js','cms-site.js',
 'desktop-category-menu.js','desktop-header.css','desktop-header.js','desktop-purchases.js',
 'home-loading.css','home-loading.js','home-sections.css','mobile-menu.mjs','order-confirmation.js','page-navigation.js',
 'product-page.css','product-page.js','product-plan-scroll.mjs','product-request.js','site-header-menu.css','site-header.js','support-widget.js',
 ...['account-panel.js','profile-entry.js','profile.js'].map(file=>'mirpanel-admin/community/public/'+file)
];
const version='ms-1';
// BR-1 changed the support chat: these files changed with it, the others keep their version.
const chatAssets=new Set(['cms-site.js','product-request.js','site-header.js','support-widget.js']);
// SB-2 changed the cart and the place of the support button.
const cartAssets=new Set(['cart-store.css','cart-store.js']);
// SS-1 changed the customer chat, the support button that loads it, the bell and the customer's orders.
const ss1Assets=new Set(['support-widget.js','browser-nav.js','account-panel.js','profile-entry.js']);
const profileVersion=file=>cartAssets.has(file)?'sb-2':ss1Assets.has(file)?'ss-1':chatAssets.has(file)?'kl-1':version;
// MS-1 changed the navigation file: the edge writes this version into every page it serves, whatever
// the stored page says, and the file itself is never cached.
const navigationVersion='ss-1';
const designAssets=new Set(['catalog-card.css','catalog-card.js','cms-site.js','desktop-header.css','desktop-header.js','desktop-purchases.js','home-loading.css','home-sections.css','site-header.js','support-widget.js']);
const names=assets.map(file=>file.split('/').pop().replaceAll('.','\\.')).join('|');

test('storefront references match the protected asset contents, including final product HTML',async()=>{
 const refs=new RegExp('(?:href|src)=["\'](?:\\/|\\.\\/)?(?:community-assets\\/)?('+names+')(?:\\?([^"\']*))?["\']','g');
 const check=(html,path,final=false)=>{
  for(const [,file,query] of html.matchAll(refs)){
   const actual=new URLSearchParams(query?.replaceAll('&amp;','&')).get('v');
   if(designAssets.has(file)&&['as-1','as-2','sr1-1'].includes(actual))continue;
   if(file==='page-navigation.js'&&(final||actual===navigationVersion)){assert.equal(actual,navigationVersion,path+': '+file);continue;}
   assert.equal(actual,profileVersion(file),path+': '+file);
  }
 };
 for(const path of globSync(['*.html','*.page','mehsul/*.page','kateqoriya/*.page','catalog/*.page','netflix_tesdiq/*.html','functions/**/*.js','mirpanel-admin/product-pages.mjs','mirpanel-admin/server.mjs','mirpanel-admin/community/{service,public-service}.mjs','product-actions.mjs','cart-page.mjs','storefront-head.mjs'])){
  check(read(path),path);
 }
 assert.match(read('site-header.js'),new RegExp("const version='"+version+"'"));
 assert.match(read('desktop-header.js'),/const version='ms-1'/);
 for(const asset of assets)for(const [,file,found] of read(asset).matchAll(new RegExp('\\b('+names+')\\?v=([a-z0-9.-]+)','g')))assert.equal(found,file==='page-navigation.js'&&found===navigationVersion||designAssets.has(file)&&['as-1','as-2','sr1-1'].includes(found)?found:profileVersion(file),asset+': '+file);
 const html=read('mehsul/pubg-mobile.page');
 check(stableProductActionsHTML(html),'final generated/edge product');
 assert.equal(stableProductActionsHTML(stableProductActionsHTML(html)),stableProductActionsHTML(html));
 for(const [route,fixture] of [['/','index.html'],['/mehsul/pubg-mobile','mehsul/pubg-mobile.page'],['/sebet','index.html']]){
  const edge=await onRequest({request:new Request('https://mirpanel.com'+route,{headers:{Accept:'text/html'}}),next:()=>new Response(read(fixture),{headers:{'Content-Type':'text/html'}})});
  assert.equal(edge.status,200);
  check(await edge.text(),'Pages '+route,true);
 }
});

test('desktop similar product titles fit two full lines above the price',async()=>{
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 try{
  const page=await browser.newPage();
  await page.setContent('<meta name="viewport" content="width=device-width"><body class="product-page-document"><main id="productPageView" class="product-page-root"><div class="product-page-layout"><div></div><aside class="product-page-similar"><div class="product-page-similar-list">'+['PlayStation Kod TL — Türkiyə','Xbox balans kodu (Türkiyə, TL)','Roblox Robux kod — Global','Çox uzun nümunə məhsul adı bir neçə sətrə bölünərək ikinci sətrin sonunda kəsilməlidir'].map(title=>'<a class="product-page-similar-card"><img class="product-page-similar-image"><span class="product-page-similar-title">'+title+'</span><strong class="product-page-similar-price">5,49 ₼</strong></a>').join('')+'</div></aside></div></main>');
  await page.addStyleTag({path:'product-page.css'});
  await page.locator('#productPageView').evaluate(root=>root.insertAdjacentHTML('afterbegin','<div id="pp-plans-container">'+Array.from({length:7},()=>'<button class="pp-plan-label">Paket</button>').join('')+'</div>'));
  for(const width of [1024,1280,1440,1920]){
   await page.setViewportSize({width,height:900});
   assert.equal(await page.locator('#pp-plans-container .pp-plan-label:visible').count(),4,'before client hydration');
   const rows=await page.locator('.product-page-similar-card').evaluateAll(cards=>cards.map(card=>{
    const title=card.querySelector('.product-page-similar-title'),price=card.querySelector('.product-page-similar-price');
    const style=getComputedStyle(title),rect=title.getBoundingClientRect();
    const sample=title.cloneNode(true);
    sample.style.cssText='position:fixed;left:-9000px;width:'+rect.width+'px;display:block;height:auto;max-height:none;min-height:0;box-sizing:border-box';
    title.after(sample);const full=sample.scrollHeight;sample.remove();
    return {name:title.textContent,full,scroll:title.scrollHeight,height:title.clientHeight,line:parseFloat(style.lineHeight),clamp:style.webkitLineClamp,bottom:rect.bottom,price:price.getBoundingClientRect().top,card:card.getBoundingClientRect().height};
   }));
   for(const row of rows){
    const msg=width+'px: '+JSON.stringify(row);
    assert(row.card<=72&&row.bottom<=row.price,msg);
    if(row.full<=row.line*2+1)assert(row.scroll<=row.height,msg);
    else{assert.equal(row.clamp,'2',msg);assert(Math.abs(row.height-row.line*2)<=1,msg);}
   }
  }
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.locator('#pp-plans-container .pp-plan-label:visible').count(),7);
 }finally{await browser.close();}
});
