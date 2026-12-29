import {adminPurchaseEligible,adminPurchaseTotals} from './admin-customer-totals.mjs';
import {deliveryRecords} from './order-delivery.mjs';
import {supportOrderSummary} from './admin-customer-order.mjs';
import {avatarSource} from './public/avatar-stickers.js';
import {customerOrderBook} from './support-customer-orders.mjs';

const threadUuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const fail=(status,message)=>Object.assign(Error(message),{status});
const operations={topup_credit:'Balans artırıldı',purchase_debit:'Məhsul alındı',purchase_refund:'Geri ödəniş',admin_credit:'Əl ilə əlavə',admin_debit:'Əl ilə çıxarış'};
export async function supportCustomerProfile(pool,threadId){
 if(!threadUuid.test(threadId||''))throw fail(400,'Yazışma seçin.');
 const {rows:[profile]}=await pool.query(`select u.id,coalesce(nullif(trim(concat_ws(' ',p.first_name,p.last_name)),''),nullif(p.display_name,''),u.name) name,
  u.email,u."createdAt" as "registeredAt",a.last_seen as "lastSeen",n.member_number::text as "memberNumber",
  coalesce(w.cents,0)::text as "balanceCents",s.spent as "spentCents",
  case when not p.blocked then p.avatar_path end as avatar_path,
  to_regclass('mirpanel_community.user_referral_settings') is not null as has_referrals
  from mirpanel_community.support_threads t join mirpanel_community."user" u on u.id=t.user_id
  left join mirpanel_community.community_profiles p on p.user_id=u.id
  left join mirpanel_community.community_member_numbers n on n.user_id=u.id
  left join mirpanel_community.community_customer_activity a on a.user_id=u.id
  left join mirpanel_community.wallet_accounts w on w.user_id=u.id
  cross join lateral(select ${adminPurchaseTotals}
   from mirpanel_community.community_order_owners l join public.payment_orders o on o.id=l.order_id
   left join mirpanel_community.community_refunds f on f.order_id=o.id
   where l.user_id=u.id and ${adminPurchaseEligible}) s where t.id=$1`,[threadId]);
 if(!profile)throw fail(404,'Bu söhbət üçün müştəri profili tapılmadı.');
 const {avatar_path,has_referrals,...identity}=profile,{counts}=await customerOrderBook(pool,profile.id);
 identity.orderCount=counts.all;identity.activeCount=counts.active;
 const [orders,prices,referral]=await Promise.all([
  pool.query(`select o.id,o.order_code,o.product_id,o.product_title,o.plan_name,o.quantity,o.amount,o.currency,
   o.created_at,o.completed_at,o.status,o.checkout_snapshot,o.payment_confirmed,o.payment_source,
   to_jsonb(o)->'fulfillment_cancellation' fulfillment_cancellation,to_jsonb(o)->'plan_stop_snapshot' plan_stop_snapshot,
   to_jsonb(o)->>'service_expires_on' service_expires_on,to_jsonb(o)->>'service_expires_at' service_expires_at,
   to_jsonb(o)->>'saved_expiry' saved_expiry,to_jsonb(o)->>'epoint_rrn' epoint_rrn,
   to_jsonb(o)->>'epoint_transaction' epoint_transaction,to_jsonb(o)->>'epoint_bank_transaction' epoint_bank_transaction,
   to_jsonb(o)->>'epoint_card_mask' epoint_card_mask,to_jsonb(o)->>'epoint_payment_method' epoint_payment_method,
   to_jsonb(o)->>'epoint_status' epoint_status,to_jsonb(o)->>'epoint_message' epoint_message,
   to_jsonb(o)->>'epoint_code' epoint_code,to_jsonb(o)->>'epoint_paid_at' epoint_paid_at
   from public.payment_orders o join mirpanel_community.community_order_owners l
   on l.order_id=o.id where l.user_id=$1 order by o.created_at desc,o.id desc limit 5`,[profile.id]),
  pool.query('select product_id as product, cents::text from mirpanel_community.user_special_prices where user_id=$1 order by product_id limit 10',[profile.id]),
  has_referrals?pool.query('select basis_points from mirpanel_community.user_referral_settings where user_id=$1',[profile.id]):null
 ]);
 const records=await deliveryRecords(pool,orders.rows.map(o=>o.id));
 return {...identity,avatarUrl:avatar_path?.endsWith('.webp')?'/api/admin/community/support/avatar?id='+threadId:avatarSource({avatar_path}),
  specialPrices:prices.rows,referralBasisPoints:referral?.rows[0]?.basis_points??null,
  orders:orders.rows.map(o=>{const s=supportOrderSummary(o,records.filter(r=>r.order_id===o.id));return {id:o.id,code:s.order_code,title:s.product_title,at:s.created_at,presentation:s.presentation,epointEvidence:s.epointEvidence};})};
}

