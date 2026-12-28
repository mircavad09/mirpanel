// HM-1: a staff or seller sign-in lives while the person works. Fake clock, disposable loopback PostgreSQL,
// the real routes and the real account store. Synthetic accounts only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import pg from '../../mirpanel-admin/node_modules/pg/lib/index.js';
import {createTeamStore} from '../../mirpanel-admin/team/team-store.mjs';
import {createTeamSettings} from '../../mirpanel-admin/team/team-settings.mjs';
import {createTeamHttp} from '../../mirpanel-admin/team/team-http.mjs';
import {trackFixturePool} from './close-fixture-pool.mjs';

const MIN=60000,HOUR=60*MIN,DAY=24*HOUR,start=Date.parse('2026-12-28T12:00:00+04:00');
const ORIGIN='https://panel.example.test',SECRET='synthetic-staff-session-secret',PASSWORD='Test-Pass-123';
const clock={t:start},owner={id:null,login:'owner',role:'owner'};
let pool,control,closePool,database,store,http,number=0,writes=0;

test.before(async()=>{
 const port=Number(process.env.MIRPANEL_SHOP_TEST_PORT);assert(port>1024&&port<65536);
 const config={host:'127.0.0.1',port,user:process.env.MIRPANEL_SHOP_TEST_USER||'shop_test',connectionTimeoutMillis:3000,statement_timeout:5000};
 database='hm1_'+randomUUID().replaceAll('-','');
 // Creating and dropping a database waits for the disk of the whole test server, so only the tested pool has a limit.
 control=new pg.Client({...config,statement_timeout:0,database:'postgres'});await control.connect();await control.query('create database '+database);
 pool=new pg.Pool({...config,database});closePool=trackFixturePool(pool);
 await pool.query('create schema mirpanel_community');
 const query=pool.query.bind(pool);
 pool.query=(sql,...rest)=>{if(/^\s*(insert|update|delete)\b/i.test(sql?.text||sql))writes++;return query(sql,...rest);};
 store=createTeamStore(async()=>pool,{now:()=>clock.t});
 const settings=createTeamSettings({getPool:async()=>pool,origin:ORIGIN});
 const json=(res,status,value,headers={})=>{Object.assign(res,{status,value,headers});};
 http=createTeamHttp({store,settings,secret:SECRET,json,readRawBody:async req=>Buffer.from(req.raw||''),sameOrigin:req=>req.headers.origin===ORIGIN,
  safeEqual:(a,b)=>a===b,isOwnerSession:async()=>false,ownerMutation:()=>false,getOrder:async()=>null,now:()=>clock.t,log:()=>{}});
});
test.after(async()=>{try{await closePool();await control.query('drop database '+database);}finally{await control.end();}});
test.beforeEach(()=>{clock.t=start;});

// One browser: keeps the cookie exactly as a browser does (Max-Age against the clock).
function browser(){
 const jar={value:null,until:null,persistent:false};let csrf='';
 const cookie=()=>{if(jar.until!==null&&clock.t>=jar.until)jar.value=null;return jar.value?'mirpanel_team='+jar.value:'';};
 function store(header){
  if(!header)return;
  const [pair,...parts]=header.split('; '),age=parts.find(x=>x.startsWith('Max-Age='));
  assert.ok(parts.includes('HttpOnly')&&parts.includes('SameSite=Lax'));
  jar.value=pair.slice('mirpanel_team='.length)||null;jar.persistent=!!age;jar.until=age?clock.t+Number(age.slice(8))*1000:null;
 }
 async function call(path,{method='POST',body,token=csrf,keep=true,origin=ORIGIN}={}){
  const req={method,url:path,headers:{origin,cookie:cookie(),'x-csrf-token':token},raw:body&&JSON.stringify(body),socket:{}},res={setHeader(){},writeHead(){return this;},end(){}};
  assert.equal(await http.handle(req,res,path),true);
  if(keep)store(res.headers?.['Set-Cookie']);
  return {status:res.status,...res.value,setCookie:res.headers?.['Set-Cookie']};
 }
 const b={jar,call,store,
  async login(name,extra={}){const r=await call('/api/team/login',{body:{login:name,password:PASSWORD,...extra}});assert.equal(r.status,200);return b.me();},
  async me(){const r=await call('/api/team/me',{method:'GET'});if(r.status===200)csrf=r.csrfToken;return r;},
  act:(options)=>call('/api/team/session/extend',options),
  get csrf(){return csrf;},set csrf(v){csrf=v;}};
 return b;
}
async function account(role='staff'){
 const login='numune.'+role+(++number);
 const {id}=await store.create(owner,{login,role,password:PASSWORD,...(role==='seller'?{products:['alpha']}:{})});
 return {id,login};
}

