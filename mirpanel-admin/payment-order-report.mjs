import {displayMoney,exactMoney} from './epinby-finance.mjs';
const DECIMAL = /^(-?)(\d+)(?:\.(\d{1,2}))?$/;

export function decimalToCents(value) {
  const text = String(value ?? "0").trim();
  const match = DECIMAL.exec(text);
  if (!match) throw new TypeError("Maliyyə məbləği düzgün decimal formatında deyil.");
  const cents = BigInt(match[2]) * 100n + BigInt((match[3] || "").padEnd(2, "0"));
  return match[1] ? -cents : cents;
}

export function centsToMoney(cents) {
  const value = BigInt(cents);
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  return `${negative ? "-" : ""}${absolute / 100n}.${String(absolute % 100n).padStart(2, "0")}`;
}

function normalizedMetric(row = {}) {
  const revenueCents = decimalToCents(row.revenue ?? 0);
  const costCents = decimalToCents(row.cost ?? 0);
  const incomplete = Number(row.missingCostCount || 0) > 0;
  const feeCents=decimalToCents(row.paymentFee??0);
  const profitCents = revenueCents - costCents-feeCents;
  return {
    ...row,
    revenue: centsToMoney(revenueCents),
    cost: centsToMoney(costCents),
    profit: incomplete ? null : centsToMoney(profitCents),
    margin: incomplete || revenueCents === 0n ? null : Number((Number(profitCents * 10000n / revenueCents) / 100).toFixed(2))
  };
}

export function normalizeFinancialStatistics(statistics = {}) {
  const normalized = normalizedMetric(statistics);
  return {
    ...normalized,
    count: Number(statistics.count || 0),
    missingCostCount: Number(statistics.missingCostCount || 0),
    estimatedCostCount: Number(statistics.estimatedCostCount || 0),
    topProduct: statistics.topProduct || "—",
    topProfitProduct: statistics.topProfitProduct || "—",
    products: (statistics.products || []).map(normalizedMetric),
    plans: (statistics.plans || []).map(normalizedMetric),
    paymentMethods: (statistics.paymentMethods || []).map(normalizedMetric),
    days: (statistics.days || []).map(normalizedMetric)
  };
}

export function aggregateSnapshotRows(rows = []) {
  let revenueCents = 0n;
  let costCents = 0n;
  let count = 0;let fee=0n;
  for (const row of rows) {
    if (!['approved', 'completed'].includes(row.status) || !row.completed_at) continue;
    revenueCents += decimalToCents(row.sale_price_snapshot ?? row.amount ?? 0);
    costCents += decimalToCents(row.cost_price_snapshot ?? 0);
    fee+=decimalToCents(row.payment_fee_snapshot??0);count += 1;
  }
  return {
    count,
    revenue: centsToMoney(revenueCents),
    cost: centsToMoney(costCents),
    paymentFee:centsToMoney(fee),profit: centsToMoney(revenueCents - costCents-fee)
  };
}

