// Live support v6, server side (synthetic accounts and orders, throwaway Postgres, mocked e-mail):
// seller delivers only assigned products (403 otherwise), team cannot reject/refund (403),
// "Problem bildir" -> waiting status + e-mail call + owner feed, "who completed / reported" names.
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
const call=async(path,{method='GET',body,cookie='',csrf}={})=>{const r=await fetch(base+path,{method,redirect:'manual',headers:{...(cookie?{cookie}:{}),...(body!==undefined?{'content-type':'application/json'}:{}),...(csrf?{'x-csrf-token':csrf}:{})},body:body===undefined?undefined:JSON.stringify(body)});let d={};try{d=await r.json();}catch{}return {status:r.status,data:d,setCookie:r.headers.get('set-cookie')||''};};
const owner={cookie:'mirpanel_session='+ownerCookie};
const login=async(name,password)=>{const r=await call('/api/team/login',{method:'POST',body:{login:name,password}});const cookie=r.setCookie.split(';')[0];const me=await call('/api/team/me',{cookie});return {cookie,csrf:me.data.csrfToken};};
try{
 for(const a of [{login:'qa.staff',password:'Synthetic-staff-1',role:'staff'},{login:'qa.seller.a',password:'Synthetic-seller-1',role:'seller',products:['ordinary']},{login:'qa.seller.b',password:'Synthetic-seller-2',role:'seller',products:['other']}])
  ok((await call('/api/team/accounts',{method:'POST',body:a,...owner})).status===201,'create '+a.login);
 await v2.ready?.();await v2.templates();
 const sellerA=await login('qa.seller.a','Synthetic-seller-1'),sellerB=await login('qa.seller.b','Synthetic-seller-2'),staff=await login('qa.staff','Synthetic-staff-1');
 const idA=(await pool.query("select id from mirpanel_community.team_accounts where login='qa.seller.a'")).rows[0].id;
 await pool.query("insert into mirpanel_community.team_profiles(account_id,first_name) values($1,'Səmayə') on conflict(account_id) do update set first_name='Səmayə'",[idA]);
 const o=f.orders.a,done=await f.order('c');
 const post=(who,path,body={})=>call(path,{method:'POST',body,...who,csrf:who.csrf});
 // (3) delivery: assigned seller 200, other seller 403, staff 200; reject / refund 403 for the whole team.
 ok((await post(sellerB,'/api/admin/payment-orders/'+o+'/delivery',{})).status===403,'seller other product 403');
 ok((await post(sellerA,'/api/admin/payment-orders/'+o+'/delivery',{})).status===200,'seller own product 200');
 ok((await post(staff,'/api/admin/payment-orders/'+done+'/delivery',{})).status===200,'staff delivery 200');
 for(const who of [sellerA,staff])for(const a of ['reject','approve'])ok((await post(who,'/api/admin/payment-orders/'+o+'/'+a,{})).status===403,'team '+a+' 403');
 ok((await post(staff,'/api/admin/payment-orders/'+o+'/cancel',{})).status===403,'unknown cancel route 403');
 // (4) Problem bildir: no cancellation, waiting status, e-mail + live-support notice, owner feed.
 const before=(await pool.query('select status from payment_orders where id=$1',[o])).rows[0].status;
 const r=await post(staff,'/api/team/orders/'+o+'/problem',{reason:'password'});ok(r.status===200&&r.data.status==='waiting_customer','problem 200 '+JSON.stringify(r.data));
 ok((await pool.query('select status from payment_orders where id=$1',[o])).rows[0].status===before,'order not cancelled');
 ok(mails.length===1&&mails[0].u==='a'&&mails[0].orderCode&&/sifarislerim\?order=/.test(mails[0].link)&&mails[0].reason,'e-mail call '+JSON.stringify(mails[0]));
 const msg=problemMailMessage(mails[0]);ok(msg.htmlBody.includes(mails[0].orderCode)&&msg.htmlBody.includes('Sifarişə keç')&&msg.subject.includes(mails[0].orderCode),'mail template');
 const st=(await call('/api/team/info-requests?ids='+o,staff)).data.requests[o];ok(st.status==='waiting_customer'&&st.statusLabel.az==='Məlumat gözlənilir','status label');
 await v2.customerUpdate('a',o,{password:'synthetic-new-value'});ok((await call('/api/team/info-requests?ids='+o,staff)).data.requests[o].status==='customer_updated','customer update -> Təsdiq gözlənilir');
 ok((await post(sellerB,'/api/team/orders/'+o+'/problem',{reason:'password'})).status===403,'other seller cannot report');
 const feed=(await call('/api/team/problem-feed',owner)).data.items;ok(feed[0]?.by==='qa.staff'&&feed[0].orderCode,'owner feed '+JSON.stringify(feed[0]));
 ok((await call('/api/team/problem-feed',staff)).status===403,'feed owner-only');
 // (5) who completed / reported.
 const act=(await call('/api/team/order-actors?ids='+o+','+done,owner)).data.actors;
 ok(act[o]?.completedBy==='Səmayə'&&act[o]?.reportedBy==='qa.staff','actors '+JSON.stringify(act));ok(act[done]?.completedBy==='qa.staff','staff completed');
 const other=await f.order('d');await pool.query("insert into customer_order_deliveries(id,order_id,line_index,quantity,message_cipher,actor) values($1,$2,0,1,'x','synthetic')",[f.id(),other]);ok((await call('/api/team/order-actors?ids='+other,owner)).data.actors[other]?.completedBy==='Admin','owner = Admin');
 ok(Object.keys((await call('/api/team/order-actors?ids='+o,sellerB)).data.actors).length===0,'seller sees only own products');
 console.log(JSON.stringify({ok:true,checks}));
}finally{server.closeAllConnections();await new Promise(r=>server.close(r));await f.close();}
