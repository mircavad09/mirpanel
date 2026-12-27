import assert from 'node:assert/strict';
import test from 'node:test';
import {legacyPlan} from '../../mirpanel-admin/community/netflix-room-legacy.mjs';
import {convertLegacyMonthly} from '../../mirpanel-admin/netflix-legacy-monthly.mjs';
import {shopFixture} from '../../scripts/shop-test-fixture.mjs';

test('legacy display uses only saved package and paid amount',()=>{
 const product={plans:[{label:'3 ay',months:3,price:16.49},{label:'1 aylıq',months:1,price:5.99}]};
 assert.equal(legacyPlan({plan_index:0},product).label,'');
 assert.equal(legacyPlan({plan_index:0},product).cents,null);
 const converted=legacyPlan({stored_plan_name:'1 aylıq',duration_months:1},product);
 assert.equal(converted.label,'1 aylıq');
 assert.equal(converted.months,1);
 assert.equal(converted.cents,null);
});

test('legacy dry-run, atomic refund, release to review and concurrent replay',{timeout:60000},async()=>{
 process.env.MIRPANEL_CART_V2_TEST='1';
 const f=await shopFixture();
 try{
  const {pool,db,id}=f;
  for(const file of ['netflix-room-stock.sql','netflix-room-renewal.sql','netflix-room-legacy.sql','subscriptions-migration.sql'])
   await db.exec(db.read('mirpanel-admin/community/'+file));
  await pool.query(`alter table netflix_room_units add column if not exists availability text default 'available';
   alter table netflix_room_units add column if not exists sale_reservation_id uuid;
   alter table netflix_room_units add column if not exists deleted_at timestamptz;
   create table if not exists scheduled_renewals (source_id uuid,source_order_id uuid,state text)`);
  const room=id(),group=id(),assignment=id();
  await pool.query(`insert into netflix_room_groups(id,fingerprint,account_key,account_cipher,starts_on,ends_on,created_by)
   values($1,'fixture','fixture','fixture',current_date-1,current_date+30,'owner')`,[group]);
  await pool.query(`insert into netflix_room_units(id,group_id,account_key,room_name,room_key,pin_cipher) values($1,$2,'fixture','2','2','fixture')`,[room,group]);
  await pool.query(`insert into netflix_room_legacy(id,room_id,user_id,paid_until,product_title,message_cipher,actor_id,order_number,created_at)
    values($1,$2,'a','2027-03-27','Netflix Şəxsi','fixture','owner',90201,clock_timestamp()-interval '2 months')`,[assignment,room]);
  await pool.query('update netflix_room_units set legacy_assignment_id=$2 where id=$1',[room,assignment]);
  await pool.query('insert into community_member_numbers(user_id,member_number) values(\'a\',901) on conflict(user_id) do update set member_number=excluded.member_number');
  const input={code:'90201',member:'901',oldExpiry:'2027-03-27',expiresOn:'2026-12-27',cents:1100,release:true};
  const count=async()=>Number((await pool.query('select count(*) from wallet_ledger where request_id=$1',[assignment])).rows[0].count);
  const quote=await convertLegacyMonthly(pool,input);
  assert.equal(await count(),0);
  await assert.rejects(convertLegacyMonthly(pool,input,{apply:true,quote:{...quote,cents:1099}}),{code:'LEGACY_REVIEW'});
  assert.equal(await count(),0);
  const results=await Promise.all([1,2].map(()=>convertLegacyMonthly(pool,input,{apply:true,quote})));
  assert.equal(results.filter(x=>x.replayed).length,1);
  assert.equal(results[0].after-results[0].before,1100);
  assert.equal(await count(),1);
  const {rows:[r]}=await pool.query('select availability,legacy_assignment_id from netflix_room_units where id=$1',[room]);
  assert.deepEqual(r,{availability:'review',legacy_assignment_id:null});
  const {rows:[a]}=await pool.query('select plan_name,paid_until::text expiry,amount from netflix_room_legacy where id=$1',[assignment]);
  assert.deepEqual(a,{plan_name:'1 aylıq',expiry:input.expiresOn,amount:null});
  assert.equal((await pool.query('select 1 from customer_order_mail where legacy_id=$1',[assignment])).rowCount,0);
 }finally{await f.close();}
});
