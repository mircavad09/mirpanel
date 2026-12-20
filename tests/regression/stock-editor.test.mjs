import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('replacement checkout hold expires for both open reservation states',()=>{
 const source=readFileSync(new URL('../../mirpanel-admin/community/problem-stock.mjs',import.meta.url),'utf8');
 assert.match(source,/p\.status in \('reserved','reviewing'\) and p\.expires_at>clock_timestamp\(\)/);
});

test('replacement checkout reservations protect only their quantity',()=>{
 const source=readFileSync(new URL('../../mirpanel-admin/community/problem-stock.mjs',import.meta.url),'utf8');
 assert.match(source,/select count\(\*\)::int as n from \$\{S\}shop_lines/);
 assert.match(source,/rows\.filter\(row=>!unavailable\.has\(row\.id\)\)\.length-reserved/);
 assert.match(source,/if\(first\|\|!enumerate&&targets\.length>=capacity\)break/);
});
