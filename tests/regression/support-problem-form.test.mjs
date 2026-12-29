import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const staff=readFileSync(new URL('../../mirpanel-admin/community/public/private-support-staff.js',import.meta.url),'utf8');
test('AI assistant panel has no undeclared file or picker',()=>{
 const panel=staff.slice(staff.indexOf(' function assistPanel('),staff.indexOf(' function returnToQueue('));
 assert.doesNotMatch(panel,/\bfile\.type\s*=|\bpick\.append/);
});

import {activeProblemChoices,validateProblemInput,resolveProblemReports,problemThanks} from '../../mirpanel-admin/community/support-problem-form.mjs';
import {randomUUID} from 'node:crypto';
test('only active subscriptions with an owned order and concrete unit can be selected',()=>{
 const base={id:randomUUID(),orderId:randomUUID(),sourceLine:1,sourceUnit:1,title:'Test',expiresOn:'2099-12-31'};
 assert.equal(activeProblemChoices([base,{...base,expiresOn:'2000-01-01'},{...base,sourceUnit:0},{...base,orderId:null}]).length,1);
 assert.equal(activeProblemChoices([base])[0].productLineId,base.orderId+':0:0');
});
test('problem requires text and one to five unique file IDs',()=>{
 const input={clientId:randomUUID(),promptId:randomUUID(),subscriptionId:randomUUID(),description:'Sınaq',files:[randomUUID(),randomUUID(),randomUUID()]};
 assert.equal(validateProblemInput(input).ids.length,3);
 assert.throws(()=>validateProblemInput({...input,files:[]}),/Ən azı 1/);
 assert.throws(()=>validateProblemInput({...input,description:''}),/Problemi izah/);
 assert.throws(()=>validateProblemInput({...input,files:Array(6).fill(randomUUID())}));
});
test('manual resolution updates the audit silently',async()=>{
 const sql=[];await resolveProblemReports({query:async(q)=>{sql.push(q);return {rows:[]};}},{id:randomUUID()},'worker');
 assert.match(sql[0],/resolved_at=clock_timestamp\(\),resolved_by/);
 assert(!sql.join(' ').includes('insert into'));
});

