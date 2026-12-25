import assert from 'node:assert/strict';
import test from 'node:test';
import {spotifyOwnOrder,spotifyClaimTransition} from '../../mirpanel-admin/team/spotify-two-sellers.mjs';
import {randomBytes} from 'node:crypto';
import {shopFixture} from '../../scripts/shop-test-fixture.mjs';
import {createSellerFinance} from '../../mirpanel-admin/team/seller-finance.mjs';
import {createTeamStore} from '../../mirpanel-admin/team/team-store.mjs';
import {createTeamV2} from '../../mirpanel-admin/team/team-v2.mjs';
import {createPaymentSecurity} from '../../mirpanel-admin/payment-security.mjs';
import {signature} from '../../mirpanel-admin/employee-security.mjs';
import {saveProductMessage} from '../../mirpanel-admin/community/ready-stock-product-messages.mjs';
import {readDeliveredAccounts} from '../../mirpanel-admin/admin-delivered-accounts.mjs';
import {createSellerNotifications} from '../../mirpanel-admin/team/seller-notifications.mjs';
import {createTeamSettings} from '../../mirpanel-admin/team/team-settings.mjs';
import {scheduleResendMail} from '../../mirpanel-admin/community/resend-mail-scheduler.mjs';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

const now=Date.parse('2026-12-18T10:00:00Z'), minute=60000;
const pair=[{id:'a',login:'sultan'},{id:'b',login:'hammad'}];
const order={product_id:'spotify',product_title:'Spotify Premium (Öz hesabınız)',plan_name:'1 ay',quantity:1,payment_confirmed:true,status:'approved'};

test('priority ends at five minutes; first claim hides the order until pass or expiry',()=>{
 const priority={priorityUntil:now+5*minute};
 assert.throws(()=>spotifyClaimTransition(priority,pair,'a','take',now+5*minute-1),{status:403});
 assert.equal(spotifyClaimTransition(priority,pair,'a','take',now+5*minute).takenBy,'a');
 const taken=spotifyClaimTransition(priority,pair,'b','take',now+5*minute-1);
 assert.throws(()=>spotifyClaimTransition(taken,pair,'a','take',now+5*minute),{status:403});
 const passed=spotifyClaimTransition(taken,pair,'b','pass',now+5*minute);
 assert.equal(spotifyClaimTransition(passed,pair,'a','take',now+5*minute).takenBy,'a');
 const free=spotifyClaimTransition(taken,pair,'b','free',now+5*minute-1);
 assert.equal(free.permanent,true);
 assert.equal(spotifyClaimTransition(free,pair,'a','take',now+5*minute-1).takenBy,'a');
 assert.equal(spotifyClaimTransition(taken,pair,'a','take',now+35*minute).takenBy,'a');
 assert.equal(spotifyClaimTransition(priority,[pair[0]],'a','take',now).takenBy,'a');
});

test('only paid own-account Spotify orders enter this workflow',()=>{
 assert.equal(spotifyOwnOrder(order),true);
 for(const change of [{product_id:'netflix'},{product_title:'Spotify Premium (Hazır hesab)'},{payment_confirmed:false},{completed_at:new Date(now)},{fulfillment_hold:'renewal_scheduled'}])assert.equal(spotifyOwnOrder({...order,...change}),false);
});

