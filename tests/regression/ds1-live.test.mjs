// DS-1 (4, 6): "yazır" and reactions in the list. Typing lives in the event and never asks for the list again.
import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {EventEmitter} from 'node:events';
import {supportAdminFixture} from '../../scripts/support-admin-fixture.mjs';
import {supportStaff,supportCustomer} from '../../mirpanel-admin/community/private-support.mjs';
import {SupportEvents} from '../../mirpanel-admin/community/support-events.mjs';
import {reactionPreview} from '../../mirpanel-admin/community/public/support-staff-display.js';
import {readFile} from 'node:fs/promises';
import {data,stockTables} from './ds1-data.mjs';

const wait=ms=>new Promise(ok=>setTimeout(ok,ms));
const until=async(check,text)=>{for(let i=0;i<100;i++){if(await check())return;await wait(50);}assert.fail(text);};
const image='/9j/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEB/8AACwgAAQABAQERAP/EABQAAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAA/AFT/2Q==';

test('typing event: only to those who may see the conversation, without text, and reactions as the last event',{timeout:110000},async()=>{
 const f=await supportAdminFixture(),{pool}=f,events=new SupportEvents(pool,{heartbeatMs:60000});
 try{
  await stockTables(f);const d=data(pool,f.security),t={};
  for(const user of ['bir','iki','uc','dord']){await d.person(user,user,'Müştəri');t[user]=await d.say(user,'Salam '+user);}
  const list=async(actor='owner',options={})=>(await supportStaff(pool,actor,'list',{},{filter:'all'},options)).threads;
  const row=async(user,...rest)=>(await list(...rest)).find(x=>x.id===t[user]);

  const client=async who=>{const res=new EventEmitter();Object.assign(res,{out:'',writableLength:0,writeHead(){},write(s){this.out+=s;},end(){this.emit('close');}});await events.open({},res,async()=>who);res.out='';return res;};
  const viewer=async actor=>(await supportStaff(pool,actor,'events')).viewer;
  assert.deepEqual([await viewer('owner'),await viewer('staff')],[{owner:true,actor:'owner'},{owner:false,actor:'staff'}]);
  await assert.rejects(viewer('bir'),{status:403});
  const owner=await client(await viewer('owner')),staff=await client(await viewer('staff')),old=await client(null),customer=await client([t.bir]),stranger=await client([t.iki]);
  const type=(active=true,user='bir')=>supportCustomer(pool,{userId:user},'typing',{threadId:t[user],active});
  await type();await until(()=>owner.out,'the owner is told');await wait(80);
  assert.equal(owner.out,'event: typing\ndata: {"id":"'+t.bir+'","ms":15000}\n\n');assert.equal(staff.out,owner.out);
  assert.equal(old.out+customer.out+stranger.out,'','nobody else, and no list read');
  // Someone else's conversation is not shown to a member of staff.
  owner.out=staff.out='';await pool.query("update mirpanel_community.support_threads set assigned_to='owner' where id=$1",[t.bir]);
  await type(false);await until(()=>owner.out,'the end is told');await wait(80);assert.match(owner.out,/"ms":0/);assert.equal(staff.out,'');
  // An operator's typing still reaches the customer.
  owner.out='';await supportStaff(pool,'owner','typing',{threadId:t.bir,active:true});await until(()=>customer.out,'the customer is told');
  assert.match(customer.out,/^event: change/);assert.match(owner.out,/event: typing\ndata: .*"by":/);assert.equal(stranger.out,'');
  const before=await row('bir');await type();assert.deepEqual([(await row('bir')).unread,(await row('bir')).last_activity_at],[before.unread,before.last_activity_at]);

  // Reactions.
  const send=(user,body,extra={})=>supportStaff(pool,'owner','send',{threadId:t[user],clientId:randomUUID(),body,claimOnSend:true,...extra});
  const last=async user=>(await pool.query('select id from mirpanel_community.support_messages where thread_id=$1 order by seq desc limit 1',[t[user]])).rows[0].id;
  const react=(user,messageId,emoji='💛')=>supportCustomer(pool,{userId:user},'send',{threadId:t[user],messageAction:'react',messageId,emoji});
  const order=async()=>(await list()).map(x=>x.id);
  await send('dord','anlayışınız üçün təşəkkür edirəm');const m=await last('dord');for(const user of ['uc','iki'])await send(user,'Buyurun');
  const push=await row('dord');assert.notEqual((await order())[0],t.dord);
  await react('dord',m);
  let now=await row('dord');assert.deepEqual(now.last_reaction,{emoji:'💛',by:'customer',kind:null,text:'anlayışınız üçün təşəkkür edirəm'});
  assert.equal(reactionPreview(now.last_reaction),'💛 qoydu: “anlayışınız üçün təşəkkür edirəm”');
  assert.equal((await order())[0],t.dord);assert.equal(now.unread,push.unread);
  assert.equal(+new Date(now.last_activity_at),+new Date((await pool.query('select reacted_at from mirpanel_community.support_message_reactions where message_id=$1',[m])).rows[0].reacted_at));
  assert.deepEqual((await supportStaff(pool,'owner','summary',{},{after:'0'})).events.filter(e=>e.body?.includes('💛')),[],'no sound and no push event');
  await react('dord',m,'👍');assert.equal((await row('dord')).last_reaction.emoji,'👍');
  await react('dord',m,'👍');now=await row('dord');assert.equal(now.last_reaction,undefined);assert.equal(now.last_message,'anlayışınız üçün təşəkkür edirəm');assert.equal(now.last_activity_at,push.last_activity_at);
  // Ours: "Siz" for the one who set it, the name for a colleague.
  const theirs=(await pool.query("select id from mirpanel_community.support_messages where thread_id=$1 and sender='customer' limit 1",[t.uc])).rows[0].id;
  await supportStaff(pool,'owner','send',{threadId:t.uc,messageAction:'react',messageId:theirs,emoji:'💛'});
  assert.equal(reactionPreview((await row('uc')).last_reaction),'Siz 💛 qoydunuz: “Salam uc”');
  await pool.query("update mirpanel_community.support_threads set assigned_to='staff' where id=$1",[t.uc]);
  const colleague=(await row('uc','staff')).last_reaction;assert.equal(colleague.by,'staff');assert.ok(colleague.name);assert.equal(reactionPreview(colleague),colleague.name+' 💛 qoydu: “Salam uc”');
  // Picture, a later message, a deleted message.
  const file=(await supportStaff(pool,'owner','upload',{threadId:t.iki,clientId:randomUUID(),name:'sekil.jpg',mime:'image/jpeg',base64:image})).id;
  await send('iki','',{attachmentId:file});const picture=await last('iki');await react('iki',picture);
  assert.equal(reactionPreview((await row('iki')).last_reaction),'💛 qoydu: Şəkil');assert.equal(reactionPreview({emoji:'👍',by:'customer',kind:'file'}),'👍 qoydu: Fayl');
  await react('dord',m);await send('dord','Yeni cavab');now=await row('dord');assert.equal(now.last_reaction,undefined);assert.equal(now.last_message,'Yeni cavab');
  const fresh=await last('dord');await react('dord',fresh);assert.ok((await row('dord')).last_reaction);
  await supportStaff(pool,'owner','send',{threadId:t.dord,messageAction:'delete',messageId:fresh});assert.equal((await row('dord')).last_reaction,undefined);
  // An order notice after the reaction is the last event.
  await react('iki',picture,'👍');await d.order('iki',{ago:-1});now=await row('iki');assert.equal(now.last_reaction,undefined);assert.match(now.notice_body,/Sifariş tamamlandı|Ödəniş/);
  // An old reaction: its known time is taken from the record, an unknown one moves nothing.
  await pool.query('update mirpanel_community.support_message_reactions set reacted_at=null');
  assert.equal((await list()).some(x=>x.last_reaction),false);
  await pool.query("delete from mirpanel_community.support_message_audit where message_id=$1",[theirs]);
  const sql=await readFile(new URL('../../mirpanel-admin/community/private-support.sql',import.meta.url),'utf8');
  await pool.query(sql.match(/update mirpanel_community\.support_message_reactions[\s\S]*?;/)[0]);
  const times=(await pool.query('select r.message_id::text id,r.reacted_at=(select max(a.created_at) from mirpanel_community.support_message_audit a where a.message_id=r.message_id and a.actor_key=r.actor_key) same from mirpanel_community.support_message_reactions r')).rows;
  assert.equal(times.find(x=>x.id===theirs).same,null);assert.ok(times.filter(x=>x.id!==theirs).every(x=>x.same));
  // The old server writes without the new column during a deploy.
  await pool.query("insert into mirpanel_community.support_message_reactions(message_id,actor_key,emoji) values($1,'customer:kohne','👍')",[theirs]);
  // The seller's words.
  assert.deepEqual([{emoji:'💛',by:'customer',text:'Hi'},{emoji:'💛',by:'me',text:'Hi'}].map(x=>reactionPreview(x,true)),['💛 reacted: “Hi”','You reacted 💛: “Hi”']);
 }finally{await events.close();await f.close();}
});
