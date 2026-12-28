import {ensureSchema} from './schema-setup.mjs';

const T='mirpanel_community.customer_profile_settings';
const fail=(status,message)=>Object.assign(Error(message),{status});
export const coverPresets=['gold','blue','red','site'];
export const aboutLimit=300;
// Additive table: a missing row is the default (reminders on, no text, no preset).
export const profileSettingsSchema=`create table if not exists ${T}(
 user_id text primary key,
 about text not null default '' check(char_length(about)<=${aboutLimit}),
 cover_preset text check(cover_preset in ('gold','blue','red','site')),
 subscription_reminders boolean not null default true,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now());
alter table ${T} enable row level security;
revoke all on ${T} from public,anon,authenticated;`;
export const ensureProfileSettings=pool=>ensureSchema(pool,'customer-profile-settings',profileSettingsSchema);

const present=new WeakSet();
export async function profileSettingsInstalled(db){
 if(present.has(db))return true;
 const ok=!!(await db.query('select to_regclass($1) present',[T])).rows[0]?.present;
 if(ok&&typeof db==='object')present.add(db);
 return ok;
}
export async function readProfileSettings(db,userId){
 const row=await profileSettingsInstalled(db)?(await db.query(`select about,cover_preset,subscription_reminders from ${T} where user_id=$1`,[userId])).rows[0]:null;
 return {about:row?.about||'',coverPreset:row?.cover_preset||null,subscriptionReminders:row?.subscription_reminders!==false};
}
// Plain text only; it is always rendered as text and never sent to other customers.
export function aboutText(value){
 if(value===null)return '';
 if(typeof value!=='string')throw fail(400,'"Haqqınızda" mətni düzgün deyil.');
 const text=value.normalize('NFC').replace(/\r\n?/g,'\n').replace(/[^\P{C}\n\u200d]/gu,'').trim();
 if([...text].length>aboutLimit)throw fail(400,'"Haqqınızda" ən çox '+aboutLimit+' simvol ola bilər.');
 return text;
}
export async function saveCoverPreset(pool,userId,body){
 if(!body||Object.keys(body).length!==1||!coverPresets.includes(body.preset))throw fail(400,'Hazır üzlüklərdən birini seçin.');
 await ensureProfileSettings(pool);
 await pool.query(`insert into ${T}(user_id,cover_preset) values($1,$2) on conflict(user_id) do update set cover_preset=excluded.cover_preset,updated_at=now()`,[userId,body.preset]);
}
// The customer's own photo replaces a ready cover.
export async function clearCoverPreset(db,userId){
 if(await profileSettingsInstalled(db))await db.query(`update ${T} set cover_preset=null,updated_at=now() where user_id=$1 and cover_preset is not null`,[userId]);
}
export async function saveReminderChoice(pool,userId,body){
 if(!body||Object.keys(body).length!==1||typeof body.enabled!=='boolean')throw fail(400,'Seçim düzgün deyil.');
 await ensureProfileSettings(pool);
 await pool.query(`insert into ${T}(user_id,subscription_reminders) values($1,$2) on conflict(user_id) do update set subscription_reminders=excluded.subscription_reminders,updated_at=now()`,[userId,body.enabled]);
 return {enabled:(await readProfileSettings(pool,userId)).subscriptionReminders};
}
export async function remindersOff(db,userIds){
 if(!userIds.length||!await profileSettingsInstalled(db))return new Set();
 return new Set((await db.query(`select user_id from ${T} where user_id=any($1::text[]) and not subscription_reminders`,[userIds])).rows.map(row=>row.user_id));
}
export const reminderAllowedSql=user=>`not exists(select 1 from ${T} choice where choice.user_id=${user} and not choice.subscription_reminders)`;
