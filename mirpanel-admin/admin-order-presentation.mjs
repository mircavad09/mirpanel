import {orderArtwork} from './order-artwork.mjs';
// Read-only presentation. Unknown is never coerced to zero.
export function moneyCents(v){
 if(v===null||v===undefined||v==='')return null;
 if(typeof v!=='number'&&typeof v!=='string')return null;
 const m=/^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(String(v).trim());if(!m)return null;
 const n=BigInt(m[2])*100n+BigInt((m[3]||'').padEnd(2,'0')),value=Number(m[1]?-n:n);
 return Number.isSafeInteger(value)?value:null;
}
export function orderFinance(order,report,{completed=false,awaitingDelivery=false}={}){
 const confirmed=order.payment_confirmed===true||order.payment_source!=='epoint'&&['approved','completed'].includes(order.status);
 const payment=(report?.checkout_snapshot||order.checkout_snapshot)?.epointPayment;
 const sale=confirmed?moneyCents(order.amount):null;
 const cost=moneyCents(report?report.cost_price_snapshot:order.cost_price_snapshot);
 const estimated=report?!!report.estimated_cost:/estimate|quote|backfilled_current/.test(order.cost_source||'')||!!order.cost_lines_snapshot?.some(x=>/estimate|quote/.test(x.source||''));
 let fee=null,feeState='missing';
 if(order.payment_source==='wallet'){fee=0;feeState='not_applicable';}
 else if(confirmed&&order.payment_source==='epoint'&&payment?.paid===true&&Number.isSafeInteger(payment.feeCents)&&payment.feeCents>=0){fee=report?.payment_fee_snapshot!=null?moneyCents(report.payment_fee_snapshot):payment.feeCents;feeState='recorded';}
 else if(confirmed&&order.payment_source!=='epoint'&&order.receipt_path){fee=0;feeState='not_applicable';}
 const recordedProfit=moneyCents(report?.profit_snapshot);
 const revenue=moneyCents(report?.sale_price_snapshot??order.sale_price_snapshot??order.amount);
 const reconciled=recordedProfit!==null&&revenue!==null&&cost!==null&&fee!==null&&recordedProfit===revenue-cost-fee;
 const profit=confirmed&&cost!==null&&!estimated&&fee!==null&&reconciled?recordedProfit:null;
 const delivered=completed||!awaitingDelivery&&(order.status==='completed'||!!order.completed_at);
 const canEstimate=confirmed&&!delivered&&!order.fulfillment_cancellation&&(awaitingDelivery||['approved','preparing'].includes(order.status))&&!['cancelled','rejected','expired'].includes(order.status);
 const estimatedProfit=canEstimate&&sale!==null&&cost!==null&&cost>=0&&fee!==null&&fee>=0&&Number.isSafeInteger(sale-cost-fee)?sale-cost-fee:null;
 const costReason=cost===null?(confirmed&&!report?'Alış tamamlandıqdan sonra maya dəqiqləşəcək':'Bu sifarişin faktiki alış maya qeydi tapılmadı'):estimated?'Təxmini maya — faktiki alış xərci hələ təsdiqlənməyib':'';
 const feeReason=feeState==='not_applicable'?(order.payment_source==='wallet'?'Balansla alış':'Əl ilə köçürmə — bu sifarişdə ayrıca onlayn komissiya yoxdur'):fee===null?(confirmed?'Bu ödənişin komissiya qeydi tapılmadı':'Ödəniş təsdiqləndikdən sonra dəqiqləşəcək'):'';
 return {saleCents:sale,costCents:cost,feeCents:fee,profitCents:profit,estimatedProfitCents:estimatedProfit,profitKind:canEstimate?'estimated':'net',estimated,feeState,costReason,feeReason,
  profitReason:profit!==null?'':!confirmed?'Ödəniş hələ təsdiqlənməyib':cost===null||estimated?'Faktiki maya təsdiqləndikdən sonra hesablanacaq':fee===null?'Komissiya qeydi tamamlandıqdan sonra hesablanacaq':recordedProfit!==null?'Maliyyə qeydləri tutuşdurulmalıdır':'Yekun maliyyə hesabatı hələ hazırlanmayıb'};
}
export function orderShare(order,catalog,delivered=false){
 const confirmed=order.payment_confirmed===true||order.payment_source!=='epoint'&&['approved','completed'].includes(order.status),cancelled=!!order.fulfillment_cancellation||['cancelled','rejected','expired'].includes(order.status);
 const title=cancelled?'Sifariş tamamlanmayıb':!confirmed?'Ödəniş gözlənilir':delivered?'Uğurla təhvil verildi!':'Yeni sifariş!';
 // Intentionally construct a new allowlisted object. Never serialize order,
 // customer, details, costs, codes, supplier responses or internal references.
 return {title,paid:confirmed&&!cancelled,delivered:confirmed&&!cancelled&&delivered,amountCents:moneyCents(order.amount),currency:order.currency||'AZN',
  items:orderArtwork(order,catalog).map(({title,planName,quantity})=>({title,plan:planName,quantity}))};
}
