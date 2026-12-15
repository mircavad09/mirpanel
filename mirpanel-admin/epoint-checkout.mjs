import {requireCheckoutAccount} from './checkout-account.mjs';
import {ensureSchema} from './community/schema-setup.mjs';
import {deliveryLines,deliveryRecords} from './community/order-delivery.mjs';
import {ensureBalanceNumbers} from './balance-operation-numbers.mjs';
import {walletWinner} from './payment-return-family.mjs';
import {createHash} from 'node:crypto';
import {registerEpointWalletIntent} from './epoint-result.mjs';
import {parseTopupCents,topupAmountText,TOPUP_MIN_CENTS,TOPUP_MAX_CENTS} from './community/public/topup-amount.js';
import {epointWallets} from './epoint-api.mjs';
import {inspectWalletOpening} from './epoint-opening.mjs';

const origin='https://mirpanel.com';
export const epointLimits=Object.freeze({minCents:TOPUP_MIN_CENTS,maxCents:TOPUP_MAX_CENTS});
const endpoint='https://epoint.az/api/1/request';
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const providerRef=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value);
const fail=(status,message)=>Object.assign(Error(message),{status});
const pendingMessage='Ödəniş başlatma nəticəsi hələ məlum deyil. Yenidən ödəniş yaratmadan vəziyyəti yoxlayın.';
export function ensureEpointCheckout(pool){
 return ensureSchema(pool,'epoint-checkout-v1',`create table if not exists mirpanel_community.epoint_checkout_requests (
     id uuid primary key,user_id text not null references mirpanel_community."user"(id),
     cents integer not null check(cents between 100 and 50000),redirect_url text,
     state text not null default 'creating' check(state in ('creating','ready','declined')),
     created_at timestamptz not null default clock_timestamp(),
     check((state='ready')=(redirect_url is not null)));
     alter table mirpanel_community.epoint_checkout_requests add column if not exists method text not null default 'card'
      check(method in ('card','apple-pay','google-pay','m10','birbank'));
     alter table mirpanel_community.epoint_checkout_requests add column if not exists wallet_id text;
     alter table mirpanel_community.epoint_checkout_requests add column if not exists candidate_transaction text;
     alter table mirpanel_community.epoint_checkout_requests add column if not exists provider_trace text;
     alter table mirpanel_community.epoint_checkout_requests add column if not exists provider_issue text;
     alter table mirpanel_community.epoint_checkout_requests add column if not exists recovery_hold boolean not null default false;
     alter table mirpanel_community.epoint_checkout_requests add column if not exists result_status text not null default 'new';
     alter table mirpanel_community.epoint_checkout_requests add column if not exists result_code text;
     alter table mirpanel_community.epoint_checkout_requests add column if not exists result_checked_at timestamptz;
     alter table mirpanel_community.epoint_checkout_requests add column if not exists customer_left_at timestamptz;
     alter table mirpanel_community.epoint_checkout_requests add column if not exists cart_return_check_until timestamptz;
     alter table mirpanel_community.epoint_checkout_requests add column if not exists previous_attempt uuid;
     alter table mirpanel_community.epoint_checkout_requests add column if not exists abandoned_at timestamptz;
     alter table mirpanel_community.epoint_checkout_requests add column if not exists abandon_reason text;
     alter table mirpanel_community.epoint_checkout_requests add column if not exists attempt_family uuid;
     alter table mirpanel_community.epoint_checkout_requests add column if not exists excess_paid_at timestamptz;
     alter table mirpanel_community.epoint_checkout_requests add column if not exists excess_winner uuid;
     create index if not exists epoint_attempt_family_idx on mirpanel_community.epoint_checkout_requests(attempt_family);
     create table if not exists mirpanel_community.epoint_excess_payments(
      payment_id uuid primary key references mirpanel_community.epoint_checkout_requests(id),
      family_id uuid not null,winner_order_id uuid not null references public.payment_orders(id),
      order_id uuid not null references public.payment_orders(id),cents integer not null,transaction text not null,
      created_at timestamptz not null default clock_timestamp());
     alter table mirpanel_community.epoint_excess_payments enable row level security;
     revoke all on mirpanel_community.epoint_excess_payments from public,anon,authenticated;
     create unique index if not exists epoint_checkout_one_successor_idx on mirpanel_community.epoint_checkout_requests(previous_attempt) where previous_attempt is not null;
     alter table mirpanel_community.epoint_checkout_requests add column if not exists next_check_at timestamptz not null default clock_timestamp();
     alter table mirpanel_community.epoint_checkout_requests add column if not exists check_started_at timestamptz;
     alter table mirpanel_community.epoint_checkout_requests add column if not exists check_failures integer not null default 0;
     alter table mirpanel_community.epoint_checkout_requests add column if not exists status_checks integer not null default 0;
     alter table mirpanel_community.epoint_checkout_requests add column if not exists purpose text not null default 'topup' check(purpose in ('topup','purchase'));
     create index if not exists epoint_checkout_pending_check_idx on mirpanel_community.epoint_checkout_requests(next_check_at)
      where method<>'card' and state='ready' and candidate_transaction is not null and result_status not in ('success','failed','error','returned');
     alter table mirpanel_community.epoint_checkout_requests drop constraint if exists epoint_checkout_requests_method_check;
     alter table mirpanel_community.epoint_checkout_requests add constraint epoint_checkout_requests_method_check check(method in ('card','apple-pay','google-pay','m10','birbank'));
     alter table mirpanel_community.epoint_checkout_requests enable row level security;
     revoke all on mirpanel_community.epoint_checkout_requests from public,anon,authenticated;`,{adopt:`
     select to_regclass('mirpanel_community.epoint_excess_payments') is not null
      and (select count(*) from pg_attribute where attrelid=to_regclass('mirpanel_community.epoint_checkout_requests') and not attisdropped and attname=any(array[
       'method','wallet_id','candidate_transaction','provider_trace','provider_issue','recovery_hold','result_status','result_code','result_checked_at','customer_left_at',
       'cart_return_check_until','previous_attempt','abandoned_at','abandon_reason','attempt_family','excess_paid_at','excess_winner','next_check_at','check_started_at',
       'check_failures','status_checks','purpose'])) = 22
      and (select count(*) from pg_index where indisvalid and indexrelid in (
       to_regclass('mirpanel_community.epoint_attempt_family_idx'),
       to_regclass('mirpanel_community.epoint_checkout_one_successor_idx'),
       to_regclass('mirpanel_community.epoint_checkout_pending_check_idx'))) = 3
      and exists(select 1 from pg_constraint where conrelid=to_regclass('mirpanel_community.epoint_checkout_requests') and conname='epoint_checkout_requests_method_check' and pg_get_constraintdef(oid) like '%birbank%') as installed`});
}
export function epointCheckoutEnabled(env){
 return (env.EPOINT_CHECKOUT_ENABLED??env.EPOINT_PRODUCT_CARD_ENABLED)==='true'&&!!env.EPOINT_PUBLIC_KEY?.trim()&&!!env.EPOINT_PRIVATE_KEY?.trim();
}
// These attestations are set only after Epoint confirms the merchant settings.
export function epointMethods(env){
 const keys=!!env.EPOINT_PUBLIC_KEY?.trim()&&!!env.EPOINT_PRIVATE_KEY?.trim();
 const widget=keys&&env.EPOINT_TOKEN_WIDGET_ENABLED==='true';
 return {card:epointCheckoutEnabled(env),
  'apple-pay':widget&&env.EPOINT_APPLE_PAY_ENABLED==='true'&&env.EPOINT_APPLE_DOMAIN_VERIFIED==='true',
  'google-pay':widget&&env.EPOINT_GOOGLE_PAY_ENABLED==='true',
  m10:keys&&env.EPOINT_M10_ENABLED==='true',birbank:keys&&env.EPOINT_BIRBANK_ENABLED==='true'};
}
export function epointPurchaseMethods(env){
 return {...epointMethods(env),card:env.EPOINT_PRODUCT_CARD_ENABLED==='true'&&!!env.EPOINT_PUBLIC_KEY?.trim()&&!!env.EPOINT_PRIVATE_KEY?.trim()};
}
function redirectUrl(value,env){
 if(typeof value!=='string'||value.length>2048)throw fail(503,pendingMessage);
 let url;
 try{url=new URL(value);}catch{throw fail(503,pendingMessage);}
 const additional=new Set(String(env.EPOINT_REDIRECT_HOSTS||'').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean));
 if(url.protocol!=='https:'||url.username||url.password||url.port||!(url.hostname==='epoint.az'||url.hostname.endsWith('.epoint.az')||additional.has(url.hostname)))throw fail(503,pendingMessage);
 return url.href;
}
function publicResult(row){
 const key=['apple-pay','google-pay'].includes(row.method)?'widget':'redirect';
 return {state:row.state,...(row.state==='ready'?{[key]:row.redirect_url}:{})};
}
function openingInfo(row){
 if(!['m10','birbank'].includes(row.method)||!row.provider_issue)return {};
 return {openingIssue:row.provider_issue,providerTransaction:row.candidate_transaction||null,providerTrace:row.provider_trace||null,openingMessage:(row.method==='birbank'?'Birbank':'m10')+' ödəniş keçidi alınmadı. Mövcud əməliyyatı yoxlayın.'};
}

