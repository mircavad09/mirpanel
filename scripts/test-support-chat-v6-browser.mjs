// Live support v6 in the browser (all API calls mocked, synthetic data only):
// launcher card (desktop) / 3 s card then round button (phone), header bot <-> operator (+30 min idle),
// site-wide heartbeat (not while hidden), image copy to the clipboard + lightbox Kopyala / Yüklə.
import fs from 'node:fs';import assert from 'node:assert/strict';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const timer=setTimeout(()=>{console.error('timeout 60s');process.exit(1);},60000);timer.unref();
let checks=0;const ok=(c,m)=>{assert.ok(c,m);checks++;};
const PNG='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const origin='http://localhost:9';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
async function open(width,{mode='agent',lastAt=Date.now(),status='open'}={}){
 const ctx=await browser.newContext({viewport:{width,height:800}});await ctx.grantPermissions(['clipboard-read','clipboard-write'],{origin});
 const page=await ctx.newPage();page.setDefaultTimeout(10000);const state={pings:0,errors:[]};page.on('pageerror',e=>state.errors.push(e.message));
 await page.route('**/*',async route=>{const req=route.request(),path=new URL(req.url()).pathname,json=d=>route.fulfill({status:200,json:d});
  if(path==='/api/community/support/availability')return json({online:true});
  if(path==='/api/community/support/ping'){state.pings++;return json({ok:true,tracked:true});}
  if(path==='/api/community/support/file')return json({name:'sinaq.png',mime:'image/png',base64:PNG});
  if(path.endsWith('/events'))return route.fulfill({contentType:'text/event-stream',body:''});
  if(path.startsWith('/api/community/'))return json({authenticated:true,unread:0,threads:[],thread:{id:'11111111-1111-4111-8111-111111111111',mode,status,operator:{name:'Səma Sınaqova',online:true,avatarUrl:null}},
   messages:[{id:'m1',seq:'1',sender:'staff',name:'Səma Sınaqova',body:'Fayl',created_at:new Date(lastAt).toISOString(),attachment:{id:'22222222-2222-4222-8222-222222222222',name:'sinaq.png',mime:'image/png',size:68}}]});
  if(req.method()!=='GET')return route.abort();
  if(req.isNavigationRequest())return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang=az><meta charset=utf-8><meta name=viewport content="width=device-width"><body style="background:#111;color:#fff"><h1>Sınaq</h1><script src=/support-widget.js></script>'});
  const file=path.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+path.slice(18):path.slice(1);
  if(!fs.existsSync(file))return route.fulfill({status:404,body:''});
  return route.fulfill({body:fs.readFileSync(file),contentType:file.endsWith('.css')?'text/css':file.endsWith('.png')?'image/png':'text/javascript'});});
 await page.goto(origin+'/');return {ctx,page,state};
}
try{
 // (1) desktop card.
 let {ctx,page,state}=await open(1440);
 const toggle=page.locator('#aiSupportToggle');await page.waitForFunction(()=>document.querySelector('#aiSupportToggle')?.dataset.operatorOnline==='true');
 ok((await toggle.locator('.support-launcher-label strong').textContent())==='Canlı Dəstək','title');ok((await toggle.locator('small').textContent())==='Operator onlayndır','online text');
 const card=await toggle.boundingBox(),circle=await toggle.locator('.support-launcher-circle').boundingBox(),arrow=await toggle.locator('.support-launcher-arrow').boundingBox();
 ok(card.width>200&&circle.x<card.x+20&&arrow.x>card.x+card.width-40,'card: icon left, › right '+JSON.stringify([card,circle,arrow]));
 await page.waitForTimeout(3600);ok((await toggle.boundingBox()).width>200,'desktop card stays');
 // (6) heartbeat on a page with the chat closed; none while hidden.
 ok(state.pings>=1,'ping with chat closed');
 const p0=state.pings;await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{value:'hidden',configurable:true});document.dispatchEvent(new Event('visibilitychange'));});
 await page.waitForTimeout(300);ok(state.pings===p0,'no ping while hidden');
 // (2) header: operator live -> avatar + name + Onlayn, no logo.
 await toggle.click();await page.locator('#aiSupportTitle').filter({hasText:'Səma Sınaqova'}).waitFor();
 ok((await page.locator('#supportLiveState').textContent())==='Onlayn','Onlayn');ok(await page.locator('.support-bot-logo').count()===0,'logo hidden');
 // (7) copy the picture itself.
 await page.locator('.sc-image img[src^="blob:"]').waitFor();
 const row=page.locator('article[data-message-id="m1"]');await row.hover();await row.locator('.sc-copy').click({force:true,timeout:5000});await page.waitForFunction(()=>document.querySelector('article:has(.sc-image) .sc-copy-state')?.textContent==='Şəkil kopyalandı');checks++;
 ok(await page.evaluate(async()=>{const items=await navigator.clipboard.read();return items.some(i=>i.types.includes('image/png'));}),'clipboard has image/png');
 await page.locator('.sc-image').click();await page.locator('.sc-lightbox').waitFor();
 ok(await page.locator('.sc-lightbox-copy').isVisible()&&await page.locator('.sc-lightbox-download').getAttribute('download')==='sinaq.png','Kopyala / Yüklə');
 ok(await page.evaluate(()=>{const i=document.querySelector('.sc-lightbox img'),r=i.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===i;}),'img is the top element (right-click copy)');
 await page.keyboard.press('Control+c');await page.locator('.sc-lightbox-state').filter({hasText:'Şəkil kopyalandı'}).waitFor();checks++;
 ok(state.errors.length===0,'errors '+state.errors.join('|'));await ctx.close();
 // (2) closed or idle 30 min -> bot header with logo.
 for(const opt of [{status:'closed'},{lastAt:Date.now()-31*60000}]){({ctx,page}=await open(1440,opt));await page.locator('#aiSupportToggle').click();
  await page.locator('#supportLiveState').filter({hasText:'Dərhal cavab verir'}).waitFor();ok((await page.locator('#aiSupportTitle').textContent())==='MirPanel köməkçisi','bot title '+JSON.stringify(opt));
  ok(await page.locator('.support-bot-logo').count()===1,'logo back');ok(!/Oflayn/.test(await page.locator('#aiSupportPanel header').textContent()),'no Oflayn in header');
  ok(await page.locator('article:has(.sc-image) .sc-author').textContent()==='Səma Sınaqova','old message keeps the name');await ctx.close();}
 // (1) phone: card first, round button after ~3 s; dot and unread stay on the button.
 ({ctx,page}=await open(390));const t=page.locator('#aiSupportToggle');
 ok((await t.boundingBox()).width>150,'phone card at start');await page.waitForFunction(()=>document.querySelector('#aiSupportToggle').getBoundingClientRect().width===48,null,{timeout:6000});checks++;
 ok(await t.locator('.support-launcher-dot').isVisible(),'dot on round button');ok(await t.isEnabled(),'button active');
 await page.screenshot({path:(fs.mkdirSync('outputs/support-chat-v6',{recursive:true}),'outputs/support-chat-v6/phone.png')});await ctx.close();
 console.log(JSON.stringify({ok:true,checks}));
}finally{await browser.close();}
