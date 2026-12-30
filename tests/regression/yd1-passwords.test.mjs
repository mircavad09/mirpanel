// YD-1 guards (AGENTS 171), the part that needs no server: every password check of the process goes through one
// short queue, old passwords keep working, and the memory lines are numbers only.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {readdirSync,readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {hashPassword,verifyPassword} from '../../mirpanel-admin/employee-security.mjs';
import {hashTeamPassword,verifyTeamPassword} from '../../mirpanel-admin/team/team-store.mjs';
import {makePublicAuth} from '../../mirpanel-admin/community/public-auth.mjs';
import {passwordWork,passwordChecks,PASSWORD_LIMIT,PASSWORD_LINE} from '../../mirpanel-admin/password-work.mjs';
import {memoryLine,memoryHighLine} from '../../mirpanel-admin/memory-stats.mjs';

const PASSWORD='Synthetic-Pass-123',salt='0123456789abcdef'.repeat(2);
// Written with the settings every stored password has, not with the functions under test.
const teamHash='scrypt:'+salt+':'+crypto.scryptSync(PASSWORD,salt,64,{N:16384,r:8,p:1}).toString('hex');
const customerHash=salt+':'+crypto.scryptSync(PASSWORD,salt,64,{N:16384,r:16,p:1,maxmem:64*1024*1024}).toString('hex');
// A pool that is never asked for a connection.
const pool=new (createRequire(new URL('../../mirpanel-admin/package.json',import.meta.url))('pg').Pool)({host:'127.0.0.1',port:1});
const customers=async()=>(await makePublicAuth(pool,{origin:'http://127.0.0.1:1',secret:'s'.repeat(40),clientId:'x',clientSecret:'x'},async()=>{},{enqueue:async()=>{}}).$context).password;

test('passwords stored before still open, wrong ones do not, new hashes have the same form',async()=>{
 const customer=await customers();
 for(const verify of [verifyPassword,verifyTeamPassword]){assert.equal(await verify(PASSWORD,teamHash),true);assert.equal(await verify(PASSWORD+'4',teamHash),false);}
 assert.equal(await customer.verify({hash:customerHash,password:PASSWORD}),true);assert.equal(await customer.verify({hash:customerHash,password:PASSWORD+'4'}),false);
 for(const hash of [await hashPassword(PASSWORD),await hashTeamPassword(PASSWORD)]){assert.match(hash,/^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/);const [,s,hex]=hash.split(':');assert.equal(crypto.scryptSync(PASSWORD,s,64).toString('hex'),hex);}
 assert.match(await customer.hash(PASSWORD),/^[a-f0-9]{32}:[a-f0-9]{128}$/);
});

test('at most two checks run together, whoever signs in, and all of them are counted',async()=>{
 const customer=await customers(),real=crypto.scrypt;passwordChecks();
 const all=await Promise.all([...Array.from({length:4},()=>verifyTeamPassword(PASSWORD,teamHash)),...Array.from({length:4},()=>customer.verify({hash:customerHash,password:PASSWORD}))]);
 assert.deepEqual(all,Array(8).fill(true));assert.equal(crypto.scrypt,real);assert.equal(passwordChecks(),8);assert.equal(passwordChecks(),0);
 let now=0,peak=0;const slow=async()=>{peak=Math.max(peak,++now);await new Promise(r=>setTimeout(r,5));now--;};
 await Promise.all(Array.from({length:12},(_,i)=>passwordWork(i%2?'team':'customer',slow)));
 assert.equal(peak,PASSWORD_LIMIT);assert.equal(PASSWORD_LIMIT,2);
});

test('a flood of wrong customer sign-ins neither grows without end nor holds the staff',async()=>{
 const seen=[],open=[];const hold=name=>()=>new Promise(resolve=>{seen.push(name);open.push(resolve);});
 const flood=Array.from({length:PASSWORD_LINE+PASSWORD_LIMIT},()=>passwordWork('customer',hold('customer')));
 await new Promise(r=>setImmediate(r));
 await assert.rejects(passwordWork('customer',hold('extra')),e=>e.status===503&&e.code==='PASSWORD_BUSY'&&!/\d/.test(e.message));
 const staff=passwordWork('team',hold('team'));
 open.shift()();await new Promise(r=>setImmediate(r));
 assert.equal(seen.at(-1),'team','the staff check is next, not the forty-first');
 while(open.length){open.shift()();await new Promise(r=>setImmediate(r));}
 await Promise.all([...flood,staff]);assert(!seen.includes('extra'));
 // A failed check gives its place back.
 await assert.rejects(passwordWork('team',async()=>{throw Error('synthetic');}),/synthetic/);
 assert.equal(await passwordWork('team',async()=>'free'),'free');passwordChecks();
});

test('no other server file checks a password past the queue',()=>{
 const root=new URL('../../mirpanel-admin/',import.meta.url),files=readdirSync(root,{recursive:true}).map(x=>String(x).replaceAll('\\','/')).filter(x=>x.endsWith('.mjs')&&!/(^|\/)node_modules\//.test(x));
 const users=files.filter(x=>/\bscrypt(?:Sync)?\s*[(),;}]|better-auth\/crypto|pbkdf2|argon2|bcrypt/.test(readFileSync(new URL(x,root),'utf8'))).sort();
 assert.deepEqual(users,['community/public-auth.mjs','employee-security.mjs','team/team-store.mjs']);
 for(const file of users)assert.match(readFileSync(new URL(file,root),'utf8'),/passwordWork\('(?:team|customer)',/);
});

test('the minute line counts password checks; the 430 MB warning comes at most once an hour',async()=>{
 passwordChecks();await verifyPassword(PASSWORD,teamHash);
 const line=JSON.parse(memoryLine());assert.equal(line.passwordChecks,1);assert(Object.values(line).every(x=>typeof x==='number'));
 const MB=1048576,hour=3600000;
 assert.equal(memoryHighLine(430*MB,0),null);
 const high=JSON.parse(memoryHighLine(431*MB,1000));assert.equal(high.rss,431);assert(Object.values(high).every(x=>typeof x==='number'));
 assert.equal(memoryHighLine(500*MB,1000+hour-1),null);assert.ok(memoryHighLine(500*MB,1000+hour));
 const server=readFileSync(new URL('../../mirpanel-admin/server.mjs',import.meta.url),'utf8');
 assert.match(server,/SERVER_MEMORY_HIGH/);
});
