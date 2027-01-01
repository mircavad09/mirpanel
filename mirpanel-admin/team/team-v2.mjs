import {problemProducts,selectProblemProduct,recordedProblemProduct} from './order-problem-product.mjs';
import {paidOrderNotices} from './paid-order-notices.mjs';
import {SPOTIFY_RESET,passwordNote,passwordAccount,passwordNoticeParts,securePasswordUrl,isSpotify,isClosedPasswordOrder,PASSWORD_UPDATE_LABEL,PASSWORD_WAIT_LABEL} from '../community/password-correction.mjs';
// Team panels v2: profiles (display name, avatar, language), support message authors, reply templates,
// customer quick questions and order information requests ("Problem bildir").
// New tables only: no ALTER/TRIGGER on existing tables. Money, ledger and order status are never changed here.
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {withChildTurn,trackChild} from '../child-queue.mjs';
import {fileURLToPath} from 'node:url';
import {ensureSchema} from '../community/schema-setup.mjs';
import {createTeamChat,translateText} from './team-chat.mjs';
import {createTeamChatProblems} from './team-chat-problems.mjs';
import {customerStatus as deliveryStatus,deliveryLines} from '../community/order-delivery.mjs';
import {liveDeliverySQL} from '../community/delivery-credentials.mjs';
import {sellerCorrectionDelivery,correctionRequestSeller,sellerAssignedElsewhere} from './seller-order-account.mjs';
import {bakuDate} from '../payment-order-lifecycle.mjs';
import {activeWaits} from './spotify-wait.mjs';
import {azDay,waitTeamText} from './spotify-wait-text.mjs';
import {spotifyOwnOrder,spotifyPair,ensureSpotifyClaims,spotifyClaimRows,spotifyVisibility,changeSpotifyClaim,spotifyClaimTransition} from './spotify-two-sellers.mjs';
import {retryAllowed} from '../community/mail-monitor.mjs';
import {notifyCustomerThread} from '../community/chat-notices.mjs';

const S='mirpanel_community.';
const fail=(status,message,code)=>Object.assign(Error(message),{status,...(code?{code}:{})});
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function completionActors(pool,ids,{installed,profiles,credentials=false,sellerView=false}={}){
 const byOrder=new Map();
 if(!ids.length)return byOrder;
 const present=installed??(await pool.query("select to_regclass('mirpanel_community.customer_order_deliveries') is not null ok")).rows[0].ok;
 if(!present)return byOrder;
 const names=profiles??(await pool.query("select to_regclass('mirpanel_community.team_profiles') is not null ok")).rows[0].ok;
 const {rows}=await pool.query(`select d.order_id,d.line_index,d.quantity,d.delivered_at,d.actor,${credentials?'d.message_cipher,':''}${sellerView?"to_jsonb(d)->>'replacement_at' replaced_at,":''}
  coalesce(${names?"nullif(trim(concat_ws(' ',p.first_name,p.last_name)),''),":''}a.login) name
  from ${S}customer_order_deliveries d
  left join ${S}team_accounts a on a.id::text=substring(d.actor from '^(?:team-staff|team-seller|seller):([a-f0-9-]{36})$')
  ${names?`left join ${S}team_profiles p on p.account_id=a.id`:''}
  where d.order_id=any($1::uuid[]) and ${liveDeliverySQL('d')} order by d.delivered_at,d.id`,[ids]);
 for(const row of rows){
  if(!byOrder.has(row.order_id))byOrder.set(row.order_id,[]);
  byOrder.get(row.order_id).push(row);
 }
 return byOrder;
}
export const LANGS=['az','en'];
// Reasons for "Problem bildir". fields: what the customer is asked to send again.
export const PROBLEM_REASONS={
 password:{az:'Şifrəniz yanlışdır',en:'Your password is incorrect',fields:['password']},
 email:{az:'E-poçt yanlışdır',en:'Email is incorrect',fields:['email']},
 active:{az:'Premium hələ aktivdir',en:'Premium is still active',fields:[]},
 code:{az:'Təsdiq kodu tələb edir',en:'Verification code required',fields:['code']},
 other:{az:'Digər',en:'Other',fields:['password','email']}
};
// "Hesaba giriş yoxdur": a UI choice only. The DB keeps its reason list (CHECK) — stored as reason 'other'
// with this fixed note, and shown with its own label everywhere (panel, customer mail, Sifarişlərim).
export const NO_ACCESS_NOTE='Hesaba giriş yoxdur';
export const NO_ACCESS={az:'Hesaba giriş yoxdur',en:'No access to the account',fields:['password','email']};
export const isNoAccess=(reason,note)=>reason==='other'&&String(note||'').trim()===NO_ACCESS_NOTE;
export const reasonLabels=(reason,note)=>isNoAccess(reason,note)?{az:NO_ACCESS.az,en:NO_ACCESS.en}:{az:PROBLEM_REASONS[reason]?.az||'',en:PROBLEM_REASONS[reason]?.en||''};
// Customer notice text (Azerbaijani). resetLink: owner's per-product "Şifrə sıfırlama linki".
export function problemNotice(reason,{orderCode,product,resetLink,note}={}){
 const head='⚠️ Sifariş №'+(orderCode||'')+': '+(product||'Sifariş');
 const tail='\nSifarişiniz ləğv olunmayıb — sizin təsdiqiniz gözlənilir.';
 if(reason==='password')return head+' hesabınızın şifrəsi yanlışdır. Sifarişiniz ləğv olunmayıb — sizin təsdiqiniz gözlənilir.\nNecə düzəltmək olar:\n1) '+(resetLink?'Bu linkə daxil olun: '+resetLink:"Xidmətin saytında 'Şifrəni unutdum' bölməsinə daxil olun")+'\n2) E-poçt ünvanınızı yazın — e-poçtunuza şifrə sıfırlama məktubu gələcək.\n3) Məktubdakı linklə yeni şifrə təyin edin.\n4) MirPanel → Sifarişlərim bölməsinə daxil olun və həmin sifarişdə yeni şifrənizi qeyd edin.\nYeni şifrəni qeyd edən kimi sifarişiniz təhvil veriləcək.';
 if(reason==='email')return head+' üçün yazdığınız e-poçt ünvanı yanlışdır.'+tail+'\nMirPanel → Sifarişlərim bölməsində həmin sifarişdə düzgün e-poçt ünvanını qeyd edin. Qeyd edən kimi sifarişiniz təhvil veriləcək.';
 if(reason==='active')return head+' — hesabınızda Premium hələ aktivdir.'+tail+'\nPremium-un bitmə tarixindən sonra MirPanel → Sifarişlərim bölməsində həmin sifarişi yenidən təsdiq edin.';
 if(isNoAccess(reason,note))return head+' — hesabınıza daxil olmaq mümkün olmadı (Hesaba giriş yoxdur).'+tail+'\nMirPanel → Sifarişlərim bölməsində həmin sifarişdə hesabın düzgün e-poçt ünvanını və şifrəsini qeyd edin.';
 if(reason==='code')return head+' — hesaba giriş təsdiq kodu tələb edir.'+tail+'\nZəhmət olmasa təsdiq kodunu canlı dəstəkdə bizə göndərin və ya Sifarişlərim bölməsində həmin sifarişdə qeyd edin.';
 return head+' üçün əlavə məlumat lazımdır.'+tail+(note?'\n'+note:'')+'\nMirPanel → Sifarişlərim bölməsində həmin sifarişdə yeni məlumatı qeyd edin.';
}
// Customer-facing text on Sifarişlərim and in the mail. "Şifrəniz yanlışdır": reset steps (Spotify link for Spotify).
export const SPOTIFY_RESET_URL=SPOTIFY_RESET;
export function customerNotice(reason,{product,resetLink,note,requestedRole}={}){
 if(reason==='password')return note||passwordNote(isSpotify(product)?SPOTIFY_RESET:resetLink);
 return 'Məlumat tələb olunur: '+(reasonLabels(reason,note).az||'Digər')+(reason==='other'&&note&&!isNoAccess(reason,note)?' — '+note:'');
}
export const customerStatus=(status)=>status==='waiting_customer'?{status:'needs_info',label:'Sizdən cavab gözlənilir',en:'Waiting for customer response'}:{status:'delivery_waiting',label:'Hazırlanır',en:'Preparing'};

