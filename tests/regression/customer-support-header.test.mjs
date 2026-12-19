import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

test('customer header uses only public metadata from the latest staff message in this thread',()=>{
 const source=readFileSync('mirpanel-admin/community/private-support.mjs','utf8');
 assert.match(source,/m\.thread_id=\$1 and m\.sender='staff' and m\.deleted_at is null[^\n]*order by m\.seq desc limit 1/);
 const projection=source.match(/if\(!v\.staff\)lastStaffMessage=\{([^\n]+)\};/)?.[1];
 assert(projection);
 assert.deepEqual([...projection.matchAll(/(?:^|,)(\w+):/g)].map(match=>match[1]),['name','avatarUrl','createdAt']);
});
