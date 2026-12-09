import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {chromium,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {onRequest} from '../functions/_middleware.js';
import {inventoryAvailability} from '../inventory-availability.mjs';

const out=process.env.MIRPANEL_VISUAL_DIR||'outputs/category-directory';
const live=process.argv.includes('--live'),origin=live?'https://mirpanel.com':'https://category.test';
const types={js:'text/javascript',mjs:'text/javascript',css:'text/css',svg:'image/svg+xml',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',woff2:'font/woff2'};
const listing=await fs.readFile('mehsul.page','utf8');
const products=JSON.parse(listing.match(/id="catalogCartProducts">([\s\S]*?)<\/script>/)[1]);
const fixtureInventory=products.filter((_,i)=>i!==0).map(p=>({productId:p.id,scope:'none',salePaused:false}));
async function next(request){
 const url=new URL(request.url),path=url.pathname==='/'?'index.html':url.pathname.slice(1);
 if(url.pathname==='/api/payments/inventory')return Response.json({products:fixtureInventory});
 if(path.startsWith('api/')||path.startsWith('community-assets/'))return Response.json({}, {status:404});
 if(!/^[\w./-]+$/.test(path)||path.includes('..'))return new Response('',{status:404});
 const headers={'Content-Type':types[path.split('.').pop()]||'text/html; charset=utf-8'};
 try{return new Response(await fs.readFile(path),{headers});}catch{return new Response('',{status:404});}
}
if(live){
 const r=await fetch(origin+'/kateqoriyalar');assert.equal(r.status,200);
 assert.match(await r.text(),/data-category-directory/);
 for(const file of ['desktop-category-menu.js','desktop-header.css','desktop-header.js']){
  const r=await fetch(origin+'/'+file+'?v=desktop-nav-only-1');assert.equal(r.status,200,file);
  assert.equal((await r.text()).replaceAll('\r\n','\n'),(await fs.readFile(file,'utf8')).replaceAll('\r\n','\n'),file);
 }
}
await fs.mkdir(out,{recursive:true});
for(const [engine,width] of [[chromium,1440],[chromium,1000],[chromium,999],[chromium,390],[webkit,390]].filter(([,width])=>!process.env.MIRPANEL_CATEGORY_WIDTH||width===+process.env.MIRPANEL_CATEGORY_WIDTH)){
 const browser=await engine.launch(engine===chromium?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{});
 try{
  const page=await browser.newPage({viewport:{width,height:width===390?844:960},isMobile:width===390,hasTouch:width===390,reducedMotion:'reduce'});
  page.setDefaultTimeout(15000);
  const mobile=width===390;let observedInventory;
  if(live)page.on('response',async r=>{if(r.url().includes('/api/payments/inventory')&&r.ok())observedInventory=await r.json().catch(()=>null);});
  else await page.route('**/*',async route=>{
   if(new URL(route.request().url()).origin!==origin)return route.abort();
   const request=new Request(route.request().url(),{headers:route.request().headers()});
   const response=await onRequest({request,env:{},next:(r=request)=>next(r),waitUntil:()=>{}});
   await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  });
  const header=page.locator('.site-header').first(),nav=header.locator('.site-header-nav'),category=nav.getByRole('button',{name:'Kateqoriyalar'});
  const panel=header.locator('.desktop-category-panel');
  const underline=async node=>node.locator('.mirpanel-primary-label').evaluate(el=>{const s=getComputedStyle(el,'::after');return [s.backgroundColor,s.height,s.bottom,s.width===getComputedStyle(el).width];});
  const columns=(selector)=>page.locator(selector).evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
  await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
  if(width<1000){
   await header.locator('.desktop-category-toggle').waitFor({state:'attached'});
   await page.locator('link[href*="desktop-header.css?v=desktop-nav-only-1"]').waitFor({state:'attached'});
   await nav.waitFor({state:'hidden'});
   await header.locator('.site-header-search:visible').waitFor();
   const layout=await header.evaluate(n=>{const rect=n.getBoundingClientRect(),search=n.querySelector('.site-header-search').getBoundingClientRect(),below=document.querySelector('#homeQuickLinks').getBoundingClientRect();return {gap:rect.bottom-search.bottom,content:below.top-rect.bottom,border:getComputedStyle(n).borderBottomWidth,row:n.querySelector('.site-header-nav').getBoundingClientRect().height};});
   assert.equal(layout.row,0);assert.equal(layout.border,'0px');assert(layout.gap>=0&&layout.gap<=18,JSON.stringify(layout));assert(layout.content>=-1&&layout.content<=24,JSON.stringify(layout));
   assert(await panel.isHidden());
   if(mobile){
    const bottom=page.getByRole('navigation',{name:'Aşağı menyu'}),drawer=page.locator('.mm-drawer');
    await bottom.waitFor();assert.equal(await bottom.locator('a').count(),7);
    await page.screenshot({path:out+'/'+engine.name()+'-mobile.png'});
    await page.waitForFunction(()=>document.querySelector('.site-header')?.dataset.mobileDrawerMounted==='true');
    await header.getByRole('button',{name:'Menyunu aç'}).tap();
    await drawer.getByRole('link',{name:'Daxil ol / Qeydiyyat'}).waitFor();
    await drawer.getByRole('button',{name:'Kateqoriyalar'}).click();
    const first=drawer.locator('.mm-categories a').first();
    await first.waitFor();
    const target=await first.getAttribute('href');
    await page.screenshot({path:out+'/'+engine.name()+'-drawer.png'});
    await first.click();await page.waitForURL(origin+target,{waitUntil:'commit'});await drawer.waitFor({state:'hidden'});assert(await nav.isHidden());
    await bottom.getByRole('link',{name:'Ana səhifə'}).click();await page.waitForURL(origin+'/',{waitUntil:'commit'});
    await bottom.getByRole('link',{name:'Məhsullar'}).click();await page.waitForURL(origin+'/mehsul',{waitUntil:'commit'});
   }
   console.log(engine.name(),width,live?'live':'isolated','no top row or divider; mobile navigation preserved');
   continue;
  }
  await category.waitFor();
  const home=nav.locator('[data-header-key=home]'),browse=nav.locator('[data-header-key=products]');
  await home.and(nav.locator('[aria-current=page]')).waitFor();
  assert.equal(Math.round((await nav.boundingBox()).height),48);
  assert.deepEqual(await underline(home),['rgb(255, 210, 0)','2px','4px',true]);
  for(const button of [home,browse,category])assert.deepEqual(await button.evaluate(el=>{const s=getComputedStyle(el);return [s.backgroundColor,s.fontSize,s.fontWeight,s.paddingLeft];}),['rgba(0, 0, 0, 0)','14px','600','12px']);
  await category.hover();
  await panel.locator('.desktop-category-item').first().waitFor();
  assert.equal(await columns('.desktop-category-grid'),width>=1024?3:width>=768?2:1);
  assert.deepEqual(await underline(category),['rgb(255, 210, 0)','2px','4px',true]);
  assert.deepEqual(await underline(home),['rgb(255, 210, 0)','2px','4px',true]);
  const box=await panel.boundingBox(),inner=await header.locator('.site-header-inner').boundingBox();
  assert(Math.abs(inner.x-box.x)<1);assert(box.width<=1120);
  const headerBox=await header.boundingBox(),navBox=await nav.boundingBox();assert(navBox.y+navBox.height<=headerBox.y+headerBox.height);assert(box.y>=navBox.y+navBox.height-1);
  assert.equal(await panel.evaluate(el=>getComputedStyle(el).padding),'16px');
  {
   await panel.locator('.desktop-category-item').first().hover();
   await page.waitForTimeout(190);assert(await panel.isVisible());
   await page.mouse.move(width-4,350);await panel.waitFor({state:'hidden'});
   await category.click();await panel.locator('.desktop-category-item').first().waitFor();
   await page.mouse.move(width-4,350);await page.waitForTimeout(190);assert(await panel.isVisible());
   await page.mouse.click(width-4,350);await panel.waitFor({state:'hidden'});
  }
  await category.click();await panel.locator('.desktop-category-item').first().waitFor();
  await page.keyboard.press('Escape');await panel.waitFor({state:'hidden'});
  if(width===1000){
   await category.click();await panel.waitFor();await page.mouse.move(995,400);await page.setViewportSize({width:999,height:960});await nav.waitFor({state:'hidden'});
   await panel.locator('xpath=self::*[@hidden]').waitFor({state:'attached'});
   await page.setViewportSize({width:1000,height:960});await category.waitFor();assert(await panel.isHidden());
  }
  await browse.click();await page.waitForURL('**/mehsul');
  await browse.and(nav.locator('[aria-current=page]')).waitFor();
  const productsHeader=await header.boundingBox(),productsNav=await nav.boundingBox();
  assert(productsNav.y+productsNav.height<=productsHeader.y+productsHeader.height);
  assert.deepEqual(await underline(browse),['rgb(255, 210, 0)','2px','4px',true]);
  await category.click();await panel.locator('.desktop-category-item').first().waitFor();
  await page.evaluate(()=>window.dispatchEvent(new Event('mirpanel:route-change')));
  assert(await panel.isVisible());
  const catalog=await page.evaluate(()=>JSON.parse(document.querySelector('#catalogCartProducts').textContent));
  const items=await panel.locator('.desktop-category-item').evaluateAll(nodes=>nodes.map(n=>[n.getAttribute('href'),n.querySelector('.desktop-category-name').textContent,+n.querySelector('small').textContent]));
  const links=await page.locator('[data-catalog-category]').evaluateAll(nodes=>nodes.map(n=>[n.dataset.catalogCategory,n.getAttribute('href'),n.textContent.trim()]));
  assert.equal(items.length,new Set(links.map(([k])=>k)).size);
  for(const [href,title,count] of items){
   const cat=links.find(([,h,t])=>h===href&&t===title);assert(cat,title);
   assert.equal(count,catalog.filter(p=>p.active!==false&&p.hidden!==true&&p.category===cat[0]).length);
  }
  if(width===1440||mobile)await page.screenshot({path:out+'/menu-'+width+'.png'});
  await panel.getByRole('link',{name:'Bütün kateqoriyalar →'}).click();await page.waitForURL('**/kateqoriyalar');
  await page.getByRole('heading',{name:'Bütün kateqoriyalar',exact:true}).waitFor();
  const cards=page.locator('.category-directory-card');await cards.first().waitFor();
  assert.equal(await columns('.category-directory-grid'),width>=1024?3:width>=480?2:1);
  assert.equal(await cards.count(),items.length);
  if(!live)await page.locator('.category-directory-price:not([hidden])').first().waitFor();
  else await page.waitForFunction(()=>window.performance.getEntriesByType('resource').some(r=>r.name.includes('inventory-availability.mjs')));
  const inventory=new Map((live?observedInventory?.products??[]:fixtureInventory).map(p=>[p.productId,p]));
  for(const [key,href,title] of links){
   const card=page.locator('.category-directory-card[data-category-key='+JSON.stringify(key)+']');
   assert.equal(await card.getAttribute('href'),href);
   const members=catalog.filter(p=>p.active!==false&&p.hidden!==true&&p.category===key);
   assert.equal(await card.locator('h2').textContent(),title);
   assert.match(await card.locator('.category-directory-heading').innerText(),new RegExp(members.length+' məhsul'));
   const images=await card.locator('img').evaluateAll(ns=>ns.map(n=>[n.getAttribute('src'),n.width,n.height]));
   assert(images.length<=4&&images.every(([,w,h])=>w===32&&h===32));
   for(const [src] of images)assert(members.some(m=>new URL(m.image,origin+'/').href===new URL(src,origin+'/').href));
   if(!live||inventory.size){
    const eligible=members.flatMap(p=>inventory.has(p.id)?inventoryAvailability(p,inventory.get(p.id)).plans.filter(x=>x.canOrder).map(x=>Number(p.plans[Number(x.planKey)].price)):[]);
    const price=card.locator('.category-directory-price');
    if(eligible.length)assert.equal(await price.textContent(),Math.min(...eligible).toFixed(2).replace('.',',')+' ₼-dan');else assert(await price.isHidden());
   }
  }
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(width===1440||mobile)await page.screenshot({path:out+'/directory-'+width+'.png',fullPage:true});
  if(width===1440){
   for(const href of new Set(items.map(([href])=>href))){
    const status=await page.evaluate(async url=>(await fetch(url)).status,href);assert.equal(status,200,href);
   }
  }
  const first=await cards.first().getAttribute('href');await cards.first().click();await page.waitForURL(origin+first);
  console.log(engine.name(),width,items.length+' categories',live?'live':'isolated','navigation, counts and cards passed');
 }finally{await browser.close();}
}
