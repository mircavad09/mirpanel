// Staff may save ready stock (owner decision); money fields stripped on the server; seller and other endpoints unchanged.
// Synthetic accounts and orders, throwaway Postgres; no real data.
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
const replayed=[],mails=[],notices=[];const ownerCookie='owner-session';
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
 {const c=[];for await(const x of req)c.push(x);try{replayed.push(JSON.parse(Buffer.concat(c).toString()||"{}"));}catch{}}
 return json(res,200,{ok:true,path});
}catch(e){json(res,e.status||500,{error:e.message});}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const call=async(path,{method='GET',body,cookie='',csrf}={})=>{const r=await fetch(base+path,{method,redirect:'manual',headers:{...(cookie?{cookie}:{}),...(body!==undefined?{'content-type':'application/json'}:{}),...(csrf?{'x-csrf-token':csrf}:{})},body:body===undefined?undefined:JSON.stringify(body)});let d={};try{d=await r.json();}catch{}return {status:r.status,data:d,setCookie:r.headers.get('set-cookie')||''};};
const owner={cookie:'mirpanel_session='+ownerCookie};
const login=async(name,password)=>{const r=await call('/api/team/login',{method:'POST',body:{login:name,password}});const cookie=r.setCookie.split(';')[0];const me=await call('/api/team/me',{cookie});return {cookie,csrf:me.data.csrfToken};};
try{
 for(const a of [{login:'qa.staff',password:'Synthetic-staff-1',role:'staff'},{login:'qa.seller.b',password:'Synthetic-seller-2',role:'seller',products:['other']}])
  ok((await call('/api/team/accounts',{method:'POST',body:a,...owner})).status===201,'create '+a.login);
 const staff=await login('qa.staff','Synthetic-staff-1'),sellerB=await login('qa.seller.b','Synthetic-seller-2');
 const post=(who,p,body={})=>call(p,{method:'POST',body,...who,csrf:who.csrf});
 const o=f.orders.a,productId=(await pool.query('select product_id from payment_orders where id=$1',[o])).rows[0].product_id;
 // staff saves stock: 200; money fields never reach the save handler (direct POST with a changed price)
 const r=await post(staff,'/api/admin/payment-ready-stock',{productId,index:0,accounts:[{email:'qa.acc@example.test',password:'Synthetic-acc-1',price:999,costCents:1,profit:5,salesLimit:3}],autoWallet:false});
 const got=replayed.at(-1);
 ok(r.status===200&&got&&got.productId===productId&&got.accounts[0].email==='qa.acc@example.test'&&!('price' in got.accounts[0])&&!('costCents' in got.accounts[0])&&!('profit' in got.accounts[0])&&!('salesLimit' in got.accounts[0]),'staff stock save -> 200, price/cost/profit/limit stripped before the save '+JSON.stringify(got));
 const audit=(await pool.query("select actor_login from mirpanel_community.team_audit_log where action='stock.add' order by id desc limit 1")).rows[0];
 ok(audit?.actor_login==='qa.staff','audit has the staff login');
 ok((await post(staff,'/api/admin/payment-ready-stock',{productId,netflixAccountRestock:{action:'confirm'}})).status===403,'staff: owner-only stock action -> 403');
 ok((await post(sellerB,'/api/admin/payment-ready-stock',{productId,accounts:[]})).status===403,'seller on an unassigned product -> 403 (unchanged)');
 for(const p of ['/api/admin/payment-methods','/api/admin/payment-ready-stock/sales','/api/admin/payment-orders/'+o+'/reject'])ok((await post(staff,p,{})).status===403,'staff other admin endpoint '+p+' -> 403');
 ok((await v2.customerUpdate('a','00000000-0000-4000-8000-000000000009',{password:'v'}).then(()=>0,e=>e.status))===409,'answer to a closed / missing request -> 409');
 console.log(JSON.stringify({ok:true,checks}));
}finally{server.closeAllConnections();await new Promise(r=>server.close(r));await f.close();}
