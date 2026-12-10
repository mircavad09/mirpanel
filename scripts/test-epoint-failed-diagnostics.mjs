import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {shopFixture} from './shop-test-fixture.mjs';
import {verifyEpointResult,newEpointOrderId} from '../mirpanel-admin/epoint-result.mjs';
import {ensureManualTopupReservations} from '../mirpanel-admin/manual-topup-reservation.mjs';

const key='isolated-test-key';
const signed=payload=>{const data=Buffer.from(JSON.stringify(payload)).toString('base64');return Buffer.from(new URLSearchParams({data,signature:createHash('sha1').update(key+data+key).digest('base64')}).toString());};

// 1. A bank decline exposes only a log-safe code and message.
const failed=verifyEpointResult(signed({order_id:newEpointOrderId(),transaction:'te_1',amount:'5.00',status:'failed',code:'051',message:'Insufficient funds 4169738812345678',card_mask:'416973******5678',card_name:'TEST USER',rrn:'123456789012'}),'application/x-www-form-urlencoded',key);
assert.deepEqual(failed.diagnostics,{providerCode:'051',providerMessage:'Insufficient funds #'});
const logged=JSON.stringify({providerStatus:failed.status,...failed.diagnostics});
for(const secret of ['5678','TEST USER','123456789012',key])assert.ok(!logged.includes(secret),'log leaks '+secret);
assert.equal(verifyEpointResult(signed({order_id:newEpointOrderId(),transaction:'te_2',amount:'5.00',status:'failed',code:'<script>'}),'application/x-www-form-urlencoded',key).diagnostics.providerCode,null);

// 2. The manual-topup migration is skipped once applied and never waits on the
//    settlement advisory lock (the source of 55P03 during payments).
const f=await shopFixture();
try{
 await ensureManualTopupReservations(f.pool);
 const blocker=await f.pool.connect();
 try{
  await blocker.query('begin');await blocker.query('select pg_advisory_xact_lock(714025001)');
  await blocker.query('lock table mirpanel_community.wallet_topups in share mode');
  const {ensureManualTopupReservations:fresh}=await import('../mirpanel-admin/manual-topup-reservation.mjs?again');
  const t=Date.now();await fresh(f.pool);
  assert.ok(Date.now()-t<1000,'applied migration must not wait for locks');
 }finally{await blocker.query('rollback');blocker.release();}
}finally{await f.close();}
console.log('PASS: failed-callback diagnostics are log-safe; applied topup migration skips without locking.');
