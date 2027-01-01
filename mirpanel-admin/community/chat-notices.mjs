// Notices about an order or the balance: what the support list shows as the last event, the cards written by
// this feature, and when the customer saw a card that has no row of its own. Adds rows only; no money here.
import {ensureSchema} from './schema-setup.mjs';
import {liveDeliverySQL} from './delivery-credentials.mjs';
import {infoNoticeSql,infoReadable,infoReadSql,markInfoSeen} from './order-info-chat.mjs';

const S='mirpanel_community.';
const uuid='[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}';
const noticeId=new RegExp(`^(?:notice:${uuid}|${uuid}:(?:cancelled|replacement|refund|info))$`,'i');
export const isChatNotice=id=>typeof id==='string'&&noticeId.test(id);
// `kind` has no check on purpose: an older server never meets a value it must refuse.
export const CHAT_NOTICES_SQL=`create table if not exists ${S}support_chat_notices(
 id uuid primary key,user_id text not null,kind text not null,event_at timestamptz not null default clock_timestamp(),
 card jsonb not null,read_at timestamptz);
create index if not exists support_chat_notices_user on ${S}support_chat_notices(user_id,event_at desc,id);
create table if not exists ${S}support_chat_notice_reads(
 user_id text not null,notice_id text not null,read_at timestamptz not null default clock_timestamp(),primary key(user_id,notice_id));
create table if not exists ${S}support_chat_notice_start(id boolean primary key default true check(id),at timestamptz not null default clock_timestamp());
insert into ${S}support_chat_notice_start(id) values(true) on conflict do nothing;
alter table ${S}support_chat_notices enable row level security;
alter table ${S}support_chat_notice_reads enable row level security;
alter table ${S}support_chat_notice_start enable row level security;
revoke all on ${S}support_chat_notices,${S}support_chat_notice_reads,${S}support_chat_notice_start from public,anon,authenticated;`;
export const ensureChatNotices=pool=>ensureSchema(pool,'support-chat-notices',CHAT_NOTICES_SQL);
const installed=async db=>(await db.query(`select to_regclass('${S}support_chat_notices') is not null and to_regclass('${S}support_chat_notice_reads') is not null ok`)).rows[0].ok;
const wake=user=>`select pg_notify('mirpanel_support_live',json_build_object('thread',t.id)::text) from (
 select id from ${S}support_threads where user_id=${user} order by (status<>'closed') desc,updated_at desc limit 1) t`;
export async function notifyCustomerThread(db,user){
 if(!(await db.query(`select to_regclass('${S}support_threads') is not null ok`)).rows[0].ok)return;
 await db.query(wake('$1'),[user]);
}
// After a cancellation or replacement is committed: open panels re-read. Never part of the money transaction.
export async function notifyOrderCustomers(db,orderIds){
 try{
  const {rows}=await db.query(`select distinct user_id from ${S}community_order_owners where order_id=any($1::uuid[])`,[orderIds]);
  for(const {user_id} of rows)await notifyCustomerThread(db,user_id);
 }catch{}
}
// Wraps the unchanged wallet function in one statement: money and card are saved together or not at all.
// A repeated request returns the first entry with idempotent=true and writes no second card.
export function withBalanceCard(call){
 return `with done as materialized (select ${call} entry), card as (
  insert into ${S}support_chat_notices(id,user_id,kind,event_at,card)
  select (entry->>'request_id')::uuid,entry->>'user_id','balance',(entry->>'created_at')::timestamptz,
   jsonb_build_object('cents',(entry->>'cents')::bigint,'after',(entry->>'after_cents')::bigint) from done
  where not coalesce((entry->>'idempotent')::boolean,false) on conflict(id) do nothing returning user_id
 ), told as (select pg_notify('mirpanel_support_live',json_build_object('thread',t.id)::text) from card cross join lateral (
  select id from ${S}support_threads where user_id=card.user_id order by (status<>'closed') desc,updated_at desc limit 1) t)
 select entry,(select count(*) from told) from done`;
}
// One card when the stock account behind an admin-bound entitlement is swapped.
export async function publishSwapCard(c,{id,user,product,orderCode}){
 await c.query(`insert into ${S}support_chat_notices(id,user_id,kind,card) values($1,$2,'replacement',$3) on conflict(id) do nothing`,[id,user,{product,orderCode}]);
 await notifyCustomerThread(c,user);
}
const shape=r=>r.kind==='wait'?{id:'notice:'+r.id,kind:'wait',at:r.event_at,orderId:r.card.orderId,orderCode:r.card.orderCode||null,endsOn:r.card.endsOn,text:r.card.text,lines:[{title:r.card.product,plan:'',quantity:1}]}:
 r.kind==='balance'?{id:'notice:'+r.id,kind:'balance',at:r.event_at,cents:Number(r.card.cents),after:Number(r.card.after)}:
 {id:'notice:'+r.id,kind:'replacement',at:r.event_at,orderCode:r.card.orderCode||null,lines:[{title:r.card.product,plan:'',quantity:1}]};
