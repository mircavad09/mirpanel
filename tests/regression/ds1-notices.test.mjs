// DS-1 (1): the support list shows the last order or balance event, and a card is blue only after the customer saw it.
import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {supportAdminFixture} from '../../scripts/support-admin-fixture.mjs';
import {supportStaff,supportCustomer} from '../../mirpanel-admin/community/private-support.mjs';
import {adminOrderChatTimeline,orderChatHistory,readOrderBell} from '../../mirpanel-admin/community/order-chat.mjs';
import {ensureChatNotices} from '../../mirpanel-admin/community/chat-notices.mjs';
import {creditWallet,debitWallet} from '../../mirpanel-admin/community/wallet.mjs';
import {data} from './ds1-data.mjs';

const list=(f,q={})=>supportStaff(f.pool,'owner','list',{},q,{adminTimeline:true});
const row=async(f,thread)=>(await list(f)).threads.find(t=>t.id===thread);
async function setup(){
 const f=await supportAdminFixture();
 await f.db.exec(f.db.read('supabase/migrations/202611090905_admin_wallet_debit.sql'));
 await ensureChatNotices(f.pool);
 return {...f,d:data(f.pool,f.security)};
}
const pay=(userId,amount,extra={})=>({userId,amount,confirmed:true,requestId:randomUUID(),...extra});

test('list: cancellation, replacement, credit and debit are the last event, in order and on the right page',{timeout:110000},async()=>{
 const f=await setup(),{d,pool}=f,owner={id:'owner'};
 try{
  const people=[];
  for(let i=0;i<30;i++){const id='p'+String(i).padStart(2,'0');await d.person(id,'Sınaq','Müştəri '+i);people.push(id);}
  const t={};for(const [i,id] of people.entries()){t[id]=await d.say(id,'Mesaj '+id);await d.age(t[id],1000+i);}
  // p29 wrote first of all: without its event it belongs to the second page.
  assert.equal((await list(f)).threads.some(x=>x.id===t.p29),false);
  const order=await d.order('p29',{title:'Spotify Premium',cents:220,deliver:false,ago:900});
  await d.cancel(order.id,'p29',{cents:220,ago:5});
  const first=await list(f),top=first.threads.filter(x=>x.customer.startsWith('Sınaq Müştəri'))[0];
  assert.equal(top.id,t.p29);
  assert.equal(top.notice_body,'Sifariş ləğv edildi · 2,20 ₼ qaytarıldı');
  assert.equal(top.notice_read,false);assert.equal(top.unread,1,'an unread message keeps its count');
  assert.equal(+new Date(top.last_activity_at),+new Date(top.notice_at));
  const second=await list(f,{page:'2'}),ids=[...first.threads,...second.threads].map(x=>x.id);
  assert.equal(new Set(ids).size,ids.length);for(const id of people)assert.ok(ids.includes(t[id]),id);

  const free=await d.order('p28',{title:'Canva Pro',cents:300,deliver:false,ago:900});await d.cancel(free.id,'p28',{ago:4});
  assert.equal((await row(f,t.p28)).notice_body,'Sifariş ləğv edildi','no amount without a refund entry');
  const paid=await d.order('p27',{deliver:false,ago:3}),done=await d.order('p26',{ago:3});
  assert.equal((await row(f,t.p27)).notice_body,'Ödəniş qəbul edildi');
  assert.equal((await row(f,t.p26)).notice_body,'Sifariş tamamlandı');
  await pool.query(`create table if not exists problem_stock_deliveries(id uuid primary key,request_id uuid not null,delivery_id uuid not null,order_id uuid not null,user_id text not null,old_unit_id uuid not null,new_unit_id uuid,actor text not null,fingerprint text not null,cipher text not null,created_at timestamptz not null default clock_timestamp())`);
  const swap=randomUUID();await pool.query("insert into problem_stock_deliveries(id,request_id,delivery_id,order_id,user_id,old_unit_id,actor,fingerprint,cipher) values($1,$1,$2,$3,'p26',$1,'owner','x','x')",[swap,done.delivery,done.id]);
  assert.equal((await row(f,t.p26)).notice_body,'Hesabınız dəyişdirildi · CapCut Pro');
  await creditWallet(pool,owner,pay('p25','5.00'));
  assert.equal((await row(f,t.p25)).notice_body,'Balansa 5,00 ₼ əlavə edildi');
  await debitWallet(pool,owner,pay('p25','4.99',{expectedCents:500}));
  assert.equal((await row(f,t.p25)).notice_body,'Balansdan 4,99 ₼ çıxıldı');
  // A later message is the last event again.
  await supportCustomer(pool,{userId:'p25'},'send',{threadId:t.p25,clientId:randomUUID(),body:'Sağ olun'});
  const later=await row(f,t.p25);assert.ok(+new Date(later.last_message_at)>+new Date(later.notice_at||0));

  // Each card is grey until this customer saw it.
  const seenBy=async(user,id)=>(await adminOrderChatTimeline(pool,user)).find(e=>e.id===id)?.customerRead;
  const balance=(await orderChatHistory(pool,'p25',{includeCancellations:true})).items.filter(e=>e.kind==='balance');
  assert.equal(balance.length,2);assert.equal(balance[0].reason,undefined);assert.equal(balance[0].actor,undefined);
  for(const [user,id] of [['p29',order.id+':cancelled'],['p26',swap+':replacement'],['p25',balance[0].id]]){
   assert.equal(await seenBy(user,id),false,id);
   await readOrderBell(pool,'p24',['order:'+id]);assert.equal(await seenBy(user,id),false,'another customer marks nothing');
   await readOrderBell(pool,user,['order:'+id]);assert.equal(await seenBy(user,id),true,id);
  }
  assert.equal((await row(f,t.p29)).notice_read,true);assert.equal((await row(f,t.p26)).notice_read,true);
  // Opening the bell entry of a cancelled order shows its cancellation.
  await readOrderBell(pool,'p28','order:'+free.id+':paid');assert.equal(await seenBy('p28',free.id+':cancelled'),true);
  // A cancellation that happens after the reading is unread again.
  await d.cancel(free.id,'p28',{ago:-1});assert.equal(await seenBy('p28',free.id+':cancelled'),false);
  assert.ok(paid.id);
 }finally{await f.close();}
});