// send is injected only by isolated tests. Production always uses the fixed HTTPS endpoint.
export async function startEpointCheckout(pool,user,body,{env=process.env,send=fetch,purchaseId=null,onTiming=()=>{}}={}){
 await requireCheckoutAccount(pool,user);
 const method=body?.method??'card';
 if(!['card','apple-pay','google-pay','m10','birbank'].includes(method))throw fail(400,'Ödəniş üsulu düzgün deyil.');
 if(!(purchaseId?epointPurchaseMethods(env):epointMethods(env))[method])throw fail(503,'Bu ödəniş üsulu hazırda əlçatan deyil.');
 const widget=['apple-pay','google-pay'].includes(method),wallet=['m10','birbank'].includes(method),boundWidget=widget;
 if(!user)throw fail(401,'Hesabınıza daxil olun.');
 if(!body||typeof body.requestId!=='string'||!uuid.test(body.requestId))throw fail(400,'Ödəniş identifikatoru düzgün deyil.');
 let purchase=null;
 if(purchaseId){
  purchase=(await pool.query('select p.*,g.state checkout_state from mirpanel_community.epoint_purchases p join mirpanel_community.shop_checkouts g on g.id=p.id where p.id=$1 and p.user_id=$2',[purchaseId,user])).rows[0];
  if(!purchase||purchase.method!==method||purchase.id!==body.requestId||purchase.checkout_state!=='submitted')throw fail(404,'Sifariş ödənişi tapılmadı.');
 }
 const id=body.requestId,cents=purchase?Number(purchase.cents):parseTopupCents(body.amount),purpose=purchase?'purchase':'topup';
 const release=(await pool.query('select exists(select 1 from mirpanel_community.wallet_release where id and enabled) and exists(select 1 from mirpanel_community.shop_release where id and enabled) allowed')).rows[0];
 if(!release?.allowed)throw fail(503,'Balans xidməti aktiv deyil.');
 await ensureEpointCheckout(pool);
 const previous=body.previousPayment;
 if(previous!=null){if(!uuid.test(previous)||previous===id)throw fail(400,'Əvvəlki ödəniş istinadı düzgün deyil.');await requireResolvedEpoint(pool,user,previous,{env,send,purpose,allowSwitch:purpose==='topup'});}
 await ensureBalanceNumbers(pool);
 let walletId=null;
 if(wallet){const t=performance.now();try{walletId=(await epointWallets({env,send}))[method];}finally{onTiming('epoint-wallets',performance.now()-t);}if(!walletId||!/^\d+$/.test(walletId)||!Number.isSafeInteger(Number(walletId))||Number(walletId)<=0)throw fail(503,'Bu cüzdan Epoint hesabında əlçatan deyil.');}
 const inserted=await pool.query('insert into mirpanel_community.epoint_checkout_requests(id,user_id,cents,method,wallet_id,purpose,previous_attempt) values($1,$2,$3,$4,$5,$6,$7) on conflict do nothing returning id',[id,user,cents,method,walletId,purpose,previous||null]);
 if(!inserted.rowCount){
  const old=(await pool.query('select user_id,cents,state,method,redirect_url,purpose,abandoned_at from mirpanel_community.epoint_checkout_requests where id=$1',[id])).rows[0];
  if(!old&&previous)throw Object.assign(fail(409,'Əvvəlki cəhd üçün yeni ödəniş artıq başladılıb. Onun vəziyyətini yoxlayın.'),{code:'PAYMENT_PREVIOUS_PENDING'});
  if(old?.user_id!==user||old.cents!==cents||old.method!==method||old.purpose!==purpose)throw fail(409,'Ödəniş sorğusu uyğun deyil.');
  if(old.abandoned_at){const current=await readEpointCheckout(pool,user,id);if(current.status==='success')return {state:'credited'};throw Object.assign(fail(409,'Bu ödəniş cəhdindən çıxılıb. Ödəniş seçiminə qayıdın.'),{code:'PAYMENT_ATTEMPT_CLOSED'});}
  if(old.state==='ready'){
   const result=await readEpointCheckout(pool,user,id);
   if(result.status==='success')return {state:'credited'};
   if(result.status==='failed')return {state:'declined'};
   if(!purchase&&method==='birbank'&&!inspectWalletOpening({transaction:'checked',redirect_url:old.redirect_url},{requireBirbank:true}).ready)
    return {state:'creating'};
  }
  return publicResult(old);
 }
 await pool.query('update mirpanel_community.epoint_checkout_requests set attempt_family=coalesce((select coalesce(attempt_family,id) from mirpanel_community.epoint_checkout_requests where id=$2),id) where id=$1',[id,previous||null]);
 const orderId='mp_ep_'+id;
 const payload={public_key:env.EPOINT_PUBLIC_KEY.trim(),amount:widget||wallet?cents/100:topupAmountText(cents),order_id:orderId,description:purchase?'MirPanel sifariş ödənişi':'MirPanel balans artırma'};
 if(!widget)Object.assign(payload,{currency:'AZN',language:'az',success_redirect_url:origin+'/odenis/epoint/ugurlu?ref='+id,error_redirect_url:origin+'/odenis/epoint/ugursuz?ref='+id});
 if(wallet){payload.wallet_id=method==='m10'?walletId:Number(walletId);delete payload.success_redirect_url;delete payload.error_redirect_url;}
 const key=env.EPOINT_PRIVATE_KEY.trim();
 let answer;
 try{
  if(boundWidget)Object.assign(payload,{currency:'AZN',language:'az'});
  const requestData=Buffer.from(JSON.stringify(payload)).toString('base64'),requestSignature=createHash('sha1').update(key).update(requestData).update(key).digest('base64');
  const t=performance.now();let r;
  try{
   r=await send(widget?(boundWidget?'https://epoint.az/api/1/token/payment':'https://epoint.az/api/1/token/widget'):wallet?'https://epoint.az/api/1/wallet/payment':endpoint,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({data:requestData,signature:requestSignature}),redirect:'error',signal:AbortSignal.timeout(12000)});
   answer=await r.json();
  }finally{onTiming('epoint-open',performance.now()-t);}
  if(!r.ok&&!wallet&&!(['error','failed'].includes(answer?.status)&&!answer.transaction&&!answer.payment?.transaction))throw Error('Provider transport');
  if(widget){const trace=providerRef(answer?.trace_id)?answer.trace_id:null;const code=/^[A-Za-z0-9_-]{1,50}$/.test(String(answer?.code??''))?String(answer.code):null;await pool.query('update mirpanel_community.epoint_checkout_requests set provider_trace=$2,provider_issue=$3 where id=$1',[id,trace,!r.ok?'Ödəniş pəncərəsi yaradılmadı · HTTP '+r.status+(code?' · kod '+code:'')+'; bank tutulması təsdiqlənməyib':null]);}
  if(boundWidget&&answer?.payment){const payment=answer.payment;if(payment.merchant_order_id!==orderId||Math.round(Number(payment.total)*100)!==cents)throw Error('Provider payment mismatch');answer={...answer,widget_url:payment.widget_url,transaction:payment.transaction};}
  if(providerRef(answer?.transaction))await pool.query('update mirpanel_community.epoint_checkout_requests set candidate_transaction=$2 where id=$1 and candidate_transaction is null',[id,answer.transaction]);
  // Both wallets need the persisted merchant-order/transaction-bound widget.
  if(widget&&answer?.status==='success'&&(!answer.payment||!providerRef(answer.transaction)))throw Error('Provider transaction missing');
  if(wallet&&!r.ok){const opening=inspectWalletOpening(answer);await pool.query('update mirpanel_community.epoint_checkout_requests set candidate_transaction=coalesce(candidate_transaction,$2),provider_trace=$3,provider_issue=$4 where id=$1',[id,opening.transaction,opening.trace,opening.issue||'provider_rejected']);throw fail(503,'Epoint cüzdan sorğusunu qəbul etmədi. Dəstəyə müraciət edin.');}
 }catch(error){if(error.status)throw error;throw fail(503,pendingMessage);}
 // Only a definite rejection without a provider transaction permits a new attempt.
 if((answer?.status==='error'||answer?.status==='failed')&&!answer.transaction){
  await pool.query("update mirpanel_community.epoint_checkout_requests set state='declined' where id=$1",[id]);
  return {state:'declined'};
 }
 if(wallet){
  const opening=inspectWalletOpening(answer,{requireBirbank:method==='birbank'});
  // Persist safe diagnostics even for null/invalid links. Never resend this UUID.
  await pool.query('update mirpanel_community.epoint_checkout_requests set candidate_transaction=coalesce(candidate_transaction,$2),provider_trace=$3,provider_issue=$4 where id=$1',[id,opening.transaction,opening.trace,opening.issue]);
  if(!opening.ready)throw fail(503,opening.issue==='missing_redirect_url'?'Epoint ödəniş keçidini qaytarmadı. Təkrar ödəniş yaratmadan dəstəyə müraciət edin.':pendingMessage);
 }else if(answer?.status!=='success'||(!widget&&typeof answer.transaction!=='string'))throw fail(503,pendingMessage);
 // The documented widget response may contain only a URL. Its signed callback binds the transaction.
 const redirect=method==='birbank'?new URL(answer.redirect_url).href:redirectUrl(widget?answer.widget_url:answer.redirect_url,env);
 if(widget){
  const parsed=new URL(redirect);
  if(parsed.hostname!=='epoint.az'&&!parsed.hostname.endsWith('.epoint.az'))throw fail(503,pendingMessage);
 }
 if(!purchase&&(!widget||answer.transaction!=null))await registerEpointWalletIntent(pool,{orderId,userId:user,cents,transaction:answer.transaction});
 const saved=(await pool.query(`update mirpanel_community.epoint_checkout_requests
  set state='ready',redirect_url=$2,candidate_transaction=coalesce(candidate_transaction,$3)
  where id=$1 and ($3::text is null or candidate_transaction is null or candidate_transaction=$3)
  returning result_status`,[id,redirect,typeof answer.transaction==='string'?answer.transaction:null])).rows[0];
 if(!saved)throw fail(503,pendingMessage);
 // A verified callback can win while Epoint is still returning the opening.
 if(purchase&&saved.result_status==='success')return {state:'credited'};
 if(purchase&&['failed','error','returned'].includes(saved.result_status))return {state:'declined'};
 return publicResult({state:'ready',method,redirect_url:redirect});
}

