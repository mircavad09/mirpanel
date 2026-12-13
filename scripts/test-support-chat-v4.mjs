// Support chat v4 (synthetic data only, isolated fixture DB):
// list time stamps, staff ready-stock access + whitelist, personal quick replies, list search + four tabs.
import assert from 'node:assert/strict';import crypto from 'node:crypto';
import {supportListTime} from '../mirpanel-admin/community/public/support-list-time.js';
import {teamRule,filterStaffStock,VIEWS} from '../mirpanel-admin/team/team-access.mjs';
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;};
const timer=setTimeout(()=>{console.error('timeout 60s');process.exit(1);},60000);timer.unref();

// (7) Asia/Baku calendar days. now = 2026-12-12 10:00 Baku (06:00Z).
const now=new Date('2026-12-12T06:00:00Z'),at=s=>supportListTime(s,now);
eq(at('2026-12-12T15:05:00Z'),'19:05','today later');eq(at('2026-12-11T20:00:00Z'),'00:00','today 00:00 Baku');
eq(at('2026-12-11T19:59:00Z'),'Dünən','yesterday 23:59 Baku');eq(at('2026-12-10T20:00:00Z'),'Dünən','yesterday 00:00');
eq(at('2026-12-10T19:00:00Z'),'2 gün əvvəl','2 days');eq(at('2026-12-06T08:00:00Z'),'6 gün əvvəl','6 days');
eq(at('2026-12-05T08:00:00Z'),'1 həftə əvvəl','7 days');eq(at('2026-12-04T08:00:00Z'),'04.12.26','8 days');eq(at('2025-01-31T08:00:00Z'),'31.01.25','old');
eq(supportListTime('2026-12-10T08:00:00Z',now,{yesterday:'Yesterday',days:'{n} days ago',week:'1 week ago'}),'2 days ago','EN');eq(at(null),'','empty');

// (1) Staff: ready stock view + GET only; seller unchanged; whitelist drops cost / profit / purchase price.
eq(VIEWS.staff.some(([id])=>id==='readyStock'),true,'staff menu');
eq(teamRule('staff','GET','/api/admin/payment-ready-stock',{}).filter,'staffStock','staff GET');
eq(teamRule('staff','POST','/api/admin/payment-ready-stock',{}).allow,true,'staff stock save allowed (PR #37, money keys stripped)');
eq(teamRule('staff','GET','/api/admin/payment-ready-stock/sales',{}).allow,false,'staff sales denied');
eq(teamRule('seller','GET','/api/admin/payment-ready-stock',{}).filter,'stock','seller unchanged');
eq(teamRule('seller','POST','/api/admin/payment-ready-stock',{}).kind,'stock.write','seller write unchanged');
const raw={products:[{id:'p1',title:'Məhsul',readyTotal:3,costCents:500,profitCents:90,purchasePrice:4,plans:[{index:0,title:'1 ay',ready:3,costCents:500,maya:5,qazanc:1}]}],
 accounts:[{id:'x',productId:'p1',status:'ready',email:'stock@example.test',purchasePriceCents:400,costPolicy:{a:1}}],report:{profit:1},netflixRooms:[{id:'r',seats:2,costCents:1}]};
const out=JSON.stringify(filterStaffStock(raw));
for(const k of ['cost','profit','purchase','maya','qazanc','report'])eq(new RegExp(k,'i').test(out),false,'dropped '+k);
const kept=filterStaffStock(raw);eq([kept.products[0].readyTotal,kept.products[0].plans[0].ready,kept.accounts[0].status,kept.netflixRooms[0].seats],[3,3,'ready',2],'kept');

