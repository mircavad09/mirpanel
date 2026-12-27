import {randomUUID} from 'node:crypto';
import {publishAfterHoursNotice} from './support-after-hours.mjs';

const S='mirpanel_community.';
export const TOPUP_CHAT='wallet-topup-chat';

// One system marker per manual topup. No receipt, payment credentials or money
// writes here; the existing wallet transaction remains authoritative.
export async function publishTopupNotice(c,topup,{afterHours=true,at}={}){
 if(!(await c.query(`select to_regclass('${S}support_messages') present`)).rows[0]?.present)return;
 if((await c.query(`select 1 from ${S}support_messages where id=$1`,[topup.id])).rowCount)return;
 await c.query('select pg_advisory_xact_lock(hashtextextended($1,927001))',[topup.user_id]);
 let thread=(await c.query(`select id from ${S}support_threads where user_id=$1 and status<>'closed' order by updated_at desc limit 1`,[topup.user_id])).rows[0];
 if(!thread)thread=(await c.query(`insert into ${S}support_threads(id,user_id,status,mode) values($1,$2,'waiting','waiting') returning id`,[randomUUID(),topup.user_id])).rows[0];
 const amount=(Number(topup.requested_cents)/100).toFixed(2).replace('.',',');
 const marker=await c.query(`insert into ${S}support_messages(id,thread_id,client_id,sender,body,request_hash) values($1,$2,$1,'system',$3,$4) on conflict(id) do nothing`,[topup.id,thread.id,'Balans artırma · '+amount+' ₼',TOPUP_CHAT]);
 if(marker.rowCount){
  await c.query(`update ${S}support_threads set updated_at=clock_timestamp() where id=$1`,[thread.id]);
  await c.query("select pg_notify('mirpanel_support_live',$1)",[JSON.stringify({thread:thread.id})]);
  if(afterHours)await publishAfterHoursNotice(c,thread.id,{userId:topup.user_id},at);
 }
}

export async function backfillReviewingTopups(pool){
 if(!(await pool.query(`select to_regclass('${S}wallet_topups') present`)).rows[0]?.present)return;
 // Snapshot only currently reviewing records. Never synthesize finalized history.
 const {rows}=await pool.query(`select t.id from ${S}wallet_topups t where t.status='reviewing' and not exists(select 1 from ${S}support_messages m where m.id=t.id) order by t.id`);
 for(const {id} of rows){const c=await pool.connect();try{
  await c.query('begin');
  const t=(await c.query(`select id,user_id,requested_cents from ${S}wallet_topups where id=$1 and status='reviewing' for update`,[id])).rows[0];
  if(t)await publishTopupNotice(c,t,{afterHours:false});
  await c.query('commit');
 }catch(error){await c.query('rollback');throw error;}finally{c.release();}}
}

export async function notifyTopupDecision(c,id){
 if(!(await c.query(`select to_regclass('${S}support_messages') present`)).rows[0]?.present)return;
 const {rows:[m]}=await c.query(`select thread_id from ${S}support_messages where id=$1 and request_hash=$2`,[id,TOPUP_CHAT]);
 if(m)await c.query("select pg_notify('mirpanel_support_live',$1)",[JSON.stringify({thread:m.thread_id})]);
}

export async function balanceChatEvents(c,thread,user,{owner=false,customer=false}={}){
 if(!user||!(await c.query(`select to_regclass('${S}wallet_topups') present`)).rows[0]?.present)return [];
 const {rows}=await c.query(`select t.id,t.status,t.requested_cents,t.approved_cents,t.submitted_at,t.decided_at,to_jsonb(t)->>'rejection_reason' rejection_reason,
  split_part(coalesce(nullif(trim(p.first_name),''),nullif(trim(u.name),''),'Admin'),' ',1) actor,
  l.before_cents,l.after_cents,m.created_at,m.seq::text read_seq,coalesce(t.decided_at,m.created_at) changed_at,(m.seq<=th.customer_read_seq) customer_read
  ${owner||customer?",(t.receipt is not null and t.receipt_deleted_at is null) receipt_available,t.receipt->>'mimeType' receipt_mime":''}
  ${owner?',coalesce(a.cents,0) current_cents':''}
  from ${S}support_messages m join ${S}support_threads th on th.id=m.thread_id
  join ${S}wallet_topups t on t.id=m.id and t.user_id=th.user_id
  left join ${S}wallet_ledger l on l.request_id=t.id and l.user_id=t.user_id and l.actor_id=t.decided_by and l.kind='topup_credit'
  left join ${S}"user" u on u.id=t.decided_by left join ${S}community_profiles p on p.user_id=u.id
  ${owner?`left join ${S}wallet_accounts a on a.user_id=t.user_id`:''}
  where m.thread_id=$1 and th.user_id=$2 and m.request_hash=$3 order by m.seq desc limit 100`,[thread,user,TOPUP_CHAT]);
 return rows.map(r=>({id:'topup:'+r.id,topupId:r.id,kind:'topup',status:r.status,at:r.created_at,changedAt:r.changed_at,customerRead:r.customer_read,...(customer?{readSeq:r.read_seq}:{}),
  amount:Number(r.status==='approved'?r.approved_cents:r.requested_cents),actor:r.decided_at?r.actor:null,reason:r.rejection_reason,
  before:r.before_cents==null?null:Number(r.before_cents),after:r.after_cents==null?null:Number(r.after_cents),
  ...(owner||customer?{receiptAvailable:r.receipt_available,receiptMime:r.receipt_mime}:{}),
  ...(owner&&r.status==='reviewing'?{canDecide:true,currentBalance:Number(r.current_cents)}:{})}));
}

export async function resolveBalanceChatReply(c,thread,user,id){
 if(!user||!/^topup:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id||''))return null;
 const {rowCount}=await c.query(`select 1 from ${S}support_messages m join ${S}support_threads th on th.id=m.thread_id
  where m.id=$1 and th.id=$2 and th.user_id=$3 and m.request_hash=$4`,[id.slice(6),thread,user,TOPUP_CHAT]);
 return rowCount?{id,kind:'topup'}:null;
}
