import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {supportAdminFixture} from './support-admin-fixture.mjs';
import {supportStaff,supportCustomer} from '../mirpanel-admin/community/private-support.mjs';
import {SupportEvents} from '../mirpanel-admin/community/support-events.mjs';

const fixture=await supportAdminFixture();
const {pool,id,ids}=fixture, threadId=ids.a;
const customer=(action,b={},q={})=>supportCustomer(pool,{userId:'a'},action,b,q);
const staff=(action,b={},q={})=>supportStaff(pool,'owner',action,b,q);
const mutate=(side,messageId,messageAction,extra={})=>side('send',{threadId,messageId,messageAction,...extra});
const forbidden=task=>assert.rejects(task,e=>e.status===403);
const events=new SupportEvents(pool);
await staff('claim',{threadId,requestId:id()});
const original='Sintetik əməkdaş mətni';
const message=(await staff('send',{threadId,clientId:id(),body:original})).messages.find(m=>m.body===original);
const customerMessage=(await customer('thread',{}, {id:threadId})).messages.find(m=>m.sender==='customer');
const old=(await staff('send',{threadId,clientId:id(),body:'Sintetik gec mesaj'})).messages.at(-1);
await pool.query("update support_messages set created_at=clock_timestamp()-interval '11 minutes' where id=$1",[old.id]);
await forbidden(mutate(staff,old.id,'edit',{body:'Nəticə'}));
await forbidden(mutate(staff,customerMessage.id,'edit',{body:'Nəticə'}));
await forbidden(mutate(staff,customerMessage.id,'delete'));
await forbidden(mutate(customer,message.id,'delete'));
await assert.rejects(mutate(customer,message.id,'react',{emoji:'🔥'}),e=>e.status===400);

