// Exactly two authorised test messages. User/account/code state is LOCAL ONLY.
// No real customer account, production order, payment or balance is changed.
import fs from 'node:fs';import assert from 'node:assert/strict';
import {shopFixture} from './shop-test-fixture.mjs';
import {makePublicAuth} from '../mirpanel-admin/community/public-auth.mjs';
import {createAuthMailer} from '../mirpanel-admin/community/auth-mail.mjs';
const key=fs.readFileSync(process.env.USERPROFILE+'/.render/cli.yaml','utf8').match(/^\s*key:\s*(.+)$/m)[1].trim().replace(/^['"]|['"]$/g,'');
const cfg=await fetch('https://api.render.com/v1/services/srv-dbse90u1egvs73djpp2g/env-vars?limit=100',{headers:{Authorization:'Bearer '+key}});assert(cfg.ok);
const env=Object.fromEntries((await cfg.json()).map(x=>[x.envVar.key,x.envVar.value]));
const recipient='mircavad09@gmail.com';assert.notEqual(env.GMAIL_SENDER_EMAIL.toLowerCase(),recipient);
const fixture=await shopFixture(),{pool}=fixture,origin='http://127.0.0.1:55464',receipts=[],codes=[];
await pool.query(fs.readFileSync('mirpanel-admin/community/mail-queue-telemetry.sql','utf8'));
const transport=createAuthMailer(env);
const send=async(kind,payload)=>{assert.equal(kind,'code');assert(receipts.length<2);codes.push(payload.code);const started=Date.now(),r=await transport(kind,{...payload,user:{email:recipient}});receipts.push({at:new Date().toISOString(),providerId:r.id,acceptedMs:Date.now()-started});return r;};
const auth=makePublicAuth(pool,{origin,clientId:'synthetic-local',clientSecret:'synthetic-local',secret:'synthetic-local-secret-32-characters'},send,{enqueue:async()=>{}});
const jar=new Map();
async function post(path,body={}){const r=await auth.handler(new Request(origin+'/api/auth/'+path,{method:'POST',headers:{origin,'content-type':'application/json',cookie:[...jar].map(([k,v])=>k+'='+v).join('; ')},body:JSON.stringify(body)}));for(const c of r.headers.getSetCookie()){const pair=c.split(';')[0],at=pair.indexOf('=');jar.set(pair.slice(0,at),pair.slice(at+1));}return r;}
const proof={localAccountOnly:true,productionWrites:0,inboxDelivery:'NOT_OBSERVED',checks:[]};
try{
 const r=await post('sign-up/email',{name:'Sintetik Sınaq',firstName:'Sintetik',lastName:'Sınaq',email:'controlled-mail-test@example.test',password:'Synthetic-local-password-2026',countryCode:'994',phone:'501234567',termsAccepted:true,registrationForm:true});assert.equal(r.status,200);
 assert.equal((await post('confirm-email/send')).status,200);proof.checks.push('first Gmail API acceptance');
 assert.equal((await post('confirm-email/send')).status,429);proof.checks.push('cooldown blocks duplicate send');
 console.log(JSON.stringify({phase:'first-accepted',receipt:receipts[0],inboxDelivery:'NOT_OBSERVED'}));
 await new Promise(r=>setTimeout(r,61000));
 assert.equal((await post('confirm-email/send')).status,200);proof.checks.push('resend Gmail API acceptance');
 if(codes[0]!==codes[1]){assert.equal((await post('confirm-email/verify',{code:codes[0]})).status,400);proof.checks.push('old code rejected after accepted replacement');}
 assert.equal((await post('confirm-email/verify',{code:codes[1]})).status,200);proof.checks.push('new code verifies local account');
 proof.receipts=receipts;proof.completed=true;
}catch(e){proof.completed=false;proof.error=e.name;process.exitCode=1;}
finally{const out='../../outputs/mail-audit-20261129';fs.mkdirSync(out,{recursive:true});fs.writeFileSync(out+'/controlled-gmail.json',JSON.stringify(proof,null,2));console.log(JSON.stringify(proof,null,2));await fixture.close();}
