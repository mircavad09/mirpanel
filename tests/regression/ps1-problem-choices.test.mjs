import test from 'node:test';
import assert from 'node:assert/strict';
import {problemChoices} from '../../mirpanel-admin/community/support-problem-form.mjs';
test('PS-1: owned paid products include pending units without a delivery or expiry',async()=>{
 const id='00000000-0000-4000-8000-000000000001';
 const row={id,order_code:'101',status:'approved',product_id:'test',product_title:'Synthetic',plan_name:'1 ay',quantity:2,deliveries:[]};
 const c={async query(sql,args){return {rows:sql.includes('jsonb_agg')&&args[0]==='fixture'?[row]:[{present:false}]}}};
 assert.deepEqual((await problemChoices(c,'fixture')).map(x=>[x.productLineId,x.state]),[[id+':0:0','preparing'],[id+':0:1','preparing']]);
});