export async function readEpointCheckout(pool,user,id){
 if(!user)throw fail(401,'Hesabınıza daxil olun.');
 if(typeof id!=='string'||!uuid.test(id))throw fail(400,'Ödəniş identifikatoru düzgün deyil.');
 const present=(await pool.query("select to_regclass('mirpanel_community.epoint_checkout_requests') requests,to_regclass('mirpanel_community.epoint_wallet_intents') intents")).rows[0];
 if(!present.requests)throw fail(404,'Ödəniş tapılmadı.');
 const row=(await pool.query("select state,cents,redirect_url,to_jsonb(r)->>'check_failures' check_failures,to_jsonb(r)->>'provider_issue' provider_issue,to_jsonb(r)->>'candidate_transaction' candidate_transaction,to_jsonb(r)->>'provider_trace' provider_trace,to_jsonb(r)->>'abandoned_at' as abandoned_at,to_jsonb(r)->>'abandon_reason' as abandon_reason,to_jsonb(r)->>'purpose' as purpose,to_jsonb(r)->>'result_status' as result_status,to_jsonb(r)->>'result_code' as result_code,to_jsonb(r)->>'method' as method from mirpanel_community.epoint_checkout_requests r where id=$1 and user_id=$2",[id,user])).rows[0];
 if(!row)throw fail(404,'Ödəniş tapılmadı.');
 if(row.purpose==='purchase'){
  const p=(await pool.query(`select p.*,o.order_code,o.payment_confirmed,coalesce((o.checkout_snapshot->'epointPayment'->>'fulfillmentHold')::boolean,false) fulfillment_hold from mirpanel_community.epoint_purchases p join public.payment_orders o on o.id=p.order_id where p.id=$1 and p.user_id=$2`,[id,user])).rows[0];
  if(!p)throw fail(503,'Sifariş ödənişi yoxlanmadı.');
  const wallet=await walletWinner(pool,user,p.id);
  if(wallet){const winner=(await pool.query('select order_code from public.payment_orders where id=$1',[wallet.order_id])).rows[0];
   return {status:'success',purpose:'purchase',checkoutId:id,walletCheckoutId:wallet.id,cents:Number(wallet.total_cents),orderId:wallet.order_id,orderCode:winner.order_code,deliveryStatus:'preparing'};}
  if(!p.paid_at){const winner=(await pool.query('select p.id from mirpanel_community.epoint_purchases p join mirpanel_community.epoint_checkout_requests q on q.id=p.id where coalesce(q.attempt_family,q.id)=(select coalesce(attempt_family,id) from mirpanel_community.epoint_checkout_requests where id=$1) and p.paid_at is not null and p.user_id=$2 order by p.paid_at,p.id limit 1',[id,user])).rows[0];if(winner)return {...await readEpointCheckout(pool,user,winner.id),settledCheckoutId:winner.id};}

  const records=await deliveryRecords(pool,[p.order_id]);
  const stored=(await pool.query('select * from public.payment_orders where id=$1',[p.order_id])).rows[0];
  if(stored.checkout_snapshot?.epointPayment?.excessPayment&&stored.checkout_snapshot.epointPayment.winnerOrderId){const winner=(await pool.query('select id from mirpanel_community.epoint_purchases where order_id=$1 and user_id=$2 and paid_at is not null',[stored.checkout_snapshot.epointPayment.winnerOrderId,user])).rows[0];if(winner)return {...await readEpointCheckout(pool,user,winner.id),settledCheckoutId:winner.id,excessPayment:true};}
  const delivered=!stored.fulfillment_cancellation&&deliveryLines(stored).every((line,i)=>records.filter(r=>r.line_index===i).reduce((n,r)=>n+r.quantity,0)>=line.quantity);
  const openingFailed=row.state==='declined'&&!row.candidate_transaction;
  return {canResume:row.state==='ready'&&!!row.redirect_url&&!row.abandoned_at,attemptAbandoned:!!row.abandoned_at,attemptClosed:['not_issued','customer_returned'].includes(row.abandon_reason)||['failed','error','returned'].includes(row.result_status),openingFailed,verificationUnavailable:Number(row.check_failures)>0,openingExpired:row.result_status==='error'&&row.result_code==='TIMEOUT',deliveryStatus:delivered?'completed':'preparing',...openingInfo(row),purpose:'purchase',status:p.paid_at&&p.payment_confirmed?'success':['failed','error','returned'].includes(row.result_status)||openingFailed||row.abandon_reason==='customer_returned'?'failed':'pending',providerStatus:row.result_status,...(['failed','error'].includes(row.result_status)&&['180','canceled','cancelled'].includes(row.result_code)?{cancelled:true}:{}),cents:Number(p.cents),orderId:p.order_id,orderCode:p.order_code,checkoutId:p.id,fulfillmentState:p.state,fulfillmentHold:p.fulfillment_hold===true};
 }
 if(present.intents){
  const winner=(await pool.query(`select i.id from mirpanel_community.epoint_wallet_intents i join mirpanel_community.epoint_checkout_requests q on q.id=i.id
   where i.user_id=$2 and i.credited_at is not null and coalesce(q.attempt_family,q.id)=(select coalesce(attempt_family,id) from mirpanel_community.epoint_checkout_requests where id=$1)
   and i.id<>$1 order by i.credited_at,i.id limit 1`,[id,user])).rows[0];
  if(winner)return {...await readEpointCheckout(pool,user,winner.id),settledCheckoutId:winner.id};
 }
 if(row.state==='declined')return {status:'failed',purpose:'topup'};
 const providerStatus={purpose:'topup',...(row.result_status==='error'&&row.result_code==='TIMEOUT'?{openingExpired:true}:{}),attemptAbandoned:!!row.abandoned_at,attemptClosed:row.abandon_reason==='not_issued'||['failed','error','returned'].includes(row.result_status),...openingInfo(row),providerStatus:row.result_status||'new',...(['failed','error'].includes(row.result_status)&&['180','canceled','cancelled'].includes(row.result_code)?{cancelled:true}:{})};
 if(!present.intents)return {status:['failed','error','returned'].includes(row.result_status)?'failed':'pending',...providerStatus};
 const intent=(await pool.query('select status,credited_at,cents from mirpanel_community.epoint_wallet_intents where id=$1 and user_id=$2',[id,user])).rows[0];
 if(intent?.status==='success'&&intent.credited_at&&Number(intent.cents)===row.cents){
  const credit=(await pool.query("select after_cents,cents from mirpanel_community.wallet_ledger where user_id=$1 and request_id=$2 and kind='topup_credit'",[user,id])).rows[0];
  if(!credit||Number(credit.cents)!==Number(row.cents))throw fail(503,'Balans mədaxili hələ təsdiqlənmədi. Vəziyyəti yenidən yoxlayın.');
  const balance=(await pool.query('select cents from mirpanel_community.wallet_accounts where user_id=$1',[user])).rows[0];
  return {purpose:'topup',status:'success',cents:row.cents,balanceCents:Number(balance?.cents??credit.after_cents)};
 }
 const terminal=['failed','error','returned'];
 // A signed hosted-card callback can update the intent before the background lookup updates the request.
 const finalStatus=terminal.includes(row.result_status)?row.result_status:terminal.includes(intent?.status)?intent.status:null;
 return {status:finalStatus?'failed':'pending',...providerStatus,...(finalStatus?{providerStatus:finalStatus}:{})};
}

