// Customer-safe projection only: never expose a provider's raw response.
export function publicCancellationReason(value){
 if(typeof value!=='string')return null;
 return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/(şifrə|password|token|secret|api[_ -]?key|təsdiq kodu)\s*[:=]\s*\S+/gi,'$1: [gizlədilib]').replace(/https?:\/\/\S+/g,url=>{try{const u=new URL(url);for(const k of [...u.searchParams.keys()])if(/token|secret|password|code|key/i.test(k))u.searchParams.set(k,'[gizlədilib]');u.username='';u.password='';return u.href;}catch{return '[keçid]';}}).trim().slice(0,1000)||null;
}
const at=value=>Number.isFinite(Date.parse(value))?new Date(value).toISOString():null;
export async function cancellationEvidence(client,ids){
 if(!ids.length)return new Map();
 const rows=(await client.query("select distinct on(entity_id) entity_id,jsonb_build_object('source',metadata->>'source','status',metadata->>'status','code',metadata->>'code','at',created_at) value from public.payment_audit_log where entity_id=any($1::text[]) and action='order.epoint_status' and metadata->>'source'='verified-provider-status' and metadata->>'status' in('failed','error','returned') order by entity_id,created_at desc",[ids])).rows;
 return new Map(rows.map(r=>[r.entity_id,r.value]));
}
export function providerCancellationInfo(status,code,time){
 if(!['failed','error','returned'].includes(status))return null;
 const cancelled=['failed','error'].includes(status)&&['180','canceled','cancelled'].includes(String(code));
 return {code:cancelled?'provider_cancelled':status==='returned'?'provider_returned':'provider_failed',source:'verified-provider-status',at:at(time),reason:cancelled?'Ödəniş provayderdə ləğv edilib.':status==='returned'?'Provayder geri qaytarma statusu bildirib. Geri ödənişin vəziyyəti ayrıca yoxlanılır.':'Ödəniş provayder tərəfindən uğursuz olaraq təsdiqlənib.'};
}
export function orderCancellationInfo(o,status){
 const f=o.fulfillment_cancellation,p=o.checkout_snapshot?.epointPayment;
 if(!f&&!['cancelled','rejected','expired'].includes(status))return null;
 const reason=publicCancellationReason(f?.reason||o.rejection_reason);
 if(reason)return {code:f?'fulfillment_cancelled':'order_rejected',source:f?(f.source||'admin'):'recorded-order-reason',reason,at:at(f?.at||o.rejected_at)};
 const saved=p?.cancellationInfo,a=o.cancellation_audit;
 if(saved?.source==='verified-provider-status'&&['provider_cancelled','provider_failed','provider_returned'].includes(saved.code))return {code:saved.code,source:saved.source,reason:publicCancellationReason(saved.reason),at:at(saved.at)};
 if(a?.source==='verified-provider-status'){const event=providerCancellationInfo(a.status,a.code,a.at);if(event)return event;}
 // No bank/user/admin attribution without durable evidence.
 return {code:'reason_not_recorded',source:'unknown',reason:'Ləğv səbəbi qeydə alınmayıb. Dəstəyə müraciət edin',at:null};
}
