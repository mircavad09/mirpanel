import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {supportAdminFixture} from './support-admin-fixture.mjs';
import {supportStaff,supportCustomer} from '../mirpanel-admin/community/private-support.mjs';
import {setAnthropicFetch} from '../mirpanel-admin/community/anthropic.mjs';
import {supportAISettings} from '../mirpanel-admin/community/support-ai-reply.mjs';

const previous=process.env.ANTHROPIC_API_KEY;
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
 const withoutKey=await send('c','Salam');
 assert.equal(withoutKey.thread.mode,'waiting');
 await reopen('a');await reopen('b');await reopen('d');
 process.env.ANTHROPIC_API_KEY='synthetic-key';
 let seen,modelCalls=0;
 setAnthropicFetch(async(_,{body})=>{seen=JSON.parse(body);modelCalls++;return model();});
 const customerId=id(),input={threadId:ids.a,clientId:customerId,body:'salam'};
 await supportCustomer(pool,identities.a,'send',input);
 await supportCustomer(pool,identities.a,'send',input);
 await until(async()=>(await replies(ids.a)).some(j=>j.state==='answered'));
 assert.equal((await replies(ids.a)).length,1);assert.equal(modelCalls,1);
 assert.equal((await replies(ids.a))[0].input_tokens,10);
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
 assert.equal(imageChat.messages.filter(m=>m.sender==='bot'&&m.body==='Şəklinizi aldım, operatorumuz baxıb cavab verəcək.').length,1);
 assert.equal(modelCalls,1);
 assert.equal((await replies(ids.c)).length,0);
 const oneHandoff=await send('a','',{handoff:true});
 assert.equal(oneHandoff.thread.mode,'waiting');
 await send('a','',{handoff:true});
 const handoffs=(await supportCustomer(pool,identities.a,'thread',{}, {id:ids.a})).messages.filter(m=>m.sender==='bot'&&m.body.startsWith('Sizi operatora'));
 assert.equal(handoffs.length,2); // One missing-key handoff before reopening, one explicit handoff.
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
 await until(async()=>(await replies(ids.d)).some(j=>j.state==='handoff'));
 const failed=await supportCustomer(pool,identities.d,'thread',{}, {id:ids.d});
 assert.equal(failed.thread.mode,'waiting');
 assert(failed.messages.some(m=>m.body.startsWith('Bağışlayın')));
 await pool.query("update support_messages set created_at=clock_timestamp()-interval '16 minutes' where thread_id=$1 and sender='customer'",[ids.d]);
 const resumed=await supportCustomer(pool,identities.d,'thread',{}, {id:ids.d});
 assert.equal(resumed.thread.mode,'bot');
 assert(resumed.messages.some(m=>m.body.startsWith('Operatorlarımız hazırda məşğuldur')));
 const settings=await supportAISettings(pool);
 await supportAISettings(pool,{enabled:true,entries:[{question:'Sınaq sualı',answer:'Yenilənmiş sınaq tövsiyəsi',product:'Netflix',active:true}]});
 setAnthropicFetch(async(_,{body})=>{seen=JSON.parse(body);return model();});
 await send('b','Netflix işləmir');
 await until(async()=>(await replies(ids.b)).some(j=>j.state==='answered'));
 assert.match(JSON.stringify(seen),/Yenilənmiş sınaq tövsiyəsi/);
 await supportAISettings(pool,{enabled:false,entries:settings.entries.slice(0,1)});
 assert.equal((await supportAISettings(pool)).entries.length,1);
 assert.equal((await send('d','Salam')).thread.mode,'waiting');
 console.log('PASS AI PostgreSQL: send retry, handoff, simultaneous operator reply, return to AI, inactivity, provider failure, no key and owner settings storage');
}finally{
 setAnthropicFetch(null);
 if(previous===undefined)delete process.env.ANTHROPIC_API_KEY;else process.env.ANTHROPIC_API_KEY=previous;
 await f.close();
}
