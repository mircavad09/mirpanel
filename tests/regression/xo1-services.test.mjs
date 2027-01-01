// XO-1 (AGENTS 179): "Xidmət ödənişləri". The real server on a throwaway database; the domain registry and the phone
// gateway are local stand-ins, so nothing leaves this computer. Every address, receipt and date is invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createECDH,createHash,createHmac,randomBytes,randomUUID} from 'node:crypto';
import {mkdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {openProfile} from './pf1-site.mjs';
import {createAdminPush} from '../../mirpanel-admin/admin-push.mjs';
import {createServicePayments,ensureServicePayments,nextDue,readReceipt,readDomainDate,bakuDate,dayName,pushText,SERVICES} from '../../mirpanel-admin/service-payments.mjs';

const S='mirpanel_community.',shots=process.env.MIRPANEL_XO1_SHOTS;
const record=(date,extra={})=>({ldhName:'MIRPANEL.COM',status:['client transfer prohibited'],events:[{eventAction:'registration',eventDate:'2025-02-15T20:42:27Z'},{eventAction:'expiration',eventDate:date}],...extra});

test('the next date: the payment day stays, late and extra receipts do not move it',()=>{
 for(const [service,anchor,date,next] of [
  ['render',1,'2027-02-01','2027-03-01'],['render',1,'2027-02-04','2027-03-01'],['render',1,'2027-12-01','2028-01-01'],
  ['resend',25,'2027-01-25','2027-02-25'],['resend',25,'2027-01-29','2027-02-25'],['resend',25,'2027-01-23','2027-02-25'],['resend',25,'2027-02-10','2027-02-25'],
  ['supabase',31,'2027-01-31','2027-02-28'],['supabase',31,'2027-02-28','2027-03-31'],['supabase',31,'2027-03-03','2027-03-31'],['supabase',31,'2028-01-31','2028-02-29'],['supabase',30,'2027-01-30','2027-02-28'],['supabase',19,'2027-12-19','2028-01-19'],
  // Cloudflare bills every 30 days: a receipt some days before the kept day still pays that day.
  ['cloudflare',27,'2027-04-22','2027-05-27'],
 ])assert.equal(nextDue(service,anchor,date),next,[service,anchor,date].join(' '));
 assert.equal(bakuDate('2027-01-31T20:30:00Z'),'2027-02-01','a day begins at midnight in Baku');
 assert.deepEqual(pushText('render','2027-02-01',1),{title:'Render: 1 gün qalıb',body:'Ödəniş günü 1 fevraldır. Basın, yeniləyin.'});
 assert.deepEqual(['2027-03-01','2027-06-05','2027-10-09','2027-04-02'].map(d=>pushText('resend',d,2).body.split('.')[0]),['Ödəniş günü 1 martdır','Ödəniş günü 5 iyundur','Ödəniş günü 9 oktyabrdır','Ödəniş günü 2 apreldir']);
});

test('only a paid receipt of a known company is recognised',()=>{
 for(const [from,subject,service] of [
  ['invoice+statements@stripe.com','Your receipt from Render #2034-5678','render'],['invoice+statements@stripe.com','Your receipt from Render Services, Inc. #2034-5678','render'],['billing@render.com','Payment received','render'],
  ['invoice+statements+acct_x@stripe.com','Your receipt from Supabase Pte. Ltd. #1111-2222','supabase'],['billing@supabase.com','Your Supabase receipt [#1111-2222]','supabase'],
  ['invoice+statements@stripe.com','Your receipt from Resend #3333-4444','resend'],['invoice+statements@stripe.com','Your receipt from Plus Five Five, Inc. #3333-4444','resend'],
  ['noreply@notify.cloudflare.com','Your Cloudflare Purchase Confirmation','cloudflare'],['Cloudflare <receipts@stripe.com>','Your receipt #5555-6666','cloudflare'],
  ['billing@supabase.com','Your invoice 77 has been paid','supabase'],
  // Not paid, not a receipt, or not ours.
  ['invoice+statements@stripe.com','Your payment to Render was unsuccessful',null],['billing@render.com','Payment failed for your workspace',null],['billing@render.com','Action required: payment confirmation needed',null],
  ['billing@supabase.com','Your upcoming invoice',null],['billing@supabase.com','Your invoice is available',null],['billing@supabase.com','Payment receipt is not available: payment declined',null],['noreply@notify.cloudflare.com','Your Cloudflare invoice is ready',null],['noreply@notify.cloudflare.com','We couldn’t process your payment',null],
  ['noreply@notify.cloudflare.com','Your invoice is past due',null],['billing@render.com','Your payment will be processed soon',null],['billing@resend.com','Your payment has been refunded',null],
  ['news@resend.com','Design a better payment receipt with React Email',null],['news@resend.com','How to send your first receipt',null],['news@resend.com','Introducing receipt templates',null],['news@render.com','New: thank you for your payment pages',null],
  ['invoice+statements@stripe.com','Your receipt from Numune Shop #1',null],['invoice+statements@stripe.com','Your receipt #1',null],['invoice+statements@stripe.com','Please resend your receipt from Numune Shop #1',null],
  ['billing@render.com.example.com','Your receipt from Render #1',null],['billing@notrender.com','Your receipt from Render #1',null],['numune@example.com','Your receipt from Render #1',null],['','',null],
 ])assert.equal(readReceipt(from,subject),service,from+' | '+subject);
});

test('the payment pages are fixed https addresses',()=>{
 assert.deepEqual(Object.fromEntries(Object.entries(SERVICES).map(([k,v])=>[k,new URL(v.url).protocol+new URL(v.url).hostname])),
  {render:'https:dashboard.render.com',supabase:'https:supabase.com',resend:'https:resend.com',cloudflare:'https:dash.cloudflare.com',domain:'https:www.spaceship.com'});
});

test('XO-1 on the real server',{timeout:120000},async t=>{
 let registry=()=>[200,record('2027-02-15T10:00:00Z')],asked=0;
 const rdap=createServer((req,res)=>{asked++;const [status,body]=registry();res.writeHead(status,{'Content-Type':'application/rdap+json'});res.end(JSON.stringify(body));});
 await new Promise(r=>rdap.listen(0,'127.0.0.1',r));
 const rdapUrl='http://127.0.0.1:'+rdap.address().port+'/',fetcher=(url,o)=>{assert.equal(url,'https://rdap.verisign.com/com/v1/domain/mirpanel.com');return fetch(rdapUrl,o);};
 const secret='whsec_'+randomBytes(24).toString('base64');
 const env={ORDER_MAIL_PROVIDER:'resend',ORDER_MAIL_FROM:'orders@mirpanel.com',ORDER_MAIL_RESEND_API_KEY:'synthetic',ORDER_MAIL_RESEND_WEBHOOK_SECRET:secret},before=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));
 Object.assign(process.env,env);let site;
 try{site=await openProfile();}finally{for(const [k,v] of Object.entries(before))if(v===undefined)delete process.env[k];else process.env[k]=v;}
 const {h,pool,browser}=site;if(shots)await mkdir(shots,{recursive:true});
 try{
  await ensureServicePayments(pool);
  const one=async(sql,args)=>(await pool.query(sql,args)).rows[0];
  const row=id=>one(`select due_on::text due,anchor_day anchor,receipt_at is not null paid from ${S}service_payments where id=$1`,[id]);
  const set=(id,due,{anchor=null,receipt=null}={})=>pool.query(`update ${S}service_payments set due_on=$2,anchor_day=$3,receipt_at=$4 where id=$1`,[id,due,anchor,receipt]);
  const sign=async(login,data)=>{
   const r=await fetch(h.base+login,{method:'POST',headers:{origin:h.base,'content-type':'application/json'},body:JSON.stringify(data)});assert.equal(r.status,200,login);
   const cookie=r.headers.getSetCookie().map(x=>x.split(';')[0]).join('; '),team=login!=='/api/login',root=team?'/api/team/panel/':'/api/',csrf=(await(await fetch(h.base+root+'session',{headers:{cookie}})).json()).csrfToken;
   return async(body,path=root+'admin/service-payments')=>{const a=await fetch(h.base+path,{method:body?'POST':'GET',headers:{cookie,origin:h.base,'x-csrf-token':csrf,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});return {status:a.status,data:await a.json().catch(()=>null)};};
  };
  const [owner,staff,seller]=await Promise.all([sign('/api/login',h.ownerLogin),sign('/api/team/login',{login:'qa.staff',password:'Synthetic-staff-1'}),sign('/api/team/login',{login:'qa.seller.a',password:'Synthetic-seller-1'})]);
  const {address}=await one(`select address from ${S}service_payment_setup`),inbox=address+'@numune.resend.app';
  const post=async(body,{key=secret,id='msg_1'}={})=>{const raw=JSON.stringify(body),at=String(Math.floor(Date.now()/1000)),sig='v1,'+createHmac('sha256',Buffer.from(key.slice(6),'base64')).update(id+'.'+at+'.').update(raw).digest('base64');
   return (await fetch(h.base+'/api/community/order-mail-webhook',{method:'POST',headers:{'content-type':'application/json','svix-id':id,'svix-timestamp':at,'svix-signature':sig},body:raw})).status;};
  const mail=(from,subject,at,{to=[inbox],id=randomUUID(),...more}={})=>({type:'email.received',created_at:at,data:{email_id:id,created_at:at,from,to,cc:[],bcc:[],subject,attachments:[],...more}});
  const stripe='invoice+statements@stripe.com';

  await t.test('a) only the owner: staff and sellers get 403, a guest 401',async()=>{
   for(const who of [staff,seller])for(const body of [undefined,{domain:'numune.resend.app'}])assert.equal((await who(body)).status,403);
   assert([401,403].includes((await staff(undefined,'/api/admin/service-payments')).status));assert.equal((await fetch(h.base+'/api/admin/service-payments')).status,401);
   const {status,data}=await owner();assert.equal(status,200);assert.equal(data.setup.address,null);
   const by=Object.fromEntries(data.services.map(x=>[x.id,x]));
   assert.equal(by.render.due,'2027-02-01');assert.equal(by.resend.due,'2027-01-25');for(const id of ['supabase','cloudflare'])assert.deepEqual([by[id].due,by[id].state],[null,'waiting'],'no invented date');
   for(const id of ['render','resend'])assert.notEqual(by[id].state,'paid','no receipt yet');
   assert(!JSON.stringify(data).includes(address),'the address is shown only together with its domain');
  });

  await t.test('j) a wrong signature, an unknown address and a broken event change nothing',async()=>{
   const count=()=>one(`select count(*)::int n from ${S}service_payment_mails`);
   assert.equal(await post(mail(stripe,'Your receipt from Render #1','2027-02-01T08:00:00Z'),{key:'whsec_'+randomBytes(24).toString('base64')}),401);
   assert.equal(await post(mail(stripe,'Your receipt from Render #1','2027-02-01T08:00:00Z',{to:['info@numune.resend.app']})),200,'refused silently');
   assert.equal(await post({type:'email.received',data:{email_id:'x',to:[inbox]}}),400);
   assert.equal((await count()).n,0);assert.deepEqual(await row('render'),{due:'2027-02-01',anchor:1,paid:false});
  });

  await t.test('d) each receipt moves its own row; e) an unpaid letter moves nothing; f) a repeated and an old receipt do no harm',async()=>{
   const all=async()=>Object.fromEntries(await Promise.all(Object.keys(SERVICES).map(async id=>[id,await row(id)])));
   for(const [id,from,subject,at,due,more] of [
    ['render',stripe,'Your receipt from Render #2034-5678','2027-02-01T08:00:00Z','2027-03-01'],
    ['supabase',stripe,'Your receipt from Supabase Pte. Ltd. #1111-2222','2027-01-19T08:00:00Z','2027-02-19'],
    // Gmail keeps the first "To"; the address of the site is then only in the delivery trace.
    ['resend',stripe,'Your receipt from Resend #3333-4444','2027-01-27T08:00:00Z','2027-02-25',{to:['numune@example.com'],received_for:[inbox]}],
    ['cloudflare','noreply@notify.cloudflare.com','Your Cloudflare Purchase Confirmation','2027-01-27T08:00:00Z','2027-02-27']]){
    const was=await all(),event=mail(from,subject,at,more);assert.equal(await post(event),200);const now=await all();
    assert.equal(now[id].due,due,id);assert.equal(now[id].paid,true);for(const other of Object.keys(SERVICES))if(other!==id)assert.deepEqual(now[other],was[other],other);
    assert.deepEqual(await Promise.all([post(event),post(event)]),[200,200]);assert.deepEqual(await all(),now,'the same event again');
    assert.equal(await post(mail(from,subject,'2026-11-20T08:00:00Z',more)),200);assert.deepEqual(await all(),now,'an older receipt');
    for(const bad of ['Your payment to '+SERVICES[id].name+' was unsuccessful','Action required: update your payment method for '+SERVICES[id].name,'Your upcoming invoice from '+SERVICES[id].name])assert.equal(await post(mail(from,bad,'2027-03-02T08:00:00Z',more)),200);
    assert.deepEqual(await all(),now,'not a payment');
   }
   await post(mail(stripe,'Your receipt from Resend #9','2027-02-10T08:00:00Z'));assert.equal((await row('resend')).due,'2027-02-25','an extra receipt in the middle');
   await post(mail(stripe,'Your receipt from Resend #10','2027-03-01T08:00:00Z'));assert.deepEqual(await row('resend'),{due:'2027-03-25',anchor:25,paid:true},'four days late');
   const {data}=await owner();assert.equal(data.unknown.count,12);assert.equal(data.unknown.items[0].from.includes('@'),false);
   assert(!/unsuccessful|stripe\.com|Action required/.test(h.logs.join('')),'letters are not in the log');
   assert.equal((await one(`select count(*)::int n from ${S}service_payment_mails where kind='receipt' and subject is not null`)).n,0);
  });

  await t.test('g) 31 January, February and a late payment',async()=>{
   await set('supabase',null);
   for(const [at,due] of [['2027-01-31T08:00:00Z','2027-02-28'],['2027-02-28T08:00:00Z','2027-03-31'],['2027-04-02T08:00:00Z','2027-04-30'],['2027-04-30T08:00:00Z','2027-05-31']]){await post(mail('billing@supabase.com','Your Supabase receipt [#1]',at));assert.equal((await row('supabase')).due,due,at);}
   assert.equal((await row('supabase')).anchor,31);
  });

  await t.test('k) the events of sent letters work as before',async()=>{
   const id=randomUUID(),order=(await one('select id from public.payment_orders limit 1')).id;
   await pool.query(`insert into ${S}customer_order_mail(event_key,order_id,state,provider_id,accepted_at) values($1,$2,'accepted',$3,now())`,['xo1:'+id,order,id]);
   assert.equal(await post({type:'email.delivered',data:{email_id:id,subject:'Sifarişiniz təsdiqləndi',to:['numune@example.com']}}),200);
   assert.equal((await one(`select reason from ${S}customer_order_mail where provider_id=$1`,[id])).reason,'RESEND_DELIVERED');
   assert.equal(await post({type:'email.opened',data:{}}),200,'an event nobody listens to');
   assert.equal(await post({type:'email.delivered',data:{email_id:'x'}}),400);
  });

  await t.test('h) the domain date comes from the registry; without an answer the last one stays',async()=>{
   // This test server runs without background work, so the same module is run here; that the live one starts it is read from its list.
   assert.match(await readFile(new URL('../../mirpanel-admin/server.mjs',import.meta.url),'utf8'),/worker\('service-payments',\(\)=>servicePayments\.start\(\),\(\)=>servicePayments\.stop\(\)\)/);
   let clock=Date.parse('2027-02-14T09:00:00Z');const service=createServicePayments({pool:async()=>pool,fetcher,now:()=>clock}),look=async()=>(await service.view()).services.find(x=>x.id==='domain');
   const ask=async()=>{await pool.query(`update ${S}service_payments set checked_at='2027-01-01' where id='domain'`);await service.tick();};
   assert.equal((await row('domain')).due,null);await service.tick();assert.equal((await row('domain')).due,'2027-02-15');assert.equal(asked,1);
   assert.deepEqual((({state,days,url})=>({state,days,url}))(await look()),{state:'due',days:1,url:SERVICES.domain.url});
   for(const broken of [[503,{}],[200,{}],[200,record('soon')],[200,record('2029-01-01T00:00:00Z',{ldhName:'OTHER.COM'})]]){registry=()=>broken;await ask();assert.equal((await row('domain')).due,'2027-02-15');}
   await assert.rejects(readDomainDate(async()=>{throw Error('offline');}));
   registry=()=>[200,record('2028-02-15T10:00:00Z')];await ask();assert.deepEqual((({state,date})=>({state,date}))(await look()),{state:'paid',date:'15 fevral'});
   const n=asked;await service.tick();assert.equal(asked,n,'once a day');
   // The registry adds a year by itself after the last day: nobody has paid, so the row does not become green.
   clock=Date.parse('2028-02-16T09:00:00Z');registry=()=>[200,record('2029-02-15T10:00:00Z',{status:['auto renew period']})];await ask();assert.equal((await look()).state,'due');assert.equal((await look()).days,-1);
   registry=()=>[200,record('2029-02-15T10:00:00Z')];await ask();assert.equal((await look()).state,'paid');
  });

  await t.test('i) two days and one day before: one notice, only to the owner’s devices, also after a restart',async()=>{
   await pool.query(await readFile(new URL('../../supabase/migrations/202611100003_admin_topup_push.sql',import.meta.url),'utf8'));
   const sent=[];let answer=()=>({});
   const ecdh=createECDH('prime256v1');ecdh.generateKeys();const keys={p256dh:ecdh.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')},binding='a'.repeat(64);
   const make=()=>createAdminPush({pool:async()=>pool,security:h.security,binding,send:async(s,payload)=>{const wait=answer(s);if(wait instanceof Error)throw wait;sent.push({...JSON.parse(payload),to:s.endpoint.split('/').at(-1)});}});
   const register=async(name,ownerId,team=null)=>{let status;await make().handle({request:{method:'POST'},response:{},scope:{hash:createHash('sha256').update(name).digest('hex'),binding},owner:ownerId,team,json:(_,s)=>{status=s;},body:async()=>({action:'register',subscription:{endpoint:'https://fcm.googleapis.com/fcm/send/'+name,keys}})});assert.equal(status,200);};
   const me=(await one(`select user_id from ${S}owner_identity where id`)).user_id,member=await one(`select id,version from ${S}team_members where role='staff' limit 1`).catch(()=>null);
   await pool.query(`update ${S}"user" set "emailVerified"=true where id=$1`,[me]);
   let clock;const start=()=>createServicePayments({pool:async()=>pool,fetcher,push:make(),now:()=>clock}),at=async value=>{clock=Date.parse(value);await start().tick();};
   await pool.query(`update ${S}service_payments set due_on=null,receipt_at=null`);await pool.query(`update ${S}service_payments set checked_at='2030-01-01' where id='domain'`);
   await set('render','2027-02-01',{anchor:1});await set('resend','2027-02-25',{anchor:25});
   await at('2027-01-30T09:00:00Z');assert.equal((await one(`select count(*)::int n from ${S}service_payment_pushes`)).n,0,'no device yet: nothing is used up');
   await register('owner-phone',me);await register('staff-phone',me,{id:member?.id||randomUUID(),version:member?.version??1,role:'staff'});
   await at('2027-01-29T12:00:00Z');await at('2027-01-30T05:59:00Z');assert.equal(sent.length,0,'not before 10:00');
   await at('2027-01-30T06:00:00Z');assert.deepEqual(sent.map(({title,body,kind,to})=>({title,body,kind,to})),[{title:'Render: 2 gün qalıb',body:'Ödəniş günü 1 fevraldır. Basın, yeniləyin.',kind:'service',to:'owner-phone'}]);
   await at('2027-01-30T07:00:00Z');clock=Date.parse('2027-01-30T08:00:00Z');await Promise.all([start().tick(),start().tick()]);assert.equal(sent.length,1,'restart and a second server');
   await at('2027-01-31T06:30:00Z');assert.equal(sent.at(-1).title,'Render: 1 gün qalıb');assert.equal(sent.length,2);await at('2027-01-31T15:00:00Z');await at('2027-02-01T08:00:00Z');await at('2027-02-02T08:00:00Z');assert.equal(sent.length,2);
   // Paid in between: nothing is sent for the old date.
   await at('2027-02-23T08:00:00Z');assert.equal(sent.at(-1).title,'Resend: 2 gün qalıb');await post(mail(stripe,'Your receipt from Resend #11','2027-02-23T09:00:00Z'));await at('2027-02-24T08:00:00Z');assert.equal(sent.length,3);
   // A sure temporary refusal is tried again at the next check, an unknown result never.
   await set('resend','2027-03-25',{anchor:25});await set('render','2027-04-20',{anchor:1});
   answer=()=>Object.assign(Error('busy'),{statusCode:503});await at('2027-03-23T07:00:00Z');answer=()=>({});await at('2027-03-23T08:00:00Z');assert.equal(sent.length,4);
   answer=()=>Error('cut');await at('2027-03-24T07:00:00Z');answer=()=>({});await at('2027-03-24T08:00:00Z');assert.equal(sent.length,4);
   await pool.query(`delete from ${S}admin_push_devices`);
   // The phone: the notice is shown and opens this page.
   const handlers={},shown=[],opened=[],{runInNewContext}=await import('node:vm');
   runInNewContext(await readFile(new URL('../../mirpanel-admin/public/admin-push-worker.js',import.meta.url),'utf8'),{URL,AbortSignal,fetch,self:{location:{origin:'https://panel.invalid'},skipWaiting(){},addEventListener:(type,fn)=>{handlers[type]=fn;},registration:{showNotification:async(title,o)=>shown.push({title,...o})},clients:{matchAll:async()=>[],openWindow:async url=>opened.push(url)}}});
   const fire=async(type,event)=>{let work;handlers[type]({...event,waitUntil:p=>{work=p;}});await work;};
   await fire('push',{data:{json:()=>sent[0]}});assert.equal(shown[0].title,'Render: 2 gün qalıb');await fire('notificationclick',{notification:{data:shown[0].data,close(){}}});assert.deepEqual(opened,['https://panel.invalid/admin.html#xidmet-odenisleri']);
  });

  await t.test('b, c, l) the page: menu, yellow row, setup, phone',async()=>{
   const day=n=>bakuDate(Date.now()+n*86400000),paid='2026-12-20T08:00:00Z';
   await pool.query(`delete from ${S}service_payment_mails`);
   await set('render',day(1),{anchor:1});await set('domain',day(15));await set('supabase',day(19),{anchor:19,receipt:paid});await set('resend',day(25),{anchor:25,receipt:paid});await set('cloudflare',null);
   const panel=async width=>{const c=await browser.newContext({viewport:{width,height:844},locale:'az-AZ',timezoneId:'Asia/Baku',reducedMotion:'reduce',...(width<700?{isMobile:true,hasTouch:true}:{})}),p=await c.newPage();p.setDefaultTimeout(15000);
    assert.equal((await p.request.post(h.base+'/api/login',{headers:{origin:h.base},data:h.ownerLogin})).status(),200);await p.goto(h.base+'/admin.html#xidmet-odenisleri',{waitUntil:'domcontentloaded'});await p.locator('.xo-row').first().waitFor();return p;};
   const shot=async(p,name)=>{if(shots)await p.screenshot({path:join(shots,name+'.png')});};
   const fits=p=>p.evaluate(()=>{const seen=n=>n.getClientRects().length>0,bad=[];
    for(const row of document.querySelectorAll('.xo-row')){const parts=[...row.querySelectorAll('.xo-icon,.xo-name b,.xo-name small,.xo-date b,.xo-date small,.xo-state>*')].filter(seen).map(n=>[n.className||n.tagName,n.getBoundingClientRect()]),r=row.getBoundingClientRect();
     for(const [i,[a,x]] of parts.entries()){if(x.left<r.left-1||x.right>r.right+1)bad.push(a+' outside');for(const [b,y] of parts.slice(i+1))if(x.left<y.right-1&&y.left<x.right-1&&x.top<y.bottom-1&&y.top<x.bottom-1)bad.push(a+' × '+b);}}
    return {bad,page:document.documentElement.scrollWidth-innerWidth,emoji:/\p{Extended_Pictographic}/u.test(document.querySelector('.xo-page').innerText)};});
   const good={bad:[],page:0,emoji:false},wide=await panel(1280),phone=await panel(390);
   const menu=await wide.locator('#adminSidebar [data-primary-navigation] .navBtn').allInnerTexts(),at=menu.findIndex(x=>x.trim()==='Məlumat və təlimat');assert(at>0);assert.equal(menu[at+1].trim(),'Xidmət ödənişləri');
   const button=wide.locator('.navBtn[data-view="servicePayments"]');assert.equal(await button.getAttribute('data-pending-count'),'1');assert.equal(await button.evaluate(n=>getComputedStyle(n,'::after').content),'"1"');
   for(const p of [wide,phone]){
    assert.deepEqual(await p.locator('.xo-row').evaluateAll(list=>list.map(n=>n.dataset.service)),['render','domain','supabase','resend','cloudflare'],'the nearest first');
    const due=p.locator('.xo-row.is-due');assert.equal(await due.count(),1);assert.equal(await due.locator('.xo-date b').innerText(),'1 gün qalıb');assert.equal(await due.locator('.xo-date small').innerText(),dayName(day(1)));
    const link=p.getByRole('link',{name:'Ödənişə keç'});assert.equal(await link.getAttribute('href'),'https://dashboard.render.com/billing');assert.equal(await link.getAttribute('target'),'_blank');
    assert.match(await p.locator('[data-service=supabase]').innerText(),/19 gün qalıb[\s\S]*Ödənilib/);const cloud=await p.locator('[data-service=cloudflare]').innerText();assert.match(cloud,/Qəbz gözlənilir/);assert.doesNotMatch(cloud,/Ödənilib/);
    assert.equal(await p.getByRole('button',{name:/Ödədim|Tarixi yaz|Əlavə et/}).filter({visible:true}).count(),0);assert.deepEqual(await fits(p),good);
   }
   await shot(wide,'1-gun-1280');await shot(phone,'1-gun-390');
   // Pressing the button opens the company's page and changes nothing here.
   await wide.context().route('https://**',r=>r.fulfill({contentType:'text/html',body:'synthetic'}));const was=await row('render');
   const [opened]=await Promise.all([wide.context().waitForEvent('page'),wide.getByRole('link',{name:'Ödənişə keç'}).click()]);await opened.waitForURL('https://dashboard.render.com/billing');await opened.close();
   assert.deepEqual(await row('render'),was);assert.equal((await owner()).data.services.find(x=>x.id==='render').state,'due');
   await set('render',day(-2),{anchor:1,receipt:paid});await wide.reload({waitUntil:'domcontentloaded'});await wide.getByText('Vaxtı keçib',{exact:true}).waitFor();assert.equal(await wide.getByRole('link',{name:'Ödənişə keç'}).count(),1);
   // Setup: the domain once, then the whole address; Gmail's code for one hour.
   await wide.getByText('Qurulum',{exact:true}).click();await wide.getByLabel('Resend-dəki qəbul domeni').fill('numune.example.com');await wide.getByRole('button',{name:'Yadda saxla'}).filter({visible:true}).click();await wide.getByText(/resend\.app ilə bitməlidir/).waitFor();
   await wide.getByLabel('Resend-dəki qəbul domeni').fill('Numune.resend.app');await wide.getByRole('button',{name:'Yadda saxla'}).filter({visible:true}).click();await wide.locator('.xo-address code').waitFor();assert.equal(await wide.locator('.xo-address code').innerText(),inbox);
   await wide.context().grantPermissions(['clipboard-read','clipboard-write']);await wide.getByRole('button',{name:'Kopyala',exact:true}).click();await wide.getByText('Kopyalandı').waitFor();assert.equal(await wide.evaluate(()=>navigator.clipboard.readText()),inbox);
   const google='forwarding-noreply@google.com',today=new Date().toISOString();
   await post(mail(google,'Gmail Forwarding Confirmation - Receive Mail from numune@example.com',today));assert.deepEqual((({code})=>code)((await owner()).data.setup.gmail),null);
   await phone.reload({waitUntil:'domcontentloaded'});await phone.getByText('Qurulum',{exact:true}).click();await phone.getByText(/təsdiq linkinə basın/).waitFor();
   await post(mail(google,'(#123456789) Gmail Forwarding Confirmation - Receive Mail from numune@example.com',today));await post(mail('news@example.com','Sintetik <b>elan</b>',today));
   assert.equal((await one(`select count(*)::int n from ${S}service_payment_mails where subject like '%numune@example.com%'`)).n,0,'the address in Gmail’s subject is not kept');
   // The receipt arrives: the row is green by itself and the number leaves the menu.
   await set('render',day(1),{anchor:1});await post(mail(stripe,'Your receipt from Render #12',day(1)+'T08:00:00Z'));
   for(const [p,width] of [[wide,1280],[phone,390]]){await p.reload({waitUntil:'domcontentloaded'});await p.locator('[data-service=render]').waitFor();assert.match(await p.locator('[data-service=render]').innerText(),/Ödənilib/);assert.equal(await p.locator('.navBtn[data-view="servicePayments"]').getAttribute('data-pending-count'),null);assert.deepEqual(await fits(p),good);await shot(p,'odenisden-sonra-'+width);
    await p.getByText('Qurulum',{exact:true}).click();assert.equal(await p.locator('.xo-gmail b').innerText(),'123456789');await p.getByText('Tanınmayan məktub: 1',{exact:true}).click();await p.getByText('Sintetik <b>elan</b>',{exact:true}).waitFor();assert.deepEqual(await fits(p),good);await p.locator('.xo-fold').last().scrollIntoViewIfNeeded();await shot(p,'qurulum-'+width);}
   await pool.query(`update ${S}service_payment_mails set stored_at=now()-interval '61 minutes' where kind='gmail'`);assert.equal((await owner()).data.setup.gmail,null,'one hour only');
   await Promise.all([wide,phone].map(p=>p.context().close()));
  });
 }finally{await site.close();rdap.closeAllConnections();rdap.close();}
});
