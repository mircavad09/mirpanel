// CB-1 (AGENTS 172): "Problem bildir" is a card in the customer's chat — what it says, who sees it, how it is
// answered, and that older requests get one card, one letter and one phone notice. Synthetic data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createECDH,createHash,randomBytes} from 'node:crypto';
registerHooks({load(url,ctx,next){const entry=next(url,ctx);return url.endsWith('/community/owner-auth.mjs')?{...entry,source:String(entry.source).replace(/export const OWNER_EMAIL='[^']+';/,"export const OWNER_EMAIL='owner@example.test';")}:entry;}});
const {supportAdminFixture}=await import('../../scripts/support-admin-fixture.mjs');
const {createTeamStore}=await import('../../mirpanel-admin/team/team-store.mjs');
const {createTeamV2,infoBellItems}=await import('../../mirpanel-admin/team/team-v2.mjs');
const {ensureChatNotices}=await import('../../mirpanel-admin/community/chat-notices.mjs');
const {orderChatHistory,adminOrderChatTimeline,readOrderBell}=await import('../../mirpanel-admin/community/order-chat.mjs');
const {supportCustomer,supportStaff}=await import('../../mirpanel-admin/community/private-support.mjs');
const {createCustomerOrderMailer}=await import('../../mirpanel-admin/community/order-delivery.mjs');
const {createOrderPush,ensureOrderPush}=await import('../../mirpanel-admin/community/order-push.mjs');
const {ensureSupportPush}=await import('../../mirpanel-admin/community/support-push.mjs');
const {ensureInfoChat,remindAt}=await import('../../mirpanel-admin/community/order-info-chat.mjs').catch(()=>({}));
const {ORDER_INFO}=await import('../../mirpanel-admin/community/public/order-info-words.js').catch(()=>({}));
const S='mirpanel_community.',SECRET='Test-Pass-777',owner={role:'owner',id:null,login:'Synthetic operator'},reporter='qa.reporter';
async function open({start=true}={}){
 const f=await supportAdminFixture(),store=createTeamStore(async()=>f.pool);
 await store.create({login:'owner',role:'owner'},{login:reporter,password:'Synthetic-staff-1',role:'staff'});
 const v2=createTeamV2(async()=>f.pool,{security:f.security});await v2.questions();await ensureChatNotices(f.pool);await ensureSupportPush(f.pool);await ensureOrderPush(f.pool);
 await f.pool.query('alter table mirpanel_community.customer_order_mail add column if not exists topup_id uuid,add column if not exists topup_snapshot jsonb,add column if not exists legacy_id uuid');
 assert(ensureInfoChat,'the request card exists');if(start)await ensureInfoChat(f.pool,{log(){}});
 const row=async id=>(await f.pool.query('select * from public.payment_orders where id=$1',[id])).rows[0];
 const report=async(order,input,actor={role:'staff',id:null,login:reporter})=>v2.report(actor,await row(order),{requestId:f.id(),...input});
 const history=user=>orderChatHistory(f.pool,user,{includeCancellations:true});
 const cards=async user=>(await history(user)).items.filter(card=>card.kind==='info');
 const session=user=>supportCustomer(f.pool,{userId:user},'session');
 const threads=()=>supportStaff(f.pool,'owner','list',{},{},{adminTimeline:true}).then(d=>d.threads);
 const list=async()=>(await threads()).map(t=>({customer:t.user_id??t.customerId,notice:t.notice_body??null,last:t.last_message}));
 return {f,v2,threads,list,pool:f.pool,row,report,cards,history,session,order:(user='a',extra={})=>f.order(user,{status:'reviewing',title:'Spotify Premium',...extra})};
}
const said=card=>(card.note||[]).map(part=>part.text).join('');

test('the five reasons: title, text, the reporter\'s own note, and no name of the reporter',{timeout:90000},async()=>{
 const x=await open();try{
  const expected=[['password','Şifrəniz səhvdir',['password'],'Yeni şifrə göndərildi'],['email','E-poçtunuz səhvdir',['email'],'Məlumat göndərildi'],['code','Təsdiq kodu lazımdır',['code'],'Məlumat göndərildi'],['other','Məlumat lazımdır',['note'],'Məlumat göndərildi']];
  for(const [reason,title,fields,sent] of expected){
   const order=await x.order('a'),out=await x.report(order,{reason,note:'Sınaq qeydi '+reason});
   const card=(await x.cards('a')).find(c=>c.requestId===out.id);assert(card,reason);
   assert.equal(card.state,'waiting');assert.equal(card.orderId,order);assert.equal(card.orderCode,(await x.row(order)).order_code);
   assert.equal(card.lines[0].title,'Spotify Premium');assert.equal(card.lines[0].plan,'1 ay');assert.equal(card.image,'/assets/logo.png');
   assert.equal(ORDER_INFO[card.reason].title,title);assert.deepEqual(ORDER_INFO[card.reason].fields.map(field=>field.name),fields);assert.equal(ORDER_INFO[card.reason].sent,sent);
   assert.equal(said(card),'Sınaq qeydi '+reason);
   assert.equal(!!card.resetLink,reason==='password');if(card.resetLink)assert.match(card.resetLink,/^https:\/\//);
   assert(!JSON.stringify(await x.history('a')).includes(reporter),'the customer never learns who reported');
   assert(!JSON.stringify(await x.session('a')).includes(reporter));
   assert.equal((await adminOrderChatTimeline(x.pool,'a')).find(e=>e.id===card.id).by,reporter);
  }
  const closed=await x.order('a'),none=await x.report(closed,{reason:'other',note:'Hesaba giriş yoxdur'}),card=(await x.cards('a')).find(c=>c.requestId===none.id);
  assert.equal(card.reason,'no_access');assert.equal(ORDER_INFO.no_access.title,'Hesabınıza daxil ola bilmədik');assert.equal(card.note,null);
  assert(!/problem/i.test(JSON.stringify(ORDER_INFO)),'the word is never shown to a customer');
  // The untouched ready text says the same as the card, so it is not repeated; a script link is only text.
  const order=await x.order('b'),ready=(await x.v2.passwordDefaults(await x.row(order))).note;
  const plain=await x.report(order,{reason:'password',note:ready});assert.equal((await x.cards('b')).find(c=>c.requestId===plain.id).note,null);
  const code=await x.order('b'),odd=await x.report(code,{reason:'other',note:'Bax: javascript:alert(1) və https://example.com/yol'});
  const parts=(await x.cards('b')).find(c=>c.requestId===odd.id).note;
  assert(parts.filter(part=>part.href).every(part=>part.href.startsWith('https://')));assert(parts.some(part=>!part.href&&part.text.includes('javascript:')));
 }finally{await x.f.close();}
});

test('an answer from the card reaches the order once and never enters the chat',{timeout:90000},async()=>{
 const x=await open();try{
  const order=await x.order('a'),before=(await x.session('a')).unread,out=await x.report(order,{reason:'password',note:'Sınaq qeydi'});
  let state=await x.session('a');assert.equal(state.unread,before+1,'counted as unread');const mark=state.infoMark;assert(mark);
  const id=out.id+':info';
  assert.equal((await x.list()).find(t=>t.customer==='a').notice,'Müştəriyə göndərildi: Şifrəniz səhvdir');
  // Another customer neither sees, marks nor answers it.
  assert(!(await x.cards('b')).some(c=>c.requestId===out.id));
  await readOrderBell(x.pool,'b',['order:'+id]);assert.equal((await x.session('a')).unread,before+1);
  await assert.rejects(x.v2.customerUpdate('b',order,{requestId:out.id,password:SECRET}),e=>e.status===404);
  await assert.rejects(x.v2.customerUpdate('a',order,{requestId:out.id}),e=>e.status===400);
  // Read: the badge falls and the team sees both ticks, also in the bell.
  await readOrderBell(x.pool,'a',['order:'+id]);assert.equal((await x.session('a')).unread,before);
  assert.equal((await adminOrderChatTimeline(x.pool,'a')).find(e=>e.id===id).customerRead,true);
  assert((await infoBellItems(x.pool,'a')).items.find(i=>i.messageId==='info:'+out.id).readAt);
  // Two places at once: one answer.
  const both=await Promise.allSettled([1,2].map(()=>x.v2.customerUpdate('a',order,{requestId:out.id,password:SECRET})));
  assert.deepEqual(both.map(r=>r.status).sort(),['fulfilled','rejected']);assert.equal(both.find(r=>r.reason).reason.status,409);
  assert.equal((await x.v2.states([order],{reveal:true}))[order].values.password,SECRET,'the order has the new password');
  const card=(await x.cards('a')).find(c=>c.requestId===out.id);assert.equal(card.state,'sent');assert.equal(card.resetLink,undefined);assert.equal(card.note,undefined);
  state=await x.session('a');assert.notEqual(state.infoMark,mark,'an open chat is told');
  const team=await adminOrderChatTimeline(x.pool,'a');assert.equal(team.find(e=>e.id===id).state,'sent');
  const {rows:messages}=await x.pool.query(`select body from ${S}support_messages`),{rows:notices}=await x.pool.query(`select * from ${S}customer_order_mail`);
  for(const [name,value] of Object.entries({history:await x.history('a'),state,team,list:await x.list(),raw:await x.threads(),messages,notices,audit:(await x.pool.query(`select detail from ${S}team_audit_log`)).rows}))assert(!JSON.stringify(value).includes(SECRET),name);
  // Asked again: a new card with a form; the older one keeps its place and has none.
  const again=await x.report(order,{reason:'password',note:'İkinci qeyd'});let list=await x.cards('a');
  assert.equal(list.find(c=>c.requestId===out.id).state,'closed');assert.equal(list.find(c=>c.requestId===out.id).answered,true);assert.equal(list.find(c=>c.requestId===again.id).state,'waiting');
  assert.equal((await x.report(order,{reason:'password',note:'İkinci qeyd',requestId:again.id})).duplicate,true);assert.equal((await x.cards('a')).length,list.length,'the same request is one card');
  await x.pool.query("update public.payment_orders set fulfillment_cancellation='{\"full\":true}' where id=$1",[order]);
  list=await x.cards('a');assert.equal(list.find(c=>c.requestId===again.id).state,'closed');assert.equal(list.find(c=>c.requestId===again.id).answered,false);
  assert.equal((await x.session('a')).unread,before);
  // "Məlumat lazımdır" is answered with words, a code with the code.
  for(const [reason,answer] of [['other',{note:'Sintetik cavab'}],['code',{code:'482913'}]]){
   const next=await x.order('d'),asked=await x.report(next,{reason,note:'Sınaq sualı'});await x.v2.customerUpdate('d',next,{requestId:asked.id,...answer});
   const {productLineId,...values}=(await x.v2.states([next],{reveal:true}))[next].values;assert.deepEqual(values,answer);
  }
 }finally{await x.f.close();}
});

// A new database gets the request table first and its product column a moment later. A chat opened in between
// answered 503 (CI run 52961385526).
test('the chat opens while the request table is still being prepared',{timeout:60000},async()=>{
 const x=await open();try{
  const before=(await x.session('a')).unread;
  await x.pool.query(`alter table ${S}order_info_requests rename column product_line_id to product_line_id_later`);
  const early=await x.session('a');assert.equal(early.unread,before);assert.equal(early.infoMark,'');assert.deepEqual(await x.cards('a'),[]);
  await x.pool.query(`alter table ${S}order_info_requests rename column product_line_id_later to product_line_id`);
  await x.report(await x.order('a'),{reason:'email'});assert.equal((await x.session('a')).unread,before+1);assert.equal((await x.cards('a')).length,1);
 }finally{await x.f.close();}
});

test('several products, a renewal, a delivery and the customer\'s own form',{timeout:90000},async()=>{
 const x=await open();try{
  const many=await x.order('a'),stored=(await x.row(many)).checkout_snapshot,first=stored.items[0];
  await x.pool.query('update public.payment_orders set checkout_snapshot=$2 where id=$1',[many,{...stored,items:[{...first,title:'Birinci məhsul'},{...first,title:'İkinci məhsul',planName:'3 ay',image:'/uploads/products/iki.png',renewal:{sourceId:'x'}}]}]);
  const choice=(await x.v2.passwordDefaults(await x.row(many))).products.find(p=>p.title==='İkinci məhsul');
  const out=await x.report(many,{reason:'code',note:'Sınaq',productLineId:choice.id}),card=(await x.cards('a')).find(c=>c.requestId===out.id);
  assert.deepEqual(card.lines.map(line=>[line.title,line.plan]),[['İkinci məhsul','3 ay']]);assert.equal(card.image,'/uploads/products/iki.png');assert.equal(card.productLineId,choice.id);
  const done=await x.order('a'),asked=await x.report(done,{reason:'email',note:'Sınaq'});
  await x.pool.query(`insert into ${S}customer_order_deliveries(id,order_id,line_index,quantity,message_cipher,actor) values($1,$2,0,1,$3,'synthetic')`,[x.f.id(),done,x.f.security.encryptSecret('{}')]);
  const state=async()=>(await x.cards('a')).find(c=>c.requestId===asked.id).state;
  // Within the same millisecond too.
  for(const [step,expected] of [["+interval '1 microsecond'",'closed'],["-interval '1 microsecond'",'waiting'],["+interval '1 second'",'closed']]){
   await x.pool.query(`update ${S}customer_order_deliveries d set delivered_at=r.created_at${step} from ${S}order_info_requests r where r.id=$1 and d.order_id=r.order_id`,[asked.id]);
   assert.equal(await state(),expected,'a delivered order asks nothing '+step);
  }
  const own=await x.order('a');
  await x.pool.query(`insert into ${S}order_info_requests(id,order_id,user_id,reason,note,status,requested_by,requested_role,customer_responded_at) values($1,$2,'a','other','Öz müraciətim','customer_updated','support','owner',now())`,[x.f.id(),own]);
  assert(!(await x.cards('a')).some(c=>c.orderId===own),'the customer\'s own form is not a card');
 }finally{await x.f.close();}
});

test('older requests: own day, one letter and one phone notice each, never twice',{timeout:110000},async()=>{
 const x=await open({start:false});let push;try{
  const at=hours=>new Date(Date.now()-hours*3600000),made={};
  const old=async(name,user,hours,extra='')=>{const order=await x.order(user),out=await x.report(order,{reason:'password',note:'Köhnə sınaq'});made[name]={order,id:out.id};
   await x.pool.query(`update ${S}order_info_requests set created_at=$2,problem_requested_at=$2 where id=$1`,[out.id,at(hours)]);if(extra)await x.pool.query(extra,[order]);};
  await old('waits','a',75);await old('fresh','a',5);await old('answered','d',80,`update ${S}order_info_requests set status='customer_updated' where order_id=$1`);
  await old('delivered','d',80,"update public.payment_orders set completed_at=now() where id=$1");
  await old('cancelled','d',80,"update public.payment_orders set fulfillment_cancellation='{\"full\":true}' where id=$1");
  await old('late','e',90);await old('bare','e',90,`update ${S}order_info_requests set user_id=null where order_id=$1`);
  await x.pool.query(`update ${S}customer_order_mail set state='accepted',provider_id='old',next_at=now()+interval '9 days'`);
  const listBefore=await x.list(),logs=[];
  // Two servers start together, then one restarts.
  await Promise.all([ensureInfoChat(x.pool,{log:(...a)=>logs.push(a)}),ensureInfoChat(x.pool,{log:(...a)=>logs.push(a)})]);await ensureInfoChat(x.pool,{log:(...a)=>logs.push(a)});
  assert.equal(logs.length,1);const {at:start,...counts}=JSON.parse(logs[0][1]);assert.equal(logs[0][0],'ORDER_INFO_CHAT_START');assert.deepEqual(counts,{cards:4,letters:3},'numbers only, once');
  // Nobody is woken up: the reminders go out between 10:00 and 21:00 in Baku (UTC+4).
  for(const [now,then] of [['2026-12-31T01:15:00Z','2026-12-31T06:00:00Z'],['2026-12-31T05:50:00Z','2026-12-31T06:05:00Z'],['2026-12-31T12:00:00Z','2026-12-31T12:15:00Z'],['2026-12-31T16:50:00Z','2027-01-01T06:00:00Z'],['2026-12-31T21:30:00Z','2027-01-01T06:00:00Z']])
   assert.equal(remindAt(Date.parse(now)).toISOString(),then.replace('Z','.000Z'),now);
  const {rows:times}=await x.pool.query(`select (select min(remind_at) from ${S}order_info_chat_old) phone,(select min(next_at) from ${S}customer_order_mail where event_key like '%:reminder') letter`);
  assert.equal(times[0].phone.toISOString(),start);assert.equal(times[0].letter.toISOString(),start);
  assert.deepEqual(await x.list(),listBefore,'the support list keeps its order and last message');
  const card=(await x.cards('a')).find(c=>c.requestId===made.waits.id);assert(Math.abs(Date.parse(card.at)-at(75))<60000,'under its own day and hour');
  assert.equal(card.state,'waiting');assert.equal(card.customerRead,false);assert.equal((await x.session('a')).infoMark.split('.').length,2);
  assert.deepEqual((await x.cards('d')).map(c=>c.requestId),[]);
  const reminders=async()=>(await x.pool.query(`select event_key,state,reason from ${S}customer_order_mail where event_key like '%:reminder' order by event_key`)).rows;
  assert.deepEqual((await reminders()).map(r=>r.event_key).sort(),['waits','late','bare'].map(n=>'password-correction:'+made[n].id+':reminder').sort());
  // The phone: both accounts switched notices on; `d` did not.
  const curve=createECDH('prime256v1');curve.generateKeys();const sent=[];
  for(const user of ['a','e']){
   await x.pool.query(`insert into ${S}session(id,"userId",token,"expiresAt","createdAt","updatedAt") values($1,$1,$1,now()+interval '1 day',now(),now()) on conflict do nothing`,[user]);
   const subscription={endpoint:'https://fcm.googleapis.com/fcm/send/'+user,keys:{p256dh:curve.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')}};
   await x.pool.query(`insert into ${S}customer_push_devices(endpoint_hash,user_id,session_id,subscription_cipher,enabled_at) values($1,$2,$2,$3,now()-interval '1 hour')`,[createHash('sha256').update(subscription.endpoint).digest('hex'),user,x.f.security.encryptSecret(JSON.stringify(subscription))]);
  }
  const make=()=>createOrderPush({pool:x.pool,security:x.f.security,keys:async()=>({publicKey:'x',privateKey:'y'}),send:async(to,raw)=>{sent.push({to:to.endpoint.at(-1),raw});}});
  // Answered between the queue and the sending: nothing goes out.
  await x.v2.customerUpdate('e',made.late.order,{requestId:made.late.id,password:SECRET});
  push=make();await push.drain();assert.equal((await x.pool.query(`select 1 from ${S}customer_info_push_jobs`)).rowCount,0,'not before the hour');
  await x.pool.query(`update ${S}order_info_chat_old set remind_at=now()-interval '1 second'`);
  await Promise.all([push.drain(),make().drain()]);await push.drain();await make().drain();
  const phone=sent.filter(s=>JSON.parse(s.raw).kind==='order');
  const events=await Promise.all(phone.map(async s=>({to:s.to,...await push.handle({user:s.to,session:s.to},'check',{},{event:JSON.parse(s.raw).id}).catch(()=>null)})));
  const info=events.filter(e=>e.card);assert.deepEqual(info.map(e=>[e.to,e.card]).sort(),[['a',made.waits.id],['e',made.bare.id]].sort());
  for(const e of info)assert.match(e.text,/^Sifarişiniz üçün yeni şifrə lazımdır · № \S+$/);
  for(const s of phone)assert.deepEqual(Object.keys(JSON.parse(s.raw)).sort(),['id','kind']);
  // The letters wait a quarter of an hour, then each one asks the order again.
  const inbox=[],mailer=createCustomerOrderMailer(x.pool,async(_,m)=>{inbox.push(m);return {id:'test-'+inbox.length};},'https://mirpanel.com');
  const due=()=>x.pool.query(`update ${S}customer_order_mail set next_at=now()-interval '1 second' where event_key like '%:reminder' and state='queued'`);
  await x.pool.query(`update ${S}customer_order_mail set next_at=now()+interval '9 days' where event_key not like '%:reminder'`);
  await mailer.wake();assert.equal(inbox.length,0,'not at once');await due();for(let i=0;i<4;i++)await mailer.wake();
  assert.equal(inbox.length,2);assert.equal(new Set(inbox.map(m=>m.idempotencyKey)).size,2);
  for(const m of inbox){assert.match(m.subject,/^MirPanel · Sifariş № \S+ — Spotify şifrəniz yanlışdır$/);assert(!JSON.stringify(m).includes(SECRET));}
  const skipped=(await reminders()).find(r=>r.event_key.includes(made.late.id));assert.notEqual(skipped.state,'accepted');assert.equal(skipped.reason,'ORDER_INFO_REMINDER_STALE');
  await ensureInfoChat(x.pool,{log:(...a)=>logs.push(a)});await due();await mailer.wake();await make().drain();
  assert.equal(inbox.length,2);assert.equal(sent.length,phone.length);assert.equal(logs.length,1);
  // A new report: the usual one letter, one phone notice with "məlumat".
  const next=await x.order('a'),asked=await x.report(next,{reason:'code',note:'Sınaq'});await push.drain();await push.drain();
  assert.equal(sent.length,phone.length+1);assert.match((await push.handle({user:'a',session:'a'},'check',{},{event:JSON.parse(sent.at(-1).raw).id})).text,/^Sifarişiniz üçün məlumat lazımdır · № /);
  assert.equal((await x.pool.query(`select count(*)::int n from ${S}customer_order_mail where event_key like $1`,['%'+asked.id+'%'])).rows[0].n,1);
 }finally{push?.stop();await x.f.close();}
});
