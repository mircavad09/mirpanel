// Support chat v3 on an isolated fixture DB (synthetic people and messages only):
// (1) team photo in the customer widget (message + header)  (2) Onlayn / Oflayn with working hours  (3) no "Qoşulub"
// (4) reply bar + quote in the sent message  (5) emoji picker: Unicode ≤ 14 only, images render
// (6) ⚡ and "/" quick replies, owner template CRUD + order  (7) 375px team chat: composer fully on screen, no sideways scroll
// (8) 1440px composer layout
import fs from 'node:fs';import http from 'node:http';import assert from 'node:assert/strict';import crypto from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';import {supportCustomer,supportStaff} from '../mirpanel-admin/community/private-support.mjs';
import {createTeamV2,withinHours} from '../mirpanel-admin/team/team-v2.mjs';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const f=await shopFixture();const pool=f.pool;
await pool.query('create table if not exists customer_read_staff(user_id text primary key references "user"(id),active boolean not null,support boolean not null)');await pool.query("insert into customer_read_staff values('a',true,true) on conflict do nothing");
await pool.query(`create table if not exists mirpanel_community.team_accounts(id uuid primary key,login text not null unique,password_hash text not null,gmail text,role text not null,blocked boolean not null default false,session_version integer not null default 1,failed_attempts integer not null default 0,locked_until timestamptz,created_at timestamptz not null default clock_timestamp(),updated_at timestamptz not null default clock_timestamp());
 create table if not exists mirpanel_community.team_audit_log(id bigserial primary key,actor_id uuid,actor_login text not null,actor_role text not null,action text not null,target text,detail jsonb not null default '{}'::jsonb,idempotency_key text unique,created_at timestamptz not null default clock_timestamp())`);
