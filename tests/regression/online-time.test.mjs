import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from '../../mirpanel-admin/node_modules/pg/lib/index.js';
import {createTeamStore} from '../../mirpanel-admin/team/team-store.mjs';
import {createTeamHttp} from '../../mirpanel-admin/team/team-http.mjs';
import {recordTeamActivity} from '../../mirpanel-admin/team/team-activity.mjs';
import {createOnlineTime} from '../../mirpanel-admin/public/team-online-time.js';
import {trackFixturePool} from './close-fixture-pool.mjs';

// OV-1: fake clock, disposable loopback PostgreSQL, the real browser counter and the real routes.
const MIN=60000,SEC=1000,noon=Date.parse('2026-12-27T12:00:00+04:00');
const clock={t:noon};
const ORIGIN='https://panel.example.test',SECRET='synthetic-online-time-secret';
let pool,control,closePool,database,store,http,staff,seller,sent=[];

test.before(async()=>{
 const port=Number(process.env.MIRPANEL_SHOP_TEST_PORT);assert(port>1024&&port<65536);
 const config={host:'127.0.0.1',port,user:process.env.MIRPANEL_SHOP_TEST_USER||'shop_test',connectionTimeoutMillis:3000,statement_timeout:5000};
 database='online_'+randomUUID().replaceAll('-','');
 control=new pg.Client({...config,database:'postgres'});await control.connect();await control.query('create database '+database);
 pool=new pg.Pool({...config,database});closePool=trackFixturePool(pool);
 await pool.query('create schema mirpanel_community');
 store=createTeamStore(async()=>pool,{now:()=>clock.t});
 const owner={id:null,login:'owner',role:'owner'};
 staff=await store.create(owner,{login:'numune.isci',role:'staff',password:'Test-Pass-123'});
 seller=await store.create(owner,{login:'numune.satici',role:'seller',password:'Test-Pass-123',products:['alpha']});
 const json=(res,status,value,headers={})=>{res.status=status;res.value=value;res.headers=headers;};
 const ownerOk=req=>req.headers.cookie==='owner=1';
 http=createTeamHttp({store,secret:SECRET,json,readRawBody:async req=>Buffer.from(req.raw||''),sameOrigin:req=>req.headers.origin===ORIGIN,
  safeEqual:(a,b)=>a===b,isOwnerSession:async req=>ownerOk(req),now:()=>clock.t,log:()=>{},
  ownerMutation:(req,res)=>{if(ownerOk(req)&&req.headers.origin===ORIGIN&&req.headers['x-csrf-token']==='owner-token')return true;json(res,403,{});return false;}});
});
test.after(async()=>{try{await closePool();await control.query('drop database '+database);}finally{await control.end();}});
test.beforeEach(async()=>{
 sent=[];
 await pool.query('truncate mirpanel_community.team_activity,mirpanel_community.staff_activity_sessions,mirpanel_community.staff_activity_logins');
 await pool.query('truncate mirpanel_community.team_online_spans,mirpanel_community.team_online_tabs').catch(e=>{if(e.code!=='42P01')throw e;});
});

