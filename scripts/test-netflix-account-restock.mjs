import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {shopFixture} from './shop-test-fixture.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {createAccountOrders} from '../mirpanel-admin/account-orders.mjs';
import {bakuDate,shiftCalendarDays} from '../mirpanel-admin/payment-order-lifecycle.mjs';
import {saveNetflixRooms,saveNetflixRoomCards} from '../mirpanel-admin/community/netflix-room-stock.mjs';
import {netflixSheetStockDate,sheetRooms} from '../mirpanel-admin/community/netflix-restock-history.mjs';
import {netflixAccountRestock} from '../mirpanel-admin/community/netflix-account-restock.mjs';
import {saveProductMessage} from '../mirpanel-admin/community/ready-stock-product-messages.mjs';
import {roomStates} from '../mirpanel-admin/community/netflix-room-state.mjs';
import {assignLegacyRoom} from '../mirpanel-admin/community/netflix-room-legacy.mjs';
import {adminCustomerOrder} from '../mirpanel-admin/community/admin-customer-order.mjs';
import {detachExpiredNetflixRooms,syncRoomSheetBatch} from '../mirpanel-admin/community/netflix-room-sheet-sync.mjs';
import {protectedRoomUpsert,sheetHeaders} from '../mirpanel-admin/community/netflix-room-sheet-client.mjs';
import {ownerCodes, createCustomerOrderMailer} from '../mirpanel-admin/community/order-delivery.mjs';
import {chromium,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';

process.env.MIRPANEL_CART_V2_TEST='1';
Object.assign(process.env,{EPOINT_PUBLIC_KEY:'synthetic',EPOINT_PRIVATE_KEY:'synthetic',EPOINT_PRODUCT_CARD_ENABLED:'true'});
const config={allowLegacyRenewalCheckout:false,epointProductPaymentsEnabled:true,encryptionKey:crypto.randomBytes(32).toString('base64'),tokenSecret:crypto.randomBytes(32).toString('base64')};
const f=await shopFixture({paymentConfig:config}),{pool,shop,id,catalog,db}=f,secret=config.tokenSecret,security=createPaymentSecurity(config),a={user:'a'},b={user:'b'};
const email='five-rooms@example.test',other='other-account@example.test',oldPassword='synthetic-original',password='synthetic-replacement';
const historyEmail='historical-five@example.test';
const day=n=>shiftCalendarDays(bakuDate(),n),run=input=>netflixAccountRestock(pool,security,secret,'owner',input);
const prove=async(call,input)=>({...input,passwordProof:(await call({...input,action:'verifyPassword'})).passwordProof});
const add=(email,names)=>saveNetflixRooms(pool,security,secret,'owner',{requestId:id(),email,password:oldPassword,endsOn:day(180),saleMode:'ready',rooms:names.map(name=>({name,pin:'0012'}))});
let fixturePreview,fixtureResult,datePreview;
assert.equal(netflixSheetStockDate('8 yanvar',bakuDate('2026-12-31T20:00:00Z')),'2027-01-08');
assert.equal(netflixSheetStockDate('8 yanvar','2026-12-09'),'2027-01-08');
assert.equal(netflixSheetStockDate('8 yanvar','2027-01-09'),'2027-01-08');
assert.equal(netflixSheetStockDate('8 yanvar 2026','2026-12-09'),'2026-01-08');
assert.equal(netflixSheetStockDate('31 fevral','2026-12-09'),null);
const sampleEmail='fixture@example.test';
const sheet=sheetRooms(['1 · 7153','2 0012','3 · 3003','4 · 09','5 · 3267'].map(value=>['',value,sampleEmail]),sampleEmail);
assert.deepEqual(sheet.map(r=>[r.name,r.pin,r.issue]),[
 ['1','7153',null],['2','0012',null],['3','3003',null],['4','','PIN 4 rəqəm olmalıdır.'],['5','3267',null]
]);
assert.equal(sheetRooms(['5','3','Müştəri','2','1'].map(n=>['',n+' · 0012',sampleEmail]),sampleEmail)
 .find(r=>r.name==='Müştəri').number,4);
try{
 for(const file of ['ready-stock-migration.sql','ready-stock-product-messages-migration.sql','netflix-room-stock.sql','netflix-room-restock.sql','netflix-room-sheets.sql','subscriptions-migration.sql','netflix-room-renewal.sql','netflix-room-legacy.sql','netflix-room-sale.sql'])await db.exec(db.read('mirpanel-admin/community/'+file));
 await pool.query(db.read('supabase/migrations/202611090904_topup_emails.sql'));
 await pool.query(db.read('mirpanel-admin/community/epoint-purchase.sql'));
 catalog.products.push({id:'netflix',title:'Netflix Şəxsi',stockEnabled:true,plans:[{months:1,label:'1 aylıq',price:5.99}]});
 await saveProductMessage(pool,security,catalog,{productId:'netflix',message:'Sintetik təhvil məlumatı'});
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',50000),('b',50000)");
 await add(email,['1','2','3','4','5']);
 const q={productId:'netflix',planIndex:0,quantity:1};
 const fBuy=async (who,item=q,key=who.user.repeat(64))=>shop.checkout(who,key,{mode:'wallet',consentAccepted:true,requestId:id(),items:[{...item,termsVersion:item.termsVersion||(await shop.quote(who,[item],key)).items[0].termsVersion}]});
 await fBuy(a,{...q,quantity:3});await fBuy(b,{...q,quantity:2});
 const lookup=async(e=email,options={})=>run({action:'preview',email:e,...options});
 const emptyEmail='empty-five@example.test';
 const emptySheet=[5,3,1,2,4].map((n,i)=>[i%2?'0':'',n+' 0012',emptyEmail,i?'':oldPassword,
  bakuDate().startsWith('2026-12')?'8 yanvar':day(30),'']);
 const emptyEnd=bakuDate().startsWith('2026-12')?'2027-01-08':day(30);
 const emptyRun=data=>netflixAccountRestock(pool,security,secret,'owner',{email:emptyEmail,...data},async()=>emptySheet);
 const emptyPreview=datePreview=await emptyRun({action:'preview'});
 assert.equal(emptyPreview.password,oldPassword);
 assert.equal(emptyPreview.accountEndsOn,emptyEnd);
 assert.equal(emptyPreview.stockEndsOn,emptyEnd);
 assert.equal(emptyPreview.stockDateSource,'sheet');
 assert.equal(emptyPreview.completeNumbers,true);
 assert.deepEqual(emptyPreview.rooms.map(r=>r.number).sort(),[1,2,3,4,5]);
 assert(emptyPreview.rooms.every(r=>r.state==='ready'&&r.customer===null&&r.renewal===null));
 const emptyCommand=await prove(emptyRun,{action:'confirm',accountId:emptyPreview.accountId,revision:emptyPreview.revision,requestId:id(),password,passwordVerified:true,stockEndsOn:emptyEnd});
 await assert.rejects(emptyRun({...emptyCommand,passwordProof:null}),{status:400});
 await assert.rejects(emptyRun({...emptyCommand,password:'changed-after-verification'}),{status:400});
 const emptyResult=await emptyRun(emptyCommand);
 assert.equal(emptyResult.sellable,5);assert.equal(emptyResult.renewed,0);assert.equal((await emptyRun(emptyCommand)).replayed,true);
 const savedRooms=await roomStates(pool,{groupId:emptyPreview.accountId});
 assert.equal(savedRooms.length,5);
 assert(savedRooms.every(r=>r.stock_end===emptyEnd&&r.group_end===emptyEnd));
 const manualDatePreview=await emptyRun({action:'preview',stockEndsOn:day(42)});
 await emptyRun(await prove(emptyRun,{...emptyCommand,revision:manualDatePreview.revision,requestId:id(),stockEndsOn:day(42)}));
 const reopened=await emptyRun({action:'preview'});
 assert.equal(reopened.stockEndsOn,day(42));assert.equal(reopened.stockDateSource,'manual');
 assert.equal(reopened.password,password); // The sheet still contains the old synthetic value.
 assert((await roomStates(pool,{groupId:emptyPreview.accountId})).every(r=>r.stock_end===day(42)&&r.group_end===day(42)&&r.period===null));
 const dateConflict=await netflixAccountRestock(pool,security,secret,'owner',{action:'preview',email:emptyEmail},async()=>emptySheet.map((row,i)=>i?[...row]:row.map((v,j)=>j===4?day(55):v)));
 assert.match(dateConflict.stockDateIssue,/fərqli bitmə tarixləri/);
 assert(dateConflict.rooms.every(r=>r.state!=='ready'));
 const undatedEmail='undated-five@example.test';
 const undated=await netflixAccountRestock(pool,security,secret,'owner',{action:'preview',email:undatedEmail},async()=>emptySheet.map(row=>row.map((v,j)=>j===2?undatedEmail:j===4?'':v)));
 assert.equal(undated.stockDateSource,'suggested');assert.equal(undated.stockEndsOn,day(30));
 const expiredEmail='expired-sheet-five@example.test',expiredDate=day(-40);
 const expiredSheet=emptySheet.map(row=>row.map((v,j)=>j===2?expiredEmail:j===4?expiredDate:v));
 const expiredRun=input=>netflixAccountRestock(pool,security,secret,'owner',input,async()=>expiredSheet);
 const expiredPreview=await expiredRun({action:'preview',email:expiredEmail});
 assert.equal(expiredPreview.stockEndsOn,day(30));
 assert.equal(expiredPreview.stockDateIssue,null);
 assert(expiredPreview.rooms.every(r=>r.state==='ready'&&r.customer===null));
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{
  const origin='https://netflix-restock-buttons.test',page=await browser.newPage();
  await page.route(origin+'/**',async route=>{
   const path=new URL(route.request().url()).pathname;
   if(path==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:`<meta charset="utf-8"><section id="card"><label>E-poçt<input name="email" type="email"></label><label>Şifrə<input name="password"></label><label>Ad<input name="name"></label><label>PIN<input name="pin"></label></section><button id="save">Hesabları və təhvil ayarını saxla</button><section id="stock" aria-label="Satışa hazır stok"></section><script type="module">
    import {mountNetflixAccountRestock} from '/netflix-account-restock.js';
    const card=document.querySelector('#card');
    mountNetflixAccountRestock(card,{send:async input=>{const r=await fetch('/restock',{method:'POST',body:JSON.stringify(input)});const data=await r.json();if(!r.ok)throw Error(data.error);return data;},afterSave:async()=>{const {rooms}=await (await fetch('/stock')).json();document.querySelector('#stock').textContent=rooms.map(r=>'Otaq '+r.room_key).join(' · ');}});
    document.querySelector('#save').onclick=()=>card.saveNetflixAccount();
    </script>`});
   if(path==='/netflix-account-restock.js')return route.fulfill({contentType:'text/javascript',body:await fs.readFile('mirpanel-admin/public/netflix-account-restock.js')});
   if(path==='/stock'){
    const {rows}=await pool.query('select room_key from netflix_room_sellable where group_id=$1 order by room_key',[expiredPreview.accountId]);
    return route.fulfill({json:{rooms:rows}});
   }
   if(path==='/restock'){
    try{return route.fulfill({json:await expiredRun(route.request().postDataJSON())});}
    catch(error){return route.fulfill({status:error.status||500,json:{error:error.message}});}
   }
   return route.abort();
  });
  await page.goto(origin);
  await page.getByLabel('E-poçt',{exact:true}).fill(expiredEmail);
  const expiry=page.getByLabel('Yeni stok tarixi',{exact:true});await expiry.waitFor();
  assert.equal(await expiry.inputValue(),day(30));
  assert.equal(await page.getByLabel('Şifrə',{exact:true}).inputValue(),oldPassword);
  assert.equal(await page.locator('[data-room-state=ready]').count(),5);
  await page.getByRole('button',{name:'Təsdiq et',exact:true}).click();
  await page.getByText('Təsdiqləndi',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Hesabları və təhvil ayarını saxla',exact:true}).click();
  await page.getByText(/5 otaq satışa hazırdır/).waitFor();
  await page.getByLabel('Satışa hazır stok').getByText('Otaq 1 · Otaq 2 · Otaq 3 · Otaq 4 · Otaq 5',{exact:true}).waitFor();
  assert((await roomStates(pool,{groupId:expiredPreview.accountId})).every(r=>r.sellable&&r.stock_end===day(30)));
  assert(expiredSheet.every(r=>r[4]===expiredDate));
  console.log('PASS live-code browser buttons: expired Sheet date replaced by a 30-day suggestion; five unassigned rooms persisted and appeared in sellable stock');
 }finally{await browser.close();}
 const newAccount=await lookup('not-in-sheets@example.test');
 assert.equal(newAccount.found,false);assert.equal(newAccount.stockEndsOn,day(30));
 console.log('PASS Sheets date, five room persistence, explicit date, conflict, 30-day suggestion and Baku year boundary');
 console.log('PASS five ownerless Sheet rooms: stable numbering, five sellable, zero deliveries and replay safe');
 await pool.query("update netflix_room_units set availability='review' where group_id=$1",[emptyPreview.accountId]);
 const initial=await lookup();assert.equal(initial.rooms.length,5);assert.equal(initial.password,oldPassword);assert(initial.rooms.every(r=>r.state==='blocked'),JSON.stringify(initial.rooms.map(({number,state,reason})=>[number,state,reason])));
 await add(other,['1']);
 const otherPreview=await lookup(other);assert.equal(otherPreview.rooms.length,1);assert.notEqual(initial.accountId,otherPreview.accountId);
 const splitEmail='split-account@example.test';
 for(const name of ['4','1','5','3','2'])await add(splitEmail,[name]);
 const split=await lookup(splitEmail);
 assert.equal(split.completeNumbers,true);
 assert.equal(new Set(split.rooms.map(r=>r.groupId)).size,5);
 assert.deepEqual(split.rooms.map(r=>r.number).sort(),[1,2,3,4,5]);
 const roomList=await roomStates(pool,{groupId:initial.accountId}),originals=new Map(roomList.map(r=>[r.room_name,r]));
 const renew=async(n,pending=false,changed=null,room=originals.get(n))=>{
  const who={user:room.user_id},key=who.user.repeat(64);
  const source=(await shop.subscriptions(who)).subscriptions.find(x=>x.id===room.delivery_id);
  assert.ok(source);
  const next=await shop.renewal(who,{action:'existing-quote',sourceId:source.id,productId:'netflix',expiresOn:source.expiresOn,planIndex:0});
  const draft=await shop.saveDraft(who,key,{id:id(),productId:'netflix',planIndex:0,values:changed||{roomName:n,roomCode:'0012'},termsVersion:next.termsVersion,renewalId:source.id,renewalExpiresOn:source.expiresOn,renewalKind:'existing'});
  const item={...q,draftId:draft.draftId,lineId:draft.lineId,termsVersion:draft.termsVersion};
  return pending?shop.checkout(who,key,{mode:'epoint',epointMethod:'card',consentAccepted:true,requestId:id(),expectedTotalCents:599,items:[item]}):fBuy(who,item);
 };
 const renewals=[await renew('2',false,{roomName:'Yeni profil',roomCode:'0412'}),await renew('5'),await renew('3',true)];
 await pool.query("update customer_order_deliveries set delivered_at=clock_timestamp()-interval '55 days' where id=any($1::uuid[])",[roomList.filter(r=>r.room_name!=='1').map(r=>r.delivery_id)]);
 const guards=await lookup();assert.equal(guards.rooms.find(r=>r.number===1).displayState,'sold');assert.equal(guards.rooms.find(r=>r.number===3).displayState,'pending');
 assert.deepEqual(guards.rooms.filter(r=>r.state==='renew').map(r=>r.number),[2,5]);assert.equal(guards.rooms.find(r=>r.number===1).state,'blocked');assert.match(guards.rooms.find(r=>r.number===3).reason,/Bank/);
 assert.deepEqual(guards.rooms.filter(r=>r.state==='renew').map(r=>[r.name,r.pin]),[['Yeni profil','0412'],['5','0012']]);
 assert.ok(!guards.rooms.filter(r=>[1,3].includes(r.number)).some(r=>r.state==='ready'||r.state==='release'));
 assert.ok(!guards.rooms.filter(r=>[2,5].includes(r.number)).some(r=>r.state==='ready'||r.state==='release'));

 const pendingStatus=(await pool.query('select status from payment_orders where id=$1',[renewals[2].orderId])).rows[0].status;
 await pool.query("update public.payment_orders set status='rejected' where id=$1",[renewals[2].orderId]);
 fixturePreview=await lookup(email.toUpperCase());assert.deepEqual(fixturePreview.rooms.map(r=>[r.number,r.state]).sort((a,b)=>a[0]-b[0]),[[1,'blocked'],[2,'renew'],[3,'release'],[4,'release'],[5,'renew']]);
 const command=await prove(run,{action:'confirm',email,accountId:fixturePreview.accountId,revision:fixturePreview.revision,requestId:id(),password,passwordVerified:true,renewalsApplied:true,releaseEmpty:true});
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
 fixtureResult=x;assert.equal(Number(!!x.replayed)+Number(!!y.replayed),1);assert.equal(x.renewed,2);assert.equal(x.sellable,2);
 const updated=await lookup();
 for(const number of [2,5])assert.equal(updated.rooms.find(r=>r.number===number).displayState,'renewed');
 assert.deepEqual((await roomStates(pool,{groupId:initial.accountId})).filter(r=>r.sellable).map(r=>Number(r.room_name)).sort(),[3,4]);
 for(const [i,no] of ['2','5'].entries()){
  const original=originals.get(no);
  const d=(await pool.query('select id from customer_order_deliveries where order_id=$1',[renewals[i].orderId])).rows;
  assert.equal(d.length,1);
  assert.equal((await roomStates(pool,{roomId:original.id}))[0].delivery_id,original.delivery_id);
  const available=await credentials.codes({user:original.user_id},d[0].id);
  assert.equal(available.password,password);assert.equal(available.netflixRoom.code,i?'0012':'0412');
  assert.equal(available.netflixRoom.name,i?'5':'Yeni profil');
 }
 assert.equal((await credentials.codes({user:originals.get('1').user_id},originals.get('1').delivery_id)).password,password);
 assert.equal(security.decryptSecret((await pool.query('select account_cipher from netflix_room_groups where id=$1',[otherPreview.accountId])).rows[0].account_cipher).includes(password),false);
 assert.equal((await pool.query('select count(*)::int n from public.payment_orders')).rows[0].n,beforeOrderCount);
 assert.equal((await pool.query('select count(*)::int n from wallet_ledger')).rows[0].n,beforeLedger);
 assert.equal((await saveNetflixRoomCards(pool,security,secret,'owner',[{requestId:id(),email,password,name:'Yeni profil',pin:'0012'}])).blocked.length,1);
 const freshCard={requestId:id(),email:'new-stock@example.test',password:'Example.password!#',name:'Yeni otaq',pin:'0012'};
 assert.deepEqual(await lookup(freshCard.email),{found:false,stockEndsOn:day(30),stockDateSource:'suggested'});
 assert.equal((await saveNetflixRoomCards(pool,security,secret,'owner',[freshCard])).added,1);
 const freshRoom=(await roomStates(pool,{groupId:freshCard.requestId}))[0];
 assert.equal(freshRoom.delivery_id,null);
 assert.equal(JSON.parse(security.decryptSecret(freshRoom.pin_cipher)).pin,'0012');
 const savedAccount=await pool.query('select account_cipher from netflix_room_groups where id=$1',[freshCard.requestId]);
 assert.equal(JSON.parse(security.decryptSecret(savedAccount.rows[0].account_cipher)).password,freshCard.password);
 await pool.query("update customer_order_mail set state='accepted',provider_id='synthetic' where not(order_id=any($1::uuid[]) and delivery_id is not null)",[renewals.slice(0,2).map(o=>o.orderId)]);
 const mails=[];const worker=createCustomerOrderMailer(pool,async(_,message)=>{mails.push(message);return {id:id()};},'https://mirpanel.com');await worker.wake();await worker.wake();
 assert.equal(mails.length,2);assert(mails.every(m=>m.subject.includes('Netflix giriş məlumatlarınız yeniləndi')&&/order=/.test(m.textBody)&&!/0012|synthetic-replacement/.test(m.textBody)));
 const sheetUpdate=protectedRoomUpsert([sheetHeaders,['341','2 · 0012',email,'','', '✓ Satılıb']],
  ['341','Yeni profil · 0412',email,password,day(90),'✅ Satılıb',originals.get('2').id,initial.accountId],
  {previousIdentity:{roomName:'2',roomCode:'0012',memberNumber:'341'}});
 assert.equal(sheetUpdate.rowIndex,1);assert.equal(sheetUpdate.values[1],'Yeni profil · 0412');assert.match(sheetUpdate.values[5],/✅ Satılıb/);
 console.log('PASS database: two same-room renewals, active owner receives new credential, two releases, bank-pending held, account isolation, parallel replay, no extra financial record, exactly two secret-free mail jobs');

 // Reproduce an older delivery that exists in customer orders and Sheets
 // but was never represented in the managed room tables.
 await pool.query("update netflix_room_units set availability='review' where delivery_id is null");
 const historicNames=['Arzu','Bahar','Cavid','Deniz','Emin'];
 const created=await add(historyEmail,[...historicNames].reverse());
 const historicGroup=created.netflixBatch.groupIds[0];
 await pool.query(`insert into "user"(id,name,email,"emailVerified") values ('c','Sınaq 1138','c@example.test',true),('d','Sınaq 1175','d@example.test',true)`);
 await pool.query("insert into wallet_accounts(user_id,cents) values ('c',50000),('d',50000)");
 const historyPurchases=[await fBuy({user:'c'},{...q,quantity:3}),await fBuy({user:'d'},{...q,quantity:2})];
 const legacyRooms=await roomStates(pool,{groupId:historicGroup});
 assert.equal(legacyRooms.filter(r=>r.delivery_id).length,5,JSON.stringify({stock:legacyRooms.map(r=>[r.room_name,r.state]),purchases:historyPurchases.map(r=>[r.orderId,r.status,r.orderCode])}));
 await pool.query("update community_member_numbers set member_number=case user_id when 'c' then 1138 else 1175 end where user_id in ('c','d')");
 for(const room of legacyRooms)originals.set(room.room_name,room);
 const legacyRenewals=[await renew('Cavid'),await renew('Deniz'),await renew('Emin',true)];
 for(const o of legacyRenewals)await pool.query("update public.payment_orders set checkout_snapshot=checkout_snapshot #- '{items,0,renewalRoomId}' where id=$1",[o.orderId]);
 for(const o of legacyRenewals.slice(0,2))await pool.query(`update public.payment_orders set checkout_snapshot=jsonb_set(jsonb_set(checkout_snapshot,'{items,0,renewalTimingVersion}','1'),'{items,0,renewalDueAt}',to_jsonb($2::text)) where id=$1`,[o.orderId,new Date(Date.now()-86400000).toISOString()]);
 await pool.query('delete from netflix_room_units where group_id=$1',[historicGroup]);
 await pool.query('delete from netflix_room_groups where id=$1',[historicGroup]);
 const sheetRows=historicNames.map(name=>[originals.get(name).user_id==='c'?'1138':'1175',name+' 0012',historyEmail.toUpperCase()]);
 const useHistory=(input,rows=sheetRows)=>netflixAccountRestock(pool,security,secret,'owner',{email:historyEmail,...input},async()=>rows);
 const previewHistory=rows=>useHistory({action:'preview',stockEndsOn:day(30)},rows);
 const incomplete=sheetRows.map((row,i)=>i===0?['','Mövcud otaq · 0012',row[2]]:i===1?[row[0],' · 0012',row[2]]:i===2?[row[0],'Otaq · 123',row[2]]:row);
 const review=await previewHistory(incomplete);
 assert.equal(review.found,true);
 assert.deepEqual(review.rooms.slice(0,3).map(r=>[r.name,r.pin]),[['Mövcud otaq','0012'],['','0012'],['Otaq','']]);
 assert.match(review.rooms.slice(0,3).map(r=>r.reason).join(' '),/Boş otaq.*Otaq adı tapılmadı.*PIN 4 rəqəm olmalıdır/);
 const activeHistory=await previewHistory();
 await assert.rejects(useHistory({action:'confirm',accountId:activeHistory.accountId,requestId:id(),revision:activeHistory.revision,password,passwordVerified:true},incomplete),{status:409});
 assert.equal(activeHistory.historical,true);assert.equal(activeHistory.password,oldPassword);
 assert.match(activeHistory.rooms.find(r=>r.number===1).reason,/ödənilmiş müddəti davam edir/);
 assert.match(activeHistory.rooms.find(r=>r.number===5).reason,/Bank/);
 const shuffled=await previewHistory([sheetRows[3],sheetRows[4],sheetRows[2],sheetRows[0],sheetRows[1]]);
 assert.deepEqual(shuffled.rooms.filter(r=>r.state==='renew').map(r=>[r.number,r.customer.number,r.name]),[[1,'1175','Deniz'],[3,'1138','Cavid']]);
 const inconsistent=sheetRows.map((row,i)=>i===2?['1175',row[1],row[2]]:row);
 assert.match((await previewHistory(inconsistent)).rooms.find(r=>r.number===3).reason,/əlaqəsi təsdiqlənmədi/);
 // One renewal points to a completed legacy order with no delivery row at all.
 const legacyOriginal=id(),legacyReservation=id(),oldCode='99881';
 const originalEnd=(await pool.query('select base_expires_on::text expires from subscription_renewals where order_id=$1',[legacyRenewals[1].orderId])).rows[0].expires;
 await pool.query(`insert into public.payment_reservations(id,method_id,product_id,plan_id,amount,idempotency_key,expires_at)
  values($1,$2,'ordinary','one',5.99,$3,clock_timestamp()+interval '10 minutes')`,[legacyReservation,f.method,id()]);
 await pool.query(`insert into public.payment_orders(id,order_code,product_id,product_title,plan_name,quantity,amount,currency,status,payment_source,payment_confirmed,checkout_snapshot,receipt_bucket,receipt_path,receipt_mime,receipt_size,receipt_sha256,reservation_id,method_id,plan_id,consent_accepted,service_expires_on,completed_at)
  values($1,$2,'netflix','Netflix Şəxsi','1 aylıq',1,5.99,'AZN','approved','card',true,'{}','synthetic','legacy-fixture','image/png',3,$3,$4,$5,'one',true,$6,now())`,[legacyOriginal,oldCode,'a'.repeat(64),legacyReservation,f.method,originalEnd]);
 await pool.query("insert into community_order_owners(order_id,user_id) values($1,'d')",[legacyOriginal]);
 await pool.query('update subscription_renewals set source_id=$2 where order_id=$1',[legacyRenewals[1].orderId,legacyOriginal]);
 await pool.query(`update public.payment_orders set checkout_snapshot=jsonb_set(checkout_snapshot,'{items,0}',(checkout_snapshot->'items'->0)||$2::jsonb) where id=$1`,
  [legacyRenewals[1].orderId,{renewalSourceId:legacyOriginal,renewalOrderCode:oldCode,renewalSourceLine:1,renewalSourceUnit:1}]);
 // Remove the alternative saved room match; keep the delivery itself intact.
 const former=originals.get('Deniz');
 await pool.query('update customer_order_deliveries set message_cipher=$2 where id=$1',[former.delivery_id,security.encryptSecret(JSON.stringify({id:former.delivery_id,order:former.order_id,line:former.line_index,message:'Old external fulfillment marker'}))]);
 // Test an old manual delivery whose structured credentials are in labeled lines.
 const manual=originals.get('Cavid'),manualSaved=JSON.parse(security.decryptSecret(manual.message_cipher));
 await pool.query('update customer_order_deliveries set message_cipher=$2 where id=$1',[manual.delivery_id,security.encryptSecret(JSON.stringify({id:manualSaved.id,order:manualSaved.order,line:manualSaved.line,message:'E-poçt: '+historyEmail+'\nOtağın adı: Cavid\nPIN: 0012'}))]);
 await pool.query("update customer_order_deliveries set delivered_at=clock_timestamp()-interval '55 days' where id=any($1::uuid[])",[legacyRooms.map(r=>r.delivery_id)]);
 await pool.query("update public.payment_orders set status='rejected' where id=$1",[legacyRenewals[2].orderId]);
 const mixed=sheetRows.map((row,i)=>i===1?['999999',row[1],row[2]]:row);
 fixturePreview=await previewHistory(mixed);
 assert.deepEqual(fixturePreview.rooms.map(r=>[r.number,r.state]),[[1,'release'],[2,'blocked'],[3,'renew'],[4,'renew'],[5,'release']]);
 assert.deepEqual(fixturePreview.rooms.filter(r=>r.state==='renew').map(r=>[r.number,r.customer.number,r.pin]),[[3,'1138','0012'],[4,'1175','0012']]);
 const historyCommand=await prove(input=>useHistory(input,mixed),{...command,email:historyEmail,accountId:fixturePreview.accountId,revision:fixturePreview.revision,requestId:id(),stockEndsOn:day(30),
  rooms:{[fixturePreview.rooms[4].id]:{name:'Yeni otaq',pin:'0408'}}});
 await assert.rejects(useHistory(historyCommand,inconsistent),{status:409});
 const double=await Promise.all([useHistory(historyCommand,mixed),useHistory(historyCommand,mixed)]);
 fixtureResult=double.find(r=>!r.replayed);
 assert.equal(double.filter(r=>r.replayed).length,1);
 assert.deepEqual(fixtureResult.rooms.map(r=>[r.number,r.state]),[[1,'ready'],[2,'blocked'],[3,'renewed'],[4,'renewed'],[5,'ready']]);
 const imported=await roomStates(pool,{groupId:fixturePreview.accountId});
 assert.equal(imported.filter(r=>r.sellable).length,2);
 assert.equal(JSON.parse(security.decryptSecret(imported.find(r=>r.room_name==='Yeni otaq').pin_cipher)).pin,'0408');
 for(const [i,name] of ['Cavid','Deniz'].entries()){
  const room=originals.get(name);
  const rows=(await pool.query('select id from customer_order_deliveries where order_id=$1',[legacyRenewals[i].orderId])).rows;
  assert.equal(rows.length,1);
  assert.equal(imported.find(r=>r.room_name===name).delivery_id,i?rows[0].id:room.delivery_id);
  const owned=await credentials.codes({user:room.user_id},rows[0].id);
  assert.equal(owned.password,password);
  assert.equal(owned.netflixRoom.name,name);
  await assert.rejects(credentials.codes({user:room.user_id==='c'?'d':'c'},rows[0].id),{status:404});
 }
 assert.equal((await pool.query('select 1 from customer_order_deliveries where order_id=$1',[legacyOriginal])).rowCount,0);
 assert.equal((await pool.query('select count(*)::int n from customer_order_mail where order_id=any($1::uuid[]) and delivery_id is not null',[legacyRenewals.slice(0,2).map(r=>r.orderId)])).rows[0].n,2);
 const expiring=originals.get('1');
 await pool.query("update customer_order_deliveries set delivered_at=clock_timestamp()-interval '55 days' where id=$1",[expiring.delivery_id]);
 // A historical order can still contain the only durable renewal reference.
 const oldSnapshot=(await pool.query('select checkout_snapshot from payment_orders where id=$1',[renewals[2].orderId])).rows[0].checkout_snapshot;
 await pool.query('update payment_orders set status=$3,checkout_snapshot=$2 where id=$1',
  [renewals[2].orderId,{items:[{productId:'netflix',renewalKind:'existing',renewalSourceId:expiring.delivery_id}]},pendingStatus]);
 await detachExpiredNetflixRooms(pool);
 assert.equal((await roomStates(pool,{roomId:expiring.id}))[0].delivery_id,expiring.delivery_id);
 await pool.query("update payment_orders set status='rejected',checkout_snapshot=$2 where id=$1",[renewals[2].orderId,oldSnapshot]);
 await pool.query("update payment_orders set checkout_snapshot=jsonb_set(checkout_snapshot,'{items,0,renewalRoomId}',to_jsonb($2::text)) where id=$1",
  [renewals[0].orderId,expiring.id]);
 await detachExpiredNetflixRooms(pool);
 assert.equal((await roomStates(pool,{roomId:expiring.id}))[0].delivery_id,expiring.delivery_id);
 await pool.query("update payment_orders set checkout_snapshot=jsonb_set(checkout_snapshot,'{items,0,renewalRoomId}',to_jsonb($2::text)) where id=$1",
  [renewals[0].orderId,originals.get('2').id]);
 assert.ok(await detachExpiredNetflixRooms(pool)>0);
 const [detached]=await roomStates(pool,{roomId:expiring.id});
 assert.equal(detached.delivery_id,null);assert.equal(detached.sellable,false);
 assert.equal((await pool.query('select 1 from customer_order_deliveries where id=$1',[expiring.delivery_id])).rowCount,1);
 assert.equal((await pool.query("select 1 from netflix_room_assignment_history where room_id=$1 and actor='system:expired-netflix'",[expiring.id])).rowCount,1);
 await detachExpiredNetflixRooms(pool);
 assert.equal((await pool.query("select 1 from netflix_room_assignment_history where room_id=$1 and actor='system:expired-netflix'",[expiring.id])).rowCount,1);
 const releaseEvent=(await pool.query("select id from netflix_room_assignment_history where room_id=$1 and actor='system:expired-netflix'",[expiring.id])).rows[0].id;
 const cleanup={roomId:expiring.id,eventId:releaseEvent,previousMember:expiring.member_number,expiryCleanup:true,previousRoom:{email,roomName:'1',roomCode:'0012'}};
 const target=['','1 · 0012',email,password,day(30),'',expiring.id,expiring.group_id];
 const oldRow=[expiring.member_number,'1 · 0012',email,'synthetic-sheet-password','9 dekabr','✓ Satılıb',expiring.id,expiring.group_id];
 assert.deepEqual(protectedRoomUpsert([sheetHeaders,oldRow],target,{release:cleanup}),
  {rowIndex:1,values:['',...oldRow.slice(1,5),''],released:true});
 assert.throws(()=>protectedRoomUpsert([sheetHeaders],target,{release:cleanup}),/ROOM_SHEET_MISSING/);
 assert.throws(()=>protectedRoomUpsert([sheetHeaders,['99999',...oldRow.slice(1)]],target,{release:cleanup}),/ROOM_SHEET_OWNER_CONFLICT/);
 console.log('PASS expiry: historical pending and paid renewal references protected; terminal attempt cleared once without opening stock');
 const release=(await lookup()).rooms.find(r=>r.id===expiring.id);
 assert.equal(release.state,'release');
 console.log('PASS Sheets history: labeled manual delivery and completed order without a delivery; two renewed, one mismatched room held, no duplicate delivery or notification');
 const failingOrder=await renew('2',false,{roomName:'4',roomCode:'0012'});
 const failurePlan=await lookup();
 const failedCommand=await prove(run,{...command,revision:failurePlan.revision,requestId:id(),releaseEmpty:false});
 const failedResult=await run(failedCommand);
 assert.match(failedResult.rooms.find(r=>r.number===2).reason,/başqa otağa aiddir/);
 assert.equal((await roomStates(pool,{roomId:originals.get('2').id}))[0].sellable,false);
 assert.equal((await pool.query('select count(*)::int n from customer_order_deliveries where order_id=$1',[failingOrder.orderId])).rows[0].n,0);
 const fixedCipher=security.encryptSecret(JSON.stringify({roomName:'Yeni profil',roomCode:'0412'}));
 await pool.query("update public.payment_orders set checkout_snapshot=jsonb_set(checkout_snapshot,'{items,0,detailsCipher}',to_jsonb($2::text)) where id=$1",[failingOrder.orderId,fixedCipher]);
 const retryPlan=await lookup();
 const retryCommand=await prove(run,{...failedCommand,revision:retryPlan.revision,requestId:id()});
 assert.equal((await run(retryCommand)).renewed,1);
 assert.equal((await run(retryCommand)).replayed,true);
 assert.equal((await pool.query('select count(*)::int n from customer_order_deliveries where order_id=$1',[failingOrder.orderId])).rows[0].n,1);
 assert.equal((await roomStates(pool,{roomId:originals.get('2').id}))[0].sellable,false);
 console.log('PASS failed renewal room withheld, retry completed once, and ready rooms remained independent');
 const replacementEmail='replaced-five@example.test';
 await pool.query("update netflix_room_units set availability='review' where delivery_id is null and legacy_assignment_id is null");
 await add(replacementEmail,['1','2','3','4','5']);
 const replacementAccount=await lookup(replacementEmail);
 const replacementGroup=await roomStates(pool,{groupId:replacementAccount.accountId});
 await pool.query("update netflix_room_units set availability='review' where group_id=$1 and room_name<>'4'",[replacementAccount.accountId]);
 await fBuy(a);
 const kept=(await roomStates(pool,{groupId:replacementAccount.accountId})).find(r=>r.delivery_id);
 assert.equal(kept.room_name,'4');
 const onlyRenewal=await renew('4',false,null,kept);
 await pool.query("update customer_order_deliveries set delivered_at=clock_timestamp()-interval '55 days' where id=$1",[kept.delivery_id]);
 const replacedSheet=replacementGroup.map(r=>[r.id===kept.id?kept.member_number:'',r.room_name+' · '+(r.id===kept.id?'0012':'0999'),replacementEmail,password,day(30),'']);
 const replacementRun=input=>netflixAccountRestock(pool,security,secret,'owner',{email:replacementEmail,...input},async()=>replacedSheet);
 const replacementPreview=await replacementRun({action:'preview'});
 assert.equal(replacementPreview.password,password);
 assert.deepEqual(replacementPreview.rooms.map(r=>[r.number,r.state]),[[1,'ready'],[2,'ready'],[3,'ready'],[4,'renew'],[5,'ready']]);
 assert(replacementPreview.rooms.filter(r=>r.number!==4).every(r=>r.pin==='0999'));
 const replacementCommand=await prove(replacementRun,{action:'confirm',accountId:replacementPreview.accountId,revision:replacementPreview.revision,requestId:id(),password,passwordVerified:true,renewalsApplied:true,releaseEmpty:true});
 const replacementResult=await replacementRun(replacementCommand);
 assert.equal(replacementResult.renewed,1);assert.equal(replacementResult.sellable,4);
 assert.equal((await replacementRun(replacementCommand)).replayed,true);
 assert.deepEqual((await roomStates(pool,{groupId:replacementAccount.accountId})).filter(r=>r.sellable).map(r=>r.room_name),['1','2','3','5']);
 assert.equal((await pool.query('select count(*)::int n from customer_order_deliveries where order_id=$1',[onlyRenewal.orderId])).rows[0].n,1);
 const sold=await fBuy(b);
 const assigned=(await roomStates(pool,{groupId:replacementAccount.accountId})).find(r=>r.user_id==='b');
 assert(assigned&&assigned.room_name!=='4');
 assert.equal((await pool.query('select count(*)::int n from customer_order_deliveries where order_id=$1',[sold.orderId])).rows[0].n,1);
 console.log('PASS replaced Sheet rooms: four cleared slots refreshed, room 4 delivered once, and next buyer obtained a different slot');
 const paidEnd=day(90),beforeRotation=(await pool.query('select count(*)::int n from payment_orders')).rows[0].n;
 await pool.query('update payment_orders set service_expires_on=$2 where id=$1',[sold.orderId,paidEnd]);
 const beforeLink=(await pool.query('select count(*)::int n from netflix_room_legacy')).rows[0].n;
 await pool.query('update netflix_room_units set delivery_id=null,availability=$2 where id=$1',[assigned.id,'review']);
 const savedLink={action:'confirm',id:assigned.id,userId:'b',paidUntil:paidEnd};
 const linked=await assignLegacyRoom(pool,security,catalog,savedLink);
 assert.equal(linked.orderCode,String(sold.orderCode));
 assert.deepEqual(await assignLegacyRoom(pool,security,catalog,savedLink),linked);
 assert.equal((await pool.query('select count(*)::int n from netflix_room_legacy')).rows[0].n,beforeLink);
 assert.equal((await adminCustomerOrder(pool,security,'b',sold.orderId)).expiresOn,paidEnd);
 const currentSubscription=async()=>(await shop.subscriptions(b)).subscriptions.find(s=>s.id===assigned.delivery_id);
 assert.equal((await currentSubscription()).expiresOn,paidEnd);
 const change=async(nextPassword)=>{
  const p=await lookup(replacementEmail,{stockEndsOn:day(120)});
  const cmd=await prove(run,{action:'confirm',email:replacementEmail,accountId:p.accountId,revision:p.revision,requestId:id(),
   password:nextPassword,passwordVerified:true,stockEndsOn:day(120)});
  await run(cmd);assert.equal((await run(cmd)).replayed,true);
  return cmd.requestId;
 };
 for(const p of ['synthetic-month-one','synthetic-month-two']){
  const event=await change(p);
  const v=await credentials.codes(b,assigned.delivery_id);
  assert.equal(v.password,p);assert.equal(v.netflixRoom.name,assigned.room_name);assert.equal(v.netflixRoom.code,'0999');
  const admin=await adminCustomerOrder(pool,security,'b',sold.orderId);
  assert.equal(admin.deliveries[0].fields.find(f=>f.label==='Şifrə').value,p);
  assert.equal((await currentSubscription()).expiresOn,paidEnd);
  assert.equal((await pool.query("select count(*)::int n from customer_order_mail where order_id=$1 and event_key like $2",[sold.orderId,'netflix-password:'+event+':%'])).rows[0].n,1);
 }
 const sheetOutput=new Map();let page=null;
 for(let i=0;i<10;i++){
  page=await syncRoomSheetBatch(pool,security,'synthetic-paid-end',{open:async()=>({upsert:async row=>sheetOutput.set(row[6],row)})},page);
  if(!page)break;
 }
 assert(sheetOutput.get(assigned.id)?.[5]?.includes('Ödənilmiş müddətin sonu:'));
 assert(sheetOutput.get(assigned.id)?.[5]?.endsWith(paidEnd.slice(0,4)));
 const preparedEmail='prepared-five@example.test';
 await pool.query("update netflix_room_units set availability='review' where delivery_id is null and legacy_assignment_id is null");
 const preparedGroup=(await add(preparedEmail,['1','2','3','4','5'])).netflixBatch.groupIds[0];
 const sales=[];
 for(let n=1;n<=5;n++){
  await pool.query("update shop_checkouts set submitted_at=clock_timestamp()-interval '1 minute' where mode='wallet'");
  sales.push(await fBuy(n===1||n===3?a:b));
 }
 const originalPrepared=await roomStates(pool,{groupId:preparedGroup});
 assert(originalPrepared.every(r=>r.delivery_id));
 const orderByRoom=new Map(sales.map((sale,i)=>[i+1,sale.orderId]));
 assert.deepEqual(originalPrepared.map(r=>r.order_code),sales.map(sale=>String(sale.orderCode)));
 for(const [n,order] of orderByRoom)await pool.query('update payment_orders set service_expires_on=$2 where id=$1',[order,n===1?day(40):n===3?day(0):day(-5)]);
 const sheetForPrepared=originalPrepared.map((r,i)=>[i?'':r.member_number,r.room_name+' · '+(i?'0042':'0012'),preparedEmail,password,i?'10 yanvar 2020':day(40),i?'':'✓ Satılıb',r.id,preparedGroup]);
 const preparedRun=input=>netflixAccountRestock(pool,security,secret,'owner',{email:preparedEmail,...input},async()=>sheetForPrepared);
 const blockedDate=await preparedRun({action:'preview'});
 assert.equal(blockedDate.rooms[0].displayState,'sold');
 assert.equal(blockedDate.rooms[2].displayState,'sold');
 assert.match(blockedDate.rooms[2].reason,/dəqiq bitmə saatı/);
 for(const index of [1,3,4]){
  const r=blockedDate.rooms[index];assert.equal(r.displayState,'empty');assert.equal(r.pin,'0042');assert.equal(r.state,'stockDateRequired');
  assert.equal(r.customer,null);assert.match(r.roomIssue,/10.01.2020/);
 }
 assert((await roomStates(pool,{groupId:preparedGroup})).every(r=>r.delivery_id));
 const expiryAt=new Date(day(0)+'T00:00:00+04:00').toISOString();
 await pool.query("update payment_orders set checkout_snapshot=jsonb_set(checkout_snapshot,'{items,0,serviceExpiresAt}',to_jsonb($2::text)) where id=$1",[orderByRoom.get(3),expiryAt]);
 for(const row of sheetForPrepared)row[4]=day(40);
 const preparedPreview=await preparedRun({action:'preview'});
 assert.deepEqual(preparedPreview.rooms.map(r=>[r.number,r.displayState]),[[1,'sold'],[2,'empty'],[3,'empty'],[4,'empty'],[5,'empty']]);
 const preparedCommand=await prove(preparedRun,{action:'confirm',accountId:preparedGroup,revision:preparedPreview.revision,requestId:id(),password,passwordVerified:true});
 assert.equal((await preparedRun(preparedCommand)).sellable,4);
 assert.equal((await preparedRun(preparedCommand)).replayed,true);
 const preparedSaved=await roomStates(pool,{groupId:preparedGroup});
 assert.equal(preparedSaved[0].delivery_id,originalPrepared[0].delivery_id);
 assert.equal((await credentials.codes(a,preparedSaved[0].delivery_id)).password,password);
 for(const [index,r] of preparedSaved.entries())if(index){
  assert.equal(r.delivery_id,null);assert.equal(r.sellable,true);
  assert.equal(JSON.parse(security.decryptSecret(r.pin_cipher)).pin,'0042');
  assert.equal((await pool.query('select count(*)::int n from netflix_room_assignment_history where room_id=$1 and delivery_id=$2',[r.id,originalPrepared[index].delivery_id])).rows[0].n,1);
 }
 const syncedPrepared=new Map();
 let position=null;
 for(let pass=0;pass<2;pass++)for(let pageNo=0;pageNo<10;pageNo++){
  position=await syncRoomSheetBatch(pool,security,'synthetic-sheet-prepared',{open:async()=>({upsert:async row=>syncedPrepared.set(row[6],row)})},position);
  if(!position)break;
 }
 for(const r of preparedSaved.slice(1)){
  assert.equal(syncedPrepared.get(r.id)?.[0],'');
  assert.match(syncedPrepared.get(r.id)?.[1]??'',/ · 0042$/);
  assert.doesNotMatch(syncedPrepared.get(r.id)?.[5]??'',/Satılıb/);
 }
 const preparedAgain=await preparedRun({action:'preview'});
 assert(preparedAgain.rooms.slice(1).every(r=>r.pin==='0042'&&r.customer===null));
 console.log('PASS four cleared assigned Sheet rooms, same-day guard, past date, active owner, stable PIN, history and replay');
 await pool.query(`create or replace function public.payment_baku_date(at_time timestamptz default now()) returns date language sql stable as $$select '${day(91)}'::date$$`);
 const noNotice=await change('synthetic-after-expiry');
 assert.equal((await credentials.codes(b,assigned.delivery_id)).password,undefined);
 assert.equal((await pool.query("select count(*)::int n from customer_order_mail where order_id=$1 and event_key like $2",[sold.orderId,'netflix-password:'+noNotice+':%'])).rows[0].n,0);
 assert.equal((await pool.query('select count(*)::int n from payment_orders')).rows[0].n,beforeRotation+sales.length);
 console.log('PASS saved Netflix expiry stays fixed through two restocks, replay, Sheets projection and expiry blocks new credentials');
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
    if(url.pathname==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{background:#121416;color:#eee;font:14px system-ui;padding:12px;margin:0}main{max-width:900px;margin:auto}input,select,button{background:#222;color:#eee;border:1px solid #777;border-radius:5px;padding:5px;margin:3px}label{display:block;margin:8px 0}button.primary{background:#ffd300;color:#151515}</style><link rel="stylesheet" href="/ready-stock-admin.css"><main><h1>Netflix Şəxsi · Sınaq məlumatı</h1><section id="row"><label>E-poçt<input type="email" name="email"></label><label>Yeni şifrə<input type="password" name="password"></label><label>Otaq adı<input name="name"></label><label>PIN<input name="pin"></label></section><button id="save">Hesabları və təhvil ayarını saxla</button></main><script type="module">document.querySelector('#save').onclick=()=>document.querySelector('#row').saveNetflixAccount();import {mountNetflixAccountRestock} from '/netflix-account-restock.js';mountNetflixAccountRestock(document.querySelector('#row'),{send:async input=>{window.lastRestockRequest=input;if(input.action==='verifyPassword')return {verified:true,passwordProof:'test-proof'};if(input.action==='confirm')return ${JSON.stringify(fixtureResult)};const data=input.email===${JSON.stringify(historyEmail)}?${JSON.stringify(fixturePreview)}:${JSON.stringify(datePreview)};return input.stockEndsOn?{...data,stockEndsOn:input.stockEndsOn,accountEndsOn:input.stockEndsOn}:data;}});</script>`});
    return route.fulfill({contentType:url.pathname.endsWith('.css')?'text/css':'text/javascript',body:await fs.readFile('mirpanel-admin/public'+url.pathname)});
   });
   await page.goto(origin);await page.getByRole('textbox',{name:'E-poçt'}).fill(historyEmail);await page.locator('.netflixRestockGrid').waitFor();
   assert.equal(await page.locator('[data-room-state=renew]').count(),2);
   const layout=await page.locator('[data-room-number]').evaluateAll(rooms=>rooms.map(room=>{
    const rect=room.getBoundingClientRect();return {number:Number(room.dataset.roomNumber),left:rect.left,top:rect.top,pin:room.querySelector('input[inputmode=numeric]').value};
   }));
   assert.deepEqual(layout.map(r=>r.number),[1,2,3,4,5]);
   assert(layout.every(r=>r.pin==='0012'));
   assert.equal(await page.locator('[name=password]').inputValue(),oldPassword);
   assert(layout.every((r,i)=>r.left===layout[0].left&&(!i||r.top>layout[i-1].top)));
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
   await page.screenshot({path:path.join(dir,engine.name()+'-before.png'),fullPage:true,mask:[page.locator('.netflixRestockFields input[inputmode=numeric]'),page.locator('[name=password]'),page.locator('[name=email]')]});
   await page.getByRole('button',{name:'Təsdiq et',exact:true}).click();
   await page.getByText('Təsdiqləndi',{exact:true}).waitFor();
   await page.locator('[name=password]').fill(password);
   await page.getByRole('button',{name:'Hesabları və təhvil ayarını saxla',exact:true}).click();
   await page.getByText(/Cari şifrə üçün/).first().waitFor();
   await page.getByRole('button',{name:'Təsdiq et',exact:true}).click();
   await page.getByText('Təsdiqləndi',{exact:true}).waitFor();
   for(const name of [/göstərilən yeniləmələri/i,/Satışa açılacaq/])await page.getByRole('checkbox',{name}).check();
   await page.getByRole('button',{name:'Hesabları və təhvil ayarını saxla',exact:true}).click();await page.getByRole('heading',{name:'Yekun stok nəticəsi'}).waitFor();
   await page.getByText(/2 sifariş təhvil verildi/).waitFor();
   await page.getByText(/1 otağın əlaqəsi dəqiqləşdirilməlidir/).waitFor();
   await page.screenshot({path:path.join(dir,engine.name()+'-after.png'),fullPage:true,mask:[page.locator('.netflixRestockFields input[inputmode=numeric]'),page.locator('[name=password]'),page.locator('[name=email]')]});
   await page.reload();await page.locator('[name=email]').fill('empty-five@example.test');
   const expiry=page.getByLabel('Yeni stok tarixi',{exact:true});await expiry.waitFor();
   assert.equal(await expiry.inputValue(),datePreview.stockEndsOn);
   assert.equal(await page.locator('[data-room-state=ready]').count(),5);
   await page.screenshot({path:path.join(dir,engine.name()+'-automatic-date.png'),fullPage:true,mask:[page.locator('.netflixRestockFields input[inputmode=numeric]'),page.locator('[name=password]'),page.locator('[name=email]')]});
   await expiry.fill(day(42));
    // Commit the date picker value (headless WebKit fill alone may not blur).
    await expiry.dispatchEvent('change');
   await page.waitForFunction(date=>window.lastRestockRequest?.stockEndsOn===date&&document.querySelector('.netflixRestockOptions input[type=date]')?.value===date,day(42));
   await page.getByRole('button',{name:'Təsdiq et',exact:true}).click();
   await page.getByText('Təsdiqləndi',{exact:true}).waitFor();
   await page.locator('#save').click();
   await page.waitForFunction(date=>window.lastRestockRequest?.action==='confirm'&&window.lastRestockRequest.stockEndsOn===date,day(42));
   console.log('PASS',engine.name(),width,'preview, masked PIN evidence, confirmed result');
  }finally{await browser.close();}
 }
}