test('balance card: one per operation, no old ones, no empty conversation, no second card on a cancellation',{timeout:60000},async()=>{
 const f=await setup(),{d,pool}=f,owner={id:'owner'};
 try{
  await d.person('eski','Köhnə','Müştəri');await d.person('yeni','Yeni','Müştəri');
  await d.ledger('eski',700,'admin_credit','Admin tərəfindən balans əlavə edildi',{ago:60});
  const cards=async user=>(await adminOrderChatTimeline(pool,user)).filter(e=>['balance','refund'].includes(e.kind));
  assert.deepEqual(await cards('eski'),[],'an operation from before has no card');
  const request=pay('yeni','2');
  const [a,b]=await Promise.all([creditWallet(pool,owner,request),creditWallet(pool,owner,request)]);
  assert.equal(a.id,b.id);await creditWallet(pool,owner,request);
  const [card,...more]=await cards('yeni');
  assert.equal(more.length,0);assert.deepEqual([card.cents,card.after,card.customerRead],[200,200,false]);
  assert.equal((await pool.query("select 1 from support_threads where user_id='yeni'")).rowCount,0);
  await assert.rejects(debitWallet(pool,owner,pay('yeni','9',{expectedCents:200})),{status:409});
  await assert.rejects(creditWallet(pool,{id:'staff'},pay('yeni','1')),{status:403});
  assert.equal((await cards('yeni')).length,1,'a refused operation leaves no card');
  assert.equal(Number((await pool.query("select cents from wallet_accounts where user_id='yeni'")).rows[0].cents),200);
  const order=await d.order('yeni',{deliver:false,cents:150});await d.cancel(order.id,'yeni',{cents:150});
  assert.equal((await cards('yeni')).length,1,'the cancellation card is enough');
  assert.equal((await adminOrderChatTimeline(pool,'yeni')).filter(e=>e.kind==='cancelled').length,1);
  await d.ledger('yeni',90,'purchase_refund','Geri ödəniş',{actor:'yeni'});
  assert.deepEqual((await cards('yeni')).map(e=>e.kind).sort(),['balance','refund']);
 }finally{await f.close();}
});