export async function readEpointPayment(pool,user,id,{env=process.env}={}){
 // Ownership and committed-credit checks are identical to the normal return.
 const status=await readEpointCheckout(pool,user,id);
 if(status.settledCheckoutId&&status.settledCheckoutId!==id)return {...await readEpointPayment(pool,user,status.settledCheckoutId,{env}),settledCheckoutId:status.settledCheckoutId,...(status.excessPayment?{excessPayment:true}:{})};
 const row=(await pool.query("select method,state,cents,redirect_url,result_code from mirpanel_community.epoint_checkout_requests where id=$1 and user_id=$2",[id,user])).rows[0];
 if(!['card','apple-pay','google-pay','birbank','m10'].includes(row?.method))throw fail(404,'Ödəniş tapılmadı.');
 const widget=['apple-pay','google-pay'].includes(row.method);
 if(row.state==='ready'&&status.status==='pending'&&!status.attemptAbandoned)await requireCheckoutAccount(pool,user);
 const failureCode=row.result_code;
 const pending= row.state==='ready'&&status.status==='pending'&&!status.attemptAbandoned;
 let redirect;
 if(pending&&row.method==='birbank'){
  const opening=inspectWalletOpening({transaction:'checked',redirect_url:row.redirect_url},{requireBirbank:true});
  if(!opening.ready)return {...status,method:row.method,state:row.state,cents:Number(row.cents),canResume:false,openingIssue:opening.issue,openingMessage:'Birbank ödəniş keçidi alınmadı. Mövcud əməliyyatı yoxlayın.'};
  redirect=new URL(opening.url).href;
 }else if(pending)redirect=redirectUrl(row.redirect_url,env);
 return {...status,...(status.status!=='success'&&failureCode==='3DS_AUTH_FAIL'?{failureReason:'authentication_failed'}:{}),method:row.method,state:row.state,cents:Number(row.cents),...(redirect?{[widget?'widget':'redirect']:redirect,canResume:true}:{})};
}
export async function requireResolvedEpoint(pool,user,id,{env=process.env,send=fetch,purpose='purchase',allowSwitch=false}={}){
 if(!uuid.test(id||''))throw fail(400,'Əvvəlki ödəniş istinadı düzgün deyil.');
 const old=(await pool.query('select purpose,abandoned_at from mirpanel_community.epoint_checkout_requests where id=$1 and user_id=$2',[id,user])).rows[0];
 if(!old||old.purpose!==purpose)throw fail(404,'Əvvəlki ödəniş bu hesaba aid deyil.');
 let s=await readEpointCheckout(pool,user,id);
 // Already-verified outcomes must not wait on another network round trip.
 // The purchase write guard still re-checks settlement under its lock.
 if(s.status!=='success'&&!s.attemptClosed){
  const {reconcileEpoint}=await import('./epoint-reconcile.mjs');
  await reconcileEpoint(pool,id,{env,send,user,force:true}).catch(()=>{});
  s=await readEpointCheckout(pool,user,id);
 }
 if(s.status==='success')throw Object.assign(fail(409,'Bu ödəniş artıq təsdiqlənib. Yeni ödəniş yaradılmadı.'),{code:'PAYMENT_ALREADY_PAID'});
 if(allowSwitch&&old.abandoned_at)return s;
 if(s.status!=='failed'||purpose==='purchase'&&!s.attemptClosed&&!s.openingFailed)throw Object.assign(fail(409,'Əvvəlki ödənişin nəticəsi hələ yoxlanılır. İkinci ödəniş yaradılmadı. Mövcud ödənişlə davam edə bilərsiniz.'),{code:'PAYMENT_PREVIOUS_PENDING'});
 return s;
}
export async function readAppleCheckout(pool,user,id){
 const result=await readEpointPayment(pool,user,id);
 if(result.method!=='apple-pay')throw fail(404,'Apple Pay ödənişi tapılmadı.');
 return result;
}