// Unread system notices that count on the chat badge, and a mark that tells an open window to read again.
export async function waitNoticeState(db,user){
 if(!user||!await installed(db))return {unread:0,mark:''};
 const {rows}=await db.query(`select id,read_at is null fresh from ${S}support_chat_notices where user_id=$1 and kind='wait' order by event_at desc,id limit 10`,[user]);
 return {unread:rows.filter(r=>r.fresh).length,mark:rows.map(r=>r.id.slice(0,8)+(r.fresh?'n':'r')).join('.')};
}
export async function chatNoticeCards(db,user,{page=0,id=null}={}){
 if(!user||!await installed(db))return [];
 const {rows}=await db.query(`select id,kind,event_at,card,read_at from ${S}support_chat_notices where user_id=$1 and ($2::uuid is null or id=$2)
  order by event_at desc,id limit 25 offset $3`,[user,id,page*25]);
 return rows.map(r=>({...shape(r),customerRead:!!r.read_at}));
}
// Money returned to the balance without a cancelled order. Only entries written after this feature started.
const refundSql=user=>`select l.user_id,l.request_id id,l.created_at at,l.cents from ${S}wallet_ledger l
  where ${user?`l.user_id=${user} and `:''}l.kind='purchase_refund' and l.created_at>=(select at from ${S}support_chat_notice_start)
  and not exists(select 1 from ${S}community_order_owners w join public.payment_orders o on o.id=w.order_id where w.user_id=l.user_id
   and (jsonb_typeof(o.fulfillment_cancellation)='object' or o.status in ('cancelled','canceled'))
   and (o.id=l.request_id or o.fulfillment_cancellation->'events' @> jsonb_build_array(jsonb_build_object('requestId',l.request_id::text))
    or o.checkout_snapshot->>'cartGroupId'=l.request_id::text))`;
