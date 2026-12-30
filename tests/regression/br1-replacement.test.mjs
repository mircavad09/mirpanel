// BR-1 (A): replacing an account. The same e-mail with a new login is allowed, an account the admin bound can be
// replaced by hand, and nobody else's login or free stock changes. Synthetic people and accounts only.
import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {supportAdminFixture} from '../../scripts/support-admin-fixture.mjs';
import {supportStaff} from '../../mirpanel-admin/community/private-support.mjs';
import {problemStock,latestProblemDelivery} from '../../mirpanel-admin/community/problem-stock.mjs';
import {assignedStock,ensureAssignedStock} from '../../mirpanel-admin/community/assigned-stock.mjs';
import {soldStockHistory} from '../../mirpanel-admin/community/sold-stock-history.mjs';
import {createTeamStore} from '../../mirpanel-admin/team/team-store.mjs';
import {data,day,stockTables} from './ds1-data.mjs';

const owner={role:'owner',login:'owner'},same=/Yeni məlumat köhnə ilə eynidir\. Şifrəni və ya otağı dəyişin\./,taken=/stoka bağlıdır/;
const form=[{key:'email',label:'E-poçt',type:'email',required:true},{key:'password',label:'Şifrə',type:'password',required:true}];
// The product name says nothing about whose account it is: only the form does.
const catalog={products:[{id:'capcut',title:'CapCut Pro',plans:[]},{id:'netflix',title:'Netflix Şəxsi',plans:[]},
 {id:'spotify',title:'Musiqi abunəsi',formFields:form,plans:[]},{id:'canva',title:'Canva Öz hesabınız',formFields:[form[0]],plans:[]}]};
async function setup(){
 const f=await supportAdminFixture();await stockTables(f);await ensureAssignedStock(f.pool);await createTeamStore(()=>f.pool).list();
 const d=data(f.pool,f.security),q=(sql,args=[])=>f.pool.query(sql,args),read=async(table,id,column)=>(await q(`select ${column} v from ${table} where id=$1`,[id])).rows[0]?.v;
 await d.person('musteri','Sınaq','Müştəri');await d.person('basqa','Başqa','Müştəri');
 // A paid order: its delivery and the stock row it came from.
 async function sale({productId='capcut',user='musteri',own=false,room=null,email='hesab@example.com'}={}){
  const o=await d.order(user,{productId,title:productId==='netflix'?'Netflix Şəxsi':productId,expires:day(20)});
  if(own)await q(`update public.payment_orders set checkout_snapshot=jsonb_set(checkout_snapshot,'{items,0}',checkout_snapshot#>'{items,0}'||$2) where id=$1`,[o.id,{fields:form,detailsCipher:f.security.encryptSecret('{}')}]);
  if(room)await q('update netflix_room_units set delivery_id=$2 where id=$1',[room.unit,o.delivery]);
  else if(!own){
   const unit=await d.account({productId,title:productId});
   await q('update ready_stock_units set delivery_id=$2,message_cipher=$3 where id=$1',[unit.unit,o.delivery,f.security.encryptSecret(JSON.stringify({id:unit.unit,scope:[productId,'one','ds1-signature'],account:{email,password:'Test-Pass-123'},message:''}))]);
   o.unit=unit.unit;
  }
  const base={kind:productId==='netflix'?'room':'account',productId,anchor:{orderId:o.id,deliveryId:o.delivery,productId}};
  o.run=(action,extra={})=>problemStock(f.pool,f.security,owner,{...base,action,...extra},catalog);
  o.send=async(row,extra={})=>o.run('send',{requestId:randomUUID(),revision:(await o.run('context')).revision,confirmRepeat:true,rows:[{deliveryId:o.delivery,...row}],...extra});
  o.now=()=>latestProblemDelivery(f.pool,f.security,o.delivery,o.id,user);
  return o;
 }
 const bound=(kind,x,action,extra={})=>assignedStock(f.pool,f.security,catalog,'owner',{kind,assignmentId:x.id,action,...extra},'sinaq-acari');
 return {...f,d,q,read,sale,bound};
}

