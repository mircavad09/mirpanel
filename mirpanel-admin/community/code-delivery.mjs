import {createCipheriv,createDecipheriv,createHash,randomBytes,randomUUID} from 'node:crypto';
import {authMailAttempt} from './auth-mail-telemetry.mjs';
const prefix='mirpanel-code-job:',kind='mirpanel-code/',emailChallenge=id=>'mirpanel-email-code:'+id;
export const passwordChallenge=id=>'mirpanel-password-code:'+id;
// A job belongs to one purpose; the record it updates is chosen by that purpose.
const challenge=job=>job.purpose==='password'?passwordChallenge(job.userId):emailChallenge(job.userId);
const known=new Set(['AUTH_CONFIGURATION','TOKEN_REJECTED','TOKEN_TEMPORARY','SEND_RATE_LIMITED','SEND_REJECTED','SEND_RESULT_UNKNOWN','SEND_SUPERSEDED']);
// Only short-lived encrypted mail payloads are durable. Unknown Gmail sends are
// not replayed: Gmail has no idempotency key. Their code remains verifiable.
export function createCodeDelivery(pool,secret,send,{pollMs=1000,backoff=[1000,3000,7000]}={}){
 const key=createHash('sha256').update('mirpanel-code-queue-v1\0'+secret).digest();let timer,running;
 const encrypt=value=>{const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv),body=Buffer.concat([c.update(JSON.stringify(value),'utf8'),c.final()]);return Buffer.concat([iv,c.getAuthTag(),body]).toString('base64');};
 const decrypt=value=>{const b=Buffer.from(value,'base64'),c=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));c.setAuthTag(b.subarray(12,28));return JSON.parse(Buffer.concat([c.update(b.subarray(28)),c.final()]).toString('utf8'));};
 async function transaction(work){const c=await pool.connect();try{await c.query('begin');const result=await work(c);await c.query('commit');return result;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
 const read=async(c,job)=>{const r=(await c.query('select value from verification where id=$1',[challenge(job)])).rows[0];return r?JSON.parse(r.value):null;};
 const save=(c,job,r)=>c.query('update verification set value=$2,"updatedAt"=now() where id=$1',[challenge(job),JSON.stringify(r)]);
 const current=(r,j)=>r?.pendingHash===j.hash&&r.sent===j.sent&&r.pendingExpires>Date.now();
 async function process(id){
  const job=await transaction(async c=>{
   const peek=(await c.query('select value from verification where id=$1',[id])).rows[0];if(!peek)return;const owner=JSON.parse(peek.value).userId;await c.query('select id from "user" where id=$1 for update',[owner]);
   const row=(await c.query('select * from verification where id=$1 for update',[id])).rows[0];if(!row||![kind+'queued',kind+'retry'].includes(row.identifier))return;
   const j=JSON.parse(row.value);if(j.nextAt>Date.now())return;
   const user=(await c.query('select "emailVerified" from "user" where id=$1 for update',[j.userId])).rows[0],r=await read(c,j);
   // An address is confirmed once; a password code needs an already confirmed one.
   if(!user||!!user.emailVerified!==(j.purpose==='password')||!current(r,j)){if(r?.pendingHash===j.hash){r.deliveryState='failed';r.deliveryCode='SEND_SUPERSEDED';r.retryAt=0;delete r.pendingHash;delete r.pendingExpires;await save(c,j,r);}await authMailAttempt(c,j.attemptId,j.userId,'failed',{reason:'SEND_SUPERSEDED'});await c.query('delete from verification where id=$1',[id]);return;}
   j.attempt=(j.attempt||0)+1;r.deliveryState='sending';await save(c,j,r);
   await c.query('update verification set identifier=$2,value=$3,"updatedAt"=now() where id=$1',[id,kind+'sending',JSON.stringify(j)]);return j;
  });
  if(!job)return;
  await authMailAttempt(pool,job.attemptId,job.userId,'sending');let receipt,error,payload;
  try{payload=decrypt(job.payload);}catch{error={deliveryDisposition:'failed',deliveryCode:'AUTH_CONFIGURATION'};}
  if(!error)try{receipt=await send('code',{user:{email:payload.address},code:payload.code,...(job.purpose==='password'?{purpose:'password'}:{}),durableCode:true,isCurrent:async()=>current(await read(pool,job),job)});if(!receipt?.id)throw Error('NO_RECEIPT');}catch(e){error=e;}
  const reason=error?(known.has(error.deliveryCode)?error.deliveryCode:'SEND_RESULT_UNKNOWN'):null;
  const retry=error?.deliveryDisposition==='retry'&&job.attempt<=backoff.length;
  const delay=retry?Math.max(backoff[job.attempt-1],Number(error.retryAfterMs)||0):0;
  const state=!error?'accepted':retry&&Date.now()+delay<job.expires?'retry':['retry','failed'].includes(error.deliveryDisposition)?'failed':'uncertain';
  await transaction(async c=>{
   await c.query('select id from "user" where id=$1 for update',[job.userId]);const r=await read(c,job);
   if(current(r,job)){
    r.deliveryState=state;r.deliveryCode=reason;if(Number.isInteger(error?.providerStatus))r.providerStatus=error.providerStatus;r.retryAt=state==='retry'?Date.now()+delay:state==='uncertain'?Date.now()+60000:0;
    if(state==='accepted'){r.hash=r.pendingHash;r.expires=r.pendingExpires;r.attempts=0;r.delivered=true;r.providerId=receipt.id;r.acceptedAt=Date.now();r.sent=r.acceptedAt;delete r.pendingHash;delete r.pendingExpires;}
    else if(state==='failed'){delete r.pendingHash;delete r.pendingExpires;r.sent=r.acceptedAt||0;}
    await save(c,job,r);
   }
   if(state==='retry'){job.nextAt=Date.now()+delay;await c.query('update verification set identifier=$2,value=$3,"updatedAt"=now() where id=$1',[id,kind+'retry',JSON.stringify(job)]);}
   else await c.query('delete from verification where id=$1',[id]);
  });
  await authMailAttempt(pool,job.attemptId,job.userId,state,{reason,providerId:receipt?.id||null,providerStatus:error?.providerStatus||null});
 }
 async function drain(){
  // A crash after claiming may have sent mail. Preserve uncertainty, never replay.
  const stale=(await pool.query('select id,value from verification where identifier=$1 and "updatedAt"<now()-interval \'2 minutes\'',[kind+'sending'])).rows;
  for(const row of stale)await transaction(async c=>{const j=JSON.parse(row.value);await c.query('select id from "user" where id=$1 for update',[j.userId]);const r=await read(c,j);if(current(r,j)){r.deliveryState='uncertain';r.deliveryCode='SEND_RESULT_UNKNOWN';await save(c,j,r);}await c.query('delete from verification where id=$1 and identifier=$2 and "updatedAt"<now()-interval \'2 minutes\'',[row.id,kind+'sending']);await authMailAttempt(c,j.attemptId,j.userId,'uncertain',{reason:'SEND_RESULT_UNKNOWN'});});
  const rows=(await pool.query('select id from verification where identifier in($1,$2) and (value::jsonb->>\'nextAt\')::bigint<=$3 order by "createdAt" limit 8',[kind+'queued',kind+'retry',Date.now()])).rows;
  for(const row of rows)await process(row.id);
 }
 function wake(){if(!running)running=drain().catch(()=>console.warn('AUTH_CODE_WORKER_DATABASE_ERROR')).finally(()=>running=null);return running;}
 return {
  async enqueue(c,{userId,address,sent,hash,expires,code,purpose}){const id=prefix+randomUUID(),attemptId=randomUUID();await c.query('insert into verification(id,identifier,value,"expiresAt") values($1,$2,$3,$4)',[id,kind+'queued',JSON.stringify({userId,...(purpose==='password'?{purpose}:{}),sent,hash,expires,attemptId,nextAt:0,attempt:0,payload:encrypt({address,code})}),new Date(expires)]);await authMailAttempt(c,attemptId,userId,'queued');return id;},
  process,wake,start(){if(!timer){timer=setInterval(wake,pollMs);timer.unref?.();}void wake();},stop(){clearInterval(timer);timer=null;return running;}
 };
}
