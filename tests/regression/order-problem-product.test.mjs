import test from 'node:test';
import assert from 'node:assert/strict';
import {selectProblemProduct} from '../../mirpanel-admin/team/order-problem-product.mjs';

test('problem scope validates ownership of selected order line and account slot',()=>{
 const order={id:'fixture',product_title:'Synthetic',quantity:2,plan_name:'1 month'};
 assert.throws(()=>selectProblemProduct(order),{status:400});
 assert.throws(()=>selectProblemProduct(order,'foreign:0:0'),{status:400});
 assert.throws(()=>selectProblemProduct(order,'fixture:1:0'),{status:400});
 assert.equal(selectProblemProduct(order,'fixture:0:1').unit,1);
 assert.equal(selectProblemProduct({...order,quantity:1}).id,'fixture:0:0');
});
