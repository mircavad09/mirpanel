import crypto from 'node:crypto';
import {readMarketing,writeMarketing,recipientHash} from './marketing-mail.mjs';
export const marketingVersion='email-updates-20261202-v1';
export const marketingCopy='Yeniliklər və hazır stoklar barədə e-poçtla məlumat almaq üçün bildirişləri aktiv edin.';
const fail=(status,message,code)=>Object.assign(Error(message),{status,code});
const userQuery=`select u.id,u.email,u."emailVerified",coalesce(p.blocked,false) blocked from mirpanel_community."user" u left join mirpanel_community.community_profiles p on p.user_id=u.id where u.id=$1`;
async function view(pool,security,user){
 const hash=recipientHash(security,user.email),consent=await readMarketing(pool,'marketing-consent:'+user.id),suppression=await readMarketing(pool,'marketing-suppression:'+hash);
 const subscribed=!!(user.emailVerified&&!user.blocked&&!suppression&&consent?.enabled&&consent.recipientHash===hash);
 const unsubscribed=!!suppression||consent?.enabled===false;
 return {userId:user.id,emailVerified:!!user.emailVerified,subscribed,unsubscribed,blocked:!!user.blocked||!!suppression&&suppression.reason!=='recipient_unsubscribed',promptAllowed:!!user.emailVerified&&!user.blocked&&!subscribed&&!unsubscribed,version:marketingVersion};
}
// Campaign eligibility and the account UI must use this same authoritative view.
export async function marketingEligibility(pool,security,userId){
 const user=(await pool.query(userQuery,[userId])).rows[0];if(!user)throw fail(401,'Hesabınıza daxil olun.');
 return view(pool,security,user);
}
export async function setMarketingPreference(pool,security,userId,input){
 if(typeof input?.enabled!=='boolean'||input.version!==marketingVersion||!['welcome','profile'].includes(input.source))throw fail(400,'Razılıq məlumatı yenilənib. Pəncərəni yenidən açın.');
 const c=await pool.connect();
 try{
  await c.query('begin');
  const user=(await c.query(userQuery+' for update of u',[userId])).rows[0];if(!user)throw fail(401,'Hesabınıza daxil olun.');
  const hash=recipientHash(security,user.email);
  await c.query('select pg_advisory_xact_lock(hashtext($1))',['marketing:'+hash]);
  if(input.enabled&&!user.emailVerified)throw fail(409,'Əvvəlcə e-poçtunuzu təsdiqləyin.','EMAIL_NOT_VERIFIED');
  if(input.enabled&&user.blocked)throw fail(403,'Bu hesab üçün göndəriş bağlıdır.');
  const suppression=await readMarketing(c,'marketing-suppression:'+hash);
  if(input.enabled&&suppression&&suppression.reason!=='recipient_unsubscribed')throw fail(409,'Bu ünvana göndəriş bloklanıb. Dəstəyə müraciət edin.');
  const before=await view(c,security,user);
  if(input.enabled&&input.source==='welcome'&&before.unsubscribed)throw fail(409,'Abunəliyi yalnız profilinizdən könüllü yenidən aktiv edə bilərsiniz.');
  if(input.enabled===before.subscribed&&(input.enabled||before.unsubscribed)){await c.query('commit');return before;}
  const at=new Date().toISOString();
  const audit={userId,recipientHash:hash,enabled:input.enabled,version:marketingVersion,text:marketingCopy,at,source:input.source};
  await writeMarketing(c,'marketing-consent:'+userId,audit);
  await writeMarketing(c,'marketing-audit:'+crypto.randomUUID(),audit);
  if(input.enabled)await c.query('delete from mirpanel_community.verification where id=$1',['marketing-suppression:'+hash]);
  else await writeMarketing(c,'marketing-suppression:'+hash,{at,reason:'recipient_unsubscribed',source:'profile'});
  const result=await view(c,security,user);await c.query('commit');return result;
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}
