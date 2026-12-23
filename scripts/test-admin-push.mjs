import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import {shopFixture} from './shop-test-fixture.mjs';
import {createAdminPush,validatePushSubscription} from '../mirpanel-admin/admin-push.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {ensurePrivateSupport} from '../mirpanel-admin/community/private-support.mjs';
import {createTeamStore} from '../mirpanel-admin/team/team-store.mjs';
const f=await shopFixture();
const binding='a'.repeat(64),session='b'.repeat(64),sessionHash=crypto.createHash('sha256').update(session).digest('hex');
const security=createPaymentSecurity({encryptionKey:crypto.randomBytes(32).toString('base64'),tokenSecret:crypto.randomBytes(32).toString('base64')});
const ecdh=crypto.createECDH('prime256v1');ecdh.generateKeys();
const sub={endpoint:'https://fcm.googleapis.com/fcm/send/synthetic-only',keys:{p256dh:ecdh.getPublicKey().toString('base64url'),auth:crypto.randomBytes(16).toString('base64url')}};
const sent=[];
const options={pool:async()=>f.pool,security,binding,send:async(s,payload,config)=>{sent.push({...JSON.parse(payload),endpoint:s.endpoint,ttl:config.TTL});}};
const worker=createAdminPush(options);
const api=async (input,team=null,expected=200)=>{
 let result;
 await worker.handle({request:{method:input?'POST':'GET',url:'/api/admin/push'},response:{},scope:{hash:sessionHash,binding},owner:'owner',team,json:(_,status,data)=>{assert.equal(status,expected);result=data;},body:async()=>input});
 return result;
};
const add=async()=>{
 const {id}=await f.shop.topup({user:'a'},{amount:'20',methodId:f.method,requestId:f.id()});
 const receipt={path:'topup/'+id+'/test.png',size:3,mimeType:'image/png'};
 f.files.set(receipt.path,Buffer.from('abc'));await f.shop.savedReceipt({user:'a'},null,'topup',id,receipt);
 return id;
};
try{
 await f.pool.query('create table public.admin_sessions(token_hash text primary key,auth_binding text,expires_at timestamptz)');
 await f.db.exec(fs.readFileSync('supabase/migrations/202611100003_admin_topup_push.sql','utf8'));
 await f.db.exec(fs.readFileSync('supabase/migrations/202611100003_admin_topup_push.sql','utf8'));
 await ensurePrivateSupport(f.pool);
 await createTeamStore(async()=>f.pool).ready();
 const old=await add();await f.shop.submitTopup({user:'a'},old);
 await f.pool.query("insert into public.admin_sessions values($1,$2,now()+interval '1 hour')",[sessionHash,binding]);
 const config=await api();assert.ok(config.publicKey);
 for(const endpoint of ['https://localhost/','https://fcm.googleapis.com.evil.test/','https://fcm.googleapis.com:443/fcm/send/test','http://fcm.googleapis.com/']){
  if(endpoint.includes(':443'))continue; // URL canonicalization normalizes the default HTTPS port.
  assert.throws(()=>validatePushSubscription({...sub,endpoint}));
 }
 await api({subscription:sub});await api({subscription:sub});
 const stored=(await f.pool.query('select * from admin_push_devices')).rows[0];
 assert.ok(!stored.subscription_cipher.includes(sub.endpoint));
 assert.equal((await f.pool.query('select * from admin_topup_push')).rowCount,0);
 const id=await add();
 await Promise.all(Array.from({length:4},()=>f.shop.submitTopup({user:'a'},id)));
 assert.equal((await f.pool.query('select * from admin_topup_push')).rowCount,1);
 await Promise.all([worker.wake(),createAdminPush(options).wake()]);
 await worker.wake();assert.equal(sent.length,1);assert.equal(sent[0].id,id);
 assert.equal(sent[0].title,'Yeni balans müraciəti · 20,00 ₼');
 assert.match(sent[0].body,/Reader A · #/);
 const expired=await add();await f.shop.submitTopup({user:'a'},expired);
 await f.pool.query("update public.admin_sessions set expires_at=now()-interval '1 second'");
 await worker.wake();assert.equal(sent.length,2);assert.equal(sent[1].id,expired);
 await f.pool.query("update public.admin_sessions set expires_at=now()+interval '1 hour'");
 const logout=await add();await f.shop.submitTopup({user:'a'},logout);
 await worker.removeSession(session);await worker.wake();assert.equal(sent.length,2);
 assert.equal((await f.pool.query('select * from admin_push_devices')).rowCount,0);
 const noDevice=await add();await f.shop.submitTopup({user:'a'},noDevice);
 assert.equal((await f.pool.query('select * from admin_topup_push where topup_id=$1',[noDevice])).rowCount,0);
 await api({action:'register',subscription:sub});
 const staff={id:f.id(),version:1},other={id:f.id(),version:1};
 await f.pool.query("insert into team_accounts(id,login,password_hash,role) values($1,'staff-a','fixture','staff'),($2,'staff-b','fixture','staff')",[staff.id,other.id]);
 const staffSub={...sub,endpoint:sub.endpoint+'-staff'};
 await api({action:'register',subscription:staffSub},staff);
 for(let i=0;i<3;i++)await api({action:'test',endpoint:staffSub.endpoint},staff);
 await api({action:'test',endpoint:staffSub.endpoint},staff,429);
 assert.equal(sent.filter(x=>x.kind==='test'&&x.endpoint===staffSub.endpoint).length,3);
 const otherSub={...sub,endpoint:sub.endpoint+'-other'};
 await api({action:'register',subscription:otherSub},other);
 const addMessage=async(thread,sender='customer',content='Nümunə · numune@example.com və +994 50 123 45 67')=>{
  const id=f.id();
  await f.pool.query('insert into support_messages(id,thread_id,client_id,sender,body) values($1,$2,$3,$4,$5)',[id,thread,f.id(),sender,content]);
  return id;
 };
 const guest=f.id();
 await f.pool.query("insert into support_threads(id,guest_hash) values($1,repeat('a',64))",[guest]);
 await addMessage(guest,'bot');
 await addMessage(guest,'staff');
 await addMessage(guest);
 await Promise.all([worker.wake(),createAdminPush(options).wake()]);
 await worker.wake();
 let support=sent.filter(x=>x.kind==='support');
 assert.equal(support.length,3);
 for(const row of support){
  assert.equal(row.title,'Qonaq');assert.equal(row.ttl,3600);assert.equal(row.threadId,guest);
  assert.doesNotMatch(row.body,/example|994|123/);
 }
 const assigned=f.id();
 await f.pool.query("insert into support_threads(id,user_id,assigned_to) values($1,'a','owner')",[assigned]);
 await f.pool.query('insert into admin_support_push_assignees(thread_id,team_id,assigned_at) values($1,$2,now())',[assigned,staff.id]);
 await f.pool.query("insert into admin_support_push_views(viewer,tab,turn,thread_id,until_at) values('owner',$1,1,$2,now()+interval '1 minute')",[f.id(),assigned]);
 for(let i=0;i<5;i++)await addMessage(assigned);
 await worker.wake();
 support=sent.filter(x=>x.kind==='support'&&x.threadId===assigned);
 assert.equal(support.length,1);
 assert.equal(support[0].endpoint,staffSub.endpoint);
 assert.match(support[0].title,/5 yeni mesaj/);
 // Muting and read markers are device/actor specific, not the shared admin account.
 await api({action:'settings',endpoint:staffSub.endpoint,support:false},staff);
 const readThread=f.id();
 await f.pool.query("insert into support_threads(id,user_id) values($1,'b')",[readThread]);
 await addMessage(readThread);
 await f.pool.query("insert into admin_support_push_reads(thread_id,viewer,last_seq) select $1,'owner',max(seq) from support_messages where thread_id=$1",[readThread]);
 await worker.wake();
 assert.deepEqual(sent.filter(x=>x.kind==='support'&&x.threadId===readThread).map(x=>x.endpoint),[otherSub.endpoint]);
 const quietTimes=(await f.pool.query("select array_agg((t at time zone 'Asia/Baku')::time<time '10:00' order by t) muted from unnest(array['2026-12-23 23:59+04'::timestamptz,'2026-12-24 00:00+04','2026-12-24 09:59+04','2026-12-24 10:00+04']) t")).rows[0].muted;
 assert.deepEqual(quietTimes,[false,true,true,false]);
 await api({action:'settings',endpoint:staffSub.endpoint,support:true},staff);
 await f.pool.query('update team_accounts set session_version=2 where id=$1',[staff.id]);
 await api({action:'disable',endpoint:sub.endpoint});
 await api({action:'disable',endpoint:otherSub.endpoint},other);
 const fresh=f.id();await f.pool.query("insert into support_threads(id,user_id) values($1,'b')",[fresh]);await addMessage(fresh);
 await worker.wake();assert.equal(sent.filter(x=>x.kind==='support'&&x.threadId===fresh).length,0);
 console.log('PASS atomic topup, legacy sessions, logout, support fan-out, assignment, viewer suppression, burst, disabled and revoked devices');
}finally{await worker.stop();await f.close();}
