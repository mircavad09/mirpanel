import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {extractAdminState} from '../mirpanel-admin/core.mjs';
import {patchHomeCatalog} from '../mirpanel-admin/product-pages.mjs';
import {chromium,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';

const live=process.argv.includes('--live');
const origin=live?'https://mirpanel.com':'https://mirpanel.test';
const app=await fs.readFile('app.js','utf8'), home=await fs.readFile('index.html','utf8');
const state=extractAdminState(app);
const nav=html=>html.match(/<nav class="home-quick-links"[^>]*>[\s\S]*?<\/nav>/)[0];
assert.equal(nav(patchHomeCatalog(home,state.products)),nav(home));
const names=['Netflix','Spotify','CapCut','Prime Video','YouTube','HBO Max'];
const paths=['netflix-sexsi','spotify-premium','capcut-pro','amazon-prime-video','youtube-premium','hbo-max'].map(s=>'/mehsul/'+s);
const output=process.env.MIRPANEL_VISUAL_DIR;
if(output)await fs.mkdir(output,{recursive:true});
const results=[];

for(const [engine,width] of live?[[webkit,390],[chromium,1440]]:[[webkit,320],[webkit,390],[chromium,390],[chromium,1440]]){
 const browser=await engine.launch(engine===chromium?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{});
 try{
  const mobile=width<769;
  const page=await browser.newPage({viewport:{width,height:844},hasTouch:mobile,isMobile:mobile,deviceScaleFactor:mobile?2:1});
  const mime={'.css':'text/css','.html':'text/html','.page':'text/html','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg'};
  await page.route('**/*',async route=>{
   const req=route.request(), url=new URL(req.url());
   if(req.method()!=='GET')return route.abort();
   if(live)return route.continue();
   if(url.origin!==origin)return route.abort();
   const file=url.pathname==='/'?'index.html':url.pathname.slice(1)+(paths.includes(url.pathname)?'.page':'');
   try{return await route.fulfill({contentType:mime[path.extname(file)]||'application/octet-stream',path:file});}
   catch{return route.fulfill({status:404,body:''});}
  });
  const homeURL=origin+'/';
  const load=async()=>{
   const response=await page.goto(homeURL,{waitUntil:'domcontentloaded'});
   assert.equal(response.status(),200);
   await page.waitForFunction(()=>typeof window.MirpanelHomeShortcuts?.select==='function');
   await page.locator('#homeQuickLinks').waitFor();
  };
  await load();
  const strip=page.locator('#homeQuickLinks'), links=strip.getByRole('link');
  assert.deepEqual(await links.allTextContents(),names);
  assert.deepEqual(await links.evaluateAll(nodes=>nodes.map(n=>n.getAttribute('href'))),paths);
  assert.equal(await strip.getByRole('img').count(),0);
  const geometry=()=>strip.evaluate(el=>{
   const r=el.getBoundingClientRect();
   return {left:el.scrollLeft, overflow:el.scrollWidth-el.clientWidth,cards:[...el.children].map(card=>{
    const c=card.getBoundingClientRect(), label=card.querySelector('.home-quick-label'), t=label.getBoundingClientRect();
    return {x:c.x, width:c.width, label:label.textContent, textWidth:t.width, visible:c.left>=r.left-1&&c.right<=r.right+1, fits:t.left>=c.left&&t.right<=c.right&&label.scrollWidth<=label.clientWidth+1};
   })};
  });
  const before=await geometry();
  assert(before.cards.every(c=>c.fits),JSON.stringify({width,before}));
  assert.equal(before.cards.filter(c=>c.visible).length,mobile?3:6);
  await page.waitForTimeout(1200);
  assert.deepEqual(await geometry(),before);
  await page.waitForFunction(()=>[...document.querySelectorAll('#homeQuickLinks img')].slice(0,3).every(i=>i.complete&&i.naturalWidth>0));
  if(output&&(width===390||width===1440))await page.screenshot({path:path.join(output,(live?'live':'test')+'-'+engine.name()+'-'+width+'.png')});
  if(mobile){
   assert(before.overflow>0);
   if(engine===chromium){
    const cdp=await page.context().newCDPSession(page);
    const box=await strip.boundingBox(), x=box.x+box.width-25, y=box.y+box.height/2;
    const send=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
    await send('touchStart',[{x,y}]);
    for(let i=1;i<=12;i++){await send('touchMove',[{x:x-22*i,y}]);await page.waitForTimeout(16);}
    await send('touchEnd',[]);
    await page.waitForFunction(()=>document.querySelector('#homeQuickLinks').scrollLeft>100);
   }else await strip.evaluate(el=>{el.scrollLeft=el.scrollWidth;});
   assert((await geometry()).cards[3].visible);
  }else assert(before.overflow<=1);
  await page.waitForFunction(()=>[...document.querySelectorAll('#homeQuickLinks img')].every(i=>i.complete&&i.naturalWidth>0));
  const indices=mobile?[3]:[0,1,2,3,4,5];
  for(const [step,index] of indices.entries()){
   if(step)await load();
   const landed=page.waitForResponse(r=>new URL(r.url()).pathname===paths[index]);
   await links.nth(index).click();
   assert.equal((await landed).status(),200);
   await page.waitForURL('**'+paths[index]);
   await page.locator('main#productPageView.product-page-root').waitFor();
  }
  results.push({browser:engine.name(),width,fullyVisible:before.cards.filter(c=>c.visible).length,automaticMotion:false,linksOpened:indices.length,nativeTouch:mobile&&engine===chromium});
 }finally{await browser.close();}
}
console.log(JSON.stringify(results,null,2));
