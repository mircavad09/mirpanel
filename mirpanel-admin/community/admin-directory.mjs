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
import {adminPurchaseEligible,adminPurchaseTotals} from './admin-customer-totals.mjs';
// The activity table keeps one signed-in site observation per account.
const PAGE_SIZE=50;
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
 const online=`v.tab_id<>'${SITE_PRESENCE_ID}' and v.last_seen>statement_timestamp()-interval '45 seconds' and s."expiresAt">statement_timestamp()`;
 const sources='community_presence v join session s on s.id=v.session_id and s."userId"=v.user_id';
 const matching=`from "user" u
  left join community_profiles p on p.user_id=u.id
  left join community_member_numbers n on n.user_id=u.id
  left join community_customer_activity a on a.user_id=u.id
  where u.id<>'mirpanel-system-bot-v1' and ($1::text is null or u.id=$1)
  and ($2='' or position(lower($2) in lower(concat_ws(' ',u.id,n.member_number::text,u.email,u.name,p.first_name,p.last_name)))>0)
  and ($3='all' or ($3='active30' and ${active30}) or ($3='banned' and p.blocked and (p.ban_until is null or p.ban_until>statement_timestamp()))
    or ($3='online' and exists(select 1 from ${sources} where v.user_id=u.id and ${online})))`;
 const params=[id||null,q.trim(),filter];
 const sort=(alias,activity)=>`case when $3='active30' then ${activity} end desc nulls last,${alias}."createdAt" desc,${alias}.id`;
 const [pageResult,countResult]=await Promise.all([
  pool.query(`with paged as materialized (
   select u.id,u.name,u.email,u."emailVerified",u."createdAt",n.member_number::text as "memberNumber",
    p.first_name as "firstName",p.last_name as "lastName",p.avatar,p.avatar_path as "avatarPath",
    p.blocked,p.ban_until as "banUntil",p.muted_permanent as "mutedPermanent",p.muted_until as "mutedUntil",a.last_seen as "lastSeen"
   ${matching} order by ${sort('u','a.last_seen')} limit $4 offset $5
  ), order_totals as (
   select l.user_id,${adminPurchaseTotals}
   from paged p join community_order_owners l on l.user_id=p.id
   join public.payment_orders o on o.id=l.order_id
   left join community_refunds f on f.order_id=o.id where ${adminPurchaseEligible} group by l.user_id
  ), online_users as (
   select distinct v.user_id from ${sources} join paged p on p.id=v.user_id where ${online}
  )
  select p.id,p.name,p.email,p."emailVerified",p."createdAt",p."memberNumber",p."firstName",p."lastName",p.avatar,p."avatarPath",p.blocked,p."banUntil",p."mutedPermanent",p."mutedUntil",p."lastSeen",coalesce(w.cents::text,'0') as "balanceCents",coalesce(t.spent::text,'0') as "spentCents",
   coalesce(t.orders,0) as "orderCount",v.user_id is not null as online,statement_timestamp() as "asOf"
  from paged p left join wallet_accounts w on w.user_id=p.id
  left join order_totals t on t.user_id=p.id left join online_users v on v.user_id=p.id
  order by ${sort('p','p."lastSeen"')}`,[...params,PAGE_SIZE,(Number(page)-1)*PAGE_SIZE]),
  id?null:pool.query('select count(*)::int as total '+matching,params)
 ]);
 const asOf=pageResult.rows[0]?.asOf;
 const rows=pageResult.rows.map(({asOf,...row})=>row);
 const total=countResult?.rows[0].total??rows.length;
 for(const row of rows)row.avatarUrl=avatarSource({avatar:row.avatar,avatar_path:row.avatarPath});
 if(!id)return{users:rows,total,page:Number(page),hasMore:Number(page)*PAGE_SIZE<total,asOf};
 if(!rows[0])throw Object.assign(Error('İstifadəçi tapılmadı.'),{status:404});
 const profile=(await pool.query(`select display_name,avatar,avatar_path,first_name,last_name,phone,whatsapp,social_links from community_profiles where user_id=$1`,[id])).rows[0]||null;
 const rawOrders=(await pool.query(`select o.id,to_jsonb(o)->>'payment_source' payment_source,to_jsonb(o)->>'product_id' product_id,o.order_code,o.product_title,o.plan_name,o.amount,o.currency,o.status,o.created_at,to_jsonb(o)->>'service_expires_on' service_expires_on,to_jsonb(o)->'checkout_snapshot' as checkout_snapshot,(to_jsonb(o)->>'quantity')::int as quantity,(to_jsonb(o)->>'payment_confirmed')::boolean as payment_confirmed,to_jsonb(o)->>'completed_at' as completed_at,to_jsonb(o)->'fulfillment_cancellation' as fulfillment_cancellation from community_order_owners l join public.payment_orders o on o.id=l.order_id where l.user_id=$1 order by o.created_at desc,o.id desc limit 50`,[id])).rows;
 const {rows:[tables]}=await pool.query(`select
  to_regclass('mirpanel_community.customer_order_deliveries') is not null delivery,
  to_regclass('mirpanel_community.user_special_prices') is not null prices,
  to_regclass('mirpanel_community.staff_replacements') is not null replacements`);
 const legacy=await legacyOrders(pool,id,{limit:50});
 const combined=[...rawOrders,...legacy].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)||String(b.id).localeCompare(String(a.id))).slice(0,50);
 const records=tables.delivery?await deliveryRecords(pool,rawOrders.map(o=>o.id)):[];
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
 const {rows:[counts]}=await pool.query(`select
  (select count(*)::int from community_order_owners where user_id=$1) orders,
  ${tables.prices?'(select count(*)::int from user_special_prices where user_id=$1)':'0'} prices,
  ${tables.replacements?'(select count(*)::int from staff_replacements where user_id=$1)':'0'} replacements`,[id]);
 const totalCents=Number(rows[0].spentCents),cfg=await repo.config();
 const {rows:[login]}=await pool.query(`select exists(select 1 from account where "userId"=$1 and "providerId"='google') google,
  exists(select 1 from account where "userId"=$1 and "providerId"='credential' and password is not null) credential`,[id]);
 if(profile)profile.avatarUrl=avatarSource(profile);
 return{user:rows[0],profile,orders,totalCents,loginMethod:login.google?'google':login.credential?'email':null,tabCounts:{...counts,referrals:0,stats:counts.orders},tier:tierFor(await repo.total(id),cfg.tiers),ordersLimited:orders.length===50};
}
