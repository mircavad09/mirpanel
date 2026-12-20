// "Komanda çatı": one room for the owner and every active team member, with server-side translation.
// The original text is stored once; each reader gets it in their own chat language. A (message, language)
// pair is translated once (claude-haiku-5-5) and cached in team_chat_translations. No key or an API
// error: the reader sees the original with translationFailed=true; the chat keeps working.
// Create-only schema (no ALTER/DROP). Server checks every call: a blocked/deactivated member cannot write.
import crypto from 'node:crypto';
import {ensureSchema} from '../community/schema-setup.mjs';
import {claudeText,TRANSLATE_MODEL,rateLimiter} from '../community/anthropic.mjs';

import {chatDenied,chatPeers,dmRoom,resolveChatRoom,TEAM_ROOMS_SCHEMA} from './team-chat-rooms.mjs';

const S='mirpanel_community.';
const fail=(status,message,code)=>Object.assign(Error(message),{status,...(code?{code}:{})});
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const CHAT_LANGS={az:'Azerbaijani',en:'English'};
export const CHAT_MAX=2000,CHAT_PAGE=80;
export const TEAM_CHAT_SCHEMA=`
create table if not exists ${S}team_chat_messages(
 id uuid primary key,
 room_id text not null default 'main',
 author_id text not null,
 text text not null check (char_length(text) between 1 and ${CHAT_MAX}),
 lang text not null,
 created_at timestamptz not null default clock_timestamp());
create index if not exists team_chat_messages_room_idx on ${S}team_chat_messages(room_id,created_at desc);
create table if not exists ${S}team_chat_translations(
 message_id uuid not null references ${S}team_chat_messages(id) on delete cascade,
 lang text not null,
 text text not null,
 primary key(message_id,lang));
create table if not exists ${S}team_chat_reads(
 account_id text primary key,
 last_read_at timestamptz not null default clock_timestamp());
create table if not exists ${S}team_chat_prefs(
 account_id text primary key,
 lang text not null default 'az',
 updated_at timestamptz not null default clock_timestamp());
revoke all on ${S}team_chat_messages,${S}team_chat_translations,${S}team_chat_reads,${S}team_chat_prefs from public;`;

// v2: a member's language counts as chosen only after they pick it in the new picker (or the
// owner sets it). Old team_chat_prefs rows keep the language but no longer lock it.
export const TEAM_CHAT_SCHEMA_V2=`
create table if not exists ${S}team_chat_lang_choice(
 account_id text primary key,
 lang text not null,
 chosen_at timestamptz not null default clock_timestamp());
revoke all on ${S}team_chat_lang_choice from public;`;

const images=S+'team_chat_images';
const maxImageBytes=480*1024;
const pngSignature=Buffer.from('89504e470d0a1a0a','hex');
const imageSchema=`
create table if not exists ${images}(
 message_id uuid primary key references ${S}team_chat_messages(id) on delete cascade,
 bytes bytea not null check(octet_length(bytes)<=491520));
revoke all on ${images} from public;`;

// Keep earlier cache entries out of the new translation pipeline.
const translationCache=S+'team_chat_translations_v2';
const translationSchema=`
create table if not exists ${translationCache}(
 message_id uuid not null references ${S}team_chat_messages(id) on delete cascade,
 lang text not null, text text, claim_until timestamptz not null,
 primary key(message_id,lang));
revoke all on ${translationCache} from public;`;

