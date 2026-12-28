// Staff/seller CSRF on stock save and delivery, order card info block, customer info request.
// Synthetic accounts and orders, throwaway Postgres, mocked e-mail; no real data.
import assert from 'node:assert/strict';import http from 'node:http';
import {supportAdminFixture} from './support-admin-fixture.mjs';
import {createTeamStore} from '../mirpanel-admin/team/team-store.mjs';import {createTeamHttp} from '../mirpanel-admin/team/team-http.mjs';
import {createTeamV2,problemMailMessage} from '../mirpanel-admin/team/team-v2.mjs';
const timer=setTimeout(()=>{console.error('timeout 60s');process.exit(1);},60000);timer.unref();
let checks=0;const ok=(c,m)=>{assert.ok(c,m);checks++;};
const f=await supportAdminFixture(),pool=f.pool;
const json=(res,status,body,headers={})=>{res.writeHead(status,{'Content-Type':'application/json',...headers});res.end(JSON.stringify(body));};
const readRawBody=async req=>{const c=[];for await(const x of req)c.push(x);return Buffer.concat(c);};
const store=createTeamStore(async()=>pool),v2=createTeamV2(async()=>pool,{security:f.security});
const mails=[],notices=[];const ownerCookie='owner-session';
const getOrder=async id=>{const o=(await pool.query('select * from public.payment_orders where id=$1',[id])).rows[0];if(!o)throw Error('missing');return {...o,product_id:o.product_id,checkout_snapshot:o.checkout_snapshot};};
const team=createTeamHttp({store,v2,secret:'synthetic-team-secret-0123456789',secure:false,json,readRawBody,sameOrigin:()=>true,safeEqual:(a,b)=>String(a)===String(b),getOrder,
 supportNotice:async(u,t)=>{notices.push(u);return true;},problemMail:async(u,m)=>{mails.push({u,...m});return true;},
 isOwnerSession:async req=>String(req.headers.cookie||'').includes('mirpanel_session='+ownerCookie),ownerMutation:()=>true});
