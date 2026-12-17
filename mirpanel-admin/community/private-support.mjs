import {teamAuthors,ownerAuthor,supportOperator,supportSessionAuthor} from '../team/team-v2.mjs';
import {adminOrderChatTimeline,resolveOrderChatReply} from './order-chat.mjs';
import {orderNoticeQuote} from './public/order-notice-title.js';
import {avatarSource} from './public/avatar-stickers.js';
import {adminCustomerOrder,adminOrderSummary} from './admin-customer-order.mjs';
import {deliveryRecords,deliveryLines,paid} from './order-delivery.mjs';
import {ensureSchema} from './schema-setup.mjs';
import {supportFile} from './support-media.mjs';
import {readFile} from 'node:fs/promises';
import {randomUUID,createHash,randomBytes} from 'node:crypto';
import {isOwner} from './owner-auth.mjs';
import {aiAvailable,claudeText,ASSIST_MODEL,rateLimiter} from './anthropic.mjs';
import {requireAllowed} from './group-control.mjs';
import {AI_NAME,AI_LOGO,HANDOFF_NOTICE,FAILURE_NOTICE,BUSY_NOTICE,ensureSupportAi,readAiSettings,prepareAiContext,askCustomerAi,safeChatText} from './support-ai.mjs';
const S='mirpanel_community.',fail=(status,message)=>Object.assign(Error(message),{status});
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x);
const guestViewKey=identity=>!identity.userId&&identity.guestHash?createHash('sha256').update('support-view:'+identity.guestHash).digest('hex'):null;
const seq=x=>/^\d{1,18}$/.test(String(x||'0'))?String(x||'0'):'0';
import {supportFaq,faqEscalation,outsideSupportHours} from './support-faq.mjs';
const ownerRedirectNotice='Mesajınız adminə yönləndirildi. Sizə cavab verəcək.';
export const SUPPORT_WELCOME='Salam! MirPanel dəstəyinə xoş gəlmisiniz 👋 Sizə hansı mövzuda kömək edək?';
export const SUPPORT_TOPICS=[
 {id:'payment',label:'Ödəniş problemi',answer:'Elektron ödənişin vəziyyətinə “Ödənişlərim” bölməsində baxın. Balans yalnız server təsdiqindən sonra yenilənir. Məbləğ tutulubsa, ödənişi təkrar etməyin və əməkdaşa qoşulun. Kartdan karta balans artırmada mövcud çek yükləmə addımından istifadə edin.'},
 {id:'order',label:'Sifarişim və təhvil',answer:'“Sifarişlərim” bölməsində sifarişin vəziyyətini və təqdim olunmuş məlumatları yoxlayın. Hazırlanan sifarişin təhvilini həmin bölmədən izləyə bilərsiniz. Kömək üçün sifariş nömrəsini yaza bilərsiniz; şifrə və təhvil kodu göndərməyin.'},
 {id:'registration',label:'Qeydiyyat kodu gəlmir',answer:'Daxil etdiyiniz e-poçt ünvanını yoxlayın. Təkrar göndəriş üçün ekrandakı gözləmə müddətinin bitməsini gözləyin. “Qəbul edildi” yazısı məktubun Gələnlərə çatdığını sübut etmir. Problem davam edirsə, əməkdaşa qoşulun; təsdiq kodunu bizə göndərməyin.'},
 {id:'replacement',label:'Hesabda problem / əvəzləmə',answer:'Sifariş nömrəsini və qarşılaşdığınız problemi yazın. Əməkdaş sifarişə aid zəmanət və əvəzləmə qaydasını yoxlayacaq. Əvəzləmə və geri ödəniş bot tərəfindən edilmir. Hesab şifrəsini göndərməyin.'},
 {id:'other',label:'Digər sual',answer:'Sualınızı qısa yazın. Hazır cavab uyğun deyilsə “Canlı əməkdaşa qoşul” seçimini istifadə edin. WhatsApp dəstəyi də əvvəlki kimi işləyir.'}
];
let supportSchemaSource;
export async function ensurePrivateSupport(pool){const source=await (supportSchemaSource??=readFile(new URL('./private-support.sql',import.meta.url),'utf8').catch(error=>{supportSchemaSource=null;throw error;}));return ensureSchema(pool,'private-support',source,{seed:c=>c.query(`insert into ${S}support_bot_config(id,topics) values(true,$1) on conflict do nothing`,[JSON.stringify(SUPPORT_TOPICS)])});}
export function supportIdentity(user,cookie){if(user)return {userId:user,guestHash:null};const token=String(cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('__Host-mirpanel_support='))?.slice('__Host-mirpanel_support='.length);return {userId:null,guestHash:/^[a-f0-9]{64}$/.test(token||'')?createHash('sha256').update(token).digest('hex'):null};}
export function newSupportGuest(){const token=randomBytes(32).toString('hex');return {cookie:'__Host-mirpanel_support='+token+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=7776000',identity:supportIdentity(null,'__Host-mirpanel_support='+token)};}
export async function adoptSupportGuest(pool,userId,guestHash){if(!userId||!guestHash)return;await ensurePrivateSupport(pool);const c=await pool.connect();try{await c.query('begin');await c.query('select pg_advisory_xact_lock(hashtextextended($1,927001))',[guestHash]);await c.query(`insert into ${S}support_guest_usage(guest_hash) values($1) on conflict do nothing`,[guestHash]);const g=(await c.query(`select user_id from ${S}support_guest_usage where guest_hash=$1 for update`,[guestHash])).rows[0];if(g.user_id&&g.user_id!==userId)throw fail(403,'Qonaq yazışması başqa hesaba bağlanıb.');await c.query(`update ${S}support_threads set user_id=$1,guest_hash=null where guest_hash=$2 and user_id is null`,[userId,guestHash]);await c.query(`update ${S}support_guest_usage set user_id=$1 where guest_hash=$2`,[userId,guestHash]);await c.query('commit');}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
async function config(c){const r=(await c.query(`select version,topics from ${S}support_bot_config where id`)).rows[0];return {...r,welcome:SUPPORT_WELCOME,botName:'MirPanel köməkçisi'};}
async function owned(c,identity,id,lock=false){if(!uuid(id))throw fail(400,'Yazışma seçin.');const row=(await c.query(`select * from ${S}support_threads where id=$1 and (user_id=$2 or (user_id is null and guest_hash=$3))${lock?' for update':''}`,[id,identity.userId,identity.guestHash])).rows[0];if(!row)throw fail(404,'Yazışma tapılmadı.');return row;}
async function message(c,t,sender,body,clientId=randomUUID(),actor=null,hash=null,reply=null,attachment=null,teamId=null){const saved=(await c.query(`insert into ${S}support_messages(id,thread_id,client_id,sender,body,actor_id,request_hash,team_author_id) values($1,$2,$3,$4,$5,$6,$7,$8) returning id,seq::text,client_id,sender,body,created_at`,[randomUUID(),t.id,clientId,sender,body,actor,hash,teamId])).rows[0];if(reply||attachment)await c.query(`update ${S}support_messages set reply_to=$2,attachment_id=$3 where id=$1`,[saved.id,reply,attachment]);await c.query("select pg_notify('mirpanel_support_live',$1)",[JSON.stringify({thread:t.id})]);return saved;}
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
 const m=(await c.query(`select id,sender,actor_id,team_author_id,body,attachment_id,deleted_at,created_at>=clock_timestamp()-interval '10 minutes' editable from ${S}support_messages where thread_id=$1 and id=$2 for update`,[t.id,b.messageId])).rows[0];
 if(!m)throw fail(404,'Mesaj tapılmadı.');
 if(action!=='react'&&(!owns(m,t,v,m.sender==='staff'?await teamAuthors(c,[m.id]):new Map())||action==='edit'&&(!m.editable||m.attachment_id||m.deleted_at)))throw fail(403,'Bu mesajı dəyişmək mümkün deyil.');
 if(m.deleted_at){if(action==='delete')return {ok:true};throw fail(403,'Mesaj silinib.');}
 if(action==='react'){
  const prior=await c.query(`delete from ${S}support_message_reactions where message_id=$1 and actor_key=$2 and emoji=$3`,[m.id,key,b.emoji]);
  if(!prior.rowCount)await c.query(`insert into ${S}support_message_reactions(message_id,actor_key,emoji) values($1,$2,$3) on conflict(message_id,actor_key) do update set emoji=excluded.emoji`,[m.id,key,b.emoji]);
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

 const before=seq(q.before),after=seq(q.after),forward=after!=='0',page=before==='0'&&!forward?50:100;const rows=(await c.query(`select m.id,m.seq::text,m.client_id,m.sender,m.body,m.created_at,m.edited_at,m.deleted_at,m.actor_id,m.team_author_id,m.reply_to,m.order_chat_reply "orderReply",case when reply.id is not null then jsonb_build_object('id',reply.id,'body',left(reply.body,160),'sender',reply.sender,'created_at',reply.created_at,'deleted_at',reply.deleted_at,'attachment',case when rf.id is not null and reply.deleted_at is null then jsonb_build_object('id',rf.id,'name',rf.name,'mime',rf.mime) end,'name',case when reply.sender='customer' then coalesce(nullif(cp.display_name,''),cu.name) when reply.sender='staff' then ru.name end) end reply,case when f.id is not null then jsonb_build_object('id',f.id,'name',f.name,'mime',f.mime,'size',octet_length(f.bytes)) end attachment,case when m.sender='customer' then exists(select 1 from ${S}support_staff_reads read where read.thread_id=m.thread_id and read.last_seq>=m.seq) when m.sender='staff' then m.seq<=$4::bigint else false end read,case when m.sender='staff' then coalesce(nullif(trim(concat_ws(' ',p.first_name,p.last_name)),''),nullif(p.display_name,''),u.name,'Əməkdaş') else null end name,case when m.sender='staff' and p.blocked=false then p.avatar_path when m.sender='customer' and cp.blocked=false then cp.avatar_path end avatar_path,case when m.sender='customer' then coalesce(nullif(trim(concat_ws(' ',cp.first_name,cp.last_name)),''),nullif(cp.display_name,''),cu.name,'Qonaq · '||left(t.id::text,8)) end customer_name,coalesce((select jsonb_agg(r.emoji order by r.emoji) from ${S}support_message_reactions r where r.message_id=m.id),'[]'::jsonb) reactions,(select emoji from ${S}support_message_reactions r where r.message_id=m.id and r.actor_key=$5) "myReaction" from ${S}support_messages m left join ${S}"user" u on u.id=m.actor_id left join ${S}community_profiles p on p.user_id=m.actor_id join ${S}support_threads t on t.id=m.thread_id left join ${S}"user" cu on cu.id=t.user_id left join ${S}community_profiles cp on cp.user_id=cu.id left join ${S}support_messages reply on reply.id=m.reply_to and reply.thread_id=m.thread_id left join ${S}"user" ru on ru.id=reply.actor_id left join ${S}support_files rf on rf.id=reply.attachment_id and rf.thread_id=m.thread_id left join ${S}support_files f on f.id=m.attachment_id and f.thread_id=m.thread_id where m.thread_id=$1 and ($8 or m.sender<>'system' or m.body=$9) and ($6::uuid[] is null and ($2::bigint=0 or m.seq<$2) and m.seq>$3::bigint or $6::uuid[] is not null and m.seq >= $7 and (m.id=any($6) or m.reply_to=any($6))) order by m.seq ${forward?'asc':'desc'} limit ${targets?'all':page+1}`,[t.id,before,after,t.customer_read_seq,key,targets,seq(q.from),!!v.staff,ownerRedirectNotice])).rows;
 for(const m of rows){if(!v.staff&&m.sender==='system'&&m.body===ownerRedirectNotice)m.sender='bot';if(m.sender==='bot'){m.name=AI_NAME;}if(m.sender==='customer')m.name=m.customer_name;delete m.customer_name;m.avatarUrl=m.sender==='bot'?AI_LOGO:m.avatar_path?avatarSource({avatar_path:m.avatar_path}):null;delete m.avatar_path;}
 // Team members write through the shared staff identity: show their own display name and photo (never login or Gmail).
 const team=await teamAuthors(c,rows.flatMap(m=>[...(m.sender==='staff'?[m.id]:[]),...(m.reply?.sender==='staff'?[m.reply.id]:[])])),authors={};let lastTeam=null;
 for(const m of rows){
  m.own=owns(m,t,v,team);
  if(m.reply?.sender==='bot')m.reply.name=AI_NAME;
  if(m.reply?.sender==='staff'&&!team.has(m.reply.id)&&m.reply.name===null)m.reply.name='Əməkdaş';
  if(m.reply&&team.has(m.reply.id))m.reply.name=team.get(m.reply.id).name;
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
  const profiles=(await c.query(`select to_regclass('${S}team_profiles') t`)).rows[0].t;
  const ownerReaction=await ownerAuthor(c);
  const details=(await c.query(`select r.message_id,r.emoji,
    case when r.actor_key like 'team:%' then ${profiles?"nullif(trim(concat_ws(' ',tp.first_name,tp.last_name)),'')":"null"}
      when r.actor_key='staff:'||oi.user_id then $2::text else coalesce(nullif(p.display_name,''),u.name) end name
    from ${S}support_message_reactions r
    ${profiles?`left join ${S}team_profiles tp on tp.account_id::text=substring(r.actor_key from 6) and r.actor_key like 'team:%'`:''}
    left join ${S}owner_identity oi on oi.id
    left join ${S}"user" u on r.actor_key in ('customer:'||u.id,'staff:'||u.id)
    left join ${S}community_profiles p on p.user_id=u.id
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
 let head=lastTeam;if(t.mode==='agent'&&!head){const last=(await c.query(`select m.id::text,exists(select 1 from ${S}owner_identity o where o.user_id=m.actor_id) owner from ${S}support_messages m where m.thread_id=$1 and m.sender='staff' order by m.seq desc limit 1`,[t.id])).rows[0];
  if(last){const a=(await teamAuthors(c,[last.id])).get(last.id)||(last.owner?await ownerAuthor(c):null);if(a)head={name:a.name,key:a.key,avatar:a.avatar||null};}}
 let operator=null;if(t.mode==='agent'&&head){operator={name:head.name,avatarUrl:head.avatar,...await supportOperator(c,head.key)};}
 if(!v.staff&&t.mode==='agent'&&!operator&&agent)operator={name:agent,avatarUrl:null,online:true};
 const lastCustomerAt=v.staff?null:(await c.query(`select created_at from ${S}support_messages where thread_id=$1 and sender='customer' order by seq desc limit 1`,[t.id])).rows[0]?.created_at??null;
 return {authors,revision,changes,...(me?{me}:{}),thread:{...(!v.staff?{lastCustomerAt}:{}),aiMode:t.mode==='bot'||t.mode==='closed'?'ai':'operator',operator,staffReadSeq:staffRead,customerReadSeq:String(t.customer_read_seq),operatorName:head?.name||agent||null,id:t.id,status:t.status,mode:t.mode,aiAvailable:aiAvailable(),assigned:!!t.assigned_to,userId:t.user_id||null},messages:forward?rows.slice(0,page):rows.slice(0,page).reverse(),more:rows.length>page};
}
function bodyText(value){if(typeof value!=='string'||!value.trim()||value.trim().length>2000)throw fail(400,'1–2000 simvolluq mesaj yazın.');return value.trim();}
async function readAck(c,t,value,actor=null){const n=seq(value);if(actor)await c.query(`insert into ${S}support_staff_reads(thread_id,actor_id,last_seq) values($1,$2,least($3::bigint,coalesce((select max(seq) from ${S}support_messages where thread_id=$1),0))) on conflict(thread_id,actor_id) do update set last_seq=greatest(${S}support_staff_reads.last_seq,excluded.last_seq)`,[t.id,actor,n]);else await c.query(`update ${S}support_threads set customer_read_seq=greatest(customer_read_seq,least($2::bigint,coalesce((select max(seq) from ${S}support_messages where thread_id=$1),0))) where id=$1`,[t.id,n]);await c.query("select pg_notify('mirpanel_support_live',$1)",[JSON.stringify({thread:t.id})]);}
async function extras(c,t,b,uploader){
 if(b.replyTo&&!uuid(b.replyTo)||b.attachmentId&&!uuid(b.attachmentId))throw fail(400,'Mesaj istinadı düzgün deyil.');
 if(b.replyTo&&!(await c.query(`select 1 from ${S}support_messages where id=$1 and thread_id=$2`,[b.replyTo,t.id])).rowCount)throw fail(404,'Bu yazışmada cavablandırılan mesaj tapılmadı.');
 if(b.attachmentId&&!(await c.query(`select 1 from ${S}support_files where id=$1 and thread_id=$2 and uploader=$3 and not exists(select 1 from ${S}support_message_audit where thread_id=$2 and removed_file=$1)`,[b.attachmentId,t.id,uploader])).rowCount)throw fail(404,'İcazəli fayl tapılmadı.');
 return {reply:b.replyTo||null,attachment:b.attachmentId||null};
}
async function media(c,t,action,b,q,uploader){
 if(action==='file'){if(!uuid(q.fileId))throw fail(400,'Fayl seçin.');const f=(await c.query(`select * from ${S}support_files where id=$1 and thread_id=$2 and not exists(select 1 from ${S}support_message_audit where thread_id=$2 and removed_file=$1)`,[q.fileId,t.id])).rows[0];if(!f)throw fail(404,'Fayl tapılmadı.');if(q.raw==='1'){if(!/^image\/(png|jpeg|webp|gif)$/.test(f.mime))throw fail(415,'Bu fayl şəkil deyil.');return {mime:f.mime,rawBytes:f.bytes};}return {name:f.name,mime:f.mime,base64:f.bytes.toString('base64')};}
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
export async function supportCustomer(pool,identity,action,b={},q={}){
 // Owner decision: guests cannot write to live support (message, file, operator hand-off, topic, product request,
 // new thread). Default-deny: only read-only actions stay open; existing guest threads are left as they are.
 if(!identity?.userId&&!['ping','session','thread','file','read'].includes(action))throw Object.assign(fail(401,'Canlı dəstəyə yazmaq üçün hesabınıza daxil olun.'),{code:'SUPPORT_LOGIN_REQUIRED'});
 if(action==='ping'){
  if(!identity?.userId)return {ok:true,tracked:false};
  await ensurePresence(pool);
  await pool.query(`insert into mirpanel_community.support_customer_presence(user_id,seen_at) values($1,clock_timestamp()) on conflict(user_id) do update set seen_at=excluded.seen_at where mirpanel_community.support_customer_presence.seen_at<clock_timestamp()-interval '20 seconds'`,[identity.userId]);
  return {ok:true,tracked:true};
 }
 const faq=action==='send'&&b.faqHandoff!==undefined?await supportFaq(pool):null;
 const normalSend=action==='send'&&b.messageAction===undefined;
 const hours=normalSend?(faq||await supportFaq(pool)):null;
 await ensurePrivateSupport(pool);if(normalSend||action==='start'||action==='product-request'||action==='session'&&aiAvailable())await ensureSupportAi(pool);const c=await pool.connect();try{await c.query('begin');await c.query("set local statement_timeout='8s'");
 const cfg=await config(c),viewer={customer:identity.userId};
 if(action==='session'||action==='start')cfg.aiAvailable=aiAvailable()&&(await readAiSettings(c)).enabled;let result;if(identity.guestHash&&!identity.userId)await c.query('select pg_advisory_xact_lock(hashtextextended($1,927001))',[identity.guestHash]);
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
   if(!t)t=await reopenOrCreate(c,{userId:identity.userId},{welcome:true});
   await c.query('select pg_advisory_xact_lock(92700112)');
   if(Number((await c.query(`select count(*) n from ${S}support_messages where thread_id=$1 and sender='customer' and created_at>clock_timestamp()-interval '1 minute'`,[t.id])).rows[0].n)>=20)throw fail(429,'Çox sürətli yazırsınız. Bir qədər gözləyin.');
   const saved=await message(c,t,'customer','Məhsul sorğusu\nMəhsul: '+name+(note?'\nQeyd: '+note:''),b.clientId,null,hash),id=randomUUID();
   await c.query(`insert into ${S}support_product_requests(id,user_id,client_id,thread_id,message_id,product_name,note,request_hash) values($1,$2,$3,$4,$5,$6,$7,$8)`,[id,identity.userId,b.clientId,t.id,saved.id,name,note,hash]);
   if(t.mode==='bot'){t.mode='waiting';t.status='waiting';}
   await c.query(`update ${S}support_threads set mode=$2,status=$3,updated_at=clock_timestamp() where id=$1`,[t.id,t.mode,t.status]);
   result={...await transcript(c,t,{},viewer),acceptedClientId:b.clientId,productRequestId:id};
  }
 }else if(action==='session'){
  const threads=(await c.query(`select * from ${S}support_threads where (user_id=$1 or (user_id is null and guest_hash=$2)) order by (status<>'closed') desc,updated_at desc limit 30`,[identity.userId,identity.guestHash])).rows;
  const t=q.id?await owned(c,identity,q.id, q.revision!==undefined):threads[0];
  const unread=Number((await c.query(`select count(*) n from ${S}support_messages m join ${S}support_threads t on t.id=m.thread_id where (t.user_id=$1 or (t.user_id is null and t.guest_hash=$2)) and m.sender='staff' and m.seq>t.customer_read_seq`,[identity.userId,identity.guestHash])).rows[0].n);
  const guestUsed=!identity.userId&&identity.guestHash?!!(await c.query(`select 1 from ${S}support_guest_usage where guest_hash=$1 and first_message is not null`,[identity.guestHash])).rowCount:false;
  result={config:cfg,...(t?await transcript(c,t,q,viewer):{thread:null,messages:[]}),threads:threads.map(t=>({id:t.id,status:t.status,createdAt:t.created_at})),unread,authenticated:!!identity.userId,accountId:identity.userId,guestView:guestViewKey(identity),guestLimitReached:guestUsed};
 }else if(action==='start'){
  if(!identity.userId&&!identity.guestHash)throw fail(401,'Dəstək sessiyası alınmadı.');
  await c.query('select pg_advisory_xact_lock(hashtextextended($1,927001))',[identity.userId||identity.guestHash]);
  let t=(await c.query(`select * from ${S}support_threads where status<>'closed' and (user_id=$1 or (user_id is null and guest_hash=$2)) order by updated_at desc limit 1`,[identity.userId,identity.guestHash])).rows[0];
  if(!t)t=await reopenOrCreate(c,{userId:identity.userId,guestHash:identity.guestHash},{welcome:true});
  result={config:cfg,...await transcript(c,t,{},viewer),guestView:guestViewKey(identity)};
 }else{
  const t=await owned(c,identity,b.threadId||q.id,true);
  if(['upload','file'].includes(action))result=await media(c,t,action,b,q,'customer');
  else if(action==='thread')result=await transcript(c,t,q,viewer);
  else if(action==='read'){await readAck(c,t,b.seq);result={ok:true,unread:Number((await c.query(`select count(*) n from ${S}support_messages m join ${S}support_threads t on t.id=m.thread_id where (t.user_id=$1 or (t.user_id is null and t.guest_hash=$2)) and m.sender='staff' and m.seq>t.customer_read_seq`,[identity.userId,identity.guestHash])).rows[0].n)};}
  else if(action==='send'&&b.messageAction!==undefined){await requireAllowed(c,identity.userId);result=await messageAction(c,t,b,viewer);}
  else if(action==='send'){
   if(!uuid(b.clientId))throw fail(400,'Mesaj açarı düzgün deyil.');
   const topic=b.topic?cfg.topics.find(x=>x.id===b.topic):null;if(b.topic&&!topic)throw fail(400,'Mövzu seçimi düzgün deyil.');
   const orderEvent=b.orderEventId??null;
   if(orderEvent!==null&&(typeof orderEvent!=='string'||orderEvent.length>48||!identity.userId||b.replyTo||b.topic||b.handoff))
    throw fail(400,'Bildiriş istinadı düzgün deyil.');
   const extra=await extras(c,t,b,'customer');
   const text=faq?faqEscalation(faq,b.faqHandoff):b.handoff===true?'Canlı əməkdaşa qoşulmaq istəyirəm.':topic?topic.label:bodyText(b.body|| (extra.attachment?'Fayl':'')),hash=createHash('sha256').update(JSON.stringify([text,b.topic||'',!!faq||b.handoff===true,...(extra.reply||extra.attachment?[extra.reply,extra.attachment]:[]),...(orderEvent?[orderEvent]:[])])).digest('hex');
   const old=(await c.query(`select request_hash from ${S}support_messages where thread_id=$1 and client_id=$2 and sender='customer'`,[t.id,b.clientId])).rows[0];
   if(old){if(old.request_hash!==hash)throw fail(409,'Bu mesaj açarı artıq istifadə olunub.');result={...await transcript(c,t,{},viewer),replayed:true};}
   else{
    if(t.status==='closed'){
     await resetAi(c,t);
    }
    if(!identity.userId&&!b.topic&&b.handoff!==true){await c.query('select pg_advisory_xact_lock(hashtextextended($1,927001))',[identity.guestHash]);await c.query(`insert into ${S}support_guest_usage(guest_hash) values($1) on conflict do nothing`,[identity.guestHash]);const g=(await c.query(`select first_message,user_id from ${S}support_guest_usage where guest_hash=$1 for update`,[identity.guestHash])).rows[0];if(g.first_message||g.user_id)throw fail(403,'Yazışmaya davam etmək üçün daxil olun və ya qeydiyyatdan keçin');await c.query(`update ${S}support_guest_usage set first_message=$2 where guest_hash=$1`,[identity.guestHash,b.clientId]);}
    // Sequence cursors must not pass a lower customer seq that is still
    // uncommitted in another thread. Serialize customer event creation until
    // commit; staff/bot messages are not notification events.
    await c.query('select pg_advisory_xact_lock(92700112)');
    if(Number((await c.query(`select count(*) n from ${S}support_messages where thread_id=$1 and sender='customer' and created_at>clock_timestamp()-interval '1 minute'`,[t.id])).rows[0].n)>=20)throw fail(429,'Çox sürətli yazırsınız. Bir qədər gözləyin.');
    const event=orderEvent?await resolveOrderChatReply(c,identity.userId,orderEvent):null;
    if(orderEvent&&!event)throw fail(404,'Sifariş bildirişi tapılmadı.');
    const saved=await message(c,t,'customer',text,b.clientId,null,hash,extra.reply,extra.attachment);
    if(event)await c.query(`update ${S}support_messages set order_chat_reply=$2 where id=$1`,
     [saved.id,{id:event.id,kind:event.kind,orderCode:event.orderCode,body:orderNoticeQuote(event)}]);
    if(t.mode==='bot'){
     const enabled=aiAvailable()&&(await readAiSettings(c)).enabled;
     if(faq||b.handoff===true||!enabled)await handOffAi(c,t,hours,enabled,(faq||b.handoff===true)?HANDOFF_NOTICE:null);
     else await c.query(`insert into ${S}support_ai_runs(message_id,thread_id,generation) values($1,$2,$3) on conflict do nothing`,
      [saved.id,t.id,t.ai_generation]);
    }
    // Once assigned, neither topic clicks nor free text invoke the bot.
    await c.query(`update ${S}support_threads set mode=$2,status=$3,used_topics=$4,updated_at=clock_timestamp() where id=$1`,[t.id,t.mode,t.status,t.used_topics]);result=await transcript(c,t,{},viewer);
   }
   result.acceptedClientId=b.clientId;
  }else throw fail(404,'Əməliyyat tapılmadı.');
 }
 await c.query('commit');return result;
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}

async function aiTransaction(pool,work){
 const c=await pool.connect();try{await c.query('begin');const result=await work(c);await c.query('commit');return result;}
 catch(error){await c.query('rollback');throw error;}finally{c.release();}
}
async function resetAi(c,t){
 Object.assign(t,(await c.query(`update ${S}support_threads set status='new',mode='bot',assigned_to=null,
  ai_wait_until=null,ai_generation=ai_generation+1,updated_at=clock_timestamp() where id=$1 returning *`,[t.id])).rows[0]);
 await c.query("select pg_notify('mirpanel_support_live',$1)",[JSON.stringify({thread:t.id})]);
 return t;
}
async function handOffAi(c,t,hours,enabled,notice=HANDOFF_NOTICE){
 Object.assign(t,(await c.query(`update ${S}support_threads set status='waiting',mode='waiting',assigned_to=null,
  ai_wait_until=case when $2 then clock_timestamp()+interval '15 minutes' else null end,
  ai_generation=ai_generation+1,updated_at=clock_timestamp() where id=$1 returning *`,[t.id,enabled])).rows[0]);
 if(notice)await message(c,t,'bot',notice+(outsideSupportHours(hours)?' Operatorlarımız saat '+hours.start+'-da cavab verəcək.':''));
 else await c.query("select pg_notify('mirpanel_support_live',$1)",[JSON.stringify({thread:t.id})]);
}
async function resumeTimedOutAi(pool){
 await aiTransaction(pool,async c=>{
  const {rows}=await c.query(`select * from ${S}support_threads where ai_wait_until<=clock_timestamp()
   and mode in ('waiting','agent') and status<>'closed' order by ai_wait_until limit 20 for update skip locked`);
  for(const t of rows){await resetAi(c,t);await message(c,t,'bot',BUSY_NOTICE);}
 });
}
async function claimAiJob(pool){
 return aiTransaction(pool,async c=>{
  // Claim under the same thread lock used by customer and operator writes.
  const job=(await c.query(`select r.*,t.mode,t.status,t.ai_generation,
   (r.claimed_at is not null) expired
   from ${S}support_ai_runs r join ${S}support_threads t on t.id=r.thread_id
   where r.finished_at is null and (r.claimed_at is null or r.claimed_at<clock_timestamp()-interval '20 seconds')
   and not exists(select 1 from ${S}support_ai_runs earlier where earlier.thread_id=r.thread_id
    and earlier.finished_at is null and (earlier.queued_at,earlier.message_id)<(r.queued_at,r.message_id))
   order by r.queued_at,r.message_id limit 1 for update of t,r skip locked`)).rows[0];
  if(!job)return null;
  if(job.mode!=='bot'||job.status==='closed'||job.generation!==job.ai_generation){
   await c.query(`update ${S}support_ai_runs set finished_at=clock_timestamp(),outcome='superseded' where message_id=$1`,[job.message_id]);
   return {skip:true};
  }
  const rate=(await c.query(`select count(*)::int n from ${S}support_ai_runs
   where thread_id=$1 and claimed_at>clock_timestamp()-interval '1 minute'`,[job.thread_id])).rows[0].n;
  if(rate>=6){
   await c.query(`update ${S}support_ai_runs set finished_at=clock_timestamp(),outcome='rate-limited' where message_id=$1`,[job.message_id]);
   return {skip:true};
  }
  await c.query(`update ${S}support_ai_runs set claimed_at=clock_timestamp() where message_id=$1`,[job.message_id]);
  return job;
 });
}
async function completeAiJob(pool,job,settings,hours,ask){
 if(job.skip)return;
 let reply=null,outcome='answered';
 if(!aiAvailable()||!settings.enabled)outcome='disabled';
 else if(job.expired)outcome='failure';
 else try{
  const context=await prepareAiContext(pool,job.thread_id,job.message_id,settings,{start:hours.start,end:hours.end,timeZone:'Asia/Baku'},job.generation);
  if(context.skip)outcome='superseded';
  else if(context.handoff)outcome='handoff';
  else{reply=await ask(context);if(reply.handoff)outcome='handoff';}
 }catch{outcome='failure';}
 await aiTransaction(pool,async c=>{
  const t=(await c.query(`select * from ${S}support_threads where id=$1 for update`,[job.thread_id])).rows[0];
  const run=(await c.query(`select finished_at from ${S}support_ai_runs where message_id=$1 for update`,[job.message_id])).rows[0];
  if(!run||run.finished_at)return;
  if(t?.mode!=='bot'||t.status==='closed'||t.ai_generation!==job.generation)outcome='superseded';
  else if(!(await readAiSettings(c)).enabled)outcome='disabled';
  if(outcome==='answered')await message(c,t,'bot',bodyText(reply.text),job.message_id);
  else if(['handoff','disabled','failure'].includes(outcome))await handOffAi(c,t,hours,outcome!=='disabled',outcome==='failure'?FAILURE_NOTICE:outcome==='handoff'?HANDOFF_NOTICE:null);
  await c.query(`update ${S}support_ai_runs set finished_at=clock_timestamp(),outcome=$2,input_tokens=$3,output_tokens=$4 where message_id=$1`,
   [job.message_id,outcome,reply?.usage?.input||0,reply?.usage?.output||0]);
 });
}

export async function supportAiTick(pool,{ask=askCustomerAi}={}){
 await ensurePrivateSupport(pool);await ensureSupportAi(pool);
 const settings=await readAiSettings(pool),hours=await supportFaq(pool);
 if(aiAvailable()&&settings.enabled)await resumeTimedOutAi(pool);
 const jobs=[];
 for(let i=0;i<8;i++){
  const job=await claimAiJob(pool);
  if(!job)break;
  if(!job.skip)jobs.push(job);
 }
 await Promise.all(jobs.map(job=>completeAiJob(pool,job,settings,hours,ask)));
}

async function permission(c,actor){if(!actor)throw fail(401,'Əməkdaş hesabı ilə daxil olun.');const user=(await c.query(`select id,email,"emailVerified" from ${S}"user" where id=$1`,[actor])).rows[0];if(await isOwner(c,user))return {owner:true};const r=(await c.query(`select active,support,coalesce((to_jsonb(s)->>'credentials')::boolean,false) credentials,to_jsonb(s)->'workspace' workspace from ${S}customer_read_staff s where user_id=$1 for share`,[actor])).rows[0];if(!r?.active||!r.support||r.workspace&&!user?.emailVerified)throw fail(403,'Canlı dəstək icazəniz yoxdur və ya ləğv edilib.');return {owner:false,scoped:!!r.workspace,orders:!r.workspace||r.workspace.orders===true,credentials:!r.workspace&&!!r.credentials};}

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
 const rows=(await c.query(`select m.sender,m.body,m.created_at,f.id file_id,f.mime from ${S}support_messages m left join ${S}support_files f on f.id=m.attachment_id and f.thread_id=m.thread_id where m.thread_id=$1 and m.sender in('customer','staff','bot') order by m.seq desc limit 15`,[t.id])).rows.reverse();
 return {images:[],messages:rows.map(r=>({sender:r.sender,body:safeChatText(r.body).slice(0,500),at:r.created_at,image:!!(r.file_id&&ASSIST_IMAGES.has(r.mime))}))};
}
export async function askAssistant({messages,images=[],question,image}){
 const lines=messages.map(m=>(m.sender==='customer'?'Müştəri':m.sender==='staff'?'Əməkdaş':'Bot')+': '+(m.body||'')+(m.image?' [şəkil]':'')).join('\n');
 const content=[...images.map(x=>({type:'image',source:{type:'base64',media_type:x.mime,data:x.base64}})),
  ...(image?[{type:'image',source:{type:'base64',media_type:image.mime,data:image.base64}}]:[]),
  {type:'text',text:'Yazışma (son 15 mesaj, köhnədən yeniyə'+(images.length?'; birinci şəkil yazışmanın son şəklidir':'')+(image?'; sonuncu şəkil əməkdaşın əlavə etdiyidir':'')+'):\n<conversation>\n'+lines+'\n</conversation>\n\nƏməkdaşın sualı: '+(question||'Bu yazışmaya necə cavab verim?')+'\n\nCavabı JSON kimi ver: reason — Səbəb (1-2 cümlə, əməkdaş üçün, Azərbaycan dilində), reply — Müştəriyə cavab (ən çox 3 qısa cümlə).'}];
 const raw=await claudeText({model:ASSIST_MODEL,system:ASSIST_SYSTEM,maxTokens:400,effort:'low',thinking:{type:'between_tools'},timeout:60000,
  format:{type:'json_schema',schema:{type:'object',properties:{reason:{type:'string'},reply:{type:'string'}},required:['reason','reply'],additionalProperties:false}},
  messages:[{role:'user',content}]});
 try{const d=JSON.parse(raw);return {reason:String(d.reason||'').trim(),reply:String(d.reply||'').trim()};}catch{return {reason:'',reply:raw};}
}
const assistLimit=rateLimiter(10,60000);
function assistImage(b,key='image'){
 if(b[key]==null)return null;const m=String(b[key]?.mime||''),data=String(b[key]?.base64||'');
 if(!ASSIST_IMAGES.has(m)||!/^[A-Za-z0-9+/=]+$/.test(data))throw fail(400,'Yalnız JPG və ya PNG şəkil əlavə edin.');
 const bytes=Buffer.from(data,'base64');if(!bytes.length||bytes.length>3*1024*1024)throw fail(413,'Şəkil ən çox 3 MB ola bilər.');
 const png=bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4e&&bytes[3]===0x47,jpg=bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff;
 if(m==='image/png'&&!png||m==='image/jpeg'&&!jpg)throw fail(400,'Şəkil faylı düzgün deyil.');return {mime:m,base64:data};
}
// Permission first (same thread rules as reading the conversation), then key, then the per-member limit.
export async function supportAssist(pool,actor,b={},{rateKey=null,ask=askAssistant}={}){
 const question=typeof b.question==='string'?b.question.trim().slice(0,2000):'',image=assistImage(b),chatImage=assistImage(b,'chatImage');
 const ctx=await supportStaff(pool,actor,'assist-context',{threadId:b.threadId});
 await ensureSupportAi(pool);
 if(!aiAvailable()||!(await readAiSettings(pool)).enabled)throw fail(503,'AI hazırda əlçatan deyil.');
 if(!assistLimit(String(rateKey||actor)))throw fail(429,'Bir dəqiqədə ən çox 10 AI sorğusu. Bir az gözləyin.');
 let out;try{out=await ask({...ctx,images:chatImage?[chatImage]:[],question:safeChatText(question),image});}catch(e){throw fail(e.code==='AI_UNAVAILABLE'?503:502,e.code==='AI_UNAVAILABLE'?'AI hazırda əlçatan deyil.':'AI cavabı alınmadı. Yenidən cəhd edin.');}
 return {ok:true,reason:out.reason,reply:out.reply,sent:false};
}
const pendingSupportLists=new WeakMap();
export function supportStaff(pool,actor,action,b={},q={},options={}){
 if(action!=='list'&&action!=='summary')return readSupportStaff(pool,actor,action,b,q,options);
 let pending=pendingSupportLists.get(pool);
 if(!pending){pending=new Map();pendingSupportLists.set(pool,pending);}
 const key=JSON.stringify([actor,action,options.teamId??null,!!options.adminTimeline,q.status,q.filter,q.page,q.search,q.after]);
 if(pending.has(key))return pending.get(key);
 const read=readSupportStaff(pool,actor,action,b,q,options).finally(()=>pending.delete(key));
 pending.set(key,read);return read;
}
async function readSupportStaff(pool,actor,action,b={},q={}, {adminTimeline=false,teamId=null}={}){
 await ensurePrivateSupport(pool);if(['send','claim','close','return-ai','transfer','redirect-owner'].includes(action))await ensureSupportAi(pool);const c=await pool.connect();try{await c.query('begin');await c.query("set local statement_timeout='8s'");const role=await permission(c,actor),viewer={staff:actor,teamId,owner:role.owner&&!teamId};let result;
 if(action==='events'){result={ok:true};}
 else if(action==='count'){
  result=(await c.query(`select count(*)::int unanswered from ${S}support_threads t
    where t.status<>'closed' and ($2::boolean or t.assigned_to is null or t.assigned_to=$1)
    and (select max(seq) from ${S}support_messages where thread_id=t.id and sender='customer')>
    coalesce((select max(seq) from ${S}support_messages where thread_id=t.id and sender='staff'),0)`,[actor,role.owner])).rows[0];
 }
 else if(action==='summary'||action==='list'){
  const status=q.status||'all',filter=q.filter||'all',page=Number(q.page||1);if(!['all','buyers','unanswered','unread','redirected','newcustomers','ordered'].includes(filter))throw fail(400,'Filtr düzgün deyil.');const rawSearch=typeof q.search==='string'?q.search.trim().slice(0,80):'';const search=rawSearch?'%'+rawSearch.replace(/[\\%_]/g,'\\$&')+'%':'';const size=search?50:20;if(!['all','new','waiting','in_progress','closed'].includes(status)||!Number.isSafeInteger(page)||page<1||page>10000)throw fail(400,'Filtr düzgün deyil.');
  const visibility='($1::boolean or t.assigned_to is null or t.assigned_to=$2)';
  const redirected=`(t.status<>'closed' and exists(select 1 from ${S}support_actions h where h.thread_id=t.id and h.kind='redirect-owner' and h.target_id=t.assigned_to))`;
  const unread=`(select count(*) from ${S}support_messages m where m.thread_id=t.id and m.sender='customer' and m.seq>coalesce(r.last_seq,0))`;
  const identity="case when t.user_id is not null then 'user:'||t.user_id else 'guest:'||t.guest_hash end";
  const notifySender="(m.sender='customer' or ($1::boolean and m.sender='system' and m.body=$3 and t.assigned_to=$2))";
  const summary=(await c.query(`select count(distinct ${identity}) filter(where ${unread}>0)::text unread,coalesce(max((select max(seq) from ${S}support_messages m where m.thread_id=t.id and ${notifySender})),0)::text event_seq from ${S}support_threads t left join ${S}support_staff_reads r on r.thread_id=t.id and r.actor_id=$2 where ${visibility}`,[role.owner,actor,ownerRedirectNotice])).rows[0];
  result={...summary,actor,owner:role.owner};
  if(action==='summary'&&q.after!==undefined){
   const events=(await c.query(`select m.id,m.seq::text,m.thread_id,left(m.body,160) body,m.created_at,coalesce(u.name,'Qonaq · '||left(t.id::text,8)) customer from ${S}support_messages m join ${S}support_threads t on t.id=m.thread_id left join ${S}"user" u on u.id=t.user_id where ${notifySender} and m.deleted_at is null and m.seq>$4::bigint and ${visibility} order by m.seq asc limit 101`,[role.owner,actor,ownerRedirectNotice,seq(q.after)])).rows;
   result.events=events.slice(0,100);result.moreEvents=events.length>100;
  }
  if(action==='list'){
   const matched=await c.query(`
    with matching as materialized (
     select t.*,${identity} customer_identity,coalesce(nullif(trim(concat_ws(' ',p.first_name,p.last_name)),''),nullif(p.display_name,''),u.name,'Qonaq · '||left(t.id::text,8)) customer,
      case when p.blocked=false then p.avatar_path end avatar_path,coalesce(a.name,'—') assignee,${unread}::int unread,
      last_customer.seq customer_seq,${redirected} redirected,notice.body notice_body,notice.created_at notice_at,(notice.seq<=t.customer_read_seq) notice_read,case when ${visibility} then case when $7 then latest.body else last_customer.body end end last_message,
      coalesce(latest.created_at,newest.created_at) last_message_at,case when $7 then newest.sender end last_sender,(newest.sender='staff' and newest.seq<=t.customer_read_seq) last_read,
      (not $6::boolean or t.status<>'closed') and coalesce(last_staff.seq,0)<last_customer.seq unanswered,
      ($8='' or coalesce(nullif(trim(concat_ws(' ',p.first_name,p.last_name)),''),nullif(p.display_name,''),u.name,'') ilike $8 or u.email ilike $8
       or exists(select 1 from ${S}community_order_owners so join public.payment_orders sorder on sorder.id=so.order_id where so.user_id=t.user_id and sorder.order_code ilike $8)) searched,
      exists(select 1 from ${S}community_order_owners l join public.payment_orders o on o.id=l.order_id where l.user_id=t.user_id and o.status not in ('rejected','expired','cancelled','canceled')
       and (o.status in ('approved','completed') or o.payment_confirmed=true) and coalesce(o.checkout_snapshot->'epointPayment'->>'state','')<>'awaiting_payment') buyer
     from ${S}support_threads t left join ${S}"user" u on u.id=t.user_id left join ${S}community_profiles p on p.user_id=u.id
     left join ${S}"user" a on a.id=t.assigned_to left join ${S}support_staff_reads r on r.thread_id=t.id and r.actor_id=$2
     join lateral(select seq,left(body,240) body from ${S}support_messages where thread_id=t.id and sender='customer' order by seq desc limit 1) last_customer on true
     left join lateral(select created_at,left(body,240) body from ${S}support_messages where thread_id=t.id and $7 order by seq desc limit 1) latest on true
     left join lateral(select created_at,sender,seq from ${S}support_messages where thread_id=t.id order by seq desc limit 1) newest on true
     left join lateral(select seq from ${S}support_messages where thread_id=t.id and sender='staff' order by seq desc limit 1) last_staff on true
     left join lateral(select seq,left(split_part(body,E'\n',1),160) body,created_at from ${S}support_messages where thread_id=t.id and sender in('bot','system') and body ~ '^(🔔 *)?(Sifariş|Ödəniş|Sifarişiniz)' order by seq desc limit 1) notice on true
     where (${visibility} or $6::boolean or ${redirected})
      and (t.user_id is null or not exists(select 1 from ${S}support_threads newer where newer.user_id=t.user_id and (newer.updated_at,newer.id)>(t.updated_at,t.id)))
    ), paged as(select id,status,mode,user_id,assigned_to,updated_at,customer,avatar_path,assignee,unread,last_message,last_message_at,last_sender,last_read,notice_body,notice_at,notice_read,redirected from matching
     where ($3='all' or status=$3) and searched and ($5='all' or ($5 in ('buyers','ordered') and buyer) or ($5='newcustomers' and not buyer) or ($5='unread' and unread>0) or ($5='redirected' and redirected) or ($5='unanswered' and unanswered))
     order by last_message_at desc nulls last,updated_at desc,id limit $9 offset $4)
    select (select jsonb_agg(paged) from paged) threads,
     jsonb_build_object('all',count(distinct customer_identity),'buyers',count(distinct customer_identity) filter(where buyer),'unanswered',count(distinct customer_identity) filter(where unanswered),'unread',count(distinct customer_identity) filter(where unread>0),'redirected',count(distinct customer_identity) filter(where redirected),'newcustomers',count(distinct customer_identity) filter(where not buyer),'ordered',count(distinct customer_identity) filter(where buyer)) counts from matching where ($3='all' or status=$3) and searched
   `,[role.owner,actor,status,(page-1)*size,filter,!!role.scoped,adminTimeline&&role.owner,search,size+1]);
   const threads=(matched.rows[0].threads||[]).map(({avatar_path,...thread})=>{
    if(!role.owner&&thread.assigned_to&&thread.assigned_to!==actor){
     return {id:thread.id,status:thread.status,assigned_to:thread.assigned_to,assignee:thread.assignee,
      updated_at:thread.updated_at,redirected:thread.redirected,customer:'Yazışma · '+thread.id.slice(0,8)};
    }
    if(adminTimeline&&role.owner){
     const listAvatarUrl=thread.user_id&&/^[a-f0-9-]{36}\.webp$/.test(avatar_path||'')
      ? '/api/admin/community/support/avatar?id='+thread.id : null;
     return {...thread,listAvatarUrl};
    }
    return {...thread,avatarUrl:avatar_path?avatarSource({avatar_path}):null};
   });
   const agents=(await c.query(`select u.id,u.name from ${S}"user" u where u.id in(select user_id from ${S}owner_identity where id union select user_id from ${S}customer_read_staff where active and support) order by u.name,u.id`)).rows;
   result={...result,threads:threads.slice(0,size),more:threads.length>size,agents,counts:matched.rows[0].counts};
  }
 }else if(action==='config'){
  if(b.topics){if(!role.owner)throw fail(403,'Bot cavablarını yalnız sahib dəyişə bilər.');const cfg=await config(c);if(b.version!==cfg.version)throw fail(409,'Cavablar dəyişib. Son versiyanı yükləyin.');if(!Array.isArray(b.topics)||b.topics.length!==SUPPORT_TOPICS.length||new Set(b.topics.map(x=>x.id)).size!==SUPPORT_TOPICS.length)throw fail(400,'Bütün mövzuları saxlayın.');const topics=SUPPORT_TOPICS.map(base=>{const x=b.topics.find(x=>x.id===base.id);return {...base,answer:bodyText(x?.answer)};});await c.query(`update ${S}support_bot_config set topics=$1,version=version+1,updated_by=$2,updated_at=clock_timestamp() where id`,[JSON.stringify(topics),actor]);}
  result=await config(c);
 }else{
  if(!uuid(b.threadId||q.id))throw fail(400,'Yazışma seçin.');const t=(await c.query(`select * from ${S}support_threads where id=$1 for update`,[b.threadId||q.id])).rows[0];if(action==='redirect-owner'&&t?.assigned_to!==actor&&(await c.query(`select 1 from ${S}support_actions where id=$1 and thread_id=$2 and actor_id=$3 and kind='redirect-owner'`,[uuid(b.requestId)?b.requestId:null,t?.id,actor])).rowCount){await c.query('commit');return {ok:true};}
  if(!t||!role.owner&&t.assigned_to&&t.assigned_to!==actor)throw fail(404,'İcazəli yazışma tapılmadı.');
  if(['upload','file'].includes(action)){if(action==='upload'&&(t.status==='closed'||t.assigned_to!==actor))throw fail(409,'Əvvəl yazışmanı üzərinizə götürün.');result=await media(c,t,action,b,q,actor);}
  else if(action==='thread'){const profile=t.user_id?(await c.query(`select coalesce(nullif(trim(concat_ws(' ',p.first_name,p.last_name)),''),nullif(p.display_name,''),u.name) name,case when p.blocked=false then p.avatar_path end avatar_path from ${S}"user" u left join ${S}community_profiles p on p.user_id=u.id where u.id=$1`,[t.user_id])).rows[0]:null;
   result={...await transcript(c,t,q,viewer),...(adminTimeline&&role.owner&&t.user_id?{orderEvents:await adminOrderChatTimeline(c,t.user_id)}:{}),customerId:t.user_id,canViewOrders:!!t.user_id&&(role.owner||role.orders),canViewOrderDetails:role.owner||role.credentials,assistAvailable:aiAvailable(),canReply:t.status!=='closed'&&(!t.assigned_to||t.assigned_to===actor),needsClaim:!t.assigned_to,previousThreads:t.user_id?(await c.query(`select id,created_at from ${S}support_threads where user_id=$1 and id<>$2 and created_at<$3 order by created_at desc limit 20`,[t.user_id,t.id,t.created_at])).rows:[],customerName:profile?.name||'Qonaq · '+t.id.slice(0,8),customerAvatarUrl:profile?.avatar_path?avatarSource({avatar_path:profile.avatar_path}):null};}
  else if(action==='orders'){if(!role.owner&&!role.orders)throw fail(403,'Sifariş icazəsi bağlıdır.');if(!t.user_id)throw fail(403,'Qonaq müraciətində sifariş sahibi təsdiqlənməyib. Müştəri öz hesabına daxil olmalıdır.');const page=Number(q.page||1);if(!Number.isSafeInteger(page)||page<1||page>10000)throw fail(400,'Səhifə düzgün deyil.');
   const orders=(await c.query(`select o.id,o.order_code,o.product_id,o.product_title,o.plan_name,o.amount,o.currency,o.status,o.created_at,o.checkout_snapshot,o.quantity,o.payment_confirmed,to_jsonb(o)->>'completed_at' completed_at,to_jsonb(o)->'fulfillment_cancellation' fulfillment_cancellation from public.payment_orders o join ${S}community_order_owners l on l.order_id=o.id where l.user_id=$1 order by o.created_at desc,o.id desc limit 21 offset $2`,[t.user_id,(page-1)*20])).rows;
   const records=await deliveryRecords(c,orders.slice(0,20).map(x=>x.id));result={readOnly:true,canViewDetails:role.owner||role.credentials,page,more:orders.length>20,orders:orders.slice(0,20).map(o=>({...adminOrderSummary(o,records.filter(r=>r.order_id===o.id)),items:adminOrderSummary(o).items.map((x,i)=>({...x,image:deliveryLines(o)[i]?.image||''})),canViewDetails:role.owner||!!role.credentials&&paid(o),paymentConfirmed:paid(o),paymentLabel:paid(o)?'Ödəniş təsdiqlənib':'Ödəniş təsdiqlənməyib'}))};}
  else if(action==='read'){await readAck(c,t,b.seq,actor);result={ok:true};}
  else if(action==='assist-context'){result=await assistContext(c,t);}
  else if(action==='send'&&b.messageAction!==undefined){result=await messageAction(c,t,b,viewer);}
  else if(action==='send'){
   if(!uuid(b.clientId))throw fail(400,'Mesaj açarı düzgün deyil.');const extra=await extras(c,t,b,actor),text=bodyText(b.body||(extra.attachment?'Fayl':''));const old=(await c.query(`select actor_id,body,reply_to,attachment_id from ${S}support_messages where thread_id=$1 and client_id=$2 and sender='staff'`,[t.id,b.clientId])).rows[0];
   if(old){if(old.actor_id!==actor||old.body!==text||old.reply_to!==extra.reply||old.attachment_id!==extra.attachment)throw fail(409,'Mesaj açarı artıq istifadə olunub.');}
   else{if(t.status==='closed'||t.assigned_to!==actor)throw fail(409,'Əvvəl yazışmanı üzərinizə götürün.');t.mode='agent';await message(c,t,'staff',text,b.clientId,actor,null,extra.reply,extra.attachment,teamId||(role.owner?'owner':null));await c.query(`update ${S}support_threads set mode='agent',ai_wait_until=null,ai_generation=ai_generation+1,updated_at=clock_timestamp() where id=$1`,[t.id]);}result=await transcript(c,t,{},viewer);result.acceptedClientId=b.clientId;
  }else if(action==='return-ai'){
   if(!role.owner&&t.assigned_to!==actor)throw fail(403,'Bu yazışmanın icraçısı deyilsiniz.');
   if(!aiAvailable()||!(await readAiSettings(c)).enabled)throw fail(409,'MirPanel AI hazırda söndürülüb.');
   if(t.mode!=='bot'||t.status==='closed')await resetAi(c,t);
   result=await transcript(c,t,{},viewer);
  }else if(['claim','transfer','redirect-owner','close'].includes(action)){
   if(!uuid(b.requestId))throw fail(400,'Əməliyyat açarı tələb olunur.');const old=(await c.query(`select * from ${S}support_actions where id=$1`,[b.requestId])).rows[0];
   if(old){if(old.actor_id!==actor||old.thread_id!==t.id||old.kind!==action||(action!=='redirect-owner'&&(old.target_id||null)!==(b.targetId||null)))throw fail(409,'Əməliyyat açarı artıq istifadə olunub.');}
   else{
    if(t.status==='closed')throw fail(409,'Yazışma artıq bağlanıb.');
    if(action==='claim'){if(t.assigned_to&&t.assigned_to!==actor)throw fail(409,'Yazışmanı başqa əməkdaş götürüb.');if(t.assigned_to!==actor)await message(c,t,'system','Əməkdaş yazışmaya qoşuldu.');t.assigned_to=actor;t.status='in_progress';t.mode='agent';}
    else if(action==='redirect-owner'){
     const target=(await c.query(`select user_id from ${S}owner_identity where id`)).rows[0]?.user_id;
     if(!target)throw fail(409,'Admin hesabı təyin edilməyib.');
     if(t.assigned_to===target&&(await c.query(`select 1 from ${S}support_actions where thread_id=$1 and kind='redirect-owner' and target_id=$2 limit 1`,[t.id,target])).rowCount){await c.query('commit');return {ok:true};}
     await c.query('select pg_advisory_xact_lock(92700112)');
     await message(c,t,'system',ownerRedirectNotice);t.assigned_to=target;t.status='in_progress';t.mode='agent';
    }
    else{if(!role.owner&&t.assigned_to!==actor)throw fail(403,'Bu yazışmanın icraçısı deyilsiniz.');if(action==='close'){t.status='closed';t.mode='closed';await message(c,t,'system','Yazışma bağlandı. Yeni sualınız varsa yeni müraciət aça bilərsiniz.');}else{if(role.scoped&&!role.owner)throw fail(403,'Söhbəti yalnız sahib ötürə bilər.');await permission(c,b.targetId);t.assigned_to=b.targetId;t.mode='agent';t.status='in_progress';await message(c,t,'system','Yazışma digər əməkdaşa ötürüldü.');}}
    await c.query(`update ${S}support_threads set assigned_to=$2,status=$3,mode=$4,ai_generation=ai_generation+1,ai_wait_until=case when $3='closed' then null when mode='bot' and $5 then clock_timestamp()+interval '15 minutes' else ai_wait_until end,updated_at=clock_timestamp() where id=$1`,[t.id,t.assigned_to,t.status,t.mode,aiAvailable()]);await c.query(`insert into ${S}support_actions(id,thread_id,actor_id,kind,target_id) values($1,$2,$3,$4,$5)`,[b.requestId,t.id,actor,action,action==='redirect-owner'?t.assigned_to:b.targetId||null]);
   }result=await transcript(c,t,{},viewer);
  }else throw fail(404,'Əməliyyat tapılmadı.');
 }
 if(action==='thread'&&result?.thread?.userId)result.customerPresence=await supportPresence(c,result.thread.userId);
 await c.query('commit');return result;
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}
// Keep the existing staff credential permission under a share lock through the
// read and its audit. The customer is always resolved from the authorized thread.
export async function supportOrderDetail(pool,actor,threadId,orderId,security){
 if(!uuid(orderId)||!uuid(threadId))throw fail(400,'Yazışma və sifariş seçin.');await ensurePrivateSupport(pool);const c=await pool.connect();try{await c.query('begin');await c.query("set local statement_timeout='10s'");const role=await permission(c,actor);const t=(await c.query(`select user_id,assigned_to from ${S}support_threads where id=$1 for share`,[threadId])).rows[0];if(!t||!role.owner&&t.assigned_to&&t.assigned_to!==actor)throw fail(404,'İcazəli yazışma tapılmadı.');if(!role.owner&&!role.credentials)throw fail(403,'Sifarişin məxfi detallarına baxmaq icazəniz yoxdur.');if(!t.user_id)throw fail(403,'Qonağın sifariş sahibi təsdiqlənməyib.');const data=await adminCustomerOrder(pool,security,t.user_id,orderId,{client:c,limitedCredentials:!role.owner});if(!role.owner)await c.query(`insert into ${S}community_audit(actor_id,action,target_id,reason,details) values($1,'staff-credentials',$2,'Məhsul hesabına baxış',$3)`,[actor,t.user_id,{orderId,threadId}]);await c.query('commit');return data;}catch(e){await c.query('rollback');throw e;}finally{c.release();}
}

// Order notice in the customer's live support chat (team "Problem bildir"). A bot message, never a staff identity.
// One conversation per customer: when the customer's open thread is gone, reopen their newest closed
// thread (same user_id, or for a guest the same guest_hash with no user) instead of inserting a new one.
// Insert only when the customer has no thread at all. Caller holds the identity advisory lock.
async function reopenOrCreate(c,{userId=null,guestHash=null}){
 const old=userId
  ?(await c.query(`select id from ${S}support_threads where user_id=$1 and status='closed' order by updated_at desc,created_at desc limit 1 for update`,[userId])).rows[0]
  :guestHash?(await c.query(`select id from ${S}support_threads where user_id is null and guest_hash=$1 and status='closed' order by updated_at desc,created_at desc limit 1 for update`,[guestHash])).rows[0]:null;
 if(old)return resetAi(c,old);
 const t=(await c.query(`insert into ${S}support_threads(id,user_id,guest_hash) values($1,$2,$3) returning *`,[randomUUID(),userId,userId?null:guestHash])).rows[0];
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
