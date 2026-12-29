// DS-1 (2): an account the admin bound counts as the customer's own account everywhere in support.
import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {supportAdminFixture} from '../../scripts/support-admin-fixture.mjs';
import {supportStaff,supportCustomer,supportOrderDetail} from '../../mirpanel-admin/community/private-support.mjs';
import {problemChoices} from '../../mirpanel-admin/community/support-problem-form.mjs';
import {supportCustomerProfile} from '../../mirpanel-admin/community/support-customer-profile.mjs';
import {assignedStock,ensureAssignedStock} from '../../mirpanel-admin/community/assigned-stock.mjs';
import {adminOrderChatTimeline} from '../../mirpanel-admin/community/order-chat.mjs';
import {replacementNotices} from '../../mirpanel-admin/community/replacement-notices.mjs';
import {data,day,stockTables} from './ds1-data.mjs';

async function setup(){
 const f=await supportAdminFixture();
 await stockTables(f);
 await ensureAssignedStock(f.pool);
 return {...f,d:data(f.pool,f.security)};
}
const image='/9j/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEB/8AACwgAAQABAQERAP/EABQAAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAA/AFT/2Q==';
async function report(f,user,thread,subscriptionId){
 const prompt=randomUUID();
 await f.pool.query("update support_threads set assigned_to='owner',status='in_progress',mode='agent' where id=$1",[thread]);
 await supportStaff(f.pool,'owner','send',{threadId:thread,clientId:prompt,problemAction:'prompt',body:'Problem olan məhsulu seçin.'});
 const promptId=(await f.pool.query("select id from support_messages where thread_id=$1 and problem_payload->>'kind'='prompt' order by seq desc limit 1",[thread])).rows[0].id;
 const file=(await supportCustomer(f.pool,{userId:user},'upload',{threadId:thread,clientId:randomUUID(),name:'ekran.jpg',mime:'image/jpeg',base64:image})).id;
 return supportCustomer(f.pool,{userId:user},'send',{threadId:thread,clientId:randomUUID(),problemReport:true,promptId,subscriptionId,description:'Şifrə yanlışdır',files:[file]});
}
const staff=(f,thread,action,q={})=>supportStaff(f.pool,'owner',action,{},{id:thread,...q});

test('bound room and account: one count in the chat, the orders window, the profile and the problem form',{timeout:110000},async()=>{
 const f=await setup(),{d,pool}=f;
 try{
  await d.person('musteri','Sınaq','Müştəri');await d.person('basqa','Başqa','Müştəri');
  const thread=await d.say('musteri','Salam');
  const before=await supportCustomerProfile(pool,thread);
  const room=await d.room({user:'musteri'}),account=await d.account({user:'musteri'}),long=await d.room({user:'musteri',numbered:false});
  const over=await d.account({user:'musteri',title:'Canva Pro',until:day(-3)}),taken=await d.room({user:'musteri',ago:9000});
  await pool.query('update netflix_room_units set legacy_assignment_id=null where id=$1',[taken.unit]);
  const paid=await d.order('musteri',{expires:day(20)}),lost=await d.order('musteri',{deliver:false});await d.cancel(lost.id,'musteri');
  // A room sold through a paid order is bound to its delivery and stays one order.
  const sold=await d.order('musteri',{title:'Netflix Şəxsi',productId:'netflix',expires:day(20)}),soldRoom=await d.room();
  await pool.query('update netflix_room_units set delivery_id=$2 where id=$1',[soldRoom.unit,sold.delivery]);

  const chat=(await staff(f,thread,'thread',{overview:'1'})).overview,orders=await staff(f,thread,'orders'),profile=await supportCustomerProfile(pool,thread);
  assert.deepEqual([chat.orderCount,chat.activeCount],[8,5]);
  assert.deepEqual(orders.counts,{all:8,active:5,ended:2,cancelled:1});
  assert.deepEqual([profile.orderCount,profile.activeCount],[8,5]);
  assert.equal(profile.spentCents,String(Number(before.spentCents)+998),'bound accounts are not a sale');
  const byId=new Map(orders.orders.map(o=>[o.id,o]));
  assert.deepEqual([room,account,long,over,taken].map(x=>byId.get(x.id).adminAssigned),Array(5).fill(true));
  assert.equal(byId.get(room.id).order_code,room.code);assert.equal(byId.get(account.id).order_code,null);assert.equal(byId.get(long.id).order_code,null);
  assert.equal(byId.get(taken.id).presentation.label,'Geri alınıb');
  assert.doesNotMatch(JSON.stringify([orders,profile]),/(?:RGA|LEG)[0-9a-f]{8}/i);
  assert.deepEqual((await staff(f,thread,'orders',{filter:'active'})).orders.map(o=>o.id).sort(),[room,account,long,paid,sold].map(x=>x.id).sort());
  assert.equal((await staff(f,thread,'orders',{focus:over.id})).orders[0].id,over.id);
  const detail=await supportOrderDetail(pool,'owner',thread,account.id,f.security);
  assert.equal(detail.deliveries[0].fields[0].value,account.email);assert.equal(detail.payment.confirmed,false);

  const choices=await problemChoices(pool,'musteri');
  assert.deepEqual(choices.filter(x=>x.assignment).map(x=>[x.id,x.state]).sort(),[[room.id,'active'],[account.id,'active'],[long.id,'active'],[over.id,'expired']].sort());
  assert.equal(choices.find(x=>x.id===account.id).orderCode,'');
  assert.deepEqual((await problemChoices(pool,'basqa')),[]);
 }finally{await f.close();}
});