// Customer e-mail for "Problem bildir" (sent through the order mail transport, Resend).
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function problemMailMessage({orderCode,product,reason,notice,link}){
 const subject='Sifariş №'+orderCode+': əlavə məlumat lazımdır';
 const textBody=notice+'\n\nSəbəb: '+reason+'\nSifarişə keçid: '+link+'\n\nSifarişiniz ləğv olunmayıb.\nMirPanel';
 const htmlBody='<!doctype html><html lang="az"><body style="margin:0;background:#f4f5f7;font-family:Arial,sans-serif;color:#1f2328"><div style="max-width:560px;margin:0 auto;padding:24px"><div style="background:#fff;border-radius:14px;padding:24px;border:1px solid #e5e7eb">'
  +'<h1 style="font-size:20px;margin:0 0 12px">Sifariş №'+esc(orderCode)+'</h1><p style="margin:0 0 8px"><b>Məhsul:</b> '+esc(product)+'</p><p style="margin:0 0 16px"><b>Səbəb:</b> '+esc(reason)+'</p>'
  +'<p style="white-space:pre-line;margin:0 0 20px">'+esc(notice)+'</p><a href="'+esc(link)+'" style="display:inline-block;background:#ffd84d;color:#111;text-decoration:none;font-weight:bold;padding:12px 18px;border-radius:10px">Sifarişə keç</a>'
  +'<p style="color:#6b7280;font-size:12px;margin:20px 0 0">Sifarişiniz ləğv olunmayıb. MirPanel</p></div></div></body></html>';
 return {subject,textBody,htmlBody};
}
export const orderLink=code=>'/sifarislerim?order='+encodeURIComponent(code||'');
// One set of status names for customer, seller, staff and owner.
export const INFO_STATUS={waiting_customer:{az:'Müştəridən geri dönüş gözlənilir',en:'Waiting for customer'},customer_updated:{az:'Təsdiq gözlənilir',en:'Waiting for confirmation'},resolved:{az:'Həll edildi',en:'Resolved'}};
const DEFAULT_TEMPLATES=[
 ['Salam, buyurun, sizə necə kömək edə bilərəm?','Hello, how can I help you?'],
 ['Sifarişiniz hazırlanır, qısa zamanda təhvil veriləcək.','Your order is being prepared and will be delivered shortly.'],
 ['Sifariş nömrənizi yazın, zəhmət olmasa.','Please write your order number.'],
 ['Sağ olun, xoş günlər!','Thank you, have a nice day!']
];
const DEFAULT_QUESTIONS=[
 ['Sifarişi necə verə bilərəm?','How can I place an order?','question'],
 ['Ödənişi hansı üsulla edə bilərəm?','Which payment methods can I use?','question'],
 ['Sifarişim nə zaman veriləcək?','When will my order be delivered?','question'],
 ['Operatorla danış','Talk to an operator','operator']
];
const schema=`
create table if not exists ${S}team_profiles(
 account_id uuid primary key references ${S}team_accounts(id) on delete cascade,
 first_name text check(first_name is null or char_length(first_name) between 2 and 40),
 last_name text check(last_name is null or char_length(last_name) between 2 and 40),
 avatar bytea check(avatar is null or octet_length(avatar)<=2097152),
 avatar_version integer not null default 0,
 lang text not null default 'az' check(lang in ('az','en')),
 updated_at timestamptz not null default clock_timestamp());
create table if not exists ${S}team_support_authors(
 message_id text primary key,
 account_id uuid not null references ${S}team_accounts(id) on delete cascade,
 created_at timestamptz not null default clock_timestamp());
create table if not exists ${S}team_reply_templates(
 id uuid primary key,
 text_az text not null check(char_length(text_az) between 1 and 500),
 text_en text not null check(char_length(text_en) between 1 and 500),
 sort integer not null default 0,
 created_at timestamptz not null default clock_timestamp());
create table if not exists ${S}support_quick_questions(
 id uuid primary key,
 text_az text not null check(char_length(text_az) between 1 and 160),
 text_en text not null check(char_length(text_en) between 1 and 160),
 kind text not null default 'question' check(kind in ('question','operator')),
 sort integer not null default 0,
 created_at timestamptz not null default clock_timestamp());
create table if not exists ${S}order_info_requests(
 id uuid primary key,
 order_id uuid not null,
 user_id text,
 reason text not null check(reason in ('password','email','active','code','other')),
 note text check(note is null or char_length(note)<=500),
 status text not null default 'waiting_customer' check(status in ('waiting_customer','customer_updated','resolved')),
 requested_by text not null,
 requested_role text not null check(requested_role in ('owner','staff','seller')),
 update_cipher text,
 updated_fields jsonb not null default '[]'::jsonb,
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp());
alter table ${S}order_info_requests add column if not exists problem_requested_at timestamptz;
alter table ${S}order_info_requests add column if not exists customer_responded_at timestamptz;
create unique index if not exists order_info_requests_open on ${S}order_info_requests(order_id) where status<>'resolved';
create index if not exists order_info_requests_user on ${S}order_info_requests(user_id,updated_at desc);
alter table ${S}team_profiles enable row level security;
alter table ${S}team_support_authors enable row level security;
alter table ${S}team_reply_templates enable row level security;
alter table ${S}support_quick_questions enable row level security;
alter table ${S}order_info_requests enable row level security;
create table if not exists ${S}product_reset_links(
 id uuid primary key,
 product_match text not null unique check(char_length(product_match) between 2 and 80),
 url text not null check(url ~ '^https://' and char_length(url)<=400),
 updated_at timestamptz not null default clock_timestamp());
create table if not exists ${S}order_info_reads(
 request_id uuid primary key references ${S}order_info_requests(id) on delete cascade,
 read_at timestamptz not null default clock_timestamp());
alter table ${S}product_reset_links enable row level security;
alter table ${S}product_reset_links add column if not exists notice_text text;
alter table ${S}order_info_reads enable row level security;
revoke all on ${S}product_reset_links,${S}order_info_reads from public;
create table if not exists ${S}team_presence(
 member_key text primary key check(member_key ~ '^(owner|[0-9a-f-]{36})$'),
 seen_at timestamptz not null default clock_timestamp());
create table if not exists ${S}team_settings(
 key text primary key check(char_length(key) between 1 and 40),
 value jsonb not null,
 updated_at timestamptz not null default clock_timestamp());
create table if not exists ${S}owner_support_profile(
 id boolean primary key default true check(id),
 first_name text check(first_name is null or char_length(first_name) between 2 and 40),
 last_name text check(last_name is null or char_length(last_name) between 2 and 40),
 avatar bytea check(avatar is null or octet_length(avatar)<=2097152),
 avatar_version integer not null default 0,
 updated_at timestamptz not null default clock_timestamp());
alter table ${S}team_presence enable row level security;
alter table ${S}team_settings enable row level security;
alter table ${S}owner_support_profile enable row level security;
revoke all on ${S}team_presence,${S}team_settings,${S}owner_support_profile from public;
revoke all on ${S}team_profiles,${S}team_support_authors,${S}team_reply_templates,${S}support_quick_questions,${S}order_info_requests from public;`;

// Letters of any script (Azerbaijani, Latin, ...), spaces, apostrophe and hyphen. 2–40 characters.
export function personName(v,label){
 const s=String(v??'').normalize('NFC').trim().replace(/\s+/g,' ');
 if(s.length<2||s.length>40||!/^[\p{L}\p{M}][\p{L}\p{M}' -]*$/u.test(s))throw fail(400,label+' 2–40 hərf olmalıdır.');
 return s;
}
const text=(v,max,label)=>{const s=String(v??'').trim();if(!s||s.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s))throw fail(400,label+' 1–'+max+' simvol olmalıdır.');return s;};
// Magic bytes, never the client's MIME header.
export function imageKind(bytes){
 if(bytes.length>3&&bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff)return 'jpeg';
 if(bytes.length>8&&bytes.subarray(0,8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a])))return 'png';
 if(bytes.length>12&&bytes.subarray(0,4).toString('latin1')==='RIFF'&&bytes.subarray(8,12).toString('latin1')==='WEBP')return 'webp';
 return null;
}
export const AVATAR_MAX=2*1024*1024;
// Re-encode to a 320×320 webp in a bounded child process (same job as customer avatars).
function encodeAvatar(bytes){
 return withChildTurn(()=>new Promise((resolve,reject)=>{
  const child=trackChild(spawn(process.execPath,['--max-old-space-size=128',fileURLToPath(new URL('../community/media-job.mjs',import.meta.url))],{windowsHide:true,stdio:['pipe','pipe','ignore']}));
  let out='',done=false;const end=e=>{if(done)return;done=true;clearTimeout(timer);e?reject(e):resolve(Buffer.from(out,'base64'));};
  const timer=setTimeout(()=>{child.kill();end(fail(503,'Şəkli emal etmək mümkün olmadı.'));},10000);
  child.on('error',()=>end(fail(503,'Şəkil xidməti əlçatan deyil.')));child.stdin.on('error',()=>{});
  child.stdout.on('data',c=>{out+=c;});child.on('close',code=>code===0&&out?end():end(fail(400,'Şəkil açılmadı. JPG, PNG və ya WEBP seçin.')));
  child.stdin.end(JSON.stringify({base64:bytes.toString('base64'),kind:'avatar'}));
 }),{busy:()=>fail(503,'Şəkli emal etmək mümkün olmadı.')});
}
const initials=(first,last,login)=>((first?.[0]||login?.[0]||'M')+(last?.[0]||'')).toUpperCase();

