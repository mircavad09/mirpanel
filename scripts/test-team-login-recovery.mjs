import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {registerHooks} from 'node:module';

registerHooks({load(url,context,nextLoad){
 const entry=nextLoad(url,context);
 if(!url.endsWith('/community/owner-auth.mjs'))return entry;
 return {...entry,source:String(entry.source).replace(/export const OWNER_EMAIL='[^']+';/,"export const OWNER_EMAIL='numune@example.com';")};
}});
if(process.argv[1]===fileURLToPath(import.meta.url))await run();

async function run(){
 process.env.NODE_OPTIONS=(process.env.NODE_OPTIONS||'')+' --import='+import.meta.url;
 const {startTeamShell}=await import('./team-shell-harness.mjs');
 const {createTeamStore}=await import('../mirpanel-admin/team/team-store.mjs');
 const h=await startTeamShell(),{base,pool}=h;
 try{
  function session(){
   const cookies=new Map();
   return async(path,status,{body,csrf,method=body?'POST':'GET'}={})=>{
    const r=await fetch(base+path,{method,headers:{Origin:base,Cookie:[...cookies].map(([k,v])=>k+'='+v).join('; '),
     ...(body?{'Content-Type':'application/json'}:{}),...(csrf?{'X-CSRF-Token':csrf}:{})},body:body&&JSON.stringify(body),signal:AbortSignal.timeout(6000)});
    for(const c of r.headers.getSetCookie()){const pair=c.split(';')[0],at=pair.indexOf('=');cookies.set(pair.slice(0,at),pair.slice(at+1));}
    const data=await r.json();assert.equal(r.status,status,path+' '+String(data.code||''));return data;
   };
  }
  const owner=session(),operator=session(),staff=session(),pass='Test-Pass-123';
  await owner('/api/login',200,{body:h.ownerLogin});
  const csrf=(await owner('/api/session',200)).csrfToken;
  const accounts='/api/admin/team/accounts';
  const {id}=await owner(accounts,201,{csrf,body:{login:'sultan',password:pass,role:'seller',products:[]}});
  const sign=(login,password=pass,status=200)=>operator('/api/team/login',status,{body:{login,password}});
  await sign('Sultan');await sign(' sultan ');
  for(let n=0;n<4;n++)await sign('Sultan','Wrong-synthetic',401);
  const lock=await sign(' sultan ','Wrong-synthetic',429);
  assert.equal(lock.code,'TEAM_LOCKED');assert.equal(lock.retryMinutes,15);
  await sign('Sultan',pass,429);
  // Another IP bucket is independent; a successful sign-in on it must not clear the first one.
  const store=createTeamStore(async()=>pool);
  await store.authenticate('SULTAN',pass,'different-synthetic-ip');
  await sign('Sultan',pass,429);
  const unlock=accounts+'/'+id+'/unlock';
  await staff('/api/team/login',200,{body:{login:'qa.staff',password:'Synthetic-staff-1'}});
  await staff(unlock,403,{body:{}});
  await operator(unlock,403,{body:{}});
  assert.ok((await owner(accounts,200)).accounts.find(a=>a.id===id).lockedUntil);
  await owner(unlock,200,{csrf,body:{}});
  await sign(' sultan ');
  await sign('SULTAN','Wrong-synthetic',401);await sign('Sultan');
  assert.equal((await pool.query('select count(*)::int n from mirpanel_community.team_login_attempts where account_id=$1',[id])).rows[0].n,0);
  assert.equal((await pool.query("select count(*)::int n from mirpanel_community.team_audit_log where action='team.login_unlocked' and target=$1",[id])).rows[0].n,1);
  console.log('T1 PASS: normalized login, lockout, IP isolation, owner unlock and audit, staff and seller denied');
  await owner(accounts,409,{csrf,body:{login:' SULTAN ',password:pass,role:'seller'}});
  assert.equal((await pool.query("select count(*)::int n from mirpanel_community.team_accounts where lower(btrim(login))='sultan'")).rows[0].n,1);
  console.log('T2 PASS: case-insensitive duplicate rejected');
  const globalLogin='synthetic-global-limit';
  const {id:globalId}=await owner(accounts,201,{csrf,body:{login:globalLogin,password:pass,role:'seller'}});
  const hitLimit=async()=>{
   for(let ip=0;ip<4;ip++)for(let attempt=0;attempt<5;attempt++){
    const expectedMinutes=attempt===4?(ip===3?60:15):undefined;
    await assert.rejects(store.authenticate(globalLogin,'Wrong-synthetic','synthetic-ip-'+ip),
     error=>error.status===(expectedMinutes?429:401)&&error.retryMinutes===expectedMinutes);
   }
  };
  await hitLimit();
  const blocked=await sign(globalLogin,pass,429);
  assert.equal(blocked.code,'TEAM_LOCKED');assert.equal(blocked.retryMinutes,60);
  await assert.rejects(store.authenticate(globalLogin,pass,'fifth-synthetic-ip'),{status:429,retryMinutes:60});
  assert.ok((await owner(accounts,200)).accounts.find(a=>a.id===globalId).lockedUntil);
  await owner(accounts+'/'+globalId+'/unlock',200,{csrf,body:{}});
  await sign(globalLogin);
  assert.equal((await pool.query('select count(*)::int n from mirpanel_community.team_account_login_limits where account_id=$1',[globalId])).rows[0].n,0);
  await hitLimit();
  const updatedPass='Test-Pass-124';
  await owner(accounts+'/'+globalId,200,{method:'PATCH',csrf,body:{password:updatedPass}});
  await sign(globalLogin,updatedPass);
  console.log('Account-wide PASS: 20 failures over four IPs; correct password yields 429; owner unlock and password reset restore sign-in');
 }finally{await h.close();}
}