test('problem form round trip persists three files, exact report and silent resolution',{timeout:90000},async()=>{
 const {supportAdminFixture}=await import('../../scripts/support-admin-fixture.mjs');
 const {supportCustomer,supportStaff}=await import('../../mirpanel-admin/community/private-support.mjs');
 const f=await supportAdminFixture(),db=f.pool,thread=f.ids.a,user=f.identities.a;
 await db.query("alter table mirpanel_community.shop_checkouts add column if not exists order_id uuid;create table if not exists mirpanel_community.shop_drafts(id uuid primary key);create table if not exists mirpanel_community.shop_lines(checkout_id uuid,snapshot jsonb)");
 await db.query(readFileSync('mirpanel-admin/community/subscriptions-migration.sql','utf8'));
 const {createTeamV2}=await import('../../mirpanel-admin/team/team-v2.mjs');
 const {createTeamStore}=await import('../../mirpanel-admin/team/team-store.mjs');
 try{
  await createTeamStore(async()=>db).list();
  await createTeamV2(async()=>db,{security:f.security}).ready();
  await db.query("update public.payment_orders set status='approved',completed_at=now(),service_expires_on=current_date+30 where id=$1",[f.orders.a]);
  await db.query("insert into mirpanel_community.customer_order_deliveries(id,order_id,line_index,quantity,message_cipher,actor,delivered_at) values($1,$2,0,1,'fixture','fixture',now())",[randomUUID(),f.orders.a]);
  const expired=await f.order('a',{status:'approved',title:'Expired fixture'});
  await db.query("update public.payment_orders set completed_at=now()-interval '60 days',service_expires_on=current_date-30 where id=$1",[expired]);
  await db.query("insert into mirpanel_community.customer_order_deliveries(id,order_id,line_index,quantity,message_cipher,actor,delivered_at) values($1,$2,0,1,'fixture','fixture',now()-interval '60 days')",[randomUUID(),expired]);
  const cancelled=await f.order('a',{status:'cancelled',title:'Cancelled fixture'});
  const pending=await f.order('a',{status:'approved',title:'Pending fixture'});
  const lifetime=await f.order('a',{status:'approved',title:'Lifetime fixture'});
  const multi=await f.order('a',{status:'approved',title:'Multi fixture'});
  const unpaid=await f.order('a',{paid:false,status:'reviewing',title:'Unpaid fixture'});
  const foreign=await f.order('b',{status:'approved',title:'Other customer fixture'});
  const renewal=await f.order('a',{status:'approved',title:'Extension fixture'});
  const renewalCheckout=randomUUID();
  await db.query(`update public.payment_orders set checkout_snapshot=jsonb_set(checkout_snapshot,'{items,0,renewalKind}','"existing"'),
   completed_at=clock_timestamp() where id=$1`,[renewal]);
  await db.query(`insert into mirpanel_community.shop_checkouts(id,owner_hash,user_id,request_id,mode,method_id,input,total_cents,state,expires_at,order_id)
   values($1,$2,'a',$3,'wallet',$4,'{}',599,'submitted',clock_timestamp(),$5)`,[renewalCheckout,'a'.repeat(64),randomUUID(),f.method,renewal]);
  await db.query(`insert into mirpanel_community.subscription_renewals(checkout_id,source_id,user_id,order_id,line_index,base_expires_on,period_unit,period_count,expires_on)
   select $1,d.id,'a',$2,0,current_date+30,'months',1,'2099-12-31' from mirpanel_community.customer_order_deliveries d where d.order_id=$3 order by d.delivered_at,d.id limit 1`,
   [renewalCheckout,renewal,f.orders.a]);
  const lifetimeDelivery=randomUUID();
  await db.query("update public.payment_orders set plan_name='Voucher',checkout_snapshot=jsonb_set(checkout_snapshot,'{items,0,planName}','\"Voucher\"') where id=$1",[lifetime]);
  await db.query("insert into mirpanel_community.customer_order_deliveries(id,order_id,line_index,quantity,message_cipher,actor) values($1,$2,0,1,'fixture','fixture')",[lifetimeDelivery,lifetime]);
  await db.query("update public.payment_orders set quantity=3,checkout_snapshot=$2,fulfillment_cancellation=$3 where id=$1",[multi,{cartVersion:2,items:[
   {productId:'ordinary',title:'Two units',planName:'1 ay',quantity:2},
   {productId:'ordinary',title:'Other line',planName:'Voucher',quantity:1}
  ]},{mode:'completed_refund',full:false,units:[{index:0,ordinal:1}],lines:[{index:0,quantity:1}]}]);
  await db.query("update public.payment_orders set service_expires_on=current_date+30 where id=$1",[cancelled]);
  await supportStaff(db,'owner','claim',{threadId:thread,requestId:randomUUID()});
  const promptBody='Zəhmət olmasa, problem olan məhsulu seçin. Sınaq.';
  const promptId=randomUUID();
  const countBefore=(await db.query("select count(*)::int n from mirpanel_community.support_messages where thread_id=$1 and sender='staff'",[thread])).rows[0].n;
  const prompt=await supportStaff(db,'owner','send',{threadId:thread,problemAction:'prompt',clientId:promptId,body:promptBody});
  const promptMessage=prompt.messages.find(x=>x.problemPayload?.kind==='prompt');
  assert(promptMessage);assert.equal(promptMessage.body,promptBody);
  assert(!prompt.messages.some(x=>x.body==='Salam, hər vaxtınız xeyirli olsun 🙏'));
  await supportStaff(db,'owner','send',{threadId:thread,problemAction:'prompt',clientId:promptId,body:promptBody});
  assert.equal((await db.query("select count(*)::int n from mirpanel_community.support_messages where thread_id=$1 and sender='staff'",[thread])).rows[0].n,countBefore+1);
  const choices=(await supportCustomer(db,user,'thread',{}, {id:thread,problemPrompt:promptMessage.id})).orders;
  assert.equal(choices.find(x=>x.orderId===f.orders.a)?.state,'active');
  assert.equal(choices.filter(x=>x.orderId===f.orders.a||x.orderId===renewal).length,1);
  assert.equal(choices.find(x=>x.orderId===f.orders.a)?.expiresOn,'2099-12-31');
  assert.equal(choices.find(x=>x.orderId===expired)?.state,'expired');
  assert.equal(choices.find(x=>x.orderId===pending)?.state,'preparing');
  const activeOrders=await supportStaff(db,'owner','orders',{}, {id:thread,filter:'active'});
  assert.equal(activeOrders.orders.some(o=>o.id===f.orders.a),true);
  assert.equal(activeOrders.orders.some(o=>o.id===expired),false);
  assert.equal(activeOrders.orders.some(o=>o.id===pending),true);
  assert.equal(activeOrders.counts.active+activeOrders.counts.ended+activeOrders.counts.cancelled,activeOrders.counts.all);
  assert(!choices.some(x=>x.orderId===cancelled));
  assert(!choices.some(x=>x.orderId===unpaid||x.orderId===foreign));
  assert.equal(choices.find(x=>x.orderId===lifetime)?.state,'delivered');
  assert.deepEqual(choices.filter(x=>x.orderId===multi).map(x=>[x.title,x.productLineId]),[
   ['Two units',multi+':0:0'],['Other line',multi+':1:0']
  ]);
  const body={threadId:thread,clientId:randomUUID(),promptId:promptMessage.id,problemReport:true,subscriptionId:choices.find(x=>x.orderId===f.orders.a).id,description:'Şifrə yanlışdır',files:[]};
  await assert.rejects(supportCustomer(db,user,'send',body),{status:400});
  const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN1kAAAAASUVORK5CYII=';
  for(let i=0;i<3;i++){
   const uploaded=await supportCustomer(db,user,'upload',{threadId:thread,clientId:randomUUID(),name:'test-'+i+'.png',mime:'image/png',base64:png});
   body.files.push(uploaded.id);
  }
  const {problemChoices}=await import('../../mirpanel-admin/community/support-problem-form.mjs');
  const foreignId=(await problemChoices(db,'b')).find(x=>x.orderId===foreign).id;
  await assert.rejects(supportCustomer(db,user,'send',{...body,subscriptionId:foreignId}),{status:409});
  let signal;
  const notified=new Promise(resolve=>{signal=resolve;});
  const send=await supportCustomer(db,user,'send',body,{}, {onPanelPush:signal,now:()=>new Date('2025-12-18T00:00:00+04:00')});
  assert(send.messages.some(x=>x.supportNotice&&x.created_at.toISOString()==='2025-12-17T20:00:00.000Z'));
  const report=send.messages.find(x=>x.problemPayload?.kind==='report');
  const wakeId=await Promise.race([notified,new Promise(resolve=>setTimeout(resolve,2000).unref())]);
  assert.equal(wakeId,report.id,'the committed customer report, not the system confirmation, wakes panel push');
  const confirmation=send.messages.find(x=>x.sender==='system'&&x.body.includes('Gün ərzində həll ediləcək'));
  assert(confirmation);
  await supportCustomer(db,user,'read',{threadId:thread,seq:confirmation.seq});
  const firstRead=(await db.query("select customer_read_at from mirpanel_community.support_messages where id=$1",[confirmation.id])).rows[0].customer_read_at;
  assert(firstRead);
  await supportCustomer(db,user,'read',{threadId:thread,seq:confirmation.seq});
  assert.deepEqual((await db.query("select customer_read_at from mirpanel_community.support_messages where id=$1",[confirmation.id])).rows[0].customer_read_at,firstRead);

  assert.equal(report.problemPayload.files.length,3);
  assert.equal(report.problemPayload.orderId,f.orders.a);
  assert.equal((await db.query("select product_line_id from mirpanel_community.order_info_requests where id=$1",[report.id])).rows[0].product_line_id,report.problemPayload.productLineId);
  assert(!JSON.stringify(report).includes(png));
  await supportCustomer(db,user,'send',body);
  assert.equal((await db.query("select count(*)::int n from mirpanel_community.support_problem_reports where thread_id=$1",[thread])).rows[0].n,1);
  assert.equal((await db.query("select count(*)::int n from mirpanel_community.support_messages where thread_id=$1 and sender='system' and body=$2",[thread,problemThanks])).rows[0].n,1);
  const list=()=>supportStaff(db,'owner','list',{}, {filter:'problems'});
  assert.equal(Number((await list()).counts.problems),1);
  const before=(await db.query("select count(*)::int n from mirpanel_community.support_messages where thread_id=$1",[thread])).rows[0].n;
  const resolved={threadId:thread,orderId:f.orders.a,deliveryId:report.problemPayload.deliveryId};
  assert(resolved.deliveryId);
  await assert.rejects(supportStaff(db,'owner','problem-account-works',{...resolved,deliveryId:randomUUID()}),{status:404});
  assert.deepEqual(await supportStaff(db,'owner','problem-account-works',resolved),{threadId:thread,resolved:1});
  assert.deepEqual(await supportStaff(db,'owner','problem-account-works',resolved),{threadId:thread,resolved:0});
  assert.equal((await db.query("select count(*)::int n from mirpanel_community.community_audit where action='working-account' and details->>'orderId'=$1",[resolved.orderId])).rows[0].n,1);
  assert.equal((await db.query("select status from mirpanel_community.order_info_requests where id=$1",[report.id])).rows[0].status,'resolved');
  assert.equal(Number((await list()).counts.problems),0);
  assert.equal((await db.query("select count(*)::int n from mirpanel_community.support_messages where thread_id=$1",[thread])).rows[0].n,before);
  await supportCustomer(db,user,'send',{...body,clientId:randomUUID()});
  assert.equal(Number((await list()).counts.problems),1);
  await db.query("create table if not exists mirpanel_community.problem_stock_deliveries(id uuid primary key,delivery_id uuid,order_id uuid,user_id text,actor text,cipher text,created_at timestamptz)");
  await db.query("insert into mirpanel_community.problem_stock_deliveries values($1,$2,$3,'a','owner:owner','fixture',clock_timestamp())",[randomUUID(),report.problemPayload.deliveryId,f.orders.a]);
  assert.equal(Number((await list()).counts.problems),0);
  await supportStaff(db,'owner','redirect-owner',{threadId:thread,requestId:randomUUID()});
  assert((await list()).threads.some(row=>row.id===thread&&row.redirected));
  assert.equal((await supportStaff(db,'owner','thread',{}, {id:thread})).redirected,true);
  await supportStaff(db,'owner','send',{threadId:thread,problemAction:'resolve'});
  assert.equal(Number((await list()).counts.problems),0);
  assert.equal((await supportStaff(db,'owner','thread',{}, {id:thread})).redirected,false);
  for(const [orderId,state] of [[pending,'preparing'],[expired,'expired']]){
   const subscriptionId=choices.find(x=>x.orderId===orderId).id;
   const send=await supportCustomer(db,user,'send',{...body,clientId:randomUUID(),subscriptionId});
   const observed=send.messages.find(x=>x.problemPayload?.orderId===orderId);
   assert.equal(observed?.problemPayload.state,state);
   assert.equal(observed.problemPayload.replacementSource,undefined);
   assert.equal((await db.query('select id from mirpanel_community.order_info_requests where id=$1',[observed.id])).rowCount,0);
   const ownerView=await supportStaff(db,'owner','thread',{}, {id:thread});
   const visible=ownerView.messages.find(x=>x.id===observed.id)?.problemPayload;
   assert.equal(visible?.state,state);
   assert.equal(visible.replacementSource,null);
  }
 }finally{await f.close();}
});

