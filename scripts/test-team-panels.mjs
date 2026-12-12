// Team panels (staff / seller): central gate, product scope, lockout, session revocation, audit.
// Synthetic accounts and data only; throwaway test Postgres.
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';
import {createTeamStore} from '../mirpanel-admin/team/team-store.mjs';
import {createTeamHttp} from '../mirpanel-admin/team/team-http.mjs';

const f=await shopFixture();const {pool}=f;
const json=(res,status,body,headers={})=>{res.writeHead(status,{'Content-Type':'application/json',...headers});res.end(JSON.stringify(body));};
const readRawBody=async req=>{const c=[];for await(const x of req)c.push(x);return Buffer.concat(c);};
const store=createTeamStore(async()=>pool);
const orders={o1:{id:crypto.randomUUID(),product_id:'prodA'},o2:{id:crypto.randomUUID(),product_id:'prodB'}};
const ownerCookie='owner-session';let downstream=[];
const team=createTeamHttp({store,secret:'synthetic-team-secret-0123456789',secure:false,json,readRawBody,sameOrigin:()=>true,safeEqual:(a,b)=>String(a)===String(b),
 getOrder:async id=>{const o=Object.values(orders).find(o=>o.id===id);if(!o)throw Error('missing');return o;},
 isOwnerSession:async req=>String(req.headers.cookie||'').includes('mirpanel_session='+ownerCookie),ownerMutation:()=>true});
