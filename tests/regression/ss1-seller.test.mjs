// SS-1 B: "Not expired yet" — one date, one notice to the customer, an order that comes back by itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:http';
import {mkdir,readFile} from 'node:fs/promises';
import {shopFixture} from '../../scripts/shop-test-fixture.mjs';
import {createSellerFinance} from '../../mirpanel-admin/team/seller-finance.mjs';
import {createTeamStore} from '../../mirpanel-admin/team/team-store.mjs';
import {createTeamV2} from '../../mirpanel-admin/team/team-v2.mjs';
import {createPaymentSecurity} from '../../mirpanel-admin/payment-security.mjs';
import {signature} from '../../mirpanel-admin/employee-security.mjs';
import {saveProductMessage} from '../../mirpanel-admin/community/ready-stock-product-messages.mjs';
import {createSellerNotifications} from '../../mirpanel-admin/team/seller-notifications.mjs';
import {createTeamSettings} from '../../mirpanel-admin/team/team-settings.mjs';
import {spotifyClaimTransition,spotifyDateWaiting} from '../../mirpanel-admin/team/spotify-two-sellers.mjs';
import {waitChoice,waitEnd,waitMessage,waitOrderText,waitTeamText} from '../../mirpanel-admin/team/spotify-wait-text.mjs';
import {activeWaits,resolveWaitMail,spotifyWaitMail,waitStillTrue} from '../../mirpanel-admin/team/spotify-wait.mjs';
import {readDeliveredAccounts} from '../../mirpanel-admin/admin-delivered-accounts.mjs';
import {bakuDate,shiftCalendarDays} from '../../mirpanel-admin/payment-order-lifecycle.mjs';
import {browserEngine} from './pf1-site.mjs';

const C='mirpanel_community.spotify_order_claims',pair=[{id:'a',login:'sultan'},{id:'b',login:'hammad'}];

test('the date: Baku days from tomorrow up to 60, correct Azerbaijani endings, no 30 minute clock',()=>{
 const now=Date.parse('2027-01-01T19:59:00Z');// 23:59 in Baku
 assert.equal(waitChoice('2027-01-02',now),'2027-01-02');assert.equal(waitChoice('2027-03-02',now),'2027-03-02');
 for(const bad of ['2027-01-01','2026-12-31','2027-03-03','2027-02-30','02.01.2027','',null,undefined,20270102])
  assert.throws(()=>waitChoice(bad,now),e=>e.status===400&&e.code==='WAIT_DATE',String(bad));
 assert.throws(()=>waitChoice('2027-01-02',now+60000),{status:400},'after midnight in Baku that day is today');
 assert.equal(waitMessage('2027-01-02','2027-01-01'),'Salam! Spotify hesabınızın vaxtı sabah, 2 yanvarda bitir. Bitən kimi yeniləyəcəyik, sizdən heç nə tələb olunmur.');
 assert.match(waitMessage('2027-04-04','2027-04-01'),/vaxtı 3 gün sonra, 4 apreldə bitir/);
 assert.equal(waitOrderText('2027-01-02'),'Hesabınızın vaxtı 2 yanvarda bitir, həmin gün yenilənəcək');
 assert.equal(waitTeamText('2027-01-02'),'Vaxtını gözləyir · 2 yanvar');
 const step=(state,actor,action,at=now,options)=>spotifyClaimTransition(state,pair,actor,action,at,options);
 const taken=step({},'a','take'),waiting=step(taken,'a','wait',now,{endsOn:'2027-01-03'});
 assert.equal(waiting.deadlineAt,waitEnd('2027-01-03'));assert.equal(waiting.deadlineAt,Date.parse('2027-01-02T20:00:00Z'));
 assert.throws(()=>step(taken,'b','wait',now,{endsOn:'2027-01-03'}),{status:403});
 assert.throws(()=>step({},'a','wait',now,{endsOn:'2027-01-03'}),{status:403});
 assert.equal(step(waiting,'a','wait',now,{endsOn:'2027-01-03'}),waiting,'the same date changes nothing');
 for(const action of ['pass','free','password'])assert.throws(()=>step(waiting,'a',action),{status:403});
 assert.equal(step(waiting,null,'expire',now+23*3600000),waiting,'30 minutes do not count');
 const back=step(waiting,null,'expire',waitEnd('2027-01-03'));
 assert.equal(back.takenBy,null);assert.equal(back.onlySeller,null);assert.equal(spotifyDateWaiting(back,waitEnd('2027-01-03')),false);
 const permanent=step({...waiting,permanent:true,onlySeller:'a'},null,'expire',waitEnd('2027-01-03'));assert.equal(permanent.onlySeller,'a');
});

