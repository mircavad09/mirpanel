import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';

test('homepage loads banners but no stories, and all desktop product grids have fixed five columns',{timeout:110000},async()=>{
 const home=await readFile('index.html','utf8'),catalog=await readFile('mehsul.page','utf8');
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 try{
  for(const width of [390,768,1024,1280,1366,1440,1536,1920,2560]){
   const page=await browser.newPage({viewport:{width,height:1000}}),storyRequests=[],errors=[];
   page.on('request',r=>{if(/stor(?:y|ies)/i.test(new URL(r.url()).pathname))storyRequests.push(r.url());});
   page.on('pageerror',e=>errors.push(e.message));
   await page.addInitScript(()=>sessionStorage.setItem('mirpanel-home-stories',JSON.stringify({at:Date.now(),data:{stories:[{id:'test',coverUrl:'/fixture/story-cover.png',active:true}]}})));
   await page.route('**/*',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/'||path==='/mehsul'){
     const html=(path==='/'?home:catalog).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,tag=>/src="[^"]*(?:home-loading|stories)\.js/.test(tag)?tag:'').replace(/<link\b[^>]*href="https?:[^>]*>/gi,'');
     return route.fulfill({contentType:'text/html; charset=utf-8',body:html});
    }
    if(path==='/api/homepage-banners')return route.fulfill({json:{managed:false},headers:{'access-control-allow-origin':'*'}});
    if(path==='/api/stories')return route.fulfill({json:{stories:[]},headers:{'access-control-allow-origin':'*'}});
    if(/^\/[\w-]+\.(css|js)$/.test(path))return route.fulfill({body:await readFile('.'+path),contentType:path.endsWith('.css')?'text/css':'text/javascript'});
    return route.fulfill({status:204});
   });
   for(const pathname of ['/','/mehsul']){
    await page.goto('http://127.0.0.1:48341'+pathname);
    if(pathname==='/'){
     assert.equal(await page.locator('#homeStories,#storyViewer').count(),0);
     await page.evaluate(()=>window.dispatchEvent(new Event('online')));
     assert.equal(storyRequests.length,0);
     const gap=await page.evaluate(()=>{const tabs=document.querySelector('#tabs');tabs.append(document.createElement('button'));return tabs.getBoundingClientRect().top-document.querySelector('#homeHero').getBoundingClientRect().bottom;});
     assert(gap>=0&&gap<=28,`${width}: banner to filters ${gap}px`);
    }
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    if(width>=1024){
     const grids=await page.locator(pathname==='/'?'.home-section-grid,.home-category-row':'.catalog-grid').evaluateAll(nodes=>nodes.map(n=>({tracks:getComputedStyle(n).gridTemplateColumns.split(' ').length,rects:[...n.children].filter(c=>c.getClientRects().length).map(c=>({top:c.offsetTop,width:c.getBoundingClientRect().width,left:c.getBoundingClientRect().left})),gap:parseFloat(getComputedStyle(n).columnGap)})));
     assert(grids.length>0);
     assert.equal(await page.locator(pathname==='/'?'.home-section-grid .img':'.catalog-grid .img').first().evaluate(n=>getComputedStyle(n).objectFit),'contain');
     for(const grid of grids){const columns=width>=1280?5:4;assert.equal(grid.tracks,columns);assert.equal(grid.gap,14);if(grid.rects.length){assert.equal(grid.rects.filter(c=>c.top===grid.rects[0].top).length,Math.min(columns,grid.rects.length));assert(grid.rects.every(c=>Math.abs(c.width-grid.rects[0].width)<1));}}
     console.log('STOREFRONT',width,pathname,grids[0].tracks,Math.round(grids[0].rects[0].width));
    }
   }
   assert.deepEqual(errors,[]);await page.close();
  }
 }finally{await browser.close();}
});

test('mobile product details keep related products in two columns',async()=>{
 const detail=await readFile('mehsul/spotify-premium.page','utf8');
 assert.match(detail,/href="\/product-page\.css\?v=storefront-v3-complete-1"/);
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 try{
  for(const width of [320,390,430]){
   const page=await browser.newPage({viewport:{width,height:844}});
   await page.setContent('<meta name="viewport" content="width=device-width,initial-scale=1"><body class="product-page-document"><main id="productPageView" class="product-page-root"><aside class="product-page-similar"><div class="product-page-similar-list">'+Array.from({length:4},(_,i)=>`<a class="product-page-similar-card"><img class="product-page-similar-image"><span class="product-page-similar-title">Uzun nümunə məhsul ${i}</span><strong class="product-page-similar-price">5,49 ₼</strong></a>`).join('')+'</div></aside></main></body>');
   await page.addStyleTag({path:'product-page.css'});
   const layout=await page.locator('.product-page-similar-list').evaluate(n=>({columns:getComputedStyle(n).gridTemplateColumns.split(' ').length,overflow:document.documentElement.scrollWidth-innerWidth}));
   assert.deepEqual(layout,{columns:2,overflow:0});await page.close();
  }
 }finally{await browser.close();}
});
