import {deliveryLines} from '../community/order-delivery.mjs';
import {ensureSchema} from '../community/schema-setup.mjs';
import {waitChoice,waitEnd} from './spotify-wait-text.mjs';

const forbidden=message=>Object.assign(Error(message),{status:403});
const conflict=message=>Object.assign(Error(message),{status:409});
const duration=30*60*1000;
const priorityDuration=5*60*1000;

export function spotifyOwnLine(order,index,line=deliveryLines(order)[index]){
 if(line?.productId!=='spotify')return false;
 const snap=order.checkout_snapshot?.cartVersion===2?order.checkout_snapshot.items?.[index]:order.checkout_snapshot;
 const title=[line.title,line.planName,snap?.productName,snap?.planName].join(' ').normalize('NFKC');
 return (/(?:öz hesab|oz hesab|own account|your account|hesabınıza)/iu.test(title)||snap?.deliveryType==='customer_account')&&!/hazır|hazir|ready|ortaq|shared|yeni hesab|new account/iu.test(title);
}
export function spotifyOwnOrder(order,index){
 if(!order?.payment_confirmed||order.completed_at||order.fulfillment_hold||order.fulfillment_cancellation?.full||order.checkout_snapshot?.epointPayment?.hold||!['approved','paid','preparing','reviewing'].includes(order.status))return false;
 return index==null?deliveryLines(order).some((line,i)=>spotifyOwnLine(order,i,line)):spotifyOwnLine(order,index);
}

export function spotifyPriority(order){
 const openedAt=[order?.checkout_snapshot?.epointPayment?.confirmedAt,order?.approved_at,order?.payment_source==='wallet'&&order.created_at]
  .filter(Boolean).map(millis).find(Number.isFinite);
 return openedAt==null?{}:{openedAt,priorityUntil:openedAt+priorityDuration};
}

// "Not expired yet": the seller keeps the order until the customer's own plan ends. The moment of return is the
// ordinary deadline, so the same sweep that frees a 30 minute claim brings this order back after any restart.
export const spotifyDateWaiting=(state,now)=>!!state?.waitUntil&&!!state.takenBy&&!state.delivered&&!state.waiting&&
 state.deadlineAt===waitEnd(state.waitUntil)&&state.deadlineAt>now;
export const spotifyReadyToRenew=(state,now)=>!!state?.waitUntil&&!state.delivered&&waitEnd(state.waitUntil)<=now;
function expireClaim(state,now){
 return !state.waiting&&state.takenBy&&state.deadlineAt!=null&&state.deadlineAt<=now?
  {...state,takenBy:null,takenAt:null,deadlineAt:null,onlySeller:state.permanent?state.onlySeller:null}:state;
}

export function spotifyVisibility(order,claim,pair,actor,now){
 const state=expireClaim({...spotifyPriority(order),...claim},now);
 const member=pair.find(p=>p.id===actor),primary=pair.find(p=>p.login==='hammad');
 const assigned=pair.some(p=>p.id===state.onlySeller)?state.onlySeller:null;
 const exclusive=primary&&state.priorityUntil>now&&!assigned?state.priorityUntil:null;
 const primaryClaim=primary&&state.takenBy===primary.id&&state.takenAt<state.priorityUntil;
 const visible=!!member&&(!spotifyDateWaiting(state,now)||state.takenBy===actor)&&(!state.delivered||state.takenBy===actor)&&(!assigned||assigned===actor)&&
  (!(exclusive||primaryClaim)||primary.id===actor);
 return {state,visible,exclusiveUntil:visible&&primary?.id===actor&&pair.length>1?exclusive:null};
}

