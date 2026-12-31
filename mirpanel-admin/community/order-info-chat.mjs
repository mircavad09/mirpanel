// "Problem bildir" as a card in the customer's chat. A card is computed from the team's request row
// (order_info_requests), so there is nothing to keep in step and no answer is ever copied here.
// Adds tables only. The customer's own problem form writes to the same table and never makes a card.
import {ensureSchema} from './schema-setup.mjs';
import {liveDeliverySQL} from './delivery-credentials.mjs';
import {PASSWORD_NOTE,SPOTIFY_RESET,isSpotify,passwordNoticeParts,securePasswordUrl} from './password-correction.mjs';
import {recordedProblemProduct} from '../team/order-problem-product.mjs';
import {ORDER_INFO,orderInfoReason} from './public/order-info-words.js';

const S='mirpanel_community.';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const infoEventId=id=>id+':info';
export const INFO_CHAT_SQL=`create table if not exists ${S}order_info_chat_start(id boolean primary key default true check(id),at timestamptz not null);
create table if not exists ${S}order_info_chat_old(request_id uuid primary key,remind boolean not null,remind_at timestamptz,created_at timestamptz not null default clock_timestamp());
alter table ${S}order_info_chat_start enable row level security;
alter table ${S}order_info_chat_old enable row level security;
revoke all on ${S}order_info_chat_start,${S}order_info_chat_old from public,anon,authenticated;`;
// A request the team wrote, never the customer's own form (support-problem-form.mjs).
const teamRequest="not(r.requested_by='support' and r.requested_role='owner')";
const shown=`${teamRequest} and (r.created_at>=(select at from ${S}order_info_chat_start) or exists(select 1 from ${S}order_info_chat_old old where old.request_id=r.id))`;
const present=async db=>(await db.query(`select to_regclass('${S}order_info_requests') is not null and to_regclass('${S}order_info_reads') is not null
 and to_regclass('${S}order_info_chat_start') is not null and to_regclass('${S}order_info_chat_old') is not null
 and to_regclass('${S}support_chat_notice_reads') is not null
 and exists(select 1 from pg_attribute where attrelid=to_regclass('${S}order_info_requests') and attname='product_line_id' and not attisdropped) ok`)).rows[0].ok;

