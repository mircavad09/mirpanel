import {renewalDueAt} from './renewal-contract.mjs';
import {subscriptionReminderEntries} from './subscriptions.mjs';
import {ensureSchema} from './schema-setup.mjs';

const dateAt=value=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Baku',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));
export function exactExpiry({expiresOn,explicitAt,deliveredAt,period}={}){
 const explicit=renewalDueAt(explicitAt);
 if(explicit&&(!expiresOn||dateAt(explicit)===expiresOn))return {at:explicit,source:'saved-service-expiry'};
 if(explicit)return {at:null,source:'expiry-date-conflict'};
 const start=renewalDueAt(deliveredAt);
 if(start&&period&&Number.isInteger(period.count)&&period.count>0){
  // Calendar arithmetic in Baku (UTC+04:00), preserving the delivery clock.
  const d=new Date(Date.parse(start)+14400000);
  if(period.unit==='days')d.setUTCDate(d.getUTCDate()+period.count);
  else if(period.unit==='months'){const day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+period.count);const end=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(day,end));}
  else return {at:null,source:'unknown-historical-period'};
  const at=new Date(d.getTime()-14400000).toISOString();
  if(expiresOn&&dateAt(at)===expiresOn)return {at,source:'delivery+saved-period'};
  return {at:null,source:'delivery-period-date-conflict'};
 }
 return {at:null,source:'date-only-expiry'};
}

export async function ensureRenewalTiming(pool){
 await ensureSchema(pool,'renewal-exact-timing-v1',`create table if not exists mirpanel_community.renewal_execution_timing(
 order_id uuid not null references public.payment_orders(id),line_index integer not null,
 source_id uuid not null,expires_at timestamptz,state text not null check(state in('waiting','review','due','closed')),
 evidence text not null,queued_at timestamptz,lag_ms bigint,updated_at timestamptz not null default clock_timestamp(),
 primary key(order_id,line_index));
 create index if not exists renewal_execution_due on mirpanel_community.renewal_execution_timing(expires_at) where state='waiting';`);
}