// Stand-in for the existing admin handlers: they only ever see request.adminSession.
const server=http.createServer(async(req,res)=>{
 try{
  const path=new URL(req.url,'http://x').pathname;
  if(String(req.headers.cookie||'').includes('mirpanel_session='+ownerCookie))req.adminSession={role:'admin',csrfToken:'owner'};
  if(await team.handle(req,res,path))return;
  if(!req.adminSession){const g=await team.gate(req,res,path);if(g?.handled)return;if(g?.session)req.adminSession=g.session;}
  if(!path.startsWith('/api/'))return json(res,404,{});
  if(!req.adminSession)return json(res,401,{error:'Sessiya bitib.'});
  downstream.push(path);
  if(path==='/api/admin/community/shop'&&req.method==='POST'){const b=JSON.parse((await readRawBody(req)).toString()||'{}');return json(res,200,await f.shop.admin(pool,{id:'owner'},b));}
  if(path==='/api/admin/payment-orders')return json(res,200,{orders:[{id:orders.o1.id,deliveryPending:true,productId:'prodA',customerEmail:'buyer@example.test',customerPhone:'994500000001',fieldLines:[{label:'Hesab',value:'deliver@example.test'}]},{id:orders.o2.id,deliveryPending:true,productId:'prodB',customerEmail:'other@example.test'}],statistics:{revenue:1}});
  if(path==='/api/admin/payment-ready-stock'&&req.method==='GET')return json(res,200,{products:[{id:'prodA',title:'A',plans:[]},{id:'prodB',title:'B',plans:[]}],roomStock:{secret:true}});
  return json(res,200,{ok:true,path});
 }catch(e){json(res,e.status||500,{error:e.message});}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const call=async(path,{method='GET',body,cookie='',csrf}={})=>{const r=await fetch(base+path,{method,redirect:'manual',headers:{...(cookie?{cookie}:{}),...(body!==undefined?{'content-type':'application/json'}:{}),...(csrf?{'x-csrf-token':csrf}:{})},body:body===undefined?undefined:JSON.stringify(body)});let d={};try{d=await r.json();}catch{}return {status:r.status,data:d,setCookie:r.headers.get('set-cookie')||''};};
const owner={cookie:'mirpanel_session='+ownerCookie};
const login=async(name,password)=>{const r=await call('/api/team/login',{method:'POST',body:{login:name,password}});if(r.status!==200)return r;const cookie=r.setCookie.split(';')[0];const me=await call('/api/team/me',{cookie});return {...r,cookie,csrf:me.data.csrfToken,me:me.data};};
let checks=0;const ok=(c,m)=>{assert.ok(c,m);checks++;};
try{
 await pool.query('drop table if exists mirpanel_community.team_audit_log,mirpanel_community.team_product_access,mirpanel_community.team_accounts cascade');
 await pool.query("delete from mirpanel_community.runtime_schema_versions where name='team-panels-v1'").catch(()=>{});
 // Owner creates accounts; non-owner cannot reach Komanda.
 ok((await call('/api/team/accounts')).status===403,'Komanda is owner-only');
 ok((await call('/api/team/accounts',{method:'POST',body:{login:'qa.staff',password:'short',role:'staff'},...owner})).status===400,'min 8 chars');
 for(const a of [{login:'qa.staff',password:'Synthetic-staff-1',gmail:'qa.staff@example.test',role:'staff'},{login:'qa.seller.a',password:'Synthetic-seller-1',role:'seller',products:['prodA']},{login:'qa.seller.b',password:'Synthetic-seller-2',role:'seller',products:['prodB']}])
  ok((await call('/api/team/accounts',{method:'POST',body:a,...owner})).status===201,'create '+a.login);
 const stored=(await pool.query('select password_hash from mirpanel_community.team_accounts')).rows;
 ok(stored.every(r=>r.password_hash.startsWith('scrypt:')&&!r.password_hash.includes('Synthetic')),'scrypt hash, no plaintext');
 const accounts=(await call('/api/team/accounts',owner)).data.accounts;ok(accounts.length===3&&!JSON.stringify(accounts).includes('scrypt'),'list hides hashes');

 // (a) staff: users / support / orders / topups 200; stock / settings / Komanda 403.
 const staff=await login('qa.staff','Synthetic-staff-1');ok(staff.status===200,'staff login');
 ok(/HttpOnly/.test(staff.setCookie)&&/SameSite=Lax/.test(staff.setCookie),'cookie flags');
 ok(JSON.stringify(staff.me.views.map(v=>v[0]))==='["communityUsers","liveSupport","paymentOrders","communityShop","readyStock"]','staff menu');
 for(const p of ['/api/admin/users?q=x','/api/admin/community/support/list','/api/admin/payment-orders','/api/admin/community/wallet?userId=a'])ok((await call(p,staff)).status===200,'staff 200 '+p);
 ok((await call('/api/admin/community/shop',{method:'POST',body:{action:'list'},...staff})).status===200,'staff topup list 200');
 ok((await call('/api/admin/payment-ready-stock',staff)).status===200,'staff stock read 200');ok((await call('/api/admin/payment-ready-stock',{method:'POST',body:{},...staff,csrf:staff.csrf})).status===403,'staff stock write 403');for(const p of ['/api/admin/payment-settings','/api/admin/state','/api/admin/netflix-accounts','/api/admin/community/dashboard','/api/team/accounts','/api/team/audit','/api/admin/payment-orders?reportOnly=true'])ok((await call(p,staff)).status===403,'staff 403 '+p);
 ok((await call('/api/admin/save',{method:'POST',body:{},...staff})).status===403,'staff cannot save site');
 ok((await call('/api/admin/community/shop',{method:'POST',body:{action:'topups'},...staff})).status===403,'finance report blocked');
 ok((await call('/api/admin/community/moderate',{method:'POST',body:{action:'delete',targetId:'x'},...staff})).status===403,'only ban/unban');
 ok((await call('/api/admin/community/user-controls',{method:'POST',body:{userId:'a'},cookie:staff.cookie})).status===403,'mutation needs CSRF');

 // (b) seller A: own product 200, seller B product 403, users 403; list filtered and masked.
 const sa=await login('qa.seller.a','Synthetic-seller-1');ok(JSON.stringify(sa.me.views.map(v=>v[0]))==='["paymentOrders","readyStock"]','seller menu');
 ok((await call(`/api/admin/payment-orders/${orders.o1.id}/delivery`,sa)).status===200,'own order 200');
 ok((await call(`/api/admin/payment-orders/${orders.o2.id}/delivery`,sa)).status===403,'other seller order 403');
 ok((await call(`/api/admin/payment-orders/${orders.o2.id}`,sa)).status===403,'other order detail 403');
 ok((await call('/api/admin/users',sa)).status===403,'seller users 403');
 ok((await call('/api/admin/community/shop',{method:'POST',body:{action:'list'},...sa,csrf:sa.csrf})).status===403,'seller topups 403');
 const list=(await call('/api/admin/payment-orders',sa)).data;
 ok(list.orders.length===1&&list.orders[0].productId==='prodA','only own product orders');
 ok(list.orders[0].customerEmail==='b***@example.test'&&list.orders[0].customerPhone==='***01','contacts masked');
 ok(list.orders[0].fieldLines[0].value==='deliver@example.test','delivery fields stay readable');
 ok(JSON.stringify(list.statistics||{})==='{}','no finance in seller list');ok(Object.values(list.counts||{}).every(v=>v===null),'no owner-wide counts in seller list');
 const stock=(await call('/api/admin/payment-ready-stock',sa)).data;ok(stock.products.length===1&&stock.products[0].id==='prodA'&&!stock.roomStock,'stock filtered');
 ok((await call('/api/admin/payment-ready-stock',{method:'POST',body:{productId:'prodB',index:0,planSignature:'x',requestId:crypto.randomUUID(),accounts:[]},...sa,csrf:sa.csrf})).status===403,'stock other product 403');
 ok((await call('/api/admin/payment-ready-stock',{method:'POST',body:{productId:'prodA',netflixRegistry:{action:'reset'}},...sa,csrf:sa.csrf})).status===403,'owner-only stock action 403');
 ok((await call('/api/admin/payment-ready-stock',{method:'POST',body:{productId:'prodA',index:0,planSignature:'x',requestId:crypto.randomUUID(),accounts:[]},...sa,csrf:sa.csrf})).status===200,'own stock add 200');

 // (c) blocked account: old cookie -> 401 immediately; password change also kills sessions.
 const sb=await login('qa.seller.b','Synthetic-seller-2');ok((await call('/api/team/me',sb)).status===200,'seller B active');
 const idB=accounts.find(a=>a.login==='qa.seller.b').id;
 ok((await call('/api/team/accounts/'+idB,{method:'PATCH',body:{blocked:true},...owner})).status===200,'block');
 ok((await call('/api/team/me',sb)).status===401,'blocked cookie 401');
 ok((await call('/api/admin/payment-orders',sb)).status===401,'blocked admin API 401');
 ok((await login('qa.seller.b','Synthetic-seller-2')).status===403,'blocked cannot log in');
 ok((await call('/api/team/accounts/'+accounts.find(a=>a.login==='qa.seller.a').id,{method:'PATCH',body:{password:'Synthetic-seller-9'},...owner})).status===200,'password change');
 ok((await call('/api/team/me',sa)).status===401,'old cookie dead after password change');

 // (d) 5 wrong passwords -> 15 min lock, even with the right password afterwards.
 for(let i=0;i<4;i++)ok((await login('qa.staff','wrong-password-'+i)).status===401,'wrong '+i);
 ok((await login('qa.staff','wrong-password-4')).status===429,'5th wrong -> locked');
 ok((await login('qa.staff','Synthetic-staff-1')).status===429,'locked even with right password');
 await pool.query("update mirpanel_community.team_accounts set locked_until=now()-interval '1 second' where login='qa.staff'");
 const staff2=await login('qa.staff','Synthetic-staff-1');ok(staff2.status===200,'unlocks after the window');

 // (e) topup approved twice -> balance credited once, one audit entry.
 const topup=f.id();await pool.query("insert into mirpanel_community.wallet_topups(id,user_id,request_id,requested_cents,method_id,status,submitted_at) values($1,'a',$2,400,$3,'reviewing',now())",[topup,f.id(),f.method]);
 const before=Number((await pool.query("select coalesce((select cents from mirpanel_community.wallet_accounts where user_id='a'),0) c")).rows[0].c);
 const [r1,r2]=await Promise.all([1,2].map(()=>call('/api/admin/community/shop',{method:'POST',body:{action:'approve',id:topup,amount:'4'},...staff2,csrf:staff2.csrf})));
 ok(r1.status===200&&r2.status===200,'both clicks answered');
 await new Promise(r=>setTimeout(r,300));
 const after=Number((await pool.query("select coalesce((select cents from mirpanel_community.wallet_accounts where user_id='a'),0) c")).rows[0].c);
 ok(after-before===400,'credited once: '+(after-before));
 const audit=(await call('/api/team/audit?actor=qa.staff',owner)).data.entries.filter(e=>e.target===topup);
 ok(audit.length===1&&audit[0].action==='topup.approve','one audit entry');
 // balance change audit with old -> new
 await call('/api/admin/community/wallet/credit',{method:'POST',body:{userId:'a',amount:'1.00',reason:'synthetic',requestId:crypto.randomUUID(),confirmed:true},...staff2,csrf:staff2.csrf});
 await new Promise(r=>setTimeout(r,300));
 const credit=(await call('/api/team/audit?actor=qa.staff',owner)).data.entries.find(e=>e.action==='balance.credit');
 ok(credit&&credit.detail.oldCents!=null&&credit.detail.newCents!=null,'balance audit has old and new');
 const filtered=(await call('/api/team/audit?actor=qa.seller.a',owner)).data.entries;ok(filtered.every(e=>e.actor_login==='qa.seller.a')&&filtered.some(e=>e.action==='stock.add'),'audit filter by person');

 // (f) owner path untouched: no team cookie -> gate does nothing; owner reaches every admin API.
 downstream=[];
 for(const p of ['/api/admin/state','/api/admin/payment-ready-stock','/api/admin/payment-settings','/api/admin/community/dashboard'])ok((await call(p,owner)).status===200,'owner 200 '+p);
 ok(downstream.length===4,'owner requests reach the existing handlers');
 ok((await call('/api/admin/state')).status===401,'anonymous still 401');
 ok((await call('/api/admin/state',{cookie:'mirpanel_team=forged.value'})).status===401,'forged team cookie 401');
 // Delete
 ok((await call('/api/team/accounts/'+idB,{method:'DELETE',...owner})).status===200,'delete');
 const logs=JSON.stringify((await pool.query('select * from mirpanel_community.team_audit_log')).rows);ok(!/Synthetic-|scrypt/.test(logs),'no passwords in audit');
 console.log(`PASS: team panels (${checks} checks)`);
}finally{server.close();await f.close();}
