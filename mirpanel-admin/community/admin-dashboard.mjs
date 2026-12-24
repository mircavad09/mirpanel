import { counts } from "./public-service.mjs";
import {countActive30} from "./admin-directory.mjs";
import {recipientHash} from "./marketing-mail.mjs";
import {adminPendingDeliveries} from "./order-delivery.mjs";
import {readyStockWaitingScopes} from "./ready-stock.mjs";
import {customerOrderConfirmedSql} from "../customer-order-eligibility.mjs";
import {ensureSchema} from "./schema-setup.mjs";
import {bakuDate,shiftCalendarDays} from "../payment-order-lifecycle.mjs";

// Indexes for the dashboard reads; versioned, short lock_timeout, never blocks startup.
const indexSql=`
create index if not exists verification_identifier_idx on mirpanel_community.verification(identifier);
create index if not exists payment_orders_service_expiry_idx on public.payment_orders(service_expires_on) where service_expires_on is not null;
do $$ begin
 if to_regclass('mirpanel_community.epoint_checkout_requests') is not null then
  create index if not exists epoint_checkout_requests_created_idx on mirpanel_community.epoint_checkout_requests(created_at);
 end if;
end $$;`;
export function ensureDashboardIndexes(pool){
 return ensureSchema(pool,"admin-dashboard-indexes-v1",indexSql).catch(error=>{console.error("DASHBOARD_INDEX_MIGRATION",error?.code||"",error?.message||String(error));});
}

const LOW_STOCK=3;
const day=date=>`(timestamp '${date} 00:00' at time zone 'Asia/Baku')`;
const confirmed=customerOrderConfirmedSql("o");
const live=`o.status not in ('cancelled','canceled','rejected','expired') and to_jsonb(o)->>'fulfillment_cancellation' is null and ${confirmed}`;
const optional=promise=>promise.catch(()=>null);

// E-mail notification consent ("bildirişləri aktiv et"): verification rows
// marketing-consent:<user>. Active = enabled, for the user's current verified
// address, not blocked and not suppressed — the same rule as marketing-preferences.
export async function notificationConsents(pool,security,{today=bakuDate(),limit=20}={}){
 const [consents,suppressed]=await Promise.all([
  pool.query(`select v.value,u.id,u.email,u."emailVerified" verified,coalesce(p.blocked,false) blocked,coalesce(n.member_number::text,u.id) member,
    coalesce(nullif(btrim(concat_ws(' ',p.first_name,p.last_name)),''),nullif(btrim(u.name),''),'Ad göstərilməyib') as name
   from mirpanel_community.verification v
   join mirpanel_community."user" u on v.id='marketing-consent:'||u.id
   left join mirpanel_community.community_profiles p on p.user_id=u.id
   left join mirpanel_community.community_member_numbers n on n.user_id=u.id
   where v.identifier='marketing-consent'`),
  pool.query(`select substr(id,length('marketing-suppression:')+1) hash from mirpanel_community.verification where identifier='marketing-suppression'`)
 ]);
 const blockedHashes=new Set(suppressed.rows.map(r=>r.hash)),since=Date.parse(new Date(`${today}T00:00:00+04:00`).toISOString());
 const active=[];
 for(const row of consents.rows){
  let consent;try{consent=JSON.parse(row.value);}catch{continue;}
  if(!consent?.enabled||!row.verified||row.blocked||!row.email)continue;
  const hash=recipientHash(security,row.email);
  if(consent.recipientHash!==hash||blockedHashes.has(hash))continue;
  active.push({id:row.member,name:row.name,email:row.email,at:consent.at||null});
 }
 active.sort((a,b)=>String(b.at).localeCompare(String(a.at)));
 return {total:active.length,today:active.filter(x=>Date.parse(x.at)>=since).length,recent:active.slice(0,limit)};
}

async function sales(pool,today){
 const from=shiftCalendarDays(today,-6),yesterday=shiftCalendarDays(today,-1);
 const rows=(await pool.query(`select to_char(o.created_at at time zone 'Asia/Baku','YYYY-MM-DD') as day,count(*)::int as orders,
   coalesce(sum(case when o.currency='AZN' then round(o.amount*100) else 0 end),0)::bigint::text as cents
  from public.payment_orders o where o.created_at>=${day(from)} and ${live} group by 1 order by 1`)).rows;
 const byDay=new Map(rows.map(r=>[r.day,{orders:r.orders,cents:Number(r.cents)}]));
 const week=Array.from({length:7},(_,i)=>{const d=shiftCalendarDays(from,i);return {day:d,...(byDay.get(d)||{orders:0,cents:0})};});
 return {today:byDay.get(today)||{orders:0,cents:0},yesterday:byDay.get(yesterday)||{orders:0,cents:0},week};
}

async function lowStock(pool,catalog){
 const titles=new Map((catalog?.products||[]).filter(p=>p.active!==false).map(p=>[p.id,p.title]));
 const managed=(await pool.query(`select p.product_id,count(u.id) filter (where u.delivery_id is null and (to_jsonb(u)->>'review_reason') is null)::int ready
  from mirpanel_community.ready_stock_plans p left join mirpanel_community.ready_stock_units u
   on (u.product_id,u.plan_key,u.plan_signature)=(p.product_id,p.plan_key,p.plan_signature)
  group by p.product_id`)).rows;
 const ready=new Map(managed.map(r=>[r.product_id,r.ready]));
 if((await pool.query("select to_regclass('mirpanel_community.netflix_room_sellable') is not null x")).rows[0].x)
  ready.set("netflix",(await pool.query("select count(*)::int n from mirpanel_community.netflix_room_sellable")).rows[0].n);
 return [...ready].filter(([id,n])=>n<LOW_STOCK&&titles.has(id)).map(([id,n])=>({id,title:titles.get(id),ready:n})).sort((a,b)=>a.ready-b.ready||a.title.localeCompare(b.title));
}

