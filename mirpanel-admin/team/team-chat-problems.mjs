import {safeTeamTranslation} from './team-chat.mjs';
import {ensureSchema} from '../community/schema-setup.mjs';
import {readDeliveredAccounts} from '../admin-delivered-accounts.mjs';
import {chatDenied,dmRoom,resolveChatRoom} from './team-chat-rooms.mjs';
import {withDatabaseTransaction} from '../database-pool.mjs';

const S='mirpanel_community.';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const missing=()=>Object.assign(Error('Problem kartı tapılmadı.'),{status:404});
const schema=`create table if not exists ${S}team_chat_problem_state(
 report_id uuid primary key, state text not null check(state in ('viewing','resolved')),actor_id text not null,updated_at timestamptz not null);
create table if not exists ${S}team_chat_problem_shares(
 report_id uuid not null,room_id text not null,seller_id uuid not null,created_at timestamptz not null default clock_timestamp(),primary key(report_id,room_id));
create table if not exists ${S}team_chat_problem_replies(
 id uuid primary key default gen_random_uuid(),report_id uuid not null,author_id text not null,room_id text not null,body text not null,created_at timestamptz not null default clock_timestamp());
create index if not exists team_chat_problem_replies_report on ${S}team_chat_problem_replies(report_id,created_at);
revoke all on ${S}team_chat_problem_state,${S}team_chat_problem_shares,${S}team_chat_problem_replies from public;`;
const reports=`from ${S}support_problem_reports r join ${S}support_messages m on m.id=r.message_id and m.thread_id=r.thread_id
 left join ${S}"user" u on u.id=r.user_id left join ${S}team_chat_problem_state state on state.report_id=r.message_id`;
const projection=`r.message_id id,r.thread_id,r.order_id,r.order_code,r.product_line_id,r.delivery_id,r.created_at,r.resolved_at,
 r.description,r.product,r.user_id,r.files,m.problem_payload->>'productId' product_id,m.problem_payload->>'expiresOn' expires_on,
 m.problem_payload->>'image' image,u.name customer,state.state,state.actor_id`;
const grant=(alias,id,product)=>`exists(select 1 from ${S}team_product_access ${alias} join ${S}team_accounts a on a.id=${alias}.account_id
 where a.role='seller' and not a.blocked and ${alias}.account_id=${id} and ${alias}.product_id=${product})`;
const visible=`($1::uuid is null or ${grant('g','$1',"m.problem_payload->>'productId'")})`;
const isOpen="r.resolved_at is null and state.state is distinct from 'resolved'";
const me=actor=>actor.role==='owner'?'owner':actor.id;
const seller=actor=>actor.role==='seller'?actor.id:null;