// Durable metadata only: never charges, creates an order, allocates inventory,
// sends a notification or extends a subscription. Views use the exact instant
// as well, so a delayed worker cannot release a renewal early.
export async function reconcileRenewalTiming(pool,{now=Date.now()}={}){
 const c=await pool.connect();try{
  await c.query('begin');
  if(!(await c.query('select pg_try_advisory_xact_lock(714025002) locked')).rows[0].locked){await c.query('rollback');return {busy:true};}
  const rows=(await c.query(`select r.order_id,r.line_index,r.source_id,r.user_id,r.expires_on::text completed_expiry,o.status,o.payment_confirmed,o.checkout_snapshot,
   to_jsonb(o)->'fulfillment_cancellation' cancellation
   from mirpanel_community.subscription_renewals r join public.payment_orders o on o.id=r.order_id
   where o.checkout_snapshot->'items'->r.line_index->>'renewalKind'='existing'
   and (r.expires_on is null or exists(select 1 from mirpanel_community.renewal_execution_timing t where t.order_id=r.order_id and t.line_index=r.line_index and t.state<>'closed'))
   order by o.id for update of o`)).rows;
  const fresh=(await c.query(`select o.id order_id,(line.n-1)::int line_index,(line.item->>'previousSubscriptionId')::uuid source_id,
   u.user_id,o.status,o.payment_confirmed,o.checkout_snapshot,
   to_jsonb(o)->'fulfillment_cancellation' cancellation,
   exists(select 1 from mirpanel_community.customer_order_deliveries d where d.order_id=o.id and d.line_index=line.n-1) delivered
   from public.payment_orders o join mirpanel_community.community_order_owners u on u.order_id=o.id
   cross join lateral jsonb_array_elements(case when jsonb_typeof(o.checkout_snapshot->'items')='array'
    then o.checkout_snapshot->'items' else '[]'::jsonb end) with ordinality line(item,n)
   where o.checkout_snapshot @> '{"items":[{"renewalKind":"netflix-new","netflixPurchase":true}]}'
   and line.item->>'renewalKind'='netflix-new' and line.item->>'netflixPurchase'='true'
   and o.payment_confirmed and (o.status in ('approved','reviewing','new_receipt_requested')
    or exists(select 1 from mirpanel_community.renewal_execution_timing t where t.order_id=o.id and t.line_index=line.n-1 and t.state<>'closed'))
   order by o.id for update of o`)).rows;
  rows.push(...fresh);
  const users=[...new Set(rows.map(r=>r.user_id))],sources=[];
  for(let i=0;i<users.length;i+=50)sources.push(...await subscriptionReminderEntries(c,users.slice(i,i+50),null,undefined,true));
  let changed=0;
  for(const r of rows){
   const item=r.checkout_snapshot.items[r.line_index],source=sources.find(s=>s.id===r.source_id&&s.userId===r.user_id&&s.productId===item.productId);
   let timing=source?.expiresOn===item.renewalBaseExpiresOn?{at:(item.renewalKind==='netflix-new'?source.netflixDueAt:null)||source.expiresAt||null,source:item.renewalKind==='netflix-new'&&source.netflixDueAt&&!source.expiresAt?'netflix-delivery+saved-period':source.expiryTimeSource||'date-only-expiry'}:{at:null,source:'source-expiry-changed'};
   const closed=r.delivered||!!r.completed_expiry||!!r.cancellation||['cancelled','rejected','expired'].includes(r.status)||!r.payment_confirmed;
   const prior=(await c.query('select * from mirpanel_community.renewal_execution_timing where order_id=$1 and line_index=$2',[r.order_id,r.line_index])).rows[0];
   if(closed&&prior)timing={at:prior.expires_at?.toISOString()||null,source:prior.evidence};
   const state=closed?'closed':!timing.at?'review':Date.parse(timing.at)<=now?'due':'waiting';
   const queued=state==='due'?(prior?.queued_at||new Date(now).toISOString()):null;
   if(!prior||prior.state!==state||(prior.expires_at?.toISOString()||null)!==timing.at||prior.evidence!==timing.source){
    await c.query(`insert into mirpanel_community.renewal_execution_timing(order_id,line_index,source_id,expires_at,state,evidence,queued_at,lag_ms)
     values($1,$2,$3,$4,$5,$6,$7,$8) on conflict(order_id,line_index) do update set expires_at=excluded.expires_at,state=excluded.state,evidence=excluded.evidence,
     queued_at=coalesce(renewal_execution_timing.queued_at,excluded.queued_at),lag_ms=coalesce(renewal_execution_timing.lag_ms,excluded.lag_ms),updated_at=clock_timestamp()`,
     [r.order_id,r.line_index,r.source_id,timing.at,state,timing.source,queued,queued?Math.max(0,Date.parse(queued)-Date.parse(timing.at)):null]);
    await c.query("insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata) values('system','renewal-timing','subscription.execution_timing','order',$1,$2)",[r.order_id,{line:r.line_index,state,expiresAt:timing.at,source:timing.source,queuedAt:queued,lagMs:queued?Math.max(0,Date.parse(queued)-Date.parse(timing.at)):null}]);
    changed++;
   }
   if(item.renewalTimingVersion!==1||item.renewalDueAt!==timing.at||item.renewalTimeSource!==timing.source){
    const next={...item,renewalTimingVersion:1,renewalDueAt:timing.at,renewalTimeSource:timing.source};
    await c.query('update public.payment_orders set checkout_snapshot=jsonb_set(checkout_snapshot,$2::text[],$3::jsonb) where id=$1',[r.order_id,['items',String(r.line_index)],next]);
   }
  }
  const next=(await c.query("select min(expires_at) at from mirpanel_community.renewal_execution_timing where state='waiting'")).rows[0]?.at;
  await c.query('commit');return {changed,next:next?.getTime()||null};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}
export function createExactRenewalWorker(pool,{onError=()=>console.warn('RENEWAL_TIMING_RETRY'),reconcile=reconcileRenewalTiming,clock=Date.now,maxDiscoveryMs=5000,autoStart=true}={}){
 let stopped=false,timer,running=false,started=false;
 async function tick(){if(stopped||running)return;running=true;let next=null;try{next=(await reconcile(pool)).next;}catch{onError();}finally{running=false;if(!stopped){const delay=next?Math.max(1,Math.min(maxDiscoveryMs,next-clock())):maxDiscoveryMs;timer=setTimeout(tick,delay);timer.unref?.();}}}
 const start=()=>{if(!started&&!stopped){started=true;void tick();}};
 if(autoStart)start();
 return {start,wake(){if(started){clearTimeout(timer);void tick();}},stop(){stopped=true;clearTimeout(timer);}};
}
