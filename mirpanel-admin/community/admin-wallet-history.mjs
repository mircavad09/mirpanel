import {epointDisplay} from '../epoint-identifiers.mjs';
import {readPaymentHistoryItems} from '../customer-payment-history.mjs';
import {paymentStatusLabel} from '../payment-status.mjs';

const titles={topup_credit:'Balans artırıldı',purchase_debit:'Məhsul alındı',purchase_refund:'Geri ödəniş',admin_credit:'Balans düzəlişi',admin_debit:'Admin balans düzəlişi'};
const digital={'apple-pay':'Apple Pay','google-pay':'Google Pay',birbank:'Birbank',card:'Bank kartı',m10:'m10'};
const dateKey=value=>value?new Date(Date.parse(value)+14400000).toISOString().slice(0,10):'';
const fail=()=>Object.assign(Error('Əməliyyat filtri düzgün deyil.'),{status:400});
const dateValid=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const orderInfo=o=>o?{product:o.product_title,orderCode:o.order_code,epointEvidence:epointDisplay(o)}:{};
const methodFor=p=>p.channel==='manual'?(p.method==='m10'?'m10':'Kartdan karta'):digital[p.method]?'Epoint → '+digital[p.method]:'Ödəniş üsulu məlum deyil';

export async function adminWalletHistory(pool,userId,query){
 const page=Number(query.get('page')||1),view=query.get('view')||'history',kind=query.get('kind')||'all';
 const q=(query.get('q')||'').trim().toLocaleLowerCase('az'),from=query.get('from')||'',to=query.get('to')||'';
 if(!userId||userId.length>160||!Number.isSafeInteger(page)||page<1||page>10000||q.length>120||!['history','payments'].includes(view)||
  !['all','credit','topup_credit','purchase_debit','purchase_refund','admin_credit','admin_debit'].includes(kind)||
  from&&!dateValid(from)||to&&!dateValid(to)||from&&to&&from>to)throw fail();
 const c=await pool.connect();
 try{
  await c.query('begin isolation level repeatable read read only');
  await c.query("set local statement_timeout='10s'");
  const payments=await readPaymentHistoryItems(c,userId,{financialStatus:true});
  const {rows:orders}=await c.query(`select o.id::text,o.order_code::text,o.product_title,o.amount,o.currency,o.created_at,o.approved_at,o.status,to_jsonb(o)->>'epoint_rrn' epoint_rrn,to_jsonb(o)->>'epoint_transaction' epoint_transaction,to_jsonb(o)->>'epoint_card_mask' epoint_card_mask,to_jsonb(o)->>'epoint_payment_method' epoint_payment_method,to_jsonb(o)->>'epoint_status' epoint_status,to_jsonb(o)->>'epoint_code' epoint_code,to_jsonb(o)->>'epoint_message' epoint_message,
   to_jsonb(o)->>'payment_source' source,to_jsonb(o)->>'payment_confirmed' confirmed,to_jsonb(o)->>'method_name_snapshot' method_name,
   coalesce(to_jsonb(o)->'checkout_snapshot'->>'cartGroupId',(select sl.checkout_id::text from mirpanel_community.shop_lines sl where sl.order_id=o.id limit 1)) group_id,
   coalesce(to_jsonb(o)->'fulfillment_cancellation'->'events','[]'::jsonb) refund_events
   from public.payment_orders o join mirpanel_community.community_order_owners l on l.order_id=o.id where l.user_id=$1`,[userId]);
  const {rows:ledger}=await c.query(`select l.id::text,l.request_id::text,l.kind,l.cents::text,l.before_cents::text,l.after_cents::text,l.reason,l.created_at,coalesce(nullif(p.display_name,''),a.name) actor_name
   from mirpanel_community.wallet_ledger l left join mirpanel_community.community_profiles p on p.user_id=l.actor_id left join mirpanel_community."user" a on a.id=l.actor_id where l.user_id=$1`,[userId]);
  const {rows:[balance]}=await c.query('select cents::text from mirpanel_community.wallet_accounts where user_id=$1',[userId]);
  const byOrder=new Map(orders.map(o=>[o.id,o])),byGroup=new Map(),byRefund=new Map();
  for(const o of orders){
   if(o.group_id){const group=byGroup.get(o.group_id)||[];group.push(o);byGroup.set(o.group_id,group);}
   if(Array.isArray(o.refund_events))for(const event of o.refund_events)if(event.requestId)byRefund.set(event.requestId,o);
  }
  const paymentRows=new Map(payments.map(p=>[p.id,p]));
  const evidence=new Map();
  if(payments.length&&(await c.query("select to_regclass('mirpanel_community.epoint_identifiers') present")).rows[0].present){for(const r of (await c.query('select id::text,evidence from mirpanel_community.epoint_identifiers where id=any($1::uuid[])',[payments.filter(p=>p.channel!=='manual').map(p=>p.id)])).rows)evidence.set(r.id,{rrn:r.evidence.rrn,transaction:r.evidence.transaction,cardMask:r.evidence.card_mask,status:r.evidence.status,code:r.evidence.code,message:r.evidence.message});}
  const coveredOrders=new Set(payments.map(p=>p.orderId).filter(Boolean)),coveredCredits=new Set();
  const operations=ledger.map(l=>{
   const p=l.kind==='topup_credit'?paymentRows.get(l.request_id):null;
   if(p?.purpose==='topup')coveredCredits.add(p.id);
   const group=byGroup.get(l.request_id);
   const o=l.kind==='purchase_refund'?byRefund.get(l.request_id)||byOrder.get(l.request_id):l.kind==='purchase_debit'?byOrder.get(l.request_id)||group?.[0]:null;
   if(l.kind==='purchase_debit'){if(o)coveredOrders.add(o.id);for(const member of group||[])coveredOrders.add(member.id);}
   const method=l.kind==='purchase_refund'?'MirPanel balansına qaytarıldı':l.kind==='purchase_debit'?'MirPanel balansı':p?methodFor(p):l.kind==='topup_credit'?'Ödəniş üsulu məlum deyil':'Admin';
   return {...l,id:'ledger:'+l.id,method,title:titles[l.kind],status:'success',...orderInfo(o),...(p&&evidence.get(p.id)?{epointEvidence:evidence.get(p.id)}:{}),...(group?.length>1&&l.kind==='purchase_debit'?{product:[...new Set(group.map(x=>x.product_title))].join(', '),orderCode:group.map(x=>x.order_code).filter(Boolean).sort().join(', ')}:{})};
  });
  for(const p of payments){
   if(coveredCredits.has(p.id))continue;
   const purchase=p.purpose==='purchase',success=p.status==='success',attempted=Math.abs(Number(p.cents));
   operations.push({id:'payment:'+p.id,kind:purchase?'purchase_debit':'topup_credit',method:methodFor(p),status:p.status,
    title:success?purchase?titles.purchase_debit:p.excessPayment?'Əlavə ödəniş':'Balans artırıldı':purchase?'Alış cəhdi':'Balans artırma cəhdi',
    product:purchase&&p.orderId?p.title:null,epointEvidence:evidence.get(p.id)||epointDisplay(byOrder.get(p.orderId)),orderCode:p.orderCode,number:p.number,cents:success?(purchase?-attempted:attempted):null,attemptCents:success?null:attempted,
    created_at:p.status==='pending'?p.submitted_at:(p.operation_at||p.submitted_at)});
  }
  for(const o of orders){
   if(coveredOrders.has(o.id))continue;
   const success=o.confirmed==='true'||['approved','completed'].includes(o.status);
   const status=success?'success':['cancelled','canceled'].includes(o.status)?'cancelled':['rejected','expired'].includes(o.status)?'failed':'pending';
   const cents=Math.round(Number(o.amount)*100);
   operations.push({id:'order:'+o.id,kind:'purchase_debit',title:success?titles.purchase_debit:'Alış cəhdi',status,
    method:o.source==='wallet'?'MirPanel balansı':o.source==='card'?(o.method_name||'Kartdan karta'):o.source==='epoint'?'Epoint':(o.method_name||'Ödəniş üsulu məlum deyil'),
    ...orderInfo(o),currency:o.currency,cents:success?-cents:null,attemptCents:success?null:cents,created_at:o.approved_at||o.created_at});
  }
  if((await c.query("select to_regclass('mirpanel_community.topup_finance_facts') present")).rows[0].present){
   const {rows}=await c.query(`select f.event_id id,f.operation_id::text,f.cents::text,f.occurred_at from mirpanel_community.topup_finance_facts f
    where f.source='epoint' and f.kind='refund' and f.cents>0 and f.operation_id=any($1::uuid[])`,[[...new Set([...byOrder.keys(),...paymentRows.keys()])]]);
   for(const f of rows){
    const p=paymentRows.get(f.operation_id),o=byOrder.get(p?.orderId||f.operation_id);
    operations.push({id:'refund:'+f.id,kind:'purchase_refund',title:titles.purchase_refund,status:'success',method:p?methodFor(p):'Epoint',cents:Math.abs(Number(f.cents)),created_at:f.occurred_at,...orderInfo(o),...(p&&evidence.get(p.id)?{epointEvidence:evidence.get(p.id)}:{})});
   }
  }
  const matching=operations.filter(r=>{
   if(view==='payments'&&['admin_credit','admin_debit'].includes(r.kind)||(kind==='credit'?!['topup_credit','admin_credit'].includes(r.kind):kind!=='all'&&r.kind!==kind))return false;
   const day=dateKey(r.created_at);
   if(from&&day<from||to&&day>to)return false;
   return !q||[r.title,r.method,r.product,r.orderCode,r.number,r.epointEvidence?.rrn,r.epointEvidence?.transaction,r.reason,paymentStatusLabel[r.status]].join(' ').toLocaleLowerCase('az').includes(q.replace(/^#/,''))||
    /^\d+(?:[.,]\d{1,2})?$/.test(q)&&Math.round(Number(q.replace(',','.'))*100)===Math.abs(Number(r.cents??r.attemptCents??NaN));
  }).sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)||b.id.localeCompare(a.id,'en',{numeric:true}));
  await c.query('commit');
  return {cents:balance?.cents||'0',page,items:matching.slice((page-1)*20,page*20),more:matching.length>page*20,total:matching.length,historyTotal:operations.length};
 }catch(error){await c.query('rollback');throw error;}finally{c.release();}
}
