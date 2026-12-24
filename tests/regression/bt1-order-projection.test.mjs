import assert from 'node:assert/strict';
import test from 'node:test';
import {readSellerOrders} from '../../mirpanel-admin/team/seller-orders.mjs';
import {adminDeliveryCompletions} from '../../mirpanel-admin/community/order-delivery.mjs';

const fields=['approved_at','fulfillment_cancellation','fulfillment_hold','rejected_at','rejection_reason'];
test('BT-1: seller lists read each optional field without converting full order rows, including legacy schemas',async()=>{
 for(const available of [[],fields,fields.slice(1,3)]){
  const done=new Error('projection inspected');
  const db={async query(sql){
   if(sql.includes('to_regclass'))return {rows:[{fields:available}]};
   assert.doesNotMatch(sql,/to_jsonb\(o\)/);
   for(const field of fields)assert.equal(sql.includes('o.'+field),available.includes(field),field);
   assert.match(sql,/o\.product_id=any\(\$1::text\[\]\)/);
   assert.match(sql,/x->>'productId'=any\(\$1::text\[\]\)/);
   assert.match(sql,/checkout_snapshot->'signature'/);
   assert.match(sql,/'planSignature'/);
   assert.match(sql,/'stockSignature'/);
   throw done;
  }};
  await assert.rejects(readSellerOrders(db,{grants:['synthetic']}),e=>e===done);
 }
});

test('BT-1: admin delivery completion polling does not serialize every historical order',async()=>{
 for(const installed of [false,true]){
  const sqls=[];
  const db={async query(sql){sqls.push(sql);return {rows:sql.includes('pg_attribute')?[{installed}]:[]};}};
  assert.deepEqual(await adminDeliveryCompletions(db,{since:new Date()}),[]);
  const main=sqls.find(sql=>sql.includes('recent.last_delivery'));
  assert.ok(main);
  assert.doesNotMatch(main,/to_jsonb\(o\)/);
  assert.equal(main.includes('o.fulfillment_cancellation'),installed);
  assert.ok(main.includes('recent.last_delivery >= $1'));
 }
});
