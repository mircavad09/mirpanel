// Synthetic data only: test@example.com / Test123 and PINs 1111–5555.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {saveReadyStock} from '../mirpanel-admin/community/ready-stock.mjs';
import {createShop} from '../mirpanel-admin/shop.mjs';
import {parseNetflixStockText,stockCards,netflixStockSummary,lineLabel} from '../mirpanel-admin/public/netflix-stock-paste.js';

const text=(email,password,rooms,eol='\n')=>[email+', '+password,...rooms.map(([n,p])=>n+' '+p)].join(eol);
const pins=[[1,'1111'],[2,'2222'],[3,'3333'],[4,'4444'],[5,'5555']];

// (d) parser: spacing, tabs, CRLF and separators.
for(const variant of ['1 1306','1-1306','1:1306','1\t1306','  1   1306  ','1 - 1306','1.1306']){
 const r=parseNetflixStockText('test@example.com, Test123\r\n'+variant+'\r\n');
 assert.deepEqual(r.errors,[],variant);assert.deepEqual(r.accounts,[{email:'test@example.com',password:'Test123',rooms:[{name:'1',pin:'1306'}]}],variant);
}
for(const head of ['test@example.com, Test123','test@example.com\tTest123','test@example.com Test123','test@example.com;Test123','﻿test@example.com ,  Test123 '])
 assert.equal(parseNetflixStockText(head+'\r\n1 1111').accounts[0]?.password,'Test123',head);
assert.equal(parseNetflixStockText('test@example.com, Pass word,1\n1 1111').accounts[0].password,'Pass word,1');
const bad=parseNetflixStockText('test@example.com, Test123\n1 1111\n2 222\n6 1234\n1 5555\nhello');
assert.deepEqual(bad.errors.map(e=>e.message),['3-cü sətir: PIN 4 rəqəm olmalıdır.','4-cü sətir: otaq nömrəsi 1–5 olmalıdır.','5-ci sətir: "1" otağı bu hesabda təkrarlanır.','6-cı sətir: otaq sətiri "1 1234" formatında olmalıdır.']);
assert.deepEqual(bad.accounts,[],'nothing is saved while any line is wrong');
assert.equal(parseNetflixStockText('1 1111').errors[0].message,'1-ci sətir: otaqdan əvvəl "email, şifrə" sətiri yazın.');
assert.equal(parseNetflixStockText('test@example.com, Test123').errors[0].message,'1-ci sətir: bu hesab üçün otaq yazılmayıb.');
assert.deepEqual([9,10,40,100].map(lineLabel),['9-cu sətir','10-cu sətir','40-cı sətir','100-cü sətir']);
// (e) two accounts in one paste.
const two=parseNetflixStockText(text('test@example.com','Test123',pins,'\r\n')+'\r\n\r\n'+text('test2@example.com','Test456',pins.slice(0,2),'\r\n'));
assert.deepEqual(two.errors,[]);assert.equal(two.accounts.length,2);assert.equal(stockCards(two.accounts).length,7);

