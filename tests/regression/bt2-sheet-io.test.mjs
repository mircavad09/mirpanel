import assert from 'node:assert/strict';
import test from 'node:test';
import {shopFixture} from '../../scripts/shop-test-fixture.mjs';
import {syncRoomSheetBatch,detachExpiredNetflixRooms} from '../../mirpanel-admin/community/netflix-room-sheet-sync.mjs';
import {createPaymentSecurity} from '../../mirpanel-admin/payment-security.mjs';
import {randomBytes} from 'node:crypto';
import {ensureSheetLease} from '../../mirpanel-admin/community/netflix-sheet-lease.mjs';

test('BT-2: expiry scan does not hold the payment lock across the candidate list',async()=>{
 let live=0,transactions=0;
 const pool={
  async query(sql){
   if(sql.includes('to_regclass'))return {rows:[{present:true,installed:true}]};
   assert.equal(live,0);
   return {rows:[{id:'a',delivery_id:'a'},{id:'b',delivery_id:'b'}]};
  },
  async connect(){
   assert.equal(live++,0);
   transactions++;
   return {async query(sql){
    if(sql.includes('pg_try_advisory'))return {rows:[{locked:true}]};
    if(sql.includes('to_regclass'))return {rows:[{present:true,installed:true}]};
    if(sql.includes('order by d.delivered_at'))return {rows:[{id:'a'},{id:'b'}]};
    return {rows:[]};
   },release(){live--}};
  }
 };
 assert.equal(await detachExpiredNetflixRooms(pool),0);
 assert.equal(live,0);
 assert.equal(transactions,2);
});

test('BT-2: a blocked remote Sheet write holds no connection and a competing worker cannot write twice',async()=>{
 process.env.MIRPANEL_CART_V2_TEST='1';
 const f=await shopFixture(),pool=f.pool;
 const security=createPaymentSecurity({encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')});
 const group=f.id(),id=f.id();
 let writes=0,active;
 try{
  await ensureSheetLease(pool);
  for(const n of ['netflix-room-stock','netflix-room-sheets','netflix-room-restock','subscriptions-migration'])await f.db.exec(f.db.read('mirpanel-admin/community/'+n+'.sql'));
  await pool.query("insert into netflix_room_groups(id,fingerprint,account_key,account_cipher,starts_on,ends_on,created_by) values($1,'fixture','fixture',$2,current_date,current_date+30,'synthetic')",[group,security.encryptSecret(JSON.stringify({id:group,email:'numune@example.com',password:'Test-Pass-123'}))]);
  await pool.query("insert into netflix_room_units(id,group_id,account_key,room_name,room_key,pin_cipher) values($1,$2,'fixture','1','1',$3)",[id,group,security.encryptSecret(JSON.stringify({id,pin:'1234'}))]);
  const remote={async previewRooms(){return null;},async open(){return {async upsert(){
   active=pool.totalCount-pool.idleCount;
   if(++writes===1)await syncRoomSheetBatch(pool,security,'synthetic',remote,null,{leased:true});
   return {dateKnown:true};
  }}}};
  await syncRoomSheetBatch(pool,security,'synthetic',remote,null,{leased:true});
  assert.equal(writes,1);assert.equal(active,0);
  assert.equal((await pool.query('select count(*)::int n from netflix_room_sheet_sync where failures=0')).rows[0].n,1);
 }finally{await f.close();}
});
