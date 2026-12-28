import {createHmac,randomInt,timingSafeEqual} from 'node:crypto';
import {APIError,createAuthEndpoint,getSessionFromCtx} from 'better-auth/api';
import {z} from 'zod';
import {requireAllowed} from './group-control.mjs';
import {authFormPolicy} from './auth-form-policy.mjs';
import {maskConfirmationEmail} from './email-confirmation.mjs';
import {createCodeDelivery,passwordChallenge} from './code-delivery.mjs';

// Password change for a signed-in customer. The code has its own record, its
// own digest and its own mail purpose, so it can never confirm an address and
// an address code can never change a password.
const validity=10*60_000,cooldown=60_000,maxAttempts=5;
const problem=(status,message,details={})=>new APIError(status,{message,...details});
export function passwordCode(pool,config,send){
 const delivery=config.codeDelivery||createCodeDelivery(pool,config.secret,send);
 const digest=(id,address,otp)=>createHmac('sha256',config.secret).update(JSON.stringify(['password-change',id,address,otp])).digest('hex');
 const read=async(client,id)=>{const row=(await client.query('select value from verification where id=$1 and "expiresAt">now()',[passwordChallenge(id)])).rows[0];return row?JSON.parse(row.value):{};};
 const write=(client,id,record)=>client.query(`insert into verification(id,identifier,value,"expiresAt") values($1,$1,$2,now()+interval '1 day')
  on conflict(id) do update set value=excluded.value,"expiresAt"=excluded."expiresAt","updatedAt"=now()`,[passwordChallenge(id),JSON.stringify(record)]);
 const wait=r=>Math.max(0,Math.ceil((Math.max((r.sent||0)+cooldown,r.retryAt||0)-Date.now())/1000));
 // A mail whose delivery result is unknown may still have arrived.
 const uncertain=r=>!!r.pendingHash&&r.pendingExpires>Date.now()&&(r.deliveryState==='uncertain'||r.deliveryState==='sending'&&r.sent+cooldown<=Date.now());
 async function locked(ctx,work){
  const current=await getSessionFromCtx(ctx,{disableCookieCache:true,disableRefresh:true}),id=current?.user?.id;
  if(!id)throw problem('UNAUTHORIZED','Hesabınıza yenidən daxil olun.');
  await requireAllowed(pool,id).catch(()=>{throw problem('FORBIDDEN','Hesabınıza giriş bağlıdır.');});
  const client=await pool.connect();
  try{
   await client.query('begin');
   const user=(await client.query('select id,email,"emailVerified" from "user" where id=$1 for update',[id])).rows[0];
   if(!user)throw problem('UNAUTHORIZED','Hesabınıza yenidən daxil olun.');
   const account=(await client.query(`select id from account where "userId"=$1 and "providerId"='credential' and password is not null limit 1`,[id])).rows[0];
   if(!account)throw problem('FORBIDDEN','Hesabınıza Google ilə daxil olursunuz, ayrıca şifrə yoxdur.',{code:'PASSWORD_NOT_USED'});
   if(!user.emailVerified)throw problem('CONFLICT','Əvvəlcə e-poçtunuzu təsdiqləyin.',{code:'EMAIL_NOT_VERIFIED'});
   const result=await work(client,{user,account,session:current.session,record:await read(client,id)});
   await client.query('commit');return result;
  }catch(e){await client.query('rollback');throw e;}finally{client.release();}
 }
 const endpoint=(path,body,run)=>createAuthEndpoint('/password-code/'+path,{method:'POST',body},run);
 return {id:'mirpanel-password-code',endpoints:{
  // The address is never read from the request: only the account's own address.
  sendMirpanelPasswordCode:endpoint('send',z.object({}),async ctx=>{
   const otp=String(randomInt(1_000_000)).padStart(6,'0');
   const job=await locked(ctx,async(client,{user,record})=>{
    const retryAfter=wait(record);
    if(retryAfter)throw problem('TOO_MANY_REQUESTS',retryAfter+' saniyədən sonra yenidən kod istəyə bilərsiniz.',{code:'PASSWORD_CODE_COOLDOWN',retryAfter});
    const sent=Date.now(),hash=digest(user.id,user.email,otp);
    const previous=record.delivered&&record.expires>sent?{hash:record.hash,expires:record.expires,delivered:true,acceptedAt:record.acceptedAt}:{};
    await write(client,user.id,{email:user.email,...previous,attempts:previous.hash?Number(record.attempts)||0:0,sent,pendingHash:hash,pendingExpires:sent+validity,deliveryState:'queued'});
    return delivery.enqueue(client,{userId:user.id,address:user.email,sent,hash,expires:sent+validity,code:otp,purpose:'password'});
   });
   await delivery.process(job);
   const result=await locked(ctx,async(_client,{user,record})=>({state:record.deliveryState,maskedEmail:maskConfirmationEmail(user.email),retryAfter:wait(record)}));
   if(result.state==='failed')throw problem('BAD_GATEWAY','Kod göndərilə bilmədi. Bir az sonra yenidən cəhd edin.',{retryAfter:result.retryAfter});
   return ctx.json({sent:true,delayed:result.state!=='accepted',maskedEmail:result.maskedEmail,retryAfter:result.retryAfter,validMinutes:validity/60_000});
  }),
  changeMirpanelPassword:endpoint('verify',z.object({code:z.string().max(20),password:z.string().max(1000)}),async ctx=>{
   const code=ctx.body.code.replace(/\s/g,''),{password}=ctx.body;
   if(password.length<authFormPolicy.minPasswordLength||password.length>authFormPolicy.maxPasswordLength)
    throw problem('BAD_REQUEST','Yeni şifrə '+authFormPolicy.minPasswordLength+'–'+authFormPolicy.maxPasswordLength+' simvol olmalıdır.',{code:'PASSWORD_LENGTH'});
   if(!/^\d{6}$/.test(code))throw problem('BAD_REQUEST','E-poçta gələn 6 rəqəmli kodu yazın.',{code:'PASSWORD_CODE_INVALID'});
   const result=await locked(ctx,async(client,{user,account,session,record})=>{
    const expected=Buffer.from(digest(user.id,user.email,code),'hex');
    const matches=hash=>typeof hash==='string'&&/^[a-f0-9]{64}$/.test(hash)&&timingSafeEqual(expected,Buffer.from(hash,'hex'));
    const accepted=!!record.delivered&&record.expires>Date.now(),unconfirmed=uncertain(record);
    if(!accepted&&!unconfirmed||record.email!==user.email)return {error:'Kodun vaxtı bitib. Yeni kod istəyin.',code:'PASSWORD_CODE_EXPIRED'};
    if((Number(record.attempts)||0)>=maxAttempts)return {error:'Kod 5 dəfə səhv yazılıb və ləğv olunub. Yeni kod istəyin.',code:'PASSWORD_CODE_LOCKED'};
    if(!(accepted&&matches(record.hash)||unconfirmed&&matches(record.pendingHash))){
     record.attempts=(Number(record.attempts)||0)+1;await write(client,user.id,record);
     return record.attempts>=maxAttempts?{error:'Kod 5 dəfə səhv yazılıb və ləğv olunub. Yeni kod istəyin.',code:'PASSWORD_CODE_LOCKED'}:{error:'Kod düzgün deyil. Yenidən yoxlayın.',code:'PASSWORD_CODE_WRONG'};
    }
    await client.query('update account set password=$2,"updatedAt"=now() where id=$1',[account.id,await ctx.context.password.hash(password)]);
    await client.query('delete from verification where id=$1',[passwordChallenge(user.id)]);
    await client.query('delete from session where "userId"=$1 and id<>$2',[user.id,session.id]);
    return {ok:true};
   });
   if(result.error)throw problem('BAD_REQUEST',result.error,{code:result.code});
   return ctx.json({changed:true});
  })
 }};
}