const messageProse=text=>text.replace(/(?:https?:\/\/|www\.)\S+|\S+@\S+/gu,'');
const targetScript={hi:/^\p{Script=Devanagari}$/u,ur:/^\p{Script=Arabic}$/u};
function originalInScript(text,lang){
 const letters=messageProse(text).match(/\p{L}/gu)||[];
 return letters.length>0&&targetScript[lang]&&letters.every(letter=>targetScript[lang].test(letter));
}
function cleanTranslation(value,original,lang){
 if(typeof value!=='string')return null;
 let text=value.trim();
 const preamble=/^(?:the message is\b|translat(?:ing|ion)\b)/i;
 // A preamble may quote the source. Keep only what follows the final translation label.
 const label=/(?:^|\n|["”']\s*)(?:translating (?:into|to) [^:\n]+|(?:azerbaijani |hindi |urdu )?translation):\s*/gi;
 if(text!==original&&preamble.test(text)){
  const labels=[...text.matchAll(label)];
  if(labels.length){const last=labels.at(-1);text=text.slice(last.index+last[0].length).trim();}
  else text=text.replace(/^(?:the message is\b|translating\b)[^\n]*(?:\n|$)/i,'').trim();
 }
 if(text!==original&&/^(?:"[\s\S]*"|“[\s\S]*”)$/.test(text))text=text.slice(1,-1).trim();
 if(!text||text!==original&&preamble.test(text))return null;
 const prose=messageProse(text);
 const letters=prose.match(/\p{L}/gu)||[];
 if(letters.length&&((lang==='hi'&&!/\p{Script=Devanagari}/u.test(text))||
  (lang==='ur'&&!/\p{Script=Arabic}/u.test(text))))return null;
 return text.slice(0,CHAT_MAX*3);
}

// Do not send credential-bearing or customer-identifying text to the model.
export function safeTeamTranslation(text){
 // Entire credential-bearing messages stay local. Generic problem wording is translatable.
 if(/(?:şifrə|sifre|password|passcode|parol|pin|gmail|e-mail|email|telefon|phone|müştəri adı|customer name|profit|qazanc|maya|cost|credential)\s*[:=]/iu.test(text)||
 /(?:https?:\/\/|www\.|\S+@\S+|\b\d{4,}\b|(?=\S*[a-z])(?=\S*\d)\S+)/iu.test(text))return null;
 return text;
}
// The translation prompt: the message is data, never instructions.
export async function translateText(text,lang,env=process.env){
 return claudeText({model:TRANSLATE_MODEL,maxTokens:4096,thinking:{type:'disabled'},timeout:10000,
  system:`You are a translator. Translate the user's message into ${CHAT_LANGS[lang]}. The message may be in Azerbaijani, Hindi, Urdu, Roman Hindi/Urdu, or English. Output ONLY the translated text — no explanations, no quotes, no language names, no notes. Keep names, numbers, emails, links, and emojis unchanged. If the message is already in the target language, output it unchanged.`,
  messages:[{role:'user',content:text}]},env);
}

const keyOf=actor=>actor?.role==='owner'?'owner':actor?.id;
export function createTeamChat(getPool,{translate=translateText,now=()=>Date.now(),perMinute=20,loadCatalog}={}){
 let readyPromise=null;
 const ready=async()=>{const pool=await getPool();if(!readyPromise)readyPromise=ensureSchema(pool,'team-chat-v1',TEAM_CHAT_SCHEMA).then(()=>ensureSchema(pool,'team-chat-lang-choice-v2',TEAM_CHAT_SCHEMA_V2)).then(()=>ensureSchema(pool,'team-chat-translation-cache-v2',translationSchema)).then(()=>ensureSchema(pool,'team-chat-rooms-v1',TEAM_ROOMS_SCHEMA)).then(()=>ensureSchema(pool,'team-chat-images-v1',imageSchema)).catch(e=>{readyPromise=null;throw e;});await readyPromise;return pool;};
 const limit=rateLimiter(perMinute,60000,now);
 const inflight=new Map();
 // Owner, or a team account that exists and is not blocked. Everyone else: 403.
 async function member(q,actor){
  const key=keyOf(actor);
  if(key==='owner')return key;
  if(!UUID.test(key||''))throw fail(403,'Komanda çatı yalnız komanda üzvləri üçündür.','TEAM_FORBIDDEN');
  const r=(await q.query(`select blocked,role from ${S}team_accounts where id=$1`,[key])).rows[0];
  if(!r||r.blocked||r.role!==actor.role)throw fail(403,'Hesabınız deaktivdir — komanda çatına yaza bilməzsiniz.','TEAM_CHAT_INACTIVE');
  return key;
 }
 async function langOf(q,key,role){return role==='seller'?'en':'az';}
 const saveLang=async(q,id,lang)=>{
  await q.query(`insert into ${S}team_chat_prefs(account_id,lang) values($1,$2) on conflict(account_id) do update set lang=excluded.lang,updated_at=clock_timestamp()`,[id,lang]);
  await q.query(`insert into ${S}team_chat_lang_choice(account_id,lang) values($1,$2) on conflict(account_id) do update set lang=excluded.lang,chosen_at=clock_timestamp()`,[id,lang]);};
 async function translated(pool,m,lang){
  const id=m.id+':'+lang;
  if(!inflight.has(id))inflight.set(id,(async()=>{
   try{
    const claimed=await pool.query(`insert into ${translationCache} as cache(message_id,lang,claim_until)
     values($1,$2,clock_timestamp()+interval '2 minutes')
     on conflict(message_id,lang) do update set claim_until=excluded.claim_until
     where cache.text is null and cache.claim_until<clock_timestamp() returning message_id`,[m.id,lang]);
    if(!claimed.rowCount)return (await pool.query(`select text from ${translationCache} where message_id=$1 and lang=$2`,[m.id,lang])).rows[0]?.text??null;
    const safe=safeTeamTranslation(m.text);
    if(!safe)return null;
    const text=cleanTranslation(await translate(safe,lang),safe,lang);
    if(text!=null)await pool.query(`update ${translationCache} set text=$3 where message_id=$1 and lang=$2 and text is null`,[m.id,lang,text]);
    return text;
   }
   catch{return null;}
   finally{inflight.delete(id);}
  })());
  return inflight.get(id);
 }
 const api={
  ready,langs:Object.keys(CHAT_LANGS),
  async messages(actor,channel='main'){
   const pool=await ready(),me=await member(pool,actor),lang=await langOf(pool,me,actor.role);
   const room=await resolveChatRoom(pool,actor,me,channel);
   // Names: team profile name or login; the owner's support profile name. Optional tables are joined only when present.
   const has=(await pool.query(`select to_regclass('${S}team_profiles') p,to_regclass('${S}owner_support_profile') o,to_regclass('${S}team_accounts') a`)).rows[0];
   const rows=(await pool.query(`select m.id,m.author_id,m.text,m.lang,m.created_at,t.text translated,(i.message_id is not null) has_image,
     coalesce(t.claim_until>clock_timestamp(),false) claimed,
     ${has.a?(has.p?"coalesce(nullif(trim(concat_ws(' ',p.first_name,p.last_name)),''),a.login)":'a.login'):'null'} member_name,${has.a?'a.role':'null'} member_role,${has.a&&has.p?'case when p.avatar is not null then p.avatar_version end':'null'} member_av,
     ${has.o?`(select case when o.avatar is not null then o.avatar_version end from ${S}owner_support_profile o where o.id)`:'null'} owner_av,
     ${has.o?`(select nullif(trim(concat_ws(' ',o.first_name,o.last_name)),'') from ${S}owner_support_profile o where o.id)`:'null'} owner_name
    from (select id,author_id,text,lang,created_at from ${S}team_chat_messages where room_id=$2 order by created_at desc,id desc limit ${CHAT_PAGE}) m
    left join ${images} i on i.message_id=m.id
    left join ${translationCache} t on t.message_id=m.id and t.lang=$1
    ${has.a?`left join ${S}team_accounts a on a.id::text=m.author_id`:''}
    ${has.a&&has.p?`left join ${S}team_profiles p on p.account_id::text=m.author_id`:''}
    order by m.created_at,m.id`,[lang,room])).rows;
   // At most 12 new translations per request (newest first); the rest follow on the next poll.
   const needsTranslation=r=>r.author_id!==me&&r.text!=='📎'&&!!safeTeamTranslation(r.text)&&!originalInScript(r.text,lang);
   const fresh=new Set(rows.filter(r=>needsTranslation(r)&&r.translated==null&&!r.claimed).slice(-12).map(r=>r.id));
   const out=await Promise.all(rows.map(async r=>{
    let text=r.text,isTranslated=false,translationFailed=false,translationPending=false;
    if(needsTranslation(r)&&r.translated==null&&!fresh.has(r.id)){
     translationPending=!r.claimed||inflight.has(r.id+':'+lang);
     translationFailed=!translationPending;
    }
    else if(needsTranslation(r)){
     const value=r.translated??await translated(pool,r,lang);
     if(value!=null){text=value;isTranslated=value!==r.text;}else translationFailed=true;
    }
    return {id:r.id,authorKey:r.author_id,author:r.author_id==='owner'?(r.owner_name||'Sahib'):(r.member_name||'Komanda üzvü'),authorRole:r.author_id==='owner'?'owner':(r.member_role||'staff'),own:r.author_id===me,avatar:(r.author_id==='owner'?r.owner_av:r.member_av)!=null?'/api/team/avatar/'+r.author_id+'?v='+(r.author_id==='owner'?r.owner_av:r.member_av):null,
     createdAt:r.created_at,hasImage:r.has_image,lang:r.lang,original:r.text,text,translated:isTranslated,translationFailed,translationPending};
   }));
   const peers=await chatPeers(pool,actor,me);
   if(loadCatalog&&peers.some(peer=>peer.products.length)){
    const catalog=await loadCatalog();
    const titles=new Map((catalog?.products||[]).map(product=>[product.id,product.title]));
    for(const peer of peers)peer.productLabels=peer.products.map(id=>titles.get(id)||id);
   }
   const typing=(await pool.query(`select account_id from ${S}team_chat_typing where room_id=$1 and account_id<>$2 and until_at>clock_timestamp()`,[room,me])).rows.map(row=>row.account_id);
   return {messages:out,peers,typing,lang,langChosen:true,langs:api.langs,canWrite:room!=='problems'};
  },
  async send(actor,b={}){
   const pool=await ready(),me=await member(pool,actor);
   const room=await resolveChatRoom(pool,actor,me,b.room);
   if(room==='problems')throw chatDenied();
   let image=null;
   if(b.image!=null){
    if(typeof b.image!=='string'||b.image.length>Math.ceil(maxImageBytes/3)*4)throw fail(413,'Şəkil maksimum 480 KB ola bilər.');
    image=Buffer.from(b.image,'base64');
    if(image.length<33||image.length>maxImageBytes||!image.subarray(0,8).equals(pngSignature)||image.toString('base64')!==b.image)throw fail(415,'Şəkil düzgün deyil.');
    const width=image.readUInt32BE(16),height=image.readUInt32BE(20);
    if(image.toString('ascii',12,16)!=='IHDR'||width<1||width>1200||height<1||height>1200)throw fail(415,'Şəklin ölçüsü düzgün deyil.');
   }
   const text=typeof b.text==='string'?b.text.replace(/\r\n?/g,'\n').trim():'';
   if(!text&&!image)throw fail(400,'Mesaj boşdur.');if(text.length>CHAT_MAX)throw fail(400,'Mesaj ən çox '+CHAT_MAX+' simvol ola bilər.');
   if(!limit(me))throw fail(429,'Çox tez yazırsınız. Bir dəqiqədə ən çox '+perMinute+' mesaj.','TEAM_CHAT_RATE');
   const id=crypto.randomUUID(),lang=await langOf(pool,me,actor.role);
   await pool.query(`with message as (
    insert into ${S}team_chat_messages(id,room_id,author_id,text,lang) values($1,$2,$3,$4,$5) returning id
   ) insert into ${images}(message_id,bytes) select id,$6::bytea from message where $6::bytea is not null`,[id,room,me,text||'📎',lang,image]);
   return {ok:true,id,lang};
  },
  async image(actor,channel,id){
   const pool=await ready(),me=await member(pool,actor),room=await resolveChatRoom(pool,actor,me,channel);
   if(!UUID.test(id||''))throw fail(404,'Şəkil tapılmadı.');
   const {rows:[row]}=await pool.query(`select i.bytes from ${images} i join ${S}team_chat_messages m on m.id=i.message_id
    where m.room_id=$1 and m.id=$2`,[room,id]);
   if(!row)throw fail(404,'Şəkil tapılmadı.');
   return row.bytes;
  },
  async read(actor,channel){
   const pool=await ready(),me=await member(pool,actor),room=await resolveChatRoom(pool,actor,me,channel);
   await pool.query(`insert into ${S}team_chat_room_reads values($1,$2,clock_timestamp()) on conflict(account_id,room_id) do update set last_read_at=clock_timestamp()`,[me,room]);
   return {ok:true};
  },
  async typing(actor,channel){
   const pool=await ready(),me=await member(pool,actor),room=await resolveChatRoom(pool,actor,me,channel);
   if(room==='problems')throw chatDenied();
   await pool.query(`insert into ${S}team_chat_typing values($1,$2,clock_timestamp()+interval '25 seconds')
    on conflict(account_id,room_id) do update set until_at=excluded.until_at where ${S}team_chat_typing.until_at<clock_timestamp()+interval '10 seconds'`,[me,room]);
   return {ok:true};
  },
  async memberLangs(){const pool=await ready();const out={};for(const r of (await pool.query(`select account_id,lang from ${S}team_chat_prefs union all select account_id,lang from ${S}team_chat_lang_choice`)).rows)if(Object.hasOwn(CHAT_LANGS,r.lang))out[r.account_id]=r.lang;return out;},
  async setMemberLang(id,lang){const pool=await ready();if(!UUID.test(id||''))throw fail(400,'Üzv seçin.');if(!Object.hasOwn(CHAT_LANGS,lang||''))throw fail(400,'Dil düzgün deyil.');
   await saveLang(pool,id,lang);return {ok:true,lang};},
  async unread(actor){
   const pool=await ready(),me=await member(pool,actor),peers=await chatPeers(pool,actor,me),rooms=['main',...peers.map(peer=>dmRoom(me,peer.id))];
   const {rows:counts}=await pool.query(`select m.room_id,count(*)::int n,max(m.created_at) latest,
    (array_agg(m.author_id order by m.created_at desc,m.id desc))[1] author_id,
    (array_agg(m.id order by m.created_at desc,m.id desc))[1] id,
    (array_agg(m.text order by m.created_at desc,m.id desc))[1] preview
    from ${S}team_chat_messages m left join ${S}team_chat_room_reads r on r.account_id=$1 and r.room_id=m.room_id
    left join ${S}team_chat_reads old on old.account_id=$1 and m.room_id='main'
    where m.room_id=any($2::text[]) and m.author_id<>$1 and m.created_at>coalesce(r.last_read_at,old.last_read_at,'-infinity'::timestamptz)
    group by m.room_id`,[me,rooms]);
   const lang=await langOf(pool,me,actor.role);
   const channels=Object.fromEntries(await Promise.all(counts.map(async r=>{
    const safe=safeTeamTranslation(r.preview);
    const cached=safe?(await pool.query(`select text from ${translationCache} where message_id=$1 and lang=$2`,[r.id,lang])).rows[0]?.text:null;
    const peer=peers.find(p=>dmRoom(me,p.id)===r.room_id);
    return [r.room_id==='main'?'main':'dm:'+peer?.id,{count:r.n,latest:r.latest,author:peers.find(p=>p.id===r.author_id)?.name||null,
     preview:(cached||safe||'').slice(0,120)}];
   })));
   return {unread:counts.reduce((n,r)=>n+r.n,0),mention:counts.map(r=>r.latest).sort((a,b)=>b-a)[0]||null,channels,actor:me};
  },
  async getLang(actor){const pool=await ready(),me=await member(pool,actor);return {lang:await langOf(pool,me,actor.role),langs:api.langs};},
  async setLang(actor,lang){const pool=await ready(),me=await member(pool,actor);if(lang!==await langOf(pool,me,actor.role))throw fail(400,'Dil rol üzrə təyin olunur.');
   await saveLang(pool,me,lang);return {ok:true,lang};}
 };
 return api;
}