process.env.MIRPANEL_CART_V2_TEST='1';
const paymentConfig={epointProductPaymentsEnabled:true,encryptionKey:crypto.randomBytes(32).toString('base64'),tokenSecret:crypto.randomBytes(32).toString('base64')};
const f=await shopFixture({paymentConfig});
try{
 const {pool,db,id,store,catalog}=f,security=createPaymentSecurity(paymentConfig);
 for(const file of ['ready-stock-migration.sql','ready-stock-product-messages-migration.sql','netflix-room-stock.sql','netflix-room-restock.sql','netflix-room-sheets.sql','subscriptions-migration.sql','netflix-room-renewal.sql','netflix-room-legacy.sql'])
  await db.exec(db.read('mirpanel-admin/community/'+file));
 await db.exec(db.read('supabase/migrations/202611090902_product_sale_overrides.sql'));
 for(const file of ['netflix-room-sale.sql','ready-stock-sales.sql','netflix-room-form.sql'])await db.exec(db.read('mirpanel-admin/community/'+file));
 catalog.products.push({id:'netflix',title:'Netflix Şəxsi',stockEnabled:true,formFields:[],plans:[{months:1,label:'1 ay',price:5}]});
 const available=async()=>(await f.rpc('inventory_snapshot')).find(x=>x.productId==='netflix')?.available??0;
 const paste=async value=>{
  const {accounts,errors}=parseNetflixStockText(value);assert.deepEqual(errors,[]);
  return saveReadyStock(pool,security,paymentConfig.tokenSecret,catalog,'admin',{netflixRoomCards:stockCards(accounts).map(c=>({...c,requestId:id()}))});
 };

 // (a) new account + 5 rooms: all sellable at once, storefront count +5.
 const a=await paste(text('test@example.com','Test123',pins,'\r\n'));
 assert.equal(a.added,5);assert.equal(a.netflixBatch.sellable,5);assert.equal(await available(),5);
 assert.match(netflixStockSummary(a),/^5 otaq əlavə olundu, 0 otaq ötürüldü\.$/);

 // (b) same email again: no error, nothing duplicated; changed password is updated.
 const again=await paste(text('TEST@example.com','Test123',pins));
 assert.equal(again.added,0);assert.equal(again.unchanged,5);assert.equal(await available(),5);
 assert.match(netflixStockSummary(again),/0 otaq əlavə olundu, 5 otaq ötürüldü \(5 otaq eyni məlumatla artıq stokdadır\)/);
 const newPassword=await paste(text('test@example.com','Test999',pins));
 assert.equal(newPassword.updated,5);assert.equal(newPassword.added,0);
 const stored=(await pool.query("select account_cipher from mirpanel_community.netflix_room_groups")).rows.map(r=>JSON.parse(security.decryptSecret(r.account_cipher)).password);
 assert.deepEqual(stored,['Test999']);

 // (c) a reserved room on the same account is skipped with a reason; the rest still save.
 const env={EPOINT_CHECKOUT_ENABLED:'true',EPOINT_PRODUCT_CARD_ENABLED:'true',EPOINT_PRODUCT_PURCHASES_ENABLED:'true',EPOINT_PUBLIC_KEY:'fixture',EPOINT_PRIVATE_KEY:'fixture'};
 Object.assign(process.env,env);
 const provider=async(url,{body})=>{const p=JSON.parse(Buffer.from(body.get('data'),'base64'));return Response.json({status:'success',transaction:'tx_'+p.order_id.slice(6),redirect_url:'https://epoint.az/synthetic'});};
 const shop=createShop({context:async r=>({pool,user:r.user}),catalog:async()=>catalog,snapshot:()=>f.rpc('inventory_snapshot'),store,config:paymentConfig,epointTransport:provider});
 const item={productId:'netflix',planIndex:0,quantity:1},quote=await shop.quote({user:'a'},[item],'a'.repeat(64));
 await shop.startProductPayment({user:'a'},'a'.repeat(64),{items:[{...item,termsVersion:quote.items[0].termsVersion}],requestId:id(),epointMethod:'card',consentAccepted:true,expectedTotalCents:quote.totalCents});
 assert.equal(await available(),4,'one room reserved by checkout');
 const before=(await pool.query('select count(*)::int n from mirpanel_community.netflix_room_units')).rows[0].n;
 const c=await paste(text('test@example.com','Test999',pins.map(([n])=>[n,'9'+String(n).repeat(3)])));
 assert.equal(c.blocked.length,1);assert.match(c.blocked[0].reason,/rezervdədir/);assert.equal(c.updated,4);
 assert.equal((await pool.query('select count(*)::int n from mirpanel_community.netflix_room_units')).rows[0].n,before,'no duplicate rooms');
 assert.match(netflixStockSummary(c),/0 otaq əlavə olundu, 1 otaq ötürüldü \("\d" \(test@example\.com\): Otaq aktiv sifariş üçün rezervdədir\)\. 4 otağın PIN-i/);

 // (e) two accounts in one paste, one already known: one transaction, partial-safe.
 const e=await paste(text('test@example.com','Test999',[[1,'9111']])+'\n'+text('test2@example.com','Test456',pins));
 assert.equal(e.added,5);assert.equal(await available(),9);

 // All-or-nothing: a failure mid-batch writes nothing.
 const roomsBefore=(await pool.query('select count(*)::int n from mirpanel_community.netflix_room_units')).rows[0].n;
 const cards=[...stockCards(parseNetflixStockText(text('test3@example.com','Test789',pins)).accounts).map(x=>({...x,requestId:id()})),{email:'test4@example.com',password:'Test000',name:'1',pin:'12',requestId:id()}];
 await assert.rejects(saveReadyStock(pool,security,paymentConfig.tokenSecret,catalog,'admin',{netflixRoomCards:cards}),{status:400});
 assert.equal((await pool.query('select count(*)::int n from mirpanel_community.netflix_room_units')).rows[0].n,roomsBefore);
 console.log('PASS: paste parser (spacing/tab/CRLF/separators, line errors), new account, same email upsert, reserved room skipped, two accounts, all-or-nothing.');
}finally{await f.close();}
