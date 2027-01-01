import {orderResponseTimes,compareResponseOrders} from './order-info-state.mjs';
import {customerStatus,deliveryLines} from '../community/order-delivery.mjs';
import {sellerPlanSignature} from './seller-sale-hook.mjs';
import {orderAllowed} from './team-access.mjs';
import {orderCancellationInfo} from '../order-cancellation-info.mjs';
import {maskedSellerAccount,sellerAccountFields,sellerDeliveryText,sellerOrderSnapshot,ownSellerDelivery} from './seller-order-account.mjs';
import {readProductMessages} from '../community/ready-stock-product-messages.mjs';
import {completionActors} from './team-v2.mjs';
import {renewalPresentations} from '../community/renewal-contract.mjs';
import {spotifyDateWaiting,spotifyOwnOrder,spotifyPair,spotifyClaimRows,spotifyReadyToRenew,spotifyVisibility} from './spotify-two-sellers.mjs';

const S='mirpanel_community.';
const bakuDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Baku',year:'numeric',month:'2-digit',day:'2-digit'});
const day=value=>value&&bakuDay.format(new Date(value));
const amounts=['USD','INR','PKR'];
const statusKeys=['pending','waiting','today','all','cancelled'];
const terminal=new Set(['cancelled','canceled','refunded','returned','rejected','expired','failed']);
const amount=value=>value==null?null:Math.round(Number(value)*100)/100;
const safeName=value=>typeof value==='string'?value.replace(/\S+@\S+/g,'[gizlədilib]'):null;
export function completedByName(delivery,auditName,{strict=false}={}){
 const actor=delivery?.actor??'';
 if(strict&&/^(?:owner:[^:]+|admin)$/.test(actor))return 'Admin';
 if(/^(?:stock|card|wallet|supplier):auto$/.test(actor))return 'Avtomatik';
 const name=safeName(delivery?.name)||safeName(auditName);
 if(name)return name;
 if(strict)return null;
 if(/^(?:team-seller|seller):/.test(actor))return 'Satıcı';
 if(/^team-staff:/.test(actor))return 'İşçi';
 return 'Admin';
}
const image=value=>{
 if(typeof value!=='string'||!value||value.startsWith('//'))return '';
 if(/^\/(?!\/)/.test(value)&&!/^\/(?:uploads|assets|images)\//.test(value))return value;
 try{const u=new URL(value,'https://mirpanel.com/');return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';}catch{return '';}
};

export function sellerOrderReport(orders,select=()=>true,estimate=false){
 const total={count:0,unpriced:0};
 for(const currency of amounts)total[currency]=[0,0,0];
 for(const order of orders){
  const lines=order.lines.filter(line=>select(line)&&(estimate||line.sale));
  if(!lines.length)continue;
  total.count++;
  if(lines.some(line=>line.money.USD[2]==null))total.unpriced++;
  for(const currency of amounts)for(let i=0;i<3;i++){
   const values=lines.map(line=>line.money[currency][i]);
   total[currency][i]+=values.reduce((sum,v)=>sum+(v==null?0:Math.round(v*100)),0);
  }
 }
 for(const currency of amounts)total[currency]=total[currency].map(v=>v==null?null:v/100);
 return total;
}

export async function readSellerOrders(c,{account,grants,catalog,exchange,today,tab,filters,security,releaseSummary,readPage}){
 const relations=(await c.query("select array(select attname::text from pg_attribute where attrelid=to_regclass('public.payment_orders') and not attisdropped and attname in ('approved_at','payment_source','fulfillment_cancellation','fulfillment_hold','rejected_at','rejection_reason')) fields,to_regclass('mirpanel_community.order_info_requests') info,to_regclass('mirpanel_community.team_profiles') profiles,to_regclass('mirpanel_community.team_chat_lang_choice') language,to_regclass('mirpanel_community.community_member_numbers') numbers,to_regclass('mirpanel_community.customer_order_deliveries') deliveries,to_regclass('mirpanel_community.shop_lines') shop,to_regclass('mirpanel_community.ready_stock_product_messages') templates,to_regclass('mirpanel_community.seller_tasks') tasks,to_regclass('mirpanel_community.team_product_access') access")).rows[0];
 // Avoid serializing the whole payment row five times per visible order.
 // Field names are fixed here, not supplied by the caller. Legacy fixtures may lack them.
 const optionalText=field=>relations.fields.includes(field)?"(to_jsonb(o."+field+")#>>'{}')":"null::text";
 const mixedSpotify=o=>spotifyOwnOrder(o)&&deliveryLines(o).length>1;
 // The summary pass needs line metadata, never saved credentials or raw callbacks.
 const {rows}=await c.query(`select o.id,o.order_code,o.status,o.completed_at,o.created_at,${optionalText('approved_at')} approved_at,o.product_id,o.product_title,o.plan_name,o.quantity,o.payment_confirmed,${optionalText('payment_source')} payment_source,
  jsonb_build_object('cartVersion',z.checkout_snapshot->'cartVersion','lineId',z.checkout_snapshot->'lineId',
   'signature',z.checkout_snapshot->'signature','planSignature',z.checkout_snapshot->'planSignature','stockSignature',z.checkout_snapshot->'stockSignature',
   'tokenPurchaseCount',z.checkout_snapshot->'tokenPurchaseCount','quantity',z.checkout_snapshot->'quantity',
   'image',z.checkout_snapshot->'image','productName',z.checkout_snapshot->'productName','planName',z.checkout_snapshot->'planName','deliveryType',z.checkout_snapshot->'deliveryType',
   'scheduledRenewalDueAt',z.checkout_snapshot->'scheduledRenewalDueAt','scheduledRenewalQueueState',z.checkout_snapshot->'scheduledRenewalQueueState','recoveredRenewal',z.checkout_snapshot->'recoveredRenewal',
   'epointPayment',jsonb_build_object('state',z.checkout_snapshot#>'{epointPayment,state}','hold',z.checkout_snapshot#>'{epointPayment,hold}','confirmedAt',z.checkout_snapshot#>'{epointPayment,confirmedAt}',
    'providerStatus',z.checkout_snapshot#>'{epointPayment,providerStatus}','providerCode',z.checkout_snapshot#>'{epointPayment,providerCode}','cancellationInfo',z.checkout_snapshot#>'{epointPayment,cancellationInfo}','cancelled',z.checkout_snapshot#>'{epointPayment,cancelled}','attemptAbandoned',z.checkout_snapshot#>'{epointPayment,attemptAbandoned}'),
   'items',(select jsonb_agg((select jsonb_object_agg(k,x->k) from unnest(array['signature','planSignature','stockSignature','productId','productName','title','image','planName','quantity','lineId','deliveryType','renewalKind','renewalOrderCode','renewalDueAt','renewalTimeSource','renewalExpiresOn','renewalBaseExpiresOn','renewalScheduleId','renewalSourceId','previousSubscriptionId','previousOrderCode','netflixPurchase','renewalTimingVersion']) k where x ? k) order by n)
    from jsonb_array_elements(case when jsonb_typeof(z.checkout_snapshot->'items')='array' then z.checkout_snapshot->'items' else '[]'::jsonb end) with ordinality i(x,n))) checkout_snapshot,
  ${relations.fields.includes('fulfillment_cancellation')?'o.fulfillment_cancellation':'null::jsonb'} fulfillment_cancellation,${optionalText('fulfillment_hold')} fulfillment_hold,${optionalText('rejected_at')} rejected_at,${optionalText('rejection_reason')} rejection_reason,
  ${relations.numbers?'n.member_number::text':'null'} customer_number,
  ${relations.info?`exists(select 1 from ${S}order_info_requests i where i.order_id=o.id and i.status='waiting_customer')`:'false'} needs_info,
  ${relations.info?`(select max(i.updated_at) from ${S}order_info_requests i where i.order_id=o.id and i.status='customer_updated' and i.reason='password')`:'null'} password_updated_at
  from public.payment_orders o
  -- One unpacked copy per order: every reading of the stored column would unpack the whole document again.
  cross join lateral(select o.checkout_snapshot||'{}'::jsonb checkout_snapshot offset 0) z
  left join ${S}community_order_owners link on link.order_id=o.id
  ${relations.numbers?`left join ${S}community_member_numbers n on n.user_id=link.user_id`:''}
  where (o.product_id=any($1::text[]) or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(z.checkout_snapshot->'items')='array'
    then z.checkout_snapshot->'items' else '[]'::jsonb end) x where x->>'productId'=any($1::text[])))
  and (o.status is distinct from 'completed' ${relations.fields.includes('fulfillment_cancellation')?'or o.fulfillment_cancellation is not null':''}
   or o.id::text in (select a.target from ${S}team_audit_log a where a.actor_id=$2::uuid and a.action in ('order.delivery','order.problem'))
   ${relations.deliveries?`or o.id in (select d.order_id from ${S}customer_order_deliveries d where d.actor in ('seller:'||$2::uuid::text,'team-seller:'||$2::uuid::text))`:''})
  order by o.created_at desc,o.id desc`,[grants,account]);
 const scoped=[...new Map(rows.filter(o=>orderAllowed(o,grants)||mixedSpotify(o)).map(o=>[o.id,o])).values()];
 const ids=scoped.map(o=>o.id);
 const pair=grants.includes('spotify')?await spotifyPair(c):[];
 const claims=grants.includes('spotify')?await spotifyClaimRows(c,scoped.filter(o=>spotifyOwnOrder(o)).map(o=>o.id)):new Map();
 const exclusive=new Set(!security||!relations.access?[]:(await c.query(`select p.product_id from ${S}team_product_access p
  join ${S}team_accounts a on a.id=p.account_id and a.role='seller' and not a.blocked
  where p.product_id=any($1::text[]) group by p.product_id having count(distinct p.account_id)=1 and bool_or(p.account_id=$2)`,[grants,account])).rows.map(row=>row.product_id));
 const priceRows=await c.query(`select product_id,plan_signature,sell_usd,cost_usd from ${S}seller_plan_prices where account_id=$1 and product_id=any($2::text[])`,[account,grants]);
 const salesRows=await c.query(`select distinct on(target_id) target_id,product_id,plan_signature,sell_usd,cost_usd,rate_inr,rate_pkr,created_at from ${S}seller_sales where account_id=$1 and source='order' and status='active' and target_id=any($2::uuid[])
   order by target_id,(ref_id like 'completed-order:%') desc,created_at desc`,[account,ids]);
 const foreignSales=(await c.query(`select distinct target_id from ${S}seller_sales
  where account_id<>$1 and source='order' and status='active' and target_id=any($2::uuid[])`,[account,ids])).rows;
 const attributedElsewhere=new Set(foreignSales.map(row=>row.target_id));
 const assignments=new Map();
 if(relations.tasks)for(const row of (await c.query(`select order_id,line_index,seller_id from ${S}seller_tasks
  where order_id=any($1::uuid[]) and seller_id is not null and state in ('claimed','needs_review','completed')`,[ids])).rows){
  const key=row.order_id+':'+row.line_index,owners=assignments.get(key)??new Set();owners.add(row.seller_id);assignments.set(key,owners);
 }
 const participation=(await c.query(`select target_id::text id from ${S}seller_sales where account_id=$1 and source='order' and target_id=any($2::uuid[])
  union select target from ${S}team_audit_log where actor_id=$1 and actor_role='seller' and action in ('order.delivery','order.problem') and target=any($3::text[])`,[account,ids,ids])).rows;
 const related=new Set(participation.map(row=>row.id));
 const auditRows=await c.query(`select distinct on(l.target,l.action) l.target,l.action,l.actor_role,l.actor_login,l.actor_id,
   ${relations.profiles?"nullif(trim(concat_ws(' ',p.first_name,p.last_name)),'')":'null'} name
   from ${S}team_audit_log l ${relations.profiles?`left join ${S}team_profiles p on p.account_id=l.actor_id`:''}
   where l.target=any($1::text[]) and l.action in ('order.delivery','order.problem') order by l.target,l.action,l.created_at desc,l.id desc`,[ids]);
 const langRows=relations.language?await c.query(`select lang from ${S}team_chat_lang_choice where account_id=$1`,[account]):{rows:[]};
 const deliveries=await completionActors(c,ids,{installed:!!relations.deliveries,profiles:!!relations.profiles,credentials:false,sellerView:true});
 const signatures=relations.shop?await c.query(`select order_id,product_id,snapshot->>'lineId' line_id,array_agg(distinct snapshot->>'signature') signatures
  from ${S}shop_lines where order_id=any($1::uuid[]) group by 1,2,3`,[ids]):{rows:[]};
 const responseTimes=tab==='pending'?await orderResponseTimes(c,scoped.filter(o=>!terminal.has(o.status)&&(!o.completed_at&&o.status!=='completed'||o.password_updated_at)).map(o=>o.id)):new Map();
 await releaseSummary?.();
 const key=(...parts)=>JSON.stringify(parts);
 const prices=new Map(priceRows.rows.map(r=>[key(r.product_id,r.plan_signature),r]));
 const sales=new Map(salesRows.rows.map(r=>[r.target_id,r]));
 const checkoutKeys=new Map(signatures.rows.filter(r=>r.signatures.length===1).map(r=>[key(r.order_id,r.product_id,r.line_id),r.signatures[0]]));
 const planKey=(o,line,i)=>checkoutKeys.get(key(o.id,line.productId,o.checkout_snapshot?.items?.[i]?.lineId??o.checkout_snapshot?.lineId??null))??sellerPlanSignature(o,line,i,catalog);
 const actors=new Map(auditRows.rows.map(r=>[key(r.target,r.action),r.actor_role==='owner'?'Admin':safeName(r.name||r.actor_login)]));
 const deliveryActors=new Map(auditRows.rows.filter(r=>r.action==='order.delivery').map(r=>[r.target,r]));
 const problemActors=new Map(auditRows.rows.filter(r=>r.action==='order.problem').map(r=>[r.target,r]));
 const ownActor='team-seller:'+account;
 const products=catalog.products.filter(p=>grants.includes(p.id));
 const productById=new Map(products.map(p=>[p.id,p]));
 const language=langRows.rows[0]?.lang;
 const currency=language==='hi'?'INR':language==='ur'?'PKR':null;
 const currencies=currency?[currency]:['INR','PKR'];
 const orders=scoped.flatMap(o=>{
  if(!mixedSpotify(o)&&attributedElsewhere.has(o.id)&&!sales.has(o.id))return [];
  const cancellation=o.fulfillment_cancellation;
  const records=deliveries.get(o.id)??[],resolved=customerStatus(o,records);
  const last=records.at(-1),sale=sales.get(o.id),audit=deliveryActors.get(o.id);
  const completedBySeller=last?.actor?ownSellerDelivery(last.actor,account):audit?.actor_role==='seller'&&audit.actor_id===account;
  const finished=o.completed_at||o.status==='completed'||resolved==='completed';
  const completionAt=last?.replaced_at??o.completed_at??last?.delivered_at??sale?.created_at;
  const singleUnit=records.length===1&&last.quantity===1&&Number(o.quantity??1)===1&&deliveryLines(o).length===1;
  const correction=!!(finished&&completedBySeller&&singleUnit&&
   !cancellation&&problemActors.get(o.id)?.actor_id===account&&o.password_updated_at&&+new Date(o.password_updated_at)>+new Date(completionAt));
  const state=cancellation?.full||terminal.has(o.status)||terminal.has(resolved)?'cancelled':correction?'pending':finished?'completed':
   resolved==='preparing'?o.needs_info?'info':'pending':null;
  if(!state)return [];
  const shared=['pending','info'].includes(state)&&spotifyOwnOrder(o);
  const visibility=shared?spotifyVisibility(o,claims.get(o.id),pair,account,Date.now()):null;
  let spotifyClaim,wait=null;
  if(visibility?.visible){
   const value=visibility.state;
   const name=id=>{const p=pair.find(a=>a.id===id);return p?p.login.charAt(0).toUpperCase()+p.login.slice(1):null;};
   spotifyClaim={mine:value.takenBy===account,handler:name(value.takenBy),other:name(pair.find(p=>p.id!==account)?.id),visibleTo:name(value.onlySeller),deadlineAt:spotifyDateWaiting(value,Date.now())?null:value.deadlineAt??null,exclusiveUntil:visibility.exclusiveUntil,waiting:!!value.waiting,permanent:!!value.permanent,customerRepliedAt:value.customerRepliedAt??null,previousHandler:name([...(value.history||[])].reverse().find(event=>event.action==='take'&&event.actor!==account)?.actor),canFree:pair.length>1&&!value.permanent};
   if(spotifyDateWaiting(value,Date.now()))wait=spotifyClaim.wait={endsOn:value.waitUntil,noticedAt:value.waitNoticedAt??null};
   else if(spotifyReadyToRenew(value,Date.now()))spotifyClaim.readyOn=value.waitUntil;
  }
  if(state==='completed'&&!completedBySeller)return [];
  if(state==='cancelled'&&!related.has(o.id)&&!records.some(r=>r.actor===ownActor))return [];
  const completedAt=state==='completed'?completionAt:null;
  const completedDay=day(completedAt);
  const orderLines=deliveryLines(o);
  const partialUnits=cancellation&&!cancellation.full?(cancellation.lines||[]).reduce((sum,line)=>sum+line.quantity,0):0;
  const exact=sale?orderLines.findIndex((line,i)=>line.productId===sale.product_id&&planKey(o,line,i)===sale.plan_signature):-1;
  const credited=exact>=0?exact:sale?orderLines.findIndex(line=>line.productId===sale.product_id):-1;
  const lines=orderLines.flatMap((line,i)=>{
   const sharedLine=shared&&spotifyOwnOrder(o,i);
   if(!grants.includes(line.productId)||sharedLine&&!visibility?.visible)return [];
   const product=productById.get(line.productId);
   const sig=planKey(o,line,i);
   const recorded=i===credited?sale:null;
   const price=recorded??prices.get(key(line.productId,sig));
   const sell=amount(price?.sell_usd),cost=amount(price?.cost_usd);
   const usd=[sell,cost,sell==null||cost==null?null:(Math.round(sell*100)-Math.round(cost*100))/100];
   const convert=rate=>usd.map(v=>v==null||rate==null?null:Math.round(v*100*Number(rate))/100);
   const remaining=Math.max(0,line.quantity-(partialUnits?(cancellation.lines.find(x=>x.index===i)?.quantity||0):0)-records.filter(r=>r.line_index===i).reduce((n,r)=>n+Number(r.quantity),0));
   if(sharedLine&&!remaining)return [];
   return [{index:i,...(sharedLine?{spotify:true}:{}),id:line.productId,title:line.title,plan:line.planName,quantity:Math.max(0,line.quantity-(partialUnits?(cancellation.lines.find(x=>x.index===i)?.quantity||0):0)),remaining,image:image(line.image||product?.image),sale:!!recorded,money:{USD:usd,
    INR:convert(recorded?recorded.rate_inr:exchange?.INR),PKR:convert(recorded?recorded.rate_pkr:exchange?.PKR)}}];
  });
  if(!lines.length)return [];
  const evidence=state==='cancelled'?orderCancellationInfo(o,'cancelled'):null;
  const source=cancellation?.source??evidence?.source;
  const entry=(lines,state,spotifyClaim)=>({id:o.id,code:o.order_code,state,...(partialUnits?{partialUnits}:{}),createdAt:o.created_at,approvedAt:o.approved_at,day:completedDay??(state==='pending'&&spotifyClaim?.readyOn||day(o.created_at)),completedDay,completedAt,lines,
   customer:{id:o.customer_number},
   passwordUpdatedAt:state==='pending'?o.password_updated_at:null,correction,
   renewal:!!o.checkout_snapshot?.items?.some(item=>['existing','new-account','netflix-new'].includes(item.renewalKind)),
   canReportCorrection:state==='completed'&&completedBySeller&&singleUnit&&!o.needs_info&&!cancellation,
   canDeliver:state==='pending'&&!o.checkout_snapshot?.epointPayment?.hold&&(!spotifyClaim||spotifyClaim.mine),
   ...(spotifyClaim&&lines.some(line=>line.spotify)?{spotifyClaim}:{}),
   completedBy:state==='completed'?completedByName(last,actors.get(key(o.id,'order.delivery'))):null,
   reportedBy:actors.get(key(o.id,'order.problem')),
   cancellation:state==='cancelled'?{actor:cancellation?.by?.role||(source==='admin'||source==='owner'?'admin':source==='customer'?'customer':source==='system'||source==='verified-provider-status'?'system':null),
    reason:evidence?.reasonOmitted?null:evidence?.reason,...(evidence?.reasonOmitted?{reasonOmitted:true}:{}),at:evidence?.at}:null});
  // The Spotify line waits for its date in its own tab; what else this seller owes from the order stays in Orders.
  const dated=wait?lines.filter(line=>line.spotify):[],rest=dated.length?lines.filter(line=>!line.spotify):[];
  return dated.length?[...(rest.length?[entry(rest,state,null)]:[]),entry(dated,'waiting',spotifyClaim)]:[entry(lines,state,spotifyClaim)];
 });
 const month=today.slice(0,7),yesterday=day(new Date(today+'T12:00:00+04:00').getTime()-86400000);
 const lastMonth=day(new Date(month+'-01T12:00:00+04:00').getTime()-86400000).slice(0,7);
 const {search='',product='',plan='',period='all'}=filters;
 const searchTerm=search.trim().replace(/^[№#]\s*/,'').toLocaleLowerCase('az');
 const filtered=orders.filter(o=>(!searchTerm||[o.id,o.code].some(x=>String(x??'').toLocaleLowerCase('az').includes(searchTerm)))&&
  o.lines.some(l=>(!product||product===l.id)&&(!plan||plan===l.plan))&&
  (period==='all'||period==='today'&&o.day===today||period==='yesterday'&&o.day===yesterday||period==='this_month'&&o.day.startsWith(month)||period==='last_month'&&o.day.startsWith(lastMonth)));
 const recent=(a,b)=>(Date.parse(b.completedAt)||0)-(Date.parse(a.completedAt)||0)||b.id.localeCompare(a.id);
 const lists={pending:filtered.filter(o=>['pending','info'].includes(o.state)).sort((a,b)=>Number(!!b.spotifyClaim?.readyOn)-Number(!!a.spotifyClaim?.readyOn)||compareResponseOrders({id:a.id,created_at:a.createdAt,approved_at:a.approvedAt},{id:b.id,created_at:b.createdAt,approved_at:b.approvedAt},responseTimes)),waiting:filtered.filter(o=>o.state==='waiting').sort((a,b)=>a.spotifyClaim.wait.endsOn.localeCompare(b.spotifyClaim.wait.endsOn)||a.id.localeCompare(b.id)),today:filtered.filter(o=>o.state==='completed'&&o.completedDay===today).sort(recent),all:filtered.filter(o=>o.state==='completed').sort(recent),cancelled:filtered.filter(o=>o.state==='cancelled')};
 const completed=orders.filter(o=>o.state==='completed'&&o.completedDay&&o.completedDay<=today&&o.lines.some(l=>l.sale));
 const reportOrders=completed.filter(o=>tab==='today'?o.completedDay===today:o.completedDay.startsWith(month));
 const breakdown=Array.from(new Map(reportOrders.flatMap(o=>o.lines).filter(l=>l.sale).map(l=>[key(l.id,l.plan),l])).values(),l=>({productId:l.id,title:l.title,plan:l.plan,...sellerOrderReport(reportOrders,x=>x.id===l.id&&x.plan===l.plan)}));
 const archive=[...new Set(completed.map(o=>o.completedDay.slice(0,7)))].filter(m=>m<month).sort().reverse().map(m=>({month:m,...sellerOrderReport(completed.filter(o=>o.completedDay.startsWith(m)))}));
 const matched=lists[tab];
 const pageSize=50,total=matched.length,totalPages=Math.max(1,Math.ceil(total/pageSize));
 const requested=Number(filters.page);
 const page=Number.isSafeInteger(requested)&&requested>0?Math.min(totalPages,requested):1;
 const items=matched.slice((page-1)*pageSize,page*pageSize);
 const originals=new Map(scoped.map(o=>[o.id,o]));
 const updates=new Map();
 const awaiting=items.some(o=>['pending','info'].includes(o.state));
 let templates=new Map();
 const details=async c=>{
 if(!security||!items.length)return;
 const pageRows=(await c.query(`select id,checkout_snapshot from public.payment_orders where id=any($1::uuid[]) limit 50`,[items.map(o=>o.id)])).rows;
 for(const row of pageRows)originals.get(row.id).checkout_snapshot=row.checkout_snapshot;
 if(security&&relations.info&&items.length){
  const rows=(await c.query(`select distinct on(order_id) order_id,update_cipher,product_line_id from ${S}order_info_requests
   where order_id=any($1::uuid[]) and status='customer_updated' order by order_id,updated_at desc limit 50`,[items.filter(o=>['pending','info'].includes(o.state)).map(o=>o.id)])).rows;
  for(const row of rows)if(row.update_cipher)try{updates.set(row.order_id,{line:row.product_line_id?.split(':')[1],value:JSON.parse(security.decryptSecret(row.update_cipher))});}catch{}
 }
 if(awaiting&&relations.templates)templates=await readProductMessages(c,security,grants);
 };
 if(security&&items.length)await (readPage?readPage(details):details(c));
 if(security)for(const o of items){
  const pending=['pending','info'].includes(o.state);
  const raw=originals.get(o.id);
  const correction=pending?updates.get(o.id):null;
  o.lines.forEach(line=>{
   const i=line.index;
   let values={email:null,password:null};
   const records=deliveries.get(o.id)??[],latest=records.filter(r=>r.line_index===i).at(-1),assigned=assignments.get(o.id+':'+i);
   const audit=deliveryActors.get(o.id),report=problemActors.get(o.id);
   const mixed=deliveryLines(raw).length>1&&spotifyOwnOrder(raw);
   const foreign=!mixed&&attributedElsewhere.has(o.id)||assigned&&(!assigned.has(account)||assigned.size!==1)||
    latest&&!ownSellerDelivery(latest.actor,account)||!mixed&&!latest&&audit&&audit.actor_id!==account||
    !mixed&&!latest&&!line.spotify&&report?.actor_role==='seller'&&report.actor_id&&report.actor_id!==account;
   const reveal=o.state!=='cancelled'&&!foreign&&(latest||assigned?.has(account)||audit?.actor_id===account||report?.actor_id===account||pending&&exclusive.has(line.id));
   if((line.spotify?o.spotifyClaim.mine&&!foreign:reveal)&&pending)try{
    const updated=correction&&(!mixed||correction.line===String(i))?correction.value:null;
    const checkout=sellerAccountFields(raw,line,i,catalog,security,latest?null:updated);
    values=checkout;
    if(o.correction&&updated)for(const key of ['email','password'])if(updated[key])values[key]=updated[key];
   }catch{}
   line.account=maskedSellerAccount();
   if(foreign||!pending||line.remaining<=0&&!o.correction)return;
   const snap=sellerOrderSnapshot(raw,i);
   if(snap?.renewalKind==='existing'){
    const renewal=renewalPresentations(raw.checkout_snapshot).find(r=>r.line===i);
    if(renewal?.due&&!renewal.needsReview&&snap.renewalOrderCode)line.delivery={mode:'renewal'};
    return;
   }
   const stock=snap?.netflixPurchase===true&&line.id==='netflix';
   if(o.correction||stock||values.email||values.password||templates.has(line.id))
    line.delivery={mode:stock?'netflix-stock':'credentials',message:sellerDeliveryText(templates.get(line.id),stock)};
  });
 }
 const groups=Array.from(new Set(items.map(o=>o.day)),d=>({day:d,...sellerOrderReport(items.filter(o=>o.day===d&&o.state!=='cancelled'),()=>true,true),count:items.filter(o=>o.day===d).length}));
 return {counts:Object.fromEntries(statusKeys.map(k=>[k,lists[k].length])),pagination:{page,pageSize,total,totalPages},items,currency,currencies,today,month,groups,summary:{...sellerOrderReport(matched.filter(o=>o.state!=='cancelled'),()=>true,true),count:total},report:['today','all'].includes(tab)?{...sellerOrderReport(reportOrders),breakdown,archive}:null,
  options:{products:products.map(p=>({id:p.id,title:p.title}))}};
}
