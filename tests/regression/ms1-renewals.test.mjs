// MS-1 (18): the renewal list of a worker panel answers 200 from the real server, and a failure names its reason in the log.
import test from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import {overlapHarness} from './deploy-overlap-harness.mjs';
import {createTeamStore} from '../../mirpanel-admin/team/team-store.mjs';
import {createTeamV2} from '../../mirpanel-admin/team/team-v2.mjs';
import http from 'node:http';
import {supportAdminFixture} from '../../scripts/support-admin-fixture.mjs';
import {createTeamHttp} from '../../mirpanel-admin/team/team-http.mjs';
import {ensureSpotifyClaims} from '../../mirpanel-admin/team/spotify-two-sellers.mjs';
import {failureReason,logFailure} from '../../mirpanel-admin/failure-log.mjs';

test('Yenilənənlər: real server gives the list to staff and the owner’s sellers, refuses everyone else',{timeout:110000},async t=>{
 const cart=process.env.MIRPANEL_CART_V2_TEST,h=await overlapHarness({customers:1});
 t.after(async()=>{await h.close();if(cart===undefined)delete process.env.MIRPANEL_CART_V2_TEST;else process.env.MIRPANEL_CART_V2_TEST=cart;});
 await createTeamStore(async()=>h.pool).create({login:'owner',role:'owner'},{login:'qa.seller',password:'Test-Pass-123',role:'seller',products:['spotify']});
 for(const product of ['spotify','netflix'])await h.pool.query(`insert into mirpanel_community.scheduled_renewals(id,user_id,request_id,source_id,source_order_code,source_line,source_unit,consent_at,plan_index,product_id,plan_key,plan_signature,snapshot,cents,mode,method,period_unit,period_count,due_at,expires_at,state,paid_at,base_expires_on)
  values($1,$2,$3,$4,'9001',1,1,now(),0,$5,'k','s',$6,549,'prepaid','operator','months',1,now()+interval '1 day',now()+interval '31 days','paid_waiting',now(),current_date)`,
  [randomUUID(),h.users[0].id,randomUUID(),randomUUID(),product,{title:'Sınaq '+product,planName:'1 aylıq'}]);
 const server=await h.start('ms1');
 const login=async name=>{const r=await fetch(server.base+'/api/team/login',{method:'POST',headers:{'Content-Type':'application/json',Origin:server.base},body:JSON.stringify({login:name,password:'Test-Pass-123'})});assert.equal(r.status,200,name+' '+await r.clone().text());return r.headers.get('set-cookie').split(';')[0];};
 const read=async(cookie,query)=>{const r=await fetch(server.base+'/api/team/order-renewals?'+query,{headers:cookie?{Cookie:cookie}:{}});return {status:r.status,data:await r.json().catch(()=>({}))};};
 const staff=await login('qa.staff'),seller=await login('qa.seller');
 for(const query of ['countOnly=true','filter=waiting','filter=waiting&range=week','filter=waiting&range=tomorrow','filter=renewed','filter=delivery','filter=unrenewed']){
  const answer=await read(staff,query);assert.equal(answer.status,200,query+' '+server.log.match(/REQUEST_FAILED.*/)?.[0]);
  assert.equal(answer.data.counts.paid,2);
 }
 assert.deepEqual((await read(staff,'filter=waiting')).data.rows.map(r=>r.productId).sort(),['netflix','spotify']);
 const own=await read(seller,'filter=waiting');assert.equal(own.status,200);
 assert.deepEqual(own.data.rows.map(r=>r.productId),['spotify'],'a seller sees only the assigned product');
 assert.doesNotMatch(JSON.stringify(own.data),/customer|cents|cost|@/i);
 assert.equal((await read('','filter=waiting')).status,403);
});

test('a failure is logged by reason only, once a minute, never with a stored value',()=>{
 const lines=[],write=line=>lines.push(line);let at=1e6;const now=()=>at;
 const pg=Object.assign(Error('invalid input syntax for type uuid: "gizli@example.com"'),{name:'error',code:'22P02',routine:'string_to_uuid'});
 assert.equal(logFailure('/api/x',pg,{now,write}),true);assert.equal(logFailure('/api/x',pg,{now,write}),false);
 at+=60001;assert.equal(logFailure('/api/x',pg,{now,write}),true);
 assert.match(lines[0],/22P02/);assert.doesNotMatch(lines.join(),/gizli|example/);
 let caught;try{missingName();}catch(e){caught=e;}
 assert.equal(failureReason(caught).missing,'missingName');
 try{null.renewalKind;}catch(e){caught=e;}
 assert.equal(failureReason(caught).missing,'renewalKind');
 assert.doesNotMatch(JSON.stringify(failureReason(Error('şifrə Test-Pass-123'))),/Test-Pass/);
});

test('order-actors: a taken, expired or delivered Spotify order answers with its history',{timeout:60000},async t=>{
 const f=await supportAdminFixture(),pool=f.pool;t.after(()=>f.close());
 const store=createTeamStore(async()=>pool),v2=createTeamV2(async()=>pool,{security:f.security});
 await store.ready();await v2.ready();await ensureSpotifyClaims(pool);
 for(const [login,role,products] of [['sultan','seller',['spotify']],['hammad','seller',['spotify']],['qa.staff','staff',[]]])await store.create({login:'owner',role:'owner'},{login,password:'Test-Pass-123',role,products});
 const sultan=(await pool.query("select id from mirpanel_community.team_accounts where login='sultan'")).rows[0].id;
 const order=f.orders.a;
 await pool.query(`insert into mirpanel_community.spotify_order_claims(order_id,taken_by,taken_at,deadline_at,history) values($1,$2,now()-interval '1 hour',now()-interval '30 minutes',$3)`,[order,sultan,JSON.stringify([{action:'take',at:Date.now(),actor:sultan}])]);
 const json=(res,status,body,headers={})=>{res.writeHead(status,{'Content-Type':'application/json',...headers});res.end(JSON.stringify(body));},logged=[];
 const team=createTeamHttp({store,v2,secret:'synthetic-team-secret-0123456789',secure:false,json,readRawBody:async req=>{const c=[];for await(const x of req)c.push(x);return Buffer.concat(c);},sameOrigin:()=>true,safeEqual:(a,b)=>a===b,
  getOrder:async id=>(await pool.query('select * from public.payment_orders where id=$1',[id])).rows[0],isOwnerSession:async req=>String(req.headers.cookie||'').includes('owner=1'),ownerMutation:()=>true,log:x=>logged.push(x)});
 const server=http.createServer(async(req,res)=>{if(!await team.handle(req,res,new URL(req.url,'http://x').pathname))json(res,404,{});});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>{server.closeAllConnections();server.close();});
 const base='http://127.0.0.1:'+server.address().port;
 const signIn=await fetch(base+'/api/team/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({login:'qa.staff',password:'Test-Pass-123'})});
 assert.equal(signIn.status,200,await signIn.clone().text());
 const staff=signIn.headers.get('set-cookie').split(';')[0],get=(path,cookie='')=>fetch(base+path+'?ids='+order,{headers:{cookie}});
 for(const [path,cookie] of [['/api/admin/team/order-actors','owner=1'],['/api/team/order-actors',staff]]){
  const r=await get(path,cookie);assert.equal(r.status,200,path);
  const claim=(await r.json()).actors[order].spotifyClaim;
  assert.equal(claim.handler,null,'an expired take is free again');assert.equal(claim.history[0].actor,'Sultan');
 }
 assert.equal((await get('/api/admin/team/order-actors')).status,403);assert.equal((await get('/api/team/order-actors')).status,401);
});
