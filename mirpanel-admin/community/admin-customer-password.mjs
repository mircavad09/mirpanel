import {randomInt,randomUUID} from 'node:crypto';
import {OWNER_EMAIL} from './owner-auth.mjs';
import {BOT_ID} from './bot-policy.mjs';

const fail=(status,message)=>Object.assign(Error(message),{status});
const action='customer-password-generated';
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
export async function generateCustomerPassword(pool,auth,owner,{userId,confirmed}={}){
 if(typeof userId!=='string'||!userId||userId.length>128||confirmed!==true)throw fail(400,'Müştərini və təsdiqi yoxlayın.');
 if(userId===owner.id||userId===BOT_ID)throw fail(403,'Bu hesab üçün şifrə yaradıla bilməz.');
 const password=Array.from({length:3},()=>Array.from({length:4},()=>alphabet[randomInt(alphabet.length)]).join('')).join('-');
 const context=await auth.$context,hash=await context.password.hash(password);
 const c=await pool.connect();
 try{
  await c.query('begin');
  await c.query("select pg_advisory_xact_lock(hashtextextended('customer-password:'||$1,0))",[owner.id]);
  const limit=(await c.query("select count(*)::int n from community_audit where actor_id=$1 and action=$2 and created_at>clock_timestamp()-interval '1 minute'",[owner.id,action])).rows[0].n;
  if(limit>=20)throw fail(429,'Çox cəhd etdiniz. Bir dəqiqə sonra yenidən yoxlayın.');
  const user=(await c.query('select email,"emailVerified" from "user" where id=$1 for update',[userId])).rows[0];
  if(!user)throw fail(404,'İstifadəçi tapılmadı.');
  if(String(user.email).toLowerCase()===OWNER_EMAIL)throw fail(403,'Bu hesab üçün şifrə yaradıla bilməz.');
  if(!user.emailVerified)throw fail(400,'Təsdiqlənmiş e-poçt tələb olunur.');
  const entry=await c.query(`update account set password=$2,"updatedAt"=clock_timestamp()
   where "userId"=$1 and "providerId"='credential' returning "updatedAt"::text as changed`,[userId,hash]);
  let changed=entry.rows[0]?.changed;
  if(!changed){
   const google=await c.query(`select 1 from account where "userId"=$1 and "providerId"='google'`,[userId]);
   if(!google.rowCount)throw fail(409,'Müştərinin təsdiqlənmiş giriş üsulu yoxdur.');
   changed=(await c.query(`insert into account(id,"accountId","providerId","userId",password,"createdAt","updatedAt") values($1,$2,'credential',$2,$3,statement_timestamp(),statement_timestamp()) returning "updatedAt"::text as changed`,[randomUUID(),userId,hash])).rows[0].changed;
  }
  if(context.options.emailAndPassword?.revokeSessionsOnPasswordReset)await c.query('delete from session where "userId"=$1',[userId]);
  await c.query('insert into community_audit(actor_id,action,target_id,reason,details) values($1,$2,$3,$4,$5)',[owner.id,action,userId,'Sahib müştəri üçün yeni şifrə yaratdı.',{changed}]);
  await c.query('commit');
  return {password};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}