test('PostgreSQL: one notice per date, waiting tab, return after a restart, cancellation',{timeout:100000},async()=>{
 process.env.MIRPANEL_CART_V2_TEST='1';
 const config={encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')};
 const f=await shopFixture({paymentConfig:config}),{pool,db,id,catalog,shop}=f,security=createPaymentSecurity(config);
 try{
  for(const n of ['ready-stock-migration','ready-stock-product-messages-migration','netflix-room-stock','netflix-room-restock','subscriptions-migration','netflix-room-renewal','netflix-room-legacy','netflix-room-sale','netflix-room-form'])await db.exec(db.read('mirpanel-admin/community/'+n+'.sql'));
  await db.exec(db.read('supabase/migrations/202611090911_fulfillment_cancellation.sql'));
  const owner={role:'owner',login:'owner'},store=createTeamStore(async()=>pool),v2=createTeamV2(async()=>pool,{security,loadCatalog:async()=>catalog});
  const create=async login=>{const a=await store.create(owner,{login,role:'seller',password:'Test-Pass-123',products:['spotify']});return {role:'seller',login,id:a.id,products:['spotify']};};
  const s=await create('sultan'),h=await create('hammad');
  const product={id:'spotify',title:'Spotify Premium (Öz hesabınız)',plans:[{label:'1 ay · Öz hesabınız',months:1,price:6}]};catalog.products.push(product);
  const finance=createSellerFinance({getPool:async()=>pool,loadCatalog:async()=>catalog,security,secret:config.tokenSecret,fetchRates:async()=>Response.json({})});
  for(const actor of [s,h])await finance.save(owner,actor.id,{items:[{productId:'spotify',signature:signature(product.plans[0]),sellUsd:2.28}]});
  await saveProductMessage(pool,security,catalog,{productId:'spotify',message:'Synthetic activation'});
  await pool.query("insert into wallet_accounts(user_id,cents) values('a',10000)");
  const buyer={user:'a'},key='a'.repeat(64),item={productId:'spotify',planIndex:0,quantity:1};
  const buy=async()=>{
   const quote=await shop.quote(buyer,[item],key),termsVersion=quote.items[0].termsVersion;
   const draft=await shop.saveDraft(buyer,key,{id:id(),productId:'spotify',planIndex:0,values:{email:'numune@example.com',password:'Test-Pass-123'},termsVersion});
   return (await shop.checkout(buyer,key,{requestId:id(),mode:'wallet',items:[{...item,termsVersion,draftId:draft.draftId}],consentAccepted:true})).orderId;
  };
  await createTeamSettings({getPool:async()=>pool,origin:'https://mirpanel.example.test'}).pool();
  await pool.query(`insert into mirpanel_community.team_notify_settings(account_id,email,email_verified_at,notify_order) values($1,'numune+s@example.com',now(),true),($2,'numune+h@example.com',now(),true)`,[s.id,h.id]);
  const order=await buy(),today=bakuDate(),tomorrow=shiftCalendarDays(today,1),third=shiftCalendarDays(today,3);
  const count=async(sql,args=[order])=>Number((await pool.query(sql,args)).rows[0].n);
  const cards=()=>count("select count(*) n from mirpanel_community.support_chat_notices where kind='wait' and card->>'orderId'=$1");
  const mails=()=>count("select count(*) n from mirpanel_community.customer_order_mail where order_id=$1::uuid and event_key like 'spotify-wait:%'");
  const list=(actor,tab='pending')=>finance.orders(actor,tab);
  const has=async(actor,tab)=>(await list(actor,tab)).items.some(o=>o.id===order);
  const row=async()=>(await pool.query('select id,order_code,product_id,product_title,plan_name,status,payment_confirmed,quantity,checkout_snapshot,completed_at,created_at from public.payment_orders where id=$1',[order])).rows[0];

  await assert.rejects(finance.spotifyAction(h,order,'wait',{endsOn:tomorrow}),{status:403},'not taken yet');
  await finance.spotifyAction(h,order,'take');
  for(const endsOn of [today,shiftCalendarDays(today,-1),shiftCalendarDays(today,61),'x',undefined])await assert.rejects(finance.spotifyAction(h,order,'wait',{endsOn}),{status:400});
  await assert.rejects(finance.spotifyAction(s,order,'wait',{endsOn:tomorrow}),{status:403},'another seller');
  // Nothing was written by the refused attempts.
  assert.equal(await count("select count(*) n from "+C+" where order_id=$1 and wait_until is null"),1);

  // Two presses at the same moment: one date, one card, one letter.
  await Promise.all([finance.spotifyAction(h,order,'wait',{endsOn:tomorrow}),finance.spotifyAction(h,order,'wait',{endsOn:tomorrow})]);
  await finance.spotifyAction(h,order,'wait',{endsOn:tomorrow});
  assert.equal(await cards(),1);assert.equal(await mails(),1);
  const card=(await pool.query("select user_id,card from mirpanel_community.support_chat_notices where kind='wait'")).rows[0];
  assert.equal(card.user_id,'a');assert.equal(card.card.text,waitMessage(tomorrow,today));
  assert.ok(!/hammad|sultan|numune|Test-Pass/i.test(JSON.stringify(card.card)));

  // The holder sees it in its own tab; it left "Orders" and its count; the other seller does not see it.
  assert.equal(await has(h,'pending'),false);assert.equal((await list(h)).counts.pending,0);assert.equal((await list(h)).counts.waiting,1);
  const held=(await list(h,'waiting')).items.find(o=>o.id===order);
  assert.equal(held.spotifyClaim.deadlineAt,null);assert.equal(held.spotifyClaim.wait.endsOn,tomorrow);assert.ok(held.spotifyClaim.wait.noticedAt);assert.equal(held.canDeliver,false);
  assert.ok(!JSON.stringify(held).includes('numune@example.com'));
  assert.equal(await has(s,'pending'),false);assert.equal(await has(s,'waiting'),false);
  await assert.rejects(finance.spotifyAction(s,order,'take'),e=>[403,409].includes(e.status));
  await assert.rejects(finance.deliver(h,order,{requestId:id(),line:0,quantity:1}),{status:403});

  // The 30 minute sweep leaves it alone; the team and the customer's own order read the same date.
  await finance.expireSpotify();assert.equal(await has(h,'waiting'),true);
  assert.equal((await activeWaits(pool,[await row()])).get(order),tomorrow);
  const actors=(await v2.orderActors([order]))[order].spotifyClaim;
  assert.equal(actors.wait,waitTeamText(tomorrow));assert.equal(actors.deadlineAt,null);
  const logged=actors.history.find(e=>e.action==='wait');assert.equal(logged.actor,'Hammad');assert.ok(logged.at);assert.ok(logged.endsOn);
  assert.ok(!JSON.stringify(actors).includes('Test-Pass-123')&&!JSON.stringify(actors).includes('numune@'));

  // The letter: about this date only; a changed date sends one more and makes the first one stale.
  const jobs=async()=>(await pool.query("select event_key,order_id from mirpanel_community.customer_order_mail where event_key like 'spotify-wait:%' order by created_at")).rows;
  const [first]=await jobs(),fresh=await resolveWaitMail(pool,first),letter=spotifyWaitMail({...first,order_code:held.code},fresh,'numune@example.com','https://mirpanel.com');
  assert.ok(letter.htmlBody.includes('№ '+held.code)&&letter.textBody.includes('sabah bitir')&&!/hammad|sultan/i.test(JSON.stringify(letter)));
  await finance.spotifyAction(h,order,'wait',{endsOn:third});
  assert.equal(await cards(),2);assert.equal(await mails(),2);
  assert.equal(await resolveWaitMail(pool,first),null);
  const second=(await jobs()).find(j=>j.event_key!==first.event_key);assert.ok(await resolveWaitMail(pool,second));
  assert.equal(await waitStillTrue(pool,order,third),true);assert.equal(await waitStillTrue(pool,order,tomorrow),false);

  // The date comes while the server was off. A new server brings the order back once.
  const sent=[],started=()=>createSellerNotifications({pool,log(){},send:async(_kind,mail)=>{sent.push(mail);return {id:'synthetic'};}});
  const early=started();await early.enqueueNewOrder({orderId:order});await early.dispatch();
  assert.equal(await early.spotifyReturned(),0);assert.equal(sent.length,0,'nobody is told about an order that waits');early.stop();
  await pool.query("update mirpanel_community.seller_notifications set status='sent' where key like '%:spotify-own'");
  await pool.query(`update ${C} set wait_until=$2::date,deadline_at=($2::date::timestamp at time zone 'Asia/Baku') where order_id=$1`,[order,today]);
  // The five minute priority of the first hour is long over by then.
  await pool.query(`update ${C} set priority_until=clock_timestamp()-interval '1 second' where order_id=$1`,[order]);
  await finance.expireSpotify();
  for(const actor of [s,h]){
   const back=(await list(actor)).items;assert.equal(back[0].id,order);assert.equal(back[0].spotifyClaim.readyOn,today);assert.equal(back[0].spotifyClaim.handler,null);assert.equal(await has(actor,'waiting'),false);
  }
  const newer=await buy();assert.deepEqual((await list(h)).items.map(o=>o.id),[order,newer],'the returned order stays on top');
  const worker=started();await worker.spotifyReturned();await worker.dispatch();
  const returnMail=async()=>count("select count(*) n from mirpanel_community.seller_notifications where key like '%'||$1||':spotify-return:%'");
  assert.equal(await returnMail(),2);worker.stop();
  const again=started();assert.equal(await again.spotifyReturned(),0);assert.equal(await returnMail(),2,'a second server repeats nothing');again.stop();
  assert.equal((await v2.orderActors([order]))[order].spotifyClaim.history.at(-1).action,'returned');
  assert.equal(await count("select count(*) n from mirpanel_community.seller_balance_ledger where order_id=$1"),0);

  // Exactly one of two sellers takes it, and the delivery is paid once.
  const race=await Promise.allSettled([finance.spotifyAction(s,order,'take'),finance.spotifyAction(h,order,'take')]);
  assert.equal(race.filter(r=>r.status==='fulfilled').length,1);
  const winner=race[0].status==='fulfilled'?s:h,taken=(await list(winner)).items.find(o=>o.id===order);
  assert.equal(taken.spotifyClaim.previousHandler??'Hammad','Hammad');
  assert.ok((await readDeliveredAccounts(pool,security,order,{team:winner,catalog})).lines[0].submitted);
  await finance.deliver(winner,order,{requestId:id(),line:0,quantity:1});
  assert.equal(await count("select count(*) n from mirpanel_community.seller_balance_ledger where order_id=$1 and kind='order'"),1);
  assert.equal(await waitStillTrue(pool,order,today),false);

  // A cancelled order does not come back and tells nobody.
  await finance.spotifyAction(h,newer,'take');await finance.spotifyAction(h,newer,'wait',{endsOn:tomorrow});
  const job=(await jobs()).find(j=>j.order_id===newer);assert.ok(await resolveWaitMail(pool,job));
  await pool.query("update public.payment_orders set status='cancelled' where id=$1",[newer]);
  assert.equal(await resolveWaitMail(pool,job),null);assert.equal(await waitStillTrue(pool,newer,tomorrow),false);
  await pool.query(`update ${C} set wait_until=$2::date,deadline_at=($2::date::timestamp at time zone 'Asia/Baku') where order_id=$1`,[newer,today]);
  await finance.expireSpotify();const last=started();assert.equal(await last.spotifyReturned(),0);last.stop();
  for(const actor of [s,h])for(const tab of ['pending','waiting'])assert.equal((await list(actor,tab)).items.some(o=>o.id===newer),false);
 }finally{await f.close();}
});

test('seller screen: one press takes, the date window, the waiting and the returned card',{timeout:90000},async()=>{
 const {chromium}=await browserEngine();
 const item=`const day=n=>new Date(Date.now()+14400000+n*86400000).toISOString().slice(0,10);window.posts=[];window.state='new';window.date=null;const money={USD:[2.28,1,.28],INR:[],PKR:[]};
  const claim=()=>({new:{handler:null,previousHandler:'Sultan'},taken:{mine:true,handler:'Hammad',previousHandler:'Sultan',deadlineAt:Date.now()+1800000},dated:{mine:true,handler:'Hammad',wait:{endsOn:window.date,noticedAt:Date.now()}},back:{handler:null,readyOn:day(0)}})[state];
  const order=()=>({id:'fixture',code:'10001',state:state==='dated'?'waiting':'pending',createdAt:new Date().toISOString(),day:day(0),canDeliver:state==='taken',spotifyClaim:{mine:false,other:'Sultan',deadlineAt:null,canFree:true,...claim()},lines:[{id:'spotify',spotify:true,title:'Spotify Premium (Own account)',plan:'1 Month',quantity:1,remaining:1,account:{},delivery:{mode:'credentials',message:'Synthetic'},money}]});
  window.api=async(path,body)=>{if(path.endsWith('/delivered-accounts'))return {lines:[{index:0,submitted:{email:'numune@example.com',password:'Test-Pass-123'}}]};
   if(path.endsWith('/take')){posts.push('take');state='taken';return {ok:true};}
   if(path.endsWith('/wait')){posts.push(body.endsOn);date=body.endsOn;state='dated';return {ok:true};}
   const tab=new URL(path,'http://x').searchParams.get('tab')||'pending',own=state==='dated'?'waiting':'pending';
   return {items:tab===own?[order()]:[],counts:{pending:own==='pending'?1:0,waiting:own==='waiting'?1:0,today:0,all:0,cancelled:0},options:{products:[{id:'spotify',title:'Spotify Premium'}]},today:day(0),summary:{count:1,...money}};};`;
 const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://local').pathname;
  if(path==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/admin.css"><body style="background:#0b0d12"><main id="host"></main><script src="/team-i18n.js"></script><script type="module">import {mountSellerOrderTabs} from '/team-seller-finance.js';${item}mountSellerOrderTabs(document.querySelector('#host'),api);</script>`);}
  try{const data=await readFile('mirpanel-admin/public'+path);res.setHeader('Content-Type',path.endsWith('.css')?'text/css':'text/javascript');res.end(data);}catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{}),out=process.env.MIRPANEL_SS1_SHOTS;
 try{
  if(out)await mkdir(out,{recursive:true});
  for(const width of [1280,390]){
   const page=await browser.newPage({viewport:{width,height:850},timezoneId:'Asia/Baku'});await page.addInitScript(()=>window.MirpanelTeam={role:'seller',lang:'en'});page.setDefaultTimeout(8000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
   const shot=name=>out?page.screenshot({path:out+'/seller-'+name+'-'+width+'.png'}):null;
   const calm=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   await page.goto('http://127.0.0.1:'+server.address().port);const card=page.locator('.spotifyClaimCard');
   await card.getByRole('button',{name:'Take order'}).waitFor();await shot('1-new');
   await card.getByRole('button',{name:'Take order'}).click();
   await card.getByText('numune@example.com',{exact:true}).waitFor();
   assert.equal(await page.locator('dialog[open]').count(),0);assert.deepEqual(await page.evaluate(()=>posts),['take']);
   await card.getByText('Sultan opened this order before. Check that Premium is not already active.',{exact:true}).waitFor();await shot('2-taken');await calm();
   // Buttons never lie on each other.
   const boxes=await card.locator('.moActions button').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect()).map(r=>({x:r.x,y:r.y,r:r.right,b:r.bottom})));
   for(const [i,a] of boxes.entries())for(const b of boxes.slice(i+1))assert.ok(a.r<=b.x+1||b.r<=a.x+1||a.b<=b.y+1||b.b<=a.y+1,'buttons overlap');
   await card.getByRole('button',{name:'Not expired yet'}).click();const dialog=page.getByRole('dialog');
   await dialog.getByText('When does the current plan end?',{exact:true}).waitFor();await shot('3-dialog');
   assert.deepEqual(await dialog.locator('.spotifyWaitChoices strong').allTextContents(),['Tomorrow','In 2 days','In 3 days','Other']);
   await dialog.getByText(/The customer gets a site message and an email\. The order comes back to Orders on /).waitFor();
   await dialog.getByRole('button',{name:/^Other/}).click();assert.equal(await dialog.getByRole('button',{name:'Confirm'}).isDisabled(),true);
   const limits=await dialog.getByLabel('Pick a date').evaluate(n=>[n.min,n.max]),today=bakuDate();assert.deepEqual(limits,[shiftCalendarDays(today,1),shiftCalendarDays(today,60)]);
   await dialog.getByRole('button',{name:/^In 2 days/}).click();await calm();
   await dialog.getByRole('button',{name:'Confirm'}).dblclick();await dialog.waitFor({state:'detached'});
   assert.deepEqual(await page.evaluate(()=>posts),['take',shiftCalendarDays(today,2)],'two presses, one request');
   await card.waitFor({state:'detached'});await page.getByRole('button',{name:/Waiting for date/}).click();
   await card.getByText('Ends in 2 days',{exact:true}).waitFor();await card.getByText(/^Back on \d+ \w+$/).waitFor();await card.getByText(/^Customer was notified · \d\d:\d\d$/).waitFor();
   assert.equal(await card.getByRole('button',{name:'Deliver'}).count(),0);assert.equal(await card.getByText('numune@example.com').count(),0);await shot('4-waiting');await calm();
   await card.getByRole('button',{name:'Change date'}).click();assert.equal(await dialog.getByRole('button',{name:'Confirm'}).isDisabled(),true,'the same date cannot be sent again');
   await dialog.getByRole('button',{name:'Cancel'}).click();
   await page.evaluate(()=>{state='back';});await page.getByRole('button',{name:/^Orders/}).click();
   await card.getByText('Ready to renew',{exact:true}).waitFor();await card.getByText(/^Today · /).waitFor();await shot('5-returned');await calm();
   assert.deepEqual(errors,[]);await page.close();
  }
 }finally{await browser.close();await new Promise(r=>server.close(r));}
});
test('the waiting order as the customer and the admin see it',{timeout:90000},async()=>{
 const {openProfile,addOrder,CUSTOMER}=await import('./pf1-site.mjs'),{ensureSpotifyWait}=await import('../../mirpanel-admin/team/spotify-wait.mjs'),{azDay}=await import('../../mirpanel-admin/team/spotify-wait-text.mjs');
 const site=await openProfile(),{pool,h}=site,shots=process.env.MIRPANEL_SS1_SHOTS;
 try{
  const made=await addOrder(site.fixture,CUSTOMER.id,{delivered:false,at:new Date(Date.now()-7200000),items:[{productId:'spotify',title:'Spotify Premium (Öz hesabınız)',planName:'1 ay',unitCents:549}]});
  await ensureSpotifyWait(pool);const store=createTeamStore(async()=>pool);
  for(const login of ['sultan','hammad'])await store.create({role:'owner',login:'owner'},{login,password:'Test-Pass-123',role:'seller',products:['spotify']});
  const ends=shiftCalendarDays(bakuDate(),2);
  await pool.query(`insert into ${C}(order_id,taken_by,taken_at,deadline_at,wait_until,wait_noticed_at,history) select $1,id,now(),$2::date::timestamp at time zone 'Asia/Baku',$2::date,now(),'[]' from mirpanel_community.team_accounts where login='sultan'
   on conflict(order_id) do update set taken_by=excluded.taken_by,taken_at=excluded.taken_at,deadline_at=excluded.deadline_at,wait_until=excluded.wait_until`,[made.id,ends]);
  for(const width of [390,1280]){
   const context=await site.context({viewport:{width,height:850}}),page=await context.newPage();await page.goto(site.front.origin+'/profil?tab=sifarislerim');
   const head=page.locator('[data-order-id="'+made.id+'"] .browser-order-header');await head.getByText(waitOrderText(ends),{exact:true}).waitFor();
   assert.match(await head.locator('.browser-order-status').innerText(),/Hazırlanır/);assert.doesNotMatch(await head.innerText(),/sultan/i);
   const at=await head.evaluate(n=>{const box=s=>n.querySelector(s).getBoundingClientRect();return {time:box('time').bottom,wait:box('.browser-order-wait').top,wide:document.documentElement.scrollWidth-innerWidth};});
   assert.ok(at.wait>=at.time-2,'the line stands under the time');assert.ok(at.wide<=0);
   if(shots)await page.screenshot({path:shots+'/customer-wait-'+width+'.png'});await context.close();
   const desk=await site.browser.newContext({viewport:{width,height:900}}),admin=await desk.newPage();
   assert.equal((await admin.request.post(h.base+'/api/login',{headers:{origin:h.base},data:h.ownerLogin})).status(),200);
   await admin.goto(h.base+'/admin.html',{waitUntil:'domcontentloaded'});await admin.locator('#adminSidebar [data-view="paymentOrders"]').first().evaluate(n=>n.click());
   const card=admin.locator('.moOrder').filter({hasText:String(made.code)}).first();await card.getByText('Vaxtını gözləyir · '+azDay(ends),{exact:true}).waitFor({timeout:15000});
   assert.equal(await card.getByRole('button',{name:'Təhvil et'}).isEnabled(),true);assert.equal(await card.getByRole('button',{name:'Ləğv et'}).isEnabled(),true);await desk.close();
  }
 }finally{await site.close();}
});