// (3)(4)(5) DB.
const {supportAdminFixture}=await import('./support-admin-fixture.mjs');const {supportStaff}=await import('../mirpanel-admin/community/private-support.mjs');const {createTeamV2,PERSONAL_MAX}=await import('../mirpanel-admin/team/team-v2.mjs');
const f=await supportAdminFixture(),p=f.pool;
try{
 const list=q=>supportStaff(p,'owner','list',{},q);
 const all=await list({filter:'all'}),n=all.counts;
 eq(n.all>=6,true,'all counts');eq(n.ordered+n.newcustomers,n.all,'ordered + new = all');eq(n.ordered>=1,true,'a has an order');
 eq((await list({filter:'ordered'})).threads.some(t=>t.id===f.ids.a),true,'ordered tab');eq((await list({filter:'newcustomers'})).threads.some(t=>t.id===f.ids.a),false,'new tab excludes buyer');
 eq((await list({filter:'unread'})).threads.length,n.unread,'unread tab');
 const stamps=all.threads.map(t=>Date.parse(t.last_message_at));eq(stamps.every((x,i)=>i===0||stamps[i-1]>=x),true,'sorted by last message');
 eq((await list({filter:'all',search:'Sınaq c'})).threads.map(t=>t.id),[f.ids.c],'search name');
 eq((await list({filter:'all',search:'d@example.test'})).threads.map(t=>t.id),[f.ids.d],'search e-mail');
 eq((await list({filter:'all',search:'8001'})).threads.map(t=>t.id),[f.ids.a],'search order number');
 eq((await list({filter:'newcustomers',search:'8001'})).threads.length,0,'search + tab');
 eq((await list({filter:'all',search:"%' or 1=1 --"})).threads.length,0,'wildcards and quotes are data');
 // (5) personal replies.
 await p.query(`create table if not exists mirpanel_community.team_accounts(id uuid primary key,login text not null unique,password_hash text not null,gmail text,role text not null,blocked boolean not null default false,products text[] not null default '{}',created_at timestamptz not null default now())`).catch(()=>{});
 await p.query(`create table if not exists mirpanel_community.team_audit_log(id bigserial primary key,actor_id uuid,actor_login text not null,actor_role text not null,action text not null,target text,detail jsonb not null default '{}',created_at timestamptz not null default now())`).catch(()=>{});
 const v2=createTeamV2(async()=>p);const A={id:crypto.randomUUID(),login:'qa.one',role:'staff'},B={id:crypto.randomUUID(),login:'qa.two',role:'staff'};
 for(const x of [A,B])await p.query("insert into mirpanel_community.team_accounts(id,login,password_hash,role) values($1,$2,'x','staff')",[x.id,x.login]);
 // Each account is seeded once with the 4 default replies, then edits only its own list.
 const r1=await v2.savePersonalReply(A,null,{text:'Şəxsi cavab bir'});await v2.savePersonalReply(A,r1.id,{text:'Şəxsi cavab bir!'});
 eq((await v2.personalReplies(A)).length,5,'own list: 4 defaults + 1');eq((await v2.personalReplies(A)).at(-1).text,'Şəxsi cavab bir!','own text');eq((await v2.personalReplies(B)).some(x=>x.id===r1.id),false,'other list has no foreign row');
 await assert.rejects(v2.savePersonalReply(B,r1.id,{text:'oğurluq'}),e=>e.status===404);await assert.rejects(v2.removePersonalReply(B,r1.id),e=>e.status===404);checks+=2;
 await assert.rejects(v2.savePersonalReply(A,null,{text:'x'.repeat(501)}),e=>e.status===400);checks++;
 for(let i=5;i<PERSONAL_MAX;i++)await v2.savePersonalReply(A,null,{text:'Cavab '+i});
 await assert.rejects(v2.savePersonalReply(A,null,{text:'artıq'}),e=>e.status===400);checks++;
 await v2.removePersonalReply(A,r1.id);eq((await v2.personalReplies(A)).length,PERSONAL_MAX-1,'deleted');
 // ensureSchema is create-only and idempotent: a second instance re-runs cleanly.
 await createTeamV2(async()=>p).personalReplies(A);checks++;
 console.log(JSON.stringify({ok:true,checks}));
}finally{await f.close();}
