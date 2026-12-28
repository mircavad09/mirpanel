// PF-1: a signed-in customer renews the password with a code sent to the account's own address.
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {openProfile,addCustomer,CUSTOMER} from './pf1-site.mjs';
import {makePublicAuth} from '../../mirpanel-admin/community/public-auth.mjs';

test('password code: own address only, 10 minutes, five tries, one use, other sign-ins closed',{timeout:110000},async()=>{
 const site=await openProfile({launch:false}),{pool}=site,origin='http://127.0.0.1:55999',next='Yeni-Sifre-456',mail=[],logs=[];
 const print={log:console.log,warn:console.warn,error:console.error,info:console.info};
 for(const kind of Object.keys(print))console[kind]=(...values)=>{logs.push(values.map(String).join(' '));};
 try{
  const auth=makePublicAuth(pool,{origin,secret:randomBytes(32).toString('base64url'),clientId:'synthetic',clientSecret:'synthetic'},async(kind,data)=>{mail.push({kind,...data});return {id:'synthetic-'+mail.length};},{enqueue:async()=>{}});
  const call=async(path,body,cookie='')=>{
   const r=await auth.handler(new Request(origin+'/api/auth/'+path,{method:'POST',headers:{'Content-Type':'application/json',Origin:origin,...(cookie?{cookie}:{})},body:JSON.stringify(body)}));
   const text=await r.text();return {status:r.status,text,data:text?JSON.parse(text):null,cookie:r.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ')};
  };
  const signIn=async()=>{const r=await call('sign-in/email',{email:CUSTOMER.email,password:CUSTOMER.password});assert.equal(r.status,200,r.text);return r.cookie;};
  const key=async()=>(await pool.query("select id,value from mirpanel_community.verification where id like '%password%'")).rows[0];
  const edit=async change=>{const row=await key(),value={...JSON.parse(row.value),...change};await pool.query('update mirpanel_community.verification set value=$2 where id=$1',[row.id,JSON.stringify(value)]);};
  const sessions=async()=>(await pool.query('select count(*)::int n from mirpanel_community.session where "userId"=$1',[CUSTOMER.id])).rows[0].n;
  const works=async password=>(await auth.$context).password.verify({password,hash:(await pool.query('select password from mirpanel_community.account where "userId"=$1 and "providerId"=\'credential\'',[CUSTOMER.id])).rows[0].password});
  const again=()=>edit({sent:Date.now()-61000,retryAt:0});
  const code=()=>mail.filter(m=>m.kind==='code').at(-1).code;

  assert.equal((await call('password-code/send',{})).status,401,'signed out');
  const here=await signIn(),there=await signIn();assert.equal(await sessions(),2);
  // An address in the request is not used: the code goes to the account's own address.
  await call('password-code/send',{email:'basqa@example.com',address:'basqa@example.com'},here);
  if(!mail.length)assert.equal((await call('password-code/send',{},here)).status,200);
  assert.equal(mail.length,1);assert.equal(mail[0].user.email,CUSTOMER.email);assert.equal(mail[0].purpose,'password');assert.match(code(),/^\d{6}$/);
  const stored=await key();assert(!stored.value.includes(code()),'only a digest is stored');
  assert(JSON.parse(stored.value).expires-Date.now()<=600000);
  const soon=await call('password-code/send',{},here);assert.equal(soon.status,429);assert.equal(soon.data.code,'PASSWORD_CODE_COOLDOWN');assert(soon.data.retryAfter>0&&soon.data.retryAfter<=60);assert.equal(mail.length,1);

  const wrong=()=>code()==='111111'?'222222':'111111',verify=(value,password=next)=>call('password-code/verify',{code:value,password},here);
  assert.equal((await verify(code(),'qisa')).data.code,'PASSWORD_LENGTH');
  for(let n=1;n<5;n++)assert.equal((await verify(wrong())).data.code,'PASSWORD_CODE_WRONG');
  assert.equal((await verify(wrong())).data.code,'PASSWORD_CODE_LOCKED');
  assert.equal((await verify(code())).data.code,'PASSWORD_CODE_LOCKED','the right code no longer works after five wrong ones');

  await pool.query('delete from mirpanel_community.verification where id=$1',[stored.id]);
  assert.equal((await call('password-code/send',{},here)).status,200);
  await edit({expires:Date.now()-1,pendingExpires:0});
  assert.equal((await verify(code())).data.code,'PASSWORD_CODE_EXPIRED');

  await again();assert.equal((await call('password-code/send',{},here)).status,200);const good=code();
  // The address confirmation code and this code are separate things.
  const confirmation=await call('email-confirmation/verify',{code:good},here);assert.notEqual(confirmation.data?.verified,true);
  assert.equal(await works(CUSTOMER.password),true);
  const done=await verify(good);assert.equal(done.status,200,done.text);assert(!done.text.includes(next));
  assert.equal(await sessions(),1);
  const me=cookie=>auth.api.getSession({headers:new Headers({cookie})});
  assert.equal((await me(here))?.user.id,CUSTOMER.id,'this device stays signed in');assert.equal(await me(there),null);
  assert.equal((await verify(good)).data.code,'PASSWORD_CODE_EXPIRED','one use');
  assert.equal(await works(CUSTOMER.password),false);assert.equal(await works(next),true);

  // Google-only account: no password row, the server refuses as well.
  await addCustomer(pool,{id:'p2',email:'google@example.com',google:true});
  const token=randomBytes(24).toString('hex'),before=mail.length;
  const context=await auth.$context,session=await context.internalAdapter.createSession('p2');assert(session&&token);
  const {createHmac}=await import('node:crypto'),signed=session.token+'.'+createHmac('sha256',context.secret).update(session.token).digest('base64');
  const google=context.authCookies.sessionToken.name+'='+encodeURIComponent(signed);
  assert.equal((await me(google))?.user.id,'p2');
  const refused=await call('password-code/send',{},google);assert.equal(refused.status,403);assert.equal(refused.data.code,'PASSWORD_NOT_USED');
  assert.equal((await call('password-code/verify',{code:'123456',password:next},google)).data.code,'PASSWORD_NOT_USED');assert.equal(mail.length,before);
  await pool.query('update mirpanel_community."user" set "emailVerified"=false where id=$1',[CUSTOMER.id]);
  assert.equal((await call('password-code/send',{},here)).data.code,'EMAIL_NOT_VERIFIED');
  const text=logs.join('\n');for(const secret of [next,good,CUSTOMER.password])assert(!text.includes(secret),'nothing secret in the log');
 }finally{Object.assign(console,print);await site.close();}
});