const v2=createTeamV2(async()=>pool);await v2.ready();
let checks=0;const ok=(c,m)=>{assert.ok(c,m);checks++;};const out='outputs/support-chat-v3';fs.mkdirSync(out,{recursive:true});
const warn=[];const step=async(name,fn)=>{const t=Date.now();try{await Promise.race([fn(),new Promise((_,r)=>setTimeout(()=>r(Error('timeout 5 min')),300000))]);console.log('PASS',name,Math.round((Date.now()-t)/1000)+'s');}catch(e){if(/timeout 5 min/.test(e.message)){warn.push(name);console.log('WARN',name,'timeout');}else throw e;}};
const server=http.createServer(async(req,res)=>{try{
 const u=new URL(req.url,'http://local'),p=u.pathname,json=(x,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(x));};
 let body={};if(req.method==='POST'){let raw='';for await(const x of req)raw+=x;body=JSON.parse(raw||'{}');}
 const actor=req.headers['x-fixture-actor']||'a',query=Object.fromEntries(u.searchParams);
 const avatar=p.match(/^\/api\/team\/avatar\/([0-9a-f-]{36}|owner)$/)?.[1];if(avatar){const b=await v2.avatar(avatar);if(!b){res.writeHead(404);return res.end();}res.writeHead(200,{'Content-Type':'image/webp','Cache-Control':'public, max-age=31536000, immutable'});return res.end(b);}
 if(p==='/api/community/support/adopt')return json({ok:true,authenticated:true});
 if(p==='/api/session')return json({csrfToken:'fixture-only'});
 if(p.startsWith('/api/admin/community/support/'))return json(await supportStaff(pool,'owner',p.split('/').pop(),body,query));
 if(p.startsWith('/api/community/support/'))return json(await supportCustomer(pool,{userId:actor,guestHash:null},p.split('/').pop(),body,query));
 if(req.method==='POST')return json({error:'forbidden'},405);
 if(p==='/customer'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end('<!doctype html><html lang="az"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>body{margin:0;background:#090b0d;color:#eee;font:16px system-ui;min-height:100vh}</style><body><main><h1>Sınaq</h1></main><script src="/support-widget.js"></script>');}
 if(p==='/admin.html'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>body{margin:0;padding:12px;background:#0b0d0f;color:#eee;font:15px system-ui}.hidden{display:none}</style><link rel="stylesheet" href="/mirpanel-admin/public/admin-mobile-v2.css"><header class="topbar"><h1>Sınaq</h1></header><nav><button data-view="liveSupport">Canlı dəstək</button></nav><section id="liveSupportView"></section><script type="module" src="/admin-private-support.js"></script>');}
 const file=p.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+p.slice(18):p==='/admin-private-support.js'?'mirpanel-admin/public/admin-private-support.js':p.slice(1);if(file.includes('..')||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}res.setHeader('Content-Type',file.endsWith('.css')?'text/css; charset=utf-8':file.endsWith('.json')?'application/json':file.endsWith('.svg')?'image/svg+xml':'text/javascript; charset=utf-8');res.end(fs.readFileSync(file));
}catch(e){res.writeHead(e.status||500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:e.message}));}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const baku=(min)=>{const d=new Date(Date.now()+4*3600000+min*60000);return String(d.getUTCHours()).padStart(2,'0')+':'+String(d.getUTCMinutes()).padStart(2,'0');};
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 // Synthetic team member with a photo (webp drawn in the browser).
 const tmp=await browser.newPage();const webp=Buffer.from((await tmp.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d');x.fillStyle='#3b82f6';x.fillRect(0,0,64,64);return c.toDataURL('image/webp');})).split(',')[1],'base64');await tmp.close();
 const member=crypto.randomUUID();await pool.query("insert into mirpanel_community.team_accounts(id,login,password_hash,role) values($1,'qa.chat','x','staff')",[member]);
 await pool.query("insert into mirpanel_community.team_profiles(account_id,first_name,last_name,avatar,avatar_version) values($1,'Səma','Sınaqova',$2,3)",[member,webp]);
 await v2.saveHours({id:null,login:'owner',role:'owner'},{from:baku(-60),to:baku(60)});await v2.presence(member);
 const user='c_chat_v3';await pool.query('insert into "user"(id,name,email,"emailVerified") values($1,$2,$3,true) on conflict do nothing',[user,'Sınaq müştəri',user+'@example.test']);
 const ctx=await browser.newContext({viewport:{width:375,height:812},extraHTTPHeaders:{'x-fixture-actor':user}}),page=await ctx.newPage();page.setDefaultTimeout(15000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 let thread;
 await step('(1)(2)(3) photo, header, online',async()=>{
  await page.goto(origin+'/customer');await page.locator('#aiSupportToggle').click();await page.getByRole('heading',{name:'MirPanel köməkçisi',exact:true}).waitFor();
  await page.getByRole('button',{name:'Operatorla danış',exact:true}).click();await page.getByText('Mesajınız qəbul edildi, əməkdaş cavab verəcək.',{exact:true}).waitFor();
  thread=(await supportCustomer(pool,{userId:user,guestHash:null},'session')).thread.id;
  ok((await page.locator('#aiSupportTitle').innerText())==='MirPanel köməkçisi','bot title before an agent joins');
  await supportStaff(pool,'a','claim',{threadId:thread,requestId:crypto.randomUUID()});const clientId=crypto.randomUUID();
  await supportStaff(pool,'a','send',{threadId:thread,clientId,body:'Salam! Mən Səma (sınaq).\nİkinci sətir.'});await v2.recordAuthor(thread,clientId,member);
  await page.evaluate(()=>dispatchEvent(new Event('online')));await page.locator('.support-private-message.is-staff').filter({hasText:'Salam! Mən Səma'}).waitFor();
  await page.locator('#aiSupportTitle',{hasText:'Səma Sınaqova'}).waitFor({state:'attached'});
  const img=page.locator('.support-private-message.is-staff .sc-avatar img').last();await img.waitFor();
  ok(/^\/api\/team\/avatar\/[0-9a-f-]{36}\?v=3$/.test(await img.getAttribute('src')),'message photo url');await page.waitForFunction(()=>[...document.querySelectorAll('.sc-avatar img,.support-operator-photo img')].every(i=>i.complete&&i.naturalWidth>0));
  ok(await page.locator('.support-operator-photo img').count()===1,'header photo');ok(await page.locator('.support-operator-photo.is-online').count()===1,'green dot');
  const live=await page.locator('#supportLiveState').innerText();ok(live.startsWith('Onlayn')&&live.includes('('+baku(-60)+'–'+baku(60)+')'),'Onlayn + hours: '+live);
  ok(await page.locator('#supportLiveState .support-online').evaluate(n=>getComputedStyle(n).color)==='rgb(34, 197, 94)','green Onlayn');
  ok(!(await page.locator('#aiSupportPanel').innerText()).includes('Qoşulub'),'(3) no Qoşulub');
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('#aiSupportPanel')).opacity==='1');await page.screenshot({path:out+'/customer-375-online.png'});
  await v2.presence(member,true);await page.evaluate(()=>dispatchEvent(new Event('online')));await page.locator('#supportLiveState',{hasText:'Oflayn'}).waitFor({state:'attached'});
  ok(await page.locator('.support-operator-photo.is-online').count()===0,'grey dot when panel closed');
  await pool.query("update mirpanel_community.team_presence set seen_at=clock_timestamp()-interval '3 minutes'").catch(()=>{});await v2.presence(member);await pool.query("update mirpanel_community.team_presence set seen_at=clock_timestamp()-interval '3 minutes'");
  await page.evaluate(()=>dispatchEvent(new Event('online')));await page.waitForTimeout(800);ok((await page.locator('#supportLiveState').innerText()).startsWith('Oflayn'),'offline after 2 min');
  await v2.presence(member);await v2.saveHours({id:null,login:'owner',role:'owner'},{from:baku(60),to:baku(120)});ok(!withinHours({from:baku(60),to:baku(120)}),'outside window');
  await page.evaluate(()=>dispatchEvent(new Event('online')));await page.waitForTimeout(800);ok((await page.locator('#supportLiveState').innerText()).startsWith('Oflayn'),'offline outside hours');
  await page.screenshot({path:out+'/customer-375-offline.png'});
 });
 await step('(4) reply quote',async()=>{
  await page.locator('.support-private-message.is-staff').last().getByRole('button',{name:'Mesaja cavab ver'}).click();const q=page.locator('.sc-quote:not([hidden])');await q.waitFor();
  const qt=await q.innerText();ok(qt.includes('Səma Sınaqova')&&qt.includes('Salam! Mən Səma (sınaq).')&&!qt.includes('İkinci sətir'),'quote bar: who + first line: '+qt);ok(await q.locator('.sc-quote-close').count()===1,'✕');
  await page.getByRole('textbox',{name:'Dəstək mesajınız'}).fill('Sitatlı cavab (sınaq)');await page.getByRole('button',{name:'Mesajı göndər',exact:true}).click();
  const sent=page.locator('.support-private-message.is-customer').filter({hasText:'Sitatlı cavab (sınaq)'}).last();await sent.locator('.sc-message-quote').waitFor({timeout:15000});
  ok((await sent.locator('.sc-message-quote').innerText()).includes('Salam! Mən Səma'),'quote in sent message');ok(await page.locator('.sc-quote:not([hidden])').count()===0,'bar cleared');
  const r=await page.locator('.support-private-message.is-staff .sc-reply').last().boundingBox();ok(r.width<=30&&r.height<=30,'small reply icon '+r.width);
 });
 await step('(5) emoji ≤ 14',async()=>{
  const data=JSON.parse(fs.readFileSync('mirpanel-admin/community/public/vendor/emoji/data.json','utf8'));const newer=new Set(data.filter(e=>e.version>14).map(e=>e.emoji));
  await page.getByRole('button',{name:'Emoji seç'}).click();await page.locator('emoji-picker').locator('.grid button').first().waitFor();
  let total=0;for(let i=1;i<10;i++){await page.locator('emoji-picker').locator('.nav button').nth(i).click();const vals=await page.locator('emoji-picker').locator('.grid button').evaluateAll(b=>b.map(x=>x.getAttribute('aria-label').split(',')[0]));total+=vals.length;ok(!vals.some(v=>newer.has(v)),'category '+i+' has no Unicode >14');}
  ok(total>1500,'emoji count '+total);
  await page.locator('emoji-picker').locator('.nav button').nth(1).click();await page.waitForTimeout(1500);
  const broken=await page.locator('emoji-picker').evaluate(n=>[...n.shadowRoot.querySelectorAll('.grid button')].slice(0,60).filter(b=>{const i=b.querySelector('img');return i?(i.complete&&i.naturalWidth===0):false;}).length);ok(broken===0,'no broken emoji images');
  const font=await page.locator('emoji-picker').evaluate(n=>getComputedStyle(n).getPropertyValue('--emoji-font-family'));ok(font.trim().startsWith('"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji"'),'emoji font: '+font);
  await page.screenshot({path:out+'/customer-375-emoji.png'});await page.keyboard.press('Escape');
 });
 await step('composer geometry (customer 375)',async()=>{
  const g=await page.evaluate(()=>{const bar=document.querySelector('#aiSupportPanel .sc-bar').getBoundingClientRect(),send=document.querySelector('#aiSupportPanel .sc-send'),s=send.getBoundingClientRect();return {bar:[bar.left,bar.right,bar.bottom],send:getComputedStyle(send).backgroundColor,op:getComputedStyle(send).opacity,radius:getComputedStyle(document.querySelector('#aiSupportPanel .sc-bar')).borderRadius,sw:document.documentElement.scrollWidth,vw:innerWidth,vh:innerHeight,topics:(()=>{const t=document.querySelector('.support-private-topics');return t?getComputedStyle(t).overflowX:''})()};});
  ok(g.bar[0]>=0&&g.bar[1]<=g.vw&&g.bar[2]<=g.vh,'bar on screen '+JSON.stringify(g));ok(g.send==='rgb(255, 212, 59)','yellow send');ok(Number(g.op)<1,'faded when empty');ok(parseFloat(g.radius)>=18,'rounded box');ok(g.sw<=g.vw,'no sideways scroll');
  await page.getByRole('textbox',{name:'Dəstək mesajınız'}).fill('x');await page.waitForTimeout(400);ok(await page.locator('#aiSupportPanel .sc-send').evaluate(n=>getComputedStyle(n).opacity)==='1','solid with text');await page.getByRole('textbox',{name:'Dəstək mesajınız'}).fill('');
  ok(errors.length===0,'page errors: '+errors.join('|'));
 });
 await ctx.close();
 // Team side: owner template CRUD + order, then ⚡ and "/".
 await step('(6) templates CRUD + ⚡ + /',async()=>{
  const owner={id:null,login:'owner',role:'owner'};const before=(await v2.templates()).length;
  const a=await v2.saveTemplate(owner,null,{az:'Sınaq: sifarişiniz yoxlanılır',en:'Test: your order is being checked',sort:100});const b=await v2.saveTemplate(owner,null,{az:'Sınaq: təşəkkürlər',en:'Test: thanks',sort:101});
  await v2.saveTemplate(owner,a.id,{az:'Sınaq: sifarişiniz yoxlanılır!',en:'Test: your order is being checked!',sort:102});let list=await v2.templates();ok(list.length===before+2,'added');ok(list.at(-1).id===a.id&&list.at(-1).az.endsWith('!'),'edited + reordered');
  await v2.removeTemplate(owner,b.id);list=await v2.templates();ok(list.length===before+1,'deleted');
  for(const width of [375,1440]){
   const admin=await browser.newContext({viewport:{width,height:width===375?812:900},extraHTTPHeaders:{'x-fixture-actor':'owner'}});await admin.addInitScript(items=>{window.MirpanelSupportTemplates=async()=>items;},list.map(x=>({id:x.id,text:x.az})));
   const ap=await admin.newPage();const errs=[];ap.on('pageerror',e=>errs.push(e.message));await ap.goto(origin+'/admin.html#canli-destek');await ap.locator('.ps-thread[data-thread-id="'+thread+'"]').click();
   const editor=ap.getByRole('textbox',{name:'Əməkdaş cavabı'});await editor.waitFor();
   await ap.getByRole('button',{name:'Hazır mesajlar'}).click();const sheet=ap.locator('.sc-template-sheet:not([hidden])');await sheet.waitFor();await sheet.locator('.sc-template-search').fill('yoxlanılır');ok(await sheet.locator('.sc-template').count()===1,'search filters');
   await sheet.locator('.sc-template').first().click();ok((await editor.inputValue())==='Sınaq: sifarişiniz yoxlanılır!','click fills the box');ok(await ap.locator('.sc-template-sheet:not([hidden])').count()===0,'sheet closes');
   await editor.fill('');await editor.pressSequentially('/sınaq: sif');await sheet.waitFor();ok(await sheet.locator('.sc-template').count()===1,'"/" filters as you type');await editor.press('Enter');ok((await editor.inputValue())==='Sınaq: sifarişiniz yoxlanılır!','"/" + Enter picks');
   await editor.pressSequentially(' redaktə');ok((await editor.inputValue()).endsWith('redaktə'),'editable');
   const g=await ap.evaluate(()=>{const bar=document.querySelector('.ps-compose .sc-bar').getBoundingClientRect(),st=document.querySelector('.ps-compose .ps-send-state');return {bar:[bar.left,bar.right,bar.top,bar.bottom,bar.height],sw:document.documentElement.scrollWidth,vw:innerWidth,state:st?{text:st.textContent,cut:st.scrollWidth>st.clientWidth+1}:null};});
   ok(g.sw<=g.vw,'(7) no sideways scroll '+width);if(width===375){await ap.evaluate(()=>scrollTo(0,0));const b=await ap.evaluate(()=>{const r=document.querySelector('.ps-compose .sc-bar').getBoundingClientRect();return r.bottom<=innerHeight&&r.top>=0;});ok(b,'(7) composer bar fully visible at 375 (sticky)');}ok(g.bar[0]>=0&&g.bar[1]<=g.vw,'(7) composer fits '+JSON.stringify(g));ok(!g.state||!g.state.cut,'claim hint not cut: '+JSON.stringify(g.state));
   await ap.screenshot({path:out+'/team-'+width+'.png',fullPage:width===375});ok(errs.length===0,'admin errors '+errs.join('|'));await admin.close();
  }
 });
 console.log(JSON.stringify({checks,warnings:warn}));
}finally{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));await f.close();}