// Personal quick replies: each team account keeps its own list (max 50, 500 chars). Create-only schema, no ALTER.
const PERSONAL_SCHEMA=`create table if not exists ${S}team_personal_replies(
 id uuid primary key,
 account_id uuid not null references ${S}team_accounts(id) on delete cascade,
 text text not null check(char_length(text) between 1 and 500),
 created_at timestamptz not null default clock_timestamp());
create index if not exists team_personal_replies_account on ${S}team_personal_replies(account_id,created_at);
revoke all on ${S}team_personal_replies from public;`;
// Owner + every team account: one list per account_key ('owner' or 'team:<uuid>'). Create-only, no ALTER.
// The 4 default replies are copied once per account (seed mark); deleting them all never re-seeds.
const QUICK_SCHEMA=`create table if not exists ${S}account_quick_replies(
 id uuid primary key,
 account_key text not null check(account_key='owner' or account_key ~ '^team:[0-9a-f-]{36}$'),
 text text not null check(char_length(text) between 1 and 500),
 created_at timestamptz not null default clock_timestamp());
create index if not exists account_quick_replies_key on ${S}account_quick_replies(account_key,created_at);
create table if not exists ${S}account_quick_reply_seeds(account_key text primary key,seeded_at timestamptz not null default clock_timestamp());
revoke all on ${S}account_quick_replies from public;revoke all on ${S}account_quick_reply_seeds from public;`;
export const PERSONAL_MAX=50;
// Seed the 4 default texts (and earlier team personal replies) once per account; caller holds the account lock.
async function seedQuickReplies(c,key){
 const seeded=(await c.query(`insert into ${S}account_quick_reply_seeds(account_key) values($1) on conflict do nothing returning account_key`,[key])).rowCount;
 if(seeded){// first open: 4 default texts once, then this account's earlier personal replies (team) — never again after
  const base=Date.now();let i=0;for(const [az] of DEFAULT_TEMPLATES)await c.query(`insert into ${S}account_quick_replies(id,account_key,text,created_at) values($1,$2,$3,to_timestamp($4/1000.0))`,[crypto.randomUUID(),key,az,base+i++]);
  if(key.startsWith('team:'))await c.query(`insert into ${S}account_quick_replies(id,account_key,text,created_at) select gen_random_uuid(),$1,text,clock_timestamp()+(row_number() over(order by created_at,id))*interval '1 millisecond' from ${S}team_personal_replies where account_id=$2::uuid`,[key,key.slice(5)]);}
}
// Server-side scope: the key comes from the session only (owner session → 'owner', team session → its own id).
export const quickReplyKey=actor=>actor?.role==='owner'&&!actor.id?'owner':UUID_RE.test(actor?.id||'')?'team:'+actor.id.toLowerCase():null;
const UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function createTeamV2(getPool,{security=null,encode=encodeAvatar,chat=null,loadCatalog}={}){
 const customerHits=new Map();
 let readyPromise=null;
 const ready=async()=>{const pool=await getPool();if(!readyPromise)readyPromise=(async()=>{
  await ensureSchema(pool,'team-panels-v2',schema);
  await ensureSchema(pool,'order-problem-product-v1',`alter table ${S}order_info_requests add column if not exists product_line_id text`);
  await ensureSchema(pool,'team-personal-replies',PERSONAL_SCHEMA);
  await ensureSchema(pool,'account-quick-replies',QUICK_SCHEMA);
  await ensureSchema(pool,'team-default-seeds-v1','select 1',{seed:async c=>{
   await c.query(`insert into ${S}team_reply_templates(id,text_az,text_en,sort) select gen_random_uuid(),x.a,x.e,x.n from unnest($1::text[],$2::text[]) with ordinality x(a,e,n) where not exists(select 1 from ${S}team_reply_templates)`,[DEFAULT_TEMPLATES.map(x=>x[0]),DEFAULT_TEMPLATES.map(x=>x[1])]);
   await c.query(`insert into ${S}product_reset_links(id,product_match,url) select gen_random_uuid(),'spotify','https://www.spotify.com/password-reset/' where not exists(select 1 from ${S}product_reset_links)`);
   await c.query(`insert into ${S}support_quick_questions(id,text_az,text_en,kind,sort) select gen_random_uuid(),x.a,x.e,x.k,x.n from unnest($1::text[],$2::text[],$3::text[]) with ordinality x(a,e,k,n) where not exists(select 1 from ${S}support_quick_questions)`,[DEFAULT_QUESTIONS.map(x=>x[0]),DEFAULT_QUESTIONS.map(x=>x[1]),DEFAULT_QUESTIONS.map(x=>x[2])]);
  }});
 })().catch(e=>{readyPromise=null;throw e;});await readyPromise;return pool;};
 const publicProfile=(r,login)=>({firstName:r?.first_name||'',lastName:r?.last_name||'',displayName:[r?.first_name,r?.last_name].filter(Boolean).join(' ')||'',initials:initials(r?.first_name,r?.last_name,login),avatarVersion:r?.avatar_version||0,hasAvatar:!!r?.has_avatar,lang:r?.lang||null});
 const audit=(q,actor,action,target,detail={})=>q.query(`insert into ${S}team_audit_log(actor_id,actor_login,actor_role,action,target,detail) values($1,$2,$3,$4,$5,$6)`,[actor.id||null,actor.login,actor.role,action,target||null,JSON.stringify(detail)]);
 const api={
  ready,
  // "Komanda çatı" (own tables, own schema step).
  chat:chat||createTeamChat(getPool,{loadCatalog}),
  chatProblems:createTeamChatProblems(getPool,{security,translate:translateText,author:supportSessionAuthor}),
  async profile(account){const pool=await ready();const r=(await pool.query(`select first_name,last_name,avatar_version,avatar is not null has_avatar,lang from ${S}team_profiles where account_id=$1`,[account.id])).rows[0];const profile=publicProfile(r,account.login);return {...profile,lang:profile.lang||(account.role==='seller'?'en':'az'),key:account.id};},
  async saveProfile(account,b){
   const first=personName(b?.firstName,'Ad'),last=personName(b?.lastName,'Soyad');const pool=await ready();
   await pool.query(`insert into ${S}team_profiles(account_id,first_name,last_name,lang) values($1,$2,$3,$4) on conflict(account_id) do update set first_name=excluded.first_name,last_name=excluded.last_name,updated_at=clock_timestamp()`,[account.id,first,last,account.role==='seller'?'en':'az']);
   return api.profile(account);
  },
  async saveLang(account,lang){if(!LANGS.includes(lang))throw fail(400,'Dil düzgün deyil.');const pool=await ready();await pool.query(`insert into ${S}team_profiles(account_id,lang) values($1,$2) on conflict(account_id) do update set lang=excluded.lang,updated_at=clock_timestamp()`,[account.id,lang]);return {lang};},
  async panelLanguages(){const pool=await ready();return Object.fromEntries((await pool.query(`select account_id,lang from ${S}team_profiles`)).rows.map(row=>[row.account_id,row.lang]));},
  async saveManagedLanguage(id,lang){
   const pool=await ready(),account=(await pool.query(`select id from ${S}team_accounts where id=$1`,[id])).rows[0];
   if(!account)throw fail(404,'Hesab tapılmadı.');
   return api.saveLang(account,lang);
  },
  async saveAvatar(account,bytes){
   if(!bytes?.length)throw fail(400,'Şəkil seçin.');if(bytes.length>AVATAR_MAX)throw fail(413,'Şəkil maksimum 2 MB ola bilər.');
   if(!imageKind(bytes))throw fail(415,'Yalnız JPG, PNG və ya WEBP şəkil yükləyin.');
   const out=await encode(bytes);if(!out?.length||out.length>AVATAR_MAX||imageKind(out)!=='webp')throw fail(400,'Şəkil emal olunmadı.');
   const pool=await ready();
   await pool.query(`insert into ${S}team_profiles(account_id,avatar,avatar_version,lang) values($1,$2,1,$3) on conflict(account_id) do update set avatar=excluded.avatar,avatar_version=${S}team_profiles.avatar_version+1,updated_at=clock_timestamp()`,[account.id,out,account.role==='seller'?'en':'az']);
   return api.profile(account);
  },
  async avatar(accountId){if(accountId==='owner'){const pool=await ready();return (await pool.query(`select avatar from ${S}owner_support_profile where id and avatar is not null`)).rows[0]?.avatar||null;}if(!UUID.test(accountId||''))return null;const pool=await ready();return (await pool.query(`select avatar from ${S}team_profiles where account_id=$1 and avatar is not null`,[accountId])).rows[0]?.avatar||null;},
  // Owner: own display name and photo for support messages (Tənzimləmələr), separate table.
  async ownerProfile(){const pool=await ready();const r=(await pool.query(`select first_name,last_name,avatar_version,avatar is not null has_avatar from ${S}owner_support_profile where id`)).rows[0];return {...publicProfile(r,'MirPanel'),owner:true,key:'owner'};},
  async saveOwnerProfile(b){const first=personName(b?.firstName,'Ad'),last=personName(b?.lastName,'Soyad');const pool=await ready();
   await pool.query(`insert into ${S}owner_support_profile(id,first_name,last_name) values(true,$1,$2) on conflict(id) do update set first_name=excluded.first_name,last_name=excluded.last_name,updated_at=clock_timestamp()`,[first,last]);return api.ownerProfile();},
  async saveOwnerAvatar(bytes){
   if(!bytes?.length)throw fail(400,'Şəkil seçin.');if(bytes.length>AVATAR_MAX)throw fail(413,'Şəkil maksimum 2 MB ola bilər.');
   if(!imageKind(bytes))throw fail(415,'Yalnız JPG, PNG və ya WEBP şəkil yükləyin.');
   const out=await encode(bytes);if(!out?.length||out.length>AVATAR_MAX||imageKind(out)!=='webp')throw fail(400,'Şəkil emal olunmadı.');
   const pool=await ready();await pool.query(`insert into ${S}owner_support_profile(id,avatar,avatar_version) values(true,$1,1) on conflict(id) do update set avatar=excluded.avatar,avatar_version=${S}owner_support_profile.avatar_version+1,updated_at=clock_timestamp()`,[out]);return api.ownerProfile();},
  // Presence: the open panel pings every minute; online = seen within 2 minutes.
  async paidOrderNotices(products){return paidOrderNotices(await ready(),products);},
  async presence(key,leave=false){if(key!=='owner'&&!UUID.test(key||''))return {ok:false};const pool=await ready();
   if(leave)await pool.query(`delete from ${S}team_presence where member_key=$1`,[key]);
   else await pool.query(`insert into ${S}team_presence(member_key) values($1) on conflict(member_key) do update set seen_at=clock_timestamp()`,[key]);return {ok:true};},
  async hours(){const pool=await ready();return readHours(pool);},
  async saveHours(actor,b){const from=hhmm(b?.from),to=hhmm(b?.to);if(!from||!to)throw fail(400,'İş saatını SS:DD formatında yazın.');const pool=await ready();
   await pool.query(`insert into ${S}team_settings(key,value) values('support_hours',$1) on conflict(key) do update set value=excluded.value,updated_at=clock_timestamp()`,[JSON.stringify({from,to})]);await audit(pool,actor,'hours.update',null,{from,to});return {from,to};},
  // Support: remember which team member wrote a staff message (the message itself is stored by the support module).
  async recordAuthor(threadId,clientId,accountId){
   if(!UUID.test(threadId||'')||!UUID.test(clientId||''))return false;const pool=await ready();
   const m=(await pool.query(`select id::text from ${S}support_messages where thread_id=$1 and client_id=$2 and sender='staff'`,[threadId,clientId])).rows[0];if(!m)return false;
   await pool.query(`insert into ${S}team_support_authors(message_id,account_id) values($1,$2) on conflict(message_id) do nothing`,[m.id,accountId]);return true;
  },
  // Personal quick replies: every query is scoped to the caller's own account id.
  // Quick replies: every query is scoped to the caller's own account_key (default deny).
  async personalReplies(actor){const key=quickReplyKey(actor);if(!key)throw fail(403,'Hazır mesajlar üçün hesab təsdiqlənmədi.');const pool=await ready();
   const c=await pool.connect();
   try{await c.query('begin');await c.query('select pg_advisory_xact_lock(hashtext($1))',['quick-replies:'+key]);
    await seedQuickReplies(c,key);
    const rows=(await c.query(`select id,text from ${S}account_quick_replies where account_key=$1 order by created_at,id limit ${PERSONAL_MAX+10}`,[key])).rows;
    await c.query('commit');return rows;
   }catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}
  },
  async savePersonalReply(actor,id,b){
   const key=quickReplyKey(actor);if(!key)throw fail(403,'Hazır mesajlar üçün hesab təsdiqlənmədi.');
   if(typeof b?.text==='string'&&b.text.trim().length>500)throw fail(400,'Mesaj maksimum 500 simvol ola bilər.','QUICK_REPLY_LENGTH');
   const value=text(b?.text,500,'Mesaj'),request=UUID.test(b?.requestId||'')?b.requestId.toLowerCase():null;const pool=await ready();
   if(id){if(!UUID.test(id))throw fail(400,'Mesaj ID-si düzgün deyil.');const r=await pool.query(`update ${S}account_quick_replies set text=$3 where id=$1 and account_key=$2`,[id,key,value]);if(!r.rowCount)throw fail(404,'Mesaj tapılmadı.');return {id,text:value};}
   const c=await pool.connect();
   try{await c.query('begin');await c.query("set local lock_timeout='3s'");await c.query('select pg_advisory_xact_lock(hashtext($1))',['quick-replies:'+key]);
    await seedQuickReplies(c,key);
    // The same window pressed again (answer lost, double press): one message, with the text as it is now.
    if(request){
     const again=(await c.query(`update ${S}account_quick_replies set text=$3 where id=$1 and account_key=$2`,[request,key,value])).rowCount;
     if(again){await c.query('commit');return {id:request,text:value};}
     if((await c.query(`select 1 from ${S}account_quick_replies where id=$1`,[request])).rowCount)throw fail(409,'Mesaj saxlanmadı. Yenidən cəhd edin.');
    }
    const duplicate=(await c.query(`select id,text from ${S}account_quick_replies where account_key=$1 and text=$2 order by created_at,id limit 1`,[key,value])).rows[0];
    if(duplicate){await c.query('commit');return duplicate;}
    const n=(await c.query(`select count(*)::int n from ${S}account_quick_replies where account_key=$1`,[key])).rows[0].n;
    if(n>=PERSONAL_MAX)throw fail(400,'Ən çox '+PERSONAL_MAX+' hazır mesaj saxlamaq olar. Əvvəl birini silin.','QUICK_REPLY_LIMIT');
    const nid=request||crypto.randomUUID();await c.query(`insert into ${S}account_quick_replies(id,account_key,text) values($1,$2,$3)`,[nid,key,value]);await c.query('commit');return {id:nid,text:value};
   }catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}
  },
  async removePersonalReply(actor,id){const key=quickReplyKey(actor);if(!key)throw fail(403,'Hazır mesajlar üçün hesab təsdiqlənmədi.');if(!UUID.test(id||''))throw fail(400,'Mesaj ID-si düzgün deyil.');const pool=await ready();const r=await pool.query(`delete from ${S}account_quick_replies where id=$1 and account_key=$2`,[id,key]);if(!r.rowCount)throw fail(404,'Mesaj tapılmadı.');return {ok:true};},
  // Templates (team reads; owner manages).
  async templates(){const pool=await ready();return (await pool.query(`select id,text_az "az",text_en "en",sort from ${S}team_reply_templates order by sort,created_at`)).rows;},
  async saveTemplate(actor,id,b){const az=text(b?.az,500,'AZ mətn'),en=text(b?.en,500,'EN mətn'),sort=Number.isSafeInteger(b?.sort)?b.sort:0;const pool=await ready();
   if(id){if(!UUID.test(id))throw fail(400,'Şablon ID-si düzgün deyil.');const r=await pool.query(`update ${S}team_reply_templates set text_az=$2,text_en=$3,sort=$4 where id=$1`,[id,az,en,sort]);if(!r.rowCount)throw fail(404,'Şablon tapılmadı.');await audit(pool,actor,'template.update',id);return {id};}
   const nid=crypto.randomUUID();await pool.query(`insert into ${S}team_reply_templates(id,text_az,text_en,sort) values($1,$2,$3,coalesce($4,(select coalesce(max(sort),0)+1 from ${S}team_reply_templates)))`,[nid,az,en,Number.isSafeInteger(b?.sort)?b.sort:null]);await audit(pool,actor,'template.create',nid);return {id:nid};},
  async removeTemplate(actor,id){if(!UUID.test(id||''))throw fail(400,'Şablon ID-si düzgün deyil.');const pool=await ready();const r=await pool.query(`delete from ${S}team_reply_templates where id=$1`,[id]);if(!r.rowCount)throw fail(404,'Şablon tapılmadı.');await audit(pool,actor,'template.delete',id);return {ok:true};},
  // Customer widget quick questions (public read; owner manages).
  async questions(){const pool=await ready();return (await pool.query(`select id,text_az "az",text_en "en",kind,sort from ${S}support_quick_questions order by sort,created_at`)).rows;},
  async saveQuestion(actor,id,b){const az=text(b?.az,160,'AZ mətn'),en=text(b?.en,160,'EN mətn'),kind=b?.kind==='operator'?'operator':'question';const pool=await ready();
   if(id){if(!UUID.test(id))throw fail(400,'Sual ID-si düzgün deyil.');const r=await pool.query(`update ${S}support_quick_questions set text_az=$2,text_en=$3,kind=$4 where id=$1`,[id,az,en,kind]);if(!r.rowCount)throw fail(404,'Sual tapılmadı.');await audit(pool,actor,'question.update',id);return {id};}
   const nid=crypto.randomUUID();await pool.query(`insert into ${S}support_quick_questions(id,text_az,text_en,kind,sort) values($1,$2,$3,$4,(select coalesce(max(sort),0)+1 from ${S}support_quick_questions))`,[nid,az,en,kind]);await audit(pool,actor,'question.create',nid);return {id:nid};},
  async removeQuestion(actor,id){if(!UUID.test(id||''))throw fail(400,'Sual ID-si düzgün deyil.');const pool=await ready();const r=await pool.query(`delete from ${S}support_quick_questions where id=$1`,[id]);if(!r.rowCount)throw fail(404,'Sual tapılmadı.');await audit(pool,actor,'question.delete',id);return {ok:true};},

  // "Problem bildir": the order is NOT cancelled and no money moves. Only a new info-request row is written.
  async report(actor,order,b){
   const noAccess=b?.reason==='no_access',reason=noAccess?'other':b?.reason;if(!PROBLEM_REASONS[reason])throw fail(400,'Səbəb seçin.');
   let note=noAccess?NO_ACCESS_NOTE:['other','password'].includes(reason)?text(b?.note,500,'Qeyd'):(b?.note?String(b.note).trim().slice(0,500)||null:null);
   if(reason==='password'&&/\b(?:http|ftp):\/\//i.test(note))throw fail(400,'Link https:// ilə başlamalıdır.');
   const pool=await ready();if(actor.role==='seller'&&spotifyOwnOrder(order))await ensureSpotifyClaims(pool);const c=await pool.connect();
   const orderCode=order.order_code||order.orderCode||'';
   try{
    await c.query('begin');
    await c.query('select pg_advisory_xact_lock(hashtextextended($1,927101))',[String(order.id)]);
    const locked=(await c.query(`select id,status,created_at,completed_at,payment_confirmed,product_id,product_title,plan_name,quantity,checkout_snapshot,to_jsonb(o)->>'payment_source' payment_source,to_jsonb(o)->>'approved_at' approved_at,to_jsonb(o)->'fulfillment_cancellation' fulfillment_cancellation,to_jsonb(o)->>'fulfillment_hold' fulfillment_hold from public.payment_orders o where id=$1 for update`,[order.id])).rows[0];
    const choices=problemProducts(locked);
    const selection=selectProblemProduct(locked,b?.productLineId??(actor.role==='seller'&&spotifyOwnOrder(locked)&&new Set(choices.map(x=>x.index)).size===1?choices[0]?.id:null));
    const shared=actor.role==='seller'&&spotifyOwnOrder(locked,selection.index);
    if(actor.role==='seller'&&choices.length>1&&!shared)throw fail(403,'Çoxməhsullu sifariş üçün adminə müraciət edin.');
    const pair=shared?await spotifyPair(c):[];
    const claim=shared?(await spotifyClaimRows(c,[order.id])).get(order.id):null;
    if(shared){
     const visibility=spotifyVisibility(locked,claim,pair,actor.id,Date.now());
     if(!visibility.visible||visibility.state.takenBy!==actor.id||reason!=='password')throw fail(403,'Take the Spotify order and select Wrong password');
     note='Spotify şifrəniz yanlışdır, zəhmət olmasa yeni şifrəni göndərin.';
    }
    const product=selection.title||order.product_title||order.productTitle||null;
    const id=b?.requestId??crypto.randomUUID();if(!UUID.test(id))throw fail(400,'Sorğu ID-si düzgün deyil.');
    const replay=(await c.query(`select order_id,requested_role,requested_by,reason,status from ${S}order_info_requests where id=$1`,[id])).rows[0];
    if(replay){if(replay.order_id!==order.id||replay.requested_role!==actor.role||replay.requested_by!==actor.login)throw fail(409,'Sorğu ID-si artıq istifadə olunub.');await c.query('commit');return {id,orderId:order.id,status:replay.status,statusLabel:replay.reason==='password'?PASSWORD_WAIT_LABEL:INFO_STATUS.waiting_customer,reason:replay.reason,duplicate:true};}
    if(pair.length&&!claim?.waiting)await changeSpotifyClaim(c,locked,pair,actor.id,'password');
    const owner=(await c.query(`select user_id from ${S}community_order_owners where order_id=$1`,[order.id])).rows[0]?.user_id||null;
    if(reason==='password'){
     const stored=(await c.query(`select id,status,completed_at,checkout_snapshot,product_id,product_title,plan_name,quantity,to_jsonb(o)->'fulfillment_cancellation' fulfillment_cancellation from public.payment_orders o where id=$1 for update`,[order.id])).rows[0];
     if(!owner)throw fail(409,'Sifariş müştəri hesabına bağlı deyil.');
     if(!stored||isClosedPasswordOrder(stored)&&!(actor.role==='seller'&&await sellerCorrectionDelivery(c,stored,actor.id,security)))throw fail(409,'Bu sifariş artıq bağlanıb.');
     if(actor.role==='seller'&&await sellerAssignedElsewhere(c,order.id,actor.id,shared?selection.index:null,{ignoreReporter:shared,productId:shared&&deliveryLines(locked).length>1?'spotify':null}))throw fail(403,'Bu sifariş sizə aid deyil.');
    }
    const {rows:[{since}]}=await c.query(`select min(coalesce(problem_requested_at,created_at)) since
      from ${S}order_info_requests where order_id=$1 and status='waiting_customer'`,[order.id]);
    await c.query(`update ${S}order_info_requests set status='resolved',updated_at=clock_timestamp() where order_id=$1 and status<>'resolved'`,[order.id]);
    const {rows:[request]}=await c.query(`insert into ${S}order_info_requests(id,order_id,user_id,reason,note,requested_by,requested_role,problem_requested_at,product_line_id) values($1,$2,$3,$4,$5,$6,$7,coalesce($9::timestamptz,clock_timestamp()),$8) returning created_at`,[id,order.id,owner,reason,note,actor.login,actor.role,selection.id,since]);
    if(owner)await c.query(`insert into ${S}customer_order_mail(event_key,order_id) values($1,$2) on conflict do nothing`,[(reason==='password'?'password-correction:':'order-problem:')+id,order.id]);
    const resetLink=reason==='password'?await api.resetLinkFor(product,c):null;
    await audit(c,actor,'order.problem',order.id,{reason,reasonLabel:reasonLabels(reason,note).az,orderCode:orderCode||null,customerLinked:!!owner});
    await c.query('commit');
    // Open chats draw the card at once. The report is already saved, so a failure here changes nothing.
    if(owner)await notifyCustomerThread(c,owner).catch(()=>{});
    return {queuedMail:!!owner,product,id,orderId:order.id,userId:owner,createdAt:request.created_at,status:'waiting_customer',statusLabel:reason==='password'?PASSWORD_WAIT_LABEL:INFO_STATUS.waiting_customer,reason,reasonLabel:reasonLabels(reason,note).az,notice:customerNotice(reason,{product,resetLink,note,requestedRole:actor.role}),link:orderLink(orderCode)};
   }catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}
  },
  // Completion follows the actual delivery. Problem reports still follow the audit entry.
  async orderActors(orderIds,{includeCompleted=true}={}){
   const ids=(orderIds||[]).filter(x=>UUID.test(x));if(!ids.length)return {};const pool=await ready();
   const {rows}=await pool.query(`select distinct on (l.target,l.action) l.target,l.action,l.actor_role,l.actor_login,nullif(trim(concat_ws(' ',p.first_name,p.last_name)),'') name,l.created_at
    from ${S}team_audit_log l left join ${S}team_profiles p on p.account_id=l.actor_id where l.target=any($1::text[]) and l.action in ('order.delivery','order.problem') order by l.target,l.action,l.created_at desc`,[ids]);
   const out={};for(const r of rows)if(r.action==='order.problem')(out[r.target]??={}).reportedBy=r.actor_role==='owner'?'Admin':(r.name||r.actor_login);
   if(includeCompleted){
    const claims=await spotifyClaimRows(pool,ids);
    if(claims.size){const pair=await spotifyPair(pool),name=id=>{const p=pair.find(a=>a.id===id);return p?p.login.charAt(0).toUpperCase()+p.login.slice(1):null;};
     for(const [id,value] of claims){const v=value.delivered?value:spotifyClaimTransition(value,pair,null,'expire',Date.now());(out[id]??={}).spotifyClaim={handler:name(v.takenBy),deadlineAt:v.deadlineAt,waiting:v.waiting,history:(v.history||[]).map(event=>({action:event.action,at:event.at,actor:name(event.actor),other:name(event.other),...(event.endsOn?{endsOn:azDay(event.endsOn)}:{})}))};}
    }
   }
   if(!includeCompleted)return out;
   const {rows:orders}=await pool.query(`select id,status,payment_confirmed,product_id,quantity,checkout_snapshot,completed_at,
    to_jsonb(o)->'fulfillment_cancellation' fulfillment_cancellation from public.payment_orders o where id=any($1::uuid[])`,[ids]);
   const waits=await activeWaits(pool,orders);
   for(const [id,endsOn] of waits)if(endsOn>bakuDate()&&out[id]?.spotifyClaim)Object.assign(out[id].spotifyClaim,{wait:waitTeamText(endsOn),...(out[id].spotifyClaim.handler?{deadlineAt:null}:{})});
   const records=await completionActors(pool,ids);
   for(const order of orders){
    const deliveries=records.get(order.id)??[];
    if(deliveryStatus(order,deliveries)!=='completed'&&!(order.status==='completed'&&!order.fulfillment_cancellation))continue;
    const last=deliveries.at(-1);
    const legacy=rows.find(r=>r.target===order.id&&r.action==='order.delivery'&&last&&Math.abs(+new Date(r.created_at)-+new Date(last.delivered_at))<5000);
    (out[order.id]??={}).completedBy=last?.name||(legacy?.actor_role==='staff'?(legacy.name||legacy.actor_login):'Admin');
    if(!last?.name&&/:auto$/.test(last?.actor||''))out[order.id].automatic=true;
   }
   return out;
  },
  // Owner panel notice: problem reports newer than the given audit id (who, which order, which reason).
  async problemFeed(after=0){const pool=await ready();const n=Number.isSafeInteger(Number(after))?Number(after):0;
   const {rows}=await pool.query(`select l.id::text id,l.actor_role,l.actor_login,nullif(trim(concat_ws(' ',p.first_name,p.last_name)),'') name,l.detail->>'orderCode' order_code,l.detail->>'reasonLabel' reason,l.created_at from ${S}team_audit_log l left join ${S}team_profiles p on p.account_id=l.actor_id where l.action='order.problem' and l.id>$1 order by l.id desc limit 20`,[n]);
   return rows.map(r=>({id:r.id,by:r.actor_role==='owner'?'Admin':(r.name||r.actor_login),orderCode:r.order_code,reason:r.reason,at:r.created_at}));},
  // Owner settings: password-reset link per product ("spotify" matches every product whose title contains it).
  async resetLinkFor(product,q=null){const pool=q||await ready();const title=String(product||'').toLowerCase();if(!title)return null;
   const {rows}=await pool.query(`select url from ${S}product_reset_links where position(lower(product_match) in $1)>0 order by char_length(product_match) desc limit 1`,[title]);return rows[0]?.url||null;},
  async passwordDefaults(order,id=null){
   const products=problemProducts(order);
   const selected=id==null?products[0]:selectProblemProduct(order,id);
   const pool=await ready(),product=String(selected?.title||order.product_title||order.productTitle||'');
   const row=(await pool.query(`select url,notice_text from ${S}product_reset_links where position(lower(product_match) in lower($1))>0 order by char_length(product_match) desc limit 1`,[product])).rows[0];
   return {products,note:row?.notice_text||passwordNote(isSpotify(product)?SPOTIFY_RESET:securePasswordUrl(row?.url||''))};
  },
  async resetLinks(){const pool=await ready();return (await pool.query(`select id,product_match "product",url,notice_text from ${S}product_reset_links order by product_match`)).rows;},
  async saveResetLink(actor,id,b){const product=text(b?.product,80,'Məhsul').toLowerCase();const url=String(b?.url||'').trim(),notice=b?.notice==null?null:text(b.notice,500,'Qeyd');
   if(!/^https:\/\/[^\s<>"']{4,390}$/.test(url))throw fail(400,'Link https:// ilə başlamalıdır.');if(notice&&/\b(?:http|ftp):\/\//i.test(notice))throw fail(400,'Link https:// ilə başlamalıdır.');if(product.length<2)throw fail(400,'Məhsul adı ən azı 2 simvol olmalıdır.');const pool=await ready();
   try{if(id){if(!UUID.test(id))throw fail(400,'ID düzgün deyil.');const r=await pool.query(`update ${S}product_reset_links set product_match=$2,url=$3,notice_text=$4,updated_at=clock_timestamp() where id=$1`,[id,product,url,notice]);if(!r.rowCount)throw fail(404,'Link tapılmadı.');await audit(pool,actor,'reset-link.update',id,{product});return {id};}
    const nid=crypto.randomUUID();await pool.query(`insert into ${S}product_reset_links(id,product_match,url,notice_text) values($1,$2,$3,$4)`,[nid,product,url,notice]);await audit(pool,actor,'reset-link.create',nid,{product});return {id:nid};}
   catch(e){if(e.code==='23505')throw fail(409,'Bu məhsul üçün link artıq var.');throw e;}},
  async removeResetLink(actor,id){if(!UUID.test(id||''))throw fail(400,'ID düzgün deyil.');const pool=await ready();const r=await pool.query(`delete from ${S}product_reset_links where id=$1`,[id]);if(!r.rowCount)throw fail(404,'Link tapılmadı.');await audit(pool,actor,'reset-link.delete',id);return {ok:true};},
  bellItems:async userId=>infoBellItems(await ready(),userId),
  readBell:async(userId,id)=>readInfoBell(await ready(),userId,id),
  // Open request for staff / seller / owner views. Updated values are decrypted only for delivery.
  async states(orderIds,{reveal=false,history=false}={}){
   const ids=(orderIds||[]).filter(x=>UUID.test(x));if(!ids.length)return {};const pool=await ready();
   const {rows}=await pool.query(`select r.id,r.order_id,r.status,r.reason,r.note,r.update_cipher,r.updated_fields,r.requested_by,r.created_at,r.updated_at,r.customer_responded_at,seen.read_at,o.status order_status,o.completed_at,to_jsonb(o)->'fulfillment_cancellation' fulfillment_cancellation from ${S}order_info_requests r join public.payment_orders o on o.id=r.order_id left join ${S}order_info_reads seen on seen.request_id=r.id where r.order_id=any($1::uuid[]) and r.status<>'resolved'`,[ids]);
   const out={};for(const r of rows){let values=null;if(reveal&&r.update_cipher&&security&&!isClosedPasswordOrder({...r,status:r.order_status})){try{values=JSON.parse(security.decryptSecret(r.update_cipher));}catch{values=null;}}
    out[r.order_id]={id:r.id,status:r.status,presentation:customerStatus(r.status),statusLabel:r.status==='customer_updated'&&r.reason==='password'?PASSWORD_UPDATE_LABEL:r.reason==='password'?PASSWORD_WAIT_LABEL:INFO_STATUS[r.status],reason:r.reason,reasonLabel:reasonLabels(r.reason,r.note),note:r.note,requestedBy:r.requested_by,customerUpdated:r.status==='customer_updated',updatedFields:r.updated_fields,...(values?{values}:{}),createdAt:r.created_at,readAt:r.read_at,updatedAt:r.customer_responded_at||r.updated_at};}
   if(history){const sent=await pool.query(`select r.id,r.order_id,r.created_at,coalesce(nullif(trim(case when r.requested_role='owner' then concat_ws(' ',op.first_name,op.last_name) else concat_ws(' ',p.first_name,p.last_name) end),''),case when r.requested_role='owner' then 'Admin' else r.requested_by end) actor_name,m.event_key,m.state,m.reason,m.provider_id
    from ${S}order_info_requests r left join ${S}team_accounts a on a.login=r.requested_by left join ${S}team_profiles p on p.account_id=a.id left join ${S}owner_support_profile op on op.id and r.requested_role='owner'
    left join ${S}customer_order_mail m on m.event_key=(case when r.reason='password' then 'password-correction:' else 'order-problem:' end)||r.id::text
    where r.order_id=any($1::uuid[]) order by r.created_at desc`,[ids]);
    for(const x of sent.rows)(out[x.order_id]??={historyOnly:true}).history??=[];
    for(const x of sent.rows)out[x.order_id].history.push({id:x.id,createdAt:x.created_at,by:x.actor_name,state:x.state==='accepted'&&x.provider_id?(String(x.reason||'').match(/BOUNCED|COMPLAINED|SUPPRESSED|FAILED/)?'failed':'sent'):x.state==='failed'||x.state==='uncertain'?'failed':x.state?'pending':'unknown',retryKey:retryAllowed({...x,source:'customer'})?x.event_key:null});
   }
   return out;
  },
  // Customer side: own open requests, and sending the new details (encrypted, replaces the old values on delivery).
  async passwordReview(orderId,sellerId=null){
   const pool=await ready(),o=(await pool.query(`select o.*,r.id request_id,r.update_cipher,r.product_line_id from public.payment_orders o
    join ${S}order_info_requests r on r.order_id=o.id and r.reason='password' and r.status='customer_updated' where o.id=$1`,[orderId])).rows[0];
   if(!o||!security)return null;
   if(o.product_line_id&&problemProducts(o).length!==1)return {masked:true};
   if(isClosedPasswordOrder(o)||sellerId&&await correctionRequestSeller(pool,orderId)!==sellerId)
    return {spotify:isSpotify(o.product_title),previous:'••••',current:'••••',masked:true};
   const {rows}=await pool.query(`select update_cipher from ${S}order_info_requests where order_id=$1 and id<>$2
    and reason='password' and update_cipher is not null order by created_at desc limit 20`,[orderId,o.request_id]);
   const values=row=>{try{return JSON.parse(security.decryptSecret(row.update_cipher));}catch{return {};}};
   const current=values(o),history=rows.map(values),original=passwordAccount(o,security);
   const previous=key=>history.find(entry=>entry[key])?.[key]||original?.[key]||null;
   return {spotify:isSpotify(o.product_title),previous:previous('password'),current:current.password||null,
    ...(current.email?{email:{previous:previous('email'),current:current.email}}:{})};
  },
  async customerRequests(userId){if(!userId)return [];const pool=await ready();
   const {rows}=await pool.query(`select r.id,r.order_id,r.reason,r.note,r.status,r.requested_role,r.product_line_id,r.created_at,seen.read_at,
    o.order_code,o.product_title,o.product_id,o.plan_name,o.quantity,jsonb_build_object('cartVersion',o.checkout_snapshot->'cartVersion','items',coalesce((select jsonb_agg(jsonb_build_object('title',i->'title','planName',i->'planName','quantity',i->'quantity') order by ord) from jsonb_array_elements(case when jsonb_typeof(o.checkout_snapshot->'items')='array' then o.checkout_snapshot->'items' else '[]'::jsonb end) with ordinality as item(i,ord)),'[]'::jsonb)) checkout_snapshot,o.status order_status,o.completed_at,to_jsonb(o)->'fulfillment_cancellation' fulfillment_cancellation,(select l.url from ${S}product_reset_links l where position(lower(l.product_match) in lower(coalesce(o.product_title,'')))>0 order by char_length(l.product_match) desc limit 1) reset_link from ${S}order_info_requests r join public.payment_orders o on o.id=r.order_id left join ${S}order_info_reads seen on seen.request_id=r.id where (r.user_id is null or r.user_id=$1) and exists(select 1 from ${S}community_order_owners l where l.order_id=o.id and l.user_id=$1) and r.status<>'resolved' order by r.updated_at desc limit 20`,[userId]);
   const visible=[];
   for(const r of rows){
    const order={...r,id:r.order_id,status:r.order_status};
    if(!isClosedPasswordOrder(order)||r.reason==='password'&&r.requested_role==='seller'&&await sellerCorrectionDelivery(pool,order,await correctionRequestSeller(pool,r.order_id),security))visible.push(r);
   }
   return visible.map(row=>{const line=recordedProblemProduct({...row,id:row.order_id},row.product_line_id);
    const r=line?{...row,product_title:line.title,plan_name:line.plan}:row;
    const notice=customerNotice(r.reason,{product:r.product_title,resetLink:r.reset_link,note:r.note,requestedRole:r.requested_role});
    return {id:r.id,productLineId:r.product_line_id,orderId:r.order_id,orderCode:r.order_code,status:r.status,createdAt:r.created_at,readAt:r.read_at,...(isClosedPasswordOrder({...r,status:r.order_status})?{deliveryCorrection:true}:{}),customerStatus:customerStatus(r.status,r.reason).status,statusLabel:customerStatus(r.status,r.reason).label,product:r.product_title,reason:r.reason,...(r.reason==='password'?{spotify:isSpotify(r.product_title)}:{}),parts:passwordNoticeParts(r.reason!=='password'&&r.note&&!notice.includes(r.note)?notice+'\n'+r.note:notice),reasonLabel:reasonLabels(r.reason,r.note).az,reasonLabels:reasonLabels(r.reason,r.note),message:notice,fields:isNoAccess(r.reason,r.note)?NO_ACCESS.fields:PROBLEM_REASONS[r.reason].fields};});},
  async customerUpdate(userId,orderId,b){
   if(!userId)throw fail(401,'Hesabınıza daxil olun.');if(!UUID.test(orderId||''))throw fail(404,'Sifariş tapılmadı.');if(!security)throw fail(503,'Məlumat hazırda qəbul edilmir.');
   // At most 5 answers per customer per hour.
   const now=Date.now(),hits=(customerHits.get(userId)||[]).filter(t=>now-t<3600000);
   if(hits.length>=5)throw fail(429,'Çox cəhd etdiniz. Bir saat sonra yenidən yoxlayın.');hits.push(now);customerHits.set(userId,hits);
   if(customerHits.size>5000)customerHits.delete(customerHits.keys().next().value);
   const pool=await ready(),c=await pool.connect();
   try{
    await c.query('begin');
    // Only the order's owner (user_id) can answer; another account gets 403.
    await c.query('select id from public.payment_orders where id=$1 for update',[orderId]);
    const r=(await c.query(`select id,user_id,reason,note,status,requested_role,product_line_id from ${S}order_info_requests where order_id=$1 and status<>'resolved' for update`,[orderId])).rows[0];
    const owner=(await c.query(`select o.id,o.status,o.completed_at,o.quantity,o.checkout_snapshot,to_jsonb(o)->'fulfillment_cancellation' fulfillment_cancellation from public.payment_orders o join ${S}community_order_owners l on l.order_id=o.id and l.user_id=$2 where o.id=$1`,[orderId,userId])).rows[0];
    if(!owner||r?.user_id!=null&&r.user_id!==userId)throw fail(404,'Sifariş tapılmadı.');
    if(!r||isClosedPasswordOrder(owner)&&!(r.reason==='password'&&r.requested_role==='seller'&&await sellerCorrectionDelivery(c,owner,await correctionRequestSeller(c,orderId),security)))throw fail(409,'Sorğu artıq bağlanıb.');
    if(b?.productLineId!=null&&b.productLineId!==r.product_line_id)throw fail(400,'Bu məhsul üçün məlumat tələb olunmayıb.');
    if(r.status!=='waiting_customer')throw fail(409,'Məlumatınız artıq göndərilib.');
    if(b?.requestId!=null&&b.requestId!==r.id)throw fail(409,'Daha yeni sorğu var. Səhifəni yeniləyin.');
    const fields=r.reason==='password'?['password','email']:PROBLEM_REASONS[r.reason].fields,values={};
    for(const f of fields){const v=b?.[f];if(v==null||v==='')continue;const s=String(v).trim();if(!s||s.length>200||/[\u0000-\u001f]/.test(s))throw fail(400,'Məlumat düzgün deyil.');if(f==='email'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))throw fail(400,'E-poçt ünvanı düzgün deyil.');values[f]=s;}
    const note=b?.note?String(b.note).trim().slice(0,500):'';if(note)values.note=note;
    // "Other" asks a question of its own: the written answer is the information.
    const answered=note&&r.reason==='other'&&!isNoAccess(r.reason,r.note);
    if((!Object.keys(values).some(key=>key!=='note')&&!answered&&fields.length)||(r.reason==='password'&&!values.password))throw fail(400,'Yeni məlumatı yazın.');
    if(r.product_line_id)values.productLineId=r.product_line_id;
    await c.query(`update ${S}order_info_requests set status='customer_updated',update_cipher=$2,updated_fields=$3,updated_at=clock_timestamp(),customer_responded_at=clock_timestamp(),user_id=coalesce(user_id,$4) where id=$1`,[r.id,security.encryptSecret(JSON.stringify(values)),JSON.stringify(Object.keys(values).filter(k=>k!=='note'&&k!=='productLineId')),userId]);
    const claim=(await spotifyClaimRows(c,[orderId])).get(orderId);
    if(claim?.waiting)await changeSpotifyClaim(c,{id:orderId},[],null,'reply');
    await audit(c,{id:null,login:'müştəri',role:'customer'},'order.customer-update',orderId,{fields:Object.keys(values).filter(k=>k!=='note'&&k!=='productLineId'),reason:r.reason});
    await c.query('commit');
    await notifyCustomerThread(c,userId).catch(()=>{});
    return {ok:true,status:'customer_updated',customerStatus:'delivery_waiting',statusLabel:r.reason==='password'?'Hazırlanır':'Təhvil gözlənilir'};
   }catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}
  },
  async resolve(actor,orderId){if(!UUID.test(orderId||''))return;const pool=await ready();const r=await pool.query(`update ${S}order_info_requests set status='resolved',updated_at=clock_timestamp() where order_id=$1 and status<>'resolved'`,[orderId]);if(r.rowCount)await audit(pool,actor,'order.info-resolved',orderId);}
 };
 return api;
}

