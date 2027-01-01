import {supportLinkDirectory,normalizeSupportLinkRefs,validateSupportLinks} from './support-links.mjs';
import {supportCustomerBalance,supportCustomerPayments,supportCustomerProfile} from './support-customer-profile.mjs';
import {supportViewers} from './support-viewers.mjs';
import {recordAdminSupportPush} from '../admin-support-push.mjs';
import {teamAuthors,ownerAuthor,supportOperator,supportSessionAuthor} from '../team/team-v2.mjs';
import {readDeliveredAccounts} from "../admin-delivered-accounts.mjs";
import {problemChoices,requireProblemPrompt,saveProblemReport,reconcileProblemReports,resolveProblemReports,resolveWorkingAccount,problemThanks} from "./support-problem-form.mjs";
import {adminOrderChatTimeline,resolveOrderChatReply,noticeTexts,orderReceiptChanges} from './order-chat.mjs';
import {infoChatState,infoTeamCards} from './order-info-chat.mjs';
import {ensureChatNotices,latestNoticeSql,waitNoticeState} from './chat-notices.mjs';
import {customerOrderBook} from './support-customer-orders.mjs';
import {bakuDate} from '../payment-order-lifecycle.mjs';
import {orderNoticeQuote} from './public/order-notice-title.js';
import {avatarSource} from './public/avatar-stickers.js';
import {adminCustomerOrder,adminOrderSummary,supportOrderSummary} from './admin-customer-order.mjs';
import {deliveryRecords,deliveryLines,paid} from './order-delivery.mjs';
import {supportCompletionNames,supportOrderExpiries} from './support-order-facts.mjs';
import {ensureSchema} from './schema-setup.mjs';
import {supportFile} from './support-media.mjs';
import {readFile} from 'node:fs/promises';
import {randomUUID,createHash,randomBytes} from 'node:crypto';
import {isOwner} from './owner-auth.mjs';
import {aiAvailable,claudeText,ASSIST_MODEL,rateLimiter} from './anthropic.mjs';
import {ensureSupportAI,SUPPORT_AI_JOBS,supportAIEnabled,requestCustomerSupportReply,supportOwnedOrderFacts,
 readSupportAISettings,customerAIAvailable,cachedSupportCatalog,reserveSupportAIBudget,handoffCopy,SUPPORT_AI_FAILURE} from './support-ai-reply.mjs';
import {requireAllowed} from './group-control.mjs';
import {canRecoverSupportAI} from './support-ai-recovery.mjs';
const S='mirpanel_community.',fail=(status,message)=>Object.assign(Error(message),{status});
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x);
const guestViewKey=identity=>!identity.userId&&identity.guestHash?createHash('sha256').update('support-view:'+identity.guestHash).digest('hex'):null;
const seq=x=>/^\d{1,18}$/.test(String(x||'0'))?String(x||'0'):'0';
import {supportFaq,faqEscalation} from './support-faq.mjs';
const ownerRedirectNotice='Mesajınız adminə yönləndirildi. Sizə cavab verəcək.';
export const SUPPORT_WELCOME='Salam, xoş gəlmisiniz! Sualınızı yazın, operator cavab verəcək.';
// A message with the button that turns notifications on: the greeting carries it, an operator can send one.
const NOTIFY_INVITE={kind:'notify'};
import {AFTER_HOURS,publishAfterHoursNotice} from './support-after-hours.mjs';
export {SUPPORT_AFTER_HOURS} from './support-after-hours.mjs';
import {ensureReplyMail} from './support-reply-mail.mjs';
import {balanceChatEvents,resolveBalanceChatReply,TOPUP_CHAT} from './balance-chat.mjs';
const LIVE_SUPPORT_AI_ENABLED=false;
const supportRedirected=(t='t')=>`(
  (${t}.ai_handoff_at is not null and ${t}.ai_handoff_at>coalesce((select max(r.created_at) from ${S}support_actions r where r.thread_id=${t}.id and r.kind='resolve-redirect'),'-infinity'::timestamptz))
  or exists(select 1 from ${S}support_actions h where h.thread_id=${t}.id and h.kind='redirect-owner'
   and not exists(select 1 from ${S}support_actions r where r.thread_id=${t}.id and r.kind='resolve-redirect' and r.created_at>=h.created_at))
 )`;
