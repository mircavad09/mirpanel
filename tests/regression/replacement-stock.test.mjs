import assert from 'node:assert/strict';
import test from 'node:test';
import {summarizeSoldMatches} from '../../mirpanel-admin/community/sold-stock-history.mjs';

test('counts distinct customers for an account and preserves every dated event', () => {
 const rows=[3,1,2,1].map((member,i)=>({
  email:'numune@example.com',memberNumber:String(member),customerKey:'buyer-'+member,
  type:i===0?'sale':'replacement',soldAt:`2026-02-0${i+1}T00:00:00Z`,password:'forbidden',pin:'1234'
 }));
 const {results,customerCount}=summarizeSoldMatches(rows);
 assert.equal(customerCount,1);
 assert.equal(results.length,4);
 assert.equal(results[0].soldAt,rows[3].soldAt);
 assert.ok(results.every(row=>!('password' in row)&&!('pin' in row)&&!('customerKey' in row)));
});
