import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {staffSupportDay,staffSupportAfterHours} from '../../mirpanel-admin/community/public/support-staff-display.js';
import {problemThanks} from '../../mirpanel-admin/community/support-problem-form.mjs';

const read=path=>readFileSync(new URL('../../mirpanel-admin/community/'+path,import.meta.url),'utf8');

test('support provider is locked before either staff or customer requests',()=>{
 const source=read('private-support.mjs');
 assert.match(source,/const LIVE_SUPPORT_AI_ENABLED=false/);
 assert.match(source,/async function completeCustomerAI[^\n]+\n if\(!allowAI\|\|!customerAIAvailable\(\)\)return/);
 assert.match(source,/export async function supportAssist[^\n]+\n if\(!LIVE_SUPPORT_AI_ENABLED\)throw/);
 assert.doesNotMatch(read('public/private-support-staff.js'),/btn\('AI cavab'|MirPanel AI cavab verə bilmədi/);
 assert.doesNotMatch(read('public/private-support-customer.js'),/AI-dan soruş/);
});

test('admin and staff see the same problem controls, dated messages and read ticks at 390 and 1280 px',{timeout:65000},async()=>{
 const pw=process.env.MIRPANEL_PLAYWRIGHT;
 const {chromium}=await import(pw?(pw.startsWith('file:')?pw:pathToFileURL(pw).href):'playwright');
 const fixed='2026-12-19T20:07:00Z';
 const fixture=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
 <style>body{margin:14px;background:#0b0c0f;color:#e8e8ea}main{max-width:1040px;margin:auto}</style><main></main>
 <script type="module">
 import {mountSupportDesk} from '/community-assets/private-support-staff.js';
 import {mountPrivateSupport} from '/community-assets/private-support-customer.js';
 import {supportProblemConfirmation} from '/community-assets/support-staff-display.js';
 const id='00000000-0000-4000-8000-000000000001',staff=location.search.includes('staff');
 const list=[{id,customer:'Sınaq Müştəri',last_message:'Hesab açılmır',last_sender:'customer',last_message_at:'2026-12-19T20:05:00Z',unread:1,online:true,problem:{product:'Amazon Prime Video',orderCode:'100',description:'Hesab açılmır',images:1}},
 {id:'redirect',customer:'Yönləndirilən Sınaq',redirected:true,last_message:'Müraciət',last_message_at:'2026-12-19T19:58:00Z'}];
 const messages=[{id:'previous',seq:'1',sender:'customer',body:'Salam, hesab açılmır',created_at:'2026-12-19T19:58:00Z'},
 {id:'away',seq:'2',sender:'bot',supportNotice:true,body:'Köhnə mətn',created_at:'2026-12-19T20:04:00Z'},
 {id:'report',seq:'3',sender:'customer',body:'Problem',problemPayload:{kind:'report',title:'Amazon Prime Video',orderCode:'100',image:'invalid:',description:'Hesab açılmır',files:[]},created_at:'2026-12-19T20:05:00Z'},
 {id:'thanks',seq:'4',sender:'system',body:supportProblemConfirmation,created_at:'2026-12-19T20:06:00Z'}];
 const event={id:'replacement',orderId:'fixture-order',kind:'replacement',at:'2026-12-19T20:06:15Z',orderCode:'100',lines:[{title:'Amazon Prime Video'}],customerRead:true};
 window.posts=[];
 window.MirpanelSupportTemplates=async()=>[{id:'x',text:'Salam, buyurun, sizə necə kömək edə bilərəm?',personal:true}];
 const fixtureThread={id,assigned:true,status:'in_progress',operatorName:'Sınaq Operator',staffReadSeq:'4',customerReadSeq:'4'};
 if(location.search.includes('customer')){
  const host=document.querySelector('main');host.id='supportWidget';host.dataset.supportOpen='true';
  host.innerHTML='<button id="aiSupportToggle" aria-expanded="true">Dəstək</button><section id="aiSupportPanel" class="support-panel is-open"><header class="support-heading"><strong id="aiSupportTitle"></strong><small id="supportLiveState"></small></header><div class="support-messages"></div></section>';
  window.mirpanelAccountProfile={id:'fixture'};
  window.fetch=async input=>new Response(JSON.stringify({authenticated:true,accountId:'fixture',thread:fixtureThread,messages,unread:0}),{headers:{'Content-Type':'application/json'}});
  mountPrivateSupport(host);
 }else mountSupportDesk(document.querySelector('main'),{admin:!staff,scoped:staff,api:async(action,body,query)=>{
  if(body)window.posts.push(action);
  if(action==='list')return {actor:'operator',owner:!staff,counts:{all:2,unread:1,problems:2},threads:query.includes('filter=unread')?list.slice(0,1):list};
  if(action==='thread')return {thread:fixtureThread,messages,customerName:'Sınaq Müştəri',customerPresence:{online:true},canReply:true,canViewOrders:true,customerId:'fixture',
   openProblem:{product:'Amazon Prime Video',order_code:'100',order_id:'fixture-order'},overview:{balanceCents:611,orderCount:4,active:{product:'Amazon Prime Video',expiresOn:'2027-01-11'},registeredAt:'2026-09-20'},
   orderEvents:[event],typingUntil:'2026-12-19T20:07:12Z',aiFailure:'AI_FAILED'};
  return {};
 }});
 </script>`;
 const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  try{
   if(path==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(fixture);}
   const name=path.split('/').pop();if(!/^[a-z0-9-]+\.(js|css)$/.test(name))return res.writeHead(404).end();
   const filename=path.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+name:name;
   res.setHeader('Content-Type',name.endsWith('.css')?'text/css':'text/javascript');res.end(await readFile(filename));
  }catch{res.writeHead(404).end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  browser=await chromium.launch(process.env.MIRPANEL_CHROME?{executablePath:process.env.MIRPANEL_CHROME}:process.platform==='win32'?{channel:'chrome'}:{});
  for(const width of [390,1280])for(const role of ['admin','staff']){
   const page=await browser.newPage({viewport:{width,height:844}});page.setDefaultTimeout(4500);
   const errors=[];page.on('pageerror',error=>errors.push(error.message));
   await page.clock.setFixedTime(new Date(fixed));await page.goto('http://127.0.0.1:'+server.address().port+'/?'+role);
   await page.getByText('Sınaq Müştəri',{exact:true}).waitFor();
   assert.deepEqual(await page.locator('[data-support-filter]').evaluateAll(nodes=>nodes.map(n=>n.dataset.supportFilter)),['all','unread','problems']);
   for(const name of ['Hamısı','Oxunmamış','Problemli']){
    const tab=page.getByRole('button',{name:new RegExp('^'+name)});
    await tab.click();
    const colors=await tab.evaluate(node=>{
     const style=getComputedStyle(node),count=getComputedStyle(node.querySelector('.ps-tab-count')),icon=node.querySelector('svg');
     return [style.backgroundColor,style.color,count.backgroundColor,count.color,icon?getComputedStyle(icon).color:style.color];
    });
    assert.deepEqual(colors,['rgb(245, 196, 0)','rgb(17, 17, 17)','rgba(0, 0, 0, 0.18)','rgb(17, 17, 17)','rgb(17, 17, 17)']);
   }
   assert(await page.getByText('Yönləndirilən Sınaq',{exact:true}).isVisible());
   assert.deepEqual(await page.locator('.ps-queue-day').allTextContents(),['Bu gün','Dünən']);
   if(role==='admin'&&process.env.MIRPANEL_SUPPORT_A_SHOTS)await page.screenshot({path:join(process.env.MIRPANEL_SUPPORT_A_SHOTS,'support-list-'+width+'.png')});
   await page.getByText('Sınaq Müştəri',{exact:true}).click();
   await page.getByRole('button',{name:'Sifarişlər',exact:true}).waitFor();
   for(const name of ['Problemli hesab','✅ Həll olundu'])assert(await page.getByRole('button',{name,exact:true}).isVisible());
   assert.equal(await page.getByText(/AI cavab|provayder sorğusu/).count(),0);
   const notice=page.locator('.sc-support-problem-thanks');
   assert.equal(await notice.count(),1);
   assert(await notice.getByText('Problem qəbul edildi',{exact:true}).isVisible());
   assert.equal(await notice.locator('time').textContent(),'00:06');
   assert.equal(await notice.getByLabel('Çatdırıldı').textContent(),'✓✓');
   assert.equal(await page.locator('.sc-support-away').count(),1);
   assert.equal(await page.locator('.mp-chat-order-receipt.is-read').evaluate(n=>getComputedStyle(n).color),'rgb(59, 158, 255)');
   const text=page.getByRole('textbox',{name:'Əməkdaş cavabı'});
   await text.focus();await page.locator('.sc-quick-strip').getByRole('button',{name:'🛠 Problem formu',exact:true}).click();
   assert.equal(await text.inputValue(),'Zəhmət olmasa, problem olan məhsulu seçin.');
   assert(!await page.evaluate(()=>window.posts.includes('send')));
   if(role==='admin'&&process.env.MIRPANEL_SUPPORT_A_SHOTS){
    await notice.scrollIntoViewIfNeeded();
    await page.screenshot({path:join(process.env.MIRPANEL_SUPPORT_A_SHOTS,'support-thread-'+width+'.png')});
   }
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   assert.deepEqual(errors,[]);
   await page.close();
  }
  for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:844}});page.setDefaultTimeout(4500);
   await page.clock.setFixedTime(new Date(fixed));await page.goto('http://127.0.0.1:'+server.address().port+'/?customer');
   const notice=page.locator('.sc-support-problem-thanks');
   await notice.getByText('Problem qəbul edildi',{exact:true}).waitFor();
   assert.equal(await notice.count(),1);
   assert.equal(await notice.locator('time').textContent(),'00:06');
   assert.equal(await notice.getByLabel('Çatdırıldı').textContent(),'✓✓');
   assert.equal(await notice.locator('.sc-problem-confirmation-card').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(29, 30, 35)');
   if(process.env.MIRPANEL_SUPPORT_A_SHOTS)await notice.screenshot({path:join(process.env.MIRPANEL_SUPPORT_A_SHOTS,'support-customer-'+width+'.png')});
   await page.close();
  }
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
});

test('Problem form confirmation is a card and saved once in the report transaction',()=>{
 assert.equal(problemThanks,'✅ Təşəkkürlər, məlumatlar operatora çatdı. Gün ərzində həll ediləcək.');
 assert.match(read('support-problem-form.mjs'),/await send\('system',problemThanks\)/);
 assert.match(read('public/support-chat-ui.js'),/sc-support-problem-thanks/);
});

test('only three tabs, redirects count as problems and Baku day and hours are exact',()=>{
 assert.match(read('public/private-support-staff.js'),/filterLabels=\{all:'Hamısı',unread:'Oxunmamış',problems:'Problemli'\}/);
 assert.match(read('private-support.mjs'),/\$5='problems' and \(problem is not null or redirected\)/);
 const now='2026-12-20T00:05:00+04:00';
 assert.equal(staffSupportDay('2026-12-19T23:58:00+04:00',now),'Dünən');
 assert.equal(staffSupportDay(now,now),'Bu gün');
 assert.equal(staffSupportDay('2026-12-18T20:00:00+04:00',now),'18 dekabr');
 assert.equal(staffSupportAfterHours(now),true);
 assert.equal(staffSupportAfterHours('2026-12-20T10:00:00+04:00'),false);
});
