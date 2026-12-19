import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {backfill,renewalDates,reportCsv} from '../../scripts/renewal-a4.mjs';

test('late starts with delivery, early with the old release, and both use Baku midnight',()=>{
 const row={paid_at:'2026-12-12T12:00:00Z',due_at:'2026-12-10T20:00:00Z',
  delivered_at:'2026-12-19T15:00:00Z',period_unit:'months',period_count:1};
 assert.deepEqual(renewalDates(row),{ends:'2027-01-19',lastPaid:'2027-01-18',instant:'2027-01-18T20:00:00.000Z',reason:'late: activation'});
 assert.equal(renewalDates({...row,paid_at:'2026-12-05T12:00:00Z'}).ends,'2027-01-11');
 assert.equal(renewalDates({...row,period_unit:'days',period_count:7}).ends,'2026-12-26');
 assert.equal(renewalDates({...row,paid_at:null}),null);
 assert.equal(renewalDates({...row,delivered_at:'2027-01-31T15:00:00Z'}).ends,'2027-02-28');
});

test('a dry run cannot write, drift aborts, and repeat after apply is a no-op',async()=>{
 const seed={kind:'scheduled',key:'r',order_id:'o',line:0,code:'100',product:'spotify',
  paid_at:'2026-12-12T12:00:00Z',due_at:'2026-12-10T20:00:00Z',delivered_at:'2026-12-19T15:00:00Z',
  expires_at:'2027-01-19T15:00:00Z',old_paid:'2027-01-19',linked_paid:'2027-01-18',period_unit:'months',period_count:1};
 const writes=[],events=[];
 const db={query:async(sql,params)=>{
  events.push(sql);
  if(sql.includes('union all'))return {rows:[{...seed}]};
  if(sql.startsWith('update ')){
   writes.push(sql);
   if(sql.includes('scheduled_renewals'))seed.expires_at=params[1];else if(sql.includes('subscription_renewals'))seed.linked_paid=params[1];else seed.old_paid=params[1];
  }
  return {rows:[]};
 }};
 const first=await backfill(db,{save:s=>assert.match(s,/2027-01-19/)});assert.equal(first.changes,1);
 assert.equal(writes.length,0);
 await assert.rejects(backfill(db,{apply:true,reviewed:'wrong'}),/PREVIEW_DRIFT/);
 assert.equal(events.at(-1),'rollback');assert.equal(writes.length,0);
 assert.deepEqual(await backfill(db,{apply:true,reviewed:first.digest}),{changed:1,byProduct:{spotify:1}});
 assert.equal(writes.length,3);assert.equal(seed.linked_paid,'2027-01-19');assert.equal(seed.expires_at,'2027-01-19T20:00:00.000Z');assert.equal((await backfill(db)).changes,0);
});

test('the preview exports only five fields and mutation is conditional on the reviewed plan',()=>{
 const csv=reportCsv([{code:'100',product:'spotify',oldDate:'2027-01-11',ends:'2027-01-19',reason:'late: activation',password:'SECRET'}]);
 assert.equal(csv,'order_no,product,old_date,new_date,reason\n"100","spotify","2027-01-11","2027-01-19","late: activation"\n');
 const source=readFileSync(new URL('../../scripts/renewal-a4.mjs',import.meta.url),'utf8');
 assert.match(source,/is distinct from/);
 assert.match(source,/if\(reviewed!==signature\(changes\)\)/);
});

test('a historical intraday expiry preserves the paid day; a second run keeps the same midnight',()=>{
 const row={kind:'scheduled',paid_at:'2026-12-19T17:53:00Z',due_at:'2026-12-10T20:00:00Z',
  delivered_at:'2026-12-19T17:53:00Z',period_unit:'months',period_count:1,
  expires_at:'2027-01-19T17:53:00Z',old_paid:'2027-01-19'};
 const corrected=renewalDates(row);
 assert.equal(corrected.instant,'2027-01-19T20:00:00.000Z');
 assert.equal(corrected.lastPaid,'2027-01-19');
 assert.deepEqual(renewalDates({...row,expires_at:corrected.instant,old_paid:corrected.lastPaid}),corrected);
});
