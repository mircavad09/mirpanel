import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {ensureSchema} from './schema-setup.mjs';
import {scheduleResendMail} from './resend-mail-scheduler.mjs';
import {recipientHash,readMarketing,writeMarketing,mailAddress} from './marketing-mail.mjs';

// "E-poçtla xəbər ver": an operator tells a customer who has left the site that the chat has an answer.
// A letter goes only when the button is pressed, at most once for one staff answer, and never says what was written.
const S='mirpanel_community.',R=S+'support_reply_mails';
const schema=fs.readFileSync(new URL('./support-reply-mail.sql',import.meta.url),'utf8');
export const ensureReplyMail=pool=>ensureSchema(pool,'support-reply-mail',schema);
export const replyMailSubject='Operator sizə cavab verdi';
const returned=['RESEND_BOUNCED','RESEND_SUPPRESSED'],stopId=hash=>'support-mail-stop:'+hash;
// A server that stopped in the middle of a request never learns the answer; such a letter is not sent again.
const LOST_MS=60000;
const esc=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function replyMailMessage({name,threadId,origin}){
 const first=String(name||'').trim().split(/\s+/)[0],hello=/^\p{L}[\p{L}\p{M}'’-]{0,39}$/u.test(first)?`Salam, ${first}.`:'Salam.';
 const text='Canlı dəstəkdə sualınıza cavab yazdıq. Zəhmət olmasa, mesajı cavablayın.',url=`${origin}/?support=${threadId}`;
 return {subject:replyMailSubject,textBody:`${replyMailSubject}\n\n${hello} ${text}\n\nMesajı aç: ${url}\n\nMirPanel`,
  htmlBody:`<!doctype html><html lang="az"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${replyMailSubject}</title></head><body style="margin:0;background-color:#f4f5f7"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4f5f7"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:420px;background-color:#ffffff;border-radius:14px"><tr><td align="center" style="padding:28px 22px;font-family:'Segoe UI',Arial,sans-serif;color:#44474d;font-size:15px;line-height:1.5"><img src="${esc(origin)}/assets/logo.png" width="52" height="52" alt="MirPanel" style="display:block;width:52px;height:52px;border:0;border-radius:12px"><h1 style="margin:14px 0 8px;font-size:20px;line-height:1.3;color:#202124">${replyMailSubject}</h1><p style="margin:0 0 18px">${esc(hello)} ${text}</p><a href="${esc(url)}" style="display:inline-block;background-color:#f2c230;color:#1a1507;font-weight:700;text-decoration:none;border-radius:10px;padding:12px 26px">Mesajı aç</a><p style="margin:18px 0 0;font-size:12px;color:#6f737b">Düymə saytda söhbətinizi açır.</p></td></tr></table></td></tr></table></body></html>`};
}

export function createSupportReplyMail({pool,security,origin,send,sleep=ms=>new Promise(r=>setTimeout(r,ms)),waitMs=5000}){
 const gated=scheduleResendMail(pool,send);
 // `thread` is a conversation this operator may open; `canReply` and `online` are read by the caller in the same transaction.
 async function inspect(c,thread,{canReply,online}){
  if(!thread.user_id||thread.status==='closed')return null;
  const last=(await c.query(`select m.seq::text,m.sender from ${S}support_messages m where m.thread_id=$1 and m.sender in('customer','staff') and m.deleted_at is null order by m.seq desc limit 1`,[thread.id])).rows[0];
  if(last?.sender!=='staff')return null;
  const row=(await c.query(`select state,provider_event,finished_at,requested_at<clock_timestamp()-$3*interval '1 millisecond' lost from ${R} where thread_id=$1 and staff_seq=$2`,[thread.id,last.seq,LOST_MS])).rows[0];
  if(row?.state==='accepted')return returned.includes(row.provider_event)||row.provider_event==='RESEND_FAILED'?{view:{state:'blocked',reason:'returned'}}:{view:{state:'sent',at:row.finished_at}};
  if(row?.state==='uncertain'||row?.state==='sending'&&row.lost)return {view:{state:'uncertain'}};
  if(row?.state==='sending')return {view:{state:'sending'}};
  if(!canReply||online)return null;
  const user=(await c.query(`select u.email,u."emailVerified" verified,coalesce(p.blocked,false) blocked,coalesce(nullif(trim(p.first_name),''),nullif(trim(p.display_name),''),u.name) name
   from ${S}"user" u left join ${S}community_profiles p on p.user_id=u.id where u.id=$1`,[thread.user_id])).rows[0];
  if(!user?.verified||user.blocked||!mailAddress(user.email))return null;
  const hash=recipientHash(security,user.email);
  const stop=(await readMarketing(c,stopId(hash)))?.reason||(await readMarketing(c,'marketing-suppression:'+hash))?.reason;
  if(stop==='RESEND_COMPLAINED')return {view:{state:'blocked',reason:'complained'}};
  // An address that answered again after an old return is in order.
  const order=(await c.query(`select m.reason from ${S}community_order_owners o join ${S}customer_order_mail m on m.order_id=o.order_id
   where o.user_id=$1 and m.reason=any($2) order by m.updated_at desc limit 1`,[thread.user_id,[...returned,'RESEND_DELIVERED']])).rows[0]?.reason;
  const own=(await c.query(`select provider_event from ${R} where recipient_hash=$1 and provider_event=any($2) order by staff_seq desc limit 1`,[hash,returned])).rows[0];
  if(returned.includes(stop)||returned.includes(order)||own)return {view:{state:'blocked',reason:'returned'}};
  return {view:{state:row?'failed':'ready'},seq:last.seq,user,hash};
 }
 const readable=async(c,thread,facts)=>(await inspect(c,thread,facts))?.view||null;
 // `open(client)` checks the operator again and returns {thread,canReply,online,by}.
 async function press(open){
  await ensureReplyMail(pool);
  const look=async c=>{const {thread,by,...facts}=await open(c);return {thread,by,found:await inspect(c,thread,facts)};};
  const sendable=found=>['ready','failed'].includes(found?.view.state);
  const refuse=()=>Object.assign(Error('Hazırda bu müştəriyə e-poçt göndərmək olmur.'),{status:409});
  {const c=await pool.connect();let first;
   try{await c.query('begin');first=await look(c);await c.query('commit');}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}
   if(!first.found)throw refuse();if(!sendable(first.found))return first.found.view;}
  let claim;
  const message={};
  // The claim and the sending slot are stored in one short transaction; the letter itself leaves after it has ended.
  const beforeSend=async c=>{
   claim=null;await c.query("set local lock_timeout='2s';set local statement_timeout='8s'");
   const {thread,by,found}=await look(c);
   if(!found)throw refuse();if(!sendable(found))throw Object.assign(Error('ALREADY_HANDLED'),{view:found.view});
   const pressed=JSON.stringify([{...by,at:new Date().toISOString()}]);
   const row=(await c.query(`insert into ${R}(id,thread_id,staff_seq,user_id,recipient_hash,state,presses) values($1,$2,$3,$4,$5,'sending',$6)
    on conflict(thread_id,staff_seq) do update set state='sending',recipient_hash=excluded.recipient_hash,presses=support_reply_mails.presses||excluded.presses,requested_at=clock_timestamp(),finished_at=null,reason=null
    where support_reply_mails.state='failed' returning id`,[randomUUID(),thread.id,found.seq,thread.user_id,found.hash,pressed])).rows[0];
   if(!row)throw Object.assign(Error('ALREADY_HANDLED'),{view:{state:'sending'}});
   claim=row.id;
   Object.assign(message,replyMailMessage({name:found.user.name,threadId:thread.id,origin}),{user:{email:found.user.email},idempotencyKey:`support-reply:${thread.id}:${found.seq}`});
  };
  const finish=async(state,reason,provider=null)=>(await pool.query(`update ${R} set state=$2,reason=$3,provider_id=coalesce($4,provider_id),finished_at=clock_timestamp() where id=$1 and state='sending' returning finished_at`,[claim,state,reason,provider])).rows[0]?.finished_at;
  for(const until=Date.now()+waitMs;;){
   let receipt;
   try{receipt=await gated('order',message,{releaseBeforeSend:true,beforeSend});}
   catch(e){
    if(e.view)return e.view;
    if(e.status)throw e;
    if(e.providerNotCalled){
     // Another letter holds the shared slot for a moment; nothing was claimed or sent yet.
     const wait=Math.max(100,Number(e.retryAfterMs)||300);
     if(Date.now()+wait>until)return {state:'failed'};
     await sleep(wait);continue;
    }
    if(!claim)throw e;
    const sure=['failed','retry'].includes(e.deliveryDisposition);
    await finish(sure?'failed':'uncertain',e.deliveryCode||'SEND_RESULT_UNKNOWN');
    console.warn('SUPPORT_REPLY_MAIL',sure?'failed':'uncertain',e.deliveryCode||'SEND_RESULT_UNKNOWN');
    return {state:sure?'failed':'uncertain'};
   }
   return {state:'sent',at:await finish('accepted',null,receipt?.id||null)||new Date()};
  }
 }
 // The provider's signed event. The address only finds a letter whose answer was lost; it is not stored or logged.
 async function notice({providerId,reason,to}){
  await ensureReplyMail(pool);
  const hash=mailAddress(to)?recipientHash(security,to):null;
  const row=(await pool.query(`update ${R} set provider_id=$1,provider_event=case when provider_event=any($4) then provider_event else $2 end,state='accepted',finished_at=coalesce(finished_at,clock_timestamp())
   where id=(select id from ${R} where provider_id=$1 or provider_id is null and recipient_hash=$3 and state in('sending','uncertain') and requested_at>clock_timestamp()-interval '1 day' order by (provider_id=$1) desc nulls last,requested_at desc limit 1) returning recipient_hash`,
   [providerId,reason,hash,[...returned,'RESEND_COMPLAINED']])).rows[0];
  // A complaint about any letter of ours counts for the address.
  if(reason==='RESEND_COMPLAINED'&&(row||hash))await writeMarketing(pool,stopId(row?.recipient_hash||hash),{at:new Date().toISOString(),reason});
  return true;
 }
 return {inspect:readable,press,notice};
}
