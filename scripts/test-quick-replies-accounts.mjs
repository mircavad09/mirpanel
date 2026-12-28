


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
// Quick replies per account (synthetic accounts only): owner, staff, seller, new account.
const DEF=['Salam, buyurun, sizə necə kömək edə bilərəm?','Sifarişiniz hazırlanır, qısa zamanda təhvil veriləcək.','Sifariş nömrənizi yazın, zəhmət olmasa.','Sağ olun, xoş günlər!'];
try{
 for(const a of [{login:'qa.staff',password:'Synthetic-staff-1',role:'staff'},{login:'qa.seller.a',password:'Synthetic-seller-1',role:'seller',products:['ordinary']}])
  ok((await call('/api/team/accounts',{method:'POST',body:a,...owner})).status===201,'create '+a.login);
 const staff=await login('qa.staff','Synthetic-staff-1'),seller=await login('qa.seller.a','Synthetic-seller-1');
 const P='/api/team/personal-replies',list=async who=>(await call(P,who)).data.replies.map(x=>x.text),ids=async who=>(await call(P,who)).data.replies;
 const crud=async(name,who)=>{// T1–T3
  const first=await list(who);ok(JSON.stringify(first)===JSON.stringify(DEF),name+' sees 4 defaults once');
  const add=await call(P,{method:'POST',body:{text:'Sintetik cavab '+name},...who,csrf:who.csrf});ok(add.status===201,name+' add '+add.status+' '+JSON.stringify(add.data));
  ok((await list(who)).includes('Sintetik cavab '+name),name+' listed');
  ok((await call(P+'/'+add.data.id,{method:'PATCH',body:{text:'Dəyişdi '+name},...who,csrf:who.csrf})).status===200,name+' edit');
  ok((await list(who)).includes('Dəyişdi '+name)&&!(await list(who)).includes('Sintetik cavab '+name),name+' new text');
  ok((await call(P+'/'+add.data.id,{method:'DELETE',...who,csrf:who.csrf})).status===200,name+' delete');
  ok(!(await list(who)).includes('Dəyişdi '+name),name+' gone');
  const def=(await ids(who))[0];ok((await call(P+'/'+def.id,{method:'PATCH',body:{text:'Default dəyişdi '+name},...who,csrf:who.csrf})).status===200,name+' edits a default');
  ok((await list(who))[0]==='Default dəyişdi '+name,name+' reload keeps state');return add.data.id;};
 const ownerWho={...owner,csrf:'owner'};
 await crud('owner',ownerWho);console.log('PASS T1 owner');
 await crud('staff',staff);console.log('PASS T2 staff');
 await crud('seller',seller);console.log('PASS T3 seller');
 // T4 new account: 4 defaults, can edit/delete all; after deleting all, reload stays empty
 ok((await call('/api/team/accounts',{method:'POST',body:{login:'qa.new',password:'Synthetic-new-1',role:'staff'},...owner})).status===201);
 const fresh=await login('qa.new','Synthetic-new-1');ok(JSON.stringify(await list(fresh))===JSON.stringify(DEF),'new account defaults');
 for(const r of await ids(fresh))ok((await call(P+'/'+r.id,{method:'DELETE',...fresh,csrf:fresh.csrf})).status===200);
 ok((await list(fresh)).length===0,'all deleted');ok((await list(fresh)).length===0,'no reseed after reload');console.log('PASS T4 new account');
 // T5 isolation: staff cannot read/edit/delete seller's or owner's rows
 const sellerRow=(await ids(seller))[0],ownerRow=(await ids(ownerWho))[0];
 for(const r of [sellerRow,ownerRow]){
  ok([403,404].includes((await call(P+'/'+r.id,{method:'PATCH',body:{text:'oğurluq'},...staff,csrf:staff.csrf})).status),'foreign edit denied');
  ok([403,404].includes((await call(P+'/'+r.id,{method:'DELETE',...staff,csrf:staff.csrf})).status),'foreign delete denied');}
 ok((await ids(seller)).some(r=>r.id===sellerRow.id&&r.text===sellerRow.text),'seller row intact');ok((await ids(ownerWho)).some(r=>r.id===ownerRow.id),'owner row intact');
 ok(!(await ids(staff)).some(r=>r.id===sellerRow.id||r.id===ownerRow.id),'staff list has no foreign ids');
 {const {csrf:_drop,...noToken}=staff;const r=await call(P,{method:'POST',body:{text:'csrf yoxdur'},...noToken});ok(r.status===403,'CSRF required '+r.status);}console.log('PASS T5 isolation');
 // T6 limits
 const have=(await ids(staff)).length;for(let i=have;i<50;i++)ok((await call(P,{method:'POST',body:{text:'Limit '+i},...staff,csrf:staff.csrf})).status===201);
 const over=await call(P,{method:'POST',body:{text:'51-ci'},...staff,csrf:staff.csrf});ok(over.status===400&&/50/.test(over.data.error),'51st clear error: '+over.data.error);
 const long=await call(P,{method:'POST',body:{text:'x'.repeat(501)},...seller,csrf:seller.csrf});ok(long.status===400&&/500/.test(long.data.error),'501 chars error: '+long.data.error);
 ok((await call(P,{method:'POST',body:{text:'<img src=x onerror=alert(1)>'},...seller,csrf:seller.csrf})).status===201,'stored as text');console.log('PASS T6 limits');
 console.log('test-quick-replies-accounts PASS',checks);
}finally{server.close();await f.close();clearTimeout(timer);}