export async function supportCustomerBalance(pool,threadId,page){
 if(!threadUuid.test(threadId||''))throw fail(400,'Yazışma seçin.');
 page=Number(page??1);
 if(!Number.isSafeInteger(page)||page<1||page>10000)throw fail(400,'Tarixçə səhifəsi düzgün deyil.');
 const {rows:[account]}=await pool.query(`select t.user_id as id,u.name,
  coalesce(w.cents,0)::text cents,to_regclass('mirpanel_community.epoint_checkout_requests') is not null has_epoint
  from mirpanel_community.support_threads t join mirpanel_community."user" u on u.id=t.user_id
  left join mirpanel_community.wallet_accounts w on w.user_id=t.user_id where t.id=$1`,[threadId]);
 if(!account)throw fail(404,'Bu söhbət üçün balans tapılmadı.');
 const {has_epoint,...identity}=account;
 const {rows}=await pool.query(`with recent as materialized (
   select id,request_id,kind,cents::text,created_at,actor_id,reason from mirpanel_community.wallet_ledger where user_id=$1 order by created_at desc,id desc limit 21 offset $2
  ) select recent.id::text,recent.kind,recent.cents,recent.reason,coalesce(nullif(trim(concat_ws(' ',ap.first_name,ap.last_name)),''),nullif(ap.display_name,''),au.name) as actor_name,recent.created_at as at,related.code as "orderCode",related.product,related.rrn,related.transaction,
   case when recent.kind in ('purchase_debit','purchase_refund') then 'MirPanel balansı'
    when recent.kind='topup_credit' then coalesce(${has_epoint?`case bank.method
      when 'card' then 'Bank kartı' when 'birbank' then 'Birbank' when 'apple-pay' then 'Apple Pay'
      when 'google-pay' then 'Google Pay' when 'm10' then 'm10' end,`:''}
     case when manual.id is not null then coalesce(nullif(manual.card_bank,''),'Kartdan karta') end,'Ödəniş üsulu qeydə alınmayıb')
    else 'Admin' end as method
  from recent left join mirpanel_community."user" au on au.id=recent.actor_id
  left join mirpanel_community.community_profiles ap on ap.user_id=recent.actor_id
  left join mirpanel_community.wallet_topups manual on recent.kind='topup_credit' and manual.user_id=$1 and manual.id::text=recent.request_id::text
  ${has_epoint?"left join mirpanel_community.epoint_checkout_requests bank on recent.kind='topup_credit' and bank.user_id=$1 and bank.id::text=recent.request_id::text":''}
  left join lateral (select o.order_code::text code,o.product_title product,to_jsonb(o)->>'epoint_rrn' rrn,to_jsonb(o)->>'epoint_transaction' transaction
   from mirpanel_community.community_order_owners l join public.payment_orders o on o.id=l.order_id
   where l.user_id=$1 and recent.kind in ('purchase_debit','purchase_refund')
    and (o.id::text=recent.request_id::text or o.checkout_snapshot->>'cartGroupId'=recent.request_id::text
     or (to_jsonb(o)#>'{fulfillment_cancellation,events}') @> jsonb_build_array(jsonb_build_object('requestId',recent.request_id::text)))
   order by o.created_at desc limit 1) related on true order by recent.created_at desc,recent.id desc`,[account.id,(page-1)*20]);
 return {...identity,page,more:rows.length>20,items:rows.slice(0,20).map(row=>({...row,title:operations[row.kind]||'Balans əməliyyatı'}))};
}