const ended=new Set(['rejected','cancelled','canceled','refunded','expired','failed']);
// Nothing more is asked: a newer request, a delivery or a cancellation came after it.
export function infoClosed(row){
 if(row.status==='resolved'||row.fulfillment_cancellation?.full||ended.has(row.order_status))return true;
 const asked=+new Date(row.created_at),done=row.completed_at?+new Date(row.completed_at):null;
 if(done!==null||row.order_status==='completed'){
  // The seller may ask again after a delivery; the server accepts that answer too.
  if(!(row.requested_role==='seller'&&row.reason==='password'&&(done===null||done<=asked)))return true;
 }
 const line=Number(String(row.product_line_id||'').split(':')[1]||0);
 const records=(row.deliveries||[]).filter(d=>d.line===line);
 const wanted=Number(row.checkout_snapshot?.items?.[line]?.quantity||row.quantity||1);
 return records.reduce((n,d)=>n+Number(d.quantity),0)>=wanted&&records.some(d=>d.after); // compared by the database: a date here has no microseconds
}
async function rows(db,where,params,tail=''){
 return (await db.query(`select r.id,r.order_id,r.reason,r.note,r.status,r.requested_by,r.requested_role,r.product_line_id,r.created_at,r.customer_responded_at,
  r.update_cipher is not null answered,l.user_id,o.order_code::text order_code,o.product_id,o.product_title,o.plan_name,o.quantity,o.status order_status,o.completed_at,
  to_jsonb(o)->'fulfillment_cancellation' fulfillment_cancellation,
  jsonb_build_object('cartVersion',o.checkout_snapshot->'cartVersion','quantity',o.checkout_snapshot->'quantity','image',o.checkout_snapshot->'image','items',
   coalesce((select jsonb_agg(jsonb_build_object('productId',i->'productId','title',i->'title','planName',i->'planName','quantity',i->'quantity','image',i->'image') order by n)
    from jsonb_array_elements(case when jsonb_typeof(o.checkout_snapshot->'items')='array' then o.checkout_snapshot->'items' else '[]'::jsonb end) with ordinality item(i,n)),'[]'::jsonb)) checkout_snapshot,
  coalesce((select jsonb_agg(jsonb_build_object('line',d.line_index,'quantity',d.quantity,'after',d.delivered_at>r.created_at)) from ${S}customer_order_deliveries d where d.order_id=o.id and ${liveDeliverySQL('d')}),'[]'::jsonb) deliveries,
  -- What was read before the card existed is not a read card.
  (exists(select 1 from ${S}support_chat_notice_reads n where n.user_id=l.user_id and n.notice_id=r.id||':info')
   or exists(select 1 from ${S}order_info_reads seen where seen.request_id=r.id and seen.read_at>=(select at from ${S}order_info_chat_start))) seen
  from ${S}order_info_requests r join ${S}community_order_owners l on l.order_id=r.order_id and (r.user_id is null or r.user_id=l.user_id)
  join public.payment_orders o on o.id=r.order_id where ${shown} and ${where} order by r.created_at desc,r.id ${tail}`,params)).rows;
}
const bakuDay=value=>new Date(+new Date(value)+14400000).toISOString().slice(0,10);
const plain=value=>String(value||'').replace(/https:\/\/\S+/gi,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim().toLocaleLowerCase('az');
const SELLER_NOTE='Spotify şifrəniz yanlışdır, zəhmət olmasa yeni şifrəni göndərin.';
// The ready note only repeats the card's own sentence; a note written by a person is shown as it is.
function customNote(row,reason,link){
 const note=String(row.note||'').trim();
 if(!note||reason==='no_access')return null;
 if(reason==='password'){
  const said=plain(note);
  if([PASSWORD_NOTE,SELLER_NOTE].some(ready=>plain(ready)===said))return null;
  if(link?.notice_text&&plain(link.notice_text)===said&&/şifr/i.test(note)&&/(?:yanlış|səhv)/i.test(note))return null;
 }
 return passwordNoticeParts(note);
}
const picture=value=>{
 if(typeof value!=='string'||!value)return null;
 try{const url=new URL(value,'https://mirpanel.com/');return url.protocol==='https:'&&!url.username&&!url.password?(url.origin==='https://mirpanel.com'?url.pathname+url.search:url.href):null;}catch{return null;}
};
async function shape(db,list,loadCatalog){
 if(!list.length)return [];
 const links=list.some(row=>row.reason==='password')&&(await db.query(`select to_regclass('${S}product_reset_links') is not null ok`)).rows[0].ok?
  (await db.query(`select lower(product_match) match,url,notice_text from ${S}product_reset_links order by char_length(product_match) desc`)).rows:[];
 const cards=list.map(row=>{
  const reason=orderInfoReason(row.reason,row.note),line=recordedProblemProduct({...row,id:row.order_id},row.product_line_id);
  const title=line?.title||row.product_title||'Sifariş',plan=line?.plan||(line?'':row.plan_name)||'';
  const link=reason==='password'?links.find(x=>title.toLowerCase().includes(x.match)):null;
  const closed=infoClosed(row),state=closed?'closed':row.status==='customer_updated'?'sent':'waiting';
  const answered=row.status==='customer_updated'||row.answered,at=new Date(row.created_at).toISOString();
  const replied=answered&&row.customer_responded_at?new Date(row.customer_responded_at).toISOString():null;
  const item=row.checkout_snapshot?.items?.[line?.index??0];
  return {id:infoEventId(row.id),kind:'info',at,...(replied&&bakuDay(replied)===bakuDay(at)?{changedAt:replied}:{}),reason,state,answered:!!answered,
   requestId:row.id,orderId:row.order_id,orderCode:row.order_code,...(row.product_line_id?{productLineId:row.product_line_id}:{}),
   lines:[{title,plan,quantity:1}],productId:item?.productId||row.product_id,image:picture(line?.image||item?.image||row.checkout_snapshot?.image),
   ...(state==='waiting'?{note:customNote(row,reason,link),...(reason==='password'?{resetLink:isSpotify(title)?SPOTIFY_RESET:securePasswordUrl(link?.url||'')}:{})}:{}),
   customerRead:row.seen||row.status==='customer_updated'};
 });
 if(loadCatalog&&cards.some(card=>!card.image)){
  const catalog=await Promise.resolve().then(loadCatalog).catch(()=>null);
  for(const card of cards)if(!card.image)card.image=picture(catalog?.products?.find(p=>p.id===card.productId)?.image);
 }
 return cards.map(({productId,...card})=>card);
}
// Everything the customer may see. The reporter is never part of it.
export async function infoChatCards(db,user,{id=null,loadCatalog=null}={}){
 if(!user||!await present(db))return [];
 return shape(db,await rows(db,'l.user_id=$1 and ($2::uuid is null or r.id=$2)',[user,uuid.test(id||'')?id:null],'limit 25'),loadCatalog);
}
// The team's side of the same cards, with the name of whoever asked.
export async function infoTeamCards(db,user){
 if(!user||!await present(db))return [];
 const list=await rows(db,'l.user_id=$1',[user],'limit 25');
 if(!list.length)return [];
 const {rows:[t]}=await db.query(`select to_regclass('${S}team_accounts') is not null and to_regclass('${S}team_profiles') is not null people,to_regclass('${S}owner_support_profile') is not null owner`);
 const people=new Map(t.people?(await db.query(`select a.login,nullif(trim(concat_ws(' ',p.first_name,p.last_name)),'') name from ${S}team_accounts a left join ${S}team_profiles p on p.account_id=a.id where a.login=any($1::text[])`,[[...new Set(list.map(row=>row.requested_by))]])).rows.map(row=>[row.login,row.name]):[]);
 const owner=t.owner?(await db.query(`select nullif(trim(concat_ws(' ',first_name,last_name)),'') name from ${S}owner_support_profile where id`)).rows[0]?.name:null;
 const by=new Map(list.map(row=>[row.id,row.requested_role==='owner'?owner||'Admin':people.get(row.requested_by)||row.requested_by]));
 return (await shape(db,list,null)).map(({note,resetLink,...card})=>({...card,by:by.get(card.requestId)}));
}
// For the chat badge and for a cheap "did a card change" check of the open window.
export async function infoChatState(db,user){
 if(!user||!await present(db))return {unread:0,mark:''};
 const list=await rows(db,'l.user_id=$1',[user],'limit 25');
 const cards=list.map(row=>({id:row.id,state:infoClosed(row)?'closed':row.status,seen:row.seen}));
 return {unread:cards.filter(card=>card.state==='waiting_customer'&&!card.seen).length,mark:cards.map(card=>card.id.slice(0,8)+card.state[0]).join('.')};
}
// Requests that still wait for the customer on an open order.
export async function waitingInfo(db,ids){
 if(!ids.length||!await present(db))return new Set();
 return new Set((await rows(db,"r.id=any($1::uuid[]) and r.status='waiting_customer'",[ids])).filter(row=>!infoClosed(row)).map(row=>row.id));
}
// Runs once per database, whatever the number of servers and restarts: the moment the cards begin, the older
// requests that still wait, and one reminder letter for each of them unless the letter went out in the last day.
const DAY='24 hours',HOUR=3600000,BAKU=4*HOUR;
// A quarter of an hour after the start, and by day: between 10:00 and 21:00 in Baku.
export function remindAt(now=Date.now()){
 const local=now+BAKU+HOUR/4,day=local-local%(24*HOUR),hour=(local-day)/HOUR;
 return new Date((hour<10?day+10*HOUR:hour>=21?day+34*HOUR:local)-BAKU);
}
export async function ensureInfoChat(pool,{log=console.info,now=Date.now}={}){
 await ensureSchema(pool,'order-info-chat',INFO_CHAT_SQL);
 if((await pool.query(`select 1 from ${S}order_info_chat_start`)).rowCount)return;
 const c=await pool.connect();
 try{
  await c.query('begin');
  if(!(await c.query(`insert into ${S}order_info_chat_start(id,at) values(true,clock_timestamp()) on conflict do nothing returning id`)).rowCount){await c.query('commit');return;}
  const {rows:[t]}=await c.query(`select to_regclass('${S}order_info_requests') is not null requests,to_regclass('${S}customer_order_mail') is not null mail`);
  let cards=0,letters=0;const at=remindAt(now());
  if(t.requests){
   const open=(await c.query(`select r.id,r.order_id,r.status,r.reason,r.requested_role,r.product_line_id,r.created_at,l.user_id,o.status order_status,o.completed_at,o.quantity,o.checkout_snapshot,
     to_jsonb(o)->'fulfillment_cancellation' fulfillment_cancellation,r.created_at<clock_timestamp()-interval '${DAY}' remind,
     coalesce((select jsonb_agg(jsonb_build_object('line',d.line_index,'quantity',d.quantity,'after',d.delivered_at>r.created_at)) from ${S}customer_order_deliveries d where d.order_id=o.id and ${liveDeliverySQL('d')}),'[]'::jsonb) deliveries
    from ${S}order_info_requests r join ${S}community_order_owners l on l.order_id=r.order_id and (r.user_id is null or r.user_id=l.user_id) join public.payment_orders o on o.id=r.order_id
    where r.status='waiting_customer' and ${teamRequest} order by r.created_at`)).rows.filter(row=>!row.completed_at&&row.order_status!=='completed'&&!infoClosed(row));
   for(const row of open)cards+=(await c.query(`insert into ${S}order_info_chat_old(request_id,remind,remind_at) values($1,$2,$3) on conflict do nothing`,[row.id,row.remind,at])).rowCount;
   // The usual letter of the usual queue, spread out; the queue checks the order again before it sends.
   if(t.mail)for(const row of open.filter(row=>row.remind))letters+=(await c.query(`insert into ${S}customer_order_mail(event_key,order_id,next_at)
     values($1,$2,$4::timestamptz+$3*interval '30 seconds') on conflict do nothing`,
    [(row.reason==='password'?'password-correction:':'order-problem:')+row.id+':reminder',row.order_id,letters,at])).rowCount;
  }
  await c.query('commit');
  log('ORDER_INFO_CHAT_START',JSON.stringify({cards,letters,at:at.toISOString()}));
 }catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}
}
// One line of the support list: the team's newest request. Requests from before the cards keep the list as it was.
export async function infoNoticeSql(db){
 return await present(db)?`select l.user_id,'info',r.created_at,null::boolean,r.id,jsonb_build_object('reason',r.reason,'note',case when r.reason='other' then r.note end,'answered',r.update_cipher is not null)
  from ${S}order_info_requests r join ${S}community_order_owners l on l.order_id=r.order_id and (r.user_id is null or r.user_id=l.user_id)
  where ${teamRequest} and r.created_at>=(select at from ${S}order_info_chat_start)`:null;
}
export const infoListText=({reason,note,answered}={})=>{const words=ORDER_INFO[orderInfoReason(reason,note)];return answered?words.received:'Müştəriyə göndərildi: '+words.title;};
// SQL fragments for readChatNotices: whether this customer's request may be marked, and the shared read mark.
export const infoReadable=async db=>present(db);
export const infoReadSql=`exists(select 1 from ${S}order_info_requests r join ${S}community_order_owners l on l.order_id=r.order_id and (r.user_id is null or r.user_id=l.user_id) where l.user_id=$1 and r.id=w.ref and ${shown})`;
export async function markInfoSeen(db,user,ids){
 if(!ids.length)return;
 await db.query(`insert into ${S}order_info_reads(request_id) select r.id from ${S}order_info_requests r where r.id=any($2::uuid[])
  and exists(select 1 from ${S}community_order_owners l where l.order_id=r.order_id and l.user_id=$1) and (r.user_id is null or r.user_id=$1) on conflict do nothing`,[user,ids]);
}
