// Read-only financial evidence for an already owner-scoped order page.
import {orderCancellationInfo} from './order-cancellation-info.mjs';
export async function readOrderRefundEvidence(c,userId,ids){
 if(!ids.length)return new Map();
 const present=(await c.query("select to_regclass('mirpanel_community.epoint_purchases') purchases,to_regclass('mirpanel_community.epoint_checkout_requests') requests,to_regclass('mirpanel_community.topup_finance_facts') finance")).rows[0];
 const rows=(await c.query(`select o.id,coalesce((select sum(w.cents) from mirpanel_community.wallet_ledger w where w.user_id=l.user_id and (w.request_id=o.id or exists(select 1 from jsonb_array_elements(coalesce(o.fulfillment_cancellation->'events','[]'::jsonb)) e where e->>'requestId'=w.request_id::text)) and w.kind='purchase_refund'),0)::text wallet_refund_cents,
 (select max(w.created_at) from mirpanel_community.wallet_ledger w where w.user_id=l.user_id and (w.request_id=o.id or exists(select 1 from jsonb_array_elements(coalesce(o.fulfillment_cancellation->'events','[]'::jsonb)) e where e->>'requestId'=w.request_id::text)) and w.kind='purchase_refund') wallet_refunded_at
 from public.payment_orders o join mirpanel_community.community_order_owners l on l.order_id=o.id where l.user_id=$1 and o.id=any($2::uuid[])`,[userId,ids])).rows;
 const map=new Map(rows.map(r=>[r.id,{walletRefundCents:Number(r.wallet_refund_cents),walletRefundedAt:r.wallet_refunded_at}]));
 if(present.purchases&&present.requests){const external=(await c.query(`select p.order_id,p.paid_at,q.result_status from mirpanel_community.epoint_purchases p join mirpanel_community.epoint_checkout_requests q on q.id=p.id where p.user_id=$1 and p.order_id=any($2::uuid[])`,[userId,ids])).rows;for(const r of external)if(map.has(r.order_id))Object.assign(map.get(r.order_id),{paidAt:r.paid_at,providerStatus:r.result_status});}
 if(present.finance){const external=(await c.query(`select o.id,coalesce(sum(f.cents),0)::text cents,max(f.occurred_at) at from public.payment_orders o join mirpanel_community.community_order_owners l on l.order_id=o.id join mirpanel_community.topup_finance_facts f on f.operation_id=o.id ${present.purchases?"or f.operation_id in(select p.id from mirpanel_community.epoint_purchases p where p.order_id=o.id)":''} where l.user_id=$1 and o.id=any($2::uuid[]) and f.source='epoint' and f.kind='refund' group by o.id`,[userId,ids])).rows;for(const r of external)if(map.has(r.id))Object.assign(map.get(r.id),{providerRecordedRefundCents:Number(r.cents),providerRecordedRefundAt:r.at});}
 return map;
}
export function orderRefundView(order,evidence){
 if(!evidence)return {state:'unknown',destination:null,message:'Geri qaytarma məlumatı hazırda yoxlanılmır. Yenidən cəhd edin.'};
 const e=evidence;
 if(e.walletRefundCents>0)return {state:'wallet_refunded',destination:'mirpanel',cents:e.walletRefundCents,at:e.walletRefundedAt||null,message:'Məbləğ MirPanel balansınıza qaytarılıb'};
 if(e.providerRecordedRefundCents>0)return {state:'provider_recorded',destination:'provider',cents:e.providerRecordedRefundCents,at:e.providerRecordedRefundAt||null,message:'Provayder üzrə geri qaytarma qeydə alınıb. Bu, MirPanel balansına mədaxil deyil.'};
 if(order.fulfillment_cancellation?.refundStatus==='card_pending')return {state:'bank_pending',destination:'bank',message:'Kart üzrə geri ödəniş gözlənilir.'};
 if(e.providerStatus==='returned')return {state:'provider_review',destination:'provider',message:'Provayder geri qaytarma statusu bildirib; qaytarılan məbləğ və banka çatması hələ təsdiqlənməyib.'};
 if(order.payment_confirmed!==true&&!e.paidAt&&orderCancellationInfo(order,'rejected')?.code==='provider_link_expired')return {state:'not_created_expired_link',destination:null,message:'MirPanel-də uğurlu ödəniş və geri qaytarma qeydi yoxdur. Kartdan tutulma və ya müvəqqəti bloklanma ayrıca bank yoxlaması tələb edir.'};
 if(order.checkout_snapshot?.epointPayment?.attemptAbandoned&&!['failed','error'].includes(e.providerStatus))return {state:'unresolved',destination:null,message:'Əvvəlki ödənişin yekun nəticəsi hələ təsdiqlənməyib. Geri qaytarma qeydi yoxdur.'};
 if(order.payment_source==='epoint'&&order.payment_confirmed===false&&!e.paidAt)return {state:'not_created_unconfirmed',destination:null,message:'Geri qaytarma qeydi yoxdur. Ödəniş təsdiqlənmədiyindən avtomatik qaytarma yaradılmayıb.'};
 return {state:'not_recorded',destination:null,message:'Geri qaytarma təsdiqlənməyib. Dəstəyə müraciət edin.'};
}