test('problem dialog and order window at 390 and 1280 pixels',{timeout:80000},async()=>{
 const {createServer}=await import('node:http');
 const {readFile,mkdir}=await import('node:fs/promises');
 const {pathToFileURL}=await import('node:url');
 const path=process.env.MIRPANEL_PLAYWRIGHT;
 const {chromium,webkit}=await import(path?(path.startsWith('file:')?path:pathToFileURL(path).href):'playwright');
 const output=process.env.MIRPANEL_PROBLEM_SCREENSHOTS;
 if(output)await mkdir(output,{recursive:true});
 const html='<!doctype html><html lang=az><meta charset=utf-8><meta name=viewport content="width=device-width"><style>body{background:#0b0b0d;color:#eee;font:14px system-ui;padding:12px}</style><link rel=stylesheet href="/support-chat-next.css"><link rel=stylesheet href="/private-support.css"><button id=start>Problem formu</button><button id=orders>Sifarişlər</button><script src="/team-i18n.js"></script><script type=module>import {openProblemForm} from "/support-problem-ui.js";import {openSupportOrders} from "/support-orders.js";const choice={id:"synthetic",orderId:"synthetic-order",orderCode:"15451",title:"Netflix Şəxsi",plan:"1 ay",image:"/netflix.png",expiresOn:"2099-01-01"};let files=0;window.sends=0;const api=async(action,body)=>{if(action==="thread")return {orders:[choice]};if(action==="upload")return {id:"file-"+(++files)};if(action==="send"){window.sends++;window.sent=body;return {ok:true}}if(action==="orders")return {total:1,canViewDetails:true,orders:[{id:choice.orderId,order_code:choice.orderCode,product_title:choice.title,amount:5.49,status:"completed",currency:"AZN",created_at:"2026-12-01",items:[{product:choice.title,image:choice.image,package:choice.plan}]}]};return {order_code:choice.orderCode,status:"completed",amount:5.49,currency:"AZN",payment:{confirmed:true,method:"wallet"},items:[{product:choice.title,package:choice.plan,quantity:1,delivered:1,unitCents:549,expiresOn:choice.expiresOn,image:choice.image}],deliveries:[{id:"synthetic-delivery",line:0,fields:[{label:"E-poçt",value:"example@example.test"}]}],customer:{name:"Sınaq"}}};document.querySelector("#start").onclick=()=>openProblemForm({api,threadId:"t",promptId:"p",valid:()=>true,complete:()=>{}});document.querySelector("#orders").onclick=e=>openSupportOrders({api,threadId:"t",name:"Sınaq",trigger:e.currentTarget,admin:true});</script>';
 const server=createServer(async(req,res)=>{
  const name=new URL(req.url,'http://local').pathname.slice(1);
  if(!name){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(html.replace('orders:[choice]','orders:[choice,...Array.from({length:9},(_,i)=>({...choice,id:"line-"+i,title:"Sintetik geniş məhsul adı ".repeat(4)+i,state:i%2?"expired":"preparing",expiresOn:"2001-12-22"}))]'));}
  const file=name==='netflix.png'?'assets/netflix.png':name==='team-i18n.js'?'mirpanel-admin/public/team-i18n.js':'mirpanel-admin/community/public/'+name;
  if(!/^[a-z0-9.-]+$/.test(name)){res.writeHead(404);return res.end();}
  try{const data=await readFile(file);res.writeHead(200,{'Content-Type':name.endsWith('.css')?'text/css':name.endsWith('.png')?'image/png':'text/javascript'});res.end(data);}catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
 for(const engine of [chromium,webkit]){
 const browser=await engine.launch(engine===chromium&&process.platform==='win32'?{channel:'chrome'}:{});
 try{
  for(const width of [390,1280]){
   const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN1kAAAAASUVORK5CYII=','base64');
   const page=await browser.newPage({viewport:{width,height:850}});
   // Product pictures always come from the shop's own address (MS-1), here a synthetic one.
   await page.route('https://mirpanel.com/**',route=>route.fulfill({contentType:'image/png',body:bytes}));
   await page.goto('http://127.0.0.1:'+server.address().port+'/');
   await page.getByRole('button',{name:'Problem formu',exact:true}).click();
   await page.locator('.mp-problem-dialog[open]').waitFor();
   await page.waitForFunction(()=>document.querySelector('.mp-problem-choice')||document.querySelector('.mp-problem-error')?.textContent!=='Yüklənir…');
   assert.equal(await page.locator('.mp-problem-error').textContent(),'');
   assert.equal(await page.locator('.mp-problem-dialog h2').evaluate(e=>e===document.activeElement),true);
   assert.equal(await page.locator('.mp-problem-choice').count(),10);
   assert.equal(await page.locator('.mp-problem-dialog').evaluate(e=>e.scrollWidth<=e.clientWidth),true);
   if(output)await page.locator('.mp-problem-dialog').screenshot({path:output+'/problem-picker-'+engine.name()+'-'+width+'.png'});
   await page.getByRole('button',{name:/Netflix Şəxsi/}).click();
   await page.getByRole('heading',{name:'Nə ilə bağlı kömək edək?'}).waitFor();
   await page.getByRole('button',{name:'Göndər',exact:true}).click();
   await page.getByText('Ən azı 1 ekran şəkli əlavə edin',{exact:true}).waitFor();
   await page.locator('.mp-problem-dialog textarea').fill('Şifrə yanlışdır');
   await page.locator('.mp-problem-dialog input').setInputFiles([1,2,3].map(i=>({name:'test-'+i+'.png',mimeType:'image/png',buffer:bytes})));
   await page.waitForFunction(()=>document.querySelectorAll('.mp-problem-thumb').length===3);
   assert.equal(await page.locator('.mp-problem-thumb').count(),3);
   await page.getByRole('button',{name:'Geri',exact:true}).click();
   await page.getByRole('button',{name:/Netflix Şəxsi/}).click();
   assert.equal(await page.locator('.mp-problem-dialog textarea').inputValue(),'Şifrə yanlışdır');
   assert.equal(await page.locator('.mp-problem-thumb').count(),3);
   if(output)await page.locator('.mp-problem-dialog').screenshot({path:output+'/problem-form-'+engine.name()+'-'+width+'.png'});
   if(width===390){await page.setViewportSize({width,height:430});await page.getByRole('button',{name:'Göndər',exact:true}).scrollIntoViewIfNeeded();}
   await page.getByRole('button',{name:'Göndər',exact:true}).click();
   await page.waitForFunction(()=>window.sends===1);
   assert.equal(await page.evaluate(()=>window.sent.files.length),3);
   await page.getByRole('button',{name:'Sifarişlər',exact:true}).click();
   await page.getByRole('button',{name:/Netflix Şəxsi/}).waitFor();
   assert.equal(await page.locator('.ps-order-card img').count(),1);
   await page.locator('.ps-order-card').click();
   await page.getByText('Admin kartında aç',{exact:true}).waitFor();
   if(output)await page.locator('.ps-orders-dialog').screenshot({path:output+'/customer-orders-'+width+'.png'});
   await page.close();
  }
 }finally{await browser.close();}
 }
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
