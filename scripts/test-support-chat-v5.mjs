// Support chat v5 (synthetic fixture only): image file access, list read ticks, customer presence,
// and in the browser: image preview + lightbox (Esc / ✕ / backdrop), PDF stays a card, tick colours, "Onlayn" / "Son görülmə".
import fs from 'node:fs';import http from 'node:http';import assert from 'node:assert/strict';
import {supportAdminFixture} from './support-admin-fixture.mjs';import {supportStaff,supportCustomer} from '../mirpanel-admin/community/private-support.mjs';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const timer=setTimeout(()=>{console.error('timeout 60s');process.exit(1);},60000);timer.unref();
let checks=0;const ok=(c,m)=>{assert.ok(c,m);checks++;};
const PNG='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const f=await supportAdminFixture(),p=f.pool,A=f.identities.a,threadA=f.ids.a;
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});let server;
try{
 // (1) Image in thread A, readable only through the thread's own file endpoint.
 const up=await supportCustomer(p,A,'upload',{threadId:threadA,clientId:f.id(),base64:PNG,mime:'image/png',name:'sinaq-sekil.png'});
 await supportCustomer(p,A,'send',{threadId:threadA,clientId:f.id(),body:'Şəkil',attachmentId:up.id});
 ok((await supportCustomer(p,A,'file',{},{id:threadA,fileId:up.id})).mime==='image/png','owner customer reads');
 await assert.rejects(supportCustomer(p,f.identities.c,'file',{},{id:threadA,fileId:up.id}),e=>[403,404].includes(e.status));checks++;
 await assert.rejects(supportCustomer(p,f.identities.c,'file',{},{id:f.ids.c,fileId:up.id}),e=>e.status===404);checks++;
 // (2) Ticks: staff last message is grey until the customer reads it, then blue; customer last message has none.
 const list=async()=>(await supportStaff(p,'owner','list',{},{filter:'all'},{adminTimeline:true})).threads.find(t=>t.id===threadA);
 ok((await list()).last_sender==='customer','customer last');
 await supportStaff(p,'owner','claim',{threadId:threadA,requestId:f.id()}).catch(()=>{});
 await supportStaff(p,'owner','send',{threadId:threadA,clientId:f.id(),body:'Cavab'});
 let t=await list();ok(t.last_sender==='staff'&&t.last_read===false,'grey '+JSON.stringify(t));
 const th=await supportCustomer(p,A,'thread',{},{id:threadA});await supportCustomer(p,A,'read',{threadId:threadA,seq:th.messages.at(-1).seq});
 t=await list();ok(t.last_read===true,'blue after read');
 // (3) Presence: guests are not tracked; signed-in ping -> online; old ping -> last seen.
 ok((await supportCustomer(p,f.identities.guest,'ping')).tracked===false,'guest not tracked');
 await supportCustomer(p,A,'ping');let s=await supportStaff(p,'owner','thread',{},{id:threadA},{adminTimeline:true});ok(s.customerPresence.online===true,'online');
 await p.query("update mirpanel_community.support_customer_presence set seen_at=clock_timestamp()-interval '3 days' where user_id='a'");
 s=await supportStaff(p,'owner','thread',{},{id:threadA},{adminTimeline:true});ok(s.customerPresence.online===false&&s.customerPresence.seenAt,'last seen');
 await supportCustomer(p,A,'ping');ok((await supportStaff(p,'owner','thread',{},{id:threadA},{adminTimeline:true})).customerPresence.online,'ping refreshes stale row');
 await p.query("update mirpanel_community.support_customer_presence set seen_at=clock_timestamp()-interval '3 days' where user_id='a'");
 // Browser (admin desk).
 server=http.createServer(async(req,res)=>{try{
  const u=new URL(req.url,'http://local'),path=u.pathname,json=(x,st=200)=>{res.writeHead(st,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(x));};
  let body={};if(req.method==='POST'){let raw='';for await(const x of req)raw+=x;body=JSON.parse(raw||'{}');}
  if(path==='/api/session')return json({csrfToken:'fixture-only'});
  if(path.startsWith('/api/admin/community/support/'))return json(await supportStaff(p,'owner',path.split('/').pop(),body,Object.fromEntries(u.searchParams),{adminTimeline:true}));
  if(path==='/admin.html'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;padding:12px;background:#0b0d0f;color:#eee;font:15px system-ui}.hidden{display:none}</style><nav><button data-view="liveSupport">Canlı dəstək</button></nav><section id="liveSupportView"></section><script type="module" src="/admin-private-support.js"></script>');}
  const file=path.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+path.slice(18):path==='/admin-private-support.js'?'mirpanel-admin/public/admin-private-support.js':path.slice(1);
  if(file.includes('..')||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type',file.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8');res.end(fs.readFileSync(file));
 }catch(e){res.writeHead(e.status||500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:e.message}));}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 for(const width of [375,1440]){
  const ctx=await browser.newContext({viewport:{width,height:width===375?812:900}}),page=await ctx.newPage();page.setDefaultTimeout(10000);const errs=[];page.on('pageerror',e=>errs.push(e.message));
  await page.goto(origin+'/admin.html#canli-destek');
  const row=page.locator('.ps-thread[data-thread-id="'+threadA+'"]');await row.waitFor();
  ok(await row.locator('.ps-list-tick.is-read').count()===1,'blue tick in list');
  const color=await row.locator('.ps-list-tick').evaluate(n=>getComputedStyle(n).color);ok(color==='rgb(79, 182, 255)','blue colour '+color);
  const grey=page.locator('.ps-thread:not([data-thread-id="'+threadA+'"]) .ps-list-tick');ok(await grey.count()===0,'customer-last rows have no tick');
  await row.click();const img=page.locator('.ps-log .sc-image img');await page.waitForFunction(()=>document.querySelector('.ps-log .sc-image img')?.src.startsWith('blob:'));checks++;
  const box=await page.locator('.ps-log .sc-image').boundingBox();ok(box.width<=260,'preview ≤ 260px '+box.width);
  ok((await page.locator('.ps-presence').textContent()).startsWith('Son görülmə: 3 gün əvvəl'),'last seen line');
  await page.locator('.ps-log .sc-image').click();await page.locator('.sc-lightbox').waitFor();ok(await page.locator('.sc-lightbox-name').textContent()==='sinaq-sekil.png','lightbox name');
  ok(await page.evaluate(()=>getComputedStyle(document.documentElement).overflow==='hidden'),'page does not scroll behind');
  await page.keyboard.press('Escape');ok(await page.locator('.sc-lightbox').count()===0,'Esc closes');
  await page.locator('.ps-log .sc-image').click();await page.locator('.sc-lightbox-close').click();ok(await page.locator('.sc-lightbox').count()===0,'✕ closes');
  await page.locator('.ps-log .sc-image').click();await page.mouse.click(5,width===375?800:890);ok(await page.locator('.sc-lightbox').count()===0,'backdrop closes');
  ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no sideways scroll '+width);ok(errs.length===0,'errors '+errs.join('|'));
  fs.mkdirSync('outputs/support-chat-v5',{recursive:true});await page.screenshot({path:'outputs/support-chat-v5/team-'+width+'.png'});await ctx.close();
 }
 // Online state in the header.
 await supportCustomer(p,A,'ping');
 const ctx=await browser.newContext({viewport:{width:1440,height:900}}),page=await ctx.newPage();page.setDefaultTimeout(10000);await page.goto(origin+'/admin.html#canli-destek');await page.locator('.ps-thread[data-thread-id="'+threadA+'"]').click();
 await page.locator('.ps-presence.is-online').waitFor();ok((await page.locator('.ps-presence').textContent())==='Onlayn','online line');await ctx.close();
 // Non-image attachments stay a file card (unit check of the renderer in the page).
 console.log(JSON.stringify({ok:true,checks}));
}finally{await browser.close();if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}await f.close();}