const script=(name)=>'<script src="'+name+'"></script>';
const head='<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#16181c;color:#eee;font:14px system-ui}button{color:inherit;background:#282b33;border:1px solid #363b44;border-radius:7px}</style>';
const server=http.createServer(async(req,res)=>{
 const u=new URL(req.url,'http://fixture'),p=u.pathname,q=Object.fromEntries(u.searchParams);
 const send=(data,code=200)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
 try{
  let b={};if(req.method==='POST'){let input='';for await(const chunk of req)input+=chunk;b=JSON.parse(input||'{}');}
  if(p==='/api/session')return send({csrfToken:'fixture'});
  if(p==='/api/team/profile')return send({firstName:'Test',lastName:'Operator'});
  if(p==='/api/team/settings')return send({sound_chat:true});
  if(p==='/api/admin/community/support/events')return events.open(req,res,async()=>null);
  if(p==='/api/community/support/events')return events.open(req,res,async()=>[threadId]);
  if(p.startsWith('/api/admin/community/support/'))return send(await staff(p.split('/').at(-1),b,q));
  if(p.startsWith('/api/community/support/push/')||p==='/api/community/support/adopt')return send({});
  if(p.startsWith('/api/community/support/'))return send(await customer(p.split('/').at(-1),b,q));
  if(p.startsWith('/api/'))return send({});
  if(p==='/customer'){
   res.setHeader('Content-Type','text/html; charset=utf-8');
   return res.end(head+'<link rel="stylesheet" href="/support-widget.css"><main id="supportWidget" data-support-open="true"><button id="aiSupportToggle" aria-expanded="true"></button><section id="aiSupportPanel" class="support-panel is-open"><header><strong>MirPanel köməkçisi</strong></header><div class="support-messages"></div></section></main><script>window.mirpanelAccountProfile={id:"a"}</script><script type="module">import {mountPrivateSupport} from "/community-assets/private-support-customer.js";mountPrivateSupport(document.querySelector("main"));</script>');
  }
  if(p==='/staff'){
   res.setHeader('Content-Type','text/html; charset=utf-8');
   return res.end(head+'<link rel="stylesheet" href="/community-assets/private-support.css"><main id="liveSupportView"></main><section id="notices"></section>'+script('/team-i18n.js')+'<script type="module">import {mountSupportDesk,supportSummaryPolling} from "/community-assets/private-support-staff.js";const api=async(a,b,q="")=>{const r=await fetch("/api/admin/community/support/"+a+q,b?{method:"POST",body:JSON.stringify(b)}:{});const d=await r.json();if(!r.ok)throw Error(d.error);return d;};const desk=mountSupportDesk(document.querySelector("main"),{api,admin:true});supportSummaryPolling({api,container:document.querySelector("#notices"),link:document.createElement("a")});window.activateThread=()=>desk.openThread("'+threadId+'");</script>');
  }
  if(p==='/navigation'){
   res.setHeader('Content-Type','text/html; charset=utf-8');
   return res.end(head+'<aside id="adminSidebar"><nav class="nav"><button data-view="readyStock" class="navBtn active">Hazır hesab stoku</button></nav></aside><main class="main"></main><script>const role=new URLSearchParams(location.search).get("role");if(role!=="owner")window.MirpanelTeam={role};</script>'+script('/team-i18n.js')+script('/team-v2.js'));
  }
  const file=p.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+p.slice(18):['/checkout-sounds.js','/support-widget.css'].includes(p)?p.slice(1):'mirpanel-admin/public'+p;
  res.setHeader('Content-Type',p.endsWith('.css')?'text/css':'text/javascript');res.end(await fs.readFile(file));
 }catch(e){if(!res.headersSent)send({error:e.message},e.status||500);else res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const folder='docs/support-message-actions-checks';
const row=(p,m)=>p.locator('[data-message-id="'+m.id+'"]');
const menu=async(p,m)=>{await row(p,m).click({button:'right'});await p.locator('.sc-message-menu:popover-open').waitFor();return p.locator('.sc-message-menu:popover-open');};
const absent=async(p,selector)=>p.locator(selector).waitFor({state:'hidden'});
try{
 const pc=await browser.newContext({viewport:{width:1440,height:900}}),mobile=await browser.newContext({viewport:{width:390,height:844},hasTouch:true});
 await pc.addInitScript(()=>{
  window.tones=0;window.osNotices=[];localStorage.setItem('mirpanel.support.panel-sound','on');
  class AudioMock{state='running';currentTime=1;destination={};resume(){}close(){}
   createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){},disconnect(){}};}
   createOscillator(){return {frequency:{},connect(){},disconnect(){},start(){window.tones++;},stop(){}};}
  }
  window.AudioContext=AudioMock;
  window.Notification=class{static permission='granted';constructor(title,options){osNotices.push({title,...options});}close(){}};
 });
 const a=await pc.newPage(),c=await mobile.newPage();for(const p of [a,c])p.setDefaultTimeout(4500);
 await Promise.all([a.goto(url+'/staff'),c.goto(url+'/customer')]);
 await a.waitForFunction(()=>window.activateThread);
 await a.evaluate(()=>window.activateThread());
 await row(c,message).waitFor();await row(a,message).waitFor();
 await a.locator('.ps-search input').click();
 assert.equal(await a.evaluate(()=>tones),0);
 await staff('send',{threadId,clientId:id(),body:'Test own'});
 await a.getByText('Test own',{exact:true}).waitFor();
 assert.equal(await a.evaluate(()=>tones),0);
 await a.evaluate(()=>Object.defineProperty(document,'hidden',{get:()=>true}));
 await customer('send',{threadId,clientId:id(),body:'Test arrival one'});
 await a.waitForFunction(()=>tones===2);
 for(const body of ['Test arrival two','Test arrival three'])await customer('send',{threadId,clientId:id(),body});
 await a.waitForFunction(()=>osNotices.length===3);
 assert.equal(await a.evaluate(()=>tones),2);
 await a.evaluate(()=>delete document.hidden);
 console.log('T1 PASS');
 for(const [emoji,expected] of [['👍','👍'],['💛','💛'],['💛',null]]){
  const opened=await menu(c,message);
  const sent=c.waitForResponse(r=>new URL(r.url()).pathname==='/api/community/support/send'&&r.request().method()==='POST');
  await opened.getByRole('button',{name:emoji,exact:true}).click();
  assert.equal((await sent).status(),200);
  assert.equal((await customer('thread',{}, {id:threadId})).messages.find(x=>x.id===message.id).myReaction,expected);
  if(expected)for(const p of [a,c])await row(p,message).locator('.sc-reactions').filter({hasText:expected}).waitFor();
  else for(const p of [a,c])await row(p,message).locator('.sc-reactions').waitFor({state:'hidden'});
 }
 assert.equal((await staff('thread',{}, {id:threadId})).messages.find(x=>x.id===message.id).reactions.length,0);
 console.log('T2 PASS');
 await pool.query("update support_messages set created_at=clock_timestamp()-interval '9 minutes' where id=$1",[message.id]);
 await (await menu(a,message)).getByRole('button',{name:/Düzənlə/}).click();
 await a.locator('.ps-compose textarea').fill('Sintetik düzəliş');
 await a.locator('.ps-compose button[type=submit]').click();
 for(const p of [a,c])await row(p,message).getByText('düzənləndi',{exact:true}).waitFor();
 assert.equal((await pool.query("select previous_body from support_message_audit where message_id=$1 and action='edit'",[message.id])).rows[0].previous_body,original);
 console.log('T3 PASS');
 await (await menu(a,message)).getByRole('button',{name:'Sil',exact:true}).click();
 await a.locator('.sc-delete-dialog').getByRole('button',{name:'Sil',exact:true}).click();
 for(const p of [a,c])await row(p,message).getByText('🚫 Bu mesaj silindi',{exact:true}).waitFor();
 const customerView=JSON.stringify(await customer('thread',{}, {id:threadId}));
 for(const secret of [original,'Sintetik düzəliş','previous_body','actor_key'])assert.equal(customerView.includes(secret),false);
 console.log('T4 PASS');
 const image=await fs.readFile('assets/logo.png');
 const paste=(p,selector,bytes)=>p.locator(selector).evaluate((text,data)=>{
  const clipboardData=new DataTransfer();
  clipboardData.items.add(new File([new Uint8Array(data)],'synthetic.png',{type:'image/png'}));
  text.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData}));
 },[...bytes]);
 await c.locator('textarea').evaluate(text=>{
  const clipboardData=new DataTransfer();
  clipboardData.items.add(new File([new Uint8Array(5*1024*1024+1)],'oversize.png',{type:'image/png'}));
  text.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData}));
 });
 await c.getByText('Fayl 5 MB-dan böyükdür.',{exact:false}).waitFor();
 for(const [p,form,sender] of [[a,'.ps-compose','staff'],[c,'.support-private-compose','customer']]){
  await paste(p,form+' textarea',image);
  await p.locator(form+' .sc-file-chip img').waitFor();
  await p.locator(form+' button[type=submit]').click();
  const other=p===a?c:a;
  await other.locator('.is-'+sender+' .sc-has-image img').first().waitFor();
 }
 console.log('T5 PASS');
 await row(a,customerMessage).locator('.sc-reply').click();
 await row(c,customerMessage).locator('.sc-reply').click();
 for(const [p,form] of [[a,'.ps-compose'],[c,'.support-private-compose']]){
  const geometry=await p.locator(form).evaluate(form=>{
   const quote=form.querySelector('.sc-quote'),bar=form.querySelector('.sc-bar');
   return {delta:Math.abs(quote.getBoundingClientRect().width-bar.getBoundingClientRect().width),text:quote.innerText};
  });
  assert.ok(geometry.delta<=4,JSON.stringify(geometry));
  assert.match(geometry.text,/\d{2}:\d{2}/);assert.doesNotMatch(geometry.text,/Reply to|Cavab:/);
 }
 console.log('T6 PASS');
 await fs.mkdir(folder,{recursive:true});
 await (await menu(c,customerMessage)).waitFor();
 await c.screenshot({path:folder+'/390.png'});
 await a.screenshot({path:folder+'/1440.png'});
 for(const role of ['owner','staff','seller']){
  const p=await pc.newPage();p.setDefaultTimeout(4500);
  await p.goto(url+'/navigation?role='+role+'#readyStock');
  await p.locator('.teamSettingsNav').click();
  await p.waitForURL(u=>u.hash==='#team-settings');
  assert.equal(await p.locator('.navBtn.active').count(),1);
  assert.equal(await p.locator('.teamSettingsNav.active').count(),1);
  await p.reload();await p.locator('.teamSettingsNav.active').waitFor();
  await p.locator(role==='owner'?'dialog[open]':'.teamSettingsPage').waitFor();
  assert.equal(await p.locator('.navBtn.active').count(),1);
  await p.goBack();await absent(p,'.teamSettingsNav.active');
  await p.goForward();await p.locator('.teamSettingsNav.active').waitFor();await p.close();
 }
 console.log('T7 PASS');
}finally{
 await browser.close();await events.close();server.closeAllConnections();
 await new Promise(r=>server.close(r));await fixture.close();
}