test('problem on a bound account: report, working, resolved, safe swap and one notice',{timeout:110000},async()=>{
 const f=await setup(),{d,pool}=f,catalog={products:[]};
 try{
  await d.person('musteri','Sınaq','Müştəri');await d.person('basqa','Başqa','Müştəri');
  const thread=await d.say('musteri','Salam'),other=await d.say('basqa','Salam');
  const account=await d.account({user:'musteri'}),fresh=await d.account(),room=await d.room({user:'musteri'}),freeRoom=await d.room();
  const list=async()=>(await supportStaff(pool,'owner','list',{},{filter:'problems'})).threads.find(t=>t.id===thread)?.problem;
  const open=()=>pool.query('select order_id,delivery_id,resolved_at from support_problem_reports where thread_id=$1 and resolved_at is null',[thread]);
  await assert.rejects(report(f,'basqa',other,account.id),{status:409});

  await report(f,'musteri',thread,account.id);
  const problem=await list();assert.equal(problem.product,'Spotify Premium');assert.equal(problem.orderCode,'');
  const seen=await supportCustomer(pool,{userId:'musteri'},'thread',{},{id:thread});
  assert.doesNotMatch(JSON.stringify(seen),/assignment|Admin bağlayıb|RGA/);
  const card=(await staff(f,thread,'thread')).messages.find(m=>m.problemPayload?.kind==='report').problemPayload;
  assert.deepEqual(card.assignment,{id:account.id,kind:'account'});assert.equal(card.replacementSource,null);
  // The report never invents an order or a delivery.
  assert.equal((await pool.query('select 1 from public.payment_orders where id=$1',[account.id])).rowCount,0);
  assert.equal((await pool.query('select 1 from customer_order_deliveries where order_id=$1',[account.id])).rowCount,0);

  await assert.rejects(supportStaff(pool,'owner','problem-account-works',{threadId:other,assignmentId:account.id}),{status:404});
  await supportStaff(pool,'owner','problem-account-works',{threadId:thread,assignmentId:account.id});
  assert.equal((await open()).rowCount,0);
  await report(f,'musteri',thread,account.id);
  await supportStaff(pool,'owner','send',{threadId:thread,problemAction:'resolve'});assert.equal((await open()).rowCount,0);

  const swap=async(kind,assignmentId,targetId)=>{
   const {revision}=await assignedStock(pool,f.security,catalog,'owner',{kind,assignmentId,action:'open'});
   const input={kind,assignmentId,action:'swap',requestId:randomUUID(),revision,targetId,disposition:'review',reason:''};
   await assignedStock(pool,f.security,catalog,'owner',input);assert.equal((await assignedStock(pool,f.security,catalog,'owner',input)).replayed,true);
   return input.requestId;
  };
  await report(f,'musteri',thread,account.id);
  const first=await swap('account',account.id,fresh.unit);
  assert.equal((await open()).rowCount,0,'the swap closes the report');
  const detail=await supportOrderDetail(pool,'owner',thread,account.id,f.security);assert.equal(detail.deliveries[0].fields[0].value,fresh.email);
  assert.equal((await pool.query('select 1 from ready_stock_management where user_id=$1 and assignment_id=$2',['musteri',account.id])).rowCount,1);
  await report(f,'musteri',thread,room.id);
  await swap('room',room.id,freeRoom.unit);
  assert.equal((await open()).rowCount,0);
  assert.equal((await pool.query('select legacy_assignment_id id from netflix_room_units where id=$1',[freeRoom.unit])).rows[0].id,room.id);
  const cards=(await adminOrderChatTimeline(pool,'musteri')).filter(e=>e.kind==='replacement');
  assert.equal(cards.length,2);assert.equal(cards.filter(e=>e.id.includes(first)).length,1);assert.doesNotMatch(JSON.stringify(cards),/RGA|LEG/);
  assert.equal((await replacementNotices(pool,'musteri')).items.length,2);
  assert.equal((await staff(f,thread,'thread',{overview:'1'})).overview.activeCount,2,'the same two accounts');
 }finally{await f.close();}
});
