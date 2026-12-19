import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {supportAdminFixture} from './support-admin-fixture.mjs';
import {supportAssist,supportStaff,supportCustomer,supportOrderNotice} from '../mirpanel-admin/community/private-support.mjs';
import {setAnthropicFetch} from '../mirpanel-admin/community/anthropic.mjs';
import {SUPPORT_AI_IMAGE_HANDOFF,SUPPORT_AI_FAILURE,SUPPORT_AI_WAIT,handoffCopy,supportAISettings,supportAIStats} from '../mirpanel-admin/community/support-ai-reply.mjs';

const previous=process.env.ANTHROPIC_API_KEY,customerKey=process.env.ANTHROPIC_API_KEY_CUSTOMER;
delete process.env.ANTHROPIC_API_KEY_CUSTOMER;
delete process.env.ANTHROPIC_API_KEY;
const f=await supportAdminFixture(),{pool,ids,identities,id}=f;
const model=(text='Salam! Sizə necə kömək edə bilərəm?')=>({ok:true,json:async()=>({content:[{type:'text',text}],usage:{input_tokens:10,output_tokens:5}})});
async function until(fn){
 for(let i=0;i<120;i++){const result=await fn();if(result)return result;await wait(20);}
 throw Error('AI sınağının nəticəsi gəlmədi.');
}
const send=(user,body,extra={})=>supportCustomer(pool,identities[user],'send',{threadId:ids[user],clientId:id(),body,...extra});
const reopen=async(user)=>{
 await supportStaff(pool,'owner','close',{threadId:ids[user],requestId:id()});
 await supportCustomer(pool,identities[user],'start');
};
const replies=async(thread)=>(await pool.query('select state,input_tokens from support_ai_replies where thread_id=$1 order by created_at',[thread])).rows;
try{
 const noticed={userId:'notice-customer'};
 await pool.query(`insert into "user"(id,name,email,"emailVerified") values($1,'Sınaq bildirişi','notice@example.test',true)`,[noticed.userId]);
 await supportOrderNotice(pool,noticed.userId,'Sınaq sifariş bildirişi.');
 const noticedStart=await supportCustomer(pool,noticed,'start',{openOnly:true});
 assert.equal(noticedStart.messages.filter(x=>x.body.startsWith('Salam! MirPanel-ə xoş')).length,1);
 assert.equal((await supportCustomer(pool,noticed,'start',{openOnly:true})).messages.filter(x=>x.body.startsWith('Salam! MirPanel-ə xoş')).length,1);
 const withoutKey=await send('c','Salam');
 assert.equal(withoutKey.thread.mode,'waiting');
 const initial=await supportCustomer(pool,identities.c,'start');
 assert.equal(initial.messages.filter(x=>x.body.startsWith('Salam! MirPanel-ə xoş')).length,1);
 assert.equal((await supportCustomer(pool,identities.c,'start')).messages.filter(x=>x.body.startsWith('Salam! MirPanel-ə xoş')).length,1);
 await reopen('a');await reopen('b');await reopen('d');
 process.env.ANTHROPIC_API_KEY='synthetic-key';
 let seen,modelCalls=0;
 setAnthropicFetch(async(_,{body})=>{seen=JSON.parse(body);modelCalls++;return model();});
 const customerId=id(),input={threadId:ids.a,clientId:customerId,body:'salam'};
 await supportCustomer(pool,identities.a,'send',input);
 await supportCustomer(pool,identities.a,'send',input);
 await until(async()=>(await replies(ids.a)).some(j=>j.state==='answered'));
 assert.equal((await replies(ids.a)).filter(j=>j.state==='answered').length,1);assert.equal(modelCalls,1);
 assert.equal((await replies(ids.a)).find(j=>j.state==='answered').input_tokens,10);
 assert.match(JSON.stringify(seen),/salamlaşma/);
 await reopen('c');
 const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
 const file=await supportCustomer(pool,identities.c,'upload',{threadId:ids.c,clientId:id(),name:'fixture.png',mime:'image/png',base64:png});
 const raw=await supportCustomer(pool,identities.c,'file',{}, {id:ids.c,fileId:file.id,raw:'1'});
 assert.ok(raw.rawBytes.length);
 assert.deepEqual(await supportCustomer(pool,identities.c,'file',{}, {id:ids.c,fileId:file.id,raw:'1',ifNoneMatch:raw.tag}),{notModified:true,tag:raw.tag});
 await assert.rejects(supportCustomer(pool,identities.a,'file',{}, {id:ids.c,fileId:file.id,raw:'1',ifNoneMatch:raw.tag}),{status:404});
 const image={threadId:ids.c,clientId:id(),body:'',attachmentId:file.id};
 await supportCustomer(pool,identities.c,'send',image);
 await supportCustomer(pool,identities.c,'send',image);
 const imageChat=await supportCustomer(pool,identities.c,'thread',{}, {id:ids.c});
 assert.equal(imageChat.thread.mode,'waiting');
 assert.equal(imageChat.messages.filter(m=>m.sender==='bot'&&m.body===handoffCopy(SUPPORT_AI_IMAGE_HANDOFF)).length,1);
 assert.equal(modelCalls,1);
 assert.equal((await replies(ids.c)).filter(j=>j.state==='answered').length,0);
 const oneHandoff=await send('a','',{handoff:true});
 assert.equal(oneHandoff.thread.mode,'waiting');
 await send('a','',{handoff:true});
 const handoffs=(await supportCustomer(pool,identities.a,'thread',{}, {id:ids.a})).messages.filter(m=>m.sender==='bot'&&m.body===handoffCopy(SUPPORT_AI_WAIT));
 assert.equal(handoffs.length,1);
 const redirected=await supportStaff(pool,'owner','list',{}, {filter:'redirected'});
 assert(redirected.threads.some(x=>x.id===ids.a));
 await supportCustomer(pool,identities.b,'typing',{threadId:ids.b,active:true});
 assert.ok((await supportStaff(pool,'owner','thread',{}, {id:ids.b})).typingUntil);
 await supportStaff(pool,'owner','typing',{threadId:ids.b,active:true});
 assert.ok((await supportCustomer(pool,identities.b,'thread',{}, {id:ids.b})).typingUntil);
 await supportStaff(pool,'owner','typing',{threadId:ids.b,active:false});
 assert.equal((await supportCustomer(pool,identities.b,'thread',{}, {id:ids.b})).typingUntil,null);
 let finish,started=false;
 setAnthropicFetch(()=>new Promise(resolve=>{started=true;finish=resolve;}));
 await send('b','Netflix işləmir');
 await until(()=>started);
 await supportStaff(pool,'owner','claim',{threadId:ids.b,requestId:id()});
 await supportStaff(pool,'owner','send',{threadId:ids.b,clientId:id(),body:'Operator sınaq cavabı'});
 finish(model('Bu gecikmiş cavab görünməməlidir.'));
 await until(async()=>(await replies(ids.b)).some(j=>j.state==='superseded'));
 assert(!(await supportCustomer(pool,identities.b,'thread',{}, {id:ids.b})).messages.some(m=>m.body.includes('gecikmiş cavab')));
 await supportStaff(pool,'owner','return-ai',{threadId:ids.b,requestId:id()});
 assert.equal((await supportCustomer(pool,identities.b,'thread',{}, {id:ids.b})).thread.mode,'bot');
 setAnthropicFetch(async()=>({ok:false,json:async()=>({})}));
 await send('d','Salam');
 await until(async()=>(await replies(ids.d)).some(j=>j.state==='handoff'&&j.input_tokens===null)&& await supportStaff(pool,'owner','thread',{}, {id:ids.d}).then(r=>r.aiFailure==='AI_FAILED'));
 const failed=await supportCustomer(pool,identities.d,'thread',{}, {id:ids.d});
 assert.equal(failed.thread.mode,'waiting');
 assert(failed.messages.some(m=>m.body===handoffCopy(SUPPORT_AI_FAILURE)));
 await pool.query("update support_messages set created_at=clock_timestamp()-interval '16 minutes' where thread_id=$1 and sender='customer'",[ids.d]);
 const resumed=await supportCustomer(pool,identities.d,'thread',{}, {id:ids.d});
 assert.equal(resumed.thread.mode,'waiting');
 assert(!resumed.messages.some(m=>/Operatorlarımız hazırda məşğuldur|Sizi operatora qoşuram/.test(m.body)));
 assert((await supportAIStats(pool)).find(x=>x.period==='today').handoffs>=3);
 const settings=await supportAISettings(pool);
 await supportAISettings(pool,{enabled:true,entries:[{question:'Sınaq sualı',answer:'Yenilənmiş sınaq tövsiyəsi',product:'Netflix',active:true}]});
 setAnthropicFetch(async(_,{body})=>{seen=JSON.parse(body);return model();});
 await send('b','Netflix işləmir');
 await until(async()=>(await replies(ids.b)).some(j=>j.state==='answered'));
 assert.match(JSON.stringify(seen),/Yenilənmiş sınaq tövsiyəsi/);
 let keySeen;
 process.env.ANTHROPIC_API_KEY_CUSTOMER='synthetic-customer-key';
 setAnthropicFetch(async(_url,{headers})=>{
  keySeen=headers['x-api-key'];
  return model(JSON.stringify({reason:'Sınaq səbəbi',reply:'Sınaq təklifi'}));
 });
 assert.equal((await supportAssist(pool,'owner',{threadId:ids.b})).reply,'Sınaq təklifi');
 assert.equal(keySeen,'synthetic-key');
 // Allow exactly six model requests across the customer's current thread.
 await reopen('e');
 for(let expected=1;expected<=6;expected++){
  await send('e','Salam');
  await until(async()=>(await replies(ids.e)).filter(j=>j.state==='answered').length===expected);
 }
 assert.equal((await send('e','Salam')).thread.mode,'waiting');
 assert.equal((await replies(ids.e)).filter(j=>j.state==='answered').length,6);
 assert.equal(keySeen,'synthetic-customer-key');
 await supportAISettings(pool,{enabled:false,entries:settings.entries.slice(0,1)});
 assert.equal((await supportAISettings(pool)).entries.length,1);
 assert.equal((await send('d','Salam')).thread.mode,'waiting');
 console.log('PASS AI PostgreSQL: send retry, handoff, simultaneous operator reply, return to AI, inactivity, provider failure, no key and owner settings storage');
}finally{
 setAnthropicFetch(null);
 if(customerKey!==undefined)process.env.ANTHROPIC_API_KEY_CUSTOMER=customerKey;else delete process.env.ANTHROPIC_API_KEY_CUSTOMER;
 if(previous===undefined)delete process.env.ANTHROPIC_API_KEY;else process.env.ANTHROPIC_API_KEY=previous;
 await f.close();
}