async function expiringSoon(pool,today){
 const legacy=(await pool.query("select to_regclass('mirpanel_community.netflix_room_legacy') is not null x")).rows[0].x;
 return (await pool.query(`select count(*)::int n from (
   select o.id from public.payment_orders o where o.service_expires_on between $1::date and $2::date and o.status in ('approved','completed') and to_jsonb(o)->>'fulfillment_cancellation' is null
   ${legacy?'union all select a.id from mirpanel_community.netflix_room_legacy a where a.paid_until between $1::date and $2::date':''}) x`,[today,shiftCalendarDays(today,3)])).rows[0].n;
}
// A dashboard used to enqueue 13 reads at once, including two identical
// pending scans. Only share the in-flight unfiltered ID read, never a session.
const dashboardReads=new WeakMap();
export async function adminDashboard(db,{security,loadCatalog,today=bakuDate()}={}) {
 void ensureDashboardIndexes(db);
 const catalog=loadCatalog?await Promise.resolve().then(loadCatalog).catch(()=>null):null;
 let lanes=dashboardReads.get(db);
 if(!lanes){lanes={slots:[Promise.resolve(),Promise.resolve()],next:0};dashboardReads.set(db,lanes);}
 const pool={query(...args){
  const slot=lanes.next++%2;
  const result=lanes.slots[slot].then(()=>db.query(...args));
  lanes.slots[slot]=result.then(()=>{},()=>{});
  return result;
 }};
 const pending=lanes.pending??=adminPendingDeliveries(pool).finally(()=>{delete lanes.pending;});
 const [users,orders,wallet,active30,pushUsers,consents,paidWaiting,daily,payments,stock,waitingScopes,expiring,recent]=await Promise.all([
  counts(pool,{website:true}),
  pool.query(`select count(*)::int as total,
    count(*) filter (where o.status in ('reviewing','new_receipt_requested') and not (${confirmed}))::int as unpaid
    from public.payment_orders o`),
  pool.query("select coalesce(sum(cents),0)::text as cents from wallet_accounts"),
  countActive30(pool),
  pool.query(`select coalesce(n.member_number::text,u.id) as id,
    coalesce(nullif(btrim(concat_ws(' ',p.first_name,p.last_name)),''),nullif(btrim(u.name),''),'Ad göstərilməyib') as name
    from mirpanel_community."user" u
    left join mirpanel_community.community_member_numbers n on n.user_id=u.id
    left join mirpanel_community.community_profiles p on p.user_id=u.id
    join (select distinct t.user_id from mirpanel_community.support_push_devices d
      join mirpanel_community.support_threads t on t.id=d.thread_id and d.owner_key='u:'||t.user_id) subscribed
      on subscribed.user_id=u.id
    order by name,u.id`).then(result=>result.rows,()=>null),
  security?optional(notificationConsents(pool,security,{today})):null,
  optional(pending),
  optional(sales(pool,today)),
  optional(pool.query(`select count(*) filter (where result_status='success')::int success,
    count(*) filter (where result_status in ('failed','error','returned') or state='declined')::int failed
    from mirpanel_community.epoint_checkout_requests where created_at>=${day(today)}`).then(r=>r.rows[0])),
  optional(lowStock(pool,catalog)),
  optional(readyStockWaitingScopes(pool,pending)),
  optional(expiringSoon(pool,today)),
  optional(pool.query(`select o.order_code,o.product_title,o.amount::text,o.currency,o.status,${confirmed} as paid,o.created_at,
    coalesce(nullif(btrim(u.name),''),'—') customer
   from public.payment_orders o left join mirpanel_community.community_order_owners l on l.order_id=o.id
   left join mirpanel_community."user" u on u.id=l.user_id order by o.created_at desc limit 10`).then(r=>r.rows))
 ]);
 return {
  users:users.members,online:users.online,active30,
  notifications:consents,
  // Support-chat push subscribers (unchanged); the dashboard counter uses `notifications`.
  notificationUsers:pushUsers,
  orders:orders.rows[0].total,
  pendingOrders:paidWaiting?paidWaiting.length:null,
  unpaidAttempts:orders.rows[0].unpaid,
  walletCents:wallet.rows[0].cents,
  sales:daily,payments,lowStock:stock,
  stockWaiting:waitingScopes?[...waitingScopes.values()].reduce((n,x)=>n+x,0):null,
  expiringSoon:expiring,
  recentOrders:recent?recent.map(o=>({code:String(o.order_code),customer:o.customer,product:o.product_title,amount:o.amount==null?null:Number(o.amount),currency:o.currency,
   status:o.status==='completed'?'Tamamlanıb':['cancelled','canceled','rejected','expired'].includes(o.status)?'Ləğv':o.paid?'Ödənilib':'Ödənilməyib',at:o.created_at})):null
 };
}
