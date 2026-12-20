import assert from 'node:assert/strict';
import {readFile, mkdir} from 'node:fs/promises';
import http from 'node:http';
import {randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import pg from '../mirpanel-admin/node_modules/pg/lib/index.js';
import {orderChatHistory} from '../mirpanel-admin/community/order-chat.mjs';
import {supportCustomer, supportStaff} from '../mirpanel-admin/community/private-support.mjs';

const playwright = process.env.MIRPANEL_TEST_PLAYWRIGHT;
const {chromium, webkit} = await import(playwright ? pathToFileURL(playwright).href : 'playwright');
const port = Number(process.env.MIRPANEL_CHAT_TEST_PORT);
assert(port > 1024 && port < 65536);
const output = resolve(process.argv[2] || 'outputs/order-chat-replies');
await mkdir(output, {recursive:true});
const database = 'mirpanel_chat_replies_' + randomUUID().replaceAll('-', '');
const connection = {host:'127.0.0.1', port, user:'chat_test'};
const control = new pg.Pool({...connection, database:'postgres'});
await control.query('create database ' + database);
const pool = new pg.Pool({...connection, database});
const customer = (userId, action, body, query) => supportCustomer(pool, {userId,guestHash:null}, action, body, query);
const server = http.createServer(async (req,res) => {
 const url = new URL(req.url,'http://fixture');
 const path = url.pathname;
 const user = req.headers['x-test-account'] || 'buyer';
 const query = Object.fromEntries(url.searchParams);
 const send = (value,status=200,type='application/json; charset=utf-8') => {
  res.writeHead(status, {'Content-Type':type});
  res.end(type.startsWith('application/json') ? JSON.stringify(value) : value);
 };
 try {
  const body = req.method==='POST' ? JSON.parse(await Array.fromAsync(req).then(parts=>Buffer.concat(parts).toString()) || '{}') : {};
  if(path==='/api/community/support/adopt') return send({ok:true});
  if(path.endsWith('/events')) return send({},503);
  if(path==='/api/community/support/session'&&query.after) cursors.push(query.after);
  if(path.startsWith('/api/admin/community/support/')){
   return send(await supportStaff(pool,'operator',path.split('/').pop(),body,query));
  }
  if(path.startsWith('/api/community/support/')){
   const action=path.split('/').pop();
   if(action==='session'&&pauseSession) await pauseSession;
   return send(await customer(user,action,body,query));
  }
  if(path==='/api/community/order-chat'){
   return send({...await orderChatHistory(pool,user,{page:Number(query.page),includeCancellations:true}),accountId:user});
  }
  if(path==='/api/community/order-chat/shown') return send({event:null});
  if(path.startsWith('/api/')) return send({});
  if(path==='/admin') return send('<meta charset=utf-8><meta name=viewport content="width=device-width"><style>body{background:#101214;color:#eee}</style><main></main><script type=module>import {mountSupportDesk} from "/community-assets/private-support-staff.js";mountSupportDesk(document.querySelector("main"),{admin:true,api:async(action,body,query="")=>(await fetch("/api/admin/community/support/"+action+query,body?{method:"POST",body:JSON.stringify(body)}:{})).json()})</script>',200,'text/html; charset=utf-8');
  if(path==='/'||path==='/other') return send('<meta charset=utf-8><meta name=viewport content="width=device-width"><style>body{background:#0c0e10;color:white}a{color:white}</style><a href="/other">Digər səhifə</a><script>window.mirpanelAccountProfile='+JSON.stringify({user_id:user})+'</script><script src="/support-widget.js"></script>',200,'text/html; charset=utf-8');
  const file = path.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+path.slice(18):path.slice(1);
  const type = file.endsWith('.css')?'text/css':file.endsWith('.json')?'application/json':file.endsWith('.png')?'image/png':'text/javascript';
  const content = await readFile(file).catch(()=>null);
  if(!content) return send({},404);
  res.writeHead(200,{'Content-Type':type});res.end(content);
 }catch(error){if(!error.status)console.error(path,error.message);send({error:error.message},error.status||500);}
});
let pauseSession;
const cursors=[];
try{
 await pool.query(`create schema mirpanel_community;
 create table mirpanel_community."user"(id text primary key,name text,email text,"emailVerified" boolean);
 insert into mirpanel_community."user" values('buyer','Sınaq müştərisi','buyer@example.invalid',true),('other','Başqa müştəri','other@example.invalid',true),('operator','Sınaq əməkdaşı','operator@example.invalid',true);
 create table mirpanel_community.community_profiles(user_id text,first_name text,last_name text,display_name text,avatar_path text,blocked boolean);
 create table mirpanel_community.owner_identity(id boolean,user_id text);
 create table mirpanel_community.customer_read_staff(user_id text,active boolean,support boolean);
 insert into mirpanel_community.customer_read_staff values('operator',true,true);
 create table mirpanel_community.community_order_owners(order_id uuid primary key,user_id text);
 create table mirpanel_community.customer_order_deliveries(order_id uuid,line_index int,quantity int,delivered_at timestamptz,actor text);
 create table public.payment_orders(id uuid primary key,order_code text,product_id text,product_title text,plan_name text,quantity int,amount numeric,currency text,status text,created_at timestamptz,approved_at timestamptz,completed_at timestamptz,payment_source text,payment_confirmed boolean,checkout_snapshot jsonb,updated_at timestamptz,fulfillment_cancellation jsonb,rejected_at timestamptz,rejection_reason text);`);
 const order=randomUUID(),cancel=randomUUID(),foreign=randomUUID();
 const at='2026-12-09T01:00:00Z';
 for(const [id,code,status,user] of [[order,'SINAQ-101','completed','buyer'],[cancel,'SINAQ-202','cancelled','buyer'],[foreign,'SINAQ-303','approved','other']]){
  await pool.query(`insert into public.payment_orders(id,order_code,product_id,product_title,plan_name,quantity,amount,currency,status,created_at,approved_at,payment_source,payment_confirmed,checkout_snapshot,updated_at,rejected_at)
   values($1,$2,'synthetic','Canva Premium','1 aylıq',1,2.99,'AZN',$3,$4,$4,'wallet',$3<>'cancelled','{}',$4,case when $3='cancelled' then $4::timestamptz end)`,[id,code,status,at]);
  await pool.query('insert into mirpanel_community.community_order_owners values($1,$2)',[id,user]);
 }
 await pool.query('insert into mirpanel_community.customer_order_deliveries values($1,0,1,$2)',[order,'2026-12-09T01:01:00Z']);
 const cards=(await orderChatHistory(pool,'buyer',{includeCancellations:true})).items;
 assert.equal(cards.length,3);
 await orderChatHistory(pool,'other');
 const {thread}=await customer('buyer','start');
 const send={threadId:thread.id,clientId:randomUUID(),body:'İcazə sınağı',orderEventId:foreign+':paid'};
 await assert.rejects(customer('buyer','send',send),{status:404});
 await assert.rejects(customer('buyer','send',{...send,orderEventId:order+':unknown'}),{status:404});
 await assert.rejects(customer('buyer','send',{...send,body:'',orderEventId:order+':paid'}),{status:400});
 await pool.query("insert into mirpanel_community.support_messages(id,thread_id,client_id,sender,body) select gen_random_uuid(),$1,gen_random_uuid(),'system','Sınaq tarixçəsi '||n from generate_series(1,55) n",[thread.id]);
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 for(const [engine,width] of [[webkit,320],[webkit,390],[chromium,1440]]){
  const mobile=engine===webkit;
  const browser=await engine.launch(mobile||!process.env.MIRPANEL_TEST_CHROME?{}:{executablePath:process.env.MIRPANEL_TEST_CHROME});
  try{
   const context=await browser.newContext({viewport:{width,height:860},isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce'});
   const page=await context.newPage();
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(base+'/');
   const open=()=>page.locator('#aiSupportToggle').click();
   const compose=page.getByRole('textbox',{name:'Dəstək mesajınız'});
   const scroll=page.locator('.support-messages');
   const count=async()=> (await pool.query("select count(*)::int n from mirpanel_community.support_messages where thread_id=$1 and sender='customer'",[thread.id])).rows[0].n;
   await open();
   for(const [index,event] of cards.entries()){
    const card=page.locator('[data-order-chat="'+event.id+'"]');
    const button=card.getByRole('button',{name:/Cavab ver/});
    await button.scrollIntoViewIfNeeded();
    const [target,article,badge]=await Promise.all([button.boundingBox(),card.locator('article').boundingBox(),card.locator('.mp-chat-order-bell').boundingBox()]);
    assert(target.x>=article.x+article.width&&target.x+target.width<=width&&target.width>=44);
    assert(Math.abs(target.y+target.height-article.y-article.height)<2&&badge.x<article.x);
    const before=await count();
    await button.click();
    assert.equal(await count(),before);
    const quote=page.locator('.sc-quote');
    assert.match(await quote.textContent(),new RegExp(event.orderCode));
    assert(await page.getByRole('button',{name:'Mesajı göndər'}).isDisabled());
    await quote.getByRole('button',{name:'Cavabı ləğv et'}).click();
    assert(await quote.isHidden());
    await button.click();
    if(width!==320){
     await card.evaluate(node=>node.scrollIntoView({block:'center'}));
     await page.locator('#aiSupportPanel').screenshot({path:resolve(output,(width<500?'mobile-':'desktop-')+event.kind+'.png')});
    }
    await compose.fill('Sınaq cavabı '+width+' '+event.id);
    await page.getByRole('button',{name:'Mesajı göndər'}).click();
    await page.locator('.is-customer:not([data-pending])').filter({hasText:'Sınaq cavabı '+width+' '+event.id}).locator('.sc-message-quote').waitFor();
    const sent=(await customer('buyer','session')).messages.find(m=>m.body==='Sınaq cavabı '+width+' '+event.id);
    assert.equal(sent.orderReply.id,event.id);
    assert.match(sent.orderReply.body,new RegExp(event.orderCode));
    assert((await customer('buyer','send',{threadId:thread.id,clientId:sent.client_id,body:sent.body,orderEventId:event.id})).replayed);
    assert.equal(await count(),before+1);
   }
   const admin=await context.newPage();
   await admin.goto(base+'/admin');
   await admin.locator('[data-thread-id="'+thread.id+'"]').first().click();
   for(const event of cards){
    await admin.locator('.sc-message-quote').filter({hasText:event.orderCode}).first().waitFor();
   }
   if(width===1440)await admin.screenshot({path:resolve(output,'admin.png')});
   await admin.close();
   const selected=cards[0];
   await page.locator('[data-order-chat="'+selected.id+'"] button').click();
   await compose.fill('Saxlanmalı qaralama');
   await scroll.evaluate(el=>el.scrollTop=110);
   await page.waitForFunction(()=>JSON.parse(sessionStorage.getItem('mirpanel.support.view.v1'))?.position?.top===110);
   const tab=await context.newPage();
   await tab.goto(base+'/other');await tab.bringToFront();await page.bringToFront();
   assert.equal(await compose.inputValue(),'Saxlanmalı qaralama');
   assert.equal(await scroll.evaluate(el=>el.scrollTop),110);
   let resume;
   pauseSession=new Promise(r=>resume=r);
   await page.goto(base+'/other');
   await open();
   await page.getByText('Sınaq tarixçəsi 55',{exact:true}).waitFor();
   assert.equal(await compose.inputValue(),'Saxlanmalı qaralama');
   assert.match(await page.locator('.sc-quote').textContent(),new RegExp(selected.orderCode));
   await page.waitForFunction(()=>document.querySelector('.support-messages').scrollTop===110);
   await page.reload();await open();
   await page.getByText('Sınaq tarixçəsi 55',{exact:true}).waitFor();
   assert.equal(await compose.inputValue(),'Saxlanmalı qaralama');
   assert.match(await page.locator('.sc-quote').textContent(),new RegExp(selected.orderCode));
   assert.equal(await scroll.evaluate(el=>el.scrollTop),110);
   await pool.query("insert into mirpanel_community.support_messages(id,thread_id,client_id,sender,body) values(gen_random_uuid(),$1,gen_random_uuid(),'staff',$2)",[thread.id,'Yeni cavab '+width]);
   pauseSession=null;resume();await page.evaluate(()=>window.dispatchEvent(new Event('online')));
   const newMessage=page.getByText('Yeni cavab '+width,{exact:true});
   await newMessage.waitFor();
   await page.evaluate(()=>window.dispatchEvent(new Event('online')));
   assert.equal(await newMessage.count(),1);
   assert.equal(await scroll.evaluate(el=>el.scrollTop),110);
   assert(cursors.length>0);
   await context.setExtraHTTPHeaders({'x-test-account':'other'});
   await page.reload();await open();
   await page.getByRole('button',{name:/Cavab ver: .*SINAQ-303/}).waitFor();
   assert.equal(await page.getByText('Sınaq tarixçəsi 55',{exact:true}).count(),0);
   assert.equal(await compose.inputValue(),'');
   assert(await page.locator('.sc-quote').isHidden());
   // Navigation intentionally cancels a paused fetch. WebKit reports that cancellation as a page error.
   assert.deepEqual(errors.filter(error=>!(/\/api\/community\/support\/(session\?|events )/.test(error)&&error.endsWith('due to access control checks.'))),[]);
   console.log('PASS',engine.name(),width,'3 order replies, admin quote, ownership, replay, tabs, navigation, refresh, incremental messages, account isolation');
   await context.close();
  }finally{await browser.close();}
 }
}finally{
 server.closeAllConnections();
 await new Promise(r=>server.close(r));
 await pool.end();
 await control.query('drop database '+database+' with(force)');
 await control.end();
}
