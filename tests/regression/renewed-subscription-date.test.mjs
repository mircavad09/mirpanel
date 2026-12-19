import assert from 'node:assert/strict';
import {test} from 'node:test';
import {renewedSubscriptionTerm} from '../../mirpanel-admin/community/renewal-contract.mjs';
import {inheritedRenewalInputs,customerOrderInputs} from '../../mirpanel-admin/customer-order-inputs.mjs';

test('completed renewals use the new term; pending renewals use the current term',()=>{
 const base={expiresOn:'2026-12-11',days:0};
 const renewal={state:'delivered',base_expires_on:'2026-12-11',expires_at:'2027-01-18T20:00:00.000Z',delivered_at:'2026-12-19T12:00:00.000Z'};
 assert.deepEqual(renewedSubscriptionTerm(base,renewal,'2026-12-19'),{expiresOn:'2027-01-19',days:31,progress:100});
 assert.equal(renewedSubscriptionTerm(base,{...renewal,state:'paid_waiting'},'2026-12-05').expiresOn,'2026-12-11');
 assert.equal(renewedSubscriptionTerm(base,{...renewal,expires_at:'2027-01-10T20:00:00.000Z'},'2027-01-11').days,0);
});

test('renewal inherits only owner-scoped same-product inputs; passphrase stays masked until requested',async()=>{
 const renewal={id:'new',status:'completed',order_code:'200',product_id:'spotify',checkout_snapshot:{renewalKind:'existing',renewalOrderCode:'100',renewalSourceLine:1}};
 const source={id:'original',status:'completed',order_code:'100',product_id:'spotify',checkout_snapshot:{
  fields:[{type:'email',key:'email'},{type:'password',key:'password'}],
  detailsCipher:JSON.stringify({email:'numune@example.com',password:'Test-Pass-123'})
 }};
 const security={decryptSecret:v=>v};
 const scoped={byCode:async code=>code==='100'?source:null,latestAccount:async()=>JSON.stringify({password:'Test-Pass-123@@@'})};
 const inherited=await inheritedRenewalInputs(renewal,scoped,security);
 assert.equal(customerOrderInputs(renewal,security,null,null,inherited)[0].fields[1].masked,true);
 assert.equal(customerOrderInputs(renewal,security,{line:0,key:'password'},null,inherited)[0].fields[0].value,'Test-Pass-123@@@');
 assert.equal((await inheritedRenewalInputs(renewal,{byCode:async()=>null},security)).size,0);
 assert.equal((await inheritedRenewalInputs({...renewal,product_id:'prime'},scoped,security)).size,0);
 assert.equal((await inheritedRenewalInputs({...renewal,fulfillment_hold:'renewal_scheduled'},scoped,security)).size,0);
 const operator={...renewal,checkout_snapshot:{renewalKind:'new-account'}};
 assert.equal((await inheritedRenewalInputs(operator,scoped,security)).size,0);
 assert.equal((await inheritedRenewalInputs(operator,{...scoped,completedRenewalSource:async()=>renewal.checkout_snapshot},security)).size,1);
});
