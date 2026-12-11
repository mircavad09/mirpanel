// PR A: (1) registry migration never blocks payment queries while a hot table is locked and is
// skipped lock-free once applied; (2)-(4) wallet checkout 6.00 / 5.49, shortfall, idempotent debit.
// Synthetic data only.
import assert from 'node:assert/strict';
import {shopFixture} from './shop-test-fixture.mjs';
import {ensureNetflixRegistry,registryMigrated} from '../mirpanel-admin/community/netflix-registry.mjs';
import {displayBalance} from '../mirpanel-admin/shop.mjs';

process.env.MIRPANEL_CART_V2_TEST='1';
const f=await shopFixture(),{pool,db,shop,catalog,id}=f;
const wrap=()=>({query:(...a)=>pool.query(...a),connect:()=>pool.connect()});// fresh per-process migration state
try{
 for(const file of ['ready-stock-migration.sql','netflix-room-stock.sql','netflix-room-restock.sql','netflix-room-form.sql'])
  await db.exec(db.read('mirpanel-admin/community/'+file)).catch(()=>{});

 // (1) Simulate prod: v1 left a trigger on netflix_room_units; a long transaction holds that table.
 await pool.query(`create or replace function mirpanel_community.netflix_room_bind_expiry() returns trigger language plpgsql as $f$ begin return new; end $f$`);
 await pool.query(`create trigger netflix_room_bind_expiry after update of delivery_id on mirpanel_community.netflix_room_units for each row execute function mirpanel_community.netflix_room_bind_expiry()`);
 const holder=await pool.connect();await holder.query('begin');await holder.query('select count(*) from mirpanel_community.netflix_room_units');
 let clock=0;const now=()=>clock;const first=wrap();
 const started=Date.now(),migrating=ensureNetflixRegistry(first,{now});
 await new Promise(r=>setTimeout(r,300));
 const t0=Date.now();await pool.query('select count(*) from payment_orders');await pool.query("select cents from wallet_accounts where user_id='nobody'");
 assert.ok(Date.now()-t0<500,'payment queries are not blocked by the migration');
 const shared=(await pool.query("select count(*)::int n from pg_locks where locktype='advisory' and objid=92700991")).rows[0].n;
 assert.equal(shared,0,'migration never holds the shared schema-setup lock');
 assert.equal(await migrating,false,'lock timeout -> gives up quickly');assert.ok(Date.now()-started<5000);
 assert.equal(await ensureNetflixRegistry(first,{now}),false,'no retry before backoff');
 await holder.query('commit');holder.release();
 clock=61000;assert.equal(await ensureNetflixRegistry(first,{now}),true,'second attempt after backoff succeeds');
 assert.equal((await pool.query("select count(*)::int n from pg_trigger where tgname='netflix_room_bind_expiry'")).rows[0].n,0,'v1 trigger removed');
 assert.equal((await pool.query("select count(*)::int n from pg_index where indexrelid=to_regclass('mirpanel_community.netflix_room_groups_account_key_ends') and indisvalid")).rows[0].n,1,'index built');
 assert.equal(await registryMigrated(pool),true);
 // Applied: a new process skips it without asking for any lock, even with the table locked exclusively.
 const blocker=await pool.connect();await blocker.query('begin');await blocker.query('lock table mirpanel_community.netflix_room_units in access exclusive mode');
 const t1=Date.now();assert.equal(await ensureNetflixRegistry(wrap()),true);assert.ok(Date.now()-t1<500,'applied migration is skipped lock-free');
 await blocker.query('rollback');blocker.release();
 // At most 3 attempts per process.
 let tries=0;const failing={query:async(sql,...a)=>{if(String(sql.text||sql).includes('runtime_schema_versions where'))return{rows:[]};return pool.query(sql,...a);},connect:async()=>{tries++;throw Object.assign(Error('synthetic'),{code:'55P03'});}};
 let c2=0;for(let i=0;i<6;i++){c2+=1e6;await ensureNetflixRegistry(failing,{now:()=>c2});}
 assert.equal(tries,3,'max 3 attempts');

 // (2)-(4) Wallet: balance 6.00, order 5.49.
 catalog.products.push({id:'synthetic549',title:'Synthetic 5.49',image:'/synthetic.png',active:true,plans:[{label:'1 aylıq',months:1,price:5.49}]});
 const owner='c'.repeat(64),guest={},buyer={user:'a'};
 const q0=await shop.quote(guest,[{productId:'synthetic549',planIndex:0,quantity:1}],owner);
 const d=await shop.saveDraft(guest,owner,{id:id(),productId:'synthetic549',planIndex:0,termsVersion:q0.items[0].termsVersion,values:{}});
 const line={productId:'synthetic549',planIndex:0,quantity:1,draftId:d.draftId,lineId:d.lineId,termsVersion:d.termsVersion};
 const cents=async()=>Number((await pool.query("select cents from wallet_accounts where user_id='a'")).rows[0].cents);
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',600) on conflict(user_id) do update set cents=600");
 assert.equal(await displayBalance(pool,'a'),600,'checkout reads the balance');
 const q=await shop.quote(buyer,[line],owner);assert.equal(q.totalCents,549);assert.equal(q.balanceCents,600);assert.equal(q.balanceUnavailable,undefined);
 const requestId=id(),args={items:[line],mode:'wallet',requestId,consentAccepted:true};
 const [a,b]=await Promise.all([shop.checkout(buyer,owner,args),shop.checkout(buyer,owner,args)]);
 assert.equal(a.paymentConfirmed,true);assert.equal(a.orderId,b.orderId,'same request -> one order');
 assert.equal(await cents(),51,'6.00 - 5.49 = 0.51, debited once');
 const again=await shop.checkout(buyer,owner,args);assert.equal(again.orderId,a.orderId);assert.equal(await cents(),51,'replay does not debit again');
 const orders=(await pool.query('select count(*)::int n from payment_orders')).rows[0].n;
 // (3) Shortfall: clear refusal, nothing debited, no order.
 const d2=await shop.saveDraft(guest,owner,{id:id(),productId:'synthetic549',planIndex:0,termsVersion:q0.items[0].termsVersion,values:{}});
 const line2={...line,draftId:d2.draftId,lineId:d2.lineId,termsVersion:d2.termsVersion};
 const qs=await shop.quote(buyer,[line2],owner);assert.ok(qs.balanceCents<qs.totalCents,'quote shows the shortfall (UI: "Balans çatmır: X var, Y lazımdır")');
 await assert.rejects(shop.checkout(buyer,owner,{items:[line2],mode:'wallet',requestId:id(),consentAccepted:true}),e=>e.status===409&&/Balans/.test(e.message));
 assert.equal(await cents(),51);assert.equal((await pool.query('select count(*)::int n from payment_orders')).rows[0].n,orders);
 assert.ok((await pool.query("select bool_and(cents>=0) ok from wallet_accounts")).rows[0].ok,'balance never negative');
 console.log('PASS: migration does not block payments, skipped lock-free once applied, max 3 attempts; wallet 6.00/5.49 -> 0.51, shortfall refused, single debit');
}finally{await f.close();}
