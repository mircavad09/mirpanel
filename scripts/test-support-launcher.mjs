import fs from 'node:fs';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import { SupportEvents } from '../mirpanel-admin/community/support-events.mjs';

const events = new SupportEvents(null);
const customer = { ids: new Set(), res: {} };
const operator = { ids: null, res: {} };
events.clients.add(customer);
assert.equal(events.operatorOnline, false);
events.clients.add(operator);
assert.equal(events.operatorOnline, true);
operator.res.writableEnded = true;
assert.equal(events.operatorOnline, false);

const live = process.argv.includes('--live');
const out = 'outputs/support-launcher';
fs.mkdirSync(out, { recursive: true });
const origin = live ? 'https://mirpanel.com' : 'http://launcher.test';
let checks = 0;
for (const engine of live ? [chromium] : [chromium, webkit]) {
 const browser = await engine.launch(engine === chromium ? { executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' } : {});
 try {
  for (const width of live ? [390, 1440] : [320, 390, 430, 1440]) {
   const video = live && engine === chromium;
   const context = await browser.newContext({viewport:{width,height:width<850?760:850}, ...(video?{recordVideo:{dir:out,size:{width,height:width<850?760:850}}}:{})});
   const page = await context.newPage();
   let online = width !== 1440;
   let writes = 0;
   await page.route('**/*', async route => {
    const req = route.request(), path = new URL(req.url()).pathname;
    const json = (data,status=200) => route.fulfill({status,json:data});
    if (path === '/api/community/support/availability') {
     if(live)return route.continue();
     return online === null ? json({},503) : json({online});
    }
    if (path.startsWith('/api/community/support/') && !live) {
     if (req.method() !== 'GET' && !path.endsWith('/adopt') && !path.endsWith('/support/ping')) writes++;
     if(path.endsWith('/events'))return route.fulfill({contentType:'text/event-stream',body:''});
     return json({thread:{id:'fixture',mode:'waiting',status:'open'},messages:[],threads:[],unread:0,authenticated:true});
    }
    if (req.method() !== 'GET' && req.method() !== 'HEAD') return route.abort();
    if(live)return route.continue();
    if (req.isNavigationRequest()) return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><style>body{background:#111;color:white}.browser-bottom-nav{position:fixed;bottom:0;height:64px;left:0;right:0;background:#292929}@media(min-width:851px){nav{display:none}}</style><body class=has-bottom-nav><h1>MirPanel · sınaq</h1><nav class=browser-bottom-nav></nav><script src=/support-widget.js></script>'});
    const file = path.startsWith('/community-assets/') ? 'mirpanel-admin/community/public/'+path.slice(18) : path.slice(1);
    if(!file || !fs.existsSync(file) || !fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
    return route.fulfill({contentType:file.endsWith('.css')?'text/css':file.endsWith('.js')?'text/javascript':file.endsWith('.json')?'application/json':'application/octet-stream',body:fs.readFileSync(file)});
   });
   const toggle = page.locator('#aiSupportToggle'), panel = page.locator('#aiSupportPanel');
   await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>document.querySelector('#aiSupportToggle')?.getBoundingClientRect().width>150);
   const expanded = await toggle.boundingBox(), whatsapp = await page.locator('#waFab').boundingBox();
   assert(expanded.x >= 0 && expanded.x >= whatsapp.x + whatsapp.width);
   assert.equal(await panel.isHidden(),true);
   if (!live) {
    await toggle.getByText(online?'Operator onlayndır':'Operator oflayndır',{exact:true}).waitFor();
    await page.waitForFunction(()=>document.querySelector('#aiSupportToggle')?.dataset.operatorOnline!==undefined);
    assert.equal(await toggle.getAttribute('data-operator-online'),String(online));
   }
   if(width<850)assert(expanded.y+expanded.height<=(await page.locator('.browser-bottom-nav').boundingBox()).y);
   // v6: phones show the card ~3 s, then the round button; desktop (>=768px) keeps the card.
   if(width<768){
   const duration=await toggle.evaluate(n=>n.getAnimations().find(anim=>anim.animationName==='support-launcher-intro-v6').effect.getComputedTiming().duration);
   assert.equal(duration,3400);
   await page.waitForFunction(()=>document.querySelector('#aiSupportToggle').getBoundingClientRect().width===48);
   const collapsed=await toggle.boundingBox();
   assert(Math.abs(expanded.x+expanded.width-collapsed.x-collapsed.width)<1);
   }else{await page.waitForTimeout(3600);assert((await toggle.boundingBox()).width>200);}
   assert.equal(await panel.isHidden(),true);
   assert.equal(writes,0);
   if (!live) {
    await toggle.focus();
    await toggle.press('Enter');
    await panel.waitFor();
    const draft=panel.getByRole('textbox',{name:'Dəstək mesajınız'});
    await draft.fill('Saxlanmalı qaralama');
    await panel.getByRole('button',{name:'Söhbəti bağla'}).click();
    await panel.waitFor({state:'hidden'});
    await toggle.click();
    await panel.waitFor();
    assert.equal(await draft.inputValue(),'Saxlanmalı qaralama');
    await page.emulateMedia({reducedMotion:'reduce'});
    online=null;
    await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>document.querySelector('#aiSupportToggle')?.dataset.operatorOnline==='false');
    await toggle.getByText('Operator oflayndır',{exact:true}).waitFor({state:'attached'});
    assert.equal(await toggle.getAttribute('aria-label'),'Canlı dəstək');
    assert.equal(await page.locator('#supportLauncherAvailability').textContent(),'Operator oflayndır');
    assert.equal(await toggle.evaluate(n=>getComputedStyle(n).animationName),'none');
    assert.equal((await toggle.boundingBox()).width,width<768?48:236);
   }
   if(video)await page.waitForTimeout(600);
   await context.close();
   if(video)await page.video().saveAs(out+'/canli-destek-'+width+'.webm');
   checks++;
   console.log('PASS',engine.name(),width,live?'live':'isolated');
  }
 } finally { await browser.close(); }
}
console.log({checks});