test('paid order: the same e-mail goes with a new password and the account is not broken again',{timeout:110000},async()=>{
 const f=await setup();
 try{
  const o=await f.sale(),login={email:'hesab@example.com',password:'Yeni-Pass-1'};
  await assert.rejects(o.send({email:' Hesab@Example.com ',password:'Test-Pass-123'}),error=>error.status===400&&same.test(error.message));
  assert.equal((await f.q("select to_regclass('mirpanel_community.problem_stock_deliveries') t")).rows[0].t&&(await f.q('select 1 from problem_stock_deliveries')).rowCount||0,0,'a refused form writes nothing');
  // Another seller neither reads nor replaces it, also with the same e-mail.
  for(const action of ['open','send'])await assert.rejects(problemStock(f.pool,f.security,{role:'seller',id:randomUUID(),version:1},{kind:'account',id:o.unit,productId:'capcut',action,requestId:randomUUID(),rows:[{deliveryId:o.delivery,...login}]}),{status:403});
  const requestId=randomUUID(),body={requestId,revision:null,confirmRepeat:true,rows:[{deliveryId:o.delivery,...login}]};
  const twice=await Promise.all([o.run('send',body),o.run('send',body)]);
  assert.equal(twice.filter(x=>x.replayed).length,1);
  assert.equal((await f.q('select 1 from problem_stock_deliveries')).rowCount,1);assert.equal((await f.q('select 1 from customer_order_mail where delivery_id=$1',[o.delivery])).rowCount,1,'one message');
  const now=await o.now();
  assert.deepEqual([now.credentials.email,now.credentials.password],[login.email,login.password]);
  assert.equal(now.history.length,1);assert.equal(now.history[0].oldEmail,'hesab@example.com','the old login stays in the history');
  // Working again: no mark in the stock, in the window or in the sold list.
  assert.equal((await f.q('select 1 from ready_stock_management where unit_id=$1 and deleted_at is not null',[o.unit])).rowCount,0);
  const list=await o.run('bulk');assert.equal(list.brokenAt,null);assert.equal(list.rows.length,1);assert.ok(!list.rows[0].replacement);
  const shown=(await soldStockHistory(f.pool,f.security,{productId:'capcut'})).filter(x=>x.saleKey===o.delivery);
  assert.equal(shown.length,1);assert.ok(!shown[0].problemPending&&!shown[0].chain?.after&&shown[0].type==='replacement');
  // The same order can break and be replaced again, now with another e-mail.
  await o.send({email:'basqa-hesab@example.com',password:'Yeni-Pass-2'});
  const next=await o.now();assert.equal(next.credentials.email,'basqa-hesab@example.com');assert.equal(next.history.length,2);
  const after=(await soldStockHistory(f.pool,f.security,{productId:'capcut'})).filter(x=>x.saleKey===o.delivery);
  assert.ok(after.some(x=>x.email==='hesab@example.com'&&x.chain?.after?.to==='basqa-hesab@example.com'),'the first e-mail is the replaced one');
 }finally{await f.close();}
});

test('own account: exactly the same login may be sent again; other products refuse it and guard the stock',{timeout:110000},async()=>{
 const f=await setup();
 try{
  const own=await f.sale({productId:'spotify',own:true}),login={email:'hesab@example.com',password:'Test-Pass-123'};
  await own.send(login);await own.send(login);
  assert.equal((await own.now()).history.length,2);assert.equal((await own.run('bulk')).brokenAt,null);
  // A name that only looks like an own account does not open the exception.
  const named=await f.sale({productId:'canva'});await assert.rejects(named.send(login),same);
  const o=await f.sale(),other=await f.sale({user:'basqa',email:'basqasi@example.com'}),free=await f.d.account({productId:'capcut'});
  await assert.rejects(o.send({email:'basqasi@example.com',password:'Yeni-Pass-1'}),taken);
  await assert.rejects(o.send({email:free.email,password:'Yeni-Pass-1'}),/şifrə uyğun gəlmir|stoka bağlıdır/);
  await f.sale({user:'basqa'});
  await assert.rejects(o.send({email:'hesab@example.com',password:'Yeni-Pass-1'}),taken,'the e-mail is also at another customer');
  assert.equal(await other.now(),null);assert.equal(await o.now(),null);
  assert.equal((await f.q('select 1 from ready_stock_units where id=$1 and delivery_id is null and review_reason is null',[free.unit])).rowCount,1);
  // "Stokdan" still offers another e-mail by itself.
  assert.equal((await o.run('bulk',{rows:[{deliveryId:o.delivery}]})).rows.find(x=>x.deliveryId===o.delivery).nextEmail,free.email);
 }finally{await f.close();}
});

