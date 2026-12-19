import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('replacement checkout hold expires for both open reservation states',()=>{
 const source=readFileSync(new URL('../../mirpanel-admin/community/problem-stock.mjs',import.meta.url),'utf8');
 assert.match(source,/p\.status in \('reserved','reviewing'\) and p\.expires_at>clock_timestamp\(\)/);
});
