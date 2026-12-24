import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {supportAdminFixture} from './support-admin-fixture.mjs';
import {supportStaff,supportCustomer,SUPPORT_WELCOME,SUPPORT_AFTER_HOURS} from '../mirpanel-admin/community/private-support.mjs';
import {setAnthropicFetch} from '../mirpanel-admin/community/anthropic.mjs';
import {supportAISettings} from '../mirpanel-admin/community/support-ai-reply.mjs';

const savedEnv={...process.env};
delete process.env.ANTHROPIC_API_KEY_CUSTOMER;
delete process.env.ANTHROPIC_API_KEY;
delete process.env.MIRPANEL_AI_DAILY_LIMIT_USD;
const fixture=await supportAdminFixture(),{pool,ids,identities,id}=fixture;
const catalog={products:[{id:'capcut',title:'CapCut Pro',plans:[{label:'1 ay',price:4.99}]},{id:'spotify',title:'Spotify',plans:[]}]};
const loadCatalog=async()=>catalog;
const customer=(key,action,body={},query={})=>supportCustomer(pool,identities[key],action,body,query,{loadCatalog,allowAI:true});
const send=(key,body,extra={})=>customer(key,'send',{threadId:ids[key],clientId:id(),body,...extra});
const chat=key=>customer(key,'thread',{}, {id:ids[key]});
async function reopen(key){
 await supportStaff(pool,'owner','close',{threadId:ids[key],requestId:id()});
 await customer(key,'start');
}
async function until(fn){
 for(let i=0;i<120;i++){const result=await fn();if(result)return result;await wait(25);}
 throw Error('AI sınağının nəticəsi gəlmədi.');
}
const bot=async (key,pattern)=>until(async()=>{const result=await chat(key);return result.messages.some(m=>m.sender==='bot'&&pattern.test(m.body))&&result;});
const response=(action,text,product=0,summary='')=>({ok:true,headers:new Headers({'request-id':'req_fixture'}),json:async()=>({
 content:[{type:'text',text:JSON.stringify({action,text,product,summary})}],usage:{input_tokens:380,output_tokens:60}
})});
try{
 assert.equal((await customer('a','start')).messages.filter(m=>m.body===SUPPORT_WELCOME).length,1);
 assert.equal((await chat('a')).config.customerAIEnabled,false);
 const bakuDay=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Baku'});
 const night=()=>new Date(bakuDay+'T02:00:00+04:00');
 process.env.ANTHROPIC_API_KEY_CUSTOMER='synthetic-customer';
 let disabledCalls=0;
 setAnthropicFetch(()=>{disabledCalls++;throw Error('Unexpected Claude request');});
 for(let i=0;i<2;i++){
  const data=await supportCustomer(pool,identities.a,'send',{threadId:ids.a,clientId:id(),body:'salam'},{},{now:night});
  assert.equal(data.config.aiEnabled,false);
  assert.equal(data.thread.status,'waiting');
  assert.equal(data.messages.filter(m=>m.body===SUPPORT_AFTER_HOURS).length,1);
  assert(data.messages.some(m=>m.supportNotice&&m.body===SUPPORT_AFTER_HOURS));
 }
 await assert.rejects(customer('a','resume-ai',{threadId:ids.a}),{status:409});
 assert.equal(disabledCalls,0);
 assert.equal((await pool.query('select count(*)::int as n from support_ai_replies')).rows[0].n,0);
 await supportAISettings(pool,{customerEnabled:true});
 assert.equal((await supportAISettings(pool)).enabled,true);
 const disabled=await supportCustomer(pool,identities.a,'send',{threadId:ids.a,clientId:id(),body:'salam'},{},{now:()=>new Date(bakuDay+'T10:00:00+04:00')});
 assert.equal(disabled.config.customerAIEnabled,false);
 assert.equal(disabled.messages.filter(m=>m.supportNotice).length,1);
 assert.equal(disabledCalls,0);
 const settings=await supportAISettings(pool);
 await supportAISettings(pool,{entries:settings.entries,hours:{start:'10:00',end:'00:00'}});
 assert.equal((await supportAISettings(pool)).enabled,true);
 await reopen('a');await reopen('b');await reopen('c');await reopen('d');await reopen('e');
 process.env.ANTHROPIC_API_KEY='synthetic-owner';
 process.env.ANTHROPIC_API_KEY_CUSTOMER='synthetic-customer';
 let calls=0;
 setAnthropicFetch(async(_,{body,headers})=>{
  calls++;
  assert.equal(headers['x-api-key'],'synthetic-customer');
  const {messages}=JSON.parse(body),input=JSON.parse(messages[0].content),msg=input.conversation.at(-1);
  if(msg.attachment){assert(!body.includes('base64'));return response('handoff','Şəkli operatora ötürdüm.',0,'Texniki ekran şəkli qeyd olunub');}
  if(msg.text.includes('operator')&&!input.intake)return response('collect','Əvvəlcə məhsulu və problemi qısaca yazın.');
  if(msg.text.includes('spotify'))return response('handoff','Spotify giriş problemini operatora ötürdüm.',0,'Spotify giriş problemi');
  if(msg.text.includes('capcut'))return response('answer','CapCut Pro 4,99 ₼. Operatorla davam etmək istəyirsiniz?',1);
  if(input.intake)return input.emptyCount?response('handoff','Operatora ötürdüm.'):response('empty','Problemi qısaca yazın.');
  return response('answer','Sizə necə kömək edə bilərəm?');
 });
 const request={threadId:ids.a,clientId:id(),body:'operator'};
 const nightWithAI=await supportCustomer(pool,identities.a,'send',request,{},
  {loadCatalog,allowAI:true,now:()=>new Date('2025-12-19T03:00:00+04:00')});
 assert.equal(nightWithAI.config.aiEnabled,true);
 assert(nightWithAI.messages.some(m=>m.supportNotice&&m.created_at.toISOString()==='2025-12-18T23:00:00.000Z'));
 await customer('a','send',request);
 assert.equal((await bot('a',/Əvvəlcə məhsulu/)).thread.mode,'bot');
 assert.equal(calls,1);
 await send('a','salam');
 assert.equal((await bot('a',/Problemi qısaca yazın/)).thread.mode,'bot');
 await send('a','Spotify şifrəm işləmir');
 const handed=await bot('a',/Spotify giriş problemini/);
 assert.equal(handed.thread.mode,'waiting');
 assert(!handed.messages.some(m=>m.body.startsWith('Operator üçün xülasə:')));
 const staff=await supportStaff(pool,'owner','thread',{}, {id:ids.a});
 const note=staff.messages.find(m=>m.body==='Operator üçün xülasə: Spotify giriş problemi');
 assert(note);
 await assert.rejects(send('a','Cavab',{replyTo:note.id}),{status:404});
 const beforeWaiting=calls;
 await send('a','salam');
 assert.equal(calls,beforeWaiting);
 assert.equal((await customer('a','resume-ai',{threadId:ids.a})).thread.mode,'bot');

 await send('c','operator');await bot('c',/Əvvəlcə məhsulu/);
 await send('c','capcut nece');assert.equal((await bot('c',/4,99 ₼/)).thread.mode,'bot');
 await send('c','ok');assert.equal((await bot('c',/Problemi qısaca yazın/)).thread.mode,'bot');
 await send('c','?');assert.equal((await bot('c',/Operatora ötürdüm/)).thread.mode,'waiting');

 await customer('b','typing',{threadId:ids.b,active:true});
 assert.ok((await supportStaff(pool,'owner','thread',{}, {id:ids.b})).typingUntil);
 await supportStaff(pool,'owner','typing',{threadId:ids.b,active:true});
 assert.ok((await chat('b')).typingUntil);
 let release;
 setAnthropicFetch(()=>new Promise(resolve=>{release=resolve;}));
 await send('b','Netflix işləmir');
 await until(()=>release);
 await supportStaff(pool,'owner','claim',{threadId:ids.b,requestId:id()});
 await supportStaff(pool,'owner','send',{threadId:ids.b,clientId:id(),body:'Operator cavabı'});
 release(response('answer','Gecikmiş model cavabı'));
 await until(async()=>(await pool.query("select 1 from support_ai_replies where thread_id=$1 and state='superseded'",[ids.b])).rowCount);
 assert(!(await chat('b')).messages.some(m=>m.body==='Gecikmiş model cavabı'));
 await pool.query("update support_messages set created_at=clock_timestamp()-interval '31 minutes' where thread_id=$1 and sender='staff'",[ids.b]);
 setAnthropicFetch(async()=>response('answer','Netflix paketi barədə necə kömək edə bilərəm?'));
 await send('b','Netflix almaq isteyirem');
 assert.equal((await bot('b',/Netflix paketi/)).thread.mode,'bot');

 process.env.MIRPANEL_AI_DAILY_LIMIT_USD='0';
 setAnthropicFetch(()=>{throw Error('Budget-blocked call reached provider');});
 await send('d','salam');
 await until(async()=> (await chat('d')).thread.mode==='waiting');
 assert.equal((await supportStaff(pool,'owner','thread',{}, {id:ids.d})).aiFailure,'AI_DAILY_LIMIT');
 delete process.env.MIRPANEL_AI_DAILY_LIMIT_USD;
 setAnthropicFetch(async()=>({ok:false,status:503,json:async()=>({})}));
 await send('e','salam');
 await until(async()=> (await chat('e')).thread.mode==='waiting');
 assert.equal((await supportStaff(pool,'owner','thread',{}, {id:ids.e})).aiFailure,'AI_FAILED');
 await supportAISettings(pool,{customerEnabled:false});
 assert.equal((await supportAISettings(pool)).enabled,false);
 console.log('PASS PostgreSQL: real routing with synthetic provider, replay, intake, internal note, typing, concurrent operator, stale assignments, budget and outage');
}finally{
 setAnthropicFetch(null);
 for(const key of ['ANTHROPIC_API_KEY','ANTHROPIC_API_KEY_CUSTOMER','MIRPANEL_AI_DAILY_LIMIT_USD']){
  if(savedEnv[key]===undefined)delete process.env[key];else process.env[key]=savedEnv[key];
 }
 await fixture.close();
}
