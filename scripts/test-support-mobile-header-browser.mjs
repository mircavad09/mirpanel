// Synthetic data only. Admin + staff desk at 375px: two-row header, image preview via raw URL, notice preview in list.
import fs from 'node:fs';import http from 'node:http';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';import {supportCustomer,supportStaff,supportOrderNotice} from '../mirpanel-admin/community/private-support.mjs';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const out='payment-test-artifacts/support-375';fs.mkdirSync(out,{recursive:true});
const f=await shopFixture(),S='mirpanel_community.';let checks=0;const ok=(v,m)=>{assert.ok(v,m);checks++;};
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64');
await f.pool.query('create table if not exists customer_read_staff(user_id text primary key references "user"(id),active boolean not null,support boolean not null)');
await f.pool.query(`insert into "user"(id,name,email,"emailVerified") values('cx','Sınaq Müştəri Uzunadlıoğlu Abdurrahmanova','cx@example.test',true)`);
const id=(await supportCustomer(f.pool,{userId:'cx',guestHash:null},'start')).thread.id;
await supportCustomer(f.pool,{userId:'cx',guestHash:null},'send',{threadId:id,clientId:randomUUID(),topic:'payment'});
const fid=randomUUID();await f.pool.query(`insert into ${S}support_files(id,thread_id,uploader,client_id,mime,name,sha,bytes) values($1,$2,'cx',$3,'image/png','IMG_4550.png','s',$4)`,[fid,id,randomUUID(),PNG]);
await f.pool.query(`insert into ${S}support_messages(id,thread_id,client_id,sender,body,attachment_id) values($1,$2,$3,'customer','IMG_4550.png',$4)`,[randomUUID(),id,randomUUID(),fid]);
await supportOrderNotice(f.pool,'cx','Sifariş tamamlandı · №14831');
const reply=(res,d)=>{if(d&&d.rawBytes){res.writeHead(200,{'Content-Type':d.mime});return res.end(d.rawBytes);}res.writeHead(200,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(d));};
const server=http.createServer(async(req,res)=>{try{const u=new URL(req.url,'http://l'),p=u.pathname,q=Object.fromEntries(u.searchParams);let body={};if(req.method==='POST'){let raw='';for await(const x of req)raw+=x;body=JSON.parse(raw||'{}');}
 if(p==='/api/session')return reply(res,{csrfToken:'fixture-only'});
 if(p.startsWith('/api/admin/community/support/'))return reply(res,await supportStaff(f.pool,'owner',p.split('/').pop(),body,q,{adminTimeline:p.split('/').pop()!=='thread'}));
 if(p==='/admin.html'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#0b0d0f;color:#eee;font:15px system-ui}</style><section id="liveSupportView"></section><script type="module" src="/admin-private-support.js"></script>');}
 const file=p.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+p.slice(18):(fs.existsSync('mirpanel-admin/public'+p)?'mirpanel-admin/public'+p:'.'+p);
 if(!file||!fs.existsSync(file)){if(req.method==='GET'&&p.startsWith('/api/'))return reply(res,{});res.writeHead(404);return res.end();}
 res.writeHead(200,{'Content-Type':(file.endsWith('.css')?'text/css':'text/javascript')+'; charset=utf-8'});res.end(fs.readFileSync(file));
}catch(e){res.writeHead(e.status||500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:e.message}));}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{const page=await (await browser.newContext({viewport:{width:375,height:812}})).newPage();page.setDefaultTimeout(15000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin+'/admin.html#canli-destek');await page.waitForTimeout(1500);if(!(await page.locator('.ps-thread').count()))console.log('DBG',errors,await page.locator('#liveSupportView').innerHTML().then(h=>h.slice(0,600)),await page.evaluate(()=>[...performance.getEntriesByType('resource')].map(r=>r.name.split('/').pop()+':'+r.responseStatus).join(' ')));
 await page.locator('.ps-thread').first().waitFor();
 ok((await page.locator('.ps-thread').first().innerText()).includes('🔔 Sifariş tamamlandı · №14831'),'notice preview');
 ok(await page.locator('.ps-thread .ps-list-tick').first().innerText()==='✓','sent tick');
 await page.locator('.ps-thread').first().click();await page.waitForTimeout(2000);if(!(await page.locator('.ps-chat-title h3').count())){console.log('DBG2',errors,await page.evaluate(()=>document.querySelector('#liveSupportView').innerText.slice(0,500)));}await page.locator('.ps-chat-title h3').waitFor();
 await page.locator('.sc-image.is-ready').waitFor();ok((await page.locator('.sc-image img').getAttribute('src')).includes('raw=1'),'image via raw URL');
 const g=await page.evaluate(()=>{const t=document.querySelector('.ps-chat-title'),h=t.querySelector('h3'),strip=t.querySelector('.ps-title-strip'),back=t.querySelector('.ps-back');const hb=h.getBoundingClientRect(),sb=strip.getBoundingClientRect(),bb=back.getBoundingClientRect();
  return {nameLines:Math.round(h.firstChild.parentElement.scrollHeight),hTop:hb.top,hH:hb.height,stripTop:sb.top,backTop:bb.top,backBottom:bb.bottom,hW:hb.width,overflowX:getComputedStyle(strip).overflowX,docW:document.documentElement.scrollWidth};});
 ok(g.stripTop>=g.backBottom-1,'buttons on row 2');ok(g.hH<60,'name not stacked letter by letter ('+g.hH+')');ok(g.hW>80,'name has width');ok(g.overflowX==='auto','strip scrolls');ok(g.docW<=375,'no page overflow');
 await page.screenshot({path:out+'/admin-chat-375.png'});
 ok(errors.length===0,errors.join('|'));
 console.log('test-support-mobile-header-browser PASS',checks,JSON.stringify(g));
}finally{await browser.close();server.close();await f.close();}