for(const role of ['staff','seller'])test(role+': work extends the sign-in, background requests do not, 12 idle hours end it',async()=>{
 const {login}=await account(role),b=browser();await b.login(login);
 const token=b.csrf;
 // Thirty hours of work with an action every hour.
 for(let hour=1;hour<=30;hour++){clock.t+=HOUR;const r=await b.act();assert.equal(r.status,200,'hour '+hour);assert.equal(r.extended,true);}
 assert.equal((await b.me()).status,200);assert.equal(b.csrf,token,'the security token stays the same');
 // Only background requests from here: they answer, and change nothing.
 const last=clock.t;
 for(let hour=1;hour<=11;hour++){
  clock.t+=HOUR;const r=await b.call('/api/team/me',{method:'GET'});assert.equal(r.status,200);assert.equal(r.setCookie,undefined);
  assert.equal((await b.call('/api/team/activity/heartbeat',{body:{visibleSeconds:30}})).setCookie,undefined);
 }
 clock.t=last+12*HOUR-MIN;assert.equal((await b.me()).status,200);
 clock.t=last+12*HOUR+1000;assert.equal((await b.me()).status,401);assert.equal((await b.act()).status,401);
});

test('thirty days after the first sign-in the password is needed even at work',async()=>{
 const {login}=await account(),b=browser();await b.login(login);
 while(clock.t<start+30*DAY-6*HOUR){clock.t+=6*HOUR;assert.equal((await b.act()).status,200);}
 clock.t=start+30*DAY-MIN;assert.equal((await b.act()).status,200);assert.equal((await b.me()).status,200);
 clock.t=start+30*DAY+1000;b.jar.until=null;assert.equal((await b.me()).status,401);
});

test('an extension is rare and writes nothing to the database',async()=>{
 const {login}=await account(),b=browser();await b.login(login);
 writes=0;
 clock.t+=MIN;const early=await b.act();assert.equal(early.extended,false);assert.equal(early.setCookie,undefined);
 clock.t+=5*MIN;assert.equal((await b.act()).extended,true);
 assert.equal(writes,0);
});

test('"remember me" keeps its meaning after an extension and a password change',async()=>{
 const {login}=await account(),short=browser(),long=browser();
 await short.login(login,{remember:false});await long.login(login,{remember:true});
 assert.equal(short.jar.persistent,false);assert.equal(long.jar.persistent,true);
 clock.t+=HOUR;await short.act();await long.act();
 assert.equal(short.jar.persistent,false,'closing the browser still ends it');assert.equal(long.jar.persistent,true);
 const changed=await short.call('/api/team/settings/password',{body:{currentPassword:PASSWORD,newPassword:'Test-Pass-456'}});
 assert.equal(changed.status,200);assert.equal(short.jar.persistent,false);
 short.csrf=changed.csrfToken;assert.equal((await short.act({})).status,200);
});

test('two tabs and parallel requests never lose the security token',async()=>{
 const {login}=await account(),b=browser();await b.login(login);clock.t+=HOUR;
 const answers=await Promise.all([b.act(),b.act(),...Array.from({length:6},()=>b.call('/api/team/activity/heartbeat',{body:{visibleSeconds:1}}))]);
 assert.ok(answers.every(r=>r.status!==403&&r.status!==401),JSON.stringify(answers.map(r=>r.status)));
 // The answers of two tabs may arrive in any order.
 for(const r of answers.slice(0,2).reverse())b.store(r.setCookie);
 assert.equal((await b.call('/api/team/session/extend',{})).status,200);
});