const hhmm=v=>{const m=/^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(v||'').trim());return m?m[0]:null;};
export const DEFAULT_HOURS={from:'10:00',to:'00:00'};
async function readHours(q){if(!(await q.query(`select to_regclass('${S}team_settings') t`)).rows[0].t)return {...DEFAULT_HOURS};const v=(await q.query(`select value from ${S}team_settings where key='support_hours'`)).rows[0]?.value;return hhmm(v?.from)&&hhmm(v?.to)?{from:v.from,to:v.to}:{...DEFAULT_HOURS};}
// Baku time (UTC+4, no DST). "to" 00:00 means midnight; a window may cross midnight.
export function withinHours(h,now=Date.now()){const d=new Date(now+4*3600000),m=d.getUTCHours()*60+d.getUTCMinutes(),n=x=>{const [a,b]=x.split(':').map(Number);return a*60+b;};const f=n(h.from),t=n(h.to);if(f===t)return true;return f<t?m>=f&&m<t:m>=f||m<t;}
// Header of the customer widget: who answers, their photo and whether they are online now.
export async function supportOperator(q,key,now=Date.now()){
 const hours=await readHours(q);let seen=false;
 if(key&&(await q.query(`select to_regclass('${S}team_presence') t`)).rows[0].t)seen=!!(await q.query(`select 1 from ${S}team_presence where member_key=$1 and seen_at>clock_timestamp()-interval '2 minutes'`,[key])).rowCount;
 return {hours:hours.from+'–'+hours.to,online:seen&&withinHours(hours,now)};
}
// Owner messages (staff messages by the owner's own account): owner name/photo from Tənzimləmələr.
export async function ownerAuthor(q){
 if(!(await q.query(`select to_regclass('${S}owner_support_profile') t`)).rows[0].t)return {key:'owner',name:'MirPanel',initials:'M',avatar:null};
 const r=(await q.query(`select first_name,last_name,avatar_version,(avatar is not null) has_avatar from ${S}owner_support_profile where id`)).rows[0];
 const name=[r?.first_name,r?.last_name].filter(Boolean).join(' ');
 return {key:'owner',name:name||'MirPanel',initials:initials(r?.first_name,r?.last_name,'M'),avatar:r?.has_avatar?'/api/team/avatar/owner?v='+r.avatar_version:null};
}
// Names and avatars of team members for staff messages in a transcript. Never returns login or Gmail.
export async function supportSessionAuthor(q,key){
 if(key==='owner')return ownerAuthor(q);
 if(!UUID.test(key||'')||!(await q.query(`select to_regclass('${S}team_profiles') t`)).rows[0].t)return null;
 const p=(await q.query(`select first_name,last_name,avatar_version,avatar is not null has_avatar from ${S}team_profiles where account_id=$1`,[key])).rows[0];
 if(!p)return null;
 return {key,name:[p.first_name,p.last_name].filter(Boolean).join(' ')||'Əməkdaş',avatar:p.has_avatar?'/api/team/avatar/'+key+'?v='+p.avatar_version:null};
}
export async function teamAuthors(q,messageIds){
 const ids=(messageIds||[]).map(String).filter(Boolean);if(!ids.length)return new Map();
 if(!(await q.query(`select to_regclass('${S}team_support_authors') t`)).rows[0].t)return new Map();
 const {rows}=await q.query(`select m.id::text message_id,k.account_id,p.first_name,p.last_name,p.avatar_version,p.avatar is not null has_avatar
   from ${S}support_messages m left join ${S}team_support_authors a on a.message_id=m.id::text
   cross join lateral (select coalesce(m.team_author_id,a.account_id::text) account_id) k
   left join ${S}team_profiles p on p.account_id::text=k.account_id
   where m.id=any($1::uuid[]) and k.account_id is not null and k.account_id<>'owner'`,[ids]);
 return new Map(rows.map(r=>[r.message_id,{key:r.account_id,name:[r.first_name,r.last_name].filter(Boolean).join(' ')||'MirPanel komandası',initials:initials(r.first_name,r.last_name,'M'),avatar:r.has_avatar?'/api/team/avatar/'+r.account_id+'?v='+r.avatar_version:null}]));
}