async function call(path,{method='POST',headers={},body}={}){
 const req={method,url:path,headers:{origin:ORIGIN,...headers},raw:body&&JSON.stringify(body),socket:{}},res={setHeader(){},writeHead(){return this;},end(){}};
 assert.equal(await http.handle(req,res,path),true);
 return {status:res.status,...res.value,headers:res.headers};
}
async function login(name){
 const r=await call('/api/team/login',{body:{login:name,password:'Test-Pass-123'}});assert.equal(r.status,200);
 const cookie=r.headers['Set-Cookie'].split(';')[0];
 const {createHmac}=await import('node:crypto');
 return {cookie,'x-csrf-token':createHmac('sha256',SECRET).update('team-csrf:'+cookie.split('=')[1]).digest('hex')};
}
const ownerHeaders={cookie:'owner=1','x-csrf-token':'owner-token'};
const memory=()=>{const m=new Map();return {get length(){return m.size;},key:i=>[...m.keys()][i]??null,getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};};
const devices=[];
// One open page: real counter → real route. skew = how wrong the computer's clock is.
async function device(member,headers,{skew=0,storage=memory()}={}){
 const d={skew,slept:0,storage,network:'ok',requests:[]};
 const path=member==='owner'?'/api/admin/team/activity/heartbeat':'/api/team/activity/heartbeat';
 d.counter=createOnlineTime({member,store:storage,page:()=>'overview',now:()=>clock.t+d.skew,steady:()=>clock.t-d.slept,send:async body=>{
  d.requests.push({at:clock.t,body});sent.push(body);
  if(d.network==='down')throw Error('offline');
  const reply=await call(path,{headers,body:{accountId:member,...body}});
  if(d.network==='lost')throw Error('answer lost');
  return reply;
 }});
 await d.counter.start();devices.push(d);return d;
}
test.afterEach(()=>{devices.length=0;});
async function run(ms,each=()=>{}){for(const end=clock.t+ms;clock.t<end;){clock.t+=15*SEC;await each(clock.t);for(const d of devices)if(!d.frozen)await d.counter.tick();}}
const read=async id=>(await store.activity()).members[id];
const near=(actual,expected,why)=>assert(Math.abs(actual-expected)<=2,`${why||'seconds'}: ${actual}, expected ${expected}`);

test('1: one action, then 20 quiet minutes = 5 minutes',async()=>{
 clock.t=noon;const d=await device(staff.id,await login('numune.isci'));
 d.counter.action();await run(20*MIN);
 const m=await read(staff.id);near(m.activeSeconds,300);assert.equal(m.presence,'idle');
 assert.equal(Date.parse(m.lastActive),noon);assert.equal(Date.parse(m.lastSeen),noon);
});

test('2: movement every minute for 30 minutes stops 5 minutes after the last one; one signal a minute',async()=>{
 clock.t=noon;const d=await device(staff.id,await login('numune.isci'));
 d.counter.action();
 await run(30*MIN,t=>{if((t-noon)%MIN===0)d.counter.action();});
 assert.equal((await read(staff.id)).presence,'online');
 await run(20*MIN);
 const m=await read(staff.id);near(m.activeSeconds,35*60);
 assert.equal(Date.parse(m.firstActive),noon);assert.equal(Date.parse(m.lastActive),noon+30*MIN);
 for(let i=1;i<d.requests.length;i++)assert(d.requests[i].at-d.requests[i-1].at>=MIN,'signals are at least a minute apart');
 assert.equal(m.timeline.length,1,'one continuous bar');
 // Every figure comes from the same intervals.
 near(m.timeline.reduce((s,x)=>s+Number(x[1]),0),m.activeSeconds);assert.equal(m.week.at(-1).seconds,m.activeSeconds);
});

test('3: a hidden, throttled or frozen tab still counts until 5 minutes after the last action',async()=>{
 clock.t=noon;const d=await device(staff.id,await login('numune.isci'));
 await run(2*MIN,()=>d.counter.action());
 d.frozen=true;await run(15*MIN);d.frozen=false;await run(MIN);
 near((await read(staff.id)).activeSeconds,2*60-15+300);
});

test('4: two tabs and a phone in the same 10 minutes = 10 minutes',async()=>{
 clock.t=noon;const headers=await login('numune.isci'),storage=memory();
 const all=[await device(staff.id,headers,{storage}),await device(staff.id,headers,{storage}),await device(staff.id,headers)];
 all.forEach(d=>d.counter.action());
 await run(5*MIN,()=>all.forEach(d=>d.counter.action()));await run(10*MIN);
 near((await read(staff.id)).activeSeconds,600);
});

test('5: delayed, lost and repeated signals neither lose nor double time',async()=>{
 clock.t=noon;const headers=await login('numune.isci'),d=await device(staff.id,headers);
 d.counter.action();await run(2*MIN,()=>d.counter.action());
 d.network='down';await run(3*MIN,()=>d.counter.action());
 d.network='lost';await run(3*MIN,()=>d.counter.action());
 d.network='ok';await run(12*MIN);
 near((await read(staff.id)).activeSeconds,13*60);
 for(const body of sent)await call('/api/team/activity/heartbeat',{headers,body});
 near((await read(staff.id)).activeSeconds,13*60,'after repeating every signal');
});

