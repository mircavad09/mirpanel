import {createHmac,randomInt,randomUUID,timingSafeEqual} from 'node:crypto';
import {authMailAttempt} from './auth-mail-telemetry.mjs';
import {APIError,createAuthEndpoint,getSessionFromCtx} from 'better-auth/api';
import {setSessionCookie} from 'better-auth/cookies';
import {z} from 'zod';
import {requireAllowed} from './group-control.mjs';
import {confirmationEmailProblem} from './auth-form-policy.mjs';
import {OWNER_EMAIL} from './owner-auth.mjs';

const validity=10*60_000,cooldown=60_000,pendingLifetime=30*86400_000;
export const maskConfirmationEmail=address=>{const [local,domain]=String(address||'').split('@');return domain?local.slice(0,Math.min(2,local.length))+'…@'+domain:'…';};
const email=z.string().trim().toLowerCase().email().max(254);
const problem=(status,message,details={})=>new APIError(status,{message,...details});
export function emailConfirmation(pool,config,send,welcome){
 const key=id=>'mirpanel-email-code:'+id;
 const digest=(id,address,otp)=>createHmac('sha256',config.secret).update(JSON.stringify(['email-confirmation',id,address,otp])).digest('hex');
 const set=(client,id,record)=>client.query(`insert into verification(id,identifier,value,"expiresAt") values($1,$1,$2,$3) on conflict(id) do update set value=excluded.value,"expiresAt"=excluded."expiresAt","updatedAt"=now()`,[key(id),JSON.stringify(record),new Date(Math.max(Date.now()+pendingLifetime,record.retryAt||0))]);
 const read=(client,id)=>client.query('select value from verification where id=$1 and "expiresAt">now()',[key(id)]).then(r=>r.rows[0]?JSON.parse(r.rows[0].value):null);
 const uncertain=r=>!!r?.pendingHash&&r.pendingExpires>Date.now()&&(r.deliveryState==='uncertain'||r.deliveryState==='sending'&&r.sent+cooldown<=Date.now());
 const show=(u,r)=>{const accepted=!!r?.delivered&&r.expires>Date.now(),unconfirmed=uncertain(r);return {email:r?.email||u.email,maskedEmail:maskConfirmationEmail(r?.email||u.email),codeSent:accepted,canVerify:accepted||unconfirmed,deliveryState:unconfirmed?'uncertain':r?.deliveryState||'idle',previousCodeValid:accepted&&r?.deliveryState!=='accepted',sendVersion:r?.delivered?(r.acceptedAt||r.sent):null,retryAfter:Math.max(0,Math.ceil((Math.max((r?.sent||0)+cooldown,r?.retryAt||0)-Date.now())/1000))};};
 async function locked(ctx,work){
  const session=await getSessionFromCtx(ctx,{disableCookieCache:true,disableRefresh:true});
  const id=session?.user?.id;
  if(!id)throw problem('UNAUTHORIZED','Hesabınıza daxil olun və e-poçtunuzu təsdiqləyin.');
  await requireAllowed(pool,id).catch(()=>{throw problem('FORBIDDEN','Hesabınıza giriş bağlıdır.');});
  const client=await pool.connect();
  try{
   await client.query('begin');
   const u=(await client.query('select * from "user" where id=$1 for update',[id])).rows[0];
   if(!u)throw problem('UNAUTHORIZED','Yenidən daxil olun.');
   const r=await read(client,id)||{email:u.email};
   const result=await work(client,u,r);
   await client.query('commit');return result;
  }catch(e){await client.query('rollback');if(e.code==='23505')throw problem('CONFLICT','Bu ünvanla başqa hesab mövcuddur.');throw e;}finally{client.release();}
 }
 const endpoint=(path,body,run)=>createAuthEndpoint('/confirm-email/'+path,{method:'POST',body},run);
 const pending=(u)=>{if(u.emailVerified)throw problem('CONFLICT','E-poçt artıq təsdiqlənib. Hesabınıza daxil olun.');};
 return {id:'mirpanel-email-confirmation',endpoints:{
  beginMirpanelEmail: endpoint('start',z.object({email,password:z.string().min(1).max(128),createdUserId:z.string().min(1).max(128).optional()}),async ctx=>{
   const user=await ctx.context.internalAdapter.findUserByEmail(ctx.body.email,{includeAccounts:true});
   const password=user?.accounts?.find(a=>a.providerId==='credential')?.password;
   if(!password)await ctx.context.password.hash(ctx.body.password);
   if(!password||!await ctx.context.password.verify({hash:password,password:ctx.body.password}))throw problem('UNAUTHORIZED','E-poçt və ya şifrə düzgün deyil.');
   if(ctx.body.createdUserId&&ctx.body.createdUserId!==user.user.id)throw problem('CONFLICT','Qeydiyyat tamamlanmadı. Hesabınız varsa, daxil olun.');
   await requireAllowed(pool,user.user.id).catch(()=>{throw problem('FORBIDDEN','Hesabınıza giriş bağlıdır.');});
   pending(user.user);
   const current=await getSessionFromCtx(ctx,{disableCookieCache:true,disableRefresh:true});
   if(current&&current.user.id!==user.user.id)throw problem('CONFLICT','Başqa hesab açıqdır. Əvvəlcə həmin hesabdan çıxın.');
   if(!current){
    const session=await ctx.context.internalAdapter.createSession(user.user.id);
    if(!session)throw problem('INTERNAL_SERVER_ERROR','Sessiya açıla bilmədi. Yenidən cəhd edin.');
    await setSessionCookie(ctx,{user:user.user,session},false);
   }
   return ctx.json(show(user.user,await read(pool,user.user.id)));
  }),
  statusMirpanelEmail: endpoint('status',z.object({}),async ctx=>{
   try{return ctx.json(await locked(ctx,(_c,u,r)=>u.emailVerified?{verified:true}:show(u,r)));}
   catch(e){if(e.status==='UNAUTHORIZED'||e.status==='FORBIDDEN')return ctx.json({});throw e;}
  }),
  changeMirpanelEmail: endpoint('change',z.object({email}),async ctx=>ctx.json(await locked(ctx,async(c,u,r)=>{
   pending(u);const address=ctx.body.email;if(confirmationEmailProblem(address))throw problem('BAD_REQUEST',confirmationEmailProblem(address));if(address===r.email)return show(u,r);
   if(address===OWNER_EMAIL||(await c.query('select 1 from "user" where email=$1 and id<>$2',[address,u.id])).rowCount)throw problem('CONFLICT','Bu e-poçt ünvanı istifadə edilə bilməz.');
   const next={email:address,sent:r.sent,retryAt:r.retryAt};await set(c,u.id,next);return show(u,next);
  }))),
  sendMirpanelEmail: endpoint('send',z.object({}),async ctx=>{
   const otp=String(randomInt(1_000_000)).padStart(6,'0');
   const request=await locked(ctx,async(c,u,r)=>{
    pending(u);if(confirmationEmailProblem(r.email))throw problem('BAD_REQUEST',confirmationEmailProblem(r.email));if(show(u,r).retryAfter)throw problem('TOO_MANY_REQUESTS','Təkrar kod göndərmək üçün geri sayımın bitməsini gözləyin.',{code:'EMAIL_CODE_COOLDOWN',retryAfter:show(u,r).retryAfter});
    if(r.email===OWNER_EMAIL||(await c.query('select 1 from "user" where email=$1 and id<>$2',[r.email,u.id])).rowCount)throw problem('CONFLICT','Bu e-poçt ünvanı istifadə edilə bilməz.');
    const sent=Date.now(),hash=digest(u.id,r.email,otp);
    // Keep the last accepted code usable until a replacement is accepted.
    const previous=r.delivered&&r.expires>sent?{hash:r.hash,expires:r.expires,attempts:r.attempts,delivered:true,acceptedAt:r.acceptedAt,providerId:r.providerId}:{};
    await set(c,u.id,{email:r.email,sent,...previous,attempts:Number(r.attempts)||0,pendingHash:hash,pendingExpires:sent+validity,deliveryState:'sending'});return {userId:u.id,address:r.email,sent,hash};
   });
   console.info('COMMUNITY_EMAIL_CONFIRMATION',JSON.stringify({state:'sending',userId:request.userId,attemptAt:request.sent}));
   const attemptId=randomUUID();await authMailAttempt(pool,attemptId,request.userId,'sending');
   let receipt;
   const isCurrent=async()=>{const r=await read(pool,request.userId);return r?.pendingHash===request.hash&&r.sent===request.sent&&r.pendingExpires>Date.now();};
   try{receipt=await send('code',{user:{email:request.address},code:otp,isCurrent});}
   catch(e){
    const known=new Set(['AUTH_CONFIGURATION','TOKEN_REJECTED','TOKEN_TEMPORARY','SEND_RATE_LIMITED','SEND_REJECTED','SEND_RESULT_UNKNOWN','SEND_SUPERSEDED']);
    const reason=known.has(e?.deliveryCode)?e.deliveryCode:'SEND_RESULT_UNKNOWN';
    const state=['failed','retry'].includes(e?.deliveryDisposition)?'failed':'uncertain';
    // Only an unknown send keeps the send lease: retrying it might duplicate mail.
    // Explicit provider rejection keeps an older accepted code but adds no fake 60s wait.
    const limited=reason==='SEND_RATE_LIMITED',wait=Math.max(limited||state==='uncertain'?cooldown:0,Number(e?.retryAfterMs)||0),retryAt=wait?Date.now()+wait:0;
    await locked(ctx,async(c,u,r)=>{if(r.pendingHash===request.hash&&r.sent===request.sent){if(state==='failed'){delete r.pendingHash;delete r.pendingExpires;r.sent=r.acceptedAt||0;}r.deliveryState=state;r.deliveryCode=reason;if(Number.isInteger(e?.providerStatus))r.providerStatus=e.providerStatus;r.retryAt=retryAt;await set(c,u.id,r);}});
    console.warn('COMMUNITY_EMAIL_CONFIRMATION',JSON.stringify({state,reason,userId:request.userId,attemptAt:request.sent,providerStatus:e?.providerStatus||null}));
    await authMailAttempt(pool,attemptId,request.userId,state,{reason,providerStatus:Number.isInteger(e?.providerStatus)?e.providerStatus:null});
    if(reason==='SEND_SUPERSEDED')throw problem('CONFLICT','Sorğu dəyişib və ya vaxtı bitib. Yeni kod istəyin.',{code:reason});
    throw problem(limited?'TOO_MANY_REQUESTS':'BAD_GATEWAY',limited?'E-poçt xidməti göndəriş limitinə çatıb. Göstərilən gözləmə müddətindən sonra yenidən cəhd edin.':state==='uncertain'?'Göndərişin nəticəsi təsdiqlənmədi. Məktub gəlibsə kodu daxil edin; yeni göndəriş üçün geri sayımı gözləyin.':'Kod göndərilə bilmədi. Yenidən cəhd edin.',{code:reason,retryAfter:Math.max(0,Math.ceil((retryAt-Date.now())/1000))});
   }
   // Acceptance is recorded even if a newer request supersedes its code before
   // the final user-state transaction. It is not proof of inbox delivery.
   await authMailAttempt(pool,attemptId,request.userId,'accepted',{providerId:receipt?.id||null});
   const result=await locked(ctx,async(c,u,r)=>{
    pending(u);if(r.pendingHash!==request.hash||r.sent!==request.sent||r.pendingExpires<=Date.now())throw problem('CONFLICT','Sorğu dəyişib və ya vaxtı bitib. Yeni kod istəyin.');
    const now=Date.now();r.hash=r.pendingHash;r.expires=r.pendingExpires;r.attempts=0;delete r.pendingHash;delete r.pendingExpires;r.delivered=true;r.deliveryState='accepted';if(typeof receipt?.id==='string')r.providerId=receipt.id;r.acceptedAt=now;r.sent=now;await set(c,u.id,r);return show(u,r);
   });console.info('COMMUNITY_EMAIL_CONFIRMATION',JSON.stringify({state:'accepted',userId:request.userId,attemptAt:request.sent,providerId:receipt?.id||null}));return ctx.json(result);
  }),
  finishMirpanelEmail: endpoint('verify',z.object({code:z.string().regex(/^\d{6}$/)}),async ctx=>{
   const result=await locked(ctx,async(c,u,r)=>{
    const expected=Buffer.from(digest(u.id,r.email,ctx.body.code),'hex'),matches=hash=>typeof hash==='string'&&/^[a-f0-9]{64}$/.test(hash)&&timingSafeEqual(expected,Buffer.from(hash,'hex'));
    const accepted=r.delivered&&r.expires>Date.now(),unconfirmed=uncertain(r),match=accepted&&matches(r.hash)||unconfirmed&&matches(r.pendingHash);
    if(u.emailVerified)throw problem('UNAUTHORIZED','E-poçt artıq təsdiqlənib.');
    if(!accepted&&!unconfirmed||r.attempts>=5)return {error:'Kodun vaxtı bitib və ya cəhd limiti dolub. Yeni kod istəyin.'};
    if(!match){r.attempts=(Number(r.attempts)||0)+1;await set(c,u.id,r);return{error:'Kod düzgün deyil.'};}
    const updated=(await c.query('update "user" set email=$2,"emailVerified"=true,"updatedAt"=now() where id=$1 returning *',[u.id,r.email])).rows[0];
    await c.query('delete from verification where id=$1',[key(u.id)]);
    return {user:updated};
   });
   if(result.error)throw problem('BAD_REQUEST',result.error);
   await welcome(result.user);
   return ctx.json({verified:true});
  })
 }};
}