export async function refundCards(db,user){
 if(!user||!await installed(db))return [];
 const reads=await noticeReads(db,user);
 return (await db.query(refundSql('$1')+' order by l.created_at desc,l.id desc limit 25',[user])).rows
  .map(r=>{const id=r.id+':refund';return {id,kind:'refund',at:r.at,cents:Number(r.cents),customerRead:seen(reads,id,r.at)};});
}
export async function noticeReads(db,user){
 if(!user||!await installed(db))return new Map();
 return new Map((await db.query(`select notice_id,read_at from ${S}support_chat_notice_reads where user_id=$1 order by read_at desc limit 500`,[user])).rows.map(r=>[r.notice_id,r.read_at]));
}
// A later event under the same id (a second partial cancellation) is unread again.
export const seen=(reads,id,at)=>reads.has(id)&&+new Date(reads.get(id))>=+new Date(at);
// The customer saw these cards. The rows are matched to this customer, so another account's id changes nothing.
export async function readChatNotices(pool,user,ids){
 const wanted=[...new Set(ids.filter(isChatNotice).map(id=>id.toLowerCase()))].slice(0,100);
 if(!user||!wanted.length)return false;
 await ensureChatNotices(pool);
 const own=wanted.filter(id=>id.startsWith('notice:')).map(id=>id.slice(7)),computed=wanted.filter(id=>!id.startsWith('notice:'));
 const present=(await pool.query(`select to_regclass('${S}problem_stock_deliveries') is not null replacements,to_regclass('${S}assigned_stock_notices') is not null assigned`)).rows[0];
 const info=computed.filter(id=>id.endsWith(':info')),readable=info.length>0&&await infoReadable(pool);
 const {rows:[row]}=await pool.query(`with own as (
   update ${S}support_chat_notices set read_at=clock_timestamp() where user_id=$1 and id=any($2::uuid[]) and read_at is null returning id
  ), wanted as (select x.id,split_part(x.id,':',1)::uuid ref,split_part(x.id,':',2) kind from unnest($3::text[]) x(id)
  ), computed as (
   insert into ${S}support_chat_notice_reads(user_id,notice_id)
   select $1,w.id from wanted w where
    w.kind='cancelled' and exists(select 1 from ${S}community_order_owners l join public.payment_orders o on o.id=l.order_id where l.user_id=$1 and o.id=w.ref and (jsonb_typeof(o.fulfillment_cancellation)='object' or o.status in ('cancelled','canceled')))
    or w.kind='refund' and exists(select 1 from ${S}wallet_ledger g where g.user_id=$1 and g.request_id=w.ref and g.kind='purchase_refund')
    ${present.replacements?`or w.kind='replacement' and exists(select 1 from ${S}problem_stock_deliveries p where p.user_id=$1 and p.id=w.ref)`:''}
    ${readable?`or w.kind='info' and ${infoReadSql}`:''}
   on conflict(user_id,notice_id) do update set read_at=excluded.read_at
    where support_chat_notice_reads.read_at<clock_timestamp()-interval '5 seconds' returning notice_id
  )${present.assigned?`, bell as (update ${S}assigned_stock_notices set read_at=clock_timestamp() where user_id=$1 and event_id=any($2::uuid[]) and read_at is null returning event_id)`:''}
  select (select count(*) from own)+(select count(*) from computed) changed`,[user,own,computed]);
 if(readable)await markInfoSeen(pool,user,info.map(id=>id.slice(0,36)));
 if(Number(row.changed))await notifyCustomerThread(pool,user);
 return true;
}
// Chat cards exist since this moment (order-chat.mjs); older orders keep the place their messages give them.
export const CARDS_SINCE='2026-12-08T22:39:34.000Z';
// SQL for the support list: the newest order or balance event of every customer, read once and joined before paging.
export async function latestNoticeSql(db){
 const {rows:[t]}=await db.query(`select to_regclass('${S}order_chat_events') events,to_regclass('${S}order_chat_item_events') items,
  to_regclass('${S}problem_stock_deliveries') replacements,to_regclass('${S}epoint_purchases') purchases,to_regclass('${S}support_chat_notices') notices,
  exists(select 1 from pg_attribute where attrelid='public.payment_orders'::regclass and attname='rejected_at' and not attisdropped) rejected,
  exists(select 1 from pg_attribute where attrelid=to_regclass('${S}order_chat_events') and attname='read_at' and not attisdropped) event_reads`);
 const info=await infoNoticeSql(db);
 const owned=`exists(select 1 from ${S}community_order_owners own where own.order_id=e.order_id and own.user_id=e.user_id)`;
 const unsaved=kind=>(t.events?` and not exists(select 1 from ${S}order_chat_events n where n.order_id=o.id and n.kind='${kind}')`:'')+
  (t.items&&kind==='completed'?` and not exists(select 1 from ${S}order_chat_item_events n where n.order_id=o.id)`:'');
 const orders=`${S}community_order_owners w join public.payment_orders o on o.id=w.order_id`;
 const paidAt=`case o.payment_source when 'wallet' then o.created_at when 'epoint' then ${t.purchases?`(select min(q.paid_at) from ${S}epoint_purchases q where q.order_id=o.id and q.user_id=w.user_id)`:'null::timestamptz'} else o.approved_at end`;
 const branches=[
  `select w.user_id,'cancelled' kind,coalesce(nullif(o.fulfillment_cancellation->>'at','')::timestamptz,${t.rejected?'o.rejected_at,':''}
    nullif(o.checkout_snapshot#>>'{epointPayment,cancellationInfo,at}','')::timestamptz) at,null::boolean seen,o.id ref,null::jsonb card
   from ${orders} where o.status in ('cancelled','canceled') or jsonb_typeof(o.fulfillment_cancellation)='object'`,
  // Orders whose card is not saved yet: the customer has not opened the site since.
  `select w.user_id,'completed',line.at,false,o.id,null::jsonb from (select distinct o.order_id id from ${S}customer_order_deliveries o where o.delivered_at>='${CARDS_SINCE}'${unsaved('completed').replaceAll('o.id','o.order_id')}) fresh
   join ${S}community_order_owners w on w.order_id=fresh.id join public.payment_orders o on o.id=fresh.id cross join lateral (
    select max(d.delivered_at) at from ${S}customer_order_deliveries d where d.order_id=o.id and ${liveDeliverySQL('d')}
     group by d.line_index having sum(d.quantity)>=coalesce((o.checkout_snapshot->'items'->d.line_index->>'quantity')::int,o.quantity,1)) line
   where o.payment_confirmed and line.at>='${CARDS_SINCE}'`,
  `select * from (select w.user_id,'paid',${paidAt} at,false,o.id,null::jsonb from ${orders}
   where o.created_at>='${CARDS_SINCE}'${unsaved('paid')} and (o.payment_confirmed or coalesce(o.payment_source,'') not in ('epoint','wallet') and o.status in ('approved','completed'))
    and coalesce(o.checkout_snapshot#>>'{epointPayment,excessPayment}','false')<>'true') p`,
  ...(t.events?[`select e.user_id,e.kind,e.event_at,${t.event_reads?'e.read_at is not null':'false'},e.order_id,null::jsonb from ${S}order_chat_events e where ${owned}`]:[]),
  ...(t.items?[`select e.user_id,'completed',e.event_at,e.card?'readAt',e.order_id,null::jsonb from ${S}order_chat_item_events e where ${owned}`]:[]),
  ...(t.replacements?[`select b.user_id,'replacement',min(b.created_at),null::boolean,(array_agg(b.id order by b.created_at,b.id))[1],null::jsonb from ${S}problem_stock_deliveries b group by b.user_id,b.order_id,coalesce(to_jsonb(b)->>'request_id',b.id::text)`]:[]),
  ...(t.notices?[`select n.user_id,n.kind,n.event_at,n.read_at is not null,n.id,n.card from ${S}support_chat_notices n`,
   `select f.user_id,'refund',f.at,null::boolean,f.id,jsonb_build_object('cents',f.cents) from (${refundSql()}) f`]:[]),
  ...(info?[info]:[])
 ];
 return `latest_notice as materialized (select l.user_id,l.kind,l.at,l.ref,l.card,${t.notices?`coalesce(l.seen,exists(select 1 from ${S}support_chat_notice_reads r where r.user_id=l.user_id and r.notice_id=l.ref||':'||l.kind and r.read_at>=l.at))`:'coalesce(l.seen,false)'} "read"
   from (select distinct on(e.user_id) e.* from (${branches.join('\n   union all ')}) e where e.at is not null
    order by e.user_id,e.at desc,array_position(array['balance','refund','replacement','cancelled','completed','wait','info','paid'],e.kind),e.ref) l)`;
}