// Customer bell (/api/community/notifications): open requests that wait for the customer.
const infoReady=async q=>!!(await q.query(`select to_regclass('${S}order_info_reads') t`)).rows[0].t;
export async function infoBellItems(q,userId){
 if(!userId||!await infoReady(q))return {unread:0,items:[]};
 const {rows}=await q.query(`select r.id,r.reason,r.created_at,x.read_at,o.order_code,o.product_title from ${S}order_info_requests r join public.payment_orders o on o.id=r.order_id left join ${S}order_info_reads x on x.request_id=r.id where (r.user_id is null or r.user_id=$1) and exists(select 1 from ${S}community_order_owners l where l.order_id=o.id and l.user_id=$1) and r.status='waiting_customer' order by r.created_at desc limit 20`,[userId]);
 return {unread:rows.filter(r=>!r.read_at).length,items:rows.map(r=>({messageId:'info:'+r.id,createdAt:r.created_at,readAt:r.read_at,kind:'info',text:'Sifariş №'+r.order_code+': '+PROBLEM_REASONS[r.reason].az+' — təsdiqiniz gözlənilir',product:r.product_title||'',href:orderLink(r.order_code)}))};
}
export async function readInfoBell(q,userId,messageId){
 const id=String(messageId||'').slice(5);if(!userId||!UUID.test(id)||!await infoReady(q))return;
 await q.query(`insert into ${S}order_info_reads(request_id) select r.id from ${S}order_info_requests r where r.id=$1 and (r.user_id is null or r.user_id=$2) and exists(select 1 from ${S}community_order_owners l where l.order_id=r.order_id and l.user_id=$2) on conflict do nothing`,[id,userId]);
}
