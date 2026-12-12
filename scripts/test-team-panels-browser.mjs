// Browser check: owner Komanda page (create account, audit log in Azerbaijani), no console errors.
// Staff / seller in the admin shell: test-team-admin-shell-browser.mjs (real server).
// Real team pages, real admin.css, real team layer; existing admin handlers stubbed. Synthetic data.
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {shopFixture} from './shop-test-fixture.mjs';
import {createTeamStore} from '../mirpanel-admin/team/team-store.mjs';
import {createTeamHttp} from '../mirpanel-admin/team/team-http.mjs';
const pub=new URL('../mirpanel-admin/public/',import.meta.url);
const f=await shopFixture();const {pool}=f;
const json=(res,s,b,h={})=>{res.writeHead(s,{'Content-Type':'application/json',...h});res.end(JSON.stringify(b));};
const serve=(res,name)=>{const t=name.endsWith('.css')?'text/css':name.endsWith('.js')?'text/javascript':'text/html; charset=utf-8';res.writeHead(200,{'Content-Type':t});res.end(fs.readFileSync(new URL(name,pub)));};
const readRawBody=async req=>{const c=[];for await(const x of req)c.push(x);return Buffer.concat(c);};
await pool.query('drop table if exists mirpanel_community.team_audit_log,mirpanel_community.team_product_access,mirpanel_community.team_accounts cascade');
const store=createTeamStore(async()=>pool);
const team=createTeamHttp({serve,store,secret:'synthetic-team-secret-0123456789',secure:false,json,readRawBody,sameOrigin:()=>true,safeEqual:(a,b)=>String(a)===String(b),getOrder:async()=>({product_id:'prodA'}),isOwnerSession:async req=>String(req.headers.cookie||'').includes('mirpanel_session=owner'),ownerMutation:()=>true});
const server=http.createServer(async(req,res)=>{try{
 const path=new URL(req.url,'http://x').pathname;
 if(String(req.headers.cookie||'').includes('mirpanel_session=owner'))req.adminSession={role:'admin',csrfToken:'owner'};
 // v2 lists (the real server wires createTeamV2; this stub team has none).
 if(req.adminSession&&path==='/api/team/info-requests')return json(res,200,{states:{}});
 if(req.adminSession&&path==='/api/team/templates')return json(res,200,{templates:[]});
 if(req.adminSession&&path==='/api/team/quick-questions')return json(res,200,{questions:[]});
 if(await team.handle(req,res,path))return;
 if(!req.adminSession){const g=await team.gate(req,res,path);if(g?.handled)return;if(g?.session)req.adminSession=g.session;}
 if(['/admin.css','/admin-mobile-menu.css'].includes(path))return serve(res,path.slice(1));
 if(['/team-v2.css','/team-v2.js'].includes(path))return serve(res,path.slice(1));
 if(!req.adminSession)return json(res,401,{error:'Sessiya bitib.'});
 if(path==='/api/session')return json(res,200,{csrfToken:'owner'});
 if(path==='/api/admin/state')return json(res,200,{data:{products:[{id:'prodA',title:'Sintetik A'},{id:'prodB',title:'Sintetik B'}]}});
 if(path==='/api/admin/users')return json(res,200,{users:[{id:'u1',name:'Sintetik İstifadəçi',email:'user@example.test'}]});
 if(path==='/api/admin/community/support/list')return json(res,200,{items:[]});
 if(path==='/api/admin/payment-orders')return json(res,200,{orders:[{id:crypto.randomUUID(),orderCode:'QA1',productId:'prodA',productTitle:'Sintetik A',rawStatus:'approved',amountCents:549,customerEmail:'buyer@example.test'}]});
 if(path==='/api/admin/community/shop')return json(res,200,{topups:[]});
 if(path==='/api/admin/payment-ready-stock')return json(res,200,{products:[{id:'prodA',title:'Sintetik A',plans:[{index:0,title:'1 ay',ready:2,signature:'x'}]},{id:'prodB',title:'Sintetik B',plans:[]}]});
 return json(res,404,{});
}catch(e){json(res,e.status||500,{error:e.message});}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
await store.create({login:'owner',role:'owner'},{login:'qa.staff',password:'Synthetic-staff-1',role:'staff'});
await store.create({login:'owner',role:'owner'},{login:'qa.seller',password:'Synthetic-seller-1',role:'seller',products:['prodA']});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const shots=new URL('../outputs/',import.meta.url);fs.mkdirSync(shots,{recursive:true});
try{
 // Owner Komanda page.
 const ctx=await browser.newContext({viewport:{width:1280,height:900}});await ctx.addCookies([{name:'mirpanel_session',value:'owner',url:base}]);
 const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await page.goto(base+'/admin/komanda');await page.getByText('Hesab yarat').waitFor();
 await page.locator('form input').nth(0).fill('qa.new');await page.locator('form input[type=password]').fill('Synthetic-new-1');await page.locator('form select').selectOption('seller');
 await page.getByLabel('Sintetik B').first().check();await page.getByRole('button',{name:'Yarat'}).click();
 await page.getByRole('cell',{name:'qa.new',exact:true}).first().waitFor();
 await page.waitForTimeout(400);const log=await page.locator('table').last().innerText();assert.match(log,/Komanda hesabı yaratdı/);
 await page.screenshot({path:new URL('owner-komanda.png',shots).pathname.slice(1),fullPage:true});
 assert.deepEqual(errors,[],'owner console errors');await ctx.close();
 console.log('PASS: owner Komanda page, audit labels, no console errors');
}finally{await browser.close();server.close();await f.close();}