test('PostgreSQL: two sellers race, password reply, permanent handover, one balance credit',{timeout:100000},async()=>{
 process.env.MIRPANEL_CART_V2_TEST='1';
 const config={encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')};
 const f=await shopFixture({paymentConfig:config}),{pool,db,id,catalog,shop}=f,security=createPaymentSecurity(config);
 try{
  for(const n of ['ready-stock-migration','ready-stock-product-messages-migration','netflix-room-stock','netflix-room-restock','subscriptions-migration','netflix-room-renewal','netflix-room-legacy','netflix-room-sale','netflix-room-form'])await db.exec(db.read('mirpanel-admin/community/'+n+'.sql'));
  await db.exec(db.read('supabase/migrations/202611090911_fulfillment_cancellation.sql'));
  const owner={role:'owner',login:'owner'},store=createTeamStore(async()=>pool),v2=createTeamV2(async()=>pool,{security,loadCatalog:async()=>catalog});
  const create=async login=>{const a=await store.create(owner,{login,role:'seller',password:'Test-Pass-123',products:['spotify']});return {role:'seller',login,id:a.id,products:['spotify']};};
  const s=await create('sultan'),h=await create('hammad'),third=await create('fixture-third');
  const product={id:'spotify',title:'Spotify Premium (Öz hesabınız)',plans:[{label:'1 ay · Öz hesabınız',months:1,price:6}]};catalog.products.push(product);
  const finance=createSellerFinance({getPool:async()=>pool,loadCatalog:async()=>catalog,security,secret:config.tokenSecret,fetchRates:async()=>Response.json({})});
  for(const actor of [s,h])await finance.save(owner,actor.id,{items:[{productId:'spotify',signature:signature(product.plans[0]),sellUsd:2.28}]});
  await saveProductMessage(pool,security,catalog,{productId:'spotify',message:'Synthetic activation'});
  await pool.query("insert into wallet_accounts(user_id,cents) values('a',10000)");
  const buyer={user:'a'},key='a'.repeat(64),item={productId:'spotify',planIndex:0,quantity:1};
  const quote=await shop.quote(buyer,[item],key);
  const draft=await shop.saveDraft(buyer,key,{id:id(),productId:'spotify',planIndex:0,values:{email:'numune@example.com',password:'Test-Pass-123'},termsVersion:quote.items[0].termsVersion});
  const {orderId}=await shop.checkout(buyer,key,{requestId:id(),mode:'wallet',items:[{...item,termsVersion:quote.items[0].termsVersion,draftId:draft.draftId}],consentAccepted:true});
  const read=actor=>finance.orders(actor,'pending');
  assert.equal((await read(s)).items.some(o=>o.id===orderId),false);
  assert.equal((await read(s)).counts.pending,0);
  assert.equal((await finance.orders(s,'pending',{search:orderId})).items.length,0);
  assert.ok((await read(h)).items.find(o=>o.id===orderId)?.spotifyClaim.exclusiveUntil>Date.now());
  await assert.rejects(finance.spotifyAction(s,orderId,'take'),{status:403});
  await createTeamSettings({getPool:async()=>pool,origin:'https://mirpanel.example.test'}).pool();
  await pool.query(`insert into mirpanel_community.team_notify_settings(account_id,email,email_verified_at,notify_order) values($1,'numune+s@example.com',now(),true),($2,'numune+h@example.com',now(),true)`,[s.id,h.id]);
  const sent=[],worker=createSellerNotifications({pool,log(){},send:scheduleResendMail(pool,async(_kind,mail)=>{sent.push(mail);return {id:'synthetic'};},{intervalMs:0})});
  await worker.enqueueNewOrder({orderId});
  await worker.dispatch();
  assert.deepEqual(sent.map(m=>m.user.email),['numune+h@example.com']);
  assert.ok(!JSON.stringify(sent).includes('Test-Pass-123'));
  const queue=async()=> (await pool.query(`select status,next_at from mirpanel_community.seller_notifications where seller_id=$1 and key=$2`,[s.id,'order:'+s.id+':'+orderId+':spotify-own'])).rows[0];
  assert.ok((await queue()).next_at>Date.now());
  await finance.spotifyAction(h,orderId,'take');
  await pool.query("update mirpanel_community.spotify_order_claims set priority_until=clock_timestamp()-interval '1 second' where order_id=$1",[orderId]);
  await worker.spotifyChanged([orderId]);await worker.dispatch();
  assert.equal((await queue()).status,'queued');
  assert.equal(sent.length,1);
  await finance.spotifyAction(h,orderId,'pass');
  await worker.spotifyChanged([orderId]);await worker.dispatch();
  assert.equal((await queue()).status,'sent');
  assert.deepEqual(sent.map(m=>m.user.email),['numune+h@example.com','numune+s@example.com']);
  await worker.enqueueNewOrder({orderId});await worker.dispatch();
  assert.equal(sent.length,2);
  worker.stop();
  // Restore the original two-seller race fixture after the priority and mail checks.
  await pool.query("update mirpanel_community.spotify_order_claims set only_seller=null,history='[]' where order_id=$1",[orderId]);
  await pool.query("update public.payment_orders set created_at=clock_timestamp()-interval '5 minutes' where id=$1",[orderId]);
  const [first,second]=await Promise.all([finance.orders(s,'pending',{probe:'1'}),finance.orders(s,'pending',{probe:'1'})]);
  assert.equal(first,second);
  assert.ok(first.revision);
  assert.deepEqual(await finance.orders(s,'pending',{probe:'1',revision:first.revision}),{unchanged:true,revision:first.revision});
  assert.notEqual((await finance.orders(h,'pending',{probe:'1',revision:first.revision})).unchanged,true);
  assert.notEqual((await finance.orders(s,'all',{probe:'1',revision:first.revision})).unchanged,true);
  assert.equal((await read(s)).items.find(o=>o.id===orderId)?.spotifyClaim.handler,null);
  assert.equal((await read(h)).items.find(o=>o.id===orderId)?.spotifyClaim.handler,null);
  assert.equal((await read(third)).items.some(o=>o.id===orderId),false);
  for(const actor of [s,h])await assert.rejects(readDeliveredAccounts(pool,security,orderId,{team:actor,catalog}),{status:403});
  const results=await Promise.allSettled([finance.spotifyAction(s,orderId,'take'),finance.spotifyAction(h,orderId,'take')]);
  assert.notEqual((await finance.orders(s,'pending',{probe:'1',revision:first.revision})).unchanged,true);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(results.find(r=>r.status==='rejected').reason.status,409);
  const winner=results[0].status==='fulfilled'?s:h,loser=winner===s?h:s;
  await assert.rejects(finance.deliver(loser,orderId,{requestId:id(),line:0,quantity:1}),{status:403});
  await pool.query("update mirpanel_community.spotify_order_claims set deadline_at=clock_timestamp()-interval '1 second' where order_id=$1",[orderId]);
  await finance.expireSpotify();await finance.spotifyAction(s,orderId,'take');
  const raw=(await pool.query('select id,order_code,product_id,product_title,plan_name,status,payment_confirmed,quantity,checkout_snapshot,completed_at from public.payment_orders where id=$1',[orderId])).rows[0];
  await v2.report(s,raw,{reason:'password',note:'Synthetic incorrect password'});
  assert.equal((await read(s)).items.find(o=>o.id===orderId).spotifyClaim.waiting,true);
  const notices=async()=>Number((await pool.query("select count(*) n from mirpanel_community.customer_order_mail where order_id=$1 and event_key like 'password-correction:%'",[orderId])).rows[0].n);
  assert.equal(await notices(),1);
  const stored=await pool.query('select note from mirpanel_community.order_info_requests where order_id=$1',[orderId]);
  assert.equal(stored.rows[0].note,'Spotify şifrəniz yanlışdır, zəhmət olmasa yeni şifrəni göndərin.');
  await v2.customerUpdate('a',orderId,{password:'Test-Pass-123-updated'});
  assert.ok((await read(s)).items.find(o=>o.id===orderId).spotifyClaim.deadlineAt>Date.now());
  await assert.rejects(readDeliveredAccounts(pool,security,orderId,{team:h,catalog}),{status:403});
  const authorized=await readDeliveredAccounts(pool,security,orderId,{team:s,catalog});
  assert.equal(authorized.lines[0].submitted.password,'Test-Pass-123-updated');
  await assert.rejects(readDeliveredAccounts(pool,security,orderId,{team:third,catalog}),{status:403});
  await finance.spotifyAction(s,orderId,'free');
  assert.equal(await notices(),1);
  assert.equal((await read(s)).items.some(o=>o.id===orderId),false);
  await finance.spotifyAction(h,orderId,'take');
  await pool.query("update mirpanel_community.spotify_order_claims set deadline_at=clock_timestamp()-interval '1 second' where order_id=$1",[orderId]);
  await finance.expireSpotify();assert.equal((await read(s)).items.some(o=>o.id===orderId),false);
  await finance.spotifyAction(h,orderId,'take');
  const input={requestId:id(),line:0,quantity:1};const delivered=await finance.deliver(h,orderId,input);
  assert.equal(delivered.status,'completed');assert.equal(delivered.deliveryCreditCents,228);
  assert.equal((await finance.deliver(h,orderId,input)).replayed,true);
  const ledger=await pool.query("select seller_id,amount_cents from mirpanel_community.seller_balance_ledger where order_id=$1 and kind='order'",[orderId]);
  assert.equal(ledger.rows.length,1);assert.equal(ledger.rows[0].seller_id,h.id);
  const history=(await v2.orderActors([orderId]))[orderId].spotifyClaim.history;
  assert.ok(history.some(e=>e.action==='free'&&e.actor==='Sultan'&&e.other==='Hammad'));
  assert.ok(history.some(e=>e.action==='deliver'&&e.actor==='Hammad'));
  const other=await store.create(owner,{login:'fixture-other',role:'seller',password:'Test-Pass-123',products:['ordinary']});
  const otherActor={role:'seller',login:'fixture-other',id:other.id,products:['ordinary']};
  const cart=[{...item,quantity:2},{productId:'ordinary',planIndex:0,quantity:1}];
  const freshQuote=await shop.quote(buyer,cart,key);
  const spotifyTerms=freshQuote.items.find(row=>row.productId==='spotify').termsVersion;
  const freshDraft=await shop.saveDraft(buyer,key,{id:id(),productId:'spotify',planIndex:0,values:{email:'numune@example.com',password:'Test-Pass-123'},termsVersion:spotifyTerms});
  const mixed=(await shop.checkout(buyer,key,{requestId:id(),mode:'wallet',items:cart.map(line=>({...line,termsVersion:freshQuote.items.find(row=>row.productId===line.productId).termsVersion,
   ...(line.productId==='spotify'?{draftId:freshDraft.draftId}:{})})),consentAccepted:true})).orderId;
  assert.equal((await read(s)).items.some(o=>o.id===mixed),false);
  assert.deepEqual((await read(h)).items.find(o=>o.id===mixed)?.lines.map(l=>[l.id,l.remaining]),[['spotify',2]]);
  assert.deepEqual((await read(otherActor)).items.find(o=>o.id===mixed)?.lines.map(l=>l.id),['ordinary']);
  await assert.rejects(readDeliveredAccounts(pool,security,mixed,{team:s,catalog}),{status:403});
  await worker.enqueueNewOrder({orderId:mixed});await worker.dispatch();
  assert.equal(sent.at(-1)?.user.email,'numune+h@example.com');
  await pool.query("update mirpanel_community.spotify_order_claims set priority_until=clock_timestamp()-interval '1 second' where order_id=$1",[mixed]);
  await worker.spotifyChanged([mixed]);await worker.dispatch();
  assert.deepEqual(sent.slice(-2).map(m=>m.user.email),['numune+h@example.com','numune+s@example.com']);
  assert.equal((await read(s)).items.some(o=>o.id===mixed),true,'Sultan sees released mixed Spotify order');
  assert.equal((await read(h)).items.some(o=>o.id===mixed),true,'Hammad still sees released mixed Spotify order');
  await pool.query("update mirpanel_community.spotify_order_claims set priority_until=clock_timestamp()+interval '5 minutes' where order_id=$1",[mixed]);
  await pool.query('update mirpanel_community.team_accounts set blocked=true where id=$1',[h.id]);
  assert.equal((await read(s)).items.find(o=>o.id===mixed)?.lines[0].remaining,2);
  await finance.spotifyAction(s,mixed,'take');
  const authorizedMixed=await readDeliveredAccounts(pool,security,mixed,{team:s,catalog});
  assert.deepEqual(authorizedMixed.lines.map(l=>[l.index,l.submitted.password]),[[1,'Test-Pass-123']]);
  worker.stop();
 }finally{await f.close();}
});
test('claim, expiry, customer correction, pass, and permanent free-plan handover',()=>{
 const step=(state,actor,action,at=now)=>spotifyClaimTransition(state,pair,actor,action,at);
 const taken=step({},'a','take');
 assert.equal(taken.takenBy,'a');assert.equal(taken.deadlineAt,now+30*minute);
 assert.throws(()=>step(taken,'b','take'),{status:409});
 assert.throws(()=>step(taken,'b','deliver'),{status:403});
 const waiting=step(taken,'a','password',now+minute);
 assert.equal(waiting.deadlineAt,null);assert.equal(waiting.takenBy,'a');
 assert.equal(step(waiting,null,'expire',now+90*minute),waiting);
 const replied=step(waiting,null,'reply',now+91*minute);
 assert.equal(replied.deadlineAt,now+121*minute);
 assert.equal(step(replied,null,'expire',now+122*minute).takenBy,null);
 const passed=step(taken,'a','pass');assert.equal(passed.onlySeller,'b');assert.equal(passed.takenBy,null);
 assert.throws(()=>step(passed,'a','take'),{status:403});
 const free=step(taken,'a','free');assert.equal(free.onlySeller,'b');assert.equal(free.permanent,true);
 const hammad=step(free,'b','take');
 assert.throws(()=>step(hammad,'b','free'),{status:403});
 assert.throws(()=>step(hammad,'b','pass'),{status:403});
 const elapsed=step(hammad,null,'expire',now+31*minute);assert.equal(elapsed.onlySeller,'b');assert.equal(elapsed.takenBy,null);
});

test('desktop and phone shared card renders secure reader, take and free-plan report',{timeout:60000},async()=>{
 const {chromium}=await import(process.env.MIRPANEL_PLAYWRIGHT?pathToFileURL(process.env.MIRPANEL_PLAYWRIGHT).href:'playwright');
 const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://local').pathname;
  if(path==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(`<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/admin.css"><body style="background:#0b0d12"><main id="host"></main><script type="module">
   import {mountSellerOrderTabs} from '/team-seller-finance.js';let taken=false,passed=false;window.posts=[];const money={USD:[2.28,1,.28],INR:[],PKR:[]};
   const item=()=>({id:'fixture',code:'90001',state:'pending',createdAt:'2026-12-18T10:21:00Z',day:'2026-12-18',canDeliver:taken,spotifyClaim:{mine:taken,handler:taken?'Sultan':null,other:'Hammad',deadlineAt:taken?Date.now()+1800000:null,canFree:true},lines:[{id:'spotify',title:'Spotify Premium (Own account)',plan:'1 Month',quantity:1,remaining:1,account:{},delivery:{mode:'credentials',message:'Synthetic'},money}]});
   mountSellerOrderTabs(document.querySelector('#host'),async(path,body)=>{if(path.endsWith('/delivered-accounts'))return {lines:[{index:0,submitted:{email:'numune@example.com',password:'Test-Pass-123'}}]};if(path.endsWith('/take')){posts.push('take');taken=true;return {ok:true};}if(path.endsWith('/free')){posts.push('free');passed=true;return {ok:true};}return {items:passed?[]:[item()],counts:{pending:passed?0:1,today:0,all:0,cancelled:0},options:{products:[]},today:'2026-12-18',summary:{count:1,...money}};});</script>`);}
  if(!/^\/[a-z0-9.-]+\.(js|css)$/.test(path)){res.writeHead(404);return res.end();}
  try{const data=await readFile('mirpanel-admin/public'+path);res.setHeader('Content-Type',path.endsWith('.css')?'text/css':'text/javascript');res.end(data);}catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{}),out=process.env.MIRPANEL_SPOTIFY_SHOTS;
 try{if(out)await mkdir(out,{recursive:true});for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:850}});page.setDefaultTimeout(6000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port);const card=page.locator('.spotifyClaimCard');await card.getByText('Take the order to see the login',{exact:true}).waitFor();assert.equal(await card.getByText('numune@example.com',{exact:true}).count(),0);
  await card.getByText('18 December · 14:21',{exact:true}).waitFor();
  if(out)await card.screenshot({path:out+'/new-'+width+'.png'});
  assert.equal(await card.getByRole('button',{name:'Take order'}).locator('svg').count(),1);
  await card.getByRole('button',{name:'Take order'}).click();await card.getByRole('button',{name:'Deliver'}).waitFor();await card.getByText('numune@example.com',{exact:true}).waitFor();
  if(out)await card.screenshot({path:out+'/taken-'+width+'.png'});
  await card.getByRole('button',{name:'Report problem'}).click();const modal=page.locator('.spotifyClaimModal');await modal.getByRole('button',{name:'Free plan shown'}).click();await modal.getByText(/No message to customer/).waitFor();
  assert.deepEqual(await page.evaluate(()=>posts),['take']);if(out)await modal.screenshot({path:out+'/problem-'+width+'.png'});
  await modal.getByRole('button',{name:'Pass to Hammad'}).click();await card.waitFor({state:'detached'});assert.deepEqual(await page.evaluate(()=>posts),['take','free']);
  assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.close();
 }}finally{await browser.close();await new Promise(r=>server.close(r));}
});
