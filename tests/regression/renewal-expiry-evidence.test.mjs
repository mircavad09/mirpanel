import test from 'node:test';
import assert from 'node:assert/strict';
import {renewalExpiryEvidence} from '../../mirpanel-admin/community/renewal-expiry-evidence.mjs';
import {renewalPresentations,finalizeExistingRenewal} from '../../mirpanel-admin/community/renewal-contract.mjs';
import {createAccountOrders} from '../../mirpanel-admin/account-orders.mjs';

const now=Date.parse('2027-02-06T10:00:00Z'),period={unit:'months',count:1};
test('renewals without a previous subscription stay pending for manual verification',async()=>{
 const checkout_snapshot={items:[{renewalKind:'existing'},{renewalKind:'new-account',renewalSourceId:'known-source'}]};
 const [missing,known]=renewalPresentations(checkout_snapshot,now);
 assert.equal(missing.sourceMissing,true);
 assert.equal(missing.due,true);
 assert.equal(missing.needsReview,false);
 assert.notEqual(known.sourceMissing,true);
 assert.equal(known.due,false);
 await finalizeExistingRenewal({query(){assert.fail('Missing source cannot be extended');}},{checkout_snapshot},0,'test');
 const [held]=renewalPresentations({scheduledRenewalQueueState:'paid_waiting',items:[{renewalKind:'existing'}]},now);
 assert.equal(held.due,false);
});
test('expiry evidence selects the latest paid day and keeps Baku midnight',()=>{
 const expired=renewalExpiryEvidence({saved:'2027-01-25',deliveries:['2026-12-25T20:05:00Z'],period,now});
 assert.equal(expired.queue,'pending');
 const tomorrow=renewalExpiryEvidence({saved:'2027-02-06',now});
 assert.equal(tomorrow.releaseAt,'2027-02-06T20:00:00.000Z');
 assert.equal(tomorrow.queue,'scheduled');
 assert.equal(renewalExpiryEvidence({saved:'2027-02-06',now:Date.parse(tomorrow.releaseAt)}).queue,'pending');
 const conflict=renewalExpiryEvidence({saved:'2027-02-01',deliveries:['2027-02-01T08:00:00Z','2027-01-07T08:00:00Z'],period,now});
 assert.deepEqual(conflict.dates,{saved:'2027-02-01',delivery:'2027-02-06',chain:null});
 assert.equal(conflict.conflict,true);
 assert.equal(conflict.lastPaidOn,'2027-02-06');
 assert.equal(renewalExpiryEvidence({saved:'2027-02-01',chain:'2027-03-01',now}).lastPaidOn,'2027-03-01');
 assert.equal(renewalExpiryEvidence({now}).queue,'manual');
});

test('only the owner can reveal the latest customer-submitted password',async()=>{
 const order={id:'test-order',status:'approved',payment_confirmed:true,checkout_snapshot:{
  cartVersion:2,items:[{detailsCipher:JSON.stringify({email:'numune@example.com',password:'Test-Pass-123'}),
   fields:[{key:'email',type:'email'},{key:'password',type:'password'}]}]}};
 const api=createAccountOrders({security:{decryptSecret:value=>value},resolve:async req=>({
  userId:req.user,owned:async()=>req.user==='test-owner'?order:null,
  latestSubmittedAccount:async()=>JSON.stringify({password:'Test-Pass-123@@@'})
 })});
 const session={user:'test-owner'},listed=await api.inputs(session,order.id);
 assert.equal(listed.lines[0].fields[0].value,'numune@example.com');
 assert.equal(listed.lines[0].fields[1].masked,true);
 assert.doesNotMatch(JSON.stringify(listed),/Test-Pass-123/);
 const revealed=await api.inputs(session,order.id,{line:0,key:'password'});
 assert.equal(revealed.lines[0].fields[0].value,'Test-Pass-123@@@');
 await assert.rejects(api.inputs({user:'other'},order.id,{line:0,key:'password'}),{status:404});
});
