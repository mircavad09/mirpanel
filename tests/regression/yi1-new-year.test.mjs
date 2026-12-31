// YI-1: the New Year letter goes once, only to customers who asked for e-mail updates, and only after the owner's word.
import test from 'node:test';import assert from 'node:assert/strict';import crypto from 'node:crypto';import fs from 'node:fs';
import pg from '../../mirpanel-admin/node_modules/pg/lib/index.js';
import {createPaymentSecurity} from '../../mirpanel-admin/payment-security.mjs';
import {proxyCommunity} from '../../functions/_owner-community.js';
import {createOrderMailTransport} from '../../mirpanel-admin/community/order-mail-transport.mjs';
import {verifyOrderMailWebhook} from '../../mirpanel-admin/community/order-mail-webhook.mjs';
import {handleMarketingUnsubscribe,marketingNotice,readMarketing,recipientHash,writeMarketing} from '../../mirpanel-admin/community/marketing-mail.mjs';
import {marketingEligibility} from '../../mirpanel-admin/community/marketing-preferences.mjs';
const mail=await import('../../mirpanel-admin/community/new-year-mail.mjs').catch(()=>null);
const port=Number(process.env.MIRPANEL_SHOP_TEST_PORT),user=process.env.MIRPANEL_SHOP_TEST_USER||'shop_test';
const security=createPaymentSecurity({encryptionKey:Buffer.alloc(32,1).toString('base64'),tokenSecret:Buffer.alloc(32,2).toString('base64')});
const APPROVED='a7906381ff255e4486d963728da62b2b377461926d75ef194e399b9a9f274ce8';
const S='mirpanel_community.',day=Date.parse('2026-12-31T18:00:00+04:00'),address=id=>id+'@numune-poct.az';

async function world(t,count=3){
 assert.ok(mail,'the New Year letter exists');
 const root=new pg.Pool({host:'127.0.0.1',port,user,database:'postgres'}),database='yi1_'+crypto.randomUUID().replaceAll('-','');
 await root.query('create database '+database);
 const pool=new pg.Pool({host:'127.0.0.1',port,user,database,max:4,options:'-c search_path=mirpanel_community,public'});
 t.after(async()=>{await pool.end();await root.query('drop database if exists '+database+' with (force)');await root.end();});
 await pool.query(`create schema mirpanel_community;
  create table ${S}"user"(id text primary key,name text,email text,"emailVerified" boolean);
  create table ${S}community_profiles(user_id text primary key,blocked boolean);
  create table ${S}verification(id text primary key,identifier text,value text,"expiresAt" timestamptz,"createdAt" timestamptz default now(),"updatedAt" timestamptz default now());
  create table ${S}team_accounts(id uuid,gmail text);create table ${S}team_notify_settings(account_id uuid,email text);
  create table ${S}owner_identity(user_id text,verified_email text);create table ${S}routing_sellers(user_id text,email text);
  create table ${S}user_seller_settings(user_id text,enabled boolean);create table ${S}community_order_owners(order_id uuid,user_id text);
  create table ${S}customer_order_mail(event_key text,order_id uuid,state text,reason text,next_at timestamptz default now(),created_at timestamptz default now());
  create table ${S}seller_mail(event_key text,state text,next_at timestamptz default now(),created_at timestamptz default now());
  insert into ${S}owner_identity values('owner','sahib@numune-poct.az')`);
 const consent=async(id,{email=address(id),verified=true,blocked=false,enabled=true}={})=>{
  await pool.query(`insert into ${S}"user" values($1,$1,$2,$3)`,[id,email,verified]);await pool.query(`insert into ${S}community_profiles values($1,$2)`,[id,blocked]);
  if(enabled!==null)await writeMarketing(pool,'marketing-consent:'+id,{enabled,recipientHash:recipientHash(security,email)});
 };
 for(let i=0;i<count;i++)await consent('c'+String(i).padStart(3,'0'));
 const x={pool,consent,sent:[],lines:[],clock:day,answer:null,beforeSend:null};
 x.make=()=>mail.createNewYearMail({pool,security,origin:'https://mirpanel.com',now:()=>x.clock,sleep:async ms=>{x.clock+=ms;await x.onSleep?.(ms);},log:line=>x.lines.push(line),
  transport:async(kind,message)=>{x.sent.push({to:message.user.email,at:x.clock,...message});await x.answer?.(message);return {id:crypto.randomUUID()};}});
 x.command=async(action,extra={},server=x.make())=>{await writeMarketing(pool,mail.commandId,{action,at:new Date(x.clock).toISOString(),...extra});x.sent.length=0;await server.wake();return JSON.parse(x.lines.at(-1));};
 x.event=async(to,reason)=>{const {rows}=await pool.query(`select value from ${S}verification where identifier='marketing-recipient'`);const r=rows.map(r=>JSON.parse(r.value)).find(r=>r.recipientHash===recipientHash(security,to));return marketingNotice(pool,{providerId:r.providerId,reason});};
 x.tested=async()=>{assert.equal((await x.command('test')).result,'TEST_ACCEPTED');assert.deepEqual(x.sent.map(m=>m.to),['sahib@numune-poct.az']);await x.event('sahib@numune-poct.az','RESEND_DELIVERED');x.clock+=60000;};
 return x;
}
const said={ownerSaid:'göndər'};

