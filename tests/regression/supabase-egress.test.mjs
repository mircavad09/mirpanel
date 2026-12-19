import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pollDelay} from '../../mirpanel-admin/community/public/visible-poll.js';
import {recordEgress,egressStats} from '../../mirpanel-admin/egress-stats.mjs';

test('automatic reads pause in background and slow down when idle',()=>{
 assert.equal(pollDelay(true,0),null);
 assert.equal(pollDelay(false,1),15000);
 assert.equal(pollDelay(false,120000),60000);
});
test('stock worker reads slim, bounded candidates; message attachment lists expose metadata only',()=>{
 const stock=readFileSync('mirpanel-admin/community/ready-stock.mjs','utf8').split('export async function drainReadyStock')[1].split('export async function approveCardWithReadyStock')[0];
 assert.doesNotMatch(stock,/select\s+(?:o\.)?\*/i);
 assert.match(stock,/limit 50/i);
 const chat=readFileSync('mirpanel-admin/community/private-support.mjs','utf8');
 assert.doesNotMatch(chat.match(/select m\.id,m\.seq::text,m\.client_id[^\n]+/)[0],/select[^\n]*f\.bytes as/i);
});
test('metrics contain only aggregate numbers and expire samples',()=>{
 recordEgress('pg:payment_orders',91,1,120000);
 assert.deepEqual(egressStats(120000).sources['pg:payment_orders'],{bytes:91,calls:1,unknown:0});
 assert.equal(egressStats(3720000).sources['pg:payment_orders'],undefined);
});
