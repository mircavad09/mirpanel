import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('the admin push queue scans live customer messages without touching the send transaction',()=>{
 const sql=readFileSync(new URL('../../mirpanel-admin/community/admin-support-push.sql',import.meta.url),'utf8');
 assert.match(sql,/primary key\s*\(message_id,endpoint_hash\)/i);
 assert.match(sql,/where sender='customer'/i);
 assert.match(sql,/enable row level security/i);
 assert.doesNotMatch(sql,/create trigger|\bbody\b/i);
});
