import {captureEpointIdentifiers,sanitizeEpointEvidence} from './epoint-identifiers.mjs';
import {epointPost} from './epoint-api.mjs';
import {normalizeEpointOutcome,settleEpointResult} from './epoint-result.mjs';
import {ensureEpointCheckout} from './epoint-checkout.mjs';
import {recordPurchaseStatus} from './epoint-purchase.mjs';
const fail=(status,message)=>Object.assign(Error(message),{status});
const ref=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value);
function cents(value){
 const s=String(value??'');if(!/^\d{1,8}(?:\.\d{1,2})?$/.test(s))throw fail(409,'Epoint məbləği uyğun deyil.');
 const [a,b='']=s.split('.');return Number(a)*100+Number(b.padEnd(2,'0'));
}
const checkableOpening="(state='ready' or state='declined' and purpose='purchase' and candidate_transaction is not null or state='creating' and (candidate_transaction is not null or abandoned_at is not null or purpose='purchase' and method in ('card','birbank','apple-pay','google-pay','m10'))) and (candidate_transaction is not null or method in ('apple-pay','google-pay') or purpose='purchase' and method in ('card','birbank','m10') or state='creating' and abandoned_at is not null)";
const requests='mirpanel_community.epoint_checkout_requests';
const finalStatuses=['new','success','failed','error','server_error','returned'];
// The wait is bounded even when the transport itself ignores the abort signal.
function bounded(task,ms){let timer;return Promise.race([task,new Promise((_,no)=>{timer=setTimeout(()=>no(fail(503,'Provayder vaxtında cavab vermədi.')),ms+100);})]).finally(()=>clearTimeout(timer));}
async function orphanedSuccess(pool){
 const {rows:[{present}]}=await pool.query("select to_regclass('mirpanel_community.epoint_purchases') present");
 return present?`(purpose='purchase' and exists(select 1 from mirpanel_community.epoint_purchases p join public.payment_orders o on o.id=p.order_id where p.id=q.id and p.paid_at is null and not o.payment_confirmed))`:'false';
}
export async function reconcileEpoint(pool,id,{env=process.env,send=fetch,user=null,force=false,interactive=false,automatic=false,timeoutMs=12000}={}){
 const exists=(await pool.query("select exists(select 1 from information_schema.columns where table_schema='mirpanel_community' and table_name='epoint_checkout_requests' and column_name='candidate_transaction') present")).rows[0].present;
 if(!exists)return;
 await ensureEpointCheckout(pool);
 // Claim a bounded lease in the database. No external call is held inside a transaction.
 const unprojected=await orphanedSuccess(pool);
 const row=(await pool.query(`update ${requests} q set check_started_at=clock_timestamp(),next_check_at=clock_timestamp()+interval '30 seconds'
  where id=$1 and ${checkableOpening}
   and ($2::text is null or user_id=$2) and (result_status<>'success' or ${unprojected}) and not recovery_hold
   and (next_check_at<=clock_timestamp() and (not $5 or cart_return_check_until>clock_timestamp())
        or ($3 and (not $5 or result_status='success' and ${unprojected})))
   and (not $4 or result_status not in ('failed','error','returned') and
        (check_started_at is null or check_started_at<clock_timestamp()-interval '15 seconds'))
  returning user_id,cents,candidate_transaction,method,purpose`,[id,user,force||interactive,interactive,automatic])).rows[0];
 if(!row)return;
 try{
  let byOrder=!row.candidate_transaction;
  const status=params=>bounded(epointPost('get-status',params,{env,send,timeoutMs}),timeoutMs);
  let result=await status(byOrder?{order_id:'mp_ep_'+id}:{transaction:row.candidate_transaction});
  if(!byOrder&&row.purpose==='purchase'&&result.status==='server_error'&&result.message==='record not found'){
   byOrder=true;result=await status({order_id:'mp_ep_'+id});
  }
  // A lookup/transport failure is not a bank decline and must never project a failed payment.
  if(result.status==='server_error')throw Object.assign(fail(503,'Provayder status sorğusu nəticə vermədi.'),{code:result.message==='record not found'?'EPOINT_NOT_FOUND':'EPOINT_STATUS_UNAVAILABLE'});
  // Current get-status schema and actual responses omit operation_code.
  // An existing transaction is issued by wallet/payment or a signed callback.
  // Widget recovery uses our immutable merchant order ID, never a browser hint.
  // Its returned order ID must match exactly before binding the transaction.
  if(!ref(result.transaction)||row.candidate_transaction&&result.transaction!==row.candidate_transaction||result.operation_code!=null&&String(result.operation_code)!=='100')throw fail(409,'Epoint əməliyyatı uyğun deyil.');
  if((byOrder||result.order_id!=null)&&result.order_id!=='mp_ep_'+id)throw fail(409,'Epoint sifariş nömrəsi uyğun deyil.');
  // get-status does not document a currency field. These intents are issued
  // only in AZN. Explicit currency values from either channel must match.
  if(result.currency!=null&&result.currency!=='AZN')throw fail(409,'Epoint valyutası uyğun deyil.');
  if(cents(result.amount)!==Number(row.cents))throw fail(409,'Epoint məbləği uyğun deyil.');
  const evidence=sanitizeEpointEvidence(result);
  result=normalizeEpointOutcome(result);
  // An intermediate answer ("processing"): the bank already has the customer's
  // approval. Not a result, but this attempt may no longer be closed.
  if(/^[a-z][a-z_ -]{1,39}$/.test(result.status)&&!finalStatuses.includes(result.status)){
   await pool.query(`update ${requests} set customer_confirmed_at=clock_timestamp(),candidate_transaction=coalesce(candidate_transaction,$2),check_failures=0,
    provider_issue=$3,next_check_at=clock_timestamp()+interval '30 seconds' where id=$1 and result_status='new' and (candidate_transaction is null or candidate_transaction=$2)`,[id,result.transaction,'Bank ödənişi emal edir ('+result.status+')']);
   return;
  }
  if(!finalStatuses.includes(result.status))throw fail(503,'Epoint yekun vəziyyəti təsdiqləmədi.');
  const rawCode=String(result.code??'');
  const code=/^\d{1,3}$/.test(rawCode)?rawCode.padStart(3,'0'):['canceled','cancelled','succeeded','TIMEOUT','3DS_AUTH_FAIL'].includes(rawCode)?rawCode:null;
  if(result.status==='success'&&code!=='000'&&!(code==='succeeded'&&result.order_id==='mp_ep_'+id))throw fail(409,'Epoint bank təsdiqi uyğun deyil.');
  if(!row.candidate_transaction){
   const bound=await pool.query("update mirpanel_community.epoint_checkout_requests set candidate_transaction=$2 where id=$1 and (candidate_transaction is null or candidate_transaction=$2) returning id",[id,result.transaction]);
   if(!bound.rowCount)throw fail(409,'Epoint əməliyyat nömrəsi uyğun deyil.');
  }
  // Recovery never manufactures a resume URL. A creating request can settle
  // from verified server evidence while its missing payment link stays closed.
  if(result.status==='success')await settleEpointResult(pool,{id,status:'success',transaction:result.transaction,cents:Number(row.cents)});
  const projected=await pool.query("update mirpanel_community.epoint_checkout_requests set result_status=$2,result_code=$3,result_checked_at=clock_timestamp(),check_failures=0,status_checks=least(status_checks+1,20),next_check_at=clock_timestamp()+interval '30 seconds',provider_issue=case when abandoned_at is null and $2='new' and status_checks+1>=20 then 'Ödəniş nəticəsi hələ yekun deyil — yoxlama arxa planda davam edir; admin yoxlaması tələb olunur' when state='creating' and redirect_url is null then coalesce(provider_issue,'Ödəniş keçidi alınmayıb; mövcud əməliyyat izlənilir') else null end where id=$1 and (result_status<>'success' or $2='success') and not ($2='new' and result_status in ('failed','error','returned')) returning id",[id,result.status,code]);
  if(result.status!=='success'&&!projected.rowCount)return;
  await recordPurchaseStatus(pool,id,result.status,code);
  await captureEpointIdentifiers(pool,id,evidence);
  if(result.status==='new')await pool.query(`update mirpanel_community.epoint_checkout_requests
   set next_check_at=now()+case
    when purpose='purchase' and cart_return_check_until>clock_timestamp() then interval '15 seconds'
    when purpose='purchase' and coalesce(customer_left_at,abandoned_at)>now()-interval '2 minutes' then interval '30 seconds'
    when abandoned_at is not null or status_checks>=20 then interval '15 minutes'
    else interval '2 minutes' end
   where id=$1 and result_status='new'`,[id]);
 }catch(error){
  await pool.query("update mirpanel_community.epoint_checkout_requests set check_failures=least(check_failures+1,10),provider_issue=case when abandoned_at is null and check_failures+1>=10 then $2||' — yoxlama arxa planda davam edir; admin yoxlaması tələb olunur' else $2 end,next_check_at=clock_timestamp()+case when purpose='purchase' and cart_return_check_until>clock_timestamp() then interval '15 seconds' else make_interval(secs=>least(900,30*(2^least(check_failures,5))::int)) end where id=$1 and result_status not in ('success','failed','error','returned')",[id,error.code==='EPOINT_NOT_FOUND'?'Epoint status sorğusunda əməliyyat tapılmadı; yekun bank nəticəsi yoxdur':error.status===409?'Provayder məlumatı uyğun deyil — operator yoxlaması tələb olunur':'Provayder nəticəsi alınmadı; bank uğursuzluğu təsdiqlənməyib']);
  await pool.query("update public.payment_orders set checkout_snapshot=jsonb_set(checkout_snapshot,'{epointPayment}',coalesce(checkout_snapshot->'epointPayment','{}')||jsonb_build_object('recoveryIssue',$2::text)) where id=(select order_id from mirpanel_community.epoint_purchases where id=$1)",[id,'Provayder statusu təsdiqlənmədi — server təkrar yoxlayır; 10 uğursuz cəhddən sonra operator yoxlaması tələb olunur']).catch(()=>{});
  throw error;
 }
}
export async function acceptEpointResult(pool,result,options={}){
 const exists=(await pool.query("select exists(select 1 from information_schema.columns where table_schema='mirpanel_community' and table_name='epoint_checkout_requests' and column_name='candidate_transaction') present")).rows[0].present;
 const row=exists?(await pool.query('select method,cents,state,candidate_transaction,result_status,purpose,abandoned_at,recovery_hold from mirpanel_community.epoint_checkout_requests where id=$1',[result.id])).rows[0]:null;
 if(!row||row.method==='card'&&row.purpose!=='purchase'&&row.state!=='creating')return settleEpointResult(pool,result); // Existing hosted card contract is unchanged.
 if(result.status==='success'&&result.operationCode!=='100'&&!(row.method==='card'&&result.operationCode==null))throw fail(422,'Ödəniş əməliyyatının növü təsdiqlənmədi.');
 if(!['ready','creating'].includes(row.state)&&!(row.state==='declined'&&row.purpose==='purchase'&&row.candidate_transaction)&&row.abandoned_at==null)throw fail(409,'Ödəniş hələ hazır deyil.');
 if(result.cents!=null&&Number(row.cents)!==result.cents)throw fail(409,'Ödəniş məbləği uyğun deyil.');
 if(!ref(result.transaction))throw fail(400,'Epoint əməliyyat nömrəsi çatışmır.');
 if(row.candidate_transaction&&row.candidate_transaction!==result.transaction)throw fail(409,'Epoint əməliyyat nömrəsi uyğun deyil.');
 const bound=await pool.query("update mirpanel_community.epoint_checkout_requests set candidate_transaction=$2 where id=$1 and (candidate_transaction is null or candidate_transaction=$2) returning id",[result.id,result.transaction]);
 if(!bound.rowCount)throw fail(409,'Epoint əməliyyat nömrəsi uyğun deyil.');
 // A signed, bound, terminal payment callback is already provider evidence.
 // GET status can lag behind the callback or be temporarily unavailable.
 const boundPurchase=!row.recovery_hold&&row.purpose==='purchase'&&result.cents===Number(row.cents)&&
  (result.operationCode==='100'||row.method==='card'&&result.operationCode==null);
 if(boundPurchase&&['card','birbank'].includes(row.method)&&result.status==='success'&&result.verifiedSuccessCode==='000'){
  await settleEpointResult(pool,result);
  await pool.query("update mirpanel_community.epoint_checkout_requests set result_status='success',result_code='000',result_checked_at=clock_timestamp(),check_failures=0,provider_issue=null where id=$1",[result.id]);
  return;
 }
 // A signed bank decline ("failed", any bank code) is final as well: no money
 // was taken, so the reservation is released at once instead of waiting for
 // get-status, which can lag or be unavailable.
 const terminalCode=['180','canceled','cancelled','TIMEOUT'].includes(result.verifiedTerminalCode)?result.verifiedTerminalCode:
  result.status==='failed'?(result.diagnostics?.providerCode||'failed'):null;
 const boundTerminal=boundPurchase||(!row.recovery_hold&&row.purpose==='purchase'&&row.candidate_transaction===result.transaction&&
  (result.cents==null||result.cents===Number(row.cents))&&(result.operationCode==null||result.operationCode==='100'));
 if(boundTerminal&&['failed','error'].includes(result.status)&&terminalCode){
  // The signed order, amount and operation identify the purchase, including
  // when this callback binds the provider transaction before the opening reply.
  const changed=await pool.query(`update ${requests} set result_status=$2,result_code=$3,
   result_checked_at=clock_timestamp(),check_failures=0,provider_issue=null
   where id=$1 and candidate_transaction=$4 and not recovery_hold and result_status='new' returning id`,
   [result.id,result.status,terminalCode,result.transaction]);
  if(changed.rowCount)await recordPurchaseStatus(pool,result.id,result.status,terminalCode);
  return;
 }
 await reconcileEpoint(pool,result.id,{...options,force:true});
}
// Finish an interrupted projection without asking the provider again or creating
// a new financial operation. recordPurchaseStatus takes the fulfillment lock.
export async function repairEpointPurchaseStatuses(pool){
 if(!(await pool.query("select to_regclass('mirpanel_community.epoint_purchases') present")).rows[0].present)return;
 const rows=(await pool.query(`select q.id,q.result_status,q.result_code from mirpanel_community.epoint_checkout_requests q join mirpanel_community.epoint_purchases p on p.id=q.id join public.payment_orders o on o.id=p.order_id where p.paid_at is null and not o.payment_confirmed and q.result_status in ('failed','error','returned') and (o.checkout_snapshot->'epointPayment'->>'providerStatus' is distinct from q.result_status or p.reservation_released_at is null) order by q.created_at limit 20`)).rows;
 for(const r of rows)await recordPurchaseStatus(pool,r.id,r.result_status,r.result_code);
}
export function startEpointReconciliation(getPool,{env=process.env}={}){
 let running=false,confirmationDatesBackfilled=false;
 const tick=async()=>{
  if(running||!env.EPOINT_PRIVATE_KEY?.trim())return;running=true;
  try{
   const pool=await getPool();
   if(!(await pool.query("select exists(select 1 from information_schema.columns where table_schema='mirpanel_community' and table_name='epoint_checkout_requests' and column_name='candidate_transaction') present")).rows[0].present)return;
   await ensureEpointCheckout(pool);
   await repairEpointPurchaseStatuses(pool);
   const unprojected=await orphanedSuccess(pool);
   const rows=(await pool.query(`select id from ${requests} q where ${checkableOpening} and (result_status not in ('success','failed','error','returned') or result_status='success' and ${unprojected}) and not recovery_hold and next_check_at<=clock_timestamp() order by next_check_at limit 10`)).rows;
   for(const {id} of rows)await reconcileEpoint(pool,id,{env}).catch(()=>{});
   if(!confirmationDatesBackfilled&&unprojected!=='false'){
    const migrated=await pool.query(`with missing as (
     select o.id,p.paid_at from mirpanel_community.epoint_purchases p join public.payment_orders o on o.id=p.order_id
     where p.paid_at is not null and o.payment_confirmed and jsonb_typeof(o.checkout_snapshot->'epointPayment')='object'
      and o.checkout_snapshot->'epointPayment'->>'confirmedAt' is null
     limit 100 for update of o skip locked
    ) update public.payment_orders o set checkout_snapshot=jsonb_set(o.checkout_snapshot,'{epointPayment,confirmedAt}',to_jsonb(m.paid_at))
     from missing m where m.id=o.id`);
    confirmationDatesBackfilled=migrated.rowCount===0;
   }
  }catch{}finally{running=false;}
 };
 const timer=setInterval(()=>void tick(),30000);timer.unref();void tick();
 return ()=>clearInterval(timer);
}
