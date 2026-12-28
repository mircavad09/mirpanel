// PF-1: the phone notice switch of the profile — order ready, order cancelled and operator replies.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createECDH,randomBytes,randomUUID} from 'node:crypto';
import {openProfile,addCustomer,addOrder,signedIn} from './pf1-site.mjs';
import {createOrderPush} from '../../mirpanel-admin/community/order-push.mjs';
import {createSupportPush} from '../../mirpanel-admin/community/support-push.mjs';

test('order notices: once per event and device, only after consent, never after sign-out',{timeout:110000},async()=>{
 const site=await openProfile({launch:false}),{pool,fixture}=site,S='mirpanel_community.',sent=[];
 const curve=createECDH('prime256v1');curve.generateKeys();
 const device=name=>({endpoint:'https://fcm.googleapis.com/fcm/send/'+name,keys:{p256dh:curve.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')}});
 const send=async(subscription,json,options)=>{sent.push({to:subscription.endpoint.split('/').at(-1),raw:json,...JSON.parse(json),options});};
 const support=createSupportPush({pool,security:fixture.security,send}),orders=createOrderPush({pool,security:fixture.security,keys:support.keys,send});
 const drain=async()=>{const from=sent.length;await Promise.all([orders.drain(),createOrderPush({pool,security:fixture.security,keys:support.keys,send}).drain()]);await orders.drain();await support.drain();return sent.slice(from);};
 const item=(extra={})=>({items:[{productId:'ordinary',title:'Sınaq məhsulu',planName:'1 ay',unitCents:310}],at:new Date(Date.now()-60000),...extra});
 const cancelled=()=>({...item({status:'cancelled',delivered:false}),cancellation:{full:true,mode:'pending',at:new Date().toISOString(),reason:'Sınaq',lines:[{index:0,quantity:1}]}});
 try{
  await addCustomer(pool,{id:'p2',email:'basqa@example.com',password:'Test-Pass-123',name:'Başqa Müştəri'});
  const a=await signedIn(site),b=await signedIn(site,{email:'basqa@example.com',password:'Test-Pass-123'}),P='/api/community/profile-push/';
  assert.equal((await fetch(site.front.origin+P+'config')).status,401);
  assert.match((await a(P+'config')).data.publicKey,/^[\w-]{80,}$/);
  await addOrder(fixture,'p1',item({at:new Date(Date.now()-3600000)}));
  const one=device('one'),two=device('two'),chat=device('chat');
  assert.deepEqual((await a(P+'state',{endpoint:one.endpoint})).data,{enabled:false,supportOnly:false});
  assert.equal((await a(P+'enable',{subscription:{...one,endpoint:'https://example.com/x'}})).status,400);
  assert.equal((await a(P+'enable',{subscription:one})).status,200);
  assert.deepEqual((await a(P+'state',{endpoint:one.endpoint})).data,{enabled:true,supportOnly:false});
  assert.deepEqual((await b(P+'state',{endpoint:one.endpoint})).data,{enabled:false,supportOnly:false},'another account does not see it');
  assert.equal((await pool.query(`select 1 from ${S}support_threads where user_id='p1'`)).rowCount,0,'no empty conversation');
  assert.deepEqual(await drain(),[],'nothing for an older order');

  const ready=await addOrder(fixture,'p1',item());let got=await drain();
  assert.equal(got.length,1);assert.equal(got[0].to,'one');assert.deepEqual(Object.keys(JSON.parse(got[0].raw)).sort(),['id','kind']);
  const shown=(await a(P+'check?event='+got[0].id)).data;assert.deepEqual(shown,{allowed:true,order:ready.code,text:'Sifarişiniz hazırdır · № '+ready.code});
  assert.deepEqual((await b(P+'check?event='+got[0].id)).data,{allowed:false});
  assert.deepEqual(await drain(),[],'one notice per event');
  assert.equal((await a(P+'enable',{subscription:one})).status,200);assert.deepEqual(await drain(),[],'pressing the switch again repeats nothing');
  const refused=await addOrder(fixture,'p1',cancelled());got=await drain();assert.equal(got.length,1);
  assert.equal((await a(P+'check?event='+got[0].id)).data.text,'Sifarişiniz ləğv edildi · № '+refused.code);
  await addOrder(fixture,'p1',item({delivered:false,status:'approved'}));assert.deepEqual(await drain(),[],'an order in preparation is not an event');

  // A conversation started later: replies reach the same switch; a chat-only consent never gets order notices.
  const thread=randomUUID(),reply=()=>pool.query(`insert into ${S}support_messages(id,thread_id,client_id,sender,body) values($1,$2,$1,'staff','Sınaq cavabı')`,[randomUUID(),thread]);
  await pool.query(`insert into ${S}support_threads(id,user_id) values($1,'p1')`,[thread]);await drain();
  await support.handle({userId:'p1'},'subscribe',{threadId:thread,subscription:chat});
  assert.deepEqual((await a(P+'state',{endpoint:chat.endpoint})).data,{enabled:false,supportOnly:true});
  assert.equal((await support.handle({userId:'p1'},'state',{endpoint:one.endpoint})).enabled,true,'the chat shows the same state');
  await reply();got=await drain();assert.deepEqual(got.map(x=>x.to).sort(),['chat','one']);
  await addOrder(fixture,'p1',item());got=await drain();assert.deepEqual(got.map(x=>x.to),['one']);
  const second=await signedIn(site);assert.equal((await second(P+'enable',{subscription:two})).status,200);
  await addOrder(fixture,'p1',item());got=await drain();assert.deepEqual(got.map(x=>x.to).sort(),['one','two']);
  assert.equal((await a(P+'disable',{endpoint:one.endpoint})).status,200);
  await addOrder(fixture,'p1',item());await reply();got=await drain();assert.deepEqual(got.map(x=>x.to).sort(),['chat','two','two'],'switched off: neither orders nor replies');
  assert.equal((await second('/api/auth/sign-out',{})).status,200);
  await addOrder(fixture,'p1',item());await reply();got=await drain();assert.deepEqual(got.map(x=>x.to),['chat'],'nothing for a signed-out device');
  // The same browser, now used by another customer.
  assert.equal((await a(P+'enable',{subscription:one})).status,200);assert.equal((await b(P+'enable',{subscription:one})).status,200);
  await addOrder(fixture,'p1',item());assert.deepEqual((await drain()).map(x=>x.to),[]);
  await addOrder(fixture,'p2',item());assert.deepEqual((await drain()).map(x=>x.to),['one']);
  for(const row of sent)assert(!/@|Numune|3,10|Sifre/.test(row.raw),'no private detail in a notice');
 }finally{orders.stop();support.stop();await site.close();}
});
