import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {supportDate} from '../../mirpanel-admin/community/public/support-orders.js';

test('support dates use Baku time and omit the year',()=>{
 assert.equal(supportDate('2027-01-18'),'18 yanvar');
 assert.equal(supportDate('2026-12-19T20:33:00Z'),'20 dekabr · 00:33');
 assert.equal(supportDate('2027-01-18','en'),'18 January');
 assert.equal(supportDate(null),'—');
});

test('staff header puts the order action in the three-chip strip',()=>{
 const source=readFileSync('mirpanel-admin/community/public/private-support-staff.js','utf8');
 assert.doesNotMatch(source,/btn\('Sifarişlər',/);
 assert.match(source,/summary\.append\(wallet,orders,customer\)/);
 assert.doesNotMatch(source,/pills\.push\(\['Operator'/);
});

test('authorized order details present account fields as plain text without reveal controls',()=>{
 for(const name of ['support-orders.js','order-detail-view.js']){
  const source=readFileSync('mirpanel-admin/community/public/'+name,'utf8');
  assert.match(source,/value\.type='text'/);
  assert.doesNotMatch(source,/value\.type=field\.sensitive/);
 }
});
