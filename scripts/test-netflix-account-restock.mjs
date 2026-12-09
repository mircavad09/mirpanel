import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {shopFixture} from './shop-test-fixture.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {createAccountOrders} from '../mirpanel-admin/account-orders.mjs';
import {bakuDate,shiftCalendarDays} from '../mirpanel-admin/payment-order-lifecycle.mjs';
import {saveNetflixRooms,saveNetflixRoomCards} from '../mirpanel-admin/community/netflix-room-stock.mjs';
import {netflixAccountRestock} from '../mirpanel-admin/community/netflix-account-restock.mjs';
import {saveProductMessage} from '../mirpanel-admin/community/ready-stock-product-messages.mjs';
import {roomStates} from '../mirpanel-admin/community/netflix-room-state.mjs';
import {ownerCodes, createCustomerOrderMailer} from '../mirpanel-admin/community/order-delivery.mjs';
import {chromium,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';

process.env.MIRPANEL_CART_V2_TEST='1';
Object.assign(process.env,{EPOINT_PUBLIC_KEY:'synthetic',EPOINT_PRIVATE_KEY:'synthetic',EPOINT_PRODUCT_CARD_ENABLED:'true'});
const config={allowLegacyRenewalCheckout:false,epointProductPaymentsEnabled:true,encryptionKey:crypto.randomBytes(32).toString('base64'),tokenSecret:crypto.randomBytes(32).toString('base64')};
const f=await shopFixture({paymentConfig:config}),{pool,shop,id,catalog,db}=f,secret=config.tokenSecret,security=createPaymentSecurity(config),a={user:'a'},b={user:'b'};
const email='five-rooms@example.test',other='other-account@example.test',oldPassword='synthetic-original',password='synthetic-replacement';
const day=n=>shiftCalendarDays(bakuDate(),n),run=input=>netflixAccountRestock(pool,security,secret,'owner',input);
const add=(email,names)=>saveNetflixRooms(pool,security,secret,'owner',{requestId:id(),email,password:oldPassword,endsOn:day(180),saleMode:'ready',rooms:names.map(name=>({name,pin:'0012'}))});
let fixturePreview,fixtureResult;
try{
 for(const file of ['ready-stock-migration.sql','ready-stock-product-messages-migration.sql','netflix-room-stock.sql','netflix-room-restock.sql','netflix-room-sheets.sql','subscriptions-migration.sql','netflix-room-renewal.sql','netflix-room-legacy.sql','netflix-room-sale.sql'])await db.exec(db.read('mirpanel-admin/community/'+file));
 await pool.query(db.read('supabase/migrations/202611090904_topup_emails.sql'));
 await pool.query(db.read('mirpanel-admin/community/epoint-purchase.sql'));
 catalog.products.push({id:'netflix',title:'Netflix Şəxsi',stockEnabled:true,plans:[{months:1,label:'1 aylıq',price:5.99}]});
 await saveProductMessage(pool,security,catalog,{productId:'netflix',message:'Sintetik təhvil məlumatı'});
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',50000),('b',50000)");
 await add(email,['1','2','3','4','5']);
 const q={productId:'netflix',planIndex:0,quantity:1};
 const fBuy=async (who,item=q)=>shop.checkout(who,who.user.repeat(64),{mode:'wallet',consentAccepted:true,requestId:id(),items:[{...item,termsVersion:item.termsVersion||(await shop.quote(who,[item],who.user.repeat(64))).items[0].termsVersion}]});
 await fBuy(a,{...q,quantity:3});await fBuy(b,{...q,quantity:2});
 const lookup=async(e=email,options={})=>run({action:'preview',email:e,...options});
 const initial=await lookup();assert.equal(initial.rooms.length,5);assert(initial.rooms.every(r=>r.state==='blocked'),JSON.stringify(initial.rooms.map(({number,state,reason})=>[number,state,reason])));
 await add(other,['1']);
 const otherPreview=await lookup(other);assert.equal(otherPreview.rooms.length,1);assert.notEqual(initial.accountId,otherPreview.accountId);
 const splitEmail='split-account@example.test';
 for(const name of ['4','1','5','3','2'])await add(splitEmail,[name]);
 const split=await lookup(splitEmail);
 assert.equal(split.completeNumbers,true);
 assert.equal(new Set(split.rooms.map(r=>r.groupId)).size,5);
 assert.deepEqual(split.rooms.map(r=>r.number).sort(),[1,2,3,4,5]);
 const roomList=await roomStates(pool,{groupId:initial.accountId}),originals=new Map(roomList.map(r=>[r.room_name,r]));
 const renew=async(n,pending=false)=>{
  const room=originals.get(n),who={user:room.user_id},key=who.user.repeat(64);
  const source=(await shop.subscriptions(who)).subscriptions.find(x=>x.id===room.delivery_id);
  assert.ok(source);
  const next=await shop.renewal(who,{action:'existing-quote',sourceId:source.id,productId:'netflix',expiresOn:source.expiresOn,planIndex:0});
  const draft=await shop.saveDraft(who,key,{id:id(),productId:'netflix',planIndex:0,values:{roomName:n,roomCode:'0012'},termsVersion:next.termsVersion,renewalId:source.id,renewalExpiresOn:source.expiresOn,renewalKind:'existing'});
  const item={...q,draftId:draft.draftId,lineId:draft.lineId,termsVersion:draft.termsVersion};
  return pending?shop.checkout(who,key,{mode:'epoint',epointMethod:'card',consentAccepted:true,requestId:id(),expectedTotalCents:599,items:[item]}):fBuy(who,item);
 };
 const renewals=[await renew('2'),await renew('5'),await renew('3',true)];
 await pool.query("update customer_order_deliveries set delivered_at=clock_timestamp()-interval '55 days' where id=any($1::uuid[])",[roomList.filter(r=>r.room_name!=='1').map(r=>r.delivery_id)]);
 const guards=await lookup();assert.equal(guards.rooms.find(r=>r.number===1).state,'blocked');assert.match(guards.rooms.find(r=>r.number===3).reason,/Bank/);
 assert.ok(!guards.rooms.filter(r=>[1,3].includes(r.number)).some(r=>r.state==='ready'||r.state==='release'));
 assert.ok(!guards.rooms.filter(r=>[2,5].includes(r.number)).some(r=>r.state==='ready'||r.state==='release'));
 await pool.query("update customer_order_deliveries set delivered_at=clock_timestamp()-interval '55 days' where id=$1",[originals.get('1').delivery_id]);
 await pool.query("update public.payment_orders set status='rejected' where id=$1",[renewals[2].orderId]);
 for(const o of renewals.slice(0,2))await pool.query(`update public.payment_orders set checkout_snapshot=jsonb_set(jsonb_set(checkout_snapshot,'{items,0,renewalTimingVersion}','1'),'{items,0,renewalDueAt}',to_jsonb($2::text)) where id=$1`,[o.orderId,new Date(Date.now()-86400000).toISOString()]);
 fixturePreview=await lookup(email.toUpperCase());assert.deepEqual(fixturePreview.rooms.map(r=>[r.number,r.state]).sort((a,b)=>a[0]-b[0]),[[1,'release'],[2,'renew'],[3,'release'],[4,'release'],[5,'renew']]);
 const command={action:'confirm',email,accountId:fixturePreview.accountId,revision:fixturePreview.revision,requestId:id(),password,passwordVerified:true,renewalsApplied:true,releaseEmpty:true};
 await assert.rejects(run({...command,renewalsApplied:false}),{status:400});
 const conflict=await pool.connect();
 try{
  await conflict.query('begin');await conflict.query('select pg_advisory_xact_lock(714025001)');
  await conflict.query("update netflix_room_units set availability='review' where id=$1",[originals.get('4').id]);
  const stale=assert.rejects(run(command),{status:409});
  await conflict.query('commit');await stale;
  await conflict.query("update netflix_room_units set availability='available' where id=$1",[originals.get('4').id]);
 }finally{await conflict.query('rollback');conflict.release();}
 const credentials=createAccountOrders({security,store:f.store,resolve:async r=>({userId:r.user,codes:d=>ownerCodes(pool,r.user,d)})});
 const beforeOrderCount=(await pool.query('select count(*)::int n from public.payment_orders')).rows[0].n;
 const beforeLedger=(await pool.query('select count(*)::int n from wallet_ledger')).rows[0].n;
 const [x,y]=await Promise.all([run(command),run(command)]);
 fixtureResult=x;assert.equal(Number(!!x.replayed)+Number(!!y.replayed),1);assert.equal(x.renewed,2);assert.equal(x.sellable,3);
 assert.deepEqual((await roomStates(pool,{groupId:initial.accountId})).filter(r=>r.sellable).map(r=>Number(r.room_name)).sort(),[1,3,4]);
 for(const [i,no] of ['2','5'].entries()){
  const original=originals.get(no);
  const d=(await pool.query('select id from customer_order_deliveries where order_id=$1',[renewals[i].orderId])).rows;
  assert.equal(d.length,1);
  assert.equal((await roomStates(pool,{roomId:original.id}))[0].delivery_id,original.delivery_id);
  const available=await credentials.codes({user:original.user_id},d[0].id);
  assert.equal(available.password,password);assert.equal(available.netflixRoom.code,'0012');
 }
 assert.equal((await credentials.codes({user:originals.get('1').user_id},originals.get('1').delivery_id)).password,undefined);
 assert.equal(security.decryptSecret((await pool.query('select account_cipher from netflix_room_groups where id=$1',[otherPreview.accountId])).rows[0].account_cipher).includes(password),false);
 assert.equal((await pool.query('select count(*)::int n from public.payment_orders')).rows[0].n,beforeOrderCount);
 assert.equal((await pool.query('select count(*)::int n from wallet_ledger')).rows[0].n,beforeLedger);
 await assert.rejects(saveNetflixRoomCards(pool,security,secret,'owner',[{requestId:id(),email,password,name:'Duplicate',pin:'0012'}]),{status:409});
 await pool.query("update customer_order_mail set state='accepted',provider_id='synthetic' where not(order_id=any($1::uuid[]) and delivery_id is not null)",[renewals.slice(0,2).map(o=>o.orderId)]);
 const mails=[];const worker=createCustomerOrderMailer(pool,async(_,message)=>{mails.push(message);return {id:id()};},'https://mirpanel.com');await worker.wake();await worker.wake();
 assert.equal(mails.length,2);assert(mails.every(m=>m.subject.includes('Netflix giriş məlumatlarınız yeniləndi')&&/order=/.test(m.textBody)&&!/0012|synthetic-replacement/.test(m.textBody)));
 console.log('PASS database: two same-room renewals, three releases, active and bank-pending held, account isolation, parallel replay, no extra financial record, exactly two secret-free mail jobs');
}finally{await f.close();}

const dir=process.env.MIRPANEL_VISUAL_DIR;
if(dir){
 await fs.mkdir(dir,{recursive:true});
 const origin='https://netflix-restock.test';
 for(const [engine,width] of [[webkit,390],[chromium,1440]]){
  const browser=await engine.launch(engine===chromium?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{});
  try{
   const page=await browser.newPage({viewport:{width,height:920}});
   await page.route(origin+'/**',async route=>{
    const url=new URL(route.request().url());
    if(url.pathname==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{background:#121416;color:#eee;font:14px system-ui;padding:12px;margin:0}main{max-width:900px;margin:auto}input,select,button{background:#222;color:#eee;border:1px solid #777;border-radius:5px;padding:5px;margin:3px}label{display:block;margin:8px 0}button.primary{background:#ffd300;color:#151515}</style><link rel="stylesheet" href="/ready-stock-admin.css"><main><h1>Netflix Şəxsi · Sınaq məlumatı</h1><section id="row"><label>E-poçt<input type="email" name="email"></label><label>Yeni şifrə<input type="password" name="password"></label><label>Otaq adı<input name="name"></label><label>PIN<input name="pin"></label></section></main><script type="module">import {mountNetflixAccountRestock} from '/netflix-account-restock.js';mountNetflixAccountRestock(document.querySelector('#row'),{send:async input=>input.action==='preview'?${JSON.stringify({...fixturePreview,rooms:fixturePreview.rooms.map(r=>({...r,pin:'••••'}))})}:${JSON.stringify(fixtureResult)}});</script>`});
    return route.fulfill({contentType:url.pathname.endsWith('.css')?'text/css':'text/javascript',body:await fs.readFile('mirpanel-admin/public'+url.pathname)});
   });
   await page.goto(origin);await page.getByRole('textbox',{name:'E-poçt'}).fill(email);await page.getByRole('table').waitFor();
   assert.equal(await page.locator('[data-room-state=renew]').count(),2);
   await page.screenshot({path:path.join(dir,engine.name()+'-before.png'),fullPage:true});
   await page.locator('[name=password]').fill(password);for(const name of [/Yeni şifrənin/,/göstərilən yeniləmələri/i,/Satışa açılacaq/])await page.getByRole('checkbox',{name}).check();
   await page.getByRole('button',{name:'Şifrəni saxla və tətbiq et'}).click();await page.getByRole('heading',{name:'Yekun stok nəticəsi'}).waitFor();
   await page.screenshot({path:path.join(dir,engine.name()+'-after.png'),fullPage:true});
   console.log('PASS',engine.name(),width,'preview, masked PIN evidence, confirmed result');
  }finally{await browser.close();}
 }
}