test('the extension keeps the origin and token checks',async()=>{
 const {login}=await account(),b=browser();await b.login(login);clock.t+=HOUR;
 for(const options of [{token:'wrong'},{token:''},{origin:'https://elsewhere.example.test'}]){
  const r=await b.act(options);assert.equal(r.status,403);assert.equal(r.setCookie,undefined);
 }
 assert.equal((await b.act({method:'GET'})).status,405);
});

test('a signed-out sign-in never returns, not even with a late answer',async()=>{
 const {login}=await account(),b=browser(),other=browser();await b.login(login);await other.login(login);
 clock.t+=HOUR;
 const late=await b.act({keep:false}),before=b.jar.value;assert.equal(late.extended,true);
 assert.equal((await b.call('/api/team/logout',{body:{}})).status,200);assert.equal(b.jar.value,null);
 b.store(late.setCookie);assert.equal((await b.me()).status,401,'the late cookie is refused');
 b.jar.value=before;b.jar.until=null;assert.equal((await b.me()).status,401,'a copy of the old cookie is refused');
 assert.equal((await b.act()).status,401);
 assert.equal((await other.me()).status,200,'another device stays signed in');
 await b.login(login);assert.equal((await b.me()).status,200);
});

for(const [name,change] of [
 ['block',id=>store.update(owner,id,{blocked:true})],
 ['password change by the owner',id=>store.update(owner,id,{password:'Test-Pass-789'})],
 ['product change',id=>store.update(owner,id,{products:['beta']})],
])test(name+' ends the sign-in at once and it cannot be extended',async()=>{
 const {id,login}=await account('seller'),b=browser();await b.login(login);clock.t+=HOUR;
 const late=await b.act({keep:false});await change(id);
 assert.equal((await b.act()).status,401);b.store(late.setCookie);
 assert.equal((await b.me()).status,401);assert.equal((await b.act()).status,401);
});

test('"sign out on other devices" ends the others and keeps this one with its 30-day limit',async()=>{
 const {login}=await account(),here=browser(),there=browser();await here.login(login);await there.login(login);
 clock.t+=HOUR;const r=await here.call('/api/team/settings/signout-others',{body:{}});assert.equal(r.status,200);here.csrf=r.csrfToken;
 assert.equal((await there.act()).status,401);assert.equal((await here.act()).status,200);
 while(clock.t<start+30*DAY-6*HOUR){clock.t+=6*HOUR;assert.equal((await here.act()).status,200);}
 clock.t=start+30*DAY+1000;assert.equal((await here.me()).status,401);
});

test('a sign-in from before this release works on and is extended before it ends',async()=>{
 const {id,login}=await account(),b=browser();
 const row=(await pool.query('select session_version from mirpanel_community.team_accounts where id=$1',[id])).rows[0];
 const payload=Buffer.from(JSON.stringify({id,r:'staff',v:row.session_version,exp:Math.floor(clock.t/1000)+12*3600})).toString('base64url');
 const old=payload+'.'+createHmac('sha256',SECRET).update('team-session:'+payload).digest('base64url');
 b.jar.value=old;b.jar.until=clock.t+12*HOUR;
 assert.equal((await b.me()).status,200);const token=b.csrf;
 assert.equal(token,createHmac('sha256',SECRET).update('team-csrf:'+old).digest('hex'),'open pages keep their token');
 clock.t+=HOUR;const early=await b.act();assert.equal(early.status,200);assert.equal(early.extended,false);assert.equal(b.jar.value,old);
 clock.t=start+11*HOUR;assert.equal((await b.act()).extended,true);
 assert.equal(b.jar.persistent,false,'unknown "remember me" is treated as not remembered');
 clock.t=start+20*HOUR;assert.equal((await b.me()).status,200);assert.equal(b.csrf,token);
 await b.call('/api/team/logout',{body:{}});b.jar.value=old;b.jar.until=null;clock.t=start+HOUR;
 assert.equal((await b.me()).status,401);
 const {login:second}=await account(),c=browser();await c.login(second);assert.equal((await c.me()).login,second);assert.notEqual(login,second);
});
