import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {randomUUID} from 'node:crypto';
import {chromium} from 'playwright';
registerHooks({load(url,ctx,next){const e=next(url,ctx);return url.endsWith('/community/owner-auth.mjs')?{...e,source:String(e.source).replace(/export const OWNER_EMAIL='[^']+';/,"export const OWNER_EMAIL='owner@example.test';")}:e;}});
const {startTeamShell}=await import('../../scripts/team-shell-harness.mjs');
const {makePublicAuth}=await import('../../mirpanel-admin/community/public-auth.mjs');
test('authenticated owner can issue a one-time credential only; Google link and reset flow survive',{timeout:105000},async()=>{
 process.env.MIRPANEL_RUNTIME_ROLE='web';const h=await startTeamShell({syntheticOwnerEmail:'owner@example.test'});let browser;
 const db=h.pool,origin=h.base,path=origin+'/api/admin/community/generate-user-password';
 try{
  const resetMail=[];
  const auth=makePublicAuth(db,{origin,secret:h.authSecret,clientId:'synthetic',clientSecret:'synthetic'},async(kind,data)=>resetMail.push({kind,data}), {enqueue:async()=>{}});
  const authContext=await auth.$context;
  const old='Only-Synthetic-Old-42';
  await db.query(`insert into account(id,"accountId","providerId","userId",password,"updatedAt") values($1,'a','credential','a',$2,now()),($3,'1234567890910','google','b',null,now())`,[randomUUID(),await authContext.password.hash(old),randomUUID()]);
  browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
  const owner=await browser.newContext();const login=await owner.request.post(origin+'/api/login',{headers:{origin},data:h.ownerLogin});assert.equal(login.status(),200);
  const csrf=(await (await owner.request.get(origin+'/api/session')).json()).csrfToken;
  const post=(context,userId,confirmed=true,csrfToken=csrf)=>context.request.post(path,{headers:{origin,'X-CSRF-Token':csrfToken},data:{userId,confirmed}});
  assert.equal((await post(owner,'owner')).status(),403);
  assert.equal((await post(owner,'a',false)).status(),400);
  const signin=(ctx,email,password)=>ctx.request.post(origin+'/api/auth/sign-in/email',{headers:{origin},data:{email,password}});
  const customer=await browser.newContext();assert.equal((await signin(customer,'a@example.test',old)).status(),200);
  assert.equal((await post(customer,'a')).status(),403);
  for(const [login,password] of [['qa.staff','Synthetic-staff-1'],['qa.seller.a','Synthetic-seller-1']]){
   const member=await browser.newContext();const r=await member.request.post(origin+'/api/team/login',{headers:{origin},data:{login,password}});assert.equal(r.status(),200);assert.equal((await post(member,'a',true,(await r.json()).csrfToken)).status(),403);await member.close();
  }
  const secrets=[];
  for(const user of ['a','b']){
   const issued=await post(owner,user);assert.equal(issued.status(),200);assert.match(issued.headers()['cache-control'],/no-store/);
   const {password}=await issued.json();assert.match(password,/^[A-Za-z0-9]{4}(?:-[A-Za-z0-9]{4}){2}$/);secrets.push(password);
   const credentials=(await db.query(`select password from account where "userId"=$1 and "providerId"='credential'`,[user])).rows;
   assert.equal(credentials.length,1);assert(credentials[0].password!==password,'plaintext must never be persisted');
   assert.equal((await signin(await browser.newContext(),user+'@example.test',password)).status(),200);
   const details=await owner.request.get(origin+'/api/admin/community/user-controls?userId='+user);assert.equal(details.status(),200);
   const body=await details.text();assert(!body.includes(password));assert.equal(JSON.parse(body).identity.password_source,'admin');
  }
  await assert.rejects(auth.api.signInEmail({body:{email:'a@example.test',password:old}}),e=>e.statusCode===401);
  assert(!(await (await customer.request.get(origin+'/api/auth/get-session')).json())?.user);
  assert.equal((await db.query(`select "accountId" from account where "userId"='b' and "providerId"='google'`)).rows[0].accountId,'1234567890910');
  const audit=(await db.query(`select actor_id,target_id,details from community_audit where action='customer-password-generated' order by id`)).rows;
  assert.deepEqual(audit.map(r=>[r.actor_id,r.target_id]),[['owner','a'],['owner','b']]);
  for(const secret of secrets)assert(!JSON.stringify(audit).includes(secret)&&!h.logs.join('').includes(secret));
  await auth.api.requestPasswordReset({body:{email:'a@example.test',redirectTo:origin+'/hesab?mode=new-password'}});
  assert.equal(resetMail.length,1);assert.equal(resetMail[0].kind,'reset');assert.equal(new URL(resetMail[0].data.url).origin,origin);
  const resetPassword='Only-Synthetic-Link-42';
  await auth.api.resetPassword({body:{token:resetMail[0].data.token,newPassword:resetPassword}});
  assert.equal((await auth.api.signInEmail({body:{email:'a@example.test',password:resetPassword}})).user.id,'a');
  await assert.rejects(auth.api.signInEmail({body:{email:'a@example.test',password:secrets[0]}}),e=>e.statusCode===401);
  const signup=await (await browser.newContext()).request.post(origin+'/api/auth/sign-up/email',{headers:{origin},data:{name:'Nümunə İstifadəçi',firstName:'Nümunə',lastName:'İstifadəçi',email:'signup@example.test',password:'Only-Synthetic-Signup-42',countryCode:'994',phone:'501234567',termsAccepted:true}});
  assert.equal(signup.status(),200);assert.equal((await signup.json()).registrationCreated,true);
 }finally{await browser?.close();await h.close();}
});
