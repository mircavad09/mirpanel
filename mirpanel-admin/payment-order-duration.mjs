import { bakuDate } from "./payment-order-lifecycle.mjs";
import { aggregateSnapshotRows, centsToMoney, decimalToCents, normalizeFinancialStatistics } from "./payment-order-report.mjs";

// Persisted duration wins. Parsing is only for orders created before that field existed.
export function orderDuration(row = {}) {
  const structured = row.duration_months ?? row.durationMonths;
  if (structured !== null && structured !== undefined && structured !== "") {
    const months = Number(structured);
    if (Number.isSafeInteger(months) && months > 0) return String(months);
  }
  const label = String(row.plan_name ?? row.planName ?? "").normalize("NFKC").toLocaleLowerCase("az-AZ");
  const match = /(?:^|[^\p{L}\p{N}])([1-9]\d*)\s*ay(?:l[ıi]q)?(?=$|[^\p{L}\p{N}])/u.exec(label);
  const months = Number(match?.[1]);
  return Number.isSafeInteger(months) && months > 0 ? String(months) : "other";
}

export function durationOptions(rows = []) {
  return [...new Set(rows.map(orderDuration))]
    .sort((a, b) => a === "other" ? 1 : b === "other" ? -1 : Number(a) - Number(b))
    .map((value) => ({ value, label: value === "other" ? "Digər" : `${value} aylıq` }));
}

export function normalizeDurationFilter(value, legacyPlanName = "") {
  const text = String(value ?? "").trim();
  if (text === "other") return text;
  if (/^[1-9]\d*$/.test(text) && Number.isSafeInteger(Number(text))) return String(Number(text));
  return legacyPlanName ? orderDuration({ plan_name: legacyPlanName }) : "";
}

// A duration can span many full plan labels. Use the existing immutable finance
// snapshots and decimal aggregation, never current prices or new financial writes.
export function durationStatistics(rows = [], { includeMethods = false, completeCosts = false, includeBreakdown = true } = {}) {
  const completed = rows.filter((row) => ["approved", "completed", ...(completeCosts?["cancelled"]:[])].includes(row.status) && row.completed_at);
  const metric = (items) => {
    const orderCount=rows=>new Set(rows.map(row=>row.id??row)).size;
    const known = items.filter((row) => row.cost_price_snapshot !== null && row.cost_price_snapshot !== undefined);
    const sale = known.reduce((sum, row) => sum + decimalToCents(row.sale_price_snapshot ?? row.amount ?? 0), 0n);
    const profit = known.reduce((sum, row) => sum + decimalToCents(row.profit_snapshot ?? 0), 0n);
    const missingCostCount = orderCount(items.filter(row=>row.cost_price_snapshot==null));
    const totals = aggregateSnapshotRows(items.map(row=>row.status==='cancelled'?{...row,status:'completed'}:row));
    totals.count=orderCount(items.filter(row=>row.status!=='cancelled'));
    totals.cancelledCount=orderCount(items.filter(row=>row.status==='cancelled'));
    totals.refund=centsToMoney(items.reduce((n,row)=>n+decimalToCents(row.refund_snapshot||0),0n));
    totals.grossRevenue=centsToMoney(items.reduce((n,row)=>n+decimalToCents(row.gross_sale_snapshot??row.sale_price_snapshot??row.amount),0n));
    if (completeCosts) {
      const costCents=items.reduce((sum,row)=>sum+decimalToCents(row.known_cost_snapshot ?? row.cost_price_snapshot),0n);
      totals.cost = centsToMoney(costCents);
      totals.profit = missingCostCount ? null : centsToMoney(decimalToCents(totals.revenue)-costCents-decimalToCents(totals.paymentFee||0));
    }
    return { ...totals, missingCostCount, estimatedCostCount: orderCount(items.filter(row=>row.estimated_cost)),
      profitMargin: sale === 0n ? null : Number((Number(profit) / Number(sale) * 100).toFixed(2)) };
  };
  const group = (key, metadata, source=completed) => {
    const groups = new Map();
    for (const row of source) {
      const id = key(row);
      if (!groups.has(id)) groups.set(id, { metadata: metadata(row), rows: [] });
      groups.get(id).rows.push(row);
    }
    return [...groups.values()].map((item) => ({ ...item.metadata, ...metric(item.rows) }));
  };
  const days = group((row) => bakuDate(new Date(row.completed_at)), (row) => ({ date: bakuDate(new Date(row.completed_at)) }));
  days.sort((a, b) => b.date.localeCompare(a.date));
  const totals = { ...metric(completed), days };
  if (!includeBreakdown) return normalizeFinancialStatistics(totals);
  totals.estimatedCost=centsToMoney(completed.reduce((sum,row)=>sum+(row.costDetails||[])
    .reduce((amount,line)=>amount+decimalToCents(line.estimatedCost),0n),0n));
  const reportLines=completed.flatMap(row=>row.financeLines??[row]);
  const products = group((row) => JSON.stringify([row.product_id, row.product_title]),
    (row) => ({ productId: row.product_id, title: row.product_title }),reportLines);
  products.sort((a, b) => b.count - a.count || String(a.title).localeCompare(String(b.title), "az"));
  const plans = group((row) => JSON.stringify([row.product_id, row.product_title, row.plan_id, row.plan_name]),
    (row) => ({ productId: row.product_id, productTitle: row.product_title, planId: row.plan_id, planName: row.plan_name }),reportLines);
  plans.sort((a, b) => b.count - a.count || String(a.productTitle).localeCompare(String(b.productTitle), "az") || String(a.planName).localeCompare(String(b.planName), "az"));
  const paymentMethods = includeMethods ? group(
    row => row.payment_source === "wallet" ? "wallet" : JSON.stringify([row.method_id, row.method_name_snapshot, row.method_last4_snapshot]),
    row => ({ methodId: row.payment_source === "wallet" ? null : row.method_id, label: row.payment_source === "wallet" ? "MirPanel balansı" : (row.method_name_snapshot || "Ödəniş üsulu") +
      (row.method_last4_snapshot ? ` •••• ${row.method_last4_snapshot}` : "") })
  ).sort((a,b) => Number(b.revenue)-Number(a.revenue) || a.label.localeCompare(b.label,"az")) : [];
  const knownProducts = new Map();
  for (const row of completed) {
    if (row.cost_price_snapshot === null || row.cost_price_snapshot === undefined) continue;
    const key = JSON.stringify([row.product_id, row.product_title]);
    const item = knownProducts.get(key) || { title: row.product_title, sale: 0n, profit: 0n };
    item.sale += decimalToCents(row.sale_price_snapshot ?? row.amount ?? 0);
    item.profit += decimalToCents(row.profit_snapshot ?? 0);
    knownProducts.set(key, item);
  }
  const topProfit = [...knownProducts.values()].filter((item) => item.sale > 0n)
    .sort((a, b) => a.profit === b.profit ? String(a.title).localeCompare(String(b.title), "az") : a.profit > b.profit ? -1 : 1);
  return normalizeFinancialStatistics({ ...totals, products, plans, paymentMethods,
    topProduct: products[0]?.title || "—", topProfitProduct: topProfit[0]?.title || "—" });
}
