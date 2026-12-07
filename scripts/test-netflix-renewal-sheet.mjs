import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import {shopFixture} from './shop-test-fixture.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {saveNetflixRooms} from '../mirpanel-admin/community/netflix-room-stock.mjs';
import {roomStates} from '../mirpanel-admin/community/netflix-room-state.mjs';
import {saveProductMessage} from '../mirpanel-admin/community/ready-stock-product-messages.mjs';
import {bakuDate,shiftCalendarDays} from '../mirpanel-admin/payment-order-lifecycle.mjs';
import {customerNameHeader,roomSheetClient,sheetHeaders,sheetTitle,protectedRoomUpsert} from '../mirpanel-admin/community/netflix-room-sheet-client.mjs';
import {ensureRenewalSheetSync,renewalSheetIssues,retryRenewalSheet,writeNextRenewalRoom} from '../mirpanel-admin/community/netflix-renewal-sheet.mjs';
import {syncRoomSheetBatch} from '../mirpanel-admin/community/netflix-room-sheet-sync.mjs';

process.env.MIRPANEL_CART_V2_TEST='1';
const config={allowLegacyRenewalCheckout:false,encryptionKey:crypto.randomBytes(32).toString('base64'),tokenSecret:crypto.randomBytes(32).toString('base64')};
const f=await shopFixture({paymentConfig:config});
const {pool,shop,id,catalog,db}=f;
const security=createPaymentSecurity(config),owner='a'.repeat(64),buyer={user:'a'};
const email='shared-synthetic@example.test',password='SYNTHETIC-NOT-A-PASSWORD';
const {privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
const account={client_email:'synthetic@test.iam.gserviceaccount.com',private_key:privateKey.export({type:'pkcs8',format:'pem'})};
const target='synthetic-unshared-test-spreadsheet';
const sheet=[ [...sheetHeaders,'Stok otağının ID-si','Netflix hesabının ID-si',customerNameHeader] ];
const writes=[];
let loseResponse=false,readSort=false,gridReads=0;
const client=roomSheetClient(target,account,'owner@example.test',async(url,options)=>{
 if(url.includes('/token'))return Response.json({access_token:'synthetic',expires_in:3600});
 if(url.includes('/permissions'))return Response.json({permissions:[{type:'user',role:'owner',emailAddress:'owner@example.test'},{type:'user',role:'writer',emailAddress:account.client_email}]});
 if(url.includes('fields=properties'))return Response.json({properties:{title:sheetTitle},sheets:[{properties:{title:'Təcrid edilmiş sınaq',sheetId:7}}]});
 if(new URL(url).searchParams.get('ranges')==="'Təcrid edilmiş sınaq'!A1:I"){
  if(readSort&&++gridReads===2)sheet.push(sheet.splice(1,1)[0]);
  return Response.json({sheets:[{properties:{sheetId:7},data:[{rowData:sheet.map(row=>({values:row.map(value=>({userEnteredValue:{[typeof value==='number'?'numberValue':'stringValue']:value}}))}))}]}]});
 }
 if(url.endsWith(':batchUpdate')){
  for(const {updateCells:op} of JSON.parse(options.body).requests){
   assert(op,'No append or whole-sheet operations');
   assert.equal(op.fields,'userEnteredValue');
   assert([1,5].includes(op.start.columnIndex));
   const row=sheet[op.start.rowIndex];
   writes.push([row[0],op.start.columnIndex]);
   row[op.start.columnIndex]=op.rows[0].values[0].userEnteredValue.stringValue;
  }
  if(loseResponse){loseResponse=false;throw new DOMException('Synthetic lost response','TimeoutError');}
  return Response.json({});
 }
 throw Error('Unexpected synthetic Sheets request');
});
try{
 for(const file of ['ready-stock-migration.sql','ready-stock-product-messages-migration.sql','netflix-room-stock.sql','netflix-room-restock.sql','netflix-room-sheets.sql','subscriptions-migration.sql','netflix-room-renewal.sql','netflix-room-legacy.sql'])
  await db.exec(db.read('mirpanel-admin/community/'+file));
 await ensureRenewalSheetSync(pool);
 catalog.products.push({id:'netflix',title:'Netflix synthetic',plans:[{months:1,label:'1 ay',price:5},{months:3,label:'3 ay',price:12}]});
 await saveProductMessage(pool,security,catalog,{productId:'netflix',message:'Synthetic original room'});
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',100000),('b',100000)");
 const group=id(),end=shiftCalendarDays(bakuDate(),90);
 await saveNetflixRooms(pool,security,config.tokenSecret,'synthetic-admin',{requestId:group,email,password,endsOn:end,rooms:[{name:'Otaq A',pin:'0007'},{name:'Otaq B',pin:'0045'}]});
 const item={productId:'netflix',planIndex:0,quantity:1};
 const q=(await shop.quote(buyer,[item],owner)).items[0];
 const buy=(user,hash)=>shop.checkout(user,hash,{mode:'wallet',requestId:id(),consentAccepted:true,items:[{...item,termsVersion:q.termsVersion}]});
 await buy(buyer,owner);
 await buy({user:'b'},'b'.repeat(64));
 const sources=(await shop.subscriptions(buyer)).subscriptions;
 const room=(await roomStates(pool,{groupId:group})).find(r=>sources.some(s=>s.id===r.delivery_id));
 assert(room);
 const other=(await roomStates(pool,{groupId:group})).find(r=>r.id!==room.id);
 const source=sources.find(s=>s.id===room.delivery_id);
 const member=async user=>(await pool.query('select member_number::text from community_member_numbers where user_id=$1',[user])).rows[0].member_number;
 const memberA=await member('a'),memberB=await member('b');
 const [original,neighbor]=[room,other].map((r,i)=>[i?memberB:memberA,r.room_name+' · '+(r.room_name==='Otaq A'?'0007':'0045'),email,password,46100,'✓ Satılıb\nÖdənilmiş müddətin sonu: 11 dekabr',r.id,group,i?'Reader B':'Reader A']);
 sheet.push([...original],[...neighbor]);
 const staged=await shop.renewal(buyer,{action:'cart-select',sourceId:source.id,productId:'netflix',expiresOn:source.expiresOn,planIndex:0,roomChanges:{roomName:'Yeni otaq',roomCode:'0012'}},owner);
 const run=()=>writeNextRenewalRoom(pool,security,target,client);
 assert.equal(await run(),false,'Adding a renewal draft never writes');
 const paid=await shop.checkout(buyer,owner,{mode:'wallet',requestId:id(),consentAccepted:true,items:[{...item,draftId:staged.draftId,termsVersion:staged.termsVersion}]});
 const o=(await pool.query('select checkout_snapshot,payment_confirmed from payment_orders where id=$1',[paid.orderId])).rows[0];
 assert(o.payment_confirmed);
 const saved=o.checkout_snapshot.items[0];
 assert.equal(saved.renewalRoomSheet,true);
 assert.equal(saved.renewalRoomId,room.id);
 assert.equal(JSON.parse(security.decryptSecret(saved.detailsCipher)).roomCode,'0012');
 // Simulate pending and confirmed provider states on the same isolated order.
 await pool.query('alter table payment_orders drop constraint shop_receipt_required');
 await pool.query('update payment_orders set payment_confirmed=false where id=$1',[paid.orderId]);
 assert.equal(await run(),false,'An order without explicit confirmation never writes');
 await pool.query('update payment_orders set payment_confirmed=true where id=$1',[paid.orderId]);
 sheet.splice(1,1);
 assert.equal(await run(),true);
 assert.equal(writes.length,0);
 const issues=await renewalSheetIssues(pool);
 assert.equal(issues.find(r=>r.renewalOrderId===paid.orderId).reason,'renewalRoomMissing');
 sheet.push([...original]);
 await retryRenewalSheet(pool,paid.orderId,0);
 readSort=true;
 const before=structuredClone(sheet);
 loseResponse=true;
 await run();
 assert.equal((await renewalSheetIssues(pool))[0].reason,'timeout');
 assert.equal((await pool.query('select payment_confirmed from payment_orders where id=$1',[paid.orderId])).rows[0].payment_confirmed,true);
 const result=sheet.find(r=>r[0]===memberA);
 assert.deepEqual(writes,[[memberA,1],[memberA,5]]);
 assert.deepEqual(result,[memberA,'Yeni otaq · 0012',email,password,46100,'✅ Satılıb\nÖdənilmiş müddətin sonu: 11 dekabr',room.id,group,'Reader A']);
 assert.deepEqual(sheet.find(r=>r[0]===memberB),neighbor);
 await retryRenewalSheet(pool,paid.orderId,0);
 await run();
 assert.equal(await run(),false);
 assert.deepEqual(await renewalSheetIssues(pool),[]);
 assert.equal(writes.length,2,'A lost response and repeated confirmation cannot write again');
 const identity={memberNumber:memberA,roomId:room.id,groupId:group,customerName:'Reader A',email,roomName:room.room_name,roomCode:original[1].split(' · ')[1]};
 assert.deepEqual(await client.writeRenewalRoom(identity,{roomName:'Yeni otaq',roomCode:'0012'}),{changed:false});
 assert.throws(()=>protectedRoomUpsert(sheet,[...original.slice(0,8)],{preserveRenewal:false}),/IDENTITY_CONFLICT/);
 assert.equal(protectedRoomUpsert(sheet,original.slice(0,8),{preserveRenewal:true}).values[5],result[5]);
 const background=[];
 await syncRoomSheetBatch(pool,security,target,{open:async()=>({upsert:async(values,options)=>background.push({values,options})})});
 assert.equal(background.find(r=>r.values[6]===room.id).options.preserveRenewal,true);
 sheet.push([...result]);
 await assert.rejects(client.writeRenewalRoom(identity,{roomName:'Fərqli otaq',roomCode:'0044'}),/DUPLICATE_ID/);
 sheet.pop();
 const redact=rows=>rows.map((row,i)=>i===0?row.slice(0,6):[row[0],row[1].replace(/\d{4}$/,'••••'),'••••••','••••••',row[4],row[5]]);
 if(process.env.MIRPANEL_RENEWAL_PROOF)fs.writeFileSync(process.env.MIRPANEL_RENEWAL_PROOF,JSON.stringify({before:redact(before),after:redact(sheet)}));
 console.log('PASS: scoped checkout, explicit payment confirmation, isolated sheet sort and same Gmail, only B/F, leading zero, missing row, verified retry, background protection');
}finally{await f.close();}