test('nothing goes without the hand-written command and the owner\'s word',async t=>{
 const x=await world(t),server=x.make();
 await server.wake();assert.equal(x.sent.length,0,'a started server sends nothing');
 assert.equal((await x.command('count')).recipients,3);assert.equal(x.sent.length,0);
 assert.equal((await x.command('send',said)).result,'TEST_LETTER_NOT_DELIVERED');assert.equal(x.sent.length,0);
 await x.tested();
 assert.equal((await x.command('send')).result,'OWNER_WORD_MISSING');assert.equal(x.sent.length,0);
 x.clock+=1000;await writeMarketing(x.pool,mail.commandId,{action:'send',at:new Date(x.clock-6*60000).toISOString(),...said});x.sent.length=0;await server.wake();
 assert.equal(x.sent.length,0,'an old command is not carried out after a restart');
});

test('only customers who agreed get it, once each, also when it is started again',async t=>{
 const x=await world(t);const {pool,consent}=x,id='11111111-1111-4111-8111-111111111111';
 await consent('unasked',{enabled:null});await consent('refused',{enabled:false});await consent('blocked',{blocked:true});await consent('unverified',{verified:false});
 await consent('returned');await pool.query(`insert into ${S}community_order_owners values($1,'returned')`,[id]);await pool.query(`insert into ${S}customer_order_mail values('payment:x',$1,'accepted','RESEND_BOUNCED')`,[id]);
 await consent('left');await writeMarketing(pool,'marketing-suppression:'+recipientHash(security,address('left')),{reason:'recipient_unsubscribed'});
 await consent('stopped');await writeMarketing(pool,'marketing-suppression:'+recipientHash(security,address('stopped')),{reason:'RESEND_BOUNCED'});
 await consent('staff');await pool.query(`insert into ${S}team_accounts values($1,$2)`,[id,address('staff').toUpperCase()]);
 await consent('seller');await pool.query(`insert into ${S}user_seller_settings values('seller',true)`);
 await consent('trial',{email:'test@example.com'});await consent('moved');await pool.query(`update ${S}"user" set email='yeni@numune-poct.az' where id='moved'`);
 const counted=await x.command('count');assert.equal(counted.recipients,3);
 assert.deepEqual(counted.out,{unsubscribed:2,blocked:1,not_verified:1,returned_before:2,staff:1,seller:1,test:1,address_changed:1});
 await x.tested();
 // One customer changes their mind after the list is read, before their letter.
 x.onSleep=async()=>{if(x.sent.length===1)await writeMarketing(pool,'marketing-consent:c002',{enabled:false,recipientHash:recipientHash(security,address('c002'))});};
 assert.equal((await x.command('send',said)).result,'ALL_SENT');
 assert.deepEqual(x.sent.map(m=>m.to),[address('c000'),address('c001')]);
 assert.ok(x.sent[1].at-x.sent[0].at>=1000,'at most one a second');
 assert.equal(new Set(x.sent.map(m=>m.idempotencyKey)).size,2);
 x.clock+=60000;assert.equal((await x.command('send',said,x.make())).result,'ALL_SENT');assert.equal(x.sent.length,0,'a second start sends nothing again');
});

