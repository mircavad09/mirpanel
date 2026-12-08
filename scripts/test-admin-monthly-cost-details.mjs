import assert from 'node:assert/strict';
import {reportOrderFinance} from '../mirpanel-admin/payment-order-report.mjs';
import {durationStatistics} from '../mirpanel-admin/payment-order-duration.mjs';

const costs=new Map([[JSON.stringify(['test','stable']),'2.35'],[JSON.stringify(['test','zero']),'0.00']]);
const base={id:'one',status:'completed',completed_at:'2026-12-01T08:00:00Z',product_id:'test',
 product_title:'Sınaq məhsulu',plan_name:'Sınaq paketi',amount:'3.00',quantity:2,checkout_snapshot:{sourcePlanKey:'stable'}};
const historical=reportOrderFinance({...base,cost_price_snapshot:'1.60'},0,undefined,costs);
assert.equal(historical.cost_price_snapshot,'1.60');
assert.equal(historical.estimated_cost,false);
const estimated=reportOrderFinance(base,0,undefined,costs);
assert.equal(estimated.cost_price_snapshot,'4.70');
assert.equal(estimated.profit_snapshot,'-1.70');
assert.deepEqual(estimated.costDetails,[{product:'Sınaq məhsulu',plan:'Sınaq paketi',quantity:2,cost:'4.70',estimated:true,estimatedCost:'4.70'}]);
const missing=reportOrderFinance({...base,id:'unknown',checkout_snapshot:{}},0,undefined,costs);
assert.equal(missing.cost_price_snapshot,null);
assert.equal(durationStatistics([estimated,missing],{completeCosts:true}).profit,null);
const zero=reportOrderFinance({...base,id:'zero',checkout_snapshot:{sourcePlanKey:'zero'}},0,undefined,costs);
assert.equal(zero.cost_price_snapshot,'0.00');
const mixed=reportOrderFinance({...base,product_id:'__cart__',amount:'8.00',cart_items:[
 {productId:'test',sourcePlanKey:'stable',title:'A',planName:'1 ay',quantity:1,unitCents:400},
 {productId:'test',sourcePlanKey:'unknown',title:'A',planName:'3 ay',quantity:1,unitCents:400}
 ],cost_lines_snapshot:[{quantity:1,unitCost:null},{quantity:1,unitCost:'1.65',source:'historical'}]},0,undefined,costs);
assert.equal(mixed.cost_price_snapshot,'4.00');
assert.equal(mixed.financeLines[1].estimated_cost,false);
const totals=durationStatistics([mixed,estimated],{completeCosts:true});
assert.equal(totals.estimatedCost,'7.05');
assert.equal(totals.estimatedCostCount,1); // Both synthetic rows share the same order identity.
assert.ok(totals.plans.some(p=>p.profit==='-1.70'));
console.log('PASS immutable saved cost, exact AZN, real zero, missing cost, mixed lines, negative result and estimated total');