const server=http.createServer(async(req,res)=>{try{
 const path=new URL(req.url,'http://x').pathname;
 if(String(req.headers.cookie||'').includes('mirpanel_session='+ownerCookie))req.adminSession={role:'admin',csrfToken:'owner'};
 if(await team.handle(req,res,path))return;
 if(!req.adminSession){const g=await team.gate(req,res,path);if(g?.handled)return;if(g?.session)req.adminSession=g.session;}
 if(!req.adminSession)return json(res,401,{});
 // Stand-in for the existing owner delivery handler (reused as is; nothing new for payments).
 return json(res,200,{ok:true,path});
}catch(e){json(res,e.status||500,{error:e.message});}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const call=async(path,{method='GET',body,cookie='',csrf}={})=>{/* The owner panel's own address; /api/team/ is for staff and sellers. */if(cookie.startsWith('mirpanel_session='))path=path.replace(/^\/api\/team\//,'/api/admin/team/');const r=await fetch(base+path,{method,redirect:'manual',headers:{...(cookie?{cookie}:{}),...(body!==undefined?{'content-type':'application/json'}:{}),...(csrf?{'x-csrf-token':csrf}:{})},body:body===undefined?undefined:JSON.stringify(body)});let d={};try{d=await r.json();}catch{}return {status:r.status,data:d,setCookie:r.headers.get('set-cookie')||''};};
const owner={cookie:'mirpanel_session='+ownerCookie};
const login=async(name,password)=>{const r=await call('/api/team/login',{method:'POST',body:{login:name,password}});const cookie=r.setCookie.split(';')[0];const me=await call('/api/team/me',{cookie});return {cookie,csrf:me.data.csrfToken};};
import fs from 'node:fs';
import path from 'node:path';
const {chromium}=await import('file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs');
let browser,pageServer;
try{
 for(const a of [{login:'qa.staff',password:'Synthetic-staff-1',role:'staff'},{login:'qa.seller.a',password:'Synthetic-seller-1',role:'seller',products:['ordinary']},{login:'qa.seller.b',password:'Synthetic-seller-2',role:'seller',products:['other']}])
  ok((await call('/api/team/accounts',{method:'POST',body:a,...owner})).status===201,'create '+a.login);
 const sellerA=await login('qa.seller.a','Synthetic-seller-1'),sellerB=await login('qa.seller.b','Synthetic-seller-2'),staff=await login('qa.staff','Synthetic-staff-1');
 const o=f.orders.a,post=(who,p,body={},csrf=who.csrf)=>call(p,{method:'POST',body,...who,csrf});
 // ---- 1) token from /api/team/me works; empty token -> 403 (what the shell now fixes on the client)
 const productId=(await pool.query('select product_id from payment_orders where id=$1',[o])).rows[0].product_id;
 ok((await post(sellerA,'/api/admin/payment-ready-stock',{productId,accounts:[]})).status===200,'1 seller saves stock with the team token -> 200');
 ok((await post(staff,'/api/admin/payment-orders/'+o+'/delivery',{})).status===200,'1 staff delivery with the team token -> 200');
 ok((await post(staff,'/api/admin/payment-orders/'+o+'/delivery',{},'')).status===403,'1 empty token -> 403 (the old client bug)');
 ok((await post(sellerB,'/api/admin/payment-orders/'+o+'/delivery',{})).status===403&&(await post(sellerB,'/api/admin/payment-ready-stock',{productId,accounts:[]})).status===403,'1 seller on an unassigned product -> 403 stays');
 const root=path.resolve('mirpanel-admin/public');const seen=[];
 pageServer=http.createServer(async(req,res)=>{const u=new URL(req.url,'http://x');/* The staff panel asks for shared sections under its own address. */u.pathname=u.pathname.replace(/^\/api\/team\/panel\//,'/api/');for await(const _ of req);
  if(u.pathname==='/p.html'){res.writeHead(200,{'Content-Type':'text/html'});return res.end('<!doctype html><body><script>window.MirpanelTeam={login:"qa",role:"staff",routes:[["POST","^/api/admin/payment-orders/.+/delivery$"],["POST","^/api/payments/checkout$"]],views:[],csrfToken:"old-token"};</script><script src="/team-shell.js"></script></body>');}
  if(u.pathname==='/api/team/me')return json(res,200,{csrfToken:'new-token'});
  if(u.pathname.startsWith('/api/admin/payment-orders/')){seen.push(req.headers['x-csrf-token']);return req.headers['x-csrf-token']==='new-token'?json(res,200,{ok:true}):json(res,403,{error:'Təhlükəsizlik tokeni yanlışdır. Səhifəni yeniləyin.'});}
  if(u.pathname==='/api/payments/checkout'){seen.push('checkout:'+req.headers['x-csrf-token']);return json(res,403,{error:'Bu bölmə bağlıdır.',code:'TEAM_FORBIDDEN'});}
  if(u.pathname.startsWith('/api/'))return json(res,200,{});
  const file=path.join(root,u.pathname);if(file.startsWith(root)&&fs.existsSync(file)){res.writeHead(200,{'Content-Type':(u.pathname.endsWith('.css')?'text/css':'text/javascript')+'; charset=utf-8'});return res.end(fs.readFileSync(file));}
  res.writeHead(404);res.end();});
 await new Promise(r=>pageServer.listen(0,'127.0.0.1',r));const pbase='http://127.0.0.1:'+pageServer.address().port;
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 const page=await browser.newPage();await page.goto(pbase+'/p.html');
 const out=await page.evaluate(async()=>{const a=await fetch('/api/admin/payment-orders/x/delivery',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':''},body:'{}'});const b=await fetch('/api/payments/checkout',{method:'POST',body:'{}'});return [a.status,b.status];});
 ok(out[0]===200&&seen.slice(0,2).join()==='old-token,new-token'&&seen.length===3&&out[1]===403,'1 client: team token sent, refreshed and retried ONCE; other 403s not retried '+JSON.stringify({out,seen}));
 // ---- 2) order card
 const tv=fs.readFileSync('mirpanel-admin/public/team-v2.js','utf8');
 ok(/host\.append\(badge\)/.test(tv)&&!/\.prepend\(badge\)/.test(tv)&&!/d\.disabled=lock/.test(tv),'2 team-v2.js: badge goes into the product block; Təhvil et not locked');
 await page.setContent('<link rel="stylesheet" href="'+pbase+'/admin.css"><link rel="stylesheet" href="'+pbase+'/team-v2.css"><article class="paymentOrderCard"><div class="paymentOrderCardDetails"><div class="paymentOrderLines" style="min-height:40px">Spotify Premium · QA Müştəri</div><div class="paymentOrderMoney">Ödənilən məbləğ<div class="paymentOrderActions"><button data-order-delivery>Təhvil et</button></div></div></div></article>');
 await page.waitForTimeout(300);
 const lay=await page.evaluate(()=>{const d=document.querySelector('.paymentOrderCardDetails'),prod=d.children[0];const b=document.createElement('p');b.className='teamInfoBadge';b.textContent='Məlumat gözlənilir · Şifrəniz yanlışdır';prod.append(b);
  const pr=prod.getBoundingClientRect(),m=document.querySelector('.paymentOrderMoney').getBoundingClientRect(),br=b.getBoundingClientRect();return {prodLeft:pr.left<m.left,badgeUnder:br.top>=pr.top+10&&br.right<=m.left+1};});
 ok(lay.prodLeft&&lay.badgeUnder,'2 layout: product left, money + buttons right, yellow block under the product '+JSON.stringify(lay));
 // ---- 3) customer info request
 await pool.query("update payment_orders set product_title='Spotify Premium' where id=$1",[o]);
 const r=await post(staff,'/api/team/orders/'+o+'/problem',{reason:'password',note:'Sintetik qeyd'});ok(r.status===200&&r.data.status==='waiting_customer','3 problem reported '+JSON.stringify([r.status,r.data]));
 await post(staff,'/api/team/orders/'+o+'/problem',{reason:'password',note:'Sintetik qeyd'});
 const req=(await v2.customerRequests('a')).find(x=>x.orderId===o);
 // Since the order-problem rule (order-problem-presentation test) the customer reads the staff note itself, with the reason and the field to fill in.
 ok(req&&req.customerStatus==='needs_info'&&req.statusLabel==='Sizdən cavab gözlənilir'&&req.reasonLabel==='Şifrəniz yanlışdır'&&req.message==='Sintetik qeyd'&&req.fields.join()==='password','3 customer API: needs_info, label, reason, note and password field '+JSON.stringify(req&&{s:req.customerStatus,l:req.statusLabel,m:req.message,f:req.fields}));
 // Each report (two were sent, see order-problem-o2 test) is one durable row in the order mail queue.
 const queued=(await pool.query("select event_key from mirpanel_community.customer_order_mail where order_id=$1 and event_key like 'password-correction:%'",[o])).rows.map(x=>x.event_key);
 ok(mails.length===0&&queued.length===2&&new Set(queued).size===2&&queued.filter(k=>k.split(':')[1]===req.id).length===1,'3 each report queues exactly one mail '+JSON.stringify([mails.length,queued,req.id]));
 const other=await v2.customerUpdate('b',o,{password:'synthetic-value-x'}).then(()=>0,e=>e.status);ok(other===404,'3 another user "Davam et" -> 404, the order is not revealed '+other);
 const done=await v2.customerUpdate('a',o,{password:'synthetic-value-y'});
 const st=(await call('/api/team/info-requests?ids='+o,staff)).data.requests[o];
 ok(done.customerStatus==='delivery_waiting'&&done.statusLabel==='Hazırlanır'&&st.status==='customer_updated'&&st.statusLabel.az.endsWith('Müştəri şifrəni yenilədi'),'3 owner -> "Hazırlanır"; team card shows the answer '+JSON.stringify([done,st]));
 ok((await v2.customerUpdate('a',o,{password:'synthetic-value-z'}).then(()=>0,e=>e.status))===409,'3 only while "Məlumat gözlənilir"');
 let last=0;for(let i=0;i<6;i++)last=await v2.customerUpdate('c',o,{password:'v'}).then(()=>200,e=>e.status);ok(last===429,'3 rate limit 5/hour');
 console.log(JSON.stringify({ok:true,checks}));
}finally{await browser?.close().catch(()=>{});pageServer?.close();server.closeAllConnections();await new Promise(r=>server.close(r));await f.close();}
