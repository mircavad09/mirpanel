import assert from 'node:assert/strict';
import http from 'node:http';
import {randomBytes} from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';
import {createTeamStore} from '../mirpanel-admin/team/team-store.mjs';
import {createTeamHttp} from '../mirpanel-admin/team/team-http.mjs';
import {createTeamSettings} from '../mirpanel-admin/team/team-settings.mjs';
import {createTeamNotifyWorker} from '../mirpanel-admin/team/team-notify-worker.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {adminUnifiedDelivery} from '../mirpanel-admin/community/order-delivery.mjs';

process.env.MIRPANEL_CART_V2_TEST='1';
const paymentConfig={encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')};
const f=await shopFixture({paymentConfig}),getPool=async()=>f.pool,store=createTeamStore(getPool);
let ms=Date.parse('2026-12-14T17:00:00Z'),failSend=false;
const sent=[],errors=[];
const settings=createTeamSettings({getPool,origin:'https://panel.example.com',now:()=>ms,log:m=>errors.push(m),
 send:async(_,mail)=>{if(failSend)throw Error('synthetic failure');sent.push(mail);}});
const json=(res,status,body,headers={})=>{res.writeHead(status,{'content-type':'application/json',...headers});res.end(JSON.stringify(body));};
const api=createTeamHttp({store,settings,secret:'short-lived-synthetic-test-secret',secure:false,now:()=>ms,json,
 readRawBody:async req=>{const bytes=[];for await(const part of req)bytes.push(part);return Buffer.concat(bytes);},
 sameOrigin:()=>true,safeEqual:(a,b)=>a===b,isOwnerSession:async()=>false});
const server=http.createServer(async(req,res)=>{try{if(!await api.handle(req,res,new URL(req.url,'http://fixture').pathname))json(res,404,{});}catch(e){json(res,500,{error:e.message});}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port,P='/api/team/settings';
async function call(path,s={},body){
 const r=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{cookie:s.cookie??'','x-csrf-token':s.csrf??'','content-type':'application/json'},body:JSON.stringify(body)});
 const data=await r.json();return {status:r.status,body:data,cookie:r.headers.get('set-cookie')?.split(';')[0],csrf:data.csrfToken};
}
const login=async(password='Test-Pass-123')=>{
 const s=await call('/api/team/login',{}, {login:'synthetic-seller',password});
 assert.equal(s.status,200);s.csrf=(await call('/api/team/me',s)).csrf;return s;
};
try{
 const owner={role:'owner',login:'owner'},a=await store.create(owner,{role:'seller',login:'synthetic-seller',password:'Test-Pass-123',products:['netflix']}),
 b=await store.create(owner,{role:'staff',login:'synthetic-staff',password:'Test-Pass-123'});
 let s=await login();
 const post=async(path,body,status=200)=>{const r=await call(P+path,s,body);assert.equal(r.status,status,JSON.stringify(r.body));return r;};
 let expiry='2026-12-17';
 const worker=createTeamNotifyWorker({settings,now:()=>new Date(ms),finance:{
  orders:async()=>({items:[{id:'fixture-order',state:'pending',createdAt:new Date(ms).toISOString(),customer:{name:'Synthetic Buyer',email:'buyer@example.com',phone:'123456789'},lines:[{id:'netflix',title:'Synthetic Netflix',plan:'1 month',quantity:1,money:{USD:[9,7,2]},pin:'7391',password:'Private-Test-Pass',ownerPrice:52.19}]}],counts:{today:1}}),
  view:async()=>({today:{USD:[9,7,2]}})},
  // The live server queues the stock digest through the seller notices; here it goes to the same settings mailer.
 queueStockDigest:async(id,items,at)=>{for(const x of items)await settings.notify(id,'stock',x.productId+':'+String(at).slice(0,10),{product:x.product,count:x.count});},
 readStock:async()=>({products:[{id:'netflix',title:'Synthetic Netflix',readyTotal:0}]}),
  readRegistry:async()=>({accounts:[{id:'fixture-account',email:'masked@example.com',endsOn:expiry}]}),log:m=>errors.push(m)});
 await post('',{notify_order:true,notify_stock:true,notify_expiry:true,notify_daily:true});
 await worker.wake();assert.equal(sent.length,0);
 await post('/test-email',{},403);
 const token=()=>sent.at(-1).textBody.match(/verify-email=([\w-]{43})$/)[1];
 await post('/send-verification',{email:'old@example.com'});const expired=token();
 ms+=86400001;s=await login();await post('/verify',{token:expired},400);
 await post('/send-verification',{email:'seller@example.com'});const fresh=token();
 const row=(await f.pool.query('select verify_token_hash from team_notify_settings where account_id=$1',[a.id])).rows[0];
 assert.match(row.verify_token_hash,/^[a-f0-9]{64}$/);assert.notEqual(row.verify_token_hash,fresh);
 await post('/verify',{token:fresh});await post('/verify',{token:fresh},400);
 for(let i=0;i<3;i++)await post('/test-email',{});
 await post('/test-email',{},429);
 await post('/send-verification',{email:'next@example.com'});assert.equal((await call(P,s)).body.email_verified_at,null);
 await post('/send-verification',{email:'next@example.com'});const current=token();
 await post('/send-verification',{email:'next@example.com'},429);await post('/verify',{token:current});
 console.log('T3 PASS: verified only, expiry, one use, address reset and quota');
 await post('',{notify_daily:true});sent.length=0;expiry='2026-12-18';
 await worker.wake();await worker.wake();
 assert.equal(sent.length,3);
 assert.ok(sent.some(m=>m.textBody.includes('m***@example.com')));
 assert.ok(sent.some(m=>m.textBody.includes('$2.00')));
 assert.doesNotMatch(sent.map(m=>m.textBody).join('\n'),/7391|Private-Test-Pass|buyer@example\.com|123456789|52\.19|masked@example\.com/);
 console.log('T5 PASS: no credentials, owner prices or customer contact data');
 ms+=2*86400000;await worker.wake();await worker.wake();assert.equal(sent.length,6);
 ms+=86400000;await worker.wake();await worker.wake();assert.equal(sent.length,9);
 s=await login();await post('',{notify_stock:false,notify_expiry:false,notify_order:false,notify_daily:false});
 ms+=86400000;await worker.wake();assert.equal(sent.length,9);
 console.log('T4 PASS: legacy order mail disabled; stock by day, 3/1/0 expiry, daily, dedupe and opt-out preserved');
 s=await login();await post('',{notify_stock:true});failSend=true;
 await f.pool.query("insert into wallet_accounts(user_id,cents) values('a',10000)");
 const buyer={user:'a'},basket='a'.repeat(64),line={productId:'ordinary',planIndex:0,quantity:1};
 const quote=await f.shop.quote(buyer,[line],basket);
 const [order,mailResult]=await Promise.all([
  f.shop.checkout(buyer,basket,{requestId:f.id(),mode:'wallet',items:[{...line,termsVersion:quote.items[0].termsVersion}],consentAccepted:true}),
  settings.notify(a.id,'stock','synthetic-mail-fault',{product:'Synthetic',count:0})
 ]);
 assert.ok(order.orderId);assert.equal(mailResult,false);
 const delivered=await adminUnifiedDelivery(f.pool,createPaymentSecurity(paymentConfig),'owner',order.orderId,
  {requestId:f.id(),line:0,quantity:1,mode:'service',provided:true});
 assert.equal(delivered.status,'completed');
 assert.ok(errors.includes('team_notify_failed'));console.log('T6 PASS: mail error did not stop order creation and delivery');
 const nextPassword='Test-Pass-New-123',wrong={currentPassword:'Wrong-Test-Pass',newPassword:nextPassword};
 for(let i=0;i<5;i++)await post('/password',wrong,403);
 await post('/password',wrong,429);
 ms+=900001;
 const old=s;
 s=await post('/password',{currentPassword:'Test-Pass-123',newPassword:nextPassword});
 assert.equal((await call('/api/team/me',old)).status,401);
 assert.equal((await call('/api/team/me',s)).status,200);
 const other=await login(nextPassword);
 s=await post('/signout-others',{});
 assert.equal((await call('/api/team/me',other)).status,401);
 assert.equal((await call('/api/team/me',s)).status,200);
 console.log('T7 PASS: 403, limit, password rotation and signout session rotation');
 assert.equal((await call(P+'?accountId='+b.id,s)).status,403);
 await post('',{accountId:b.id,status:'busy'},403);
 assert.equal((await call(P,{cookie:s.cookie},{status:'busy'})).status,403);
 console.log('T8 PASS: cross-account read/write and missing CSRF denied');
}finally{server.closeAllConnections();await new Promise(r=>server.close(r));await f.close();}
