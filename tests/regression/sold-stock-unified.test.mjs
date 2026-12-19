import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {summarizeSoldMatches,replacementChain} from '../../mirpanel-admin/community/sold-stock-history.mjs';

test('sold search and browsing use the same actionable record renderer',()=>{
 const ui=readFileSync(new URL('../../mirpanel-admin/public/ready-stock-browser.js',import.meta.url),'utf8');
 assert.doesNotMatch(ui,/for\(const sale of results/);
 assert.match(ui,/fresh=record\(row\)/);
});

test('only original sales count towards duplicate customer warnings',()=>{
 const sale=(id,type,customerKey,extra={})=>({id,eventId:id,type,customerKey,email:'fixture@example.com',orderCode:id,...extra});
 const {warnings}=summarizeSoldMatches([
  sale('100','sale','one'),sale('101','sale','two'),sale('102','replacement','three')
 ]);
 assert.deepEqual(warnings,[{kind:'duplicate',email:'fixture@example.com',customers:2,sales:2,replacements:1,orderCodes:['100','101']}]);
 assert.deepEqual(summarizeSoldMatches([sale('100','sale','one'),sale('102','replacement','two')]).warnings,[]);
 assert.deepEqual(summarizeSoldMatches([sale('100','sale','one',{shared:{occupied:2,limit:5}})]).warnings,
  [{kind:'shared',email:'fixture@example.com',occupied:2,limit:5}]);
});


test('A → B → C identifies outgoing and incoming links and preserves the chain',()=>{
 const edges=[
  {eventId:'ab',fromId:'a',toId:'b',from:'a@example.com',to:'b@example.com',orderCode:'100'},
  {eventId:'bc',fromId:'b',toId:'c',from:'b@example.com',to:'c@example.com',orderCode:'100'}
 ];
 const [a,b,c]=['a','b','c'].map(id=>replacementChain(edges,{id,email:id+'@example.com'}));
 assert.equal(a.before,null);assert.equal(a.after.to,'b@example.com');
 assert.equal(b.before.from,'a@example.com');assert.equal(b.after.to,'c@example.com');
 assert.equal(c.before.from,'b@example.com');assert.equal(c.after,null);assert.equal(c.flow.length,2);
});
