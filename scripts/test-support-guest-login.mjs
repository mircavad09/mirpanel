// Synthetic only. Guests cannot write to live support; signed-in customers can; guest screen in headless Chrome.
import fs from 'node:fs';import http from 'node:http';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';import {supportCustomer,ensurePrivateSupport} from '../mirpanel-admin/community/private-support.mjs';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const f=await shopFixture(),pool=f.pool,S='mirpanel_community.';let checks=0;const ok=(v,m)=>{assert.ok(v,m);checks++;};
const out='payment-test-artifacts/support-guest';fs.mkdirSync(out,{recursive:true});
const guest={userId:null,guestHash:'c'.repeat(64)},count=async()=>Number((await pool.query(`select count(*) n from ${S}support_threads`)).rows[0].n);
const login=e=>e.status===401&&e.code==='SUPPORT_LOGIN_REQUIRED'&&e.message==='Canlı dəstəyə yazmaq üçün hesabınıza daxil olun.';
try{
 await pool.query(`insert into "user"(id,name,email,"emailVerified") values('u1','Synth User','u1@example.test',true)`);
 await ensurePrivateSupport(pool);const n0=await count();
 for(const [action,body] of [['start',{}],['send',{threadId:randomUUID(),clientId:randomUUID(),topic:'payment'}],['send',{threadId:randomUUID(),clientId:randomUUID(),body:'salam'}],['send',{threadId:randomUUID(),clientId:randomUUID(),handoff:true}],['upload',{threadId:randomUUID(),clientId:randomUUID(),name:'x.png',mime:'image/png',base64:'AA=='}],['product-request',{clientId:randomUUID(),productName:'x'}]])
  await assert.rejects(supportCustomer(pool,guest,action,body),login,action),checks++;
 ok(await count()===n0,'guest creates no thread');
 ok((await supportCustomer(pool,guest,'session')).thread===null,'guest session read-only');
 const me={userId:'u1',guestHash:null},t=(await supportCustomer(pool,me,'start')).thread;ok(!!t.id,'signed-in start');
 const sent=await supportCustomer(pool,me,'send',{threadId:t.id,clientId:randomUUID(),topic:'payment'});ok(!!sent,'signed-in send 200');
 // headless guest screen
 const server=http.createServer(async(req,res)=>{try{const u=new URL(req.url,'http://l'),p=u.pathname;let body={};if(req.method==='POST'){let raw='';for await(const x of req)raw+=x;body=JSON.parse(raw||'{}');}
  const json=(x,s=200)=>{res.writeHead(s,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(x));};
  if(p==='/customer'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end('<!doctype html><html lang="az"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#090b0d;color:#eee;font:16px system-ui;min-height:100vh}</style><body><main><h1>Sınaq</h1></main><script src="/support-widget.js"></script>');}
  if(p.startsWith('/api/community/support/')){try{return json(await supportCustomer(pool,guest,p.split('/').pop(),body,Object.fromEntries(u.searchParams)));}catch(e){return json({error:e.message,...(e.code?{code:e.code}:{})},e.status||500);}}
  if(p.startsWith('/api/'))return json({});
  const file=p.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+p.slice(18):fs.existsSync('mirpanel-admin/public'+p)?'mirpanel-admin/public'+p:'.'+p;
  if(file.includes('..')||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}
  res.writeHead(200,{'Content-Type':(file.endsWith('.css')?'text/css':'text/javascript')+'; charset=utf-8'});res.end(fs.readFileSync(file));
 }catch(e){res.writeHead(500);res.end();}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{const page=await (await browser.newContext({viewport:{width:390,height:844}})).newPage();page.setDefaultTimeout(15000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/customer');await page.locator('#aiSupportToggle').click();await page.locator('.support-guest-gate:not([hidden])').waitFor();
  const v=await page.evaluate(()=>{const vis=s=>[...document.querySelectorAll(s)].some(n=>n.offsetParent!==null);const a=document.querySelector('.support-guest-login');
   return {title:document.querySelector('.support-guest-gate h3').textContent,login:a.textContent,href:a.getAttribute('href'),signup:!!document.querySelector('.support-guest-signup'),back:document.querySelector('.support-guest-back').textContent,
    compose:vis('.support-private-compose'),topics:vis('.support-private-topics button'),handoff:vis('.support-private-handoff'),textarea:vis('#aiSupportPanel textarea'),file:vis('#aiSupportPanel input[type=file]')};});
  ok(v.title==='Canlı Dəstəyə Xoş Gəlmisiniz');ok(v.login==='Daxil ol');ok(/^\/hesab\?mode=login&next=%2Fcustomer$/.test(v.href),'same-site next '+v.href);ok(v.signup);ok(v.back==='← Hazır suallara qayıt');
  ok(!v.compose&&!v.topics&&!v.handoff&&!v.textarea&&!v.file,'no input/topics/operator/file '+JSON.stringify(v));
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('#aiSupportPanel')).opacity==='1');const box=await page.locator('.support-guest-login').boundingBox();ok(box&&box.width>200&&box.y>0&&box.y<844,'login button on screen');await page.screenshot({path:out+'/guest-390.png'});ok(errors.length===0,errors.join('|'));
 }finally{await browser.close();server.close();}
 console.log('test-support-guest-login PASS',checks);
}finally{await f.close();}
