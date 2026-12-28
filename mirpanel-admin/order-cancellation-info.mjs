import {REASON_NOT_GIVEN} from './optional-reason.mjs';
// Customer-safe projection only: never expose a provider's raw response.
// SX-1: an owner or seller may cancel without a reason. Such a record says so itself;
// an older record without a reason stays "not recorded".
export const reasonOmitted=f=>f?.reasonOmitted===true;
// `refundCents` is only the amount proven by the customer's wallet ledger.
export function omittedCancellationText(f,refundCents=0){
 return (f.full===false?'Sifarişinizin bir hissəsi ləğv edildi.':'Sifarişiniz ləğv edildi.')+
  (Number.isSafeInteger(refundCents)&&refundCents>0?' '+(refundCents/100).toFixed(2).replace('.',',')+' ₼ balansınıza qaytarıldı.':'');
}
export function publicCancellationReason(value){
 if(typeof value!=='string')return null;
 return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/(şifrə|password|token|secret|api[_ -]?key|təsdiq kodu)\s*[:=]\s*\S+/gi,'$1: [gizlədilib]').replace(/https?:\/\/\S+/g,url=>{try{const u=new URL(url);for(const k of [...u.searchParams.keys()])if(/token|secret|password|code|key/i.test(k))u.searchParams.set(k,'[gizlədilib]');u.username='';u.password='';return u.href;}catch{return '[keçid]';}}).trim().slice(0,1000)||null;
}
const at=value=>Number.isFinite(Date.parse(value))?new Date(value).toISOString():null;
export async function cancellationEvidence(client,ids){
 if(!ids.length)return new Map();
 const rows=(await client.query("select distinct on(entity_id) entity_id,jsonb_build_object('source',metadata->>'source','status',metadata->>'status','code',metadata->>'code','at',created_at) value from public.payment_audit_log where entity_id=any($1::text[]) and action='order.epoint_status' and metadata->>'source'='verified-provider-status' and metadata->>'status' in('failed','error','returned') order by entity_id,created_at desc",[ids])).rows;
 const evidence=new Map(rows.map(r=>[r.entity_id,r.value]));
 const missing=ids.filter(id=>!evidence.has(id));
 // Older attempts predate the status audit. Their verified get-status result
 // is still persisted; use its observation time, never infer an expiry by age.
 if(missing.length&&(await client.query("select to_regclass('mirpanel_community.epoint_purchases') is not null and to_regclass('mirpanel_community.epoint_checkout_requests') is not null present")).rows[0].present){
  const legacy=(await client.query("select p.order_id,q.result_status,q.result_code,q.result_checked_at from mirpanel_community.epoint_purchases p join mirpanel_community.epoint_checkout_requests q on q.id=p.id where p.order_id=any($1::uuid[]) and p.paid_at is null and q.result_status in('failed','error') and q.result_code='TIMEOUT' and q.result_checked_at is not null and q.candidate_transaction is not null",[missing])).rows;
  for(const r of legacy)evidence.set(r.order_id,{source:'verified-provider-status',status:r.result_status,code:r.result_code,at:r.result_checked_at});
 }
 return evidence;
}
export function providerCancellationInfo(status,code,time){
 if(!['failed','error','returned'].includes(status))return null;
 if(['failed','error'].includes(status)&&String(code)==='TIMEOUT')return {code:'provider_link_expired',source:'verified-provider-status',at:at(time),reason:'Ödəniş keçidinin müddəti bitib. Bu nəticə kartdan pul tutulduğunu və ya tutulmadığını təsdiqləmir.'};
 const cancelled=['failed','error'].includes(status)&&['180','canceled','cancelled'].includes(String(code));
 return {code:cancelled?'provider_cancelled':status==='returned'?'provider_returned':'provider_failed',source:'verified-provider-status',at:at(time),reason:cancelled?'Ödəniş provayderdə ləğv edilib.':status==='returned'?'Provayder geri qaytarma statusu bildirib. Geri ödənişin vəziyyəti ayrıca yoxlanılır.':'Ödəniş provayder tərəfindən uğursuz olaraq təsdiqlənib.'};
}
export function orderCancellationInfo(o,status){
 const f=o.fulfillment_cancellation,p=o.checkout_snapshot?.epointPayment;
 if(!f&&!['cancelled','rejected','expired'].includes(status))return null;
 if(reasonOmitted(f))return {code:'fulfillment_cancelled',source:f.source||'admin',reason:omittedCancellationText(f),reasonOmitted:true,at:at(f.at)};
 const reason=publicCancellationReason(f?.reason||o.rejection_reason);
 if(reason)return {code:f?'fulfillment_cancelled':'order_rejected',source:f?(f.source||'admin'):'recorded-order-reason',reason,at:at(f?.at||o.rejected_at)};
 const saved=p?.cancellationInfo,a=o.cancellation_audit;
 // Re-project historical generic failure text from the verified bank code.
 // This is read-only: financial records and their timestamps remain untouched.
 if(a?.source==='verified-provider-status'&&String(a.code)==='TIMEOUT'&&['failed','error'].includes(p?.providerStatus))return providerCancellationInfo(a.status,a.code,a.at);
 if(p?.providerCode==='TIMEOUT')return providerCancellationInfo(p.providerStatus,p.providerCode,saved?.at);
 if(saved?.source==='verified-provider-status'&&['provider_link_expired','provider_cancelled','provider_failed','provider_returned'].includes(saved.code))return {code:saved.code,source:saved.source,reason:publicCancellationReason(saved.reason),at:at(saved.at)};
 if(a?.source==='verified-provider-status'){const event=providerCancellationInfo(a.status,a.code,a.at);if(event)return event;}
 // No bank/user/admin attribution without durable evidence.
 return {code:'reason_not_recorded',source:'unknown',reason:'Ləğv səbəbi qeydə alınmayıb. Dəstəyə müraciət edin',at:null};
}
// The panel's archive says plainly that nobody wrote a reason, and who cancelled.
export function archivedCancellation(o){
 const info=orderCancellationInfo(o,o.status),by=o.fulfillment_cancellation?.by;
 return info&&{...info,...(info.reasonOmitted?{reason:REASON_NOT_GIVEN}:{}),...(by?{by}:{})};
}
