import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';

const threadId='00000000-0000-4000-8000-000000000001';
const title='Sınaq kateqoriyası',question='Sınaq sualı?',answer='Sınaq cavabı.';
let customerData={authenticated:true,accountId:'a',thread:null,messages:[]},handoffRequests=[];
const staffMessages=Array.from({length:35},(_,i)=>({id:'synthetic-'+i,seq:String(i+1),sender:'customer',name:'Sınaq müştərisi',body:'Sınaq mesajı '+i,created_at:'2026-01-01T10:00:00Z'}));
const thread={id:threadId,staffReadSeq:'1',customerReadSeq:'0',status:'waiting',mode:'waiting'};
const html=(body)=>'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{background:#16181c;color:#eee;font:14px system-ui}</style>'+body;
const server=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://fixture'),p=url.pathname,a=p.split('/').at(-1);
  const json=(data)=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));};
  const page=(body)=>{res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html(body));};
  if(p==='/customer')return page('<link rel="stylesheet" href="/support-widget.css"><main id="supportWidget" data-support-open="true"><button id="aiSupportToggle" aria-expanded="true"></button><section id="aiSupportPanel" class="support-panel is-open"><div class="support-messages"></div></section></main><script>window.mirpanelAccountProfile={id:"a"}</script><script type="module">import {mountPrivateSupport} from "/community-assets/private-support-customer.js";mountPrivateSupport(document.querySelector("main"));</script>');
  if(p==='/staff')return page('<main></main><script type="module">import {mountSupportDesk} from "/community-assets/private-support-staff.js";const api=async(a,b,q="")=>(await fetch("/staff-fixture/"+a+q)).json();const desk=mountSupportDesk(document.querySelector("main"),{api,admin:true});window.fixture=desk;</script>');
  if(p.startsWith('/staff-fixture/')){
   if(a==='list')return json({owner:true,actor:'owner',counts:{all:1},threads:[{id:threadId,customer:'Sınaq müştərisi',status:'waiting'}]});
   if(a==='thread')return json({thread,customerName:'Sınaq müştərisi',messages:staffMessages.filter(m=>Number(m.seq)>Number(url.searchParams.get('after')||0)),canReply:true,orderEvents:[]});
   return json({ok:true});
  }
  if(p.startsWith('/api/')){
   if(a==='faq')return json({categories:[{id:'test',name:title,questions:[{id:'test-question',question,answer}]}]});
   if(a==='start'){customerData.thread={...thread,mode:'bot',status:'new'};return json(customerData);}
   if(a==='send'){
    let raw='';for await(const chunk of req)raw+=chunk;const body=JSON.parse(raw);handoffRequests.push(body);
    customerData={...customerData,thread:{...thread},messages:[{...staffMessages[0],body:body.body,client_id:body.clientId}]};
    return json({...customerData,acceptedClientId:body.clientId});
   }
   if(a==='session'||a==='thread')return json(customerData);
   return json({});
  }
  if(!/^\/(?:community-assets\/[a-z.-]+|support-widget\.css|checkout-sounds\.js|notification-sounds\.js)$/.test(p)){res.writeHead(404);return res.end();}
  const file=p.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+a:a;
  const bytes=await fs.readFile(file);res.setHeader('Content-Type',p.endsWith('.css')?'text/css':'text/javascript');res.end(bytes);
 }catch{res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try{
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
 page.setDefaultTimeout(4000);
 const base='http://127.0.0.1:'+server.address().port;
 await page.goto(base+'/customer');
 await page.getByRole('button',{name:title}).click();
 await page.getByRole('button',{name:question,exact:true}).click();
 await page.getByText(answer,{exact:true}).waitFor();
 await page.getByRole('button',{name:'✅ Bəli'}).click();
 assert.equal(handoffRequests.length,0);
 await page.getByRole('button',{name:'Bu bölmədə başqa sual'}).click();
 await page.getByRole('button',{name:question,exact:true}).click();
 await page.getByRole('button',{name:'❌ Xeyr, operatora yaz'}).click();
 await page.getByRole('button',{name:'🎧 Operatorla danış'}).waitFor();
 await page.waitForFunction(()=>document.querySelector('.support-private-log')?.textContent.includes('Operatorla danışmaq istəyirəm.'));
 assert.equal(handoffRequests.length,1);
 assert.equal(handoffRequests[0].body,'FAQ-da baxdım: «'+question+'» (kömək etmədi). Operatorla danışmaq istəyirəm.');
 await page.goto(base+'/staff');
 await page.waitForFunction(()=>window.fixture);
 await page.evaluate(id=>window.fixture.openThread(id),threadId);
 const log=page.locator('.ps-log'),box=page.locator('.ps-jump-latest'),counter=box.locator('b');
 await log.evaluate(e=>{e.scrollTop=120;e.dispatchEvent(new Event('scroll'));});
 await box.waitFor();
 const top=await log.evaluate(e=>e.scrollTop);
 assert.equal(top,120);
 const textarea=page.locator('.ps-compose textarea');await textarea.focus();
 await textarea.evaluate(e=>{e.blur();visualViewport.dispatchEvent(new Event('resize'));});
 assert.equal(await log.evaluate(e=>e.scrollTop),top);
 staffMessages.push({...staffMessages[0],id:'staff-36',seq:'36',sender:'staff'});
 await page.evaluate(()=>window.fixture.refresh());
 assert.equal(await counter.isVisible(),false);
 staffMessages.push({...staffMessages[0],id:'customer-37',seq:'37'});
 await page.evaluate(()=>window.fixture.refresh());
 await counter.waitFor();
 assert.equal(await counter.textContent(),'1');
 await box.click();await box.waitFor({state:'hidden'});
 console.log('Mobile FAQ and handoff, scroll preservation and customer-only unread tests passed');
}finally{await browser?.close();await new Promise(r=>server.close(r));}
