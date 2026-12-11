// Automatic startup migration for admin-bound Netflix orders. Throwaway DB only.
import assert from 'node:assert/strict';
import {shopFixture} from './shop-test-fixture.mjs';
import {ensureSchema} from '../mirpanel-admin/community/schema-setup.mjs';
import {netflixLegacySql,ensureNetflixLegacyOrders,startNetflixLegacyMigration} from '../mirpanel-admin/community/netflix-room-legacy-migration.mjs';

process.env.MIRPANEL_CART_V2_TEST='1';
const f=await shopFixture();
try{
 const {pool,db}=f;
 await db.exec(db.read('supabase/migrations/202611090904_topup_emails.sql'));
 for(const file of ['ready-stock-product-messages-migration.sql','netflix-room-stock.sql','netflix-room-restock.sql','netflix-room-sheets.sql','subscriptions-migration.sql','netflix-room-renewal.sql'])
  await db.exec(db.read('mirpanel-admin/community/'+file));
 assert.doesNotMatch(netflixLegacySql(),/lock_timeout='5s'/);
 const col=async()=>(await pool.query("select count(*)::int n from information_schema.columns where table_schema='mirpanel_community' and table_name='netflix_room_legacy' and column_name='order_number'")).rows[0].n;

 // 1. A held lock makes it fail fast (short lock_timeout), logs, and startup continues.
 const blocker=await pool.connect();
 await blocker.query('begin');await blocker.query('lock table mirpanel_community.customer_order_mail in access exclusive mode');
 const logs=[],started=Date.now();
 const job=startNetflixLegacyMigration(pool,{retryMs:300,attempts:2,log:{info(){},error:(...a)=>logs.push(a)}});
 await job.done;
 assert.ok(Date.now()-started<5000,'did not wait long behind the lock');
 assert.equal(logs[0][0],'NETFLIX_LEGACY_MIGRATION');assert.equal(logs[0][1],'55P03');
 assert.equal(await col(),0,'rolled back, nothing half-applied');
 await blocker.query('rollback');blocker.release();
 // 2. The scheduled retry applies it once the lock is gone.
 for(let i=0;i<50&&!await col();i++)await new Promise(r=>setTimeout(r,100));
 job.stop();
 assert.equal(await col(),1);
 // 3. Idempotent: repeated startups and a re-run of the body are harmless.
 await ensureNetflixLegacyOrders(pool);await ensureNetflixLegacyOrders(pool);
 await ensureSchema(pool,'netflix-room-legacy-orders-rerun',netflixLegacySql());
 assert.equal((await pool.query("select count(*)::int n from pg_constraint where conname='customer_mail_subject_reference'")).rows[0].n,1);
 assert.equal((await pool.query("select count(*)::int n from mirpanel_community.runtime_schema_versions where name='netflix-room-legacy-orders'")).rows[0].n,1);
 console.log('PASS: fails fast under lock with NETFLIX_LEGACY_MIGRATION log, no partial state, retry applies, idempotent re-runs');
}finally{await f.close();}
