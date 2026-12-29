import {paymentStatus} from './payment-status.mjs';
import {CUSTOMER_CLOSED} from './epoint-late-payment.mjs';
import {manualPaymentMethod} from './manual-payment-method.mjs';
import {readOrderRefundEvidence} from './order-refund-view.mjs';
const S='mirpanel_community.';
export async function customerPaymentHistory(pool,userId,query,{numbered,finalOnly=false}={}){
 const aliases={approved:'success',reviewing:'pending',rejected:'failed'},status=aliases[query.get('status')]||query.get('status')||'all',purpose=query.get('purpose')||'all',q=(query.get('q')||'').trim().toLocaleLowerCase('az-AZ'),page=Number(query.get('page')||1),target=query.get('topup')||'';
 if(!['all','success','pending','failed','cancelled'].includes(status)||!['all','topup','purchase'].includes(purpose)||q.length>120||!Number.isSafeInteger(page)||page<1||page>10000||target&&!/^[a-f0-9-]{36}$/i.test(target))throw Object.assign(Error('Ödəniş filtri düzgün deyil.'),{status:400});
 const items=await readPaymentHistoryItems(pool,userId,{numbered,financialStatus:finalOnly});
 if(finalOnly)items.push(...await walletPurchases(pool,userId));
 const result=projectPaymentHistory(finalOnly?finalPaymentHistory(items):items,userId,query,(await pool.query(`select cents::text from ${S}wallet_accounts where user_id=$1`,[userId])).rows[0]?.cents||'0');
 if(finalOnly)await markCancelledOrders(pool,userId,result.items);
 return result;
}
async function walletPurchases(pool,userId){
  const {rows}=await pool.query(`select g.id::text,o.id::text order_id,coalesce((select r.cents from ${S}community_refunds r where r.order_id=o.id),0)::text refunded_cents,o.order_code::text,o.product_title,g.total_cents,g.created_at,l.created_at paid_at
   from ${S}shop_checkouts g join public.payment_orders o on o.id=g.order_id
   join ${S}wallet_ledger l on l.request_id=g.id and l.user_id=g.user_id and l.kind='purchase_debit' and l.cents=-g.total_cents
   where g.user_id=$1 and g.mode='wallet' and g.state='submitted' and o.payment_confirmed`,[userId]);
  return rows.map(row=>({kind:'order',purpose:'purchase',id:row.id,orderId:row.order_id,orderCode:row.order_code,title:row.product_title,
   method:'wallet',cents:row.total_cents,status:'success',submitted_at:row.created_at,operation_at:row.paid_at,...(Number(row.refunded_cents)>0?{refundedCents:Number(row.refunded_cents)}:{}),
   orderUrl:'/profil?tab=sifarislerim&order='+encodeURIComponent(row.order_code)}));
}
const LINK_LIFE=3600000;
// The support profile: the same rows as the customer's own payments, only grouped for staff.
// Success is the customer's own number; failed plus "left the payment" is the customer's failed number.
export async function supportPaymentHistory(pool,userId,{status='all',page=1}={}){
 page=Number(page);
 if(!['all','success','failed'].includes(status)||!Number.isSafeInteger(page)||page<1||page>10000)throw Object.assign(Error('Ödəniş filtri düzgün deyil.'),{status:400});
 const items=[...await readPaymentHistoryItems(pool,userId,{financialStatus:true}),...await walletPurchases(pool,userId)];
 const {rows:[tables]}=await pool.query(`select to_regclass('${S}epoint_checkout_requests') requests,to_regclass('${S}epoint_identifiers') identifiers`);
 const attempts=new Map(tables.requests?(await pool.query(`select id::text,candidate_transaction,abandoned_at,customer_left_at from ${S}epoint_checkout_requests where user_id=$1`,[userId])).rows.map(row=>[row.id,row]):[]);
 const failed=items.filter(item=>item.status==='failed'&&attempts.has(item.id)).map(item=>item.id);
 const bank=new Map(tables.identifiers&&failed.length?(await pool.query(`select id::text,evidence->>'message' message from ${S}epoint_identifiers where id=any($1::uuid[])`,[failed])).rows.map(row=>[row.id,row.message]):[]);
 const left=item=>{
  if(item.status==='success')return false;
  if(item.closedByCustomer||item.linkExpired||item.status==='cancelled')return true;
  if(item.status!=='pending'||item.channel==='manual'||item.reviewRequired)return false;
  // An opened payment page without any bank transaction: left, or its time is over.
  const attempt=attempts.get(item.id);
  return !attempt?.candidate_transaction&&(!!attempt?.abandoned_at||!!attempt?.customer_left_at||Date.now()-Date.parse(item.submitted_at)>LINK_LIFE);
 };
 const rows=items.map(item=>({id:item.id,title:item.title,orderId:item.orderId||null,orderCode:item.orderCode||null,at:item.submitted_at,method:item.method,cents:Number(item.cents),
  status:left(item)?'left':item.status,reason:item.status==='failed'&&!left(item)?item.rejection_reason||bank.get(item.id)||null:null,...(item.excessPayment?{excessPayment:true}:{})}))
  .sort((a,b)=>(Date.parse(b.at)||0)-(Date.parse(a.at)||0)||b.id.localeCompare(a.id));
 const listed=rows.filter(row=>row.status!=='left'),selected=listed.filter(row=>status==='all'||row.status===status),gone=rows.filter(row=>row.status==='left');
 return {page,status,counts:{all:listed.length,success:listed.filter(row=>row.status==='success').length,failed:listed.filter(row=>row.status==='failed').length,left:gone.length},
  items:selected.slice((page-1)*20,page*20),more:selected.length>page*20,...(page===1?{left:gone.slice(0,50)}:{})};
}
// A payment keeps its own outcome; the order behind it may have been cancelled.
// A return is shown only from the wallet ledger, never from the cancellation text.
async function markCancelledOrders(pool,userId,items){
 const ids=[...new Set(items.filter(item=>item.purpose==='purchase'&&item.orderId).map(item=>item.orderId))];if(!ids.length)return;
 const cancelled=new Set((await pool.query(`select o.id::text from public.payment_orders o join ${S}community_order_owners l on l.order_id=o.id
  where l.user_id=$1 and o.id=any($2::uuid[]) and (o.status in ('cancelled','canceled') or coalesce(to_jsonb(o)->'fulfillment_cancellation'->>'full','')='true')`,[userId,ids])).rows.map(row=>row.id));
 if(!cancelled.size)return;
 const evidence=await readOrderRefundEvidence(pool,userId,[...cancelled]);
 for(const item of items)if(cancelled.has(item.orderId)){
  item.orderCancelled=true;const cents=evidence.get(item.orderId)?.walletRefundCents||0;
  if(cents>0)item.balanceRefundCents=cents;
 }
}
export function finalPaymentHistory(items){
 return items.flatMap(item=>{
  if(!['success','failed','cancelled'].includes(item.status))return [];
  const {statusDetail,statusLabel,...row}=item;
  const status=row.status==='success'?'success':'failed';
  return [{...row,status,statusLabel:status==='success'?'Uğurlu':item.closedByCustomer?'Ləğv edilib':'Uğursuz'}];
 });
}
export async function readPaymentHistoryItems(pool,userId,{numbered=false,financialStatus=false}={}){
 const tables=(await pool.query(`select to_regclass('${S}epoint_checkout_requests') requests,to_regclass('${S}epoint_wallet_intents') intents,to_regclass('${S}epoint_purchases') purchases,to_regclass('public.payment_methods') methods`)).rows[0];
 const manual=(await pool.query(`select t.id::text,${numbered?'n.number::text':'t.history_number::text'} number,t.card_bank,t.requested_cents cents,t.approved_cents,t.status,t.created_at,t.submitted_at,t.decided_at operation_at,t.receipt,t.receipt_deleted_at,to_jsonb(t)->>'rejection_reason' rejection_reason from ${S}wallet_topups t ${numbered?`left join ${S}balance_operation_numbers n on n.source='card-to-card' and n.operation_id=t.id`:''} where t.user_id=$1 and t.status<>'draft'`,[userId])).rows;
 const items=manual.map(t=>({kind:'topup',id:t.id,number:t.number,purpose:'topup',method:manualPaymentMethod(t.card_bank),channel:'manual',title:'Balans artırma',cents:t.status==='approved'?t.approved_cents:t.cents,status:t.status==='approved'?'success':t.status==='rejected'?'failed':'pending',submitted_at:t.submitted_at||t.created_at,operation_at:t.operation_at,by_receipt:true,mime:t.receipt&&!t.receipt_deleted_at?t.receipt.mimeType||'unknown':null,rejection_reason:t.rejection_reason,canRetry:t.status==='rejected',...(t.status==='rejected'?{retryUrl:'/balans'}:{})}));
 if(tables.methods){const rows=(await pool.query(`select o.id::text,o.order_code::text,o.product_title,o.amount,o.status,o.payment_confirmed,o.created_at,o.approved_at
  from public.payment_orders o join ${S}community_order_owners owner on owner.order_id=o.id
  left join public.payment_methods m on m.id=(to_jsonb(o)->>'method_id')::uuid
  where owner.user_id=$1 and to_jsonb(o)->>'payment_source'='card'
  and regexp_replace(lower(coalesce(m.provider_name,to_jsonb(o)->>'method_name_snapshot','')),'[^a-z0-9]','','g')='m10'`,[userId])).rows;
  for(const o of rows)items.push({kind:'order',id:o.id,number:o.order_code,purpose:'purchase',method:'m10',channel:'manual',orderId:o.id,orderCode:o.order_code,title:o.product_title,cents:Math.round(Number(o.amount)*100),status:o.payment_confirmed||['approved','completed'].includes(o.status)?'success':['rejected','cancelled'].includes(o.status)?'failed':'pending',submitted_at:o.created_at,operation_at:o.approved_at,by_receipt:false,mime:null,canRetry:false});
 }
 if(tables.requests){const rows=(await pool.query(`select q.id::text,q.purpose,q.method,q.cents,q.created_at,q.state,q.result_status,q.result_code,to_jsonb(q)->>'abandoned_at' abandoned_at,to_jsonb(q)->>'abandon_reason' abandon_reason,to_jsonb(q)->>'excess_paid_at' excess_paid_at,to_jsonb(q)->>'candidate_transaction' candidate_transaction,coalesce((to_jsonb(q)->>'check_failures')::int,0) check_failures,coalesce((to_jsonb(q)->>'status_checks')::int,0) status_checks,to_jsonb(q)->>'recovery_hold' recovery_hold,to_jsonb(q)->>'result_checked_at' checked_at,q.redirect_url,
 ${numbered?"n.number::text":"null::text"} number,
 ${tables.intents?`i.credited_at,exists(select 1 from ${S}wallet_ledger l where l.request_id=i.id and l.user_id=$1 and l.kind='topup_credit' and l.cents=q.cents) ledger_confirmed`:'null::timestamptz credited_at,false ledger_confirmed'},
 ${tables.purchases?'p.paid_at,p.order_id::text,o.order_code::text,o.product_title,o.payment_confirmed':'null::timestamptz paid_at,null::text order_id,null::text order_code,null::text product_title,false payment_confirmed'}
 from ${S}epoint_checkout_requests q ${numbered?`left join ${S}balance_operation_numbers n on n.source='epoint' and n.operation_id=q.id`:''}
 ${tables.intents?`left join ${S}epoint_wallet_intents i on i.id=q.id and i.user_id=$1`:''}
 ${tables.purchases?`left join ${S}epoint_purchases p on p.id=q.id and p.user_id=$1 left join public.payment_orders o on o.id=p.order_id`:''}
 where q.user_id=$1`,[userId])).rows;
 for(const r of rows){const purchase=r.purpose==='purchase',paid=purchase?!!r.paid_at&&r.payment_confirmed:(!!r.credited_at&&r.ledger_confirmed||!!r.excess_paid_at),s=paymentStatus({paid,status:r.result_status,code:r.result_code,declined:r.state==='declined'&&(!purchase||!r.candidate_transaction),abandoned:r.abandon_reason===CUSTOMER_CLOSED||!purchase&&!financialStatus&&!!r.abandoned_at}),closed=!paid&&r.abandon_reason===CUSTOMER_CLOSED;items.push({...(closed?{closedByCustomer:true,statusLabel:'Ləğv edilib'}:{}),kind:purchase?'order':'topup',id:r.id,purpose:r.purpose||'topup',number:r.number,orderId:r.order_id,orderCode:r.order_code,title:r.product_title||'Balans artırma',method:r.method,cents:r.cents,status:s,...(r.excess_paid_at?{excessPayment:true}:{}),...(!paid&&!closed&&(r.abandoned_at||s==='pending')?{switchUrl:(purchase?'/odenis':'/balans')+'?paymentReturn='+r.id}:{}),submitted_at:r.created_at,operation_at:r.paid_at||r.credited_at||r.checked_at,by_receipt:false,reviewRequired:s==='pending'&&(r.check_failures>=10||r.status_checks>=20||r.recovery_hold==='true'),canAutoCheck:s==='pending'&&r.check_failures<10&&r.status_checks<20&&r.recovery_hold!=='true',mime:paid&&!r.excess_paid_at&&!purchase?'application/vnd.mirpanel.confirmation':null,...(s==='pending'&&!r.abandoned_at&&r.state==='ready'&&r.redirect_url&&r.candidate_transaction&&r.checked_at&&Date.now()-Date.parse(r.checked_at)<120000&&r.result_status==='new'&&r.check_failures===0&&r.status_checks<20&&r.recovery_hold!=='true'?{continueUrl:'/odenis/epoint/odeme?ref='+r.id}:{}),...(r.order_code?{orderUrl:'/profil?tab=sifarislerim&order='+encodeURIComponent(r.order_code)}:{}),canRetry:s==='failed'||s==='cancelled',...(['failed','cancelled'].includes(s)?{retryUrl:(purchase?'/odenis':'/balans')+'?paymentReturn='+encodeURIComponent(r.id)}:{})});}
 }
 // A purchase can exist before its provider request is claimed. Its immutable
 // attempt still has a number and must not disappear from customer history.
 if(tables.purchases){const rows=(await pool.query(`select p.id::text,p.method,p.cents,p.created_at,p.paid_at,o.order_code::text,o.id::text order_id,o.product_title,o.payment_confirmed,${numbered?'n.number::text':'null::text'} number
  from ${S}epoint_purchases p join public.payment_orders o on o.id=p.order_id
  ${numbered?`left join ${S}balance_operation_numbers n on n.source='epoint' and n.operation_id=p.id`:''}
  where p.user_id=$1 ${tables.requests?`and not exists(select 1 from ${S}epoint_checkout_requests q where q.id=p.id)`:''}`,[userId])).rows;
  for(const r of rows)items.push({kind:'order',id:r.id,purpose:'purchase',number:r.number,orderId:r.order_id,orderCode:r.order_code,title:r.product_title,method:r.method,cents:r.cents,status:r.paid_at&&r.payment_confirmed?'success':'pending',submitted_at:r.created_at,operation_at:r.paid_at,by_receipt:false,canAutoCheck:false,switchUrl:'/odenis?paymentReturn='+r.id,orderUrl:'/profil?tab=sifarislerim&order='+encodeURIComponent(r.order_code)});
 }
 // Older credited intents can predate checkout requests. Keep their history,
 // but never infer the wallet method from a device or card name.
 if(tables.intents){const legacy=(await pool.query(`select i.id::text,i.cents,i.credited_at,to_jsonb(i)->>'created_at' created_at,${numbered?'n.number::text':'null::text'} number from ${S}epoint_wallet_intents i ${numbered?`left join ${S}balance_operation_numbers n on n.source='epoint' and n.operation_id=i.id`:''} where i.user_id=$1 and i.credited_at is not null ${tables.requests?`and not exists(select 1 from ${S}epoint_checkout_requests q where q.id=i.id)`:''} and exists(select 1 from ${S}wallet_ledger l where l.request_id=i.id and l.user_id=$1 and l.kind='topup_credit' and l.cents=i.cents)`,[userId])).rows;for(const r of legacy)items.push({kind:'topup',id:r.id,number:r.number,purpose:'topup',method:'unknown',title:'Balans artırma',cents:r.cents,status:'success',submitted_at:r.created_at,operation_at:r.credited_at,by_receipt:false,mime:'application/vnd.mirpanel.confirmation'});}
 // What actually returned to the balance, from the ledger-backed refund record.
 const bought=[...new Set(items.filter(item=>item.purpose==='purchase'&&item.status==='success'&&item.orderId).map(item=>item.orderId))];
 if(bought.length){
  const refunds=new Map((await pool.query(`select order_id::text id,cents::text from ${S}community_refunds where order_id=any($1::uuid[]) and cents>0`,[bought])).rows.map(row=>[row.id,Number(row.cents)]));
  for(const item of items)if(item.purpose==='purchase'&&item.status==='success'&&refunds.has(item.orderId))item.refundedCents=refunds.get(item.orderId);
 }
 // Presentation never changes a financial outcome. Link expiry is only taken
 // from a provider-confirmed TIMEOUT, not from age or a failed status request.
 const outcomes=tables.requests?(await pool.query(`select id::text,result_status,result_code,to_jsonb(r)->>'customer_left_at' customer_left_at from ${S}epoint_checkout_requests r where user_id=$1`,[userId])).rows:[],byId=new Map(outcomes.map(x=>[x.id,x]));
 for(const item of items){
  const r=byId.get(item.id),purchase=r&&item.purpose==='purchase'&&!financialStatus;
  const expired=item.status!=='success'&&r?.result_status==='error'&&r?.result_code==='TIMEOUT';
  if(expired){item.linkExpired=true;delete item.continueUrl;}
  if(item.status!=='success'){
   item.statusLabel=item.closedByCustomer?'Ləğv edilib':purchase?(item.status==='pending'?'Ödəniş yoxlanılır':'Uğursuz'):expired?'Ödəniş keçidinin müddəti bitib':item.status==='pending'?'Ödəniş gözlənilir':'Ödəniş tamamlanmadı';
   if(purchase&&r.customer_left_at&&['failed','error'].includes(r.result_status)&&['180','canceled','cancelled'].includes(r.result_code))item.statusDetail='Ödəniş tamamlanmadan geri qayıdıldı';
   item.supportUrl='/?paymentReference='+encodeURIComponent(item.id);delete item.orderUrl;
  }else if(purchase)item.statusLabel='Ödənilib';
 }
 return items;
}
export function projectPaymentHistory(items,userId,query,balance='0'){
 const aliases={approved:'success',reviewing:'pending',rejected:'failed'},status=aliases[query.get('status')]||query.get('status')||'all',purpose=query.get('purpose')||'all',q=(query.get('q')||'').trim().toLocaleLowerCase('az-AZ'),page=Number(query.get('page')||1),target=query.get('topup')||'';
 const matchesStatus=(r,s)=>s==='all'||r.status===s||s==='failed'&&r.status==='cancelled';
 const amount=/^\d{1,8}(?:[.,]\d{1,2})?$/.test(q)?Number(q.replace(',','.'))*100:null;
 const matches=r=>!q||[r.number,r.title,r.method,r.orderCode].join(' ').toLocaleLowerCase('az-AZ').includes(q.replace(/^#/,''))||amount!==null&&Number(r.cents)===Math.round(amount);
 const base=items.filter(r=>(!target||r.kind==='topup'&&r.id===target)&&matches(r));
 const searched=base.filter(r=>purpose==='all'||r.purpose===purpose);
 const selected=searched.filter(r=>matchesStatus(r,status)).sort((a,b)=>(Date.parse(b.submitted_at)||0)-(Date.parse(a.submitted_at)||0)||b.id.localeCompare(a.id));
 const counts=Object.fromEntries(['success','pending','failed','cancelled'].map(s=>[s,searched.filter(r=>r.status===s).length])),sum=s=>searched.filter(r=>r.status===s).reduce((n,r)=>n+Number(r.cents),0);
 const cash=items.reduce((totals,row)=>{
  if(row.status!=='success'||row.method==='wallet')return totals;
  const cents=Number(row.externalCents??row.cents);
  if(Number.isSafeInteger(cents)&&cents>0){totals.success++;totals.totalCents+=cents;}
  return totals;
 },{success:0,totalCents:0});
 const stats=rows=>({all:rows.length,success:rows.filter(r=>r.status==='success').length,pending:rows.filter(r=>r.status==='pending').length,failed:rows.filter(r=>['failed','cancelled'].includes(r.status)).length,totalCents:rows.filter(r=>r.status==='success').reduce((n,r)=>n+Number(r.cents),0)});
 const facetBase=base.filter(r=>matchesStatus(r,status));
 const monthKey=v=>v?new Date(new Date(v).getTime()+14400000).toISOString().slice(0,7):'';
 return {accountId:userId,balance,all:searched.length,...counts,approved:counts.success,reviewing:counts.pending,rejected:counts.failed,rejectedCents:String(sum('failed')),total:String(sum('success')),month:String(searched.filter(r=>r.status==='success'&&monthKey(r.operation_at)===monthKey(new Date())).reduce((n,r)=>n+Number(r.cents),0)),summary:{...stats(items),...(query.get('view')==='final'?cash:{})},facets:{status:stats(searched),purpose:{all:facetBase.length,topup:facetBase.filter(r=>r.purpose==='topup').length,purchase:facetBase.filter(r=>r.purpose==='purchase').length}},items:selected.slice((page-1)*30,page*30),more:selected.length>page*30,totalCount:selected.length,page,status,purpose};
}
