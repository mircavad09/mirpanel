import assert from 'node:assert/strict';
import test from 'node:test';
import * as stock from '../../mirpanel-admin/community/netflix-room-stock.mjs';

test('a Netflix room conflict reveals order details only to the operator',()=>{
 const room={room_name:'2',period:{expiresOn:'2027-02-26',months:3},order_code:'14638',customer_name:'Fixture only'};
 assert.deepEqual(stock.netflixRoomBlock(room,'owner'),{reason:'2-ci otaq №14638 sifarişindədir · 3 ay · 26 fevrala qədər',orderCode:'14638'});
 assert.deepEqual(stock.netflixRoomBlock(room,'team-seller:fixture'),{reason:'This room is still in use until 26 Feb.'});
 assert.deepEqual(stock.netflixRoomBlock({...room,order_code:null,legacy_order_number:'14638'},'owner'),{reason:'2-ci otaq №14638 sifarişindədir · 3 ay · 26 fevrala qədər',orderCode:'14638',legacyOrder:true});
});
