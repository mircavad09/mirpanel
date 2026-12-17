import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {supportFaq,faqEscalation,outsideSupportHours} from '../mirpanel-admin/community/support-faq.mjs';
import {teamRule} from '../mirpanel-admin/team/team-access.mjs';
registerHooks({load(url,ctx,next){
 const entry=next(url,ctx);
 if(!url.endsWith('/community/owner-auth.mjs'))return entry;
 return {...entry,source:String(entry.source).replace(/export const OWNER_EMAIL='[^']+';/,"export const OWNER_EMAIL='owner@example.test';")};
}});
const {supportAdminFixture}=await import('./support-admin-fixture.mjs');
const {supportCustomer,supportStaff}=await import('../mirpanel-admin/community/private-support.mjs');
const f=await supportAdminFixture();
try{
 const {pool,id,identities}=f;
 const doc=await supportFaq(pool,{owner:true});
 assert.equal(doc.categories.length,5);
 for(const role of ['staff','seller']){
  for(const method of ['GET','POST'])assert.notEqual(teamRule(role,method,'/api/admin/community/support/faq',{},[]).allow,true);
 }
 await assert.rejects(supportFaq(pool,{input:doc}),{status:403});
 const localHour=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',hour:'2-digit',hourCycle:'h23'}).format(new Date());
 doc.start=String((Number(localHour)+2)%24).padStart(2,'0')+':00';
 doc.end=String((Number(localHour)+3)%24).padStart(2,'0')+':00';
 doc.categories.reverse();
 doc.categories.push({name:'Sintetik boş kateqoriya',questions:[]});
 const saved=await supportFaq(pool,{owner:true,input:doc});
 assert.deepEqual(await supportFaq(pool,{owner:true}),saved);
 assert.equal((await supportFaq(pool)).categories.length,5);
 assert.equal(outsideSupportHours({start:'09:00',end:'01:00'},new Date('2026-01-01T20:30Z')),false);
 const q=doc.categories[0].questions[0],choice=q.id;
 const call=(action,b={},query={})=>supportCustomer(pool,identities.a,action,b,query);
 await supportStaff(pool,'owner','close',{threadId:f.ids.a,requestId:id()});
 const threadId=(await call('start')).thread.id;
 assert.equal((await call('thread',{}, {id:threadId})).thread.mode,'bot');
 const request={threadId,clientId:id(),body:'Sınaq',faqHandoff:choice};
 await call('send',request);
 const replay=await call('send',request);
 assert.equal(replay.thread.mode,'waiting');
 assert.equal(replay.messages.filter(m=>m.body===faqEscalation(saved,choice)).length,1);
 assert.equal(replay.messages.filter(m=>m.sender==='bot'&&m.body.includes('Operatorlarımız saat '+doc.start+'-da cavab verəcək.')).length,1);
 assert(!replay.messages.some(m=>m.sender==='system'));
 const action={threadId,requestId:id()},owner=(kind,b={},query={})=>supportStaff(pool,'owner',kind,b,query);
 const before=await owner('summary');
 await supportStaff(pool,'staff','redirect-owner',action);
 await supportStaff(pool,'staff','redirect-owner',action);
 const redirected=await owner('list',{}, {filter:'redirected'});
 assert.equal(Number(redirected.counts.redirected),1);
 assert.equal(redirected.threads[0].assigned_to,'owner');
 const after=await owner('summary',{}, {after:before.event_seq});
 assert.equal(after.events.filter(m=>m.body.includes('Mesajınız adminə yönləndirildi.')).length,1);
 const transcript=await call('thread',{}, {id:threadId});
 assert.equal(transcript.messages.filter(m=>m.body.includes('Mesajınız adminə yönləndirildi.')).length,1);
 console.log('FAQ owner authorization, ordering, empty categories, canonical handoff, hours and redirect idempotency passed');
}finally{await f.close();}
