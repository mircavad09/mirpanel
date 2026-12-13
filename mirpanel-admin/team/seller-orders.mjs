import {signature} from '../employee-security.mjs';
import {deliveryLines} from '../community/order-delivery.mjs';
import {orderAllowed} from './team-access.mjs';
import {orderCancellationInfo} from '../order-cancellation-info.mjs';

const S='mirpanel_community.';
const day=value=>value&&new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Baku',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));
const amounts=['USD','INR','PKR'];
const statusKeys=['pending','today','all','cancelled'];
const terminal=new Set(['cancelled','canceled','refunded','returned','rejected','expired','failed']);
const pending=new Set(['approved','confirmed','pending','preparing','reviewing','new_receipt_requested']);
const amount=(value,quantity)=>value==null?null:Math.round(Number(value)*100)*quantity/100;
const safeName=value=>typeof value==='string'?value.replace(/\S+@\S+/g,'[gizlədilib]'):null;
const image=value=>typeof value==='string'&&/^(?:\/(?!\/)|https:\/\/)/.test(value)?value:'';

export function sellerOrderReport(orders,select=()=>true){
 const total={count:0};
 for(const currency of amounts)total[currency]=[0,0,0];
 for(const order of orders){
  const lines=order.lines.filter(select);
  if(!lines.length)continue;
  total.count++;
  for(const currency of amounts)for(let i=0;i<3;i++){
   const values=lines.map(line=>line.money[currency][i]);
   total[currency][i]=total[currency][i]==null||values.some(v=>v==null)?null:total[currency][i]+values.reduce((sum,v)=>sum+Math.round(v*100),0);
  }
 }
 for(const currency of amounts)total[currency]=total[currency].map(v=>v==null?null:v/100);
 return total;
}

