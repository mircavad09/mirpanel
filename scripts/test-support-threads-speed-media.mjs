// Synthetic data only, local test DB. One conversation per customer, 50-message first page, raw image URL.
import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import http from 'node:http';
import {shopFixture} from './shop-test-fixture.mjs';import {supportCustomer,supportStaff,supportOrderNotice} from '../mirpanel-admin/community/private-support.mjs';
const f=await shopFixture(),pool=f.pool,S='mirpanel_community.';let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;};
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64');
try{
 await pool.query('create table if not exists customer_read_staff(user_id text primary key references "user"(id),active boolean not null,support boolean not null,replacement boolean default false,credentials boolean default false)');
 await pool.query(`insert into "user"(id,name,email,"emailVerified") values('c1','Synth One','one@example.test',true),('c2','Synth Two','two@example.test',true)`);
 await pool.query("insert into customer_read_staff(user_id,active,support) values('a',true,true)");
 const me={userId:'c1',guestHash:null},other={userId:'c2',guestHash:null};
 const count=async u=>Number((await pool.query(`select count(*) n from ${S}support_threads where user_id=$1`,[u])).rows[0].n);
 // 1. close → customer writes → same thread reopened, count unchanged
 const id=(await supportCustomer(pool,me,'start')).thread.id;const otherId=(await supportCustomer(pool,other,'start')).thread.id;
 await supportCustomer(pool,me,'send',{threadId:id,clientId:randomUUID(),topic:'payment'});
 await supportStaff(pool,'a','claim',{threadId:id,requestId:randomUUID()});await supportStaff(pool,'a','close',{threadId:id,requestId:randomUUID()});
 await supportStaff(pool,'a','claim',{threadId:otherId,requestId:randomUUID()});await supportStaff(pool,'a','close',{threadId:otherId,requestId:randomUUID()});
 const before=await count('c1');const again=(await supportCustomer(pool,me,'start')).thread;
 eq(again.id,id,'same thread id');eq(await count('c1'),before,'thread count unchanged');
 const row=(await pool.query(`select status,mode,assigned_to from ${S}support_threads where id=$1`,[id])).rows[0];eq([row.status==='closed',row.assigned_to],[false,null]);
 eq((await pool.query(`select status from ${S}support_threads where id=$1`,[otherId])).rows[0].status,'closed','other customer untouched');
 // order notice on a closed thread also reopens, never inserts
 await supportStaff(pool,'a','claim',{threadId:id,requestId:randomUUID()});await supportStaff(pool,'a','close',{threadId:id,requestId:randomUUID()});
 eq((await supportOrderNotice(pool,'c1','Sifariş tamamlandı · №14831')).threadId,id);eq(await count('c1'),before);
 // guest: cannot open a thread any more (SUPPORT_LOGIN_REQUIRED); an existing closed guest thread is left as it is
 const g1={userId:null,guestHash:'a'.repeat(64)},gid=randomUUID();await pool.query(`insert into ${S}support_threads(id,guest_hash,status,mode) values($1,$2,'closed','closed')`,[gid,g1.guestHash]);
 await assert.rejects(supportCustomer(pool,g1,'start'),e=>e.status===401&&e.code==='SUPPORT_LOGIN_REQUIRED');checks++;eq((await pool.query(`select status from ${S}support_threads where id=$1`,[gid])).rows[0].status,'closed');
 // existing duplicates stay; list shows only the newest per account; older one is offered as previous conversation
 const dup=randomUUID();await pool.query(`insert into ${S}support_threads(id,user_id,status,mode,created_at,updated_at) values($1,'c1','closed','closed',now()-interval '30 days',now()-interval '30 days')`,[dup]);
 await pool.query(`insert into ${S}support_messages(id,thread_id,client_id,sender,body) values($1,$2,$3,'customer','old synthetic')`,[randomUUID(),dup,randomUUID()]);
 const list=await supportStaff(pool,'a','list',{},{filter:'all'});eq(list.threads.filter(t=>t.user_id==='c1'||t.id===dup||t.id===id).map(t=>t.id),[id],'one row per account');
 eq((await pool.query(`select count(*) n from ${S}support_threads where id=$1`,[dup])).rows[0].n,'1','duplicate kept');
 const view=await supportStaff(pool,'a','thread',{},{id});eq(view.previousThreads.map(p=>p.id),[dup]);
 // 2. notice preview in list with read state
 const t1=list.threads.find(t=>t.id===id);eq(t1.notice_body,'Sifariş tamamlandı · №14831');eq(t1.notice_read,false);
 // 3. 300 messages → first page ≤ 50, older by before=
 for(let i=0;i<300;i++)await pool.query(`insert into ${S}support_messages(id,thread_id,client_id,sender,body) values($1,$2,$3,$4,$5)`,[randomUUID(),id,randomUUID(),i%2?'staff':'customer','synthetic '+i]);
 const t0=performance.now(),first=await supportStaff(pool,'a','thread',{},{id}),ms=performance.now()-t0;
 eq(first.messages.length<=50,true,'first page ≤50');eq(first.more,true);assert.ok(ms<1000,'open < 1 s ('+ms+')');checks++;
 const page2=await supportStaff(pool,'a','thread',{},{id,before:first.messages[0].seq});eq(page2.messages.length,100);
 eq((await supportCustomer(pool,me,'thread',{}, {id})).messages.length<=50,true);
 console.log('open ms',Math.round(ms));
 // 4. raw media URL through the real service route with a staff session → 200 image/png
 const fid=randomUUID();await pool.query(`insert into ${S}support_files(id,thread_id,uploader,client_id,mime,name,sha,bytes) values($1,$2,'c1',$3,'image/png','IMG_4550.png','s1',$4)`,[fid,id,randomUUID(),PNG]);
 const raw=await supportStaff(pool,'a','file',{},{id,fileId:fid,raw:'1'});eq(raw.mime,'image/png');eq(Buffer.compare(raw.rawBytes,PNG),0);
 const pdf=randomUUID();await pool.query(`insert into ${S}support_files(id,thread_id,uploader,client_id,mime,name,sha,bytes) values($1,$2,'c1',$3,'application/pdf','x.pdf','s2',$4)`,[pdf,id,randomUUID(),Buffer.from('%PDF-1.4')]);
 await assert.rejects(supportStaff(pool,'a','file',{},{id,fileId:pdf,raw:'1'}),e=>e.status===415);checks++;
 await assert.rejects(supportStaff(pool,'zz-not-staff','file',{},{id,fileId:fid,raw:'1'}),e=>e.status>=401&&e.status<=404);checks++;
 // HTTP: the same reply helper as service.mjs
 const src=(await import('node:fs')).readFileSync(new URL('../mirpanel-admin/community/service.mjs',import.meta.url),'utf8');
 const helper=src.match(/const supportReply=\((res,d)\)=>\{[\s\S]*?return json\(res,200,d\);\};/)[0];
 const supportReply=new Function('json','return ('+helper.replace(/^const supportReply=/,'').replace(/;$/,'')+')')((res,s,v)=>{res.writeHead(s,{'Content-Type':'application/json'});res.end(JSON.stringify(v));});
 const srv=http.createServer(async(req,res)=>{try{const u=new URL(req.url,'http://x');supportReply(res,await supportStaff(pool,req.headers['x-actor'],'file',{},Object.fromEntries(u.searchParams)));}catch(e){res.writeHead(e.status||500);res.end();}}).listen(0);
 const port=srv.address().port,r=await fetch(`http://127.0.0.1:${port}/file?raw=1&id=${id}&fileId=${fid}`,{headers:{'x-actor':'a'}});
 eq(r.status,200);eq(r.headers.get('content-type'),'image/png');eq(Buffer.compare(Buffer.from(await r.arrayBuffer()),PNG),0);
 eq((await fetch(`http://127.0.0.1:${port}/file?raw=1&id=${id}&fileId=${fid}`,{headers:{'x-actor':'zz-not-staff'}})).status>=401,true);srv.close();
 console.log('test-support-threads-speed-media PASS',checks);
}finally{await f.close();}
