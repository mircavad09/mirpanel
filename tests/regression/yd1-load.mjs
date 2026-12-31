// YD-1: the real server with the start command of package.json, and the same work the live one does.
// Synthetic accounts, orders and pictures only. Sizes are megabytes of the server process, read by Linux itself.
import crypto from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:net';
import {createRequire} from 'node:module';
import {startTeamShell} from '../../scripts/team-shell-harness.mjs';
import {createTeamStore} from '../../mirpanel-admin/team/team-store.mjs';
import {agreements} from '../../mirpanel-admin/team/team-identity.mjs';
import {makePublicAuth} from '../../mirpanel-admin/community/public-auth.mjs';
import {supportCustomer} from '../../mirpanel-admin/community/private-support.mjs';
import {history,saveHistory} from './ms1-report-data.mjs';

const freePort=async()=>{const s=createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const {port}=s.address();await new Promise(r=>s.close(r));return port;};
export const PASSWORD='Synthetic-Pass-123',DAY=['2026-12-01','2026-12-30'];
// 'A=1 B=2 node --flag start.mjs' → the settings and the flags the live process gets.
export function startCommand(text=JSON.parse(readFileSync(new URL('../../mirpanel-admin/package.json',import.meta.url),'utf8')).scripts.start){
 const words=text.split(/\s+/),at=words.indexOf('node');
 return {env:Object.fromEntries(words.slice(0,at).map(x=>x.split('='))),flags:words.slice(at+1).filter(x=>x.startsWith('--'))};
}
export function processMemory(pid){
 const smaps=readFileSync(`/proc/${pid}/smaps_rollup`,'utf8'),status=readFileSync(`/proc/${pid}/status`,'utf8'),of=(text,name)=>Math.round(Number(new RegExp(name+':\\s+(\\d+)').exec(text)[1])/102.4)/10;
 return {rss:of(smaps,'Rss'),anonymous:of(smaps,'Anonymous'),peak:of(status,'VmHWM')};
}
export async function startLoad({env={},flags=[],orders=1500}={}){
 const port=await freePort(),before={...process.env};
 // The minute lines come twice a second, so the heap of the same moment is known.
 const quick='--import data:text/javascript,'+encodeURIComponent('const i=globalThis.setInterval;globalThis.setInterval=(f,ms,...a)=>i(f,ms===60000?500:ms,...a);');
 Object.assign(process.env,env,{MIRPANEL_RUNTIME_ROLE:'web',NODE_OPTIONS:[...flags,quick].join(' ')});
 let h,thread;const files=[];
 const sharp=createRequire(import.meta.url)('../../receipt-worker/node_modules/sharp');
 const photo=(width,height)=>sharp(crypto.randomBytes(width*height*3),{raw:{width,height,channels:3}}).blur(2).jpeg({quality:85}).toBuffer();
 const card=await photo(1900,1300),chat=[await photo(1200,900),await photo(1200,900),await photo(1000,1000)];
 try{h=await startTeamShell({port,liveCatalog:true,prepare:async pool=>{
  await saveHistory(pool,history(orders,Date.parse(DAY[0]+'T00:00:00Z'),Date.parse(DAY[1]+'T10:00:00Z')),{live:true});
  const store=createTeamStore(async()=>pool);
  for(const name of ['yd.one','yd.two','yd.three','yd.four'])await store.create({login:'owner',role:'owner'},{login:name,password:PASSWORD,role:'staff'});
  const customer={userId:'a'};thread=(await supportCustomer(pool,customer,'start')).thread.id;
  for(let i=0;i<40;i++){await supportCustomer(pool,customer,'send',{threadId:thread,clientId:crypto.randomUUID(),body:'Sintetik mesaj '+i+' '+'mətn '.repeat(20)});await pool.query("update mirpanel_community.support_messages set created_at=created_at-interval '1 hour' where thread_id=$1",[thread]);}
  for(const bytes of chat){const {id}=await supportCustomer(pool,customer,'upload',{threadId:thread,clientId:crypto.randomUUID(),name:'s.jpg',mime:'image/jpeg',base64:bytes.toString('base64')});files.push(id);}
 }});}finally{for(const key of Object.keys(process.env))if(!(key in before))delete process.env[key];Object.assign(process.env,before);}
 try{
  const auth=makePublicAuth(h.pool,{origin:h.base,secret:h.authSecret,clientId:'synthetic',clientSecret:'synthetic'},async()=>{},{enqueue:async()=>{}}),hash=await (await auth.$context).password.hash(PASSWORD);
  await h.pool.query('insert into account(id,"accountId","providerId","userId",password,"updatedAt") values($1,\'a\',\'credential\',\'a\',$2,now())',[crypto.randomUUID(),hash]);
  await h.pool.query('update "user" set "emailVerified"=true where id=\'a\'');
  const send=(path,body,headers={})=>fetch(h.base+path,{method:'POST',headers:{origin:h.base,'content-type':'application/json',...headers},body:Buffer.isBuffer(body)?body:JSON.stringify(body)});
  const cookies=r=>r.headers.getSetCookie().map(x=>x.split(';')[0]).join('; '),done=async(r,status=200)=>{const text=await r.text();if(r.status!==status)throw Error(new URL(r.url).pathname+' '+r.status+' '+text.slice(0,200));return text;};
  const team=async(login,password=PASSWORD)=>{const from=performance.now(),r=await send('/api/team/login',{login,password});await r.arrayBuffer();return {status:r.status,ms:performance.now()-from,cookie:cookies(r)};};
  let visitor=0;const customer=async(password=PASSWORD)=>{const r=await send('/api/auth/sign-in/email',{email:'a@example.test',password},{origin:'http://127.0.0.1:55464','x-forwarded-for':'10.0.'+(visitor>>8)+'.'+(visitor++&255)});await r.arrayBuffer();return {status:r.status,cookie:cookies(r)};};
  const signed=await send('/api/login',h.ownerLogin);await done(signed.clone());const owner=cookies(signed);
  const get=async(path,cookie)=>done(await fetch(h.base+path,{headers:cookie?{cookie}:{}})),each=(n,f)=>Promise.all(Array.from({length:n},(_,i)=>f(i)));
  const staff=(await team('yd.one')).cookie,me=JSON.parse(await get('/api/team/me',staff));
  const shop=['/','/api/payments/storefront','/api/payments/inventory','/api/payments/shop/prices'],panel=['/admin.js','/payment-admin.js','/api/session','/api/admin/community/support/summary?after=0','/api/admin/payment-inventory'];
  const ok=list=>{const bad=list.find(x=>x.status!==200);if(bad)throw Error('LOGIN '+bad.status);return list;};
  const work={
   idle:()=>new Promise(r=>setTimeout(r,300)),
   pages:async()=>{for(let i=0;i<4;i++)await Promise.all([...shop.map(p=>get(p)),...panel.map(p=>get(p,owner))]);},
   'staff sign-in, one by one':async()=>{for(const n of ['yd.one','yd.two','yd.three','yd.four'])ok([await team(n)]);},
   'staff sign-in, 4 at once':async()=>{const all=await each(4,i=>team(['yd.one','yd.two','yd.three','yd.four'][i]));return ok(all);},
   'customer sign-in, one by one':async()=>{for(let i=0;i<4;i++)ok([await customer()]);},
   'customer sign-in, 4 at once':async()=>ok(await each(4,()=>customer())),
   'month report, 1500 orders':async()=>{const r=JSON.parse(await get(`/api/admin/payment-orders?tab=all&reportOnly=true&period=custom&dateFrom=${DAY[0]}&dateTo=${DAY[1]}`,owner));if(!(r.statistics.count>orders/2))throw Error('REPORT '+r.statistics.count);},
   'order lists':async()=>{for(const tab of ['all','pending','completed','cancelled'])await get('/api/admin/payment-orders?listOnly=true&tab='+tab+'&page=1',owner);},
   'support list, chat and pictures':async()=>{await get('/api/admin/community/support/list?filter=all&page=1',owner);await get('/api/admin/community/support/thread?id='+thread,owner);await Promise.all(files.map(f=>get('/api/admin/community/support/file?raw=1&id='+thread+'&fileId='+f,owner)));},
   'picture in the server (sharp)':async()=>{const r=await send('/api/team/identity/upload',card,{'content-type':'image/jpeg',cookie:staff,'x-csrf-token':me.csrfToken,'x-identity-request':crypto.randomUUID()});if(![200,409].includes(r.status))throw Error('PHOTO '+r.status+' '+await r.text());await r.arrayBuffer();}
  };
  await done(await send('/api/team/identity/accept',{version:agreements.az.version,hash:agreements.az.hash},{cookie:staff,'x-csrf-token':me.csrfToken}));
  return {...h,work,team,customer,get,owner,staff,memory:()=>processMemory(h.pid),lines:name=>h.logs.join('').split('\n').filter(x=>x.startsWith(name+' ')).map(x=>JSON.parse(x.slice(name.length+1)))};
 }catch(e){await h.close();throw e;}
}
