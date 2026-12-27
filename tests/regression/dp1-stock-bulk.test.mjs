import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {bulkDeleteReadyAccounts,ensureReadyStockManagement,manageReadyAccount} from '../../mirpanel-admin/community/ready-stock-management.mjs';
import {installReplacementHold} from '../../mirpanel-admin/community/replacement-stock-hold.mjs';
import {createTeamStore} from '../../mirpanel-admin/team/team-store.mjs';
import {supportAdminFixture} from '../../scripts/support-admin-fixture.mjs';
test('one changed revision leaves other selected accounts actionable and replay is harmless', async()=>{
 const items=Array.from({length:4},()=>({id:randomUUID(),revision:0}));
 const changed=items[1].id,removed=new Set();
 const remove=async({id})=>{
  if(id===changed)throw Object.assign(Error(),{status:409});
  const replayed=removed.has(id);removed.add(id);return {deleted:true,replayed};
 };
 const first=await bulkDeleteReadyAccounts(items,remove);
 assert.equal(first.deletedCount,3);
 assert.equal(first.changedCount,3);
 assert.deepEqual(first.results.find(v=>!v.ok),{id:changed,ok:false,code:'changed'});
 assert.equal((await bulkDeleteReadyAccounts(items,remove)).changedCount,0);
 await assert.rejects(bulkDeleteReadyAccounts(Array(101).fill(items[0]),remove),{status:400});
 await assert.rejects(bulkDeleteReadyAccounts([items[0],items[0]],remove),{status:400});
});

test('bulk removal checks ownership, revision and locked accounts in PostgreSQL',async()=>{
 const f=await supportAdminFixture(),{pool,id,catalog,security}=f;
 const own={role:'owner',login:'fixture.owner'},product='ordinary',run=(items,actor=own)=>manageReadyAccount(pool,security,catalog,'owner',{action:'bulk-delete',items},actor);
 try {
  await pool.query(readFileSync('mirpanel-admin/community/ready-stock-migration.sql','utf8'));
  await ensureReadyStockManagement(pool);await installReplacementHold(pool,'account');
  const store=createTeamStore(async()=>pool),seller=await store.create(own,{login:'fixture.seller',password:'Test-Pass-123',role:'seller',products:[product]});
  await pool.query("insert into team_product_access(account_id,product_id) values($1,$2) on conflict do nothing",[seller.id,product]);
  await pool.query("insert into ready_stock_plans(product_id,plan_key,plan_signature) values($1,'one','signature')",[product]);
  const batch=id();await pool.query("insert into ready_stock_batches(id,fingerprint,actor,units) values($1,'fixture','owner',7)",[batch]);
  const items=Array.from({length:7},()=>({id:id(),revision:0}));
  for(const item of items)await pool.query("insert into ready_stock_units(id,product_id,plan_key,plan_signature,batch_id,message_cipher) values($1,$2,'one','signature',$3,$4)",
   [item.id,product,batch,security.encryptSecret(JSON.stringify({id:item.id,scope:[product,'one','signature'],account:{email:'numune@example.com',password:'Test-Pass-123'}}))]);
  await pool.query("update ready_stock_units set replacement_hold=jsonb_build_object('expiresAt',now()+interval '15 minutes') where id=$1",[items[4].id]);
  await pool.query("insert into ready_stock_management(unit_id,revision,assignment_id,user_id,paid_until,assigned_at) values($1,0,$2,'a',current_date+15,now())",[items[5].id,id()]);
  await pool.query("insert into ready_stock_management(unit_id,revision) values($1,1)",[items[3].id]);
  await pool.query("update ready_stock_units set review_reason='fixture' where id=$1",[items[6].id]);
  assert.equal((await run([items[0]],{id:seller.id,role:'seller',version:1})).results[0].code,'forbidden');
  const result=await run(items);
  assert.equal(result.changedCount,3);
  assert.deepEqual(result.results.slice(3).map(r=>r.code),['changed','reserved','assigned','review']);
  assert.equal((await run(items)).changedCount,0);
  assert.equal((await pool.query("select count(1)::int n from ready_stock_units where batch_id=$1",[batch])).rows[0].n,7);
  assert.equal((await pool.query("select count(1)::int n from public.payment_audit_log where action='ready.account_delete'")).rows[0].n,3);
 }finally{await f.close();}
});
