import assert from 'node:assert/strict';import fs from 'node:fs';import http from 'node:http';import crypto from 'node:crypto';
import pg from '../mirpanel-admin/node_modules/pg/lib/index.js';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {marketingEligibility,setMarketingPreference,marketingVersion} from '../mirpanel-admin/community/marketing-preferences.mjs';
import {handleMarketingUnsubscribe,recipientHash,writeMarketing} from '../mirpanel-admin/community/marketing-mail.mjs';
import {chromium,firefox,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const out=process.env.MARKETING_TEST_OUT||'../../outputs/marketing-consent-20261202';fs.mkdirSync(out,{recursive:true});
const root=new pg.Pool({host:'127.0.0.1',port:55494,user:'marketing_fixture',database:'postgres'}),database='marketing_test_'+Date.now();await root.query('create database '+database);await root.end();
const pool=new pg.Pool({host:'127.0.0.1',port:55494,user:'marketing_fixture',database,max:6});
const security=createPaymentSecurity({encryptionKey:Buffer.alloc(32,1).toString('base64'),tokenSecret:Buffer.alloc(32,2).toString('base64')});
const input={enabled:true,version:marketingVersion,source:'welcome'};let checks=0;
await pool.query(`create schema mirpanel_community;create table mirpanel_community."user"(id text primary key,email text,"emailVerified" boolean);create table mirpanel_community.community_profiles(user_id text primary key,blocked boolean);create table mirpanel_community.verification(id text primary key,identifier text,value text,"expiresAt" timestamptz,"createdAt" timestamptz default now(),"updatedAt" timestamptz default now());insert into mirpanel_community."user" values('u1','fixture1@example.test',true),('u2','fixture2@example.test',false),('u3','fixture3@example.test',true)`);
const status=id=>marketingEligibility(pool,security,id),auditCount=async()=>Number((await pool.query("select count(*) n from mirpanel_community.verification where identifier='marketing-audit'")).rows[0].n);
try{
 assert.equal((await status('u1')).promptAllowed,true);checks++;
 await assert.rejects(setMarketingPreference(pool,security,'u2',input),e=>e.code==='EMAIL_NOT_VERIFIED');assert.equal((await status('u2')).subscribed,false);checks++;
 await assert.rejects(status('unknown'),e=>e.status===401);checks++;
 await Promise.all(Array.from({length:6},()=>setMarketingPreference(pool,security,'u1',input)));assert.equal(await auditCount(),1);assert.equal((await status('u1')).subscribed,true);checks++;
 assert.equal((await status('u3')).subscribed,false);checks++;
 await setMarketingPreference(pool,security,'u1',{...input,enabled:false,source:'profile'});assert.equal((await status('u1')).promptAllowed,false);assert.equal((await status('u1')).unsubscribed,true);checks++;
 await assert.rejects(setMarketingPreference(pool,security,'u1',input),e=>e.status===409);checks++;
 await setMarketingPreference(pool,security,'u1',{...input,source:'profile'});assert.equal((await status('u1')).subscribed,true);checks++;
 const hash=recipientHash(security,'fixture1@example.test'),token=crypto.randomBytes(32).toString('base64url');await writeMarketing(pool,'marketing-token:'+crypto.createHash('sha256').update(token).digest('hex'),{recipientHash:hash});
 const response={setHeader(){},writeHead(s){this.status=s;},end(){}};
 await handleMarketingUnsubscribe(pool,{method:'POST'},response,new URL('http://localhost/?t='+token));assert.equal(response.status,200);assert.equal((await status('u1')).subscribed,false);assert.equal((await status('u1')).promptAllowed,false);checks++;
 const old=await auditCount();await handleMarketingUnsubscribe(pool,{method:'POST'},response,new URL('http://localhost/?t='+token));assert.equal(await auditCount(),old);checks++;
 await writeMarketing(pool,'marketing-suppression:'+hash,{reason:'RESEND_BOUNCED'});await assert.rejects(setMarketingPreference(pool,security,'u1',input),e=>e.status===409);checks++;
 await pool.query(`update mirpanel_community."user" set email='changed@example.test' where id='u1'`);assert.equal((await status('u1')).subscribed,false);checks++;
 await assert.rejects(setMarketingPreference(pool,security,'u3',{...input,version:'old'}),e=>e.status===400);checks++;
 const count=await auditCount();await setMarketingPreference(pool,security,'u3',{...input,userId:'u1'});assert.equal((await status('u3')).subscribed,true);assert.equal(await auditCount(),count+1);checks++;
 console.log(JSON.stringify({databaseChecks:checks,isolatedDatabase:database,realEmails:0}));
 if(process.argv.includes('--db-only'))process.exitCode=0;
 else await browserTests();
}finally{await pool.end();}

async function browserTests(){
 let failNext=false,delay=0,postCount=0,readFailures=0;
 async function reset(verified=true,subscribed=false,unsubscribed=false){await pool.query("delete from mirpanel_community.verification where identifier in ('marketing-consent','marketing-suppression','marketing-audit')");await pool.query(`update mirpanel_community."user" set email='fixture1@example.test',"emailVerified"=$1 where id='u1'`,[verified]);if(subscribed)await setMarketingPreference(pool,security,'u1',input);if(unsubscribed)await setMarketingPreference(pool,security,'u1',{...input,enabled:false});failNext=false;delay=0;postCount=0;}
 const server=http.createServer(async(req,res)=>{try{
  const u=new URL(req.url,'http://127.0.0.1:55495');
  if(u.pathname=== '/api/community/marketing/preferences'){
   res.setHeader('Content-Type','application/json');const who=req.headers.cookie?.includes('fixture=guest')?null:'u1';if(!who){res.writeHead(401);return res.end('{"error":"Daxil olun"}');}
   if(req.method==='GET'){if(readFailures>0){readFailures--;res.writeHead(503);return res.end('{"error":"Başlanğıc gecikməsi"}');}return res.end(JSON.stringify(await status(who)));}
   postCount++;let raw='';for await(const b of req)raw+=b;if(delay)await new Promise(r=>setTimeout(r,delay));if(failNext){failNext=false;res.writeHead(503);return res.end('{"error":"Saxlama alınmadı. Yenidən cəhd edin."}');}
   return res.end(JSON.stringify(await setMarketingPreference(pool,security,who,JSON.parse(raw))));
  }
  if(u.pathname.startsWith('/community-assets/marketing-preferences.')){const ext=u.pathname.endsWith('.css')?'css':'js';res.setHeader('Content-Type',ext==='css'?'text/css':'text/javascript');return res.end(fs.readFileSync('mirpanel-admin/community/public/marketing-preferences.'+ext));}
  if(u.pathname==='/community-assets/auth-forms.js'){res.setHeader('Content-Type','text/javascript');return res.end('export async function requestEmailConfirmation(){window.fixtureConfirmationOpened=true;}');}
  res.setHeader('Content-Type','text/html');res.end(`<!doctype html><html lang="az"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#090e15;color:white;font:16px Arial;min-height:100vh}header{padding:24px;color:#ffdf00;font-weight:bold}.cards{display:grid;grid-template-columns:repeat(4,1fr);gap:20px;padding:24px}.card{height:160px;background:linear-gradient(125deg,#243348,#111);border-radius:16px}button{padding:12px;margin:10px}</style><header>MIRPANEL · Sınaq görünüşü</header><div aria-modal="true" style="display:none">Gizli menyu</div><div aria-modal="true" style="visibility:hidden">Gizli pəncərə</div><button id="prior">Məhsullar</button><button id="profile">Profilim</button><div class="cards">${'<div class="card"></div>'.repeat(12)}</div><section id="settings"></section><script type="module">import {initMarketingPreferences,mountMarketingPreference} from '/community-assets/marketing-preferences.js?v=consent-1';window.mirpanelAccountProfile=document.cookie.includes('fixture=guest')?null:{user_id:'u1'};window.preferences=initMarketingPreferences();document.querySelector('#prior').focus();document.querySelector('#profile').onclick=()=>mountMarketingPreference(document.querySelector('#settings'));</script></html>`);
 }catch(e){res.writeHead(e.status||500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:e.message,code:e.code}));}});
 await new Promise(r=>server.listen(55495,'127.0.0.1',r));const results=[];
 try{for(const engine of [chromium,firefox,webkit]){
  const browser=await engine.launch(engine===chromium?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{});
  try{
   for(const [width,height] of [[320,900],[390,900],[430,900],[1440,900],[320,480],[390,400],[430,320],[1440,400]]){
    await reset();const ctx=await browser.newContext({viewport:{width,height}}),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{const n=document.createElement('aside');n.setAttribute('aria-modal','true');n.setAttribute('aria-hidden','true');n.style.cssText='position:fixed;left:-340px;top:0;width:320px;height:100vh';document.body.append(n);},{once:true}));
    await page.goto('http://127.0.0.1:55495/');const d=page.locator('.mp-marketing-dialog');await d.waitFor();await page.waitForTimeout(100);
    const geometry=await d.evaluate(n=>{const r=n.getBoundingClientRect(),s=getComputedStyle(n),back=getComputedStyle(n,'::backdrop');return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height,backdrop:back.backgroundColor,blur:back.backdropFilter};});
    assert.ok(geometry.left>=19.5&&geometry.right<=width-19.5);assert.ok(geometry.width<=480&&geometry.top>=19.5&&geometry.bottom<=height-19.5);assert.match(geometry.backdrop,/0\.28/);
    assert.equal(await d.locator('.mp-marketing-brand,.mp-marketing-note').count(),0);
    await d.getByRole('button',{name:'Aktiv et'}).scrollIntoViewIfNeeded();assert.equal(await d.getByRole('button',{name:'Aktiv et'}).isVisible(),true);
    assert.equal(await d.locator('button').count(),2);assert.equal(await d.getByRole('button',{name:'Aktiv et'}).count(),1);
    await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),'Bağla');await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement?.textContent),'Aktiv et');
    if(width===390||width===1440)await page.screenshot({path:out+'/sample-'+engine.name()+'-'+width+(height===900?'':'x'+height)+'.png'});
    await d.getByRole('button',{name:'Bağla',exact:true}).click();assert.equal(await page.evaluate(()=>document.activeElement?.id),'prior');assert.equal((await status('u1')).subscribed,false);
    await page.reload();await page.waitForTimeout(850);assert.equal(await d.count(),0);
    await page.evaluate(()=>{history.pushState({},'','/mehsul');dispatchEvent(new Event('mirpanel:route-ready'));});await page.waitForTimeout(400);assert.equal(await d.count(),0);
    await ctx.close();results.push({engine:engine.name(),width,height,geometry,layout:true,focus:true,visitDismiss:true,errors});assert.deepEqual(errors,[]);
   }
   await reset();readFailures=2;const ctx=await browser.newContext({viewport:{width:390,height:900}}),page=await ctx.newPage();await page.goto('http://127.0.0.1:55495/');let d=page.locator('.mp-marketing-dialog');await d.waitFor();assert.equal(readFailures,0);
   failNext=true;await d.getByRole('button',{name:'Aktiv et'}).click();await d.getByRole('alert').filter({hasText:'Saxlama alınmadı'}).waitFor();assert.equal((await status('u1')).subscribed,false);
   delay=350;await d.getByRole('button',{name:'Aktiv et'}).dblclick({force:true});await d.waitFor({state:'detached'});assert.equal(postCount,2);assert.equal(await auditCount(),1);assert.equal((await status('u1')).subscribed,true);
   const device=await browser.newContext(),other=await device.newPage();await other.goto('http://127.0.0.1:55495/');await other.waitForTimeout(850);assert.equal(await other.locator('.mp-marketing-dialog').count(),0);await device.close();
   await page.locator('#profile').click();await page.locator('.mp-marketing-settings').getByRole('button',{name:'Abunəlikdən çıx'}).click();await page.getByText('E-poçt yenilikləri söndürülüb.',{exact:true}).waitFor();assert.equal((await status('u1')).unsubscribed,true);
   await ctx.close();const fresh=await browser.newContext(),freshPage=await fresh.newPage();await freshPage.goto('http://127.0.0.1:55495/');await freshPage.waitForTimeout(850);assert.equal(await freshPage.locator('.mp-marketing-dialog').count(),0);await fresh.close();
   await reset(false);const unverified=await browser.newContext(),up=await unverified.newPage();await up.goto('http://127.0.0.1:55495/');await up.waitForTimeout(850);assert.equal(await up.locator('.mp-marketing-dialog').count(),0);await up.locator('#profile').click();await up.locator('.mp-marketing-settings').getByRole('button',{name:'E-poçtu təsdiqlə'}).click();await up.waitForFunction(()=>window.fixtureConfirmationOpened===true);assert.equal((await status('u1')).subscribed,false);await unverified.close();
   await reset();const guest=await browser.newContext();await guest.addCookies([{name:'fixture',value:'guest',url:'http://127.0.0.1:55495'}]);const gp=await guest.newPage();await gp.goto('http://127.0.0.1:55495/');await gp.waitForTimeout(850);assert.equal(await gp.locator('.mp-marketing-dialog').count(),0);await guest.close();
   const visit=await browser.newContext(),vp=await visit.newPage();await vp.goto('http://127.0.0.1:55495/');await vp.locator('.mp-marketing-dialog').waitFor();await vp.keyboard.press('Escape');assert.equal(await vp.locator('.mp-marketing-dialog').count(),0);await visit.close();
   const waiting=await browser.newContext(),wp=await waiting.newPage();await wp.addInitScript(()=>sessionStorage.setItem('mirpanel:signup-confirmation','{"path":"/"}'));await wp.goto('http://127.0.0.1:55495/');await wp.waitForTimeout(900);assert.equal(await wp.locator('.mp-marketing-dialog').count(),0);await wp.evaluate(()=>{sessionStorage.removeItem('mirpanel:signup-confirmation');dispatchEvent(new Event('mirpanel:route-ready'));});await wp.locator('.mp-marketing-dialog').waitFor();await waiting.close();
   console.log(JSON.stringify({engine:engine.name(),scenarios:'save failure, retry, duplicate click, second device, profile unsubscribe, opted-out visit, unverified, guest, new visit, Escape',passed:true}));
  }finally{await browser.close();}
 }}finally{await new Promise(r=>server.close(r));}
 fs.writeFileSync(out+'/isolated-results.json',JSON.stringify({databaseChecks:checks,results,emailsSent:0},null,2));
}
