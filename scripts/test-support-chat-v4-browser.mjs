// Support chat v4 in the browser (synthetic fixture only): search box + four tabs, notices on the right,
// ⚡ opens on the first click, "+ Əlavə et" at the end, no AbortError text. 375px and 1440px.
import fs from 'node:fs';import http from 'node:http';import assert from 'node:assert/strict';
import {supportAdminFixture} from './support-admin-fixture.mjs';import {supportStaff} from '../mirpanel-admin/community/private-support.mjs';
import {orderChatHistory} from '../mirpanel-admin/community/order-chat.mjs';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const timer=setTimeout(()=>{console.error('timeout 60s');process.exit(1);},60000);timer.unref();
const f=await supportAdminFixture();let checks=0;const ok=(c,m)=>{assert.ok(c,m);checks++;};
await orderChatHistory(f.pool,'a',{});
let abortOnce=true;
const server=http.createServer(async(req,res)=>{try{
 const u=new URL(req.url,'http://local'),p=u.pathname,json=(x,s=200)=>{res.writeHead(s,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(x));};
 let body={};if(req.method==='POST'){let raw='';for await(const x of req)raw+=x;body=JSON.parse(raw||'{}');}
 if(p==='/api/session')return json({csrfToken:'fixture-only'});
 if(p.startsWith('/api/admin/community/support/'))return json(await supportStaff(f.pool,'owner',p.split('/').pop(),body,Object.fromEntries(u.searchParams),{adminTimeline:true}));
 if(p==='/admin.html'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;padding:12px;background:#0b0d0f;color:#eee;font:15px system-ui}.hidden{display:none}</style><link rel="stylesheet" href="/mirpanel-admin/public/admin-mobile-v2.css"><nav><button data-view="liveSupport">Canlı dəstək</button></nav><section id="liveSupportView"></section><script type="module" src="/admin-private-support.js"></script>');}
 const file=p.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+p.slice(18):p==='/admin-private-support.js'?'mirpanel-admin/public/admin-private-support.js':p.slice(1);
 if(file.includes('..')||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}
 res.setHeader('Content-Type',file.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8');res.end(fs.readFileSync(file));
}catch(e){res.writeHead(e.status||500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:e.message}));}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 for(const width of [375,1440]){
  const ctx=await browser.newContext({viewport:{width,height:width===375?812:900}});
  await ctx.addInitScript(()=>{let mine=[{id:'p1',text:'Şəxsi sınaq cavabı',personal:true}];
   window.MirpanelPersonalReplies={editable:true,async add(t){mine.push({id:'p'+(mine.length+1),text:t,personal:true});},async edit(){},async remove(id){mine=mine.filter(x=>x.id!==id);}};
   window.MirpanelSupportTemplates=async()=>{await new Promise(r=>setTimeout(r,150));return [{id:'s1',text:'Ortaq sınaq cavabı'},...mine];};});
  const page=await ctx.newPage();page.setDefaultTimeout(10000);const errs=[];page.on('pageerror',e=>errs.push(e.message));
  // A cancelled fetch must not reach the status line.
  await page.route('**/api/admin/community/support/count*',r=>abortOnce?(abortOnce=false,r.abort('aborted')):r.continue());
  await page.goto(origin+'/admin.html#canli-destek');
  const tabs=page.locator('.ps-filters button');await page.waitForFunction(()=>document.querySelector('.ps-filters button')?.textContent.includes(' · '));
  const labels=await tabs.allTextContents();ok(labels.length===4&&/^Hamısı · \d+$/.test(labels[0])&&/^Oxunmamışlar · \d+$/.test(labels[1])&&/^Yeni müştərilər · \d+$/.test(labels[2])&&/^Sifariş edənlər · \d+$/.test(labels[3]),'tabs '+labels);
  const search=page.locator('.ps-search input');ok(await search.isVisible(),'search visible');
  await search.fill('8001');await page.waitForFunction(id=>document.querySelectorAll('.ps-thread').length===1&&document.querySelector('.ps-thread').dataset.threadId===id,f.ids.a);checks++;
  await page.locator('.ps-filters button').nth(2).click();await page.waitForFunction(()=>!document.querySelector('.ps-thread'));checks++;
  await page.locator('.ps-filters button').nth(0).click();await page.locator('.ps-thread[data-thread-id="'+f.ids.a+'"]').click();
  const notice=page.locator('.ps-log .mp-chat-order-message').first();await notice.waitFor();
  const g=await page.evaluate(()=>{const log=document.querySelector('.ps-log').getBoundingClientRect(),n=document.querySelector('.ps-log .mp-chat-order-message').getBoundingClientRect(),c=document.querySelector('.ps-log .ps-message:not(.sc-system)')?.getBoundingClientRect();return {right:log.right-n.right,left:n.left-log.left,cust:c?c.left-log.left:null,sw:document.documentElement.scrollWidth,vw:innerWidth};});
  ok(g.right<g.left,'notice on the right '+JSON.stringify(g));ok(g.cust===null||g.cust<40,'customer on the left '+JSON.stringify(g));ok(g.sw<=g.vw,'no sideways scroll '+width);
  await page.getByRole('button',{name:'Hazır mesajlar'}).click();const sheet=page.locator('.sc-template-sheet:not([hidden])');await sheet.waitFor();checks++;
  await page.waitForFunction(()=>document.querySelectorAll('.sc-template-sheet .sc-template').length>=2);const items=await sheet.locator('.sc-template').allTextContents();ok(items[0]==='Ortaq sınaq cavabı'&&items[1]==='Şəxsi sınaq cavabı','shared first, then personal '+items);
  const add=sheet.locator('.sc-template-add');ok(await add.isVisible(),'+ Əlavə et');await add.click();await sheet.locator('.sc-template-editor textarea').fill('Yeni şəxsi cavab');await sheet.locator('.sc-template-save').click();
  await page.waitForFunction(()=>[...document.querySelectorAll('.sc-template')].some(b=>b.textContent==='Yeni şəxsi cavab'));checks++;
  const status=await page.locator('.ps-status').textContent();ok(!/abort/i.test(status||''),'no AbortError text: '+status);ok(errs.length===0,'page errors '+errs.join('|'));
  fs.mkdirSync('outputs/support-chat-v4',{recursive:true});await page.screenshot({path:'outputs/support-chat-v4/team-'+width+'.png'});await ctx.close();
 }
 console.log(JSON.stringify({ok:true,checks}));
}finally{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));await f.close();}
