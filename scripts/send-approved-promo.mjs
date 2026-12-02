// Explicitly authorized owner copy only. Database registration is NOT consent.
import fs from 'node:fs';import crypto from 'node:crypto';
import pg from '../mirpanel-admin/node_modules/pg/lib/index.js';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {scheduleResendMail} from '../mirpanel-admin/community/resend-mail-scheduler.mjs';
import {campaignId,promoMessage,recipientHash,readMarketing,writeMarketing} from '../mirpanel-admin/community/marketing-mail.mjs';
const token=fs.readFileSync(process.env.USERPROFILE+'/.render/cli.yaml','utf8').match(/^\s*key:\s*(.+)$/m)[1].trim().replace(/^['"]|['"]$/g,'');
const r=await fetch('https://api.render.com/v1/services/srv-dbse90u1egvs73djpp2g/env-vars?limit=100',{headers:{Authorization:'Bearer '+token}});if(!r.ok)throw Error('ENV_READ_FAILED');
const env=Object.fromEntries((await r.json()).map(x=>[x.envVar.key,x.envVar.value]));
const pool=new pg.Pool({connectionString:env.COMMUNITY_DATABASE_URL,ssl:{rejectUnauthorized:true,ca:env.COMMUNITY_DATABASE_CA},options:'-c search_path=mirpanel_community,public',max:2});
const security=createPaymentSecurity({encryptionKey:env.PAYMENT_ENCRYPTION_KEY_B64,tokenSecret:env.PAYMENT_TOKEN_SECRET_B64});
const email='mircavad09@gmail.com',hash=recipientHash(security,email),id='marketing-recipient:'+campaignId+':'+hash;
let client;
try{
 client=await pool.connect();await client.query('select pg_advisory_lock(715321,202612)');
 const mode=process.argv[2]||'status';let job=await readMarketing(client,id);
 if(mode==='enqueue'&&!job){
  if(await readMarketing(client,'marketing-suppression:'+hash))throw Error('RECIPIENT_SUPPRESSED');
  const unsubscribeToken=crypto.randomBytes(32).toString('base64url');
  await client.query('begin');
  await writeMarketing(client,'marketing-token:'+crypto.createHash('sha256').update(unsubscribeToken).digest('hex'),{recipientHash:hash,campaignId});
  job={state:'queued',recipientHash:hash,emailCipher:security.encryptSecret(email),unsubscribeTokenCipher:security.encryptSecret(unsubscribeToken),consentSource:'owner_explicit_request_20261202',createdAt:new Date().toISOString(),attempts:0};
  await writeMarketing(client,id,job);await writeMarketing(client,'marketing-campaign:'+campaignId,{subject:promoMessage('').subject,bodyHash:campaignId,registeredConsentEvidence:'none_found',explicitRecipients:1});
  await client.query('commit');
 }
 if(mode==='send'&&job?.state==='queued'){
  const suppressed=await readMarketing(client,'marketing-suppression:'+hash);
  // Give transactional and authentication jobs priority; never claim their slots.
  const urgent=(await client.query(`select exists(select 1 from customer_order_mail where state='queued' and next_at<=now()) or exists(select 1 from verification where identifier in ('mirpanel-code/queued','mirpanel-code/retry','mirpanel-code/sending')) urgent`)).rows[0].urgent;
  if(suppressed){job.state='excluded';job.reason='RECIPIENT_SUPPRESSED';}
  else if(urgent){job.reason='TRANSACTIONAL_PRIORITY';}
  else{
   const url='https://mirpanel-frankfurt.onrender.com/api/community/marketing/unsubscribe?t='+security.decryptSecret(job.unsubscribeTokenCipher);
   const page=await fetch(url,{signal:AbortSignal.timeout(15000)});if(!page.ok||!(await page.text()).includes('Abunəlikdən çıx'))throw Error('UNSUBSCRIBE_NOT_LIVE');
   const message=promoMessage(url);
   const send=scheduleResendMail(pool,async()=>{
    job.state='sending';job.attempts++;job.startedAt=new Date().toISOString();await writeMarketing(client,id,job);
    let response;try{response=await fetch('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+env.ORDER_MAIL_RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':campaignId+':'+hash},body:JSON.stringify({from:`MirPanel <${env.ORDER_MAIL_FROM}>`,to:[security.decryptSecret(job.emailCipher)],...(env.ORDER_MAIL_REPLY_TO?{reply_to:env.ORDER_MAIL_REPLY_TO}:{}),subject:message.subject,text:message.textBody,html:message.htmlBody,headers:{'List-Unsubscribe':'<'+url+'>','List-Unsubscribe-Post':'List-Unsubscribe=One-Click'},tags:[{name:'campaign',value:campaignId}]})});}
    catch{throw Object.assign(Error('SEND_RESULT_UNKNOWN'),{deliveryDisposition:'uncertain'});}
    const data=await response.json().catch(()=>({}));
    if(response.ok&&data.id){job.state='accepted';job.providerId=data.id;return;}
    if(response.status===429){const quota=data.name==='daily_quota_exceeded'?'SEND_DAILY_QUOTA':data.name==='monthly_quota_exceeded'?'SEND_MONTHLY_QUOTA':'SEND_RATE_LIMITED';throw Object.assign(Error(quota),{deliveryDisposition:'retry',deliveryCode:quota,retryAfterMs:Math.max(Number(response.headers.get('retry-after'))*1000||60000,60000)});}
    throw Object.assign(Error(response.status>=500?'SEND_RESULT_UNKNOWN':'SEND_REJECTED_'+response.status),{deliveryDisposition:response.status>=500?'uncertain':'failed'});
   });
   try{await send('marketing',{});}catch(e){job.state=e.deliveryDisposition==='retry'?'queued':e.deliveryDisposition==='failed'?'failed':'uncertain';job.reason=e.deliveryCode||e.message;}
  }
  job.updatedAt=new Date().toISOString();await writeMarketing(client,id,job);
 }
 // A process interrupted after submission is never blindly replayed.
 console.log(JSON.stringify({campaignId,state:job?.state||'not_enqueued',attempts:job?.attempts||0,reason:job?.reason,providerId:job?.providerId,providerEvent:job?.providerEvent,registeredMarketingRecipients:0,explicitRecipients:1}));
}finally{if(client){await client.query('select pg_advisory_unlock(715321,202612)').catch(()=>{});client.release();}await pool.end();}
