// Sheets import: preview counts, date-column choice, idempotent import, sold room in the customer's
// subscriptions with the Gmail date. Synthetic data only.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {parseSheetDate,netflixSheetImport} from '../mirpanel-admin/community/netflix-sheet-import.mjs';
import {legacySubscriptions} from '../mirpanel-admin/community/netflix-room-legacy.mjs';

process.env.MIRPANEL_CART_V2_TEST='1';
const f=await shopFixture();
try{
 const {pool,db}=f;
 for(const file of ['ready-stock-migration.sql','ready-stock-product-messages-migration.sql','netflix-room-stock.sql','netflix-room-restock.sql','netflix-room-sheets.sql','subscriptions-migration.sql','netflix-room-renewal.sql','netflix-room-legacy.sql','netflix-room-sale.sql','netflix-room-form.sql'])
  await db.exec(db.read('mirpanel-admin/community/'+file));
 const security=createPaymentSecurity({encryptionKey:crypto.randomBytes(32).toString('base64'),tokenSecret:crypto.randomBytes(32).toString('base64')});
 const secret=crypto.randomBytes(32),catalog={products:[{id:'netflix',title:'Netflix Şəxsi',plans:[]}]};
 const member=(await pool.query("select member_number::text n from community_member_numbers where user_id='a'")).rows[0].n;
 assert.equal(parseSheetDate('1 yanvar 2027'),'2027-01-01');assert.equal(parseSheetDate('31.12.2027'),'2027-12-31');assert.equal(parseSheetDate('bad'),null);

 const sold=(name,pin,id,paid)=>[id,`${name} · ${pin}`,'one@example.test','Synthetic-1','10 yanvar 2027',`✓ Satılıb\nÖdənilmiş müddətin sonu: ${paid}`,'Sintetik'];
 const free=(email,pw,name,pin,date)=>['-',`${name} · ${pin}`,email,pw,date,'',''];
 let rows=[
  sold('1','0001',member,'12 yanvar 2027'),     // row 2: sold to existing customer
  sold('Fəqan','9911','999999','12 yanvar 2027'),// row 3: unknown customer ID
  free('one@example.test','Synthetic-1','3','0003','10 yanvar 2027'),
  free('one@example.test','Synthetic-1','4','0004','10 yanvar 2027'),
  free('one@example.test','Synthetic-1','5','0005','10 yanvar 2027'),
  ['-','-','-','-','-','-','-'],['','','','','','',''],      // separators
  ...['1','2','3','4','5'].map((n,i)=>free('two@example.test','Synthetic-2',n,'100'+i,'20 yanvar 2027')),
  ['', 'bad room', 'two@example.test','Synthetic-2','20 yanvar 2027','',''] // row 14: bad format
 ];
 const call=(input,r=rows)=>netflixSheetImport(pool,security,secret,catalog,'test-admin',input,{readRows:async()=>r});
 const before=(await pool.query('select count(*)::int n from mirpanel_community.netflix_room_groups')).rows[0].n;
 const p=await call({action:'preview'});
 assert.deepEqual([p.gmails,p.rooms,p.sold,p.free],[2,10,1,8]);
 assert.deepEqual(p.problems.map(x=>x.line),[3,14]);
 assert.deepEqual(p.accounts.map(a=>[a.email,a.dateE,a.dateF]),[['one@example.test','2027-01-10','2027-01-12'],['two@example.test','2027-01-20',null]]);
 assert.equal(JSON.stringify(p).includes('Synthetic-1'),false,'no passwords in preview');
 assert.equal((await pool.query('select count(*)::int n from mirpanel_community.netflix_room_groups')).rows[0].n,before,'preview writes nothing');
 await assert.rejects(call({action:'import'}),e=>e.status===400,'date column must be chosen');

 // Source F: two@ has no F date -> skipped as a problem; one@ ends 12.01.2027.
 let r=await call({action:'import',source:'F',fingerprint:p.fingerprint});
 assert.deepEqual([r.gmails,r.rooms,r.bound],[1,4,1]);
 assert.match(r.message,/1 Gmail, 4 otaq idxal olundu, 1 satılmış otaq müştəriyə bağlandı, \d+ problemli sətir/);
 const subs=await legacySubscriptions(pool,['a'],null);
 assert.equal(subs.length,1);assert.equal(subs[0].expiresOn,'2027-01-12','sold room ends on the Gmail date');

 // Source E, repeated twice: no duplicates, customer unchanged, dates follow column E.
 r=await call({action:'import',source:'E'});r=await call({action:'import',source:'E'});
 assert.deepEqual([r.gmails,r.rooms,r.bound],[2,9,1]);
 assert.equal((await pool.query("select count(*)::int n from mirpanel_community.netflix_room_units where deleted_at is null")).rows[0].n,9,'no duplicate rooms');
 assert.equal((await pool.query("select count(distinct account_key)::int n from mirpanel_community.netflix_room_groups")).rows[0].n,2,'no duplicate Gmails');
 assert.equal((await pool.query('select count(*)::int n from mirpanel_community.netflix_room_legacy')).rows[0].n,1,'customer bound once');
 assert.equal((await legacySubscriptions(pool,['a'],null))[0].expiresOn,'2027-01-10');

 // A sold room in the sheet with a different customer is reported, not changed.
 const other=rows.map((x,i)=>i===0?[String(Number(member)+0),...x.slice(1)]:x);other[0][0]='999998';
 r=await call({action:'import',source:'E'},other);
 assert.ok(r.problems.some(x=>x.line===2));assert.equal((await legacySubscriptions(pool,['a'],null)).length,1);
 await assert.rejects(call({action:'import',source:'E',fingerprint:'stale'}),e=>e.status===409,'changed sheet after preview');
 console.log('PASS: preview counts (no writes, no passwords, problem lines), date column choice, idempotent import, sold room in subscriptions with Gmail date, other customer not overwritten');
}finally{await f.close();}