export function reportOrderFinance(order,refundCents=0,supplierLines,currentCosts){
 const conversion=order.plan_stop_snapshot;
 if(conversion?.kind==='netflix_monthly_conversion')return convertedFinance(order,conversion,refundCents,supplierLines,currentCosts);
 const report=recordedOrderFinance(order,refundCents,supplierLines,currentCosts);
 const {used,months}=order.plan_stop_snapshot??{};
 if(order.recognized_amount==null||!Number.isInteger(used)||!Number.isInteger(months)||used<1||months<used)return report;
 const recognized=decimalToCents(order.recognized_amount);
 const original=decimalToCents(report.sale_price_snapshot);
 const sale=recognized<original?recognized:original;
 const prorate=value=>value==null?null:(decimalToCents(value)*BigInt(used)+BigInt(Math.floor(months/2)))/BigInt(months);
 const adjust=row=>{
  const cost=prorate(row.cost_price_snapshot),known=prorate(row.known_cost_snapshot);
  return {...row,sale_price_snapshot:centsToMoney(sale),cost_price_snapshot:cost==null?null:centsToMoney(cost),
   known_cost_snapshot:known==null?row.known_cost_snapshot:centsToMoney(known),product_cost_snapshot:cost==null?null:centsToMoney(cost),
   profit_snapshot:cost==null?null:centsToMoney(sale-cost-decimalToCents(row.payment_fee_snapshot))};
 };
 return {...adjust(report),financeLines:report.financeLines?.length===1?report.financeLines.map(adjust):null};
}
function convertedFinance(order,conversion,refunds,supplierLines,currentCosts){
 const credit=BigInt(conversion.refundCents);
 const other=BigInt(refunds||0)>credit?BigInt(refunds)-credit:0n;
 const report=recordedOrderFinance({...order,cart_items:order.cart_items??order.checkout_snapshot?.items},other,supplierLines,currentCosts);
 const line=report.financeLines?.[conversion.index];
 const single=!(order.checkout_snapshot?.items?.length>1);
 const cancelled=order.fulfillment_cancellation?.lines?.some(l=>l.index===conversion.index&&l.quantity>0);
 const fee=decimalToCents(report.payment_fee_snapshot);
 const gross=decimalToCents(report.sale_price_snapshot);
 const revenue=gross>credit?gross-credit:0n;
 const originalCost=line?.cost_price_snapshot??(single?report.cost_price_snapshot:null);
 const months=BigInt(conversion.months);
 const oldCost=originalCost==null?null:decimalToCents(originalCost);
 const newCost=oldCost==null?null:(oldCost+months/2n)/months;
 const reduction=cancelled||newCost==null?0n:oldCost-newCost;
 const cost=report.cost_price_snapshot==null||!single&&!cancelled&&oldCost==null?null:decimalToCents(report.cost_price_snapshot)-reduction;
 const known=decimalToCents(report.known_cost_snapshot??report.cost_price_snapshot)-reduction;
 const financeLines=report.financeLines?.map((entry,index)=>{
  if(index!==conversion.index||cancelled)return entry;
  const sale=decimalToCents(entry.sale_price_snapshot)-credit;
  return {...entry,sale_price_snapshot:centsToMoney(sale),refund_snapshot:centsToMoney(credit),
   cost_price_snapshot:newCost==null?null:centsToMoney(newCost),known_cost_snapshot:centsToMoney(newCost??0n),
   profit_snapshot:newCost==null?null:centsToMoney(sale-newCost-decimalToCents(entry.payment_fee_snapshot))};
 });
 return {...report,financeLines,sale_price_snapshot:centsToMoney(revenue),refund_snapshot:centsToMoney(other+credit),
  cost_price_snapshot:cost==null?null:centsToMoney(cost),product_cost_snapshot:cost==null?null:centsToMoney(cost),
  known_cost_snapshot:centsToMoney(known),profit_snapshot:cost==null?null:centsToMoney(revenue-cost-fee)};
}