const INTAKE_PROMPT='support-intake-prompt',INTAKE_RETRY='support-intake-retry',INTAKE_OFFER='support-intake-offer',INTAKE_NOTE='support-intake-note';
export const SUPPORT_TOPICS=[
 {id:'payment',label:'Ödəniş problemi',answer:'Elektron ödənişin vəziyyətinə “Ödənişlərim” bölməsində baxın. Balans yalnız server təsdiqindən sonra yenilənir. Məbləğ tutulubsa, ödənişi təkrar etməyin və əməkdaşa qoşulun. Kartdan karta balans artırmada mövcud çek yükləmə addımından istifadə edin.'},
 {id:'order',label:'Sifarişim və təhvil',answer:'“Sifarişlərim” bölməsində sifarişin vəziyyətini və təqdim olunmuş məlumatları yoxlayın. Hazırlanan sifarişin təhvilini həmin bölmədən izləyə bilərsiniz. Kömək üçün sifariş nömrəsini yaza bilərsiniz; şifrə və təhvil kodu göndərməyin.'},
 {id:'registration',label:'Qeydiyyat kodu gəlmir',answer:'Daxil etdiyiniz e-poçt ünvanını yoxlayın. Təkrar göndəriş üçün ekrandakı gözləmə müddətinin bitməsini gözləyin. “Qəbul edildi” yazısı məktubun Gələnlərə çatdığını sübut etmir. Problem davam edirsə, əməkdaşa qoşulun; təsdiq kodunu bizə göndərməyin.'},
 {id:'replacement',label:'Hesabda problem / əvəzləmə',answer:'Sifariş nömrəsini və qarşılaşdığınız problemi yazın. Əməkdaş sifarişə aid zəmanət və əvəzləmə qaydasını yoxlayacaq. Əvəzləmə və geri ödəniş bot tərəfindən edilmir. Hesab şifrəsini göndərməyin.'},
 {id:'other',label:'Digər sual',answer:'Sualınızı qısa yazın. Hazır cavab uyğun deyilsə “Canlı əməkdaşa qoşul” seçimini istifadə edin.'}
];
let supportSchemaSource;
export async function ensurePrivateSupport(pool){const source=await (supportSchemaSource??=readFile(new URL('./private-support.sql',import.meta.url),'utf8').catch(error=>{supportSchemaSource=null;throw error;}));return ensureSchema(pool,'private-support',source,{seed:c=>c.query(`insert into ${S}support_bot_config(id,topics) values(true,$1) on conflict do nothing`,[JSON.stringify(SUPPORT_TOPICS)])});}
export function supportIdentity(user,cookie){if(user)return {userId:user,guestHash:null};const token=String(cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('__Host-mirpanel_support='))?.slice('__Host-mirpanel_support='.length);return {userId:null,guestHash:/^[a-f0-9]{64}$/.test(token||'')?createHash('sha256').update(token).digest('hex'):null};}
export function newSupportGuest(){const token=randomBytes(32).toString('hex');return {cookie:'__Host-mirpanel_support='+token+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=7776000',identity:supportIdentity(null,'__Host-mirpanel_support='+token)};}
export async function adoptSupportGuest(pool,userId,guestHash){if(!userId||!guestHash)return;await ensurePrivateSupport(pool);const c=await pool.connect();try{await c.query('begin');await c.query('select pg_advisory_xact_lock(hashtextextended($1,927001))',[guestHash]);await c.query(`insert into ${S}support_guest_usage(guest_hash) values($1) on conflict do nothing`,[guestHash]);const g=(await c.query(`select user_id from ${S}support_guest_usage where guest_hash=$1 for update`,[guestHash])).rows[0];if(g.user_id&&g.user_id!==userId)throw fail(403,'Qonaq yazışması başqa hesaba bağlanıb.');await c.query(`update ${S}support_threads set user_id=$1,guest_hash=null where guest_hash=$2 and user_id is null`,[userId,guestHash]);await c.query(`update ${S}support_guest_usage set user_id=$1 where guest_hash=$2`,[userId,guestHash]);await c.query('commit');}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
async function config(c){const r=(await c.query(`select version,topics from ${S}support_bot_config where id`)).rows[0];return {...r,welcome:SUPPORT_WELCOME,botName:'MirPanel köməkçisi'};}
async function owned(c,identity,id,lock=false){if(!uuid(id))throw fail(400,'Yazışma seçin.');const row=(await c.query(`select * from ${S}support_threads where id=$1 and (user_id=$2 or (user_id is null and guest_hash=$3))${lock?' for update':''}`,[id,identity.userId,identity.guestHash])).rows[0];if(!row)throw fail(404,'Yazışma tapılmadı.');return row;}
const pendingPanelPush=new WeakMap();
async function message(c,t,sender,body,clientId=randomUUID(),actor=null,hash=null,reply=null,attachment=null,teamId=null){const saved=(await c.query(`insert into ${S}support_messages(id,thread_id,client_id,sender,body,actor_id,request_hash,team_author_id) values($1,$2,$3,$4,$5,$6,$7,$8) returning id,seq::text,client_id,sender,body,created_at`,[randomUUID(),t.id,clientId,sender,body,actor,hash,teamId])).rows[0];if(reply||attachment)await c.query(`update ${S}support_messages set reply_to=$2,attachment_id=$3 where id=$1`,[saved.id,reply,attachment]);await c.query("select pg_notify('mirpanel_support_live',$1)",[JSON.stringify({thread:t.id})]);if(sender==='customer')pendingPanelPush.set(c,saved.id);return saved;}
// ms is the time left, so a wrong clock on a device changes nothing.
const typingEvent=(c,t,side,active,by)=>c.query("select pg_notify('mirpanel_support_live',$1)",[JSON.stringify({thread:t.id,typing:{side,ms:active?15000:0,assigned:t.assigned_to||null,...(by?{by}:{})}})]);
async function supportTyping(c,t,side,active,authorKey=null,by=null){
 if(t.status==='closed')return {ok:true};
 await c.query(`insert into ${S}support_typing(thread_id,side,expires_at)
  values($1,$2,clock_timestamp()+case when $3 then interval '15 seconds' else interval '0' end)
  on conflict(thread_id,side) do update set expires_at=excluded.expires_at`,[t.id,authorKey?'staff:'+authorKey:side,active===true]);
 await typingEvent(c,t,side,active===true,by);
 return {ok:true};
}
async function handoffAI(c,t,copy,hours,{keepCopy=false}={}){
 if(t.mode!=='bot'||t.assigned_to)return false;
 t.status='waiting';t.mode='waiting';
 await c.query(`with handoff as (update ${S}support_threads set ai_handoff_at=clock_timestamp() where id=$1 returning id,ai_handoff_at)
  insert into ${S}support_ai_handoffs(thread_id,occurred_at) select id,ai_handoff_at from handoff`,[t.id]);
 await message(c,t,'bot',keepCopy?copy:handoffCopy(copy,new Date(),hours));
 return true;
}
async function completeCustomerAI(pool,{threadId,messageId,sequence,userId,loadCatalog,readStock,intake,emptyCount,allowAI}){
 if(!allowAI||!customerAIAvailable())return;
 let response;
 try{
  const [orders,{rows:history},settings,catalog]=await Promise.all([
   supportOwnedOrderFacts(pool,userId),
   pool.query(`select m.sender,m.body,coalesce(f.mime like 'image/%',false) as "hasImage"
    from ${S}support_messages m left join ${S}support_files f on f.id=m.attachment_id and f.thread_id=m.thread_id
    where m.thread_id=$1 and m.seq<=$2 and m.sender='customer' and m.deleted_at is null
    order by m.seq desc limit 10`,[threadId,sequence]),
   readSupportAISettings(pool),cachedSupportCatalog(loadCatalog,pool,readStock)
  ]);
  response=settings.enabled?await requestCustomerSupportReply({
   orders,hours:settings.hours,catalog,history:history.reverse(),knowledge:settings.entries.filter(entry=>entry.active),
   intake,emptyCount,beforeRequest:async params=>{
    if(!await supportAIEnabled(pool))throw Object.assign(Error('Customer AI disabled'),{code:'AI_DISABLED'});
    await reserveSupportAIBudget(pool,messageId,params);
   }
  }):{error:'AI_DISABLED'};
 }catch(error){
  response={error:['AI_UNAVAILABLE','AI_TIMEOUT','AI_REFUSED','AI_FAILED','AI_DAILY_LIMIT','AI_INVALID_REPLY','AI_DISABLED'].includes(error.code)?error.code:'AI_FAILED'};
  console.warn('SUPPORT_AI_REPLY_FAILED',response.error);
 }
 const c=await pool.connect();
 try{
  await c.query('begin');await c.query("set local statement_timeout='8s'");
  const t=(await c.query(`select * from ${S}support_threads where id=$1 for update`,[threadId])).rows[0];
  const job=(await c.query(`select state from ${SUPPORT_AI_JOBS} where customer_message_id=$1 for update`,[messageId])).rows[0];
  if(job?.state==='pending'){
   const newer=(await c.query(`select exists(select 1 from ${S}support_messages where thread_id=$1 and seq>$2 and sender in ('customer','staff','system')) found`,[threadId,sequence])).rows[0].found;
   let state='superseded';
   if(t?.user_id===userId&&t.mode==='bot'&&t.status!=='closed'&&!t.assigned_to&&!newer&&response.error!=='AI_DISABLED'&&await supportAIEnabled(c)){
    if(response.error||response.action==='handoff'||response.action==='empty'&&intake&&emptyCount>=1){
     const modelHandoff=!response.error&&response.action==='handoff';
     const copy=modelHandoff?response.text:response.error?SUPPORT_AI_FAILURE:'Operatora ötürdüm, görən kimi cavab verəcək.';
     if(await handoffAI(c,t,copy,undefined,{keepCopy:true})&&modelHandoff&&response.summary){
      await message(c,t,'system','Operator üçün xülasə: '+response.summary,randomUUID(),null,INTAKE_NOTE);
     }
     await c.query(`update ${S}support_threads set mode=$2,status=$3,updated_at=clock_timestamp() where id=$1`,[t.id,t.mode,t.status]);
     state='handoff';
    }else{
     const marker=response.action==='collect'?INTAKE_PROMPT:response.action==='empty'&&intake?INTAKE_RETRY:intake?(emptyCount?INTAKE_RETRY:INTAKE_OFFER):null;
     await message(c,t,'bot',response.text,messageId,null,marker);
     state='answered';
    }
   }
   await c.query(`update ${SUPPORT_AI_JOBS} set state=$2,finished_at=clock_timestamp(),input_tokens=coalesce($3,input_tokens),output_tokens=$4,failure_code=$5 where customer_message_id=$1`,
   [messageId,state,response.usage?.input_tokens??null,response.usage?.output_tokens??null,response.error??null]);
  }
  await c.query('commit');
 }catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}
}
const viewerKey=v=>v.staff ? (v.teamId?'team:'+v.teamId:'staff:'+v.staff) : v.customer?'customer:'+v.customer:null;
function owns(m,t,v,team){
 if(!v.staff)return !!v.customer&&m.sender==='customer'&&t.user_id===v.customer;
 const teamAuthor=m.team_author_id||team.get(m.id)?.key;
 return m.sender==='staff'&&(v.teamId?teamAuthor===v.teamId:(!teamAuthor||teamAuthor==='owner')&&m.actor_id===v.staff);
}
async function messageAction(c,t,b,v){
 const action=b.messageAction,key=viewerKey(v);
 if(!key)throw fail(403,'Bu əməliyyata icazə yoxdur.');
 if(!['react','edit','delete'].includes(action)||!uuid(b.messageId)||action==='react'&&!['👍','💛'].includes(b.emoji))throw fail(400,'Mesaj əməliyyatı düzgün deyil.');
 const m=(await c.query(`select id,sender,actor_id,team_author_id,body,attachment_id,problem_payload,deleted_at,created_at>=clock_timestamp()-interval '10 minutes' editable from ${S}support_messages where thread_id=$1 and id=$2 and ($3 or request_hash is distinct from '${INTAKE_NOTE}') for update`,[t.id,b.messageId,!!v.staff])).rows[0];
 if(!m)throw fail(404,'Mesaj tapılmadı.');
 if(action!=='react'&&(m.problem_payload||!owns(m,t,v,m.sender==='staff'?await teamAuthors(c,[m.id]):new Map())||action==='edit'&&(!m.editable||m.attachment_id||m.deleted_at)))throw fail(403,'Bu mesajı dəyişmək mümkün deyil.');
 if(m.deleted_at){if(action==='delete')return {ok:true};throw fail(403,'Mesaj silinib.');}
 if(action==='react'){
  const prior=await c.query(`delete from ${S}support_message_reactions where message_id=$1 and actor_key=$2 and emoji=$3`,[m.id,key,b.emoji]);
  if(!prior.rowCount)await c.query(`insert into ${S}support_message_reactions(message_id,actor_key,emoji,reacted_at) values($1,$2,$3,clock_timestamp()) on conflict(message_id,actor_key) do update set emoji=excluded.emoji,reacted_at=excluded.reacted_at`,[m.id,key,b.emoji]);
 }else if(action==='edit'){
  const next=bodyText(b.body);if(next===m.body)return {ok:true};
  await c.query(`update ${S}support_messages set body=$2,edited_at=clock_timestamp() where id=$1`,[m.id,next]);
 }else{
  await c.query(`update ${S}support_messages set body='🚫 Bu mesaj silindi',deleted_at=clock_timestamp(),attachment_id=null,order_chat_reply=null where id=$1`,[m.id]);
  await c.query(`delete from ${S}support_message_reactions where message_id=$1`,[m.id]);
 }
 await c.query(`insert into ${S}support_message_audit(thread_id,message_id,actor_key,action,previous_body,removed_file) values($1,$2,$3,$4,$5,$6)`,[t.id,m.id,key,action,action==='edit'?m.body:null,action==='delete'?m.attachment_id:null]);
 await c.query("select pg_notify('mirpanel_support_live',$1)",[JSON.stringify({thread:t.id})]);
 return {ok:true};
}
// Who a reaction belongs to: r is any relation with actor_key, $2 is the owner's shown name.
async function reactorSql(c){
 const profiles=(await c.query(`select to_regclass('${S}team_profiles') t`)).rows[0].t;
 return {name:`case when r.actor_key like 'team:%' then ${profiles?"nullif(trim(concat_ws(' ',tp.first_name,tp.last_name)),'')":"null"}
      when r.actor_key='staff:'||oi.user_id then $2::text else coalesce(nullif(p.display_name,''),u.name) end`,
  join:`${profiles?`left join ${S}team_profiles tp on tp.account_id::text=substring(r.actor_key from 6) and r.actor_key like 'team:%'`:''}
    left join ${S}owner_identity oi on oi.id
    left join ${S}"user" u on r.actor_key in ('customer:'||u.id,'staff:'||u.id)
    left join ${S}community_profiles p on p.user_id=u.id`};
}
async function transcript(c,t,q={},v={},targets=null){
 const key=viewerKey(v);
 let revision,changes=[];
 if(!targets){
  if(q.revision!==undefined){
   const revisions=(await c.query(`select revision::text,message_id from ${S}support_message_audit where thread_id=$1 and revision>$2 order by revision limit 100`,[t.id,seq(q.revision)])).rows;
   revision=revisions.at(-1)?.revision||seq(q.revision);
   if(revisions.length)changes=(await transcript(c,t,{from:q.from},v,[...new Set(revisions.map(row=>row.message_id))])).messages;
  }else revision=(await c.query(`select coalesce(max(revision),0)::text revision from ${S}support_message_audit where thread_id=$1`,[t.id])).rows[0].revision;
 }

 const before=seq(q.before),after=seq(q.after),forward=after!=='0',page=before==='0'&&!forward?50:100;const rows=(await c.query(`select m.id,m.seq::text,m.client_id,m.sender,m.body,(m.request_hash is not distinct from '${AFTER_HOURS}') "supportNotice",coalesce(m.request_hash in ('${INTAKE_PROMPT}','${INTAKE_RETRY}','${INTAKE_OFFER}'),false) "supportIntake",m.created_at,m.edited_at,m.deleted_at,m.actor_id,m.team_author_id,m.reply_to,m.order_chat_reply "orderReply",m.problem_payload "problemPayload",case when reply.id is not null then jsonb_build_object('id',reply.id,'body',case when reply.problem_payload->>'kind'='report' then concat_ws(' · ','Problem',reply.problem_payload->>'title','№'||(reply.problem_payload->>'orderCode')) else left(reply.body,160) end,'card',coalesce(reply.problem_payload->>'kind'='report',false),'sender',reply.sender,'created_at',reply.created_at,'deleted_at',reply.deleted_at,'attachment',case when rf.id is not null and reply.deleted_at is null and reply.problem_payload->>'kind' is distinct from 'report' then jsonb_build_object('id',rf.id,'name',rf.name,'mime',rf.mime) end,'name',case when reply.sender='customer' then coalesce(nullif(cp.display_name,''),cu.name) when reply.sender='staff' then ru.name end) end reply,case when f.id is not null then jsonb_build_object('id',f.id,'name',f.name,'mime',f.mime,'size',octet_length(f.bytes)) end attachment,case when m.sender='customer' then exists(select 1 from ${S}support_staff_reads read where read.thread_id=m.thread_id and read.last_seq>=m.seq) when m.sender in ('staff','system','bot') then m.seq<=$4::bigint else false end read,case when m.sender='staff' then coalesce(nullif(trim(concat_ws(' ',p.first_name,p.last_name)),''),nullif(p.display_name,''),u.name,'Əməkdaş') else null end name,case when m.sender='staff' and p.blocked=false then p.avatar_path when m.sender='customer' and cp.blocked=false then cp.avatar_path end avatar_path,case when m.sender='customer' then coalesce(nullif(trim(concat_ws(' ',cp.first_name,cp.last_name)),''),nullif(cp.display_name,''),cu.name,'Qonaq · '||left(t.id::text,8)) end customer_name,coalesce((select jsonb_agg(r.emoji order by r.emoji) from ${S}support_message_reactions r where r.message_id=m.id),'[]'::jsonb) reactions,(select emoji from ${S}support_message_reactions r where r.message_id=m.id and r.actor_key=$5) "myReaction" from ${S}support_messages m left join ${S}"user" u on u.id=m.actor_id left join ${S}community_profiles p on p.user_id=m.actor_id join ${S}support_threads t on t.id=m.thread_id left join ${S}"user" cu on cu.id=t.user_id left join ${S}community_profiles cp on cp.user_id=cu.id left join ${S}support_messages reply on reply.id=m.reply_to and reply.thread_id=m.thread_id and ($8 or reply.request_hash is distinct from '${INTAKE_NOTE}') left join ${S}"user" ru on ru.id=reply.actor_id left join ${S}support_files rf on rf.id=reply.attachment_id and rf.thread_id=m.thread_id left join ${S}support_files f on f.id=m.attachment_id and f.thread_id=m.thread_id where m.thread_id=$1 and ($8 or m.request_hash is distinct from '${INTAKE_NOTE}') and ($6::uuid[] is null and ($2::bigint=0 or m.seq<$2) and m.seq>$3::bigint or $6::uuid[] is not null and m.seq >= $7 and (m.id=any($6) or m.reply_to=any($6))) order by m.seq ${forward?'asc':'desc'} limit ${targets?'all':page+1}`,[t.id,before,after,t.customer_read_seq,key,targets,seq(q.from),!!v.staff])).rows;
 for(const m of rows){if(m.sender==='customer')m.name=m.customer_name;delete m.customer_name;m.avatarUrl=m.avatar_path?avatarSource({avatar_path:m.avatar_path}):null;delete m.avatar_path;}
 // Team members write through the shared staff identity: show their own display name and photo (never login or Gmail).
 const team=await teamAuthors(c,rows.flatMap(m=>[...(m.sender==='staff'?[m.id]:[]),...(m.reply?.sender==='staff'?[m.reply.id]:[])])),authors={};let lastTeam=null;
 for(const m of rows){
  m.own=owns(m,t,v,team);
  if(m.reply?.sender==='staff'&&!team.has(m.reply.id)&&m.reply.name===null)m.reply.name='Əməkdaş';
  if(m.reply&&team.has(m.reply.id))m.reply.name=team.get(m.reply.id).name;
  if(!v.staff&&m.problemPayload?.kind==='report'){delete m.problemPayload.replacementSource;delete m.problemPayload.assignment;}
  delete m.actor_id;
  if(!v.staff)delete m.team_author_id;
 }

 // Staff messages written by the owner's own account carry the owner's support profile (Tənzimləmələr).
 const ownerIds=new Set(rows.some(m=>m.sender==='staff'&&!team.has(String(m.id)))?(await c.query(`select m.id::text from ${S}support_messages m where m.id=any($1::uuid[]) and m.actor_id is not null and exists(select 1 from ${S}owner_identity o where o.user_id=m.actor_id)`,[rows.filter(m=>m.sender==='staff'&&!team.has(String(m.id))).map(m=>m.id)])).rows.map(r=>r.id):[]);
 const owner=ownerIds.size?await ownerAuthor(c):null;if(owner)for(const id of ownerIds)team.set(id,owner);
 for(const m of rows){const a=team.get(String(m.id));if(!a)continue;m.name=a.name;m.avatarUrl=a.avatar||null;m.authorKey=a.key;
  if(v.staff){m.team_author_id=a.key;m.authorName=a.name;m.authorAvatar=a.avatar||null;}
  // The photo travels once per author per response; the renderer keeps it by authorKey.
  if(!authors[a.key]&&a.avatar)m.authorAvatar=a.avatar;authors[a.key]={name:a.name,initials:a.initials};if(!lastTeam||BigInt(m.seq)>BigInt(lastTeam.seq))lastTeam={seq:m.seq,name:a.name,key:a.key,avatar:a.avatar||null};}
 const reacted=rows.filter(m=>m.reactions.length);
 if(reacted.length){
  const reactor=await reactorSql(c);
  const ownerReaction=await ownerAuthor(c);
  const details=(await c.query(`select r.message_id,r.emoji,${reactor.name} name
    from ${S}support_message_reactions r ${reactor.join}
    where r.message_id=any($1::uuid[]) order by r.emoji,name`,[reacted.map(m=>m.id),ownerReaction?.name||null])).rows;
  const byId=new Map(reacted.map(m=>[m.id,m]));
  for(const {message_id,emoji,name} of details)(byId.get(message_id).reactionPeople??=[]).push({emoji,name});
 }
 if(targets)return {messages:rows};
 const sessionKey=v.teamId||(v.owner?'owner':null);
 const session=sessionKey?await supportSessionAuthor(c,sessionKey):null;
 const operatorProfile=v.staff&&!v.teamId&&!session?(await c.query(`select coalesce(nullif(trim(concat_ws(' ',p.first_name,p.last_name)),''),nullif(p.display_name,''),u.name) name,
   case when p.blocked=false then p.avatar_path end avatar_path from ${S}"user" u left join ${S}community_profiles p on p.user_id=u.id where u.id=$1`,[v.staff])).rows[0]:null;
 const me=v.staff?{team_author_id:sessionKey||v.staff,authorName:session?.name||operatorProfile?.name||'Əməkdaş',authorAvatar:session?.avatar||(operatorProfile?.avatar_path?avatarSource(operatorProfile):null)}:null;
 const staffRead=(await c.query(`select coalesce(max(last_seq),0)::text seq from ${S}support_staff_reads where thread_id=$1`,[t.id])).rows[0].seq;
 const agent=t.assigned_to?(await c.query(`select coalesce(nullif(trim(concat_ws(\' \',p.first_name,p.last_name)),\'\'),nullif(p.display_name,\'\'),u.name) name from ${S}"user" u left join ${S}community_profiles p on p.user_id=u.id where u.id=$1`,[t.assigned_to])).rows[0]?.name:null;
 // Header: the team member who answers (photo, name, online within working hours). Not for the bot.
 // A partial page (after=seq) may hold no staff message: take the author of the thread's latest staff message.
 let head=lastTeam,lastStaffMessage=null;
 if(!v.staff||t.mode==='agent'&&!head){const last=(await c.query(`select m.id::text,m.created_at,u.name,case when p.blocked=false then p.avatar_path end avatar_path,
  exists(select 1 from ${S}owner_identity o where o.user_id=m.actor_id) owner
  from ${S}support_messages m left join ${S}"user" u on u.id=m.actor_id left join ${S}community_profiles p on p.user_id=m.actor_id
  where m.thread_id=$1 and m.sender='staff' and m.deleted_at is null and ($2 or m.request_hash is distinct from '${INTAKE_NOTE}') order by m.seq desc limit 1`,[t.id,!!v.staff])).rows[0];
  if(last){const a=team.get(last.id)||(await teamAuthors(c,[last.id])).get(last.id)||(last.owner?await ownerAuthor(c):null);
   if(!v.staff)lastStaffMessage={name:a?.name||last.name||'Əməkdaş',avatarUrl:a?.avatar||(last.avatar_path?avatarSource(last):null),createdAt:last.created_at};
   if(t.mode==='agent'&&!head){if(a)head={name:a.name,key:a.key,avatar:a.avatar||null};else if(last.name)head={name:last.name,key:null,avatar:null};}}}
 const assignment=t.mode==='agent'&&t.assigned_to?(await c.query(`select a.kind,a.target_id,a.created_at from ${S}support_actions a
  where a.thread_id=$1 and (a.kind='redirect-owner' and a.target_id=$2 or a.kind='claim' and a.actor_id=$2 and a.target_id is not null)
  and a.created_at>=coalesce(
   (select max(created_at) from ${S}support_messages where thread_id=$1 and sender='staff'),'-infinity'::timestamptz)
  order by a.created_at desc,a.id desc limit 1`,[t.id,t.assigned_to])).rows[0]:null;
 if(assignment){
  const assigned=await supportSessionAuthor(c,assignment.kind==='redirect-owner'?'owner':assignment.target_id);
  if(assigned){
   head=assigned;
   if(!v.staff)lastStaffMessage={name:head.name,avatarUrl:head.avatar,createdAt:assignment.created_at};
  }
 }
 let operator=null;if(t.mode==='agent'&&head){operator={name:head.name,avatarUrl:head.avatar,...(head.key?await supportOperator(c,head.key):{online:true})};}
 const lastCustomerAt=v.staff?null:(await c.query(`select created_at from ${S}support_messages where thread_id=$1 and sender='customer' order by seq desc limit 1`,[t.id])).rows[0]?.created_at??null;
 const live=(await c.query("select to_regclass('mirpanel_community.support_typing') is not null as ready")).rows[0]?.ready;
 const typing=live&&t.status!=='closed'?(await c.query(`select expires_at as until,author_key,is_bot from (
  select expires_at,case when side like 'staff:%' then substr(side,7) end as author_key,false as is_bot
  from ${S}support_typing where thread_id=$1 and (side=$2 or $2='staff' and side like 'staff:%')
  union all select created_at+interval '25 seconds',null,true from ${SUPPORT_AI_JOBS} where thread_id=$1 and state='pending' and $2='staff' and $3 and exists(select 1 from mirpanel_community.support_ai_config where id and hours->'customerEnabled'='true'::jsonb)
 ) typing where expires_at>clock_timestamp() order by expires_at desc limit 1`,[t.id,v.staff?'customer':'staff',t.mode==='bot'])).rows[0]:null;
 const typingAuthor=!v.staff&&typing?.author_key?await supportSessionAuthor(c,typing.author_key):null;
 const typingOperator=typingAuthor?{name:typingAuthor.name,avatar:typingAuthor.avatar||null}:null;
 const aiFailure=live&&v.staff&&t.ai_handoff_at?(await c.query(`select failure_code from ${SUPPORT_AI_JOBS} where thread_id=$1 and state='handoff'
  and finished_at>=$2 and failure_code is not null order by finished_at desc limit 1`,[t.id,t.ai_handoff_at])).rows[0]?.failure_code:null;
 const balanceEvents=await balanceChatEvents(c,t.id,t.user_id,{owner:!!v.owner,customer:!v.staff});
 return {authors,revision,changes,balanceEvents,typingUntil:typing?.until??null,typingIsAI:typing?.is_bot===true,aiFailure,...(me?{me}:{}),thread:{...(!v.staff?{lastCustomerAt,lastStaffMessage,typingOperator}:{}),operator,staffReadSeq:staffRead,customerReadSeq:String(t.customer_read_seq),operatorName:head?.name||agent||null,id:t.id,status:t.status,mode:t.mode,assigned:!!t.assigned_to,userId:t.user_id||null},messages:forward?rows.slice(0,page):rows.slice(0,page).reverse(),more:rows.length>page};
}
function bodyText(value){if(typeof value!=='string'||!value.trim()||value.trim().length>2000)throw fail(400,'1–2000 simvolluq mesaj yazın.');return value.trim();}
async function readAck(c,t,value,actor=null){const n=seq(value);if(actor)await c.query(`insert into ${S}support_staff_reads(thread_id,actor_id,last_seq) values($1,$2,least($3::bigint,coalesce((select max(seq) from ${S}support_messages where thread_id=$1),0))) on conflict(thread_id,actor_id) do update set last_seq=greatest(${S}support_staff_reads.last_seq,excluded.last_seq)`,[t.id,actor,n]);else {
 const result=await c.query(`update ${S}support_threads set customer_read_seq=least($2::bigint,coalesce((select max(seq) from ${S}support_messages where thread_id=$1),0))
 where id=$1 and customer_read_seq<least($2::bigint,coalesce((select max(seq) from ${S}support_messages where thread_id=$1),0)) returning customer_read_seq`,[t.id,n]);
 if(!result.rowCount)return;
 await c.query(`update ${S}support_messages set customer_read_at=clock_timestamp()
 where thread_id=$1 and seq>$2::bigint and seq<=$3::bigint and sender in ('staff','system','bot') and customer_read_at is null`,[t.id,t.customer_read_seq,result.rows[0].customer_read_seq]);
 t.customer_read_seq=result.rows[0].customer_read_seq;
 }await c.query("select pg_notify('mirpanel_support_live',$1)",[JSON.stringify({thread:t.id})]);}
async function extras(c,t,b,uploader){
 if(b.replyTo&&!uuid(b.replyTo)||b.attachmentId&&!uuid(b.attachmentId))throw fail(400,'Mesaj istinadı düzgün deyil.');
 if(b.replyTo&&!(await c.query(`select 1 from ${S}support_messages where id=$1 and thread_id=$2 and ($3 or request_hash is distinct from '${INTAKE_NOTE}')`,[b.replyTo,t.id,uploader!=='customer'])).rowCount)throw fail(404,'Bu yazışmada cavablandırılan mesaj tapılmadı.');
 const file=b.attachmentId?(await c.query(`select mime from ${S}support_files where id=$1 and thread_id=$2 and uploader=$3 and not exists(select 1 from ${S}support_message_audit where thread_id=$2 and removed_file=$1)`,[b.attachmentId,t.id,uploader])).rows[0]:null;
 if(b.attachmentId&&!file)throw fail(404,'İcazəli fayl tapılmadı.');
 return {reply:b.replyTo||null,attachment:b.attachmentId||null,attachmentMime:file?.mime||null};
}
async function media(c,t,action,b,q,uploader){
 if(action==='file'){
  if(!uuid(q.fileId))throw fail(400,'Fayl seçin.');
  const tag='"support-'+q.fileId.toLowerCase()+'"',raw=q.raw==='1';
  const unchanged=raw&&typeof q.ifNoneMatch==='string'&&q.ifNoneMatch.length<=1024&&q.ifNoneMatch.split(',').some(value=>value.trim()===tag);
  const f=(await c.query(`select name,mime,case when $3::boolean then null else bytes end as bytes
   from ${S}support_files where id=$1 and thread_id=$2 and not exists(
    select 1 from ${S}support_message_audit where thread_id=$2 and removed_file=$1)`,[q.fileId,t.id,unchanged])).rows[0];
  if(!f)throw fail(404,'Fayl tapılmadı.');
  if(raw){
   if(!/^image\/(png|jpeg|webp|gif)$/.test(f.mime))throw fail(415,'Bu fayl şəkil deyil.');
   return unchanged?{notModified:true,tag}:{mime:f.mime,rawBytes:f.bytes,tag};
  }
  return {name:f.name,mime:f.mime,base64:f.bytes.toString('base64')};
 }
 if(!uuid(b.clientId)||t.status==='closed')throw fail(400,'Açıq yazışma və fayl açarı tələb olunur.');const f=supportFile(b);
 const old=(await c.query(`select id,sha from ${S}support_files where thread_id=$1 and uploader=$2 and client_id=$3`,[t.id,uploader,b.clientId])).rows[0];
 if(old){if(old.sha!==f.sha)throw fail(409,'Fayl açarı artıq istifadə olunub.');return {id:old.id};}
 if(Number((await c.query(`select count(*) n from ${S}support_files where thread_id=$1 and created_at>now()-interval '1 hour'`,[t.id])).rows[0].n)>=20)throw fail(429,'Fayl limiti dolub. Bir qədər gözləyin.');
 const id=randomUUID();await c.query(`insert into ${S}support_files(id,thread_id,uploader,client_id,mime,name,sha,bytes) values($1,$2,$3,$4,$5,$6,$7,$8)`,[id,t.id,uploader,b.clientId,f.mime,f.name,f.sha,f.bytes]);return {id};
}
// Customer presence (team chat header only): signed-in customer pings every 30 s while the chat / site is open.
// Create-only schema; a write at most every 20 s per customer.
const PRESENCE_SQL=`create table if not exists mirpanel_community.support_customer_presence(
 user_id text primary key,
 seen_at timestamptz not null default clock_timestamp());
revoke all on mirpanel_community.support_customer_presence from public;`;
const ensurePresence=pool=>ensureSchema(pool,'support-customer-presence',PRESENCE_SQL);
export const PRESENCE_ONLINE_MS=60000;
async function supportPresence(c,userId){
 if(!(await c.query("select to_regclass('mirpanel_community.support_customer_presence') is not null ok")).rows[0].ok)return {online:false,seenAt:null};
 const row=(await c.query('select seen_at from mirpanel_community.support_customer_presence where user_id=$1',[userId])).rows[0];
 return {online:!!row&&Date.now()-new Date(row.seen_at).getTime()<=PRESENCE_ONLINE_MS,seenAt:row?.seen_at||null};
}
export async function supportCustomer(pool,identity,action,b={},q={}, {loadCatalog,readStock,now=()=>new Date(),allowAI=LIVE_SUPPORT_AI_ENABLED,onPanelPush}={}){
 // Owner decision: guests cannot write to live support (message, file, operator hand-off, topic, product request,
 // new thread). Default-deny: only read-only actions stay open; existing guest threads are left as they are.
 if(!identity?.userId&&!['ping','session','thread','file','read'].includes(action))throw Object.assign(fail(401,'Canlı dəstəyə yazmaq üçün hesabınıza daxil olun.'),{code:'SUPPORT_LOGIN_REQUIRED'});
 if(action==='ping'){
  if(!identity?.userId)return {ok:true,tracked:false};
  await ensurePresence(pool);
  await pool.query(`insert into mirpanel_community.support_customer_presence(user_id,seen_at) values($1,clock_timestamp()) on conflict(user_id) do update set seen_at=excluded.seen_at where mirpanel_community.support_customer_presence.seen_at<clock_timestamp()-interval '25 seconds'`,[identity.userId]);
  return {ok:true,tracked:true};
 }
 const faq=action==='send'&&b.faqHandoff!==undefined?await supportFaq(pool):null;
 await ensurePrivateSupport(pool);
 const mayRequestAI=identity.userId&&(action==='send'&&b.messageAction===undefined&&!b.problemReport||['session','start','thread','product-request','typing','resume-ai'].includes(action));
 let aiReady=false,aiJob; if(mayRequestAI){try{await ensureSupportAI(pool);aiReady=true;}catch{/* Existing operator flow remains available. */}}
 const c=await pool.connect();let result,cfg;
 try{await c.query('begin');await c.query("set local statement_timeout='8s'");
 cfg=await config(c);const viewer={customer:identity.userId};if(identity.guestHash&&!identity.userId)await c.query('select pg_advisory_xact_lock(hashtextextended($1,927001))',[identity.guestHash]);
 cfg.customerAIEnabled=allowAI&&aiReady&&await supportAIEnabled(c);
 cfg.aiEnabled=cfg.customerAIEnabled&&customerAIAvailable();
 if(action==='product-request'){
  if(!identity.userId)throw fail(401,'Sorğu göndərmək üçün daxil olun və ya qeydiyyatdan keçin.');
  await requireAllowed(c,identity.userId);
  if(!uuid(b.clientId)||typeof b.productName!=='string'||typeof(b.note??'')!=='string')throw fail(400,'Məhsulun adını yazın.');
  const name=b.productName.trim(),note=(b.note||'').trim();
  if(!name||name.length>160||note.length>1000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(name+note))throw fail(400,'Məhsul adı 1–160, qeyd isə maksimum 1000 simvol olmalıdır.');
  const hash=createHash('sha256').update(JSON.stringify(['product_request',name,note])).digest('hex');
  await c.query('select pg_advisory_xact_lock(hashtextextended($1,927001))',[identity.userId]);
  const old=(await c.query(`select * from ${S}support_product_requests where user_id=$1 and client_id=$2`,[identity.userId,b.clientId])).rows[0];
  if(old){if(old.request_hash!==hash)throw fail(409,'Sorğu açarı başqa məlumat üçün istifadə edilib.');result={...await transcript(c,await owned(c,identity,old.thread_id),{},viewer),acceptedClientId:b.clientId,productRequestId:old.id,replayed:true};}
  else{
   let t=(await c.query(`select * from ${S}support_threads where user_id=$1 and status<>'closed' order by updated_at desc limit 1 for update`,[identity.userId])).rows[0];
   if(!t)t=await reopenOrCreate(c,{userId:identity.userId},{welcome:aiReady});
   await c.query('select pg_advisory_xact_lock(92700112)');
   if(Number((await c.query(`select count(*) n from ${S}support_messages where thread_id=$1 and sender='customer' and created_at>clock_timestamp()-interval '1 minute'`,[t.id])).rows[0].n)>=20)throw fail(429,'Çox sürətli yazırsınız. Bir qədər gözləyin.');
   const saved=await message(c,t,'customer','Məhsul sorğusu\nMəhsul: '+name+(note?'\nQeyd: '+note:''),b.clientId,null,hash),id=randomUUID();
   await c.query(`insert into ${S}support_product_requests(id,user_id,client_id,thread_id,message_id,product_name,note,request_hash) values($1,$2,$3,$4,$5,$6,$7,$8)`,[id,identity.userId,b.clientId,t.id,saved.id,name,note,hash]);
   if(t.mode==='bot'){t.mode='waiting';t.status='waiting';}
   await c.query(`update ${S}support_threads set mode=$2,status=$3,updated_at=clock_timestamp() where id=$1`,[t.id,t.mode,t.status]);
   await publishAfterHoursNotice(c,t.id,identity,now());
   result={...await transcript(c,t,{},viewer),acceptedClientId:b.clientId,productRequestId:id};
  }
 }else if(action==='session'){
  const threads=(await c.query(`select * from ${S}support_threads where (user_id=$1 or (user_id is null and guest_hash=$2)) order by (status<>'closed') desc,updated_at desc limit 30`,[identity.userId,identity.guestHash])).rows;
  let t=q.id?await owned(c,identity,q.id, q.revision!==undefined):threads[0];
  const unread=Number((await c.query(`select count(*) n from ${S}support_messages m join ${S}support_threads t on t.id=m.thread_id where (t.user_id=$1 or (t.user_id is null and t.guest_hash=$2)) and (m.sender in ('staff','bot') or m.request_hash='${TOPUP_CHAT}') and m.seq>t.customer_read_seq`,[identity.userId,identity.guestHash])).rows[0].n);
  const info=await infoChatState(c,identity.userId),waits=await waitNoticeState(c,identity.userId);
  const guestUsed=!identity.userId&&identity.guestHash?!!(await c.query(`select 1 from ${S}support_guest_usage where guest_hash=$1 and first_message is not null`,[identity.guestHash])).rowCount:false;
  result={config:cfg,...(t?await transcript(c,t,q,viewer):{thread:null,messages:[]}),threads:threads.map(t=>({id:t.id,status:t.status,createdAt:t.created_at})),unread:unread+info.unread+waits.unread,infoMark:info.mark+(waits.mark?'|'+waits.mark:''),authenticated:!!identity.userId,accountId:identity.userId,guestView:guestViewKey(identity),guestLimitReached:guestUsed};
 }else if(action==='start'){
  if(!identity.userId&&!identity.guestHash)throw fail(401,'Dəstək sessiyası alınmadı.');
  await c.query('select pg_advisory_xact_lock(hashtextextended($1,927001))',[identity.userId||identity.guestHash]);
  let t=(await c.query(`select * from ${S}support_threads where status<>'closed' and (user_id=$1 or (user_id is null and guest_hash=$2)) order by updated_at desc limit 1`,[identity.userId,identity.guestHash])).rows[0];
  if(!t&&b.openOnly===true){
   t=(await c.query(`select id,user_id,status,mode,assigned_to,used_topics,customer_read_seq,created_at,updated_at,ai_handoff_at from ${S}support_threads where status='closed' and user_id=$1 order by updated_at desc limit 1`,[identity.userId])).rows[0];
  }
  if(!t)t=await reopenOrCreate(c,{userId:identity.userId,guestHash:identity.guestHash},{welcome:aiReady});
  else if(aiReady&&t.status!=='closed')await welcomeSupport(c,t);
  result={config:cfg,...await transcript(c,t,{},viewer),guestView:guestViewKey(identity)};
 }else{
  const t=await owned(c,identity,b.threadId||q.id,true);
  async function resumeAI(requested){
   if(!cfg.aiEnabled||!identity.userId||!['agent','waiting'].includes(t.mode))return false;
   const {rows:[{activity}]}=await c.query(`select coalesce(
    (select max(created_at) from ${S}support_messages where thread_id=$1 and sender='staff' and deleted_at is null),
    (select max(created_at) from ${S}support_actions where thread_id=$1 and kind in ('claim','transfer','redirect-owner')),
    $2::timestamptz) activity`,[t.id,t.created_at]);
   if(!canRecoverSupportAI({...t,activity},requested)||!await supportAIEnabled(c))return false;
   await c.query(`update ${S}support_threads set mode='bot',status='new',assigned_to=null,ai_handoff_at=null,updated_at=clock_timestamp() where id=$1`,[t.id]);
   Object.assign(t,{mode:'bot',status:'new',assigned_to:null,ai_handoff_at:null});
   await message(c,t,'system','AI-a qayıdıldı.',randomUUID(),null,'support-ai-resumed');
   return true;
  }
  if(action==='resume-ai'){
   await requireAllowed(c,identity.userId);
   if(!cfg.aiEnabled||t.mode!=='bot'&&!await resumeAI(true))throw fail(409,'AI hazırda əlçatan deyil və ya operator hələ söhbətdədir.');
   result={config:cfg,...await transcript(c,t,{},viewer)};
  }
  else if(action==='typing'){if(!aiReady)throw fail(503,'Yazma göstəricisi əlçatan deyil.');await requireAllowed(c,identity.userId);result=await supportTyping(c,t,'customer',b.active);}
  else if(['upload','file'].includes(action))result=await media(c,t,action,b,q,'customer');
  else if(action==='thread'&&q.problemPrompt){await requireProblemPrompt(c,t,q.problemPrompt);result={orders:(await problemChoices(c,identity.userId,loadCatalog)).map(({assignment,...choice})=>choice)};}
  else if(action==='thread')result=await transcript(c,t,q,viewer);
  else if(action==='read'){await readAck(c,t,b.seq);result={ok:true,customerReadSeq:String(t.customer_read_seq),unread:Number((await c.query(`select count(*) n from ${S}support_messages m join ${S}support_threads t on t.id=m.thread_id where (t.user_id=$1 or (t.user_id is null and t.guest_hash=$2)) and (m.sender in ('staff','bot') or m.request_hash='${TOPUP_CHAT}') and m.seq>t.customer_read_seq`,[identity.userId,identity.guestHash])).rows[0].n)+(await infoChatState(c,identity.userId)).unread+(await waitNoticeState(c,identity.userId)).unread};}
  else if(action==='send'&&b.messageAction!==undefined){await requireAllowed(c,identity.userId);result=await messageAction(c,t,b,viewer);}
  else if(action==='send'&&b.problemReport){
   if(t.status==='closed')throw fail(409,'Yazışma bağlanıb.');
   await requireAllowed(c,identity.userId);
   await c.query('select pg_advisory_xact_lock(92700112)');
   const report=await saveProblemReport(c,t,b,(sender,body,id)=>message(c,t,sender,body,id),loadCatalog);
   if(!report?.replayed)await publishAfterHoursNotice(c,t.id,identity,now());
   result=await transcript(c,t,{},viewer);
   result.acceptedClientId=b.clientId;
  }
  else if(action==='send'){
   if(!uuid(b.clientId))throw fail(400,'Mesaj açarı düzgün deyil.');
   const topic=b.topic?cfg.topics.find(x=>x.id===b.topic):null;if(b.topic&&!topic)throw fail(400,'Mövzu seçimi düzgün deyil.');
   if(b.links!==undefined)throw fail(403,'Bu əməliyyata icazə yoxdur.');
   const orderEvent=b.orderEventId??null;
   if(orderEvent!==null&&(typeof orderEvent!=='string'||orderEvent.length>52||!identity.userId||b.replyTo||b.topic||b.handoff))
    throw fail(400,'Bildiriş istinadı düzgün deyil.');
   const extra=await extras(c,t,b,'customer');
   const text=faq?faqEscalation(faq,b.faqHandoff):b.handoff===true?'Canlı əməkdaşa qoşulmaq istəyirəm.':topic?topic.label:bodyText(b.body|| (extra.attachment?'Fayl':'')),hash=createHash('sha256').update(JSON.stringify([text,b.topic||'',!!faq||b.handoff===true,...(extra.reply||extra.attachment?[extra.reply,extra.attachment]:[]),...(orderEvent?[orderEvent]:[])])).digest('hex');
   const old=(await c.query(`select request_hash from ${S}support_messages where thread_id=$1 and client_id=$2 and sender='customer'`,[t.id,b.clientId])).rows[0];
   if(old){if(old.request_hash!==hash)throw fail(409,'Bu mesaj açarı artıq istifadə olunub.');result={...await transcript(c,t,{},viewer),replayed:true};}
   else{
    if(t.status==='closed')throw fail(409,'Yazışma bağlanıb. Yeni müraciət açın.');
    if(!b.handoff&&!faq&&!extra.attachmentMime)await resumeAI(false);
    if(!identity.userId&&!b.topic&&b.handoff!==true){await c.query('select pg_advisory_xact_lock(hashtextextended($1,927001))',[identity.guestHash]);await c.query(`insert into ${S}support_guest_usage(guest_hash) values($1) on conflict do nothing`,[identity.guestHash]);const g=(await c.query(`select first_message,user_id from ${S}support_guest_usage where guest_hash=$1 for update`,[identity.guestHash])).rows[0];if(g.first_message||g.user_id)throw fail(403,'Yazışmaya davam etmək üçün daxil olun və ya qeydiyyatdan keçin');await c.query(`update ${S}support_guest_usage set first_message=$2 where guest_hash=$1`,[identity.guestHash,b.clientId]);}
    // Sequence cursors must not pass a lower customer seq that is still
    // uncommitted in another thread. Serialize customer event creation until
    // commit; staff/bot messages are not notification events.
    await c.query('select pg_advisory_xact_lock(92700112)');
    if(Number((await c.query(`select count(*) n from ${S}support_messages where thread_id=$1 and sender='customer' and created_at>clock_timestamp()-interval '1 minute'`,[t.id])).rows[0].n)>=20)throw fail(429,'Çox sürətli yazırsınız. Bir qədər gözləyin.');
    const event=orderEvent?(await resolveBalanceChatReply(c,t.id,identity.userId,orderEvent)||await resolveOrderChatReply(c,identity.userId,orderEvent)):null;
    if(orderEvent&&!event)throw fail(404,'Sifariş bildirişi tapılmadı.');
    const saved=await message(c,t,'customer',text,b.clientId,null,hash,extra.reply,extra.attachment);
    if(aiReady){await c.query(`delete from ${S}support_typing where thread_id=$1 and side='customer'`,[t.id]);await typingEvent(c,t,'customer',false);}
    if(event)await c.query(`update ${S}support_messages set order_chat_reply=$2 where id=$1`,
     [saved.id,{id:event.id,kind:event.kind,orderCode:event.orderCode,body:orderNoticeQuote(event)}]);
    await publishAfterHoursNotice(c,t.id,identity,now());
    if(!cfg.customerAIEnabled){
     if(!t.assigned_to){t.status='waiting';t.mode='waiting';}
    }else if(!t.assigned_to&&t.mode==='bot'){
     if(!cfg.aiEnabled){
      await handoffAI(c,t,SUPPORT_AI_FAILURE);
      if(aiReady)await c.query(`insert into ${SUPPORT_AI_JOBS}(customer_message_id,thread_id,state,finished_at,failure_code)
       values($1,$2,'handoff',clock_timestamp(),$3)`,[saved.id,t.id,customerAIAvailable()?'AI_DISABLED':'AI_UNAVAILABLE']);
     }else{
      const {rows:[quota]}=await c.query(`select count(*) filter(where j.created_at>clock_timestamp()-interval '1 minute')::int as minute_count,count(*)::int as day_count
       from ${SUPPORT_AI_JOBS} j join ${S}support_threads t on t.id=j.thread_id where t.user_id=$1
       and j.created_at>clock_timestamp()-interval '1 day' and j.failure_code is distinct from 'AI_UNAVAILABLE'`,[identity.userId]);
      if(quota.minute_count>=6||quota.day_count>=80)await handoffAI(c,t,SUPPORT_AI_FAILURE);
      else{
       const prior=(await c.query(`select request_hash from ${S}support_messages where thread_id=$1 and seq<$2
        and (sender in ('staff','system') or sender='bot' and request_hash=any($3::text[]))
        and deleted_at is null order by seq desc limit 1`,[t.id,saved.seq,[INTAKE_PROMPT,INTAKE_RETRY,INTAKE_OFFER]])).rows[0]?.request_hash;
       await c.query(`insert into ${SUPPORT_AI_JOBS}(customer_message_id,thread_id) values($1,$2)`,[saved.id,t.id]);
       aiJob={threadId:t.id,messageId:saved.id,sequence:saved.seq,userId:identity.userId,loadCatalog,readStock,allowAI,
        intake:[INTAKE_PROMPT,INTAKE_RETRY,INTAKE_OFFER].includes(prior)?'collecting':null,emptyCount:prior===INTAKE_RETRY?1:0};
      }
     }
    }
    // Once assigned, neither topic clicks nor free text invoke the bot.
    await c.query(`update ${S}support_threads set mode=$2,status=$3,used_topics=$4,updated_at=clock_timestamp() where id=$1`,[t.id,t.mode,t.status,t.used_topics]);result=await transcript(c,t,{},viewer);
   }
   result.acceptedClientId=b.clientId;
  }else throw fail(404,'Əməliyyat tapılmadı.');
 }
 await c.query('commit');
 const messageId=pendingPanelPush.get(c);
 if(messageId&&onPanelPush){const committedAt=Date.now();setImmediate(()=>{void Promise.resolve().then(()=>onPanelPush(messageId,committedAt)).catch(()=>console.warn('ADMIN_SUPPORT_PUSH_WAKE_FAILED'));});}
 }catch(e){await c.query('rollback');throw e;}finally{pendingPanelPush.delete(c);c.release();}
 if(aiJob)void completeCustomerAI(pool,aiJob).catch(()=>console.warn('SUPPORT_AI_FINALIZE_FAILED'));
 return ['thread','send'].includes(action)&&result.thread?{...result,config:cfg}:result;
}
async function permission(c,actor){if(!actor)throw fail(401,'Əməkdaş hesabı ilə daxil olun.');const user=(await c.query(`select id,email,"emailVerified" from ${S}"user" where id=$1`,[actor])).rows[0];if(await isOwner(c,user))return {owner:true};const r=(await c.query(`select active,support,coalesce((to_jsonb(s)->>'credentials')::boolean,false) credentials,to_jsonb(s)->'workspace' workspace from ${S}customer_read_staff s where user_id=$1 for share`,[actor])).rows[0];if(!r?.active||!r.support||r.workspace&&!user?.emailVerified)throw fail(403,'Canlı dəstək icazəniz yoxdur və ya ləğv edilib.');return {owner:false,scoped:!!r.workspace,orders:!r.workspace||r.workspace.orders===true,credentials:!r.workspace&&!!r.credentials,preview:r.workspace?.preview===true};}

export async function supportListAvatar(pool,id){
 if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id||''))return null;
 const {rows:[avatar]}=await pool.query(`select m.bytes from ${S}support_threads t
  join ${S}community_profiles p on p.user_id=t.user_id and p.blocked=false
  join ${S}profile_media m on m.user_id=p.user_id and m.kind='avatar' and m.id::text||'.webp'=p.avatar_path
  where t.id=$1`,[id]);
 return avatar||null;
}
// AI helper for staff ("✨ AI köməkçi"). Server-side only (claude-sonnet-5-5). It never writes to the
// conversation: the answer goes back to the staff member, who may put it into the composer.
export const ASSIST_SYSTEM='Sən MirPanel dəstək köməkçisisən. Cavabı 2 hissədə ver:\nSəbəb: 1-2 cümlə, işçi üçün.\nMüştəriyə cavab: ən çox 3 qısa cümlə, nəzakətli, konkret, müştərinin yazdığı dildə; lazım olsa addımlar 1-2-3 şəklində.\nUzun izah, təkrar və ümumi sözlər YAZMA. Pul qaytarma, endirim, əvəzləmə və ya kredit vəd ETMƏ. Bilmirsənsə, qısa de, uydurma.';
const ASSIST_IMAGES=new Set(['image/jpeg','image/png']);
async function assistContext(c,t){
 const rows=(await c.query(`select m.sender,m.body,m.created_at,f.id file_id,f.mime from ${S}support_messages m left join ${S}support_files f on f.id=m.attachment_id and f.thread_id=m.thread_id where m.thread_id=$1 and m.problem_payload is null and m.sender in('customer','staff','bot') order by m.seq desc limit 15`,[t.id])).rows.reverse();
 return {images:[],messages:rows.map(r=>({sender:r.sender,body:String(r.body||'').slice(0,500),at:r.created_at,image:!!(r.file_id&&ASSIST_IMAGES.has(r.mime))}))};
}
export async function askAssistant({messages,question}){
 const lines=messages.map(m=>(m.sender==='customer'?'Müştəri':m.sender==='staff'?'Əməkdaş':'Bot')+': '+(m.body||'')+(m.image?' [şəkil]':'')).join('\n');
 const content=[{type:'text',text:'Yazışma (son 15 mesaj, köhnədən yeniyə):\n<conversation>\n'+lines+'\n</conversation>\n\nƏməkdaşın sualı: '+(question||'Bu yazışmaya necə cavab verim?')+'\n\nŞəkil istəmə. Ekrandakı xətanın mətnini və cihazı soruş. Cavabı JSON kimi ver: reason — Səbəb (1-2 cümlə, əməkdaş üçün, Azərbaycan dilində), reply — Müştəriyə cavab (ən çox 3 qısa cümlə).'}];
 const raw=await claudeText({model:ASSIST_MODEL,system:ASSIST_SYSTEM,maxTokens:400,effort:'low',thinking:{type:'between_tools'},timeout:60000,
  format:{type:'json_schema',schema:{type:'object',properties:{reason:{type:'string'},reply:{type:'string'}},required:['reason','reply'],additionalProperties:false}},
  messages:[{role:'user',content}]});
 try{const d=JSON.parse(raw);return {reason:String(d.reason||'').trim(),reply:String(d.reply||'').trim()};}catch{return {reason:'',reply:raw};}
}
const assistLimit=rateLimiter(10,60000);
// Permission first (same thread rules as reading the conversation), then key, then the per-member limit.
export async function supportAssist(pool,actor,b={},{rateKey=null,ask=askAssistant}={}){
 if(!LIVE_SUPPORT_AI_ENABLED)throw fail(503,'AI hazırda əlçatan deyil.');
 const question=typeof b.question==='string'?b.question.trim().slice(0,2000):'';
 const ctx=await supportStaff(pool,actor,'assist-context',{threadId:b.threadId});
 if(b.image!=null||b.chatImage!=null)throw fail(400,'Şəkillər AI-ya göndərilmir.');
 if(!aiAvailable())throw fail(503,'AI hazırda əlçatan deyil.');
 if(!assistLimit(String(rateKey||actor)))throw fail(429,'Bir dəqiqədə ən çox 10 AI sorğusu. Bir az gözləyin.');
 let out;try{out=await ask({messages:ctx.messages,question});}catch(e){throw fail(e.code==='AI_UNAVAILABLE'?503:502,e.code==='AI_UNAVAILABLE'?'AI hazırda əlçatan deyil.':'AI cavabı alınmadı. Yenidən cəhd edin.');}
 return {ok:true,reason:out.reason,reply:out.reply,sent:false};
}
const pendingSupportLists=new WeakMap();
export function supportStaff(pool,actor,action,b={},q={},options={}){
 if(action==='return-ai'&&!LIVE_SUPPORT_AI_ENABLED)throw fail(503,'AI hazırda əlçatan deyil.');
 if(action!=='list'&&action!=='summary')return readSupportStaff(pool,actor,action,b,q,options);
 let pending=pendingSupportLists.get(pool);
 if(!pending){pending=new Map();pendingSupportLists.set(pool,pending);}
 const key=JSON.stringify([actor,action,options.teamId??null,!!options.adminTimeline,q.status,q.filter,q.audience,q.page,q.search,q.after,q.viewTab,q.viewTurn,q.viewThread]);
 if(pending.has(key))return pending.get(key);
 const read=readSupportStaff(pool,actor,action,b,q,options).finally(()=>pending.delete(key));
 pending.set(key,read);return read;
}
const mayReply=(t,actor)=>t.status!=='closed'&&(!t.assigned_to||t.assigned_to===actor);
// The button "E-poçtla xəbər ver": who may press it and for whom is decided here, again, from the stored conversation.
async function tellByMail(pool,actor,b,{teamId,replyMail}){
 if(!replyMail)throw fail(503,'E-poçt göndərişi hazır deyil.');
 if(!uuid(b.threadId))throw fail(400,'Yazışma seçin.');
 await ensurePrivateSupport(pool);
 return {replyMail:await replyMail.press(async c=>{
  const role=await permission(c,actor),t=(await c.query(`select id,user_id,status,assigned_to from ${S}support_threads where id=$1 for update`,[b.threadId])).rows[0];
  if(!t||!role.owner&&t.assigned_to&&t.assigned_to!==actor)throw fail(404,'İcazəli yazışma tapılmadı.');
  if(t.assigned_to&&t.assigned_to!==actor)throw fail(403,'Bu yazışmanın icraçısı deyilsiniz.');
  return {thread:t,canReply:true,online:!!t.user_id&&(await supportPresence(c,t.user_id)).online,by:{actor,team:teamId||null}};
 })};
}
async function readSupportStaff(pool,actor,action,b={},q={}, {adminTimeline=false,teamId=null,loadCatalog,onPanelPush,replyMail}={}){
 if(action==='notify-email')return tellByMail(pool,actor,b,{teamId,replyMail});
 // Without its table the chat works as before, only the button is not offered.
 const mail=action==='thread'&&replyMail&&await ensureReplyMail(pool).then(()=>replyMail,()=>null);
 await ensurePrivateSupport(pool);if(action==='typing')await ensureSupportAI(pool);const c=await pool.connect();try{await c.query('begin');await c.query("set local statement_timeout='8s'");const role=await permission(c,actor),viewer={staff:actor,teamId,owner:role.owner&&!teamId};let result,redirectSent=null;
 const viewerKey=teamId||(viewer.owner?'owner':actor);
 const pushState=async(kind,fields)=>{
  if(!adminTimeline)return;
  await c.query('savepoint admin_push_state');
  try{await recordAdminSupportPush(c,kind,{viewer:viewerKey,...fields});}
  catch{await c.query('rollback to savepoint admin_push_state');}
  await c.query('release savepoint admin_push_state');
 };
 if(action==='linkcatalog'){await c.query('commit');return supportLinkDirectory(await loadCatalog());}
 if(['profile','balance','payments'].includes(action)){
  if(!uuid(q.id))throw fail(400,'Yazışma seçin.');
  if(!role.owner&&!role.orders)throw fail(403,'Bu müştərinin məlumatına baxmaq icazəniz yoxdur.');
  const target=(await c.query(`select user_id,assigned_to from ${S}support_threads where id=$1 for share`,[q.id])).rows[0];
  if(!target?.user_id||!role.owner&&target.assigned_to&&target.assigned_to!==actor)throw fail(404,'İcazəli yazışma tapılmadı.');
  const profile=action==='profile'?{...await supportCustomerProfile(c,q.id),canPreview:role.owner?!teamId:!!role.preview}:action==='payments'?await supportCustomerPayments(c,q.id,q):await supportCustomerBalance(c,q.id,q.page);
  await c.query('commit');
  return profile;
 }
 if(action==='view'){
  if(b.threadId!==null&&!uuid(b.threadId))throw fail(400,'Yazışma seçin.');
  if(b.threadId){
   const t=(await c.query(`select id,status,assigned_to from ${S}support_threads where id=$1`,[b.threadId])).rows[0];
   if(!t||t.status==='closed'||!role.owner&&t.assigned_to&&t.assigned_to!==actor)throw fail(404,'İcazəli yazışma tapılmadı.');
   const profile=teamId||viewer.owner?await supportSessionAuthor(c,viewerKey):(await c.query(`select coalesce(nullif(p.display_name,''),u.name) name,
    case when p.blocked=false then p.avatar_path end avatar_path from ${S}"user" u left join ${S}community_profiles p on p.user_id=u.id where u.id=$1`,[actor])).rows[0];
   supportViewers.update(viewerKey,b.tab,Number(b.turn),t.id,Number(b.idle),{name:profile?.name||'Əməkdaş',avatar:profile?.avatar||(profile?.avatar_path?avatarSource(profile):null)});
  }else supportViewers.update(viewerKey,b.tab,Number(b.turn),null,0);
  await pushState('view',{thread:b.pushVisible===false?null:b.threadId,tab:b.tab,turn:Number(b.turn),idle:Number(b.idle)});
  await c.query('commit');
  return {viewerKey,viewers:supportViewers.snapshot(b.threadId?[b.threadId]:[])};
 }
 if(['list','thread'].includes(action))await reconcileProblemReports(c);
 if(action==='events'){result={ok:true,viewer:{owner:!!role.owner,actor}};}
 else if(action==='count'){
  result=(await c.query(`select count(*)::int unanswered from ${S}support_threads t
    where t.status<>'closed' and ($2::boolean or t.assigned_to is null or t.assigned_to=$1)
    and (select max(seq) from ${S}support_messages where thread_id=t.id and sender='customer')>
    coalesce((select max(seq) from ${S}support_messages where thread_id=t.id and sender='staff'),0)`,[actor,role.owner])).rows[0];
 }
 else if(action==='summary'||action==='list'){
  const status=q.status||'all',filter=q.filter||'all',page=Number(q.page||1);if(!['all','buyers','unanswered','unread','redirected','newcustomers','ordered','problems'].includes(filter))throw fail(400,'Filtr düzgün deyil.');const rawSearch=typeof q.search==='string'?q.search.trim().slice(0,80):'';const search=rawSearch?'%'+rawSearch.replace(/[\\%_]/g,'\\$&')+'%':'';const size=search?50:20;if(!['all','new','waiting','in_progress','closed'].includes(status)||!Number.isSafeInteger(page)||page<1||page>10000)throw fail(400,'Filtr düzgün deyil.');
  const visibility='($1::boolean or t.assigned_to is null or t.assigned_to=$2)';
  const redirected=supportRedirected();
  const unread=`(select ${action==='summary'?'1':'count(1)'} from ${S}support_messages m where m.thread_id=t.id and (m.sender='customer' or m.request_hash='${TOPUP_CHAT}') and m.seq>coalesce(r.last_seq,0) and m.created_at>=coalesce(r.unread_after,'-infinity'::timestamptz))`;
  const identity="case when t.user_id is not null then 'user:'||t.user_id else 'guest:'||t.guest_hash end";
  const notifySender="(m.sender='customer' or ($1::boolean and m.sender='system' and m.body=$3 and t.assigned_to=$2))";
  const summary=(await c.query(`select count(distinct ${identity}) filter(where exists${unread})::text unread,coalesce(max((select max(seq) from ${S}support_messages m where m.thread_id=t.id and ${notifySender})),0)::text event_seq from ${S}support_threads t left join ${S}support_staff_reads r on r.thread_id=t.id and r.actor_id=$2 where ${visibility}`,[role.owner,actor,ownerRedirectNotice])).rows[0];
  result={...summary,actor,owner:role.owner};
  // An open panel asks for the list and the new events in one read.
  if(q.after!==undefined){
   const events=(await c.query(`select m.id,m.seq::text,m.thread_id,m.sender,(m.sender='system') redirect,(m.sender='customer' and m.problem_payload->>'kind'='report') problem_report,left(m.body,160) body,left(m.body,480) notice_body,m.created_at,coalesce(u.name,'Qonaq · '||left(t.id::text,8)) customer,
    coalesce(nullif(trim(concat_ws(' ',p.first_name,p.last_name)),''),nullif(p.display_name,''),u.name,'Qonaq') notice_name,
    m.problem_payload->>'orderCode' notice_order_code,case when m.problem_payload->>'kind'='report' then left(m.problem_payload->>'description',160) end report_text,
    (select p.order_code from ${S}support_problem_reports p where p.thread_id=t.id and p.resolved_at is null order by p.created_at desc limit 1) open_problem,
    coalesce(case when m.problem_payload->>'kind'='report' then m.problem_payload->>'title' end,(select p.product from ${S}support_problem_reports p where p.thread_id=t.id and p.resolved_at is null order by p.created_at desc limit 1)) notice_product,m.attachment_id is not null notice_attachment,f.mime notice_mime
    from ${S}support_messages m join ${S}support_threads t on t.id=m.thread_id left join ${S}"user" u on u.id=t.user_id
    left join ${S}community_profiles p on p.user_id=u.id left join ${S}support_files f on f.id=m.attachment_id and f.thread_id=t.id
    where ${notifySender} and m.deleted_at is null and m.seq>$4::bigint and ${visibility} order by m.seq asc limit 101`,[role.owner,actor,ownerRedirectNotice,seq(q.after)])).rows;
   result.events=events.slice(0,100);result.moreEvents=events.length>100;
  }
  if(action==='list'){
   const audience=['newcustomers','ordered'].includes(q.audience)?q.audience:'all';
   const presenceTable=(await c.query("select to_regclass('mirpanel_community.support_customer_presence') is not null ok")).rows[0].ok;
   const latestNotice=await latestNoticeSql(c);
   const matched=await c.query(`
    with latest_reaction as materialized (select distinct on (m.thread_id) m.thread_id,r.message_id,r.emoji,r.actor_key,r.reacted_at at
      from ${S}support_message_reactions r join ${S}support_messages m on m.id=r.message_id where r.reacted_at is not null and m.deleted_at is null order by m.thread_id,r.reacted_at desc,r.actor_key),
    ${latestNotice}, matching as materialized (
     select t.id,t.status,t.mode,t.user_id,t.assigned_to,t.updated_at,${identity} customer_identity,coalesce(nullif(trim(concat_ws(' ',p.first_name,p.last_name)),''),nullif(p.display_name,''),u.name,'Qonaq · '||left(t.id::text,8)) customer,
      case when p.blocked=false then p.avatar_path end avatar_path,coalesce(a.name,'—') assignee,${unread}::int unread,
      last_customer.seq customer_seq,problem.problem,${redirected} redirected,t.customer_read_seq,case when ${visibility} then case when $7 then newest.body else last_customer.body end end last_message,
      newest.created_at last_message_at,event.kind event_kind,event.at event_at,event.read event_read,event.ref event_ref,event.card event_card,reaction.at reaction_at,reaction.emoji reaction_emoji,reaction.actor_key reaction_actor,reaction.message_id reaction_message,greatest(newest.created_at,event.at,reaction.at) last_activity_at,case when $7 then newest.sender end last_sender,(newest.sender in ('staff','system','bot') and newest.seq<=t.customer_read_seq) last_read,
      case when $7 then newest.actor_id end last_author_id,case when $7 then writer.name end last_author_name,case when ${visibility} and $7 then newest.report end last_report,
      ${presenceTable?"coalesce(presence.seen_at>=clock_timestamp()-interval '60 seconds',false)":'false'} online,
      (not $6::boolean or t.status<>'closed') and coalesce(last_staff.seq,0)<last_customer.seq unanswered,
      ($8='' or coalesce(nullif(trim(concat_ws(' ',p.first_name,p.last_name)),''),nullif(p.display_name,''),u.name,'') ilike $8 or u.email ilike $8
       or exists(select 1 from ${S}community_order_owners so join public.payment_orders sorder on sorder.id=so.order_id where so.user_id=t.user_id and sorder.order_code ilike $8)) searched,
      buying.yes is not null buyer
     from ${S}support_threads t left join ${S}"user" u on u.id=t.user_id left join ${S}community_profiles p on p.user_id=u.id
     left join ${S}"user" a on a.id=t.assigned_to left join ${S}support_staff_reads r on r.thread_id=t.id and r.actor_id=$2
     left join lateral(select seq,left(body,240) body from ${S}support_messages where thread_id=t.id and sender='customer' order by seq desc limit 1) last_customer on true
     left join lateral(select created_at,case when $7 then left(body,240) end body,sender,seq,actor_id,
      case when problem_payload->>'kind'='report' then jsonb_build_object('description',left(problem_payload->>'description',160),'images',case when jsonb_typeof(problem_payload->'files')='array' then jsonb_array_length(problem_payload->'files') else 0 end) end report
      from ${S}support_messages where thread_id=t.id and request_hash is distinct from '${AFTER_HOURS}' and not(sender='system' and body=$11) order by seq desc limit 1) newest on true
     left join ${S}"user" writer on writer.id=newest.actor_id
     ${presenceTable?`left join ${S}support_customer_presence presence on presence.user_id=t.user_id`:''}
     left join lateral(select seq from ${S}support_messages where thread_id=t.id and sender='staff' order by seq desc limit 1) last_staff on true
     left join lateral(select jsonb_build_object('product',p.product,'orderCode',p.order_code,'description',left(p.description,160),'images',jsonb_array_length(p.files),'at',p.created_at) problem from ${S}support_problem_reports p where p.thread_id=t.id and p.resolved_at is null order by p.created_at desc limit 1) problem on true
     left join lateral(select true yes from ${S}community_order_owners l join public.payment_orders o on o.id=l.order_id where l.user_id=t.user_id and o.status not in ('rejected','expired','cancelled','canceled')
       and (o.status in ('approved','completed') or o.payment_confirmed=true) and coalesce(o.checkout_snapshot->'epointPayment'->>'state','')<>'awaiting_payment' limit 1) buying on true
     left join latest_notice event on event.user_id=t.user_id and ${role.owner||role.orders?visibility:'false'}
     left join latest_reaction reaction on reaction.thread_id=t.id and ${visibility}
     where (${visibility} or $6::boolean or ${redirected})
      and (last_customer.seq is not null or exists(select 1 from ${S}support_messages m where m.thread_id=t.id and m.request_hash='${TOPUP_CHAT}'))
      and (${redirected} or problem.problem is not null or t.user_id is null or not exists(select 1 from ${S}support_threads newer where newer.user_id=t.user_id and (newer.updated_at,newer.id)>(t.updated_at,t.id)))
    ), paged as(select page.*,notice.body notice_body,notice.created_at notice_at,(notice.seq<=page.customer_read_seq) notice_read,reacted.body reaction_text,reacted.kind reaction_kind from (select id,status,mode,user_id,assigned_to,updated_at,customer,avatar_path,assignee,unread,last_message,last_message_at,event_kind,event_at,event_read,event_ref,event_card,reaction_at,reaction_emoji,reaction_actor,reaction_message,last_activity_at,last_sender,last_read,last_author_id,last_author_name,last_report,online,customer_read_seq,redirected,problem from matching
     where ($3='all' or status=$3 or ($5='problems' and redirected)) and searched and ($10='all' or ($10='ordered' and buyer) or ($10='newcustomers' and not buyer)) and ($5='all' or ($5 in ('buyers','ordered') and buyer) or ($5='newcustomers' and not buyer) or ($5='unread' and unread>0) or ($5='redirected' and redirected) or ($5='unanswered' and unanswered) or ($5='problems' and (problem is not null or redirected)))
     order by last_activity_at desc nulls last,updated_at desc,id limit $9 offset $4) page
     left join lateral(select seq,left(split_part(body,E'\n',1),160) body,created_at from ${S}support_messages where thread_id=page.id and sender in('bot','system') and body ~ '^(🔔 *)?(Sifariş|Ödəniş|Sifarişiniz)' order by seq desc limit 1) notice on true
     left join lateral(select left(case when m.problem_payload->>'kind'='report' then m.problem_payload->>'description' else m.body end,160) body,case when m.attachment_id is null then null when f.mime like 'image/%' then 'image' else 'file' end kind
      from ${S}support_messages m left join ${S}support_files f on f.id=m.attachment_id where m.id=page.reaction_message) reacted on true)
    select (select jsonb_agg(paged order by paged.last_activity_at desc nulls last,paged.updated_at desc,paged.id) from paged) threads,
     jsonb_build_object('all',count(distinct customer_identity),'buyers',count(distinct customer_identity) filter(where buyer),'unanswered',count(distinct customer_identity) filter(where unanswered),'problems',count(distinct customer_identity) filter(where problem is not null or redirected),'unread',count(distinct customer_identity) filter(where unread>0),'redirected',count(distinct customer_identity) filter(where redirected),'newcustomers',count(distinct customer_identity) filter(where not buyer),'ordered',count(distinct customer_identity) filter(where buyer)) counts from matching where ($3='all' or status=$3 or ($5='problems' and redirected)) and searched
   `,[role.owner,actor,status,(page-1)*size,filter,!!role.scoped,true,search,size+1,audience,problemThanks]);
   const rows=matched.rows[0].threads||[];
   const notices=await noticeTexts(c,rows.slice(0,size));
   const ownReaction=teamId?'team:'+teamId:'staff:'+actor;
   const reactors=[...new Set(rows.map(row=>row.reaction_actor).filter(key=>key&&key!==ownReaction&&!key.startsWith('customer:')))],reactorNames=new Map();
   if(reactors.length){
    const reactor=await reactorSql(c);
    for(const row of (await c.query(`select r.actor_key,${reactor.name} name from unnest($1::text[]) r(actor_key) ${reactor.join}`,[reactors,(await ownerAuthor(c))?.name||null])).rows)reactorNames.set(row.actor_key,row.name);
   }
   const threads=rows.map(({avatar_path,...thread})=>{
    if(!role.owner&&thread.assigned_to&&thread.assigned_to!==actor){
     return {id:thread.id,status:thread.status,assigned_to:thread.assigned_to,assignee:thread.assignee,
      updated_at:thread.updated_at,redirected:thread.redirected,customer:'Yazışma · '+thread.id.slice(0,8)};
    }
    const event=notices.get(thread.id);
    if(event&&(!thread.last_message_at||+new Date(thread.event_at)>=+new Date(thread.last_message_at))&&
     (!thread.notice_at||+new Date(thread.event_at)>=+new Date(thread.notice_at))){
     thread.notice_body=event;thread.notice_kind=thread.event_kind;
     thread.notice_at=thread.event_at;thread.notice_read=thread.event_read;
    }
    // A reaction is the last event only while nothing newer was written or announced.
    const reactedAt=thread.reaction_at?+new Date(thread.reaction_at):0;
    if(reactedAt&&[thread.last_message_at,thread.event_at,thread.notice_at].every(at=>!at||reactedAt>+new Date(at))){
     const key=thread.reaction_actor,by=key===ownReaction?'me':key.startsWith('customer:')?'customer':'staff';
     thread.last_reaction={emoji:thread.reaction_emoji,by,...(by==='staff'?{name:reactorNames.get(key)||null}:{}),kind:thread.reaction_kind,text:thread.reaction_kind?null:String(thread.reaction_text||'').replace(/\s+/g,' ').trim()};
    }
    for(const key of ['reaction_at','reaction_emoji','reaction_actor','reaction_message','reaction_text','reaction_kind','customer_read_seq','event_kind','event_at','event_read','event_ref','event_card'])delete thread[key];
    if(adminTimeline&&role.owner){
     const listAvatarUrl=thread.user_id&&/^[a-f0-9-]{36}\.webp$/.test(avatar_path||'')
      ? '/api/admin/community/support/avatar?id='+thread.id : null;
     return {...thread,listAvatarUrl};
    }
    return {...thread,avatarUrl:avatar_path?avatarSource({avatar_path}):null};
   });
   const agents=(await c.query(`select u.id,u.name from ${S}"user" u where u.id in(select user_id from ${S}owner_identity where id union select user_id from ${S}customer_read_staff where active and support) order by u.name,u.id`)).rows;
   const listed=threads.slice(0,size);
   if(q.viewThread){
    supportViewers.update(viewerKey,q.viewTab,Number(q.viewTurn),q.viewThread,Number(q.viewIdle));
    if((supportViewers.snapshot([q.viewThread])[q.viewThread]||[]).some(v=>v.key===viewerKey))
     await pushState('view',{thread:q.viewThread,tab:q.viewTab,turn:Number(q.viewTurn),idle:Number(q.viewIdle)});
   }
   result={...result,threads:listed,more:threads.length>size,agents,counts:matched.rows[0].counts,viewerKey,
    viewers:supportViewers.snapshot(listed.filter(t=>t.status!=='closed').map(t=>t.id))};
  }
 }else if(action==='problem-account-works'){
  if(!role.owner&&!role.credentials)throw fail(403,'Sifariş icazəsi bağlıdır.');
  result=await resolveWorkingAccount(c,actor,b,teamId);
 }else if(action==='config'){
  if(b.topics){if(!role.owner)throw fail(403,'Bot cavablarını yalnız sahib dəyişə bilər.');const cfg=await config(c);if(b.version!==cfg.version)throw fail(409,'Cavablar dəyişib. Son versiyanı yükləyin.');if(!Array.isArray(b.topics)||b.topics.length!==SUPPORT_TOPICS.length||new Set(b.topics.map(x=>x.id)).size!==SUPPORT_TOPICS.length)throw fail(400,'Bütün mövzuları saxlayın.');const topics=SUPPORT_TOPICS.map(base=>{const x=b.topics.find(x=>x.id===base.id);return {...base,answer:bodyText(x?.answer)};});await c.query(`update ${S}support_bot_config set topics=$1,version=version+1,updated_by=$2,updated_at=clock_timestamp() where id`,[JSON.stringify(topics),actor]);}
  result=await config(c);
 }else{
  if(!uuid(b.threadId||q.id))throw fail(400,'Yazışma seçin.');const t=(await c.query(`select id,user_id,guest_hash,status,mode,assigned_to,used_topics,customer_read_seq,created_at,updated_at,ai_handoff_at from ${S}support_threads where id=$1 for update`,[b.threadId||q.id])).rows[0];if(action==='redirect-owner'&&t?.assigned_to!==actor&&(await c.query(`select 1 from ${S}support_actions prior where prior.id=$1 and prior.thread_id=$2 and prior.actor_id=$3 and prior.kind='redirect-owner' and not exists(select 1 from ${S}support_actions done where done.thread_id=$2 and done.kind='resolve-redirect' and done.created_at>=prior.created_at)`,[uuid(b.requestId)?b.requestId:null,t?.id,actor])).rowCount){await c.query('commit');return {ok:true};}
 if(!t||!role.owner&&t.assigned_to&&t.assigned_to!==actor)throw fail(404,'İcazəli yazışma tapılmadı.');
  if(action==='typing'){
   if(!t.assigned_to||t.assigned_to===actor){result=await supportTyping(c,t,'staff',b.active,viewer.teamId||(viewer.owner?'owner':null),viewerKey);if(t.status!=='closed')supportViewers.typing(viewerKey,t.id,b.active===true);}
   else throw fail(403,'Bu yazışmanın icraçısı deyilsiniz.');
  }
  else if(['upload','file'].includes(action)){if(action==='upload'&&(t.status==='closed'||t.assigned_to!==actor))throw fail(409,'Əvvəl yazışmanı üzərinizə götürün.');result=await media(c,t,action,b,q,actor);}
  else if(action==='thread'){
   const profile=t.user_id?(await c.query(`select coalesce(nullif(trim(concat_ws(' ',p.first_name,p.last_name)),''),nullif(p.display_name,''),u.name) name,case when p.blocked=false then p.avatar_path end avatar_path,u."createdAt" registered_at from ${S}"user" u left join ${S}community_profiles p on p.user_id=u.id where u.id=$1`,[t.user_id])).rows[0]:null;
   const canViewOrders=!!t.user_id&&(role.owner||role.orders);
   const overview=canViewOrders&&!q.after&&!q.before&&q.overview==='1'?{balanceCents:(await c.query(`select cents::text from ${S}wallet_accounts where user_id=$1`,[t.user_id])).rows[0]?.cents??null}:null;
   if(overview){const {counts}=await customerOrderBook(c,t.user_id);overview.orderCount=counts.all;overview.activeCount=counts.active;}
   result={...await transcript(c,t,q,viewer),...(adminTimeline&&role.owner&&t.user_id?{orderEvents:await adminOrderChatTimeline(c,t.user_id)}:{}),customerId:t.user_id,canViewOrders,canViewOrderDetails:role.owner||role.credentials,openProblem:(await c.query(`select product,order_code,order_id from ${S}support_problem_reports where thread_id=$1 and resolved_at is null order by created_at desc limit 1`,[t.id])).rows[0]||null,assistAvailable:false,canReply:mayReply(t,actor),needsClaim:!t.assigned_to,previousThreads:t.user_id?(await c.query(`select id,created_at from ${S}support_threads where user_id=$1 and id<>$2 and created_at<$3 order by created_at desc limit 20`,[t.user_id,t.id,t.created_at])).rows:[],customerName:profile?.name||'Qonaq · '+t.id.slice(0,8),customerAvatarUrl:profile?.avatar_path?avatarSource({avatar_path:profile.avatar_path}):null};
   result.viewers=t.status==='closed'?[]:supportViewers.snapshot([t.id])[t.id]||[];
   result.redirected=!!(await c.query(`select ${supportRedirected()} redirected from ${S}support_threads t where t.id=$1`,[t.id])).rows[0]?.redirected;
   if(overview)result.overview={...overview,registeredAt:profile?.registered_at};
   if(overview&&!adminTimeline)result.orderEvents=await adminOrderChatTimeline(c,t.user_id);
   else if(!adminTimeline&&canViewOrders){result.readOrderEvents=await orderReceiptChanges(c,t.user_id);result.infoEvents=await infoTeamCards(c,t.user_id);}
  }
  else if(action==='orders'){if(!role.owner&&!role.orders)throw fail(403,'Sifariş icazəsi bağlıdır.');if(!t.user_id)throw fail(403,'Qonaq müraciətində sifariş sahibi təsdiqlənməyib. Müştəri öz hesabına daxil olmalıdır.');const page=Number(q.page||1);if(!Number.isSafeInteger(page)||page<1||page>10000)throw fail(400,'Səhifə düzgün deyil.');
   const {entries,counts,terms}=await customerOrderBook(c,t.user_id),buckets=new Map(entries.map(x=>[x.id,x.bucket]));
   const daysLeft=date=>date?Math.round((Date.parse(date)-Date.parse(bakuDate()))/86400000):null;
   const filter=['all','active','ended','cancelled'].includes(q.filter)?q.filter:'all';
   const shown=entries.filter(x=>filter==='all'||x.bucket===filter);
   if(q.focus)shown.sort((a,b)=>(b.id===q.focus)-(a.id===q.focus));
   const pageEntries=shown.slice((page-1)*20,page*20),more=shown.length>page*20,bound=new Map(pageEntries.filter(x=>x.assigned).map(x=>[x.id,x.assigned]));
   const loaded=new Map((await c.query(`select o.id,o.order_code,o.product_id,o.product_title,o.plan_name,o.quantity,o.amount,o.currency,
    o.created_at,o.status,o.completed_at,o.payment_confirmed,o.checkout_snapshot,o.fulfillment_cancellation,
    to_jsonb(o)->>'service_expires_on' service_expires_on,to_jsonb(o)->>'plan_stopped_at' plan_stopped_at
    from public.payment_orders o where o.id=any($1::uuid[])`,[pageEntries.filter(x=>!x.assigned).map(x=>x.id)])).rows.map(x=>[x.id,x]));
   const orders=pageEntries.map(x=>loaded.get(x.id)||bound.get(x.id)?.row).filter(Boolean);
   const ids=[...loaded.keys()];
   const records=await deliveryRecords(c,ids),completers=await supportCompletionNames(c,ids),replaced=new Set();
   const catalog=ids.length&&loadCatalog?await loadCatalog().catch(()=>null):null;
   const artwork=new Map((catalog?.products||[]).map(p=>[p.id,p.image]));
   if(role.owner&&!teamId&&ids.length&&(await c.query("select to_regclass('mirpanel_community.problem_stock_deliveries') present")).rows[0]?.present){
    for(const row of (await c.query(`select distinct order_id from ${S}problem_stock_deliveries where user_id=$1 and order_id=any($2::uuid[])`,[t.user_id,ids])).rows)replaced.add(row.order_id);
   }
   result={readOnly:true,canViewDetails:role.owner||role.credentials,page,counts,total:counts[filter],more,
    orders:orders.map(o=>{
     const account=bound.get(o.id);
     const summary=supportOrderSummary(o,account?[{order_id:o.id,line_index:0,quantity:1}]:records.filter(r=>r.order_id===o.id));
     const items=summary.items.map((item,i)=>({...item,product:item.product||deliveryLines(o)[i]?.title||o.product_title,
      image:artwork.get(deliveryLines(o)[i]?.productId)||item.image||null}));
     const completedBy=summary.presentation.state==='completed'?[...completers.get(o.id)||[]].join(', '):null;
     if(account)return {...summary,items,order_code:account.code,expiresOn:account.until,days:daysLeft(account.until),adminAssigned:true,bucket:account.bucket,completedBy:null,
      presentation:{state:account.bucket==='active'?'completed':account.bucket==='cancelled'?'cancelled':'subscription_ended',label:account.bucket==='active'?'Aktiv':account.bucket==='cancelled'?'Ləğv edildi':account.released?'Geri alınıb':'Bitib'},
      hasReplacement:false,canViewDetails:role.owner,paymentConfirmed:false};
     const expiresOn=supportOrderExpiries(o.id,terms).filter(Boolean).sort().at(-1)||summary.expiresOn||null;
     return {...summary,items,bucket:buckets.get(o.id),expiresOn,days:daysLeft(expiresOn),completedBy,hasReplacement:replaced.has(o.id),canViewDetails:role.owner||!!role.credentials&&paid(o),paymentConfirmed:paid(o)};
    })};}
  else if(action==='read'){await readAck(c,t,b.seq,actor);await pushState('read',{thread:t.id,lastSeq:seq(b.seq)});result={ok:true};}
  else if(action==='assist-context'){result=await assistContext(c,t);}
  else if(action==='send'&&b.problemAction){
   const ordinaryProblem=t.status!=='closed'&&t.assigned_to===actor&&t.user_id;
   const ownerResolving=b.problemAction==='resolve'&&viewer.owner;
   if(!ordinaryProblem&&!ownerResolving)throw fail(409,'Əvvəl yazışmanı üzərinizə götürün.');
   if(b.problemAction==='resolve'){
    const resolved=ownerResolving?await c.query(`insert into ${S}support_actions(id,thread_id,actor_id,kind,created_at)
     select $2,t.id,$3,'resolve-redirect',clock_timestamp() from ${S}support_threads t where t.id=$1 and ${supportRedirected()}`,[t.id,randomUUID(),actor])
    :null;
    if(!ordinaryProblem&&!resolved?.rowCount)throw fail(409,'Həll ediləcək yönləndirmə yoxdur.');
    if(ordinaryProblem)await resolveProblemReports(c,t,teamId||actor);
   }
   else if(['prompt','notify'].includes(b.problemAction)){
    const payload=b.problemAction==='notify'?NOTIFY_INVITE:{kind:'prompt'};
    if(!uuid(b.clientId))throw fail(400,'Mesaj açarı düzgün deyil.');
    const text=bodyText(b.body);
    const prior=(await c.query(`select id,body,actor_id,problem_payload from ${S}support_messages where thread_id=$1 and client_id=$2 and sender='staff'`,[t.id,b.clientId])).rows[0];
    if(prior&&(prior.body!==text||prior.actor_id!==actor||prior.problem_payload?.kind!==payload.kind))throw fail(409,'Mesaj açarı artıq istifadə olunub.');
    if(!prior){
     const saved=await message(c,t,'staff',text,b.clientId,actor,null,null,null,teamId||(role.owner?'owner':null));
     await c.query(`update ${S}support_messages set problem_payload=$2 where id=$1`,[saved.id,payload]);
     await c.query(`update ${S}support_threads set updated_at=clock_timestamp() where id=$1`,[t.id]);
    }
   }else throw fail(400,'Əməliyyat düzgün deyil.');
   result=await transcript(c,t,{},viewer);if(['prompt','notify'].includes(b.problemAction))result.acceptedClientId=b.clientId;
  }
  else if(action==='send'&&b.messageAction!==undefined){result=await messageAction(c,t,b,viewer);}
  else if(action==='send'){
   if(!uuid(b.clientId))throw fail(400,'Mesaj açarı düzgün deyil.');
   const extra=await extras(c,t,b,actor);
   const links=normalizeSupportLinkRefs(b.links);
   const text=links.length&&!String(b.body||'').trim()?' ':bodyText(b.body||(extra.attachment?'Fayl':''));
   if(b.orderEventId!=null&&(typeof b.orderEventId!=='string'||b.orderEventId.length>60||b.replyTo||!t.user_id))throw fail(400,'Bildiriş istinadı düzgün deyil.');
   const old=(await c.query(`select actor_id,team_author_id,body,reply_to,attachment_id,order_chat_reply from ${S}support_messages where thread_id=$1 and client_id=$2 and sender='staff'`,[t.id,b.clientId])).rows[0];
   const author=teamId||(role.owner?'owner':null);
   if(old){if(old.actor_id!==actor||old.team_author_id!==author||old.body!==text||old.reply_to!==extra.reply||old.attachment_id!==extra.attachment||JSON.stringify((old.order_chat_reply?.links||[]).map(x=>[x.type,x.id]))!==JSON.stringify(links.map(x=>[x.type,x.id]))||((old.order_chat_reply?.id||null)!==(b.orderEventId||null)))throw fail(409,'Mesaj açarı artıq istifadə olunub.');}
   else{
    if(links.length)validateSupportLinks(links,links.some(ref=>ref.type!=='page')?await loadCatalog():null);
    const event=b.orderEventId?(await resolveBalanceChatReply(c,t.id,t.user_id,b.orderEventId)||await resolveOrderChatReply(c,t.user_id,b.orderEventId)):null;
    if(b.orderEventId&&!event)throw fail(404,'Sifariş bildirişi tapılmadı.');
    const orderReply=event?{id:event.id,kind:event.kind,orderCode:event.orderCode,body:orderNoticeQuote(event)}:null;
    if(t.status!=='closed'&&!t.assigned_to&&b.claimOnSend===true){
     await message(c,t,'system','Əməkdaş yazışmaya qoşuldu.');
     await c.query(`update ${S}support_threads set assigned_to=$2,status='in_progress',mode='agent' where id=$1`,[t.id,actor]);
     await c.query(`insert into ${S}support_actions(id,thread_id,actor_id,kind,target_id) values($1,$2,$3,'claim',$4)`,[randomUUID(),t.id,actor,teamId]);
     await pushState('assignment',{thread:t.id,teamId});
     Object.assign(t,{assigned_to:actor,status:'in_progress',mode:'agent'});
    }
    if(t.status==='closed'||t.assigned_to!==actor)throw fail(409,'Əvvəl yazışmanı üzərinizə götürün.');
    const saved=await message(c,t,'staff',text,b.clientId,actor,null,extra.reply,extra.attachment,author);
    if(links.length||orderReply)await c.query(`update ${S}support_messages set order_chat_reply=$2 where id=$1`,[saved.id,{...orderReply,links}]);
    await c.query(`update ${S}support_threads set updated_at=clock_timestamp() where id=$1`,[t.id]);
   }
   result=await transcript(c,t,{},viewer);result.acceptedClientId=b.clientId;
  }else if(['claim','transfer','redirect-owner','close','return-ai'].includes(action)){
   if(!uuid(b.requestId))throw fail(400,'Əməliyyat açarı tələb olunur.');const old=(await c.query(`select actor_id,thread_id,kind,target_id from ${S}support_actions where id=$1`,[b.requestId])).rows[0];
   if(old&&action==='redirect-owner'&&old.actor_id===actor&&old.thread_id===t.id&&old.kind===action){
    if(!(await c.query(`select 1 from ${S}support_threads t where t.id=$1 and ${supportRedirected()}`,[t.id])).rowCount)throw fail(409,'Yönləndirmə artıq həll edilib. Yenidən yönləndirin.');
   }
   if(old){if(old.actor_id!==actor||old.thread_id!==t.id||old.kind!==action||(!['redirect-owner','claim'].includes(action)&&(old.target_id||null)!==(b.targetId||null)))throw fail(409,'Əməliyyat açarı artıq istifadə olunub.');}
   else{
    if(t.status==='closed')throw fail(409,'Yazışma artıq bağlanıb.');
    if(action==='claim'){if(t.assigned_to&&t.assigned_to!==actor)throw fail(409,'Yazışmanı başqa əməkdaş götürüb.');if(t.assigned_to!==actor)await message(c,t,'system','Əməkdaş yazışmaya qoşuldu.');t.assigned_to=actor;t.status='in_progress';t.mode='agent';}
    else if(action==='redirect-owner'){
     const target=(await c.query(`select user_id from ${S}owner_identity where id`)).rows[0]?.user_id;
     if(!target)throw fail(409,'Admin hesabı təyin edilməyib.');
     if(t.assigned_to===target&&(await c.query(`select 1 from ${S}support_threads t where t.id=$1 and exists(select 1 from ${S}support_actions h where h.thread_id=t.id and h.kind='redirect-owner' and not exists(select 1 from ${S}support_actions r where r.thread_id=t.id and r.kind='resolve-redirect' and r.created_at>=h.created_at))`,[t.id])).rowCount){await c.query('commit');return {ok:true};}
     await c.query('select pg_advisory_xact_lock(92700112)');
     redirectSent=(await message(c,t,'system',ownerRedirectNotice,b.requestId,null,'redirect-owner')).id;t.assigned_to=target;t.status='in_progress';t.mode='agent';
    }
    else{if(!role.owner&&t.assigned_to!==actor)throw fail(403,'Bu yazışmanın icraçısı deyilsiniz.');if(action==='close'){t.status='closed';t.mode='closed';await message(c,t,'system','Yazışma bağlandı. Yeni sualınız varsa yeni müraciət aça bilərsiniz.');}else if(action==='return-ai'){if(t.ai_handoff_at)throw fail(409,'AI-a yönləndirilmiş müraciəti əvvəlcə bağlayın.');if(!customerAIAvailable())throw fail(503,'AI hazırda əlçatan deyil.');t.mode='bot';t.status='new';t.assigned_to=null;}else{if(role.scoped&&!role.owner)throw fail(403,'Söhbəti yalnız sahib ötürə bilər.');await permission(c,b.targetId);t.assigned_to=b.targetId;t.mode='agent';t.status='in_progress';await message(c,t,'system','Yazışma digər əməkdaşa ötürüldü.');}}
    await c.query(`update ${S}support_threads set assigned_to=$2,status=$3,mode=$4,updated_at=clock_timestamp() where id=$1`,[t.id,t.assigned_to,t.status,t.mode]);await c.query(`insert into ${S}support_actions(id,thread_id,actor_id,kind,target_id,created_at) values($1,$2,$3,$4,$5,clock_timestamp())`,[b.requestId,t.id,actor,action,action==='redirect-owner'?t.assigned_to:action==='claim'?teamId:b.targetId||null]);
    await pushState('assignment',{thread:t.id,teamId:action==='claim'?teamId:null});
   }result=await transcript(c,t,{},viewer);
   if(action==='redirect-owner')result.redirected=true;
  }else throw fail(404,'Əməliyyat tapılmadı.');
 }
 if(action==='thread'&&result?.thread?.userId){
  result.customerPresence=await supportPresence(c,result.thread.userId);
  result.replyMail=mail?await mail.inspect(c,{id:result.thread.id,user_id:result.thread.userId,status:result.thread.status},{canReply:result.canReply,online:result.customerPresence.online}):null;
 }
 await c.query('commit');
 if(redirectSent&&onPanelPush)setImmediate(()=>Promise.resolve().then(()=>onPanelPush(redirectSent,Date.now())).catch(()=>console.warn('ADMIN_SUPPORT_PUSH_WAKE_FAILED')));
 if(action==='close')supportViewers.close(b.threadId);return result;
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}
// Keep the existing staff credential permission under a share lock through the
// read and its audit. The customer is always resolved from the authorized thread.
export async function supportOrderDetail(pool,actor,threadId,orderId,security,{team,delivered=false,loadCatalog,problemAccount}={}){
 if(!uuid(orderId)||!uuid(threadId))throw fail(400,'Yazışma və sifariş seçin.');await ensurePrivateSupport(pool);const c=await pool.connect();try{await c.query('begin');await c.query("set local statement_timeout='10s'");const role=await permission(c,actor);
 if(team){
  if(!role.owner||team.role!=='staff')throw fail(403,'Sifariş detallarına baxmaq icazəniz yoxdur.');
  const {rows:[member]}=await c.query(`select login from ${S}team_accounts where id=$1 and role='staff' and not blocked and session_version=$2 for share`,[team.id,team.version]);
  if(!member)throw fail(403,'İşçi sessiyası artıq aktiv deyil.');
  await c.query(`insert into ${S}team_audit_log(actor_id,actor_login,actor_role,action,target,detail)
   values($1,$2,'staff','support.order-view',$3,$4)`,[team.id,member.login,orderId,{threadId}]);
 }
 const t=(await c.query(`select user_id,assigned_to from ${S}support_threads where id=$1 for share`,[threadId])).rows[0];if(!t||!role.owner&&t.assigned_to&&t.assigned_to!==actor)throw fail(404,'İcazəli yazışma tapılmadı.');if(!role.owner&&!role.credentials)throw fail(403,'Sifarişin məxfi detallarına baxmaq icazəniz yoxdur.');if(!t.user_id)throw fail(403,'Qonağın sifariş sahibi təsdiqlənməyib.');const data=delivered?await (async()=>{
  if(!(await c.query(`select 1 from ${S}community_order_owners where order_id=$1 and user_id=$2`,[orderId,t.user_id])).rowCount)throw fail(404,'Sifariş tapılmadı.');
  return readDeliveredAccounts(c,security,orderId,{catalog:loadCatalog?await loadCatalog():undefined,problemAccount});
 })():await adminCustomerOrder(pool,security,t.user_id,orderId,{client:c,limitedCredentials:!role.owner,supportView:true});
 if(team){
  const withoutCost=value=>Array.isArray(value)?value.map(withoutCost):value&&typeof value==='object'&&!(value instanceof Date)?
   Object.fromEntries(Object.entries(value).filter(([key])=>!/(?:cost|profit|purchasePrice|maya|qazanc)/i.test(key)).map(([key,item])=>[key,withoutCost(item)])):value;
  await c.query('commit');return withoutCost(data);
 }
 if(!role.owner)await c.query(`insert into ${S}community_audit(actor_id,action,target_id,reason,details) values($1,'staff-credentials',$2,'Məhsul hesabına baxış',$3)`,[actor,t.user_id,{orderId,threadId}]);await c.query('commit');return data;}catch(e){await c.query('rollback');throw e;}finally{c.release();}
}

// Order notice in the customer's live support chat (team "Problem bildir"). A bot message, never a staff identity.
// One conversation per customer: when the customer's open thread is gone, reopen their newest closed
// thread (same user_id, or for a guest the same guest_hash with no user) instead of inserting a new one.
// The identity lock allows one first-open greeting even if an order notice
// already created a conversation. Existing support conversations stay quiet.
async function welcomeSupport(c,t){
 if(!t.user_id)return;
 const claimed=await c.query(`insert into ${S}support_first_open(user_id) values($1) on conflict do nothing`,[t.user_id]);
 if(!claimed.rowCount)return;
 const prior=(await c.query(`select exists(select 1 from ${S}support_messages m
  join ${S}support_threads t on t.id=m.thread_id where t.user_id=$1 and  (m.sender in ('customer','staff') or m.sender='bot' and (m.body like 'Salam%MirPanel%xoş gəlmisiniz%' or m.body=$2))) as prior`,[t.user_id,SUPPORT_WELCOME])).rows[0].prior;
 if(prior)return;
 const saved=await message(c,t,'bot',SUPPORT_WELCOME);
 await c.query(`update ${S}support_messages set problem_payload=$2 where id=$1`,[saved.id,{...NOTIFY_INVITE,greeting:true}]);
}

// Insert only when the customer has no thread at all. Caller holds the identity advisory lock.
async function reopenOrCreate(c,{userId=null,guestHash=null},{welcome=false}={}){
 const old=userId
  ?(await c.query(`select id from ${S}support_threads where user_id=$1 and status='closed' order by updated_at desc,created_at desc limit 1 for update`,[userId])).rows[0]
  :guestHash?(await c.query(`select id from ${S}support_threads where user_id is null and guest_hash=$1 and status='closed' order by updated_at desc,created_at desc limit 1 for update`,[guestHash])).rows[0]:null;
 if(old)return (await c.query(`update ${S}support_threads set status='new',mode='bot',assigned_to=null,ai_handoff_at=null,updated_at=clock_timestamp() where id=$1 returning *`,[old.id])).rows[0];
 const t=(await c.query(`insert into ${S}support_threads(id,user_id,guest_hash) values($1,$2,$3) returning *`,[randomUUID(),userId,userId?null:guestHash])).rows[0];
 if(welcome)await welcomeSupport(c,t);
 return t;
}
export async function supportOrderNotice(pool,userId,body){
 if(!userId||typeof body!=='string'||!body.trim()||body.length>2000)return null;
 const c=await pool.connect();
 try{
  await c.query('begin');await c.query('select pg_advisory_xact_lock(hashtextextended($1,927001))',[userId]);
  let t=(await c.query(`select * from ${S}support_threads where user_id=$1 and status<>'closed' order by updated_at desc limit 1 for update`,[userId])).rows[0];
  if(!t)t=await reopenOrCreate(c,{userId});
  const saved=await message(c,t,'bot',body.trim());await c.query(`update ${S}support_threads set updated_at=clock_timestamp() where id=$1`,[t.id]);
  await c.query('commit');return {threadId:t.id,messageId:saved.id};
 }catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}
}
