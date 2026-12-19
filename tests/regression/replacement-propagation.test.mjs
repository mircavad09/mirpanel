import test from 'node:test';
import assert from 'node:assert/strict';
import {replacementChain,summarizeSoldMatches} from '../../mirpanel-admin/community/sold-stock-history.mjs';
test('sold search counts active and problematic replacement accounts independently',()=>{
 const base={email:'numune@example.com',customerKey:'buyer',soldAt:'2026-12-15'};
 const data=summarizeSoldMatches([
 {...base,id:'a',saleKey:'one',type:'replaced',chain:{after:{to:'replacement@example.com'}}},
 {...base,id:'b',saleKey:'two',type:'replacement',chain:{before:{from:'old@example.com'}}},
 {...base,id:'c',saleKey:'three',type:'sale'}
 ]);
 assert.deepEqual(data.accountSummary,[{email:base.email,sales:3,problem:1,active:2,replacements:1}]);
});
