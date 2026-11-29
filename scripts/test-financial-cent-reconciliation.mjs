import assert from 'node:assert/strict';
import {reportOrderFinance,decimalToCents} from '../mirpanel-admin/payment-order-report.mjs';
import {durationStatistics} from '../mirpanel-admin/payment-order-duration.mjs';
const completed={status:'completed',completed_at:'2026-11-29T15:42:09Z',payment_confirmed:true,currency:'AZN'};
const check=row=>{if(row.profit_snapshot!==null)assert.equal(decimalToCents(row.sale_price_snapshot)-decimalToCents(row.cost_price_snapshot)-decimalToCents(row.payment_fee_snapshot||0),decimalToCents(row.profit_snapshot));};
const charge={source:'supplier_charge',amount:'4.7500',currency:'USD',exchangeRate:'1.70',azn:'8.075'};
const supplier=new Map([[0,[{state:'delivered',supplier_charge:charge}]]]);
const ps={...completed,payment_source:'wallet',amount:'9.68',quantity:1,cart_items:[{productId:'ps',title:'PS',sourcePlanKey:'epinby_854',planName:'250 TL',unitCents:968,quantity:1}]};
const original=JSON.stringify({ps,charge});const fixed=reportOrderFinance(ps,0,supplier);assert.equal(fixed.cost_price_snapshot,'8.08');assert.equal(fixed.profit_snapshot,'1.60');check(fixed);check(fixed.financeLines[0]);
assert.equal(JSON.stringify({ps,charge}),original,'raw historic amount/currency/FX must stay unchanged');
const twice=durationStatistics([fixed,fixed],{completeCosts:true});assert.equal(twice.cost,'16.16');assert.equal(twice.profit,'3.20');
for(const method of ['card','apple-pay','google-pay','birbank']){
 const row={...completed,payment_source:'epoint',amount:'5.50',cost_price_snapshot:'2.00',checkout_snapshot:{epointPayment:{paid:true,method,feeCents:17,feeBasisPoints:300}}};
 const report=reportOrderFinance(row);assert.equal(report.payment_fee_snapshot,'0.17');assert.equal(report.profit_snapshot,'3.33');check(report);assert.equal(row.amount,'5.50');
 const wallet=reportOrderFinance({...row,payment_source:'wallet'});assert.equal(wallet.payment_fee_snapshot,undefined);assert.equal(wallet.profit_snapshot,'3.50','top-up fees must not be charged a second time at wallet purchase');
}
const cart={...completed,product_id:'__cart__',payment_source:'epoint',amount:'22.08',quantity:3,
 cart_items:[{productId:'a',title:'A',sourcePlanKey:'a1',planName:'1 aylıq',unitCents:754,quantity:2},{productId:'b',title:'B',sourcePlanKey:'b6',planName:'6 aylıq',unitCents:700,quantity:1}],
 cost_lines_snapshot:[{quantity:2,unitCost:3},{quantity:1,unitCost:2}],checkout_snapshot:{epointPayment:{paid:true,method:'birbank',feeCents:66}}};
const report=reportOrderFinance(cart);check(report);report.financeLines.forEach(check);
for(const key of ['sale_price_snapshot','cost_price_snapshot','payment_fee_snapshot','profit_snapshot'])assert.equal(report.financeLines.reduce((n,line)=>n+decimalToCents(line[key]),0n),decimalToCents(report[key]));
const stats=durationStatistics([report],{completeCosts:true});assert.deepEqual(stats.plans.map(x=>x.planId).sort(),['a1','b6']);assert.equal(stats.products.reduce((n,r)=>n+decimalToCents(r.profit),0n),decimalToCents(stats.profit));
const partial=reportOrderFinance({...cart,fulfillment_cancellation:{lines:[{index:0,quantity:1}]},fee_refund_cents:0},754);assert.equal(partial.sale_price_snapshot,'14.54');assert.equal(partial.cost_price_snapshot,'5.00');check(partial);partial.financeLines.forEach(check);
const unknown=reportOrderFinance({...cart,cost_lines_snapshot:[{quantity:2,unitCost:null},{quantity:1,unitCost:2}]});assert.equal(unknown.cost_price_snapshot,null);assert.equal(unknown.profit_snapshot,null);
const incomplete=durationStatistics([unknown],{completeCosts:true});assert.equal(incomplete.missingCostCount,1);assert.equal(incomplete.cost,'2.00');assert.equal(incomplete.profit,null);
const waiting=durationStatistics([{...report,status:'reviewing',completed_at:null}],{completeCosts:true});assert.equal(waiting.count,0);
const cancelled=reportOrderFinance({...cart,status:'cancelled',fulfillment_cancellation:{full:true,lines:[{index:0,quantity:2},{index:1,quantity:1}]}},2208);
assert.equal(cancelled.sale_price_snapshot,'0.00');assert.equal(cancelled.cost_price_snapshot,'0.00');assert.equal(cancelled.profit_snapshot,'-0.66');check(cancelled);
const combined=durationStatistics([report,cancelled],{completeCosts:true});assert.equal(combined.count,1);assert.equal(combined.cancelledCount,1);assert.equal(combined.refund,'22.08');assert.equal(combined.paymentFee,'1.32');assert.equal(combined.profit,'12.76');
const sameProduct=reportOrderFinance({...cart,id:'synthetic-one-order',cart_items:cart.cart_items.map(l=>({...l,productId:'same',title:'Same'}))});
const sameStats=durationStatistics([sameProduct],{completeCosts:true});assert.equal(sameStats.count,1);assert.equal(sameStats.products[0].count,1,'Two lines of the same cart cannot become two orders');
assert.equal(combined.products.reduce((n,p)=>n+decimalToCents(p.paymentFee),0n),132n);
assert.equal(combined.products.reduce((n,p)=>n+decimalToCents(p.refund),0n),2208n);
const fullyReturnedUnknown=reportOrderFinance({...completed,status:'cancelled',amount:'5.49',cost_price_snapshot:null,fulfillment_cancellation:{full:true,lines:[]}},549);
assert.equal(fullyReturnedUnknown.cost_price_snapshot,'0.00');assert.equal(durationStatistics([fullyReturnedUnknown],{completeCosts:true}).missingCostCount,0);
console.log('PASS: kopek identity per unit/line/order/day; immutable supplier FX, 4 methods, wallet no double fee, real cart plans, partial refund, unknown cost, pending excluded');