// A return without browser context may resolve only an unambiguous owned record.
// Multiple recent attempts remain explicit choices; no success URL proves payment.
export async function resolveEpointReturn(pool,user){
 if(!user)throw fail(401,'Hesabınıza daxil olun.');
 const present=(await pool.query("select to_regclass('mirpanel_community.epoint_checkout_requests') r")).rows[0].r;
 if(!present)return {candidates:[]};
 const rows=(await pool.query(`select r.id as ref,r.purpose,r.cents,r.created_at as "createdAt"
  from mirpanel_community.epoint_checkout_requests r where r.user_id=$1 and r.created_at>now()-interval '24 hours'
  and r.state in ('ready','declined') order by r.created_at desc,r.id desc limit 6`,[user])).rows;
 return {candidates:rows.map(r=>({...r,cents:Number(r.cents)}))};
}

// Leaving a widget records intent only. It cannot prove a bank cancellation.
export async function leaveEpointPayment(pool,user,id,options={}){
 if(!user)throw fail(401,'Hesabınıza daxil olun.');
 if(!uuid.test(id||''))throw fail(400,'Ödəniş identifikatoru düzgün deyil.');
 const owned=(await pool.query('select method,purpose from mirpanel_community.epoint_checkout_requests where id=$1 and user_id=$2',[id,user])).rows[0];
 if(!owned)throw fail(404,'Ödəniş tapılmadı.');
 await ensureEpointCheckout(pool);
 await pool.query('update mirpanel_community.epoint_checkout_requests set customer_left_at=coalesce(customer_left_at,clock_timestamp()) where id=$1 and user_id=$2',[id,user]);
 if(owned.purpose==='purchase'){const {abandonPurchaseAttempt}=await import('./epoint-attempt-switch.mjs');return abandonPurchaseAttempt(pool,user,id,options);}
 const {abandonTopupAttempt}=await import('./epoint-topup-attempt.mjs');
 return abandonTopupAttempt(pool,user,id,options);
}

