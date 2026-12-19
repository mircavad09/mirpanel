import test from 'node:test';
import assert from 'node:assert/strict';
import {projectPaymentHistory} from '../../mirpanel-admin/customer-payment-history.mjs';

test('payment summary counts 5 AZN funding once, while the wallet purchase remains in history',()=>{
 const rows=[
  {id:'funding',purpose:'topup',method:'card-to-card',cents:500,status:'success'},
  {id:'purchase',purpose:'purchase',method:'wallet',cents:499,status:'success'}
 ];
 const history=projectPaymentHistory(rows,'fixture',new URLSearchParams('view=final'));
 assert.deepEqual([history.summary.totalCents,history.summary.success],[500,1]);
 assert.equal(history.items.length,2);
 assert.equal(history.facets.status.success,2);
 const mixed=projectPaymentHistory([...rows,{id:'mixed',purpose:'purchase',method:'card',cents:900,externalCents:275,status:'success'}],
  'fixture',new URLSearchParams('view=final'));
 assert.deepEqual([mixed.summary.totalCents,mixed.summary.success],[775,2]);
});