test('Netflix order: another room or PIN of the same account goes, a room of the stock or of another customer never twice',{timeout:110000},async()=>{
 const f=await setup();
 try{
  const mine=await f.d.room({name:'Otaq 1'}),room=async(name,{user=null,state='available'}={})=>{
   const id=randomUUID();
   await f.q(`insert into netflix_room_units(id,group_id,account_key,room_name,room_key,pin_cipher,availability) select $1,group_id,account_key,$2,$3,$4,$5 from netflix_room_units where id=$6`,
    [id,name,name.toLowerCase(),f.security.encryptSecret(JSON.stringify({id,pin:'2222'})),state,mine.unit]);
   if(user){const o=await f.d.order(user,{productId:'netflix',title:'Netflix Şəxsi',expires:day(20)});await f.q('update netflix_room_units set delivery_id=$2 where id=$1',[id,o.delivery]);}
   return id;
  };
  const busy=await room('Otaq 2',{user:'basqa'}),free=await room('Otaq 3'),o=await f.sale({productId:'netflix',room:mine});
  const login={email:mine.email,password:'Test-Pass-123',roomName:'Otaq 1',roomCode:'1234'};
  await assert.rejects(o.send(login),same);
  await o.send({...login,roomCode:'4321'});assert.equal((await o.now()).credentials.roomCode,'4321');
  assert.equal((await f.q("select 1 from netflix_room_units where availability='review'")).rowCount,0,'neither this room nor the neighbours are marked');
  await assert.rejects(o.send({...login,roomName:'Otaq 2',roomCode:'2222'}),taken);
  await assert.rejects(o.send({...login,roomName:'Otaq 3',roomCode:'9999'}),/uyğun gəlmir/);
  await o.send({...login,roomName:'Otaq 9',roomCode:'7777'});assert.equal((await o.now()).credentials.roomName,'Otaq 9');
  await o.send({...login,roomName:'otaq 3',roomCode:'2222'});
  assert.equal(await f.read('netflix_room_units',free,'delivery_id'),o.delivery,'the free room left the stock with this order');
  assert.notEqual(await f.read('netflix_room_units',busy,'delivery_id'),o.delivery);
  assert.equal((await f.q('select 1 from netflix_room_units where delivery_id=$1',[o.delivery])).rowCount,1);
 }finally{await f.close();}
});