export function createTeamChatProblems(getPool,{security,translate,author}={}){
 const ready=async()=>{const db=await getPool();await ensureSchema(db,'team-chat-problems-v1',schema);return db;};
 async function report(db,actor,id){
  if(!uuid.test(id||''))throw missing();
  const row=(await db.query(`select ${projection} ${reports} where ${visible} and r.message_id=$2`,[seller(actor),id])).rows[0];
  if(!row)throw actor.role==='seller'?chatDenied():missing();
  return row;
 }
 async function credential(db,actor,row){
  const key=typeof security==='function'?security():security;
  if(!key)return {};
  const [,line,ordinal]=row.product_line_id.split(':');
  const unit=Number(ordinal);
  if(!Number.isSafeInteger(unit)||unit<0)return {};
  const team=seller(actor)?{id:actor.id,role:actor.role,products:[row.product_id]}:null;
  const delivered=await (async()=>{
   if(!team)return readDeliveredAccounts(db,key,row.order_id);
   const client=await db.connect();
   try{
    await client.query('begin');
    const result=await readDeliveredAccounts(client,key,row.order_id,{team});
    await client.query('commit');return result;
   }catch(error){await client.query('rollback').catch(()=>{});throw error;}
   finally{client.release();}
  })();
  const group=delivered.lines.find(item=>item.index===Number(line));
  if(delivered.cancelled||!group||unit!==0||group.accounts.length!==1)return {};
  return Object.fromEntries((group.accounts[0].fields||[]).filter(field=>['email','password'].includes(field.key)).map(field=>[field.key,field.value]));
 }
 const translations=new Map();
 const say=async(text,lang)=>{
  if(!translate||!safeTeamTranslation(text))return text;
  const safe=text.replace(/\b[^\s@]+@[^\s@]+\.[^\s@]+\b/gu,'[email]').replace(/(?:şifrə|password|parol|pin)\s*[:=]\s*\S+/giu,'[credential]');
  const key=lang+'\n'+safe;
  if(!translations.has(key)){
   if(translations.size>=500)translations.delete(translations.keys().next().value);
   translations.set(key,Promise.resolve().then(()=>translate(safe,lang)).catch(()=>null));
  }
  return await translations.get(key)||text;
 };
 async function room(db,actor,channel){return resolveChatRoom(db,actor,me(actor),channel);}
 async function roomReport(db,actor,id,channel){
  const row=await report(db,actor,id),key=await room(db,actor,channel);
  if(key==='main'||key!=='problems'&&!(await db.query(`select 1 from ${S}team_chat_problem_shares sh where sh.report_id=$1 and sh.room_id=$2 and ${grant('g','sh.seller_id','$3')}`,[id,key,row.product_id])).rowCount)throw chatDenied();
  return {row,key};
 }
 return {
  async unread(actor){
   const db=await ready();
   if(!(await db.query(`select to_regclass('${S}support_problem_reports') present`)).rows[0]?.present)return {unread:0};
   const {rows:[row]}=await db.query(`select count(*)::int n,max(r.created_at) mention,(array_agg(r.product order by r.created_at desc))[1] product ${reports} where ${visible}
    and r.created_at>coalesce((select last_read_at from ${S}team_chat_room_reads where account_id=$2 and room_id='problems'),'-infinity')`,[seller(actor),me(actor)]);
   return {unread:row.n,mention:row.mention,product:row.product};
  },
  async list(actor,channel,peers){
   if(channel==='main')return [];
   const db=await ready(),key=await room(db,actor,channel);
   const exists=(await db.query(`select to_regclass('${S}support_problem_reports') present`)).rows[0]?.present;
   if(!exists)return [];
   const {rows}=await db.query(`select ${projection},array(select a.login from ${S}team_product_access p join ${S}team_accounts a on a.id=p.account_id
    where p.product_id=m.problem_payload->>'productId' and a.role='seller' and not a.blocked and ($1::uuid is null or a.id=$1)) mentions
    ${reports} where ${visible} and ($2='problems' or exists(select 1 from ${S}team_chat_problem_shares sh
     where sh.report_id=r.message_id and sh.room_id=$2 and ${grant('g','sh.seller_id',"m.problem_payload->>'productId'")}))
    order by r.created_at desc limit 40`,[seller(actor),key]);
   if(!rows.length)return [];
   const replies=(await db.query(`select id,report_id,author_id,body,created_at from ${S}team_chat_problem_replies where report_id=any($1::uuid[])
    and room_id=$2 order by created_at desc limit 200`,[rows.map(row=>row.id),key])).rows;
   const automatic=key==='problems';
   let sender=null;
   if(!automatic){
    // A share is always sent by the owner or staff to the seller in this room.
    const senderId=seller(actor)?channel.slice(3):me(actor);
    const profile=peers.find(peer=>peer.id===senderId)||await author?.(db,senderId);
    sender={name:profile?.name||actor.login,avatar:profile?.avatar||null};
   }
   const names=new Map(peers.map(peer=>[peer.id,peer.name]));
   names.set(me(actor),actor.login);
   return Promise.all(rows.reverse().map(async row=>({id:row.id,product:row.product,productId:row.product_id,code:row.order_code,
    at:row.created_at,expiresOn:row.expires_on,image:row.image,customer:row.customer,files:row.files,mentions:row.mentions,automatic,sender,
    description:seller(actor)?await say(row.customer?row.description.replaceAll(row.customer,'[customer]'):row.description,'en'):row.description,original:row.description,
    status:row.resolved_at?'resolved':row.state||'waiting',resolvedBy:names.get(row.actor_id)||null,
    replies:await Promise.all(replies.filter(reply=>reply.report_id===row.id).reverse().map(async reply=>({id:reply.id,author:names.get(reply.author_id)||'—',
     text:reply.author_id===me(actor)?reply.body:await say(reply.body,seller(actor)?'en':'az'),original:reply.body,at:reply.created_at,incoming:reply.author_id!==me(actor)})))})));
  },
  async choices(actor,peer){
   if(actor.role==='seller'||!uuid.test(peer||''))throw chatDenied();
   const db=await ready();await room(db,actor,'dm:'+peer);
   return (await db.query(`select r.message_id id,r.order_code code,r.product,u.name customer,m.problem_payload->>'image' image
    ${reports} where ${isOpen} and ${grant('g','$1',"m.problem_payload->>'productId'")} order by r.created_at desc limit 60`,[peer])).rows;
  },
  async share(actor,{id,peer,source,deliveryId}={}){
   if(actor.role==='seller')throw chatDenied();
   const db=await ready();
   if(!id&&uuid.test(deliveryId||'')&&uuid.test(source?.id||''))id=(await db.query(`select r.message_id from ${S}support_problem_reports r
    join ${S}support_messages m on m.id=r.message_id where r.delivery_id=$1 and r.resolved_at is null
    and m.problem_payload->'replacementSource'->>'id'=$2 order by r.created_at desc limit 1`,[deliveryId,source.id])).rows[0]?.message_id;
   const row=await report(db,actor,id);
   if(row.resolved_at||row.state==='resolved')throw missing();
   if(peer){if(!uuid.test(peer))throw chatDenied();await room(db,actor,'dm:'+peer);}
   const {rows}=await db.query(`select a.id from ${S}team_accounts a join ${S}team_product_access p on p.account_id=a.id where a.role='seller'
    and not a.blocked and p.product_id=$1 and ($2::uuid is null or a.id=$2)`,[row.product_id,peer||null]);
   if(!rows.length)throw chatDenied();
   await withDatabaseTransaction(db,async c=>{for(const target of rows)await c.query(`insert into ${S}team_chat_problem_shares(report_id,room_id,seller_id)
    values($1,$2,$3) on conflict do nothing`,[id,dmRoom(me(actor),target.id),target.id]);});
   return {ok:true};
  },
  async account(actor,id,channel,reveal){const db=await ready(),{row}=await roomReport(db,actor,id,channel);const result=await credential(db,actor,row);
   return reveal?{password:result.password||null}:{email:result.email||null};},
  async file(actor,id,channel,fileId){
   const db=await ready(),{row}=await roomReport(db,actor,id,channel);
   if(!uuid.test(fileId||'')||!row.files?.includes(fileId))throw missing();
   const file=(await db.query(`select mime,bytes from ${S}support_files where id=$1 and thread_id=$2 and uploader='customer'
    and mime in ('image/jpeg','image/png','image/webp') and octet_length(bytes)<=5242880`,[fileId,row.thread_id])).rows[0];
   if(!file)throw missing();return file;
  },
  async action(actor,{id,room:channel,action,body,replyId}={}){
   const db=await ready(),{row,key}=await roomReport(db,actor,id,channel);
   if(action==='draft'){
    if(actor.role==='seller')throw chatDenied();
    const reply=uuid.test(replyId||'')&&(await db.query(`select body from ${S}team_chat_problem_replies where id=$1 and report_id=$2 and room_id=$3`,[replyId,id,key])).rows[0];
    if(!reply)throw missing();
    return {threadId:row.thread_id,text:await say(reply.body,'az')};
   }
   if(action==='reply'){
    const text=typeof body==='string'?body.trim():'';
    if(!text||text.length>2000)throw Object.assign(Error('1–2000 simvolluq mesaj yazın.'),{status:400});
    await db.query(`insert into ${S}team_chat_problem_replies(report_id,author_id,room_id,body) values($1,$2,$3,$4)`,[id,me(actor),key,text]);
    return {ok:true};
   }
   if(!['viewing','resolved'].includes(action))throw missing();
   await withDatabaseTransaction(db,async c=>{
    const changed=await c.query(`insert into ${S}team_chat_problem_state as old values($1,$2,$3,clock_timestamp()) on conflict(report_id)
     do update set state=excluded.state,actor_id=excluded.actor_id,updated_at=excluded.updated_at where old.state<>'resolved' returning report_id`,[id,action,me(actor)]);
    if(changed.rowCount&&action==='resolved')await c.query(`insert into ${S}team_audit_log(actor_id,actor_login,actor_role,action,target)
     values($1,$2,$3,'team.chat.problem.resolve',$4)`,[actor.id||null,actor.login,actor.role,id]);
   });
   return {ok:true};
  }
 };
}
