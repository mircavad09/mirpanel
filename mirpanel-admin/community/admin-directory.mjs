import {orderPresentation} from '../../order-card-presentation.mjs';
import {orderPaymentView} from '../order-payment-view.mjs';
import {paymentStatus} from '../payment-status.mjs';
import {customerOrderConfirmed} from '../customer-order-eligibility.mjs';
import {readOrderRefundEvidence} from '../order-refund-view.mjs';
import {customerOrderImage} from '../customer-order-image.mjs';
import {customerStatus,deliveryLines} from './order-delivery.mjs';
// Explicit projections only: never expose credentials, sessions or OAuth tokens.
import {adminOrderSummary} from './admin-customer-order.mjs';
import {legacyOrders} from './netflix-room-legacy.mjs';
import {deliveryRecords} from './order-delivery.mjs';
import {tierFor} from './repository.mjs';
import {avatarSource} from './public/avatar-stickers.js';
import {SITE_PRESENCE_ID} from './public-service.mjs';
// The activity table keeps one signed-in site observation per account.
const active30 = "a.last_seen between statement_timestamp()-interval '30 minutes' and statement_timestamp()";
export async function countActive30(pool){
 const {rows:[{total}]}=await pool.query(`select count(*)::int as total from community_customer_activity a
 where a.user_id<>'mirpanel-system-bot-v1' and ${active30}`);
 return total;
}
export async function adminDirectory(pool,repo,{q='',page='1',id,filter='all',loadCatalog}={}){
 if(!['all','online','banned','active30'].includes(filter))throw Object.assign(Error('Filtr düzgün deyil.'),{status:400});
 if(typeof q!=='string'||q.length>100||!/^\d{1,5}$/.test(String(page))||Number(page)<1)throw Object.assign(Error('Axtarış düzgün deyil.'),{status:400});
 if(id&&(typeof id!=='string'||id.length>128))throw Object.assign(Error('ID düzgün deyil.'),{status:400});
 const where=`u.id<>'mirpanel-system-bot-v1' and ($1::text is null or u.id=$1) and
 ($2='' or position(lower($2) in lower(concat_ws(' ',u.id,n.member_number::text,u.email,u.name,p.first_name,p.last_name)))>0)
 and ($3='all' or ($3='active30' and ${active30}) or ($3='banned' and p.blocked and (p.ban_until is null or p.ban_until>clock_timestamp())) or ($3='online' and exists(select 1 from community_presence v join session s on s.id=v.session_id and s."userId"=u.id where v.user_id=u.id and v.tab_id<>'${SITE_PRESENCE_ID}' and v.last_seen>clock_timestamp()-interval '45 seconds' and s."expiresAt">clock_timestamp())))`;
 const params=[id||null,q.trim(),filter];
 const {rows:[{total,users:rows,asOf}]}=await pool.query(`
 with matching as (
  select u.id from "user" u
  left join community_profiles p on p.user_id=u.id
  left join community_member_numbers n on n.user_id=u.id
  left join community_customer_activity a on a.user_id=u.id
  where ${where}
 ), paged as (
 select u.id,u.name,u.email,u."emailVerified",u."createdAt" as "createdAt",n.member_number::text as "memberNumber",
 p.first_name as "firstName",p.last_name as "lastName",p.avatar,p.avatar_path as "avatarPath",p.blocked,p.ban_until as "banUntil",p.muted_permanent as "mutedPermanent",p.muted_until as "mutedUntil",
 coalesce((select w.cents::text from wallet_accounts w where w.user_id=u.id),'0') as "balanceCents",
 (select coalesce(sum(greatest(0,round(o.amount*100)::bigint-coalesce(f.cents,0))),0)::text from community_order_owners l join public.payment_orders o on o.id=l.order_id left join community_refunds f on f.order_id=o.id where l.user_id=u.id and o.status in ('approved','completed') and o.currency='AZN') as "spentCents",
 (select count(*)::int from community_order_owners l join public.payment_orders o on o.id=l.order_id where l.user_id=u.id and o.status in ('approved','completed')) as "orderCount",
 a.last_seen as "lastSeen",
 exists(select 1 from community_presence v join session s on s.id=v.session_id and s."userId"=u.id where v.user_id=u.id and v.tab_id<>'${SITE_PRESENCE_ID}' and v.last_seen>clock_timestamp()-interval '45 seconds' and s."expiresAt">clock_timestamp()) as online
 from matching m join "user" u on u.id=m.id
 left join community_profiles p on p.user_id=u.id left join community_member_numbers n on n.user_id=u.id
 left join community_customer_activity a on a.user_id=u.id
 order by case when $3='active30' then a.last_seen end desc nulls last,u."createdAt" desc,u.id
 limit 20 offset $4
 )
 select (select count(*)::int from matching) as total,statement_timestamp() as "asOf",
 coalesce((select json_agg(paged order by case when $3='active30' then "lastSeen" end desc nulls last,"createdAt" desc,id) from paged),'[]'::json) as users
 `,[...params,(Number(page)-1)*20]);
 for(const row of rows)row.avatarUrl=avatarSource({avatar:row.avatar,avatar_path:row.avatarPath});
 if(!id)return{users:rows,total,page:Number(page),hasMore:Number(page)*20<total,asOf};
 if(!rows[0])throw Object.assign(Error('İstifadəçi tapılmadı.'),{status:404});
 const profile=(await pool.query(`select display_name,avatar,avatar_path,first_name,last_name,phone,whatsapp,social_links from community_profiles where user_id=$1`,[id])).rows[0]||null;
 const rawOrders=(await pool.query(`select o.id,to_jsonb(o)->>'payment_source' payment_source,to_jsonb(o)->>'product_id' product_id,o.order_code,o.product_title,o.plan_name,o.amount,o.currency,o.status,o.created_at,to_jsonb(o)->>'service_expires_on' service_expires_on,to_jsonb(o)->'checkout_snapshot' as checkout_snapshot,(to_jsonb(o)->>'quantity')::int as quantity,(to_jsonb(o)->>'payment_confirmed')::boolean as payment_confirmed,to_jsonb(o)->>'completed_at' as completed_at,to_jsonb(o)->'fulfillment_cancellation' as fulfillment_cancellation from community_order_owners l join public.payment_orders o on o.id=l.order_id where l.user_id=$1 order by o.created_at desc,o.id desc limit 50`,[id])).rows;
 const deliveryTable=(await pool.query("select to_regclass('mirpanel_community.customer_order_deliveries') present")).rows[0].present;
 const legacy=await legacyOrders(pool,id,{limit:50});
 const combined=[...rawOrders,...legacy].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)||String(b.id).localeCompare(String(a.id))).slice(0,50);
 const records=deliveryTable?await deliveryRecords(pool,rawOrders.map(o=>o.id)):[];
 records.push(...legacy.map(o=>({id:o.id,order_id:o.id,line_index:0,quantity:1})));
 const [catalog,refunds]=await Promise.all([
  Promise.resolve().then(()=>loadCatalog?.()).catch(()=>null),
  readOrderRefundEvidence(pool,id,rawOrders.filter(o=>o.fulfillment_cancellation).map(o=>o.id)).catch(()=>new Map())
 ]);
 const products=new Map((catalog?.products||[]).map(p=>[p.id,p]));
 const orders=combined.map(o=>{
  const delivered=records.filter(d=>d.order_id===o.id),status=customerStatus(o,delivered);
  const lines=deliveryLines(o);
  const items=lines.map((line,index)=>{
   const art=customerOrderImage(line.image,products.get(line.productId||o.product_id)?.image);
   return {product:line.title,package:line.planName,quantity:line.quantity,unitCents:o.amount==null?null:line.unitCents,
    ...art,delivered:delivered.filter(d=>d.line_index===index).reduce((n,d)=>n+d.quantity,0),
    cancelled:o.fulfillment_cancellation?.lines?.find(l=>l.index===index)?.quantity||0};
  });
  const provider=o.checkout_snapshot?.epointPayment,evidence=refunds.get(o.id);
  const presentation=orderPresentation({
   status,cancellation:o.fulfillment_cancellation,deliveries:['preparing','completed'].includes(status)
    ?delivered.map(d=>({line:d.line_index,quantity:d.quantity})):[],
   paymentConfirmed:customerOrderConfirmed(o)||!!o.fulfillment_cancellation&&['approved','completed'].includes(o.status),
   refund:{cents:evidence?.walletRefundCents||evidence?.providerRecordedRefundCents||0},
   ...(provider?{payment:orderPaymentView(o,status),fulfillmentHold:provider.fulfillmentHold===true,
    paymentState:o.payment_confirmed?'paid':paymentStatus({status:provider.providerStatus,abandoned:provider.attemptAbandoned})==='pending'?'pending':'failed'}:{})
  },items);
  return {...adminOrderSummary(o,delivered),items,presentation};
 });
 const totalCents=await repo.total(id),cfg=await repo.config();
 if(profile)profile.avatarUrl=avatarSource(profile);
 return{user:rows[0],profile,orders,totalCents,tier:tierFor(totalCents,cfg.tiers),ordersLimited:orders.length===50};
}