test('account bound by the admin: written by hand, only this customer changes and no free stock appears',{timeout:110000},async()=>{
 const f=await setup(),{d,q,read,bound}=f;
 try{
  const thread=await d.say('musteri','Salam');
  const report=async id=>q(`insert into support_problem_reports(thread_id,request_id,message_id,prompt_id,subscription_id,user_id,order_id,product_line_id,delivery_id,description,files,product,order_code)
   select $1,gen_random_uuid(),m.id,m.id,$2::uuid,'musteri',$2::uuid,$2::uuid::text||':0:0',null,'Açılmır','[]','Sınaq','' from support_messages m where m.thread_id=$1 and not exists(select 1 from support_problem_reports p where p.message_id=m.id) order by m.seq desc limit 1`,[thread,id]);
  const open=async()=>(await q('select 1 from support_problem_reports where resolved_at is null')).rowCount,cards=async()=>(await q("select 1 from support_chat_notices where user_id='musteri'")).rowCount;
  const orders=async()=>(await q('select (select count(*) from public.payment_orders)::int orders,(select count(*) from customer_order_deliveries)::int deliveries')).rows[0];
  const free=async()=>(await q(`select (select count(*) from netflix_room_sellable)::int rooms,(select count(*) from ready_stock_units u left join ready_stock_management m on m.unit_id=u.id where u.delivery_id is null and u.review_reason is null and m.deleted_at is null and m.assignment_id is null)::int accounts`)).rows[0];
  const account=await d.account({user:'musteri',productId:'capcut',title:'CapCut Pro'}),spare=await d.account({productId:'capcut'}),room=await d.room({user:'musteri',name:'Otaq 1'});
  const group=await read('netflix_room_units',room.unit,'group_id'),neighbour=randomUUID(),lease=randomUUID();
  await q(`insert into netflix_room_units(id,group_id,account_key,room_name,room_key,pin_cipher,availability) select $1,group_id,account_key,'Otaq 2','otaq 2',$2,'available' from netflix_room_units where id=$3`,[neighbour,f.security.encryptSecret(JSON.stringify({id:neighbour,pin:'2222'})),room.unit]);
  await q(`insert into netflix_room_legacy(id,room_id,user_id,paid_until,product_title,image,message_cipher,actor_id) values($1,$2,'basqa',$3,'Netflix Şəxsi','/assets/logo.png',$4,'owner')`,[lease,neighbour,day(10),f.security.encryptSecret(JSON.stringify({id:lease,order:lease,line:0,message:''}))]);
  await q('update netflix_room_units set legacy_assignment_id=$2 where id=$1',[neighbour,lease]);
  const others=async()=>[await read('netflix_room_groups',group,'account_cipher'),await read('netflix_room_units',neighbour,'pin_cipher'),await read('netflix_room_units',neighbour,'group_id'),await read('ready_stock_units',spare.unit,'message_cipher')];
  const start={orders:await orders(),free:await free(),others:await others()};
  const write=async(kind,x,login,extra={})=>{const {revision}=await bound(kind,x,'open');return {kind,assignmentId:x.id,action:'replace',requestId:randomUUID(),revision,...login,...extra};};
  const run=input=>assignedStock(f.pool,f.security,catalog,'owner',input,'sinaq-acari');

  // Account: the same e-mail with a new password.
  const login={email:account.email,password:'Yeni-Pass-1'};
  await assert.rejects(run(await write('account',account,{email:account.email,password:'Test-Pass-123'})),same);
  await assert.rejects(run(await write('account',account,{email:spare.email,password:'Yeni-Pass-1'})),taken);
  await assert.rejects(run(await write('account',account,login,{reason:'Yeni-Pass-1 yazıldı'})),/şifrə yazmayın/);
  await assert.rejects(run(await write('account',account,login,{revision:'x'})),{status:409});
  await report(account.id);assert.equal(await open(),1);
  const input=await write('account',account,login),results=await Promise.all([run(input),run(input)]);
  assert.equal(results.filter(x=>x.replayed).length,1);
  await assert.rejects(run({...input,password:'Yeni-Pass-2'}),{status:409});
  const [now]=(await q('select unit_id,user_id,paid_until::text,message_cipher from ready_stock_management where assignment_id=$1',[account.id])).rows;
  assert.notEqual(now.unit_id,account.unit);assert.deepEqual([now.user_id,now.paid_until],['musteri',day(77)]);
  assert.deepEqual(await bound('account',account,'open').then(x=>[x.email,x.password,x.paidUntil,x.replacements.length]),[account.email,'Yeni-Pass-1',day(77),1]);
  assert.equal((await q('select 1 from ready_stock_management where unit_id=$1 and deleted_at is not null and assignment_id is null',[account.unit])).rowCount,1,'the old account goes to the check like after a swap');
  assert.equal(await open(),0);assert.equal(await cards(),1);
  assert.equal((await q('select 1 from assigned_stock_events where assignment_id=$1',[account.id])).rowCount,1);
  const [log]=(await q("select metadata from public.payment_audit_log where action='ready.assigned_replace'")).rows;assert.equal(log.metadata.assignmentId,account.id);assert.doesNotMatch(JSON.stringify(log),/Pass|@/);

  // Room: only the PIN, then a new password, then another room of the same account. The neighbour keeps everything.
  const netflix={email:room.email,password:'Test-Pass-123',name:'Otaq 1',pin:'1234'};
  await assert.rejects(run(await write('room',room,netflix)),same);
  await assert.rejects(run(await write('room',room,{...netflix,name:'Otaq 2',pin:'2222'})),taken,'the room of the neighbour');
  for(const [n,change] of [{pin:'4321'},{password:'Yeni-Pass-3'},{name:'Otaq 5',pin:'5555'}].entries()){
   await report(room.id);const want={...netflix,...change};
   await run(await write('room',room,want));
   const seen=await bound('room',room,'open');
   assert.deepEqual([seen.email,seen.password,seen.name,seen.pin,seen.paidUntil],[want.email,want.password,want.name,want.pin,day(29)]);
   assert.equal(await open(),0);assert.equal(await cards(),n+2);
   assert.deepEqual(await others(),start.others);assert.deepEqual(await free(),start.free);
  }
  const [bond]=(await q('select u.id,u.availability,l.room_id from netflix_room_units u join netflix_room_legacy l on l.id=u.legacy_assignment_id where l.id=$1',[room.id])).rows;
  assert.equal(bond.room_id,bond.id);assert.notEqual(bond.id,room.unit);
  assert.deepEqual((await q('select legacy_assignment_id a,availability v from netflix_room_units where id=$1',[room.unit])).rows[0],{a:null,v:'review'});
  // A new account of another e-mail, and a free room typed by hand is not sold twice.
  const shelf=await d.room({name:'Otaq 7'});start.free=await free();
  await q('update netflix_room_units set account_key=$2 where id=$1',[shelf.unit,(await import('../../mirpanel-admin/community/netflix-registry.mjs')).netflixAccountKey('sinaq-acari',shelf.email)]);
  await assert.rejects(run(await write('room',room,{email:shelf.email,password:'Test-Pass-123',name:'otaq 7',pin:'1234'})),taken);
  await run(await write('room',room,{email:'yeni-netflix@example.com',password:'Yeni-Pass-4',name:'Otaq 1',pin:'1111'}));
  assert.equal((await bound('room',room,'open')).email,'yeni-netflix@example.com');
  assert.deepEqual(await free(),start.free);assert.deepEqual(await others(),start.others);assert.deepEqual(await orders(),start.orders,'no order and no delivery is made up');
 }finally{await f.close();}
});

