import assert from 'node:assert/strict';import fs from 'node:fs';import {createHmac,randomUUID} from 'node:crypto';import {shopFixture} from './shop-test-fixture.mjs';import {createCodeDelivery} from '../mirpanel-admin/community/code-delivery.mjs';
const f=await shopFixture(),{pool}=f,secret='synthetic-auth-secret-for-code-queue',sent=[];let reject,unknown=false,checks=0;
await pool.query(`update "user" set "emailVerified"=false where id='a'`);
await pool.query(fs.readFileSync('mirpanel-admin/community/mail-queue-telemetry.sql','utf8'));
const transport=async(k,p)=>{assert.equal(k,'code');if(reject)throw Object.assign(Error('Synthetic provider rejection'),reject);sent.push(p.code);if(unknown)throw Object.assign(Error('Synthetic lost response'),{deliveryDisposition:'uncertain',deliveryCode:'SEND_RESULT_UNKNOWN'});return {id:'synthetic-'+sent.length};};
let queue=createCodeDelivery(pool,secret,transport,{backoff:[1,2,3]});
const eq=(a,b)=>{assert.deepEqual(a,b);checks++;},user='a',key='mirpanel-email-code:'+user;
async function make({code='004080',address='synthetic@example.test',expires=Date.now()+600000}={}){const at=Date.now(),hash=createHmac('sha256',secret).update(JSON.stringify(['email-confirmation',user,address,code])).digest('hex');await pool.query('insert into verification(id,identifier,value,"expiresAt") values($1,$1,$2,now()+interval \'1 day\') on conflict(id) do update set value=excluded.value',[key,JSON.stringify({email:address,sent:at,pendingHash:hash,pendingExpires:expires,deliveryState:'queued',attempts:0})]);const id=await queue.enqueue(pool,{userId:user,address,sent:at,hash,expires,code});return id;}
const status=async()=>JSON.parse((await pool.query('select value from verification where id=$1',[key])).rows[0].value);
const due=id=>pool.query('update verification set value=jsonb_set(value::jsonb,\'{nextAt}\',\'0\')::text where id=$1',[id]);
try{
 let id=await make();let stored=(await pool.query('select value from verification where id=$1',[id])).rows[0].value;eq(stored.includes('004080'),false);eq(stored.includes('synthetic@example.test'),false);await Promise.all([queue.process(id),queue.process(id)]);eq(sent.length,1);eq((await status()).deliveryState,'accepted');eq((await status()).pendingHash,undefined);
 id=await make();reject={deliveryDisposition:'retry',deliveryCode:'SEND_RATE_LIMITED',retryAfterMs:90000};await queue.process(id);eq((await status()).deliveryState,'retry');assert((await status()).retryAt>Date.now()+89000);checks++;await queue.process(id);eq(sent.length,1);
 queue=createCodeDelivery(pool,secret,transport,{backoff:[1,2,3]});reject=null;await due(id);await queue.wake();eq(sent.length,2);eq((await status()).deliveryState,'accepted');
 id=await make({code:'111111'});await make({code:'222222',address:'changed@example.test'});await queue.process(id);eq(sent.length,2);await queue.wake();eq(sent.at(-1),'222222');
 id=await make({expires:Date.now()-1});await queue.process(id);eq(sent.length,3);eq((await status()).deliveryState,'failed');
 id=await make();unknown=true;await queue.process(id);eq((await status()).deliveryState,'uncertain');await queue.wake();eq(sent.length,4);unknown=false;
 id=await make();await pool.query('update verification set identifier=\'mirpanel-code/sending\',"updatedAt"=now()-interval \'3 minutes\' where id=$1',[id]);await queue.wake();eq((await status()).deliveryState,'uncertain');eq(sent.length,4);
 id=await make();reject={deliveryDisposition:'retry',deliveryCode:'TOKEN_TEMPORARY'};for(let i=0;i<4;i++){await due(id);await queue.process(id);}eq((await status()).deliveryState,'failed');eq(sent.length,4);
 id=await make();reject={deliveryDisposition:'failed',deliveryCode:'TOKEN_REJECTED'};await queue.process(id);eq((await status()).deliveryState,'failed');eq(sent.length,4);
 console.log(JSON.stringify({checks,encryptedPayload:true,restartRecovery:true,explicitRetryBounded:true,retryAfterRespected:true,expiredAndSupersededBlocked:true,parallelSingleSend:true,unknownNotReplayed:true,realEmails:0}));
}finally{await queue.stop();await f.close();}