function recordedOrderFinance(order,refundCents=0,supplierLines,currentCosts){
 const result={...productFinance(order,refundCents,supplierLines,currentCosts),refund_snapshot:centsToMoney(BigInt(refundCents||0)),gross_sale_snapshot:centsToMoney(decimalToCents(order.sale_price_snapshot??order.amount))},payment=order.checkout_snapshot?.epointPayment;
 if(result.financeLines?.length){
  const original=order.cart_items||[];
  const grossTotal=original.reduce((n,line)=>n+BigInt(line.unitCents||0)*BigInt(line.quantity||0),0n);
  if(grossTotal===decimalToCents(result.gross_sale_snapshot))result.financeLines=result.financeLines.map((line,index)=>{
   const gross=BigInt(original[index].unitCents||0)*BigInt(original[index].quantity||0);
   return {...line,gross_sale_snapshot:centsToMoney(gross),refund_snapshot:centsToMoney(gross-decimalToCents(line.sale_price_snapshot))};
  });
 }
 // Immutable payment-time fee, never a balance movement or a retrospective tariff.
 let cents=order.payment_source==='epoint'&&order.payment_confirmed===true&&payment?.paid===true&&Number.isSafeInteger(payment.feeCents)&&payment.feeCents>=0?Math.max(0,payment.feeCents-Number(order.fee_refund_cents||0)):0;
 const cancellation=order.fulfillment_cancellation;
 if(cents&&cancellation?.mode==='completed_refund'&&!cancellation.full){
  const gross=decimalToCents(result.gross_sale_snapshot),revenue=decimalToCents(result.sale_price_snapshot);
  if(gross>0n)cents=Number(BigInt(cents)*revenue/gross);
 }
 if(!cents)return cancellation?.mode==='completed_refund'&&!cancellation.full?{...result,payment_fee_snapshot:'0.00'}:result;
 const fee=exactMoney(centsToMoney(cents));
 const withFee=(row,amount)=>({...row,
  payment_fee_snapshot:displayMoney(amount),payment_fee_source:payment.feeSource,

  profit_snapshot:row.profit_snapshot==null?null:displayMoney(exactMoney(row.profit_snapshot)-amount),
  product_cost_snapshot:row.cost_price_snapshot});
 const output=withFee(result,fee);
 if(result.financeLines?.length){
  const total=result.financeLines.reduce((n,row)=>n+decimalToCents(row.sale_price_snapshot),0n);let assigned=0n;
  output.financeLines=result.financeLines.map((row,index)=>{const share=index===result.financeLines.length-1?BigInt(cents)-assigned:total?BigInt(cents)*decimalToCents(row.sale_price_snapshot)/total:0n;assigned+=share;return withFee(row,exactMoney(centsToMoney(share)));});
 }
 return output;
}
function productFinance(order, refundCents = 0, supplierLines,currentCosts) {
  const current=(product,plan)=>product&&plan!=null?currentCosts?.get(JSON.stringify([product,String(plan)])):null;
  if(order.fulfillment_cancellation?.retainDeliveredCost===true&&order.fulfillment_cancellation.full){
    const historical={...order,fulfillment_cancellation:null};
    const base=productFinance(historical,0,supplierLines,currentCosts),net=productFinance(historical,refundCents,supplierLines,currentCosts);
    const lines=base.financeLines?.map((line,index)=>{
      const refunded=BigInt(order.fulfillment_cancellation.lines?.find(l=>l.index===index)?.cents||0),gross=decimalToCents(line.sale_price_snapshot),sale=gross>refunded?gross-refunded:0n;
      const cost=line.cost_price_snapshot==null?null:decimalToCents(line.cost_price_snapshot);
      return {...line,gross_sale_snapshot:centsToMoney(gross),refund_snapshot:centsToMoney(refunded),sale_price_snapshot:centsToMoney(sale),profit_snapshot:cost==null?null:centsToMoney(sale-cost)};
    });
    return {...net,fulfillment_cancellation:order.fulfillment_cancellation,financeLines:lines&&lines.reduce((n,l)=>n+decimalToCents(l.sale_price_snapshot),0n)===decimalToCents(net.sale_price_snapshot)?lines:null};
  }
  const sale = decimalToCents(order.sale_price_snapshot ?? order.amount);
  const refunded = BigInt(refundCents);
  const revenue = sale > refunded ? sale - refunded : 0n;
  const cancelled = new Map((order.fulfillment_cancellation?.lines || []).map(line => [line.index, line.quantity]));
  // Money kept from a cancelled unit is still income of that product line.
  const kept=index=>BigInt(order.fulfillment_cancellation?.lines?.find(line=>line.index===index)?.retainedCents||0);
  let cost = order.cost_price_snapshot == null ? null : decimalToCents(order.cost_price_snapshot);
  let knownCost = cost ?? 0n;
  let estimated = order.cost_source === "backfilled_current_cost";
  if(supplierLines?.size){
    const evidence=[];
    const lineResults=[];
    const details=order.cart_items||[];
    let knownExact=0n,missing=false;
    estimated=false;
    const length=Math.max(details.length,order.cost_lines_snapshot?.length||0,1,...[...supplierLines.keys()].map(i=>i+1));
    for(let index=0;index<length;index++){
      const line=order.cost_lines_snapshot?.[index], detailsLine=details[index];
      const quantity=Number(detailsLine?.quantity??line?.quantity??order.quantity??1);
      const retained=quantity-(cancelled.get(index)||0);
      if(retained<=0){lineResults.push({line:detailsLine,retained:0,cost:0n,missing:false,estimated:false});continue;}
      let lineCost=0n,unknown=false,lineEstimated=false;
      const units=(supplierLines.get(index)||[]).filter(u=>u.state==='delivered');
      if(units.length){
        const costs=units.map(u=>{
          const saved=u.supplier_charge??u.execution_quote;
          if(saved?.azn==null)unknown=true;
          // Preserve the raw charge/FX evidence. Each delivered unit contributes
          // a rounded kopek amount; line, order and report reuse that same cost.
          else{lineCost+=exactMoney(displayMoney(exactMoney(saved.azn)));lineEstimated||=['execution_quote','estimate','backfilled_current_cost'].includes(saved.source);}
          return saved??{reason:'Bu Epinby əməliyyatının qiyməti saxlanmayıb.'};
        });
        unknown||=units.length!==retained;
        if(units.length!==retained)costs.push({reason:'Bütün təhvil vahidləri üçün Epinby qiymət sübutu yoxdur.'});
        evidence.push({lineIndex:index,costs});
      }else if(line?.unitCost!=null){
        lineCost=exactMoney(line.unitCost)*BigInt(retained);
        lineEstimated=line.source==='estimate';
      }else if(length===1&&order.cost_price_snapshot!=null){
        lineCost=exactMoney(order.cost_price_snapshot)*BigInt(retained)/BigInt(quantity);lineEstimated=order.cost_source==='backfilled_current_cost';
      }else if(current(detailsLine?.productId??order.product_id,detailsLine?.sourcePlanKey??order.checkout_snapshot?.sourcePlanKey??order.canonical_plan_id)!=null){
        lineCost=exactMoney(current(detailsLine?.productId??order.product_id,detailsLine?.sourcePlanKey??order.checkout_snapshot?.sourcePlanKey??order.canonical_plan_id))*BigInt(retained);
        lineEstimated=true;
      }else {unknown=true;evidence.push({lineIndex:index,costs:[{reason:'Faktiki alışın mayası və sifariş vaxtının maya nüsxəsi yoxdur.'}]});}
      knownExact+=lineCost;missing||=unknown;estimated||=lineEstimated;
      lineResults.push({line:detailsLine,retained,cost:lineCost,missing:unknown,estimated:lineEstimated});
    }
    const profit=exactMoney(centsToMoney(revenue))-knownExact;
    const lineRevenue=lineResults.reduce((sum,{line,retained},index)=>sum+BigInt(line?.unitCents||0)*BigInt(retained)+kept(index),0n);
    // Use checkout line totals only when they reconcile to the actual order revenue.
    const financeLines=details.length&&lineResults.every(x=>x.line)&&lineRevenue===revenue?lineResults.map(({line,retained,cost,missing,estimated},index)=>({
      ...order, product_id:line.productId,product_title:line.title,plan_id:line.sourcePlanKey??line.planIndex,plan_name:line.planName,
      sale_price_snapshot:centsToMoney(BigInt(line.unitCents)*BigInt(retained)+kept(index)),
      cost_price_snapshot:missing?null:displayMoney(cost),known_cost_snapshot:displayMoney(cost),
      profit_snapshot:missing?null:displayMoney(exactMoney(centsToMoney(BigInt(line.unitCents)*BigInt(retained)+kept(index)))-cost),
      exactKnownCost:cost,estimated_cost:estimated
    })):null;
    return {...order,sale_price_snapshot:centsToMoney(revenue),cost_price_snapshot:missing?null:displayMoney(knownExact),
      known_cost_snapshot:displayMoney(knownExact),profit_snapshot:missing?null:displayMoney(profit),
      exactKnownCost:knownExact,estimated_cost:estimated,costEvidence:evidence,financeLines,
      costDetails:lineResults.filter(x=>x.retained>0).map(x=>({
        product:x.line?.title??order.product_title,plan:x.line?.planName??order.plan_name,
        quantity:x.retained,cost:x.missing?null:displayMoney(x.cost),estimated:x.estimated,
        estimatedCost:x.estimated?displayMoney(x.cost):null
      }))};
  }
  const details=order.cart_items||[];
  const hadOrderCost=cost!==null;
  const explicitLineCosts=Array.isArray(order.cost_lines_snapshot);
  const effectiveLines=explicitLineCosts||(!hadOrderCost&&currentCosts)
    ? Array.from({length:Math.max(details.length,order.cost_lines_snapshot?.length||0,1)},(_,index)=>{
      const line=details[index], snapshot=order.cost_lines_snapshot?.[index];
      const quantity=Number(snapshot?.quantity??line?.quantity??order.quantity??1);
      if(snapshot?.unitCost!=null)return {...snapshot,quantity};
      const candidate=!hadOrderCost?current(line?.productId??order.product_id,
        line?.sourcePlanKey??(details.length<=1?(order.checkout_snapshot?.sourcePlanKey??order.canonical_plan_id):null)):null;
      return {quantity,unitCost:candidate,source:candidate!=null?"estimate":null};
    }) : null;
  if (effectiveLines) {
    knownCost = 0n;
    estimated = false;
    let missing = false;
    for (const [index,line] of effectiveLines.entries()) {
      const retained = line.quantity - (cancelled.get(index) || 0);
      if (retained <= 0) continue;
      if (line.unitCost == null) missing = true;
      else {
        knownCost += decimalToCents(line.unitCost) * BigInt(retained);
        estimated ||= line.source === "estimate";
      }
    }
    cost = missing ? null : knownCost;
  } else if (cost !== null && cancelled.has(0) && order.product_id !== "__cart__") {
    const quantity = BigInt(order.quantity || 1);
    cost = (cost * (quantity - BigInt(cancelled.get(0))) + quantity / 2n) / quantity;
    knownCost = cost;
  }
  // A proven full product cancellation retains no product units. This is not
  // a missing historical cost being replaced with zero; payment fees remain.
  if(order.fulfillment_cancellation?.full===true&&refunded>=sale){cost=0n;knownCost=0n;estimated=false;}
  const lines=details.map((line,index)=>{
    const retained=Number(line.quantity)-(cancelled.get(index)||0),saved=effectiveLines?.[index];
    const lineCost=retained<=0?0n:saved?.unitCost!=null?decimalToCents(saved.unitCost)*BigInt(Math.max(0,retained)):details.length===1?cost:null;
    const lineSale=BigInt(line.unitCents||0)*BigInt(Math.max(0,retained))+kept(index);
    return {...order,product_id:line.productId,product_title:line.title,plan_id:line.sourcePlanKey??line.planIndex,plan_name:line.planName,
      sale_price_snapshot:centsToMoney(lineSale),cost_price_snapshot:lineCost===null?null:centsToMoney(lineCost),
      known_cost_snapshot:centsToMoney(lineCost??0n),profit_snapshot:lineCost===null?null:centsToMoney(lineSale-lineCost),estimated_cost:retained>0&&(saved?.source==='estimate'||!effectiveLines&&estimated)};
  });
  const costDetails=(details.length&&!(estimated&&!effectiveLines&&details.length>1)?details:[{title:order.product_title,planName:order.plan_name,quantity:order.quantity??1}]).flatMap((line,index)=>{
    const quantity=order.fulfillment_cancellation?.full&&refunded>=sale?0:Number(line.quantity)-(cancelled.get(index)||0);
    if(quantity<=0)return [];
    const computed=details.length>1&&estimated&&!effectiveLines?null:lines[index];
    const amount=computed?computed.cost_price_snapshot:cost===null?null:centsToMoney(cost);
    const estimate=computed?computed.estimated_cost:estimated;
    return [{product:line.title,plan:line.planName,quantity,cost:amount,estimated:estimate,estimatedCost:estimate?amount:null}];
  });
  const reconciles=lines.length&&lines.reduce((n,line)=>n+decimalToCents(line.sale_price_snapshot),0n)===revenue&&
    lines.reduce((n,line)=>n+decimalToCents(line.known_cost_snapshot),0n)===knownCost;
  return {
    ...order,
    sale_price_snapshot: centsToMoney(revenue),
    cost_price_snapshot: cost === null ? null : centsToMoney(cost),
    known_cost_snapshot: centsToMoney(knownCost),
    profit_snapshot: cost === null ? null : centsToMoney(revenue - cost),
    estimated_cost: estimated, costDetails,
    ...(reconciles?{financeLines:lines}:{})
  };
}
