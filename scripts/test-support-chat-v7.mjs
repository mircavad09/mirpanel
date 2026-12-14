// Live support v7, server side (throwaway Postgres, synthetic data, Anthropic mocked — no real API call):
// team chat translation cache, no key -> original, deactivated member cannot write, AI helper 403 without
// permission, AI answer never sent to the customer, "Hesaba giriş yoxdur" stored as reason other + fixed note.
import assert from 'node:assert/strict';
import {supportAdminFixture} from './support-admin-fixture.mjs';
import {createTeamStore} from '../mirpanel-admin/team/team-store.mjs';
import {createTeamV2,problemMailMessage,NO_ACCESS_NOTE} from '../mirpanel-admin/team/team-v2.mjs';
import {createTeamChat} from '../mirpanel-admin/team/team-chat.mjs';
import {teamRule} from '../mirpanel-admin/team/team-access.mjs';
import {supportAssist,supportStaff,ASSIST_SYSTEM} from '../mirpanel-admin/community/private-support.mjs';
import {setAnthropicFetch,ANTHROPIC_URL} from '../mirpanel-admin/community/anthropic.mjs';
const timer=setTimeout(()=>{console.error('timeout 60s');process.exit(1);},60000);timer.unref();
let checks=0;const ok=(c,m)=>{assert.ok(c,m);checks++;};
const rejects=async(p,status,m)=>{try{await p;}catch(e){ok(e.status===status,m+' got '+e.status+' '+e.message);return e;}assert.fail(m+': no error');};
delete process.env.ANTHROPIC_API_KEY;
const real=globalThis.fetch;globalThis.fetch=async()=>{throw Error('network disabled in tests');};
const f=await supportAdminFixture(),pool=f.pool;
try{
 const store=createTeamStore(async()=>pool),owner={id:null,login:'owner',role:'owner'};
 const staffAcc=await store.create(owner,{login:'qa.chat.staff',password:'Synthetic-staff-7',role:'staff'});
 const sellerAcc=await store.create(owner,{login:'qa.chat.seller',password:'Synthetic-seller-7',role:'seller',products:['ordinary']});
 const staff={id:staffAcc.id,login:'qa.chat.staff',role:'staff'},seller={id:sellerAcc.id,login:'qa.chat.seller',role:'seller'};
 // (1) translation cache: one API call per (message, language).
 const hindi='नमस्ते, ऑर्डर 8001 तैयार है',urdu='سلام، آرڈر 8001 تیار ہے';
 let calls=0;const chat=createTeamChat(async()=>pool,{translate:async(_text,lang)=>{calls++;return lang==='hi'?hindi:urdu;}});
 await chat.setLang(owner,'hi');
 const sent=await chat.send(staff,{text:'Salam, sifariş 8001 hazırdır'});ok(sent.lang==='az','sender language az');
 let view=await chat.messages(owner);let m=view.messages.find(x=>x.id===sent.id);
 ok(m.translated&&m.text===hindi&&m.original==='Salam, sifariş 8001 hazırdır','owner reads Hindi + original kept');
 ok(calls===1,'one translation call');
 view=await chat.messages(owner);ok(calls===1&&view.messages.find(x=>x.id===sent.id).text===hindi,'second read from cache');
 ok((await pool.query('select count(*)::int n from mirpanel_community.team_chat_translations_v2 where message_id=$1 and lang=$2',[sent.id,'hi'])).rows[0].n===1,'cache row stored');
 ok(!(await chat.messages(staff)).messages.find(x=>x.id===sent.id).translated&&calls===1,'author language: no translation');
 await chat.setLang(seller,'ur');ok((await chat.messages(seller)).messages.find(x=>x.id===sent.id).text===urdu&&calls===2,'other language: new cached pair');
 ok((await chat.unread(owner)).unread===1,'unread counter');await chat.read(owner);ok((await chat.unread(owner)).unread===0,'read resets counter');
 await rejects(chat.setLang(owner,'de'),400,'unknown language');
 // (2) no key -> original + translationFailed, chat keeps working (real translate path, key unset).
 const plain=createTeamChat(async()=>pool);await plain.setLang(owner,'az');
 const v2view=await plain.messages(owner);m=v2view.messages.find(x=>x.id===sent.id);
 ok(m.text===m.original&&m.translationFailed===true&&!m.translated,'no key: original + tərcümə alınmadı');
 ok((await plain.send(owner,{text:'Sahib yazır'})).ok,'no key: sending still works');
 // API error (mocked HTTP 500) -> original.
 process.env.ANTHROPIC_API_KEY='synthetic-test-key';let seen=null;setAnthropicFetch(async(url,o)=>{seen={url,o:{...o,body:JSON.parse(o.body)}};return new Response('{"error":{}}',{status:500});});
 const newMessage=await plain.send(staff,{text:'Synthetic provider failure'});
 const plain2=createTeamChat(async()=>pool);m=(await plain2.messages(owner)).messages.find(x=>x.id===newMessage.id);
 ok(m.translationFailed&&m.text===m.original,'API error: original shown');
 ok(seen.url===ANTHROPIC_URL&&seen.o.body.model==='claude-haiku-5-5'&&seen.o.headers['x-api-key']==='synthetic-test-key'&&seen.o.headers['anthropic-version'],'haiku request shape');
 // (3) deactivated member cannot write; rate limit 20/min.
 await store.update(owner,sellerAcc.id,{blocked:true});
 await rejects(chat.send(seller,{text:'yazmaq olmaz'}),403,'blocked member cannot write');
 await rejects(chat.send({id:'00000000-0000-4000-8000-000000000000',role:'staff'},{text:'x'}),403,'unknown account 403');
 const fast=createTeamChat(async()=>pool,{translate:async t=>t,perMinute:20});
 for(let i=0;i<20;i++)await fast.send(staff,{text:'n'+i});await rejects(fast.send(staff,{text:'n21'}),429,'21st message per minute');
 await rejects(chat.send(staff,{text:'x'.repeat(2001)}),400,'2000 limit');
 // (4) AI helper: no permission -> 403 (customer user c is not staff; seller has no support route).
 delete process.env.ANTHROPIC_API_KEY;
 await rejects(supportAssist(pool,'c',{threadId:f.ids.a,question:'Nə cavab verim?'}),403,'non-staff AI 403');
 ok(teamRule('seller','POST','/api/admin/community/support/assist',{}).allow===false,'seller gate denies assist');
 ok(teamRule('staff','POST','/api/admin/community/support/assist',{}).allow===true,'staff gate allows assist');
 await rejects(supportAssist(pool,'staff',{threadId:f.ids.a,question:'x'}),503,'no key: AI unavailable');
 const th=await supportStaff(pool,'staff','thread',{},{id:f.ids.a});ok(th.assistAvailable===false,'thread says AI off');
 // (5) the AI answer is never sent: no new message rows, sent:false.
 process.env.ANTHROPIC_API_KEY='synthetic-test-key';let body=null;
 let seenHeaders={};const usage=[];const log0=console.log;console.log=(...a)=>{if(String(a[0]).startsWith('AI_USAGE'))usage.push(a.join(' '));else log0(...a);};
 setAnthropicFetch(async(url,o)=>{body=JSON.parse(o.body);seenHeaders=o.headers;return new Response(JSON.stringify({stop_reason:'end_turn',usage:{input_tokens:321,output_tokens:45},content:[{type:'text',text:JSON.stringify({reason:'Müştəri sınaq mesajı yazıb.',reply:'Salam! Necə kömək edə bilərik?'})}]}),{status:200,headers:{'content-type':'application/json'}});});
 const count=async()=>(await pool.query('select count(*)::int n from mirpanel_community.support_messages where thread_id=$1',[f.ids.a])).rows[0].n;
 const before=await count();
 const PNG='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
 const ans=await supportAssist(pool,'staff',{threadId:f.ids.a,question:'Nə cavab verim?',image:{mime:'image/png',base64:PNG}},{rateKey:'k1'});
 ok(ans.sent===false&&ans.reply==='Salam! Necə kömək edə bilərik?'&&ans.reason,'answer returned, sent:false');
 ok(await count()===before,'no message written to the customer');
 ok(body.model==='claude-sonnet-5-5'&&body.system===ASSIST_SYSTEM&&ASSIST_SYSTEM.includes('ən çox 3 qısa cümlə')&&body.max_tokens===400&&body.thinking?.type==='between_tools','sonnet, short prompt, 400 tokens');
 const content=body.messages[0].content;ok(content.filter(b=>b.type==='image').length===1&&content.at(-1).text.includes('Sınaq mesajı a'),'staff image only; chat images not sent by default');
 ok(usage.length&&usage.every(l=>/^AI_USAGE \{"model":"claude-sonnet-5-5","input_tokens":\d+,"output_tokens":\d+\}$/.test(l)),'log: AI_USAGE only '+usage.at(-1));
 await supportAssist(pool,'staff',{threadId:f.ids.a,question:'x',chatImage:{mime:'image/png',base64:PNG}},{rateKey:'k1b'});ok(body.messages[0].content.filter(b=>b.type==='image').length===1,'checkbox: exactly one chat image');
 for(let i=0;i<20;i++)await pool.query("insert into mirpanel_community.support_messages(id,thread_id,client_id,sender,body) values($1,$2,$3,'customer',$4)",[f.id(),f.ids.a,f.id(),'Limit '+i+' '+'y'.repeat(700)]);
 await supportAssist(pool,'staff',{threadId:f.ids.a,question:'x'},{rateKey:'k1c'});const conv=body.messages[0].content.at(-1).text.match(/<conversation>\n([\s\S]*)\n<\/conversation>/)[1].split('\n');
 ok(conv.length===15&&conv[0].startsWith('Müştəri: Limit 5 ')&&conv.every(l=>l.length<=520)&&body.messages[0].content.every(b=>b.type!=='image'),'last 15 messages, 500 chars each, no image');
 await rejects(supportAssist(pool,'staff',{threadId:f.ids.a,image:{mime:'image/png',base64:'AAAA'}},{rateKey:'k1'}),400,'bad image refused');
 console.log=log0;for(let i=1;i<=10;i++)await supportAssist(pool,'staff',{threadId:f.ids.a,question:'q'+i},{rateKey:'k2'});
 await rejects(supportAssist(pool,'staff',{threadId:f.ids.a,question:'q11'},{rateKey:'k2'}),429,'11th AI request per minute');
 await rejects(supportAssist(pool,'staff',{threadId:'11111111-1111-4111-8111-111111111111',question:'x'},{rateKey:'k3'}),404,'unknown thread 404');
 setAnthropicFetch(null);delete process.env.ANTHROPIC_API_KEY;
 // (6) "Hesaba giriş yoxdur": reason other + fixed note; label in panel, mail and Sifarişlərim.
 const v2=createTeamV2(async()=>pool,{security:f.security,chat});const o=await f.order('b'),order=(await pool.query('select * from payment_orders where id=$1',[o])).rows[0];
 const r=await v2.report(staff,order,{reason:'no_access'});
 const row=(await pool.query('select reason,note from mirpanel_community.order_info_requests where id=$1',[r.id])).rows[0];
 ok(row.reason==='other'&&row.note===NO_ACCESS_NOTE,'stored as other + fixed note');
 ok(r.reasonLabel==='Hesaba giriş yoxdur'&&r.notice.includes('Hesaba giriş yoxdur'),'notice text');
 const mail=problemMailMessage({orderCode:order.order_code,product:order.product_title,reason:r.reasonLabel,notice:r.notice,link:'https://mirpanel.com'+r.link});ok(mail.htmlBody.includes('Hesaba giriş yoxdur')&&mail.textBody.includes('Səbəb: Hesaba giriş yoxdur'),'customer e-mail shows the reason');
 const mine=(await v2.customerRequests('b')).find(x=>x.orderId===o);ok(mine.reasonLabel==='Hesaba giriş yoxdur'&&mine.reasonLabels.en==='No access to the account'&&mine.message.includes('Hesaba giriş yoxdur'),'Sifarişlərim AZ/EN');
 const states=await v2.states([o]);ok(states[o].reasonLabel.az==='Hesaba giriş yoxdur','panel label');
 ok((await v2.report(staff,order,{reason:'no_access'})).duplicate===true,'repeat click is a duplicate');
 ok(!(await v2.report(staff,order,{reason:'other',note:'Başqa səbəb'})).duplicate,'plain other is a new request');
 await rejects(v2.report(staff,order,{reason:'access'}),400,'unknown reason still refused');
 console.log(JSON.stringify({ok:true,checks}));
}finally{globalThis.fetch=real;await f.close();}