test('5b: a crashed page is sent by the next one; closing sends the rest at once',async()=>{
 clock.t=noon;const headers=await login('numune.isci'),storage=memory(),d=await device(staff.id,headers,{storage});
 d.network='down';d.counter.action();await run(4*MIN,()=>d.counter.action());
 devices.length=0;clock.t+=10*MIN;
 const next=await device(staff.id,headers,{storage});await run(2*MIN);
 near((await read(staff.id)).activeSeconds,240);
 next.counter.action();clock.t+=20*SEC;await next.counter.leave();
 const m=await read(staff.id);near(m.activeSeconds,260);assert.equal(m.presence,'offline');
});

test('6: activity over Baku midnight is split between two days',async()=>{
 clock.t=Date.parse('2026-12-27T23:50:00+04:00');const midnight=Date.parse('2026-12-28T00:00:00+04:00');
 const d=await device(staff.id,await login('numune.isci'));
 d.counter.action();await run(13*MIN,()=>d.counter.action());await run(10*MIN);
 const m=await read(staff.id);
 near(m.yesterday.seconds,600);near(m.activeSeconds,8*60);
 assert(Date.parse(m.yesterday.last_active)<midnight&&Date.parse(m.yesterday.last_active)>=midnight-30*SEC);
 assert.equal(Date.parse(m.firstActive),midnight);assert.equal(Date.parse(m.lastActive),midnight+3*MIN);
 assert(Date.parse(m.timeline[0][0])-Number(m.timeline[0][1])*1000>=midnight-1000);
});

test('6b: quiet minutes after midnight are counted but are not an action of the new day',async()=>{
 clock.t=Date.parse('2026-12-27T23:58:00+04:00');
 const d=await device(staff.id,await login('numune.isci'));d.counter.action();await run(10*MIN);
 const m=await read(staff.id);near(m.yesterday.seconds,120);near(m.activeSeconds,180);assert.equal(m.firstActive,null);
});

test('7: the owner is measured, with first and last real action, status and overview data',async()=>{
 clock.t=noon;const d=await device('owner',ownerHeaders);
 assert.equal((await read('owner')).presence,'idle','open panel without an action');
 await run(MIN);const first=clock.t;d.counter.action();await run(6*MIN,()=>d.counter.action());const last=clock.t;
 let m=await read('owner');assert.equal(m.presence,'online');assert.equal(m.online,true);
 assert.equal(Date.parse(m.firstActive),first);assert.equal(Date.parse(m.lastActive),last);
 await run(6*MIN);m=await read('owner');near(m.activeSeconds,11*60);assert.equal(m.presence,'idle');assert.equal(Date.parse(m.lastActive),last);
 await d.counter.leave();devices.length=0;assert.equal((await read('owner')).presence,'offline');
 assert.equal(m.loginCount,0);assert.equal(m.replies,undefined);
});