test('account bound by the admin: from the stock, own accounts again, and "works" from the stock page',{timeout:110000},async()=>{
 const f=await setup(),{d,q,bound}=f;
 try{
  const thread=await d.say('musteri','Salam');await q("update support_threads set assigned_to='owner',status='in_progress',mode='agent' where id=$1",[thread]);
  const a=await d.account({user:'musteri',productId:'capcut'}),undated=await d.account({productId:'capcut',ends:undefined}),dated=await d.account({productId:'capcut'});
  await q('update ready_stock_units set message_cipher=$2 where id=$1',[undated.unit,f.security.encryptSecret(JSON.stringify({id:undated.unit,scope:['capcut','one','ds1-signature'],account:{email:undated.email,password:'Test-Pass-123'},message:''}))]);
  const {targets}=await bound('account',a,'targets');
  assert.deepEqual(targets.filter(x=>x.compatible).map(x=>x.id),[dated.unit],'without an end date nothing is offered by itself');
  const own=await d.account({user:'musteri',productId:'spotify'}),{revision,email}=await bound('account',own,'open');
  await bound('account',own,'replace',{requestId:randomUUID(),revision,email,password:'Test-Pass-123'});
  assert.equal((await q('select 1 from assigned_stock_events where assignment_id=$1',[own.id])).rowCount,1);
  // The stock page knows only the binding: the conversation is found by its customer.
  assert.equal((await supportStaff(f.pool,'owner','problem-account-works',{assignmentId:own.id})).threadId,thread);
  await assert.rejects(supportStaff(f.pool,'owner','problem-account-works',{assignmentId:randomUUID()}),{status:404});
 }finally{await f.close();}
});