test('an unknown result is counted and never repeated; a refused letter may go later',async t=>{
 const x=await world(t);await x.tested();
 x.answer=m=>{if(m.user.email===address('c000'))throw Object.assign(Error('x'),{deliveryDisposition:'uncertain',deliveryCode:'SEND_RESULT_UNKNOWN'});if(m.user.email===address('c001'))throw Object.assign(Error('x'),{deliveryDisposition:'retry',deliveryCode:'SEND_RATE_LIMITED',retryAfterMs:1});};
 const first=await x.command('send',said);assert.equal(first.result,'PROVIDER_LIMIT');assert.equal(first.uncertain,1);assert.equal(first.waiting,1);
 x.answer=null;x.clock+=60000;const second=await x.command('send',said);
 assert.deepEqual(x.sent.map(m=>m.to),[address('c001'),address('c002')]);assert.equal(second.uncertain,1);assert.equal(second.accepted,2);
});

test('50 letters, then a five-minute look; returned letters or a complaint stop it',async t=>{
 const x=await world(t,53);await x.tested();
 const first=await x.command('send',said);assert.equal(first.result,'FIRST_LETTERS_SENT');assert.equal(x.sent.length,50);
 assert.equal((await x.command('send',said)).result,'CHECK_FIRST_LETTERS');
 assert.equal((await x.command('continue',{...said,complaints:0})).result,'WAIT_FIVE_MINUTES');
 x.clock+=5*60000;assert.equal((await x.command('continue',{...said,complaints:1})).result,'CHECK_FIRST_LETTERS');
 await x.event(address('c000'),'RESEND_COMPLAINED');assert.equal((await x.command('continue',{...said,complaints:0})).result,'STOPPED_RETURNED');assert.equal(x.sent.length,0);
 assert.equal((await marketingEligibility(x.pool,security,'c000')).subscribed,false,'a complaint takes the customer off the list');
 await x.event(address('c000'),'RESEND_DELIVERED');
 await x.event(address('c001'),'RESEND_BOUNCED');await x.event(address('c002'),'RESEND_BOUNCED');assert.equal((await x.command('continue',{...said,complaints:0})).result,'STOPPED_RETURNED');
 await x.event(address('c002'),'RESEND_DELIVERED');assert.equal((await x.command('continue',{...said,complaints:0})).result,'ALL_SENT');assert.equal(x.sent.length,3);
});

test('order letters and codes go first; nights and the time after 2 January are quiet',async t=>{
 const x=await world(t,2);await x.tested();
 await x.pool.query(`insert into ${S}customer_order_mail(event_key,state) values('payment:now','queued')`);
 await x.pool.query(`insert into ${S}customer_order_mail(event_key,state,created_at) values('delivery:old','queued',now()-interval '2 days')`);
 let waits=0;x.onSleep=async ms=>{if(ms===2000&&++waits===3)await x.pool.query(`update ${S}customer_order_mail set state='accepted' where event_key='payment:now'`);if(waits<3)assert.equal(x.sent.length,0);};
 assert.equal((await x.command('send',said)).result,'ALL_SENT');assert.equal(waits,3);assert.equal(x.sent.length,2);x.onSleep=null;
 await x.consent('late');for(const moment of ['2026-12-31T23:00:00+04:00','2027-01-01T08:59:00+04:00','2027-01-02T22:00:00+04:00']){x.clock=Date.parse(moment);assert.equal((await x.command('send',said)).result,'OUT_OF_HOURS',moment);assert.equal(x.sent.length,0);}
});