export function spotifyClaimTransition(previous,pair,actor,action,now,{endsOn}={}){
 const defaults={takenBy:null,takenAt:null,deadlineAt:null,onlySeller:null,permanent:false,waiting:false,...previous};
 const member=pair.find(p=>p.id===actor),other=pair.find(p=>p.id!==actor);
 if(action==='expire'){
  const state=expireClaim(defaults,now);
  return state===defaults?previous:state;
 }
 const {state,visible}=spotifyVisibility(null,defaults,pair,actor,now);
 if(action==='reply'){
  if(actor!=null||!state.waiting||!state.takenBy)throw forbidden('No open password request');
  return {...state,waiting:false,deadlineAt:now+duration,customerRepliedAt:now};
 }
 if(!visible)throw forbidden('This order is not available to you');
 if(action==='take'){
  if(state.takenBy===actor)return previous;
  if(state.takenBy){const login=pair.find(p=>p.id===state.takenBy)?.login||'Another seller';throw conflict(login.charAt(0).toUpperCase()+login.slice(1)+' already took it');}
  return {...state,takenBy:actor,takenAt:now,deadlineAt:now+duration,waiting:false};
 }
 if(state.takenBy!==actor||state.waiting)throw forbidden('Take the order first');
 if(action==='wait'){
  const day=waitChoice(endsOn,now);
  if(spotifyDateWaiting(state,now)&&state.waitUntil===day)return previous;
  return {...state,waitUntil:day,deadlineAt:waitEnd(day),customerRepliedAt:null};
 }
 if(spotifyDateWaiting(state,now))throw forbidden('This order is waiting for its date');
 if(action==='deliver-unit')return {...state,onlySeller:actor,permanent:true};
 if(action==='deliver')return {...state,deadlineAt:null,delivered:true};
 if(action==='password')return {...state,waiting:true,deadlineAt:null,customerRepliedAt:null};
 if(action==='pass'||action==='free'){
  if(!other||state.permanent||action==='free'&&!['sultan','hammad'].includes(member.login))throw forbidden('This order cannot be passed');
  return {...state,takenBy:null,takenAt:null,deadlineAt:null,onlySeller:other.id,permanent:action==='free'};
 }
 throw forbidden('Unknown order action');
}

const table='mirpanel_community.spotify_order_claims';
export const spotifyClaimSchema=`create table if not exists ${table} (
 order_id uuid primary key,
 taken_by uuid, taken_at timestamptz, deadline_at timestamptz, only_seller uuid,
 permanent boolean not null default false, waiting boolean not null default false,
 delivered boolean not null default false, customer_replied_at timestamptz,
 history jsonb not null default '[]'::jsonb
);
alter table ${table} add column if not exists opened_at timestamptz,add column if not exists priority_until timestamptz,
 add column if not exists wait_until date,add column if not exists wait_noticed_at timestamptz,add column if not exists returned_on date;
revoke all on ${table} from public,anon,authenticated;`;
export const ensureSpotifyClaims=pool=>ensureSchema(pool,'spotify-order-claims',spotifyClaimSchema,{indexes:[
 ['mirpanel_community.spotify_order_claims_due','create index concurrently if not exists spotify_order_claims_due on mirpanel_community.spotify_order_claims(deadline_at) where not waiting and not delivered and taken_by is not null'],
 ['mirpanel_community.spotify_order_claims_priority','create index concurrently if not exists spotify_order_claims_priority on mirpanel_community.spotify_order_claims(priority_until) where not delivered'],
 ['mirpanel_community.spotify_order_claims_wait','create index concurrently if not exists spotify_order_claims_wait on mirpanel_community.spotify_order_claims(wait_until) where wait_until is not null and not delivered']
]});
const columns='order_id,taken_by,taken_at,deadline_at,only_seller,permanent,waiting,delivered,customer_replied_at,history,opened_at,priority_until,wait_until::text wait_until,wait_noticed_at';
const millis=value=>value==null?null:+new Date(value);
const instant=value=>value==null?null:new Date(value);
const projection=row=>row?{takenBy:row.taken_by,takenAt:millis(row.taken_at),deadlineAt:millis(row.deadline_at),onlySeller:row.only_seller,permanent:row.permanent,waiting:row.waiting,delivered:row.delivered,customerRepliedAt:millis(row.customer_replied_at),history:row.history,...(row.wait_until?{waitUntil:row.wait_until,waitNoticedAt:millis(row.wait_noticed_at)}:{}),...(row.opened_at?{openedAt:millis(row.opened_at),priorityUntil:millis(row.priority_until)}:{})}:{};

export async function spotifyPair(c){
 const rows=(await c.query(`select a.id,lower(trim(a.login)) login from mirpanel_community.team_accounts a
  join mirpanel_community.team_product_access p on p.account_id=a.id and p.product_id='spotify'
  where a.role='seller' and not a.blocked and lower(trim(a.login)) in ('sultan','hammad') order by login`)).rows;
 return rows.filter(row=>rows.filter(r=>r.login===row.login).length===1);
}
export async function spotifyClaimRows(c,ids){
 if(!ids.length||!(await c.query(`select to_regclass('${table}') present`)).rows[0]?.present)return new Map();
 return new Map((await c.query(`select ${columns} from ${table} where order_id=any($1::uuid[])`,[ids])).rows.map(row=>[row.order_id,projection(row)]));
}
export async function openSpotifyPriority(c,order){
 const {openedAt,priorityUntil}=spotifyPriority(order);
 if(openedAt==null)return;
 await c.query(`insert into ${table}(order_id,opened_at,priority_until,history) values($1,$2,$3,$4)
  on conflict(order_id) do nothing`,[order.id,instant(openedAt),instant(priorityUntil),JSON.stringify([{action:'received',at:openedAt}])]);
}
export async function rememberSpotifyOpening(pool,{orderId,epointId}){
 const {rows:[order]}=await pool.query(`select id,status,created_at,approved_at,completed_at,payment_confirmed,
  payment_source,product_id,product_title,plan_name,quantity,checkout_snapshot,
  to_jsonb(o)->'fulfillment_cancellation' fulfillment_cancellation,to_jsonb(o)->>'fulfillment_hold' fulfillment_hold
  from public.payment_orders o where (product_id='spotify' or checkout_snapshot @> '{"items":[{"productId":"spotify"}]}'::jsonb)
  and id=${epointId?"(select order_id from mirpanel_community.epoint_purchases where id=$1 and paid_at is not null)":'$1'}`,
 [epointId||orderId]);
 if(!spotifyOwnOrder(order))return;
 await ensureSpotifyClaims(pool);
 await openSpotifyPriority(pool,order);
}

