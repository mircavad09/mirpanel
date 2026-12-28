import {fail,displayName} from './repository.mjs';
import {aboutText,ensureProfileSettings} from './profile-settings.mjs';
// 050…, 50… and +994 50… are one number. Another country's code stays as typed.
export function normalPhone(value){
 if(!value)return null;
 let s=String(value).replace(/[\s()./-]/g,'').replace(/^00(?=[1-9])/,'+');
 if(/^0\d{9}$/.test(s))s='+994'+s.slice(1);
 else if(/^[1-9]\d{8}$/.test(s))s='+994'+s;
 else if(/^994\d{9}$/.test(s))s='+'+s;
 s=s.replace(/^\+9940(?=\d{9}$)/,'+994');
 if(!/^\+[1-9]\d{7,14}$/.test(s))throw fail(400,'Telefon nömrəsini düzgün yazın, məsələn 50 123 45 67.');
 if(s.startsWith('+994')&&s.length!==13)throw fail(400,'Azərbaycan nömrəsi +994-dən sonra 9 rəqəm olmalıdır.');
 return s;
}
export function profileDetails(b){
 const allowed=['name','avatar','firstName','lastName','phone','whatsapp','socialLinks','about'];
 if(!b||Object.keys(b).some(k=>!allowed.includes(k)))throw fail(403,'Bu sahəni dəyişmək olmaz.');
 const name=displayName(b.firstName!==undefined?[b.firstName,b.lastName].filter(Boolean).join(' '):b.name);
 const links={};for(const [key,value]of Object.entries(b.socialLinks||{})){const domains={instagram:['instagram.com','www.instagram.com'],facebook:['facebook.com','www.facebook.com'],tiktok:['tiktok.com','www.tiktok.com']};if(!domains[key])throw fail(400,'Sosial keçid düzgün deyil.');if(!value)continue;let u;const typed=String(value).trim();try{u=new URL(/^[a-z][a-z0-9+.-]*:/i.test(typed)?typed:'https://'+typed.replace(/^\/\//,''));}catch{throw fail(400,'Sosial keçidi '+domains[key][0]+'/adınız kimi yazın.');}if(u.protocol!=='https:'||!domains[key].includes(u.hostname)||u.username||u.password||u.port||typed.length>300)throw fail(400,'Sosial keçidi '+domains[key][0]+'/adınız kimi yazın.');links[key]=u.href;}
 if(b.avatar!==undefined&&(!Number.isInteger(b.avatar)||b.avatar<0||b.avatar>7))throw fail(400,'Avatar düzgün deyil.');
 return{name,first:String(b.firstName??name.split(' ')[0]).trim().slice(0,40),last:String(b.lastName??name.split(' ').slice(1).join(' ')).trim().slice(0,40),phone:normalPhone(b.phone),whatsapp:normalPhone(b.whatsapp),links,avatar:b.avatar,...(b.about!==undefined?{about:aboutText(b.about)}:{})};
}
export async function saveProfile(pool,user,b){
 const p=profileDetails(b),about=Object.hasOwn(p,'about');
 if(about)await ensureProfileSettings(pool);
 // One statement: the text and the other fields are saved together or not at all.
 // A page that does not send "about" leaves the saved text alone.
 await pool.query(`${about?`with saved as (insert into mirpanel_community.customer_profile_settings(user_id,about) values($1,$12)
  on conflict(user_id) do update set about=excluded.about,updated_at=now()) `:''}update community_profiles set display_name=$2,first_name=$3,last_name=$4,phone=case when $9 then $5 else phone end,whatsapp=case when $10 then $6 else whatsapp end,social_links=case when $11 then $7 else social_links end,avatar=coalesce($8,avatar) where user_id=$1`,
  [user.id,p.name,p.first,p.last,p.phone,p.whatsapp,p.links,p.avatar??null,Object.hasOwn(b,'phone'),Object.hasOwn(b,'whatsapp'),Object.hasOwn(b,'socialLinks'),...(about?[p.about]:[])]);
}
