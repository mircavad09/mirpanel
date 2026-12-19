import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renewalCard} from '../../mirpanel-admin/community/public/renewal-card.js';

test('held and due renewal cards use the real order for problem reporting',()=>{
 const orderId='e2ed30d5-35d5-45a0-82ea-50db227470ad';
 const row={orderId,title:'Spotify',dueAt:'2026-12-11T20:00:00Z',orderCode:'100'};
 for(const state of ['paid_waiting','awaiting_delivery'])
  assert.match(renewalCard({...row,state}),new RegExp('data-renewal-problem="'+orderId+'"'));
 assert.doesNotMatch(renewalCard({...row,state:'delivered'}),/data-renewal-problem/);
 assert.doesNotMatch(renewalCard({...row,orderId:null,state:'paid_waiting'}),/data-renewal-problem/);
 assert.match(renewalCard({orderCode:'100',state:'paid_waiting'}),/data-renewal-problem="100"/);
});