// Every caller must hold the payment_orders row lock, including report and
// customer correction. No credentials or message text are written to this table.
export async function changeSpotifyClaim(c,order,pair,actor,action,options){
 const {rows:[clock]}=await c.query('select clock_timestamp() at');
 const now=millis(clock.at);
 await openSpotifyPriority(c,order);
 await c.query(`insert into ${table}(order_id,history) values($1,$2) on conflict do nothing`,[order.id,JSON.stringify([{action:'received',at:millis(order.created_at)??now}])]);
 const row=(await c.query(`select ${columns} from ${table} where order_id=$1 for update`,[order.id])).rows[0];
 const previous={...spotifyPriority(order),...projection(row)};
 if(previous.delivered)throw conflict('The order was already delivered');
 const expired=spotifyClaimTransition(previous,pair,null,'expire',now);
 const next=spotifyClaimTransition(expired,pair,actor,action,now,options);
 if(next===previous)return previous;
 const history=[...(previous.history||[]),...(expired!==previous?[{action:previous.waitUntil&&previous.deadlineAt===waitEnd(previous.waitUntil)?'returned':'expire',actor:previous.takenBy,at:now}]:[]),
  {action,actor,at:now,other:next.onlySeller||null,...(action==='wait'?{endsOn:next.waitUntil}:{})}];
 if(action==='take'&&expired!==previous)await c.query(`update ${table} set taken_by=null,taken_at=null,deadline_at=null,only_seller=$2 where order_id=$1`,[order.id,expired.onlySeller]);
 const values=[order.id,next.takenBy,instant(next.takenAt),instant(next.deadlineAt),next.onlySeller,!!next.permanent,!!next.waiting,!!next.delivered,instant(next.customerRepliedAt),JSON.stringify(history)];
 if(action!=='take')values.push(row.taken_by);
 const updated=await c.query(`update ${table} set taken_by=$2,taken_at=$3,deadline_at=$4,only_seller=$5,permanent=$6,waiting=$7,delivered=$8,customer_replied_at=$9,history=$10
  where order_id=$1 and ${action==='take'?'taken_by is null':'taken_by is not distinct from $11::uuid'} returning order_id`,values);
 if(updated.rowCount!==1)throw conflict('Another seller changed this order');
 if(action==='wait')await c.query(`update ${table} set wait_until=$2,wait_noticed_at=$3,returned_on=null where order_id=$1`,[order.id,next.waitUntil,instant(now)]);
 return {...next,history,...(action==='wait'?{changed:true}:{})};
}

export async function expireSpotifyClaims(c){
 await c.query(`with due as (select order_id from ${table} where priority_until<=clock_timestamp() and not delivered
  and not history @> '[{"action":"priority-ended"}]'::jsonb order by priority_until limit 200 for update skip locked)
  update ${table} s set history=s.history||jsonb_build_array(jsonb_build_object('action','priority-ended','at',extract(epoch from s.priority_until)*1000))
  from due where s.order_id=due.order_id`);
 return c.query(`with due as (select order_id from ${table} where deadline_at<=clock_timestamp() and not waiting and not delivered and taken_by is not null order by deadline_at limit 200 for update skip locked)
 update ${table} s set history=s.history||jsonb_build_array(jsonb_build_object('action',case when s.deadline_at=(s.wait_until::timestamp at time zone 'Asia/Baku') then 'returned' else 'expire' end,'actor',s.taken_by,'at',extract(epoch from clock_timestamp())*1000)),
 taken_by=null,taken_at=null,deadline_at=null,only_seller=case when permanent then only_seller else null end
 from due where s.order_id=due.order_id and s.deadline_at<=clock_timestamp() and not s.waiting and not s.delivered returning s.order_id`);
}