// Balance payment after an unfinished card/Birbank attempt. Ask Epoint live (existing
// status query). Paid → PAYMENT_ALREADY_PAID (no balance debit). A definite unpaid
// answer → the attempt may be closed under the wallet lock (closeAttemptForWallet).
// No answer → 409; the attempt stays open and nothing is charged.
export const WALLET_RECHECK_MESSAGE='Əvvəlki kart ödənişiniz hələ bankda yoxlanılır. 2 dəqiqə sonra yenidən cəhd edin.';
export async function verifyAttemptsForWallet(pool,user,ids,{env=process.env,send=fetch}={}){
 const {reconcileEpoint}=await import('./epoint-reconcile.mjs');const close=[];
 for(const id of ids){
  const started=(await pool.query('select clock_timestamp() at')).rows[0].at;
  let answered=false;
  try{await reconcileEpoint(pool,id,{env,send,user,force:true});
   answered=!!(await pool.query('select 1 from mirpanel_community.epoint_checkout_requests where id=$1 and user_id=$2 and result_checked_at>=$3',[id,user,started])).rowCount;}catch{answered=false;}
  const s=await readEpointCheckout(pool,user,id);
  if(s.status==='success')throw Object.assign(fail(409,'Bu ödəniş artıq təsdiqlənib. Yeni ödəniş yaradılmadı.'),{code:'PAYMENT_ALREADY_PAID',paymentRef:id});
  if(!answered&&!s.attemptClosed)throw Object.assign(fail(409,WALLET_RECHECK_MESSAGE),{code:'PAYMENT_PREVIOUS_PENDING',paymentRef:id});
  if(!s.attemptClosed)close.push(id);
 }
 return close;
}
// Runs inside the wallet transaction after the 'product-payment:'+user lock (and the
// purchase settlement lock). Row locks serialise a concurrent callback: a success that
// lands later meets abandon_reason='customer_returned' and follows the existing late-
// success rule (no second order). Returns false when the bank already confirmed.
export async function closeAttemptForWallet(c,user,id){
 const p=(await c.query('select paid_at from mirpanel_community.epoint_purchases where id=$1 and user_id=$2 for update',[id,user])).rows[0];
 const q=(await c.query("select result_status,recovery_hold from mirpanel_community.epoint_checkout_requests where id=$1 and user_id=$2 and purpose='purchase' for update",[id,user])).rows[0];
 if(!q||p?.paid_at||q.result_status==='success')throw Object.assign(fail(409,'Bu ödəniş artıq təsdiqlənib. Yeni ödəniş yaradılmadı.'),{code:'PAYMENT_ALREADY_PAID',paymentRef:id});
 if(q.recovery_hold)throw Object.assign(fail(409,WALLET_RECHECK_MESSAGE),{code:'PAYMENT_PREVIOUS_PENDING',paymentRef:id});
 const closed=await c.query(`update mirpanel_community.epoint_checkout_requests set
  result_status=case when result_status in ('failed','error','returned') then result_status else 'failed' end,
  result_code=case when result_status in ('failed','error','returned') then result_code else 'customer_returned' end,
  abandoned_at=coalesce(abandoned_at,clock_timestamp()),abandon_reason='customer_returned',result_checked_at=clock_timestamp(),provider_issue=null
  where id=$1 and user_id=$2 and result_status<>'success' and not recovery_hold returning result_status`,[id,user]);
 if(!closed.rowCount)throw Object.assign(fail(409,WALLET_RECHECK_MESSAGE),{code:'PAYMENT_PREVIOUS_PENDING',paymentRef:id});
 await c.query("insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata) values('customer',$1,'epoint.attempt_closed_for_wallet','epoint_checkout',$2,$3)",[user,id,{reason:'wallet_payment',providerChecked:true}]);
 return true;
}