test('the letter is the approved one, with its own way out that works on mirpanel.com',async t=>{
 const x=await world(t,1);await x.tested();await x.command('send',said);const m=x.sent[0];
 const url=/<(.+)>/.exec(m.headers['List-Unsubscribe'])[1];assert.ok(url.startsWith('https://mirpanel.com/api/community/marketing/unsubscribe?t='));
 assert.equal(m.headers['List-Unsubscribe-Post'],'List-Unsubscribe=One-Click');assert.equal(m.subject,'Yeni iliniz mübarək!');
 const source=fs.readFileSync(new URL('../../mirpanel-admin/community/new-year-letter.html',import.meta.url),'utf8').trim();
 assert.equal(crypto.createHash('sha256').update(source).digest('hex'),APPROVED);
 assert.equal(m.htmlBody.replace(url,'{{UNSUBSCRIBE_URL}}'),source);assert.ok(m.textBody.includes(url)&&m.textBody.includes('Hörmətlə, MirPanel komandası'));
 assert.doesNotMatch(m.htmlBody+m.textBody,/\p{Extended_Pictographic}|₼|AZN/u);assert.ok(fs.statSync(new URL('../../assets/yeni-il-2027.jpg',import.meta.url)).size>50000);
 let body;await createOrderMailTransport({ORDER_MAIL_PROVIDER:'resend',ORDER_MAIL_FROM:'support@mirpanel.com',ORDER_MAIL_RESEND_API_KEY:'x'},null,{fetcher:async(_,o)=>{body=JSON.parse(o.body);return Response.json({id:'a'});}})('order',m);
 assert.deepEqual(body.to,[address('c000')]);assert.deepEqual(body.headers,m.headers);assert.equal(body.from,'MirPanel <support@mirpanel.com>');
 // Through the public site: the page opens, and the mail program's own button works without a sign-in.
 const real=globalThis.fetch;t.after(()=>{globalThis.fetch=real;});
 globalThis.fetch=async(target,o)=>{let status,text;const head=new Headers();await handleMarketingUnsubscribe(x.pool,{method:o.method},{setHeader:(k,v)=>head.set(k,v),writeHead:(s,h)=>{status=s;for(const k in h||{})head.set(k,h[k]);},end:b=>{text=b;}},new URL(target));return new Response(text,{status,headers:head});};
 const page=await proxyCommunity({request:new Request(url)});assert.equal(page.status,200);assert.match(await page.text(),/Abunəlikdən çıx/);
 assert.equal((await marketingEligibility(x.pool,security,'c000')).subscribed,true,'opening the page changes nothing');
 assert.equal((await proxyCommunity({request:new Request(url,{method:'POST',body:'List-Unsubscribe=One-Click'})})).status,200);
 assert.equal((await marketingEligibility(x.pool,security,'c000')).subscribed,false);
 assert.equal((await proxyCommunity({request:new Request(url+'x')})).status,404);
});

test('a spam complaint is understood',()=>{
 const secret='whsec_'+Buffer.alloc(24,3).toString('base64'),raw=Buffer.from(JSON.stringify({type:'email.complained',data:{email_id:'11111111-1111-4111-8111-111111111111',subject:'Yeni iliniz mübarək!'}})),at=String(Math.floor(Date.now()/1000));
 const sign='v1,'+crypto.createHmac('sha256',Buffer.alloc(24,3)).update(`msg_1.${at}.`).update(raw).digest('base64');
 assert.deepEqual(verifyOrderMailWebhook(raw,{'svix-id':'msg_1','svix-timestamp':at,'svix-signature':sign},secret),{providerId:'11111111-1111-4111-8111-111111111111',reason:'RESEND_COMPLAINED',marketing:true});
});
