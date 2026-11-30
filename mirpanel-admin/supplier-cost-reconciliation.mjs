import {readEpinbyOrderCosts,displayMoney,exactMoney} from './epinby-finance.mjs';
import {decimalToCents,centsToMoney} from './payment-order-report.mjs';
// Caller supplies an explicit audited repair scope. Does not contact suppliers.
export async function reconcileActualSupplierCosts(c,ids,actor,{apply=false}={}){
 const result={matched:[],skipped:[],updated:0};if(!ids.length)return result;
 const orders=(await c.query(`select * from public.payment_orders where id=any($1::uuid[]) order by id${apply?' for update':''}`,[ids])).rows;
 const evidence=await readEpinbyOrderCosts(c,ids);
 for(const o of orders){
  if(o.cost_price_snapshot!=null){result.skipped.push({orderCode:o.order_code,reason:'known_cost_preserved'});continue;}
  const lines=o.checkout_snapshot?.cartVersion===2?o.checkout_snapshot.items:[{productId:o.product_id,sourcePlanKey:o.plan_id,quantity:o.quantity||1}];
  if(!o.payment_confirmed||o.fulfillment_cancellation||!Array.isArray(lines)||!lines.length){result.skipped.push({orderCode:o.order_code,reason:'payment_or_line_evidence_missing'});continue;}
  let missing=false,total=0n;const next=[],units=[];
  for(let i=0;i<lines.length;i++){
   const line=lines[i],saved=o.cost_lines_snapshot?.[i],q=Number(line.quantity||1);
   if(saved?.unitCost!=null){next.push(saved);total+=decimalToCents(saved.unitCost)*BigInt(q);continue;}
   const actual=(evidence.get(o.id)?.get(i)||[]).filter(u=>u.state==='delivered'&&!u.manual&&u.supplier_charge?.source==='supplier_charge'&&u.supplier_charge?.azn!=null&&String(u.supplier_charge.productId)===String(u.supplier_product_id));
   const costs=actual.map(u=>displayMoney(exactMoney(u.supplier_charge.azn)));
   if(actual.length!==q||new Set(costs).size!==1){missing=true;break;}
   next.push({...saved,quantity:q,productId:line.productId,planId:String(line.sourcePlanKey??line.planId??o.plan_id??''),unitCost:costs[0],source:'supplier_actual',providedAt:new Date().toISOString(),providedBy:actor});
   total+=decimalToCents(costs[0])*BigInt(q);units.push(...actual.map(u=>({lineIndex:i,unitId:u.unit_id,cost:u.supplier_charge})));
  }
  if(missing||!units.length){result.skipped.push({orderCode:o.order_code,reason:'actual_purchase_cost_missing'});continue;}
  const cost=centsToMoney(total),sale=decimalToCents(o.sale_price_snapshot??o.amount),entry={orderId:o.id,orderCode:o.order_code,cost,units:units.length};result.matched.push(entry);
  if(!apply)continue;
  const update=await c.query(`update public.payment_orders set cost_lines_snapshot=$2,cost_price_snapshot=$3,sale_price_snapshot=coalesce(sale_price_snapshot,amount),profit_snapshot=$4,cost_source='backfilled_historical_cost',cost_backfilled_at=clock_timestamp() where id=$1 and cost_price_snapshot is null`,[o.id,JSON.stringify(next),cost,centsToMoney(sale-total)]);
  if(update.rowCount){await c.query(`insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata) values('admin',$1,'order.supplier_actual_cost_recovered','order',$2,$3)`,[actor,o.id,{before:{cost:o.cost_price_snapshot,lines:o.cost_lines_snapshot,source:o.cost_source},after:{cost,lines:next},evidence:units}]);result.updated++;}
 }
 return result;
}