test('8: future, negative, too long and foreign signals are rejected',async()=>{
 clock.t=noon;const headers=await login('numune.isci'),path='/api/team/activity/heartbeat';
 const span=(start,end,last=end)=>({id:randomUUID(),start,end,first:start,last}),tab=randomUUID();
 const bad=[span(noon+5*MIN,noon+10*MIN),span(noon-MIN,noon+10*MIN),span(noon-MIN,noon-2*MIN),span(noon-60*MIN,noon),
  span(noon-9*MIN,noon,noon-9*MIN),span(noon-26*60*MIN,noon-26*60*MIN+MIN),{...span(noon-MIN,noon),id:'x'},{...span(noon-MIN,noon),start:'1'}];
 for(const item of bad)assert.equal((await call(path,{headers,body:{tab,spans:[item]}})).status,400,JSON.stringify(item));
 assert.equal((await call(path,{headers,body:{tab,accountId:seller.id,spans:[span(noon-MIN,noon)]}})).status,403);
 assert.equal((await call(path,{headers,body:{tab,accountId:'owner',spans:[span(noon-MIN,noon)]}})).status,403);
 assert.equal((await call('/api/admin/team/activity/heartbeat',{headers,body:{tab,spans:[span(noon-MIN,noon)]}})).status,403);
 assert.equal((await call('/api/admin/team/activity/heartbeat',{headers:ownerHeaders,body:{tab,accountId:staff.id,spans:[span(noon-MIN,noon)]}})).status,403);
 assert.equal((await call('/api/admin/team/activity/heartbeat',{headers:{...ownerHeaders,'x-csrf-token':'x'},body:{tab,spans:[]}})).status,403);
 assert.equal((await call(path,{body:{tab,spans:[]}})).status,403,'no session');
 assert.equal((await call('/api/team/activity',{method:'GET',headers})).status,403,'only the owner reads times');
 const all=(await store.activity()).members;for(const id of ['owner',staff.id,seller.id])assert.equal(all[id].activeSeconds,0);
 // One bad interval does not take the good one with it.
 const mixed=await call(path,{headers,body:{tab,spans:[bad[0],span(noon-MIN,noon)]}});
 assert.equal(mixed.status,200);assert.deepEqual(mixed.rejected,[bad[0].id]);near((await read(staff.id)).activeSeconds,60);
});

test('8b: a computer clock that is three hours wrong, then corrected, still lands on server time',async()=>{
 clock.t=noon;const d=await device(staff.id,await login('numune.isci'),{skew:3*60*MIN});
 d.counter.action();await run(5*MIN,()=>d.counter.action());
 d.skew=0;await run(5*MIN,()=>d.counter.action());await run(10*MIN);
 const m=await read(staff.id);assert.equal(Date.parse(m.firstActive),noon);
 near(m.activeSeconds,15*60);assert.equal(Date.parse(m.lastActive),noon+10*MIN);assert.equal(m.timeline.length,1);
});

test('8c: a computer that slept is counted for 5 minutes after the last action only',async()=>{
 clock.t=noon;const d=await device(staff.id,await login('numune.isci'));d.counter.action();await run(MIN);
 clock.t+=3*60*MIN;d.slept+=3*60*MIN;d.counter.action();await run(10*MIN);
 const m=await read(staff.id);near(m.activeSeconds,600);assert.equal(m.timeline.length,2);
});

test('9: an open tab without any action writes 0 seconds',async()=>{
 clock.t=noon;await device(staff.id,await login('numune.isci'));await run(15*MIN);
 const m=await read(staff.id);assert.equal(m.activeSeconds,0);assert.equal(m.firstActive,null);assert.equal(m.presence,'idle');
 assert.equal((await pool.query('select count(*)::int n from mirpanel_community.team_online_spans')).rows[0].n,0);
});

test('old days keep their old total; the release day joins old and new parts once',async()=>{
 const old=noon-24*60*MIN;
 for(let i=0;i<4;i++)await recordTeamActivity(pool,staff.id,old+i*MIN,i?60:0,'overview');
 for(let i=0;i<4;i++)await recordTeamActivity(pool,staff.id,noon+i*MIN,i?60:0,'overview');
 clock.t=noon+3*MIN;let m=await read(staff.id);assert.equal(m.yesterday.seconds,180);assert.equal(m.activeSeconds,180);assert.equal(m.presence,'online');
 clock.t=noon+MIN;const d=await device(staff.id,await login('numune.isci'));d.counter.action();await run(10*MIN);
 m=await read(staff.id);near(m.activeSeconds,360,'12:00–12:06 once');assert.equal(m.yesterday.seconds,180);
 assert.equal((await pool.query('select count(*)::int n from mirpanel_community.staff_activity_sessions')).rows[0].n,8,'old rows stay');
 assert.equal((await read('owner')).week.reduce((s,x)=>s+x.seconds,0),0,'no invented owner history');
});