export async function readSellerOrders(c,{account,grants,catalog,exchange,today,tab,filters}){
 const relations=(await c.query("select to_regclass('mirpanel_community.order_info_requests') info,to_regclass('mirpanel_community.team_profiles') profiles,to_regclass('mirpanel_community.team_chat_lang_choice') language,to_regclass('mirpanel_community.community_member_numbers') numbers")).rows[0];
 const {rows}=await c.query(`select o.id,o.order_code,o.status,o.completed_at,o.created_at,o.product_id,o.product_title,o.plan_name,o.quantity,o.payment_confirmed,o.checkout_snapshot,
  to_jsonb(o)->'fulfillment_cancellation' fulfillment_cancellation,to_jsonb(o)->>'rejected_at' rejected_at,to_jsonb(o)->>'rejection_reason' rejection_reason,
  coalesce(u.name,to_jsonb(o)->>'customer_name') customer, ${relations.numbers?'n.member_number::text':'null'} customer_number,
  coalesce(to_jsonb(o)->>'method_name_snapshot',m.display_name) bank,
  ${relations.info?`exists(select 1 from ${S}order_info_requests i where i.order_id=o.id and i.status='waiting_customer')`:'false'} needs_info
  from public.payment_orders o left join public.payment_methods m on m.id=o.method_id
  left join ${S}community_order_owners link on link.order_id=o.id
  left join ${S}"user" u on u.id=link.user_id
  ${relations.numbers?`left join ${S}community_member_numbers n on n.user_id=link.user_id`:''}
  where (o.product_id=any($1::text[]) or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(o.checkout_snapshot->'items')='array'
    then o.checkout_snapshot->'items' else '[]'::jsonb end) x where x->>'productId'=any($1::text[])))
  order by o.created_at desc,o.id desc`,[grants]);
 const scoped=rows.filter(o=>orderAllowed(o,grants));
 const ids=scoped.map(o=>o.id);
 const [priceRows,salesRows,auditRows,langRows]=await Promise.all([
  c.query(`select product_id,plan_signature,sell_usd,cost_usd from ${S}seller_plan_prices where account_id=$1 and product_id=any($2::text[])`,[account,grants]),
  c.query(`select target_id,product_id,plan_signature,sell_usd,cost_usd,rate_inr,rate_pkr from ${S}seller_sales where account_id=$1 and source='order' and status='active' and target_id=any($2::uuid[])`,[account,ids]),
  c.query(`select distinct on(l.target,l.action) l.target,l.action,l.actor_role,l.actor_login,
   ${relations.profiles?"nullif(trim(concat_ws(' ',p.first_name,p.last_name)),'')":'null'} name
   from ${S}team_audit_log l ${relations.profiles?`left join ${S}team_profiles p on p.account_id=l.actor_id`:''}
   where l.target=any($1::text[]) and l.action in ('order.delivery','order.problem') order by l.target,l.action,l.created_at desc,l.id desc`,[ids]),
  relations.language?c.query(`select lang from ${S}team_chat_lang_choice where account_id=$1`,[account]):{rows:[]}
 ]);
 const key=(...parts)=>JSON.stringify(parts);
 const prices=new Map(priceRows.rows.map(r=>[key(r.product_id,r.plan_signature),r]));
 const sales=new Map(salesRows.rows.map(r=>[key(r.target_id,r.product_id,r.plan_signature),r]));
 const actors=new Map(auditRows.rows.map(r=>[key(r.target,r.action),r.actor_role==='owner'?'Admin':safeName(r.name||r.actor_login)]));
 const products=catalog.products.filter(p=>grants.includes(p.id));
 const productById=new Map(products.map(p=>[p.id,p]));
 const language=langRows.rows[0]?.lang;
 const currency=language==='hi'?'INR':language==='ur'?'PKR':null;
 const orders=scoped.flatMap(o=>{
  const cancellation=o.fulfillment_cancellation;
  const state=cancellation?.full||terminal.has(o.status)?'cancelled':o.completed_at||o.status==='completed'?'completed':
   (o.payment_confirmed===true||o.status==='approved'&&o.checkout_snapshot?.epointPayment==null)&&pending.has(o.status)?o.needs_info?'info':'pending':null;
  if(!state)return [];
  const completedDay=day(o.completed_at);
  const lines=deliveryLines(o).map((line,i)=>{
   const product=productById.get(line.productId),stored=o.checkout_snapshot?.items?.[i]??o.checkout_snapshot;
   const matches=product?.plans?.filter(p=>(p.label||p.name)===line.planName);
   const sig=stored?.signature??stored?.planSignature??(matches?.length===1?signature(matches[0]):null);
   const recorded=sales.get(key(o.id,line.productId,sig));
   const price=recorded??prices.get(key(line.productId,sig));
   const sell=amount(price?.sell_usd,line.quantity),cost=amount(price?.cost_usd,line.quantity);
   const usd=[sell,cost,sell==null||cost==null?null:(Math.round(sell*100)-Math.round(cost*100))/100];
   const convert=rate=>usd.map(v=>v==null||rate==null?null:Math.round(v*100*Number(rate))/100);
   return {id:line.productId,title:line.title,plan:line.planName,quantity:line.quantity,image:image(line.image||product?.image),money:{USD:usd,
    INR:convert(recorded?recorded.rate_inr:exchange?.INR),PKR:convert(recorded?recorded.rate_pkr:exchange?.PKR)}};
  });
  const evidence=state==='cancelled'?orderCancellationInfo(o,'cancelled'):null;
  const source=cancellation?.source??evidence?.source;
  return [{id:o.id,code:o.order_code,state,createdAt:o.created_at,day:day(o.created_at),completedDay,lines,
   customer:{name:safeName(o.customer),id:o.customer_number},bank:o.bank,
   canDeliver:['pending','info'].includes(state)&&!o.checkout_snapshot?.epointPayment?.hold,
   completedBy:actors.get(key(o.id,'order.delivery')),reportedBy:actors.get(key(o.id,'order.problem')),
   cancellation:state==='cancelled'?{actor:source==='admin'||source==='owner'?'admin':source==='customer'?'customer':source==='system'||source==='verified-provider-status'?'system':null,
    reason:evidence?.reason,at:evidence?.at,returnedCents:cancellation?.refundStatus==='wallet_refunded'&&Number.isSafeInteger(cancellation.refundCents)?cancellation.refundCents:null}:null}];
 });
 const month=today.slice(0,7),yesterday=day(new Date(today+'T12:00:00+04:00').getTime()-86400000);
 const lastMonth=yesterday.slice(0,7)===month?yesterday.slice(0,7):day(new Date(month+'-01T12:00:00+04:00').getTime()-86400000).slice(0,7);
 const {search='',product='',plan='',bank='',period='all',sort='newest'}=filters;
 const searchTerm=search.trim().replace(/^№\s*/,'').toLowerCase();
 const filtered=orders.filter(o=>(!searchTerm||[o.id,o.code].some(x=>String(x).toLowerCase().includes(searchTerm)))&&
  o.lines.some(l=>(!product||product===l.id)&&(!plan||plan===l.plan))&&(!bank||bank===o.bank)&&
  (period==='all'||period==='today'&&o.day===today||period==='yesterday'&&o.day===yesterday||period==='this_month'&&o.day.startsWith(month)||period==='last_month'&&o.day.startsWith(lastMonth)));
 if(sort==='oldest')filtered.reverse();
 const lists={pending:filtered.filter(o=>['pending','info'].includes(o.state)),today:filtered.filter(o=>o.state==='completed'&&o.completedDay===today),all:filtered,cancelled:filtered.filter(o=>o.state==='cancelled')};
 const completed=orders.filter(o=>o.state==='completed'&&o.completedDay&&o.completedDay<=today);
 const reportOrders=completed.filter(o=>tab==='today'?o.completedDay===today:o.completedDay.startsWith(month));
 const breakdown=Array.from(new Map(reportOrders.flatMap(o=>o.lines).map(l=>[key(l.id,l.plan),l])).values(),l=>({title:l.title,plan:l.plan,...sellerOrderReport(reportOrders,x=>x.id===l.id&&x.plan===l.plan)}));
 const archive=[...new Set(completed.map(o=>o.completedDay.slice(0,7)))].filter(m=>m<month).sort().reverse().map(m=>({month:m,...sellerOrderReport(completed.filter(o=>o.completedDay.startsWith(m)))}));
 const items=lists[tab];
 const groups=Array.from(new Set(items.map(o=>o.day)),d=>({day:d,...sellerOrderReport(items.filter(o=>o.day===d&&o.state!=='cancelled')),count:items.filter(o=>o.day===d).length}));
 return {counts:Object.fromEntries(statusKeys.map(k=>[k,lists[k].length])),items,currency,month,groups,report:['today','all'].includes(tab)?{...sellerOrderReport(reportOrders),breakdown,archive}:null,
  options:{products:products.map(p=>({id:p.id,title:p.title})),plans:[...new Set(orders.flatMap(o=>o.lines.map(l=>l.plan)).filter(Boolean))].sort(),banks:[...new Set(orders.map(o=>o.bank).filter(Boolean))].sort()}};
}
