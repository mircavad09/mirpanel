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
 <style>body{margin:14px;background:#0b0c0f;color:#e8e8ea}main{max-width:1040px;margin:auto}body:has(.desktop-fixture) main{max-width:none}</style><aside id="adminSidebar"><strong class="mpDrawerBio">Sample Operator</strong><button class="mobileMenuClose">✕</button><nav><button data-view="paymentOrders"><b class="mpDrawerCount">20</b>Orders</button></nav></aside><main></main>
 <script type="module">
 import {mountSupportDesk} from '/community-assets/private-support-staff.js';
 import {mountPrivateSupport} from '/community-assets/private-support-customer.js';
 import {supportProblemConfirmation} from '/community-assets/support-staff-display.js';
 const id='00000000-0000-4000-8000-000000000001',staff=location.search.includes('staff');
 const list=[{id,customer:'Sınaq Müştəri',last_message:'Hesab açılmır',last_sender:'customer',last_message_at:'2026-12-19T20:05:00Z',unread:1,online:true,problem:{product:'Amazon Prime Video',orderCode:'100',description:'Hesab açılmır',images:1}},
 {id:'redirect',customer:'Yönləndirilən Sınaq',redirected:true,last_message:'Müraciət',last_message_at:'2026-12-19T19:58:00Z'}];
 const desktopFixture=location.search.includes('layout'),second='00000000-0000-4000-8000-000000000002';
 if(desktopFixture){
  document.querySelector('main').classList.add('desktop-fixture');
  list[1].id=second;
  for(let i=3;i<=21;i++)list.push({...list[1],redirected:false,id:'00000000-0000-4000-8000-'+String(i).padStart(12,'0'),customer:'Sınaq yazışması '+i,online:i%2===0,unread:i%5,last_message:'Sifarişimlə bağlı sualım var.',last_message_at:i<9?'2026-12-19T20:01:00Z':'2026-12-19T19:50:00Z'});
  list[1].last_message_at='2026-12-19T20:03:00Z';
 }
 const messages=[{id:'previous',seq:'1',sender:'customer',body:'Salam, hesab açılmır',created_at:'2026-12-19T19:58:00Z'},
 {id:'away',seq:'2',sender:'bot',supportNotice:true,body:'Köhnə mətn',created_at:'2026-12-19T20:04:00Z'},
 {id:'report',seq:'3',sender:'customer',body:'Problem',problemPayload:{kind:'report',title:'Amazon Prime Video',orderCode:'100',image:'invalid:',description:'Hesab açılmır',files:[]},created_at:'2026-12-19T20:05:00Z'},
 {id:'thanks',seq:'4',sender:'system',body:supportProblemConfirmation,created_at:'2026-12-19T20:06:00Z'}];
 if(desktopFixture){messages.splice(0,2);messages.push({id:'agent',seq:'5',sender:'staff',body:'Yoxlayırıq, bir neçə dəqiqə 🙏',authorName:'Sınaq Operator',created_at:'2026-12-19T20:06:30Z'});}
 if(location.search.includes('tablet'))messages.push(
  {id:'reply',seq:'6',sender:'customer',name:'Sample Customer',body:'Sitat nümunəsi',created_at:'2026-12-19T20:07:00Z',reply:{id:'previous',sender:'customer',name:'Sample Customer',body:'Translation unavailable',attachment:{id:'fixture-photo',mime:'image/png'}}},
  {id:'other-reply',seq:'7',sender:'customer',name:'Sample Customer',body:'Başqa nümunə',created_at:'2026-12-19T20:07:00Z',reply:{id:'agent',sender:'staff',name:'Sample Operator',body:'Bir az gözləyin, məlumatları yoxlayıram.'}});
 const event={id:'replacement',orderId:'fixture-order',kind:'replacement',at:'2026-12-19T20:06:15Z',orderCode:'100',lines:[{title:'Amazon Prime Video'}],customerRead:true};
 window.posts=[];
 window.MirpanelSupportTemplates=async()=>[{id:'x',text:'Salam, buyurun, sizə necə kömək edə bilərəm?',personal:true}];
 const fixtureThread={id,assigned:true,status:'in_progress',operatorName:'Sınaq Operator',staffReadSeq:'4',customerReadSeq:'4'};
 if(location.search.includes('customer')){
  const host=document.querySelector('main');host.id='supportWidget';host.dataset.supportOpen='true';
  host.innerHTML='<button id="aiSupportToggle" aria-expanded="true">Dəstək</button><section id="aiSupportPanel" class="support-panel is-open"><header class="support-heading"><strong id="aiSupportTitle"></strong><small id="supportLiveState"></small></header><div class="support-messages"></div></section>';
  window.mirpanelAccountProfile={id:'fixture'};
  window.fetch=async input=>new Response(JSON.stringify(String(input).includes('fileId=')?{mime:'image/png',base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='}:{authenticated:true,accountId:'fixture',thread:fixtureThread,messages,unread:0}),{headers:{'Content-Type':'application/json'}});
  mountPrivateSupport(host);
 }else mountSupportDesk(document.querySelector('main'),{admin:!staff,scoped:staff,api:async(action,body,query)=>{
  if(body)window.posts.push(action);
  if(action==='file')return {mime:'image/png',base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='};
  if(action==='list')return {actor:'operator',owner:!staff,counts:{all:list.length,unread:desktopFixture?list.filter(row=>row.unread).length:1,problems:2},more:desktopFixture,threads:query.includes('filter=unread')?list.slice(0,1):list};
  if(action==='thread')return {thread:fixtureThread,messages,customerName:desktopFixture?list.find(row=>row.id===new URLSearchParams(query).get('id'))?.customer:'Sınaq Müştəri',customerPresence:{online:true},canReply:true,canViewOrders:true,customerId:'fixture',
   openProblem:{product:'Amazon Prime Video',order_code:'100',order_id:'fixture-order'},overview:{balanceCents:611,orderCount:4,active:{product:'Amazon Prime Video',expiresOn:'2027-01-11'},registeredAt:'2026-09-20'},
   orderEvents:desktopFixture?[]:[event],typingUntil:desktopFixture?null:'2026-12-19T20:07:12Z',aiFailure:'AI_FAILED'};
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
  for(const [width,height] of [[1024,768],[1180,820],[820,1180],[390,844],[1600,900]]){
   const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});page.setDefaultTimeout(4500);
   await page.clock.setFixedTime(new Date(fixed));await page.goto('http://127.0.0.1:'+server.address().port+'/?tablet&admin');
   const tablet=width>=768&&width<1280;
   const menu=page.locator('.ps-tablet-menu'),drawer=page.locator('#adminSidebar'),queue=page.locator('.ps-queue');
   const first=queue.locator('.ps-thread').first();await first.waitFor();
   assert.equal(await menu.isVisible(),tablet);
   const screenshot=async name=>{if(process.env.MIRPANEL_SUPPORT_H_SHOTS)await page.screenshot({path:join(process.env.MIRPANEL_SUPPORT_H_SHOTS,width+'-'+name+'.png')});};
   if(tablet){
    assert.equal(await drawer.isVisible(),false);await menu.click();assert(await drawer.isVisible());
    await screenshot('menu');await drawer.locator('.mobileMenuClose').click();assert.equal(await drawer.isVisible(),false);
    await menu.click();await page.locator('.ps-tablet-backdrop').click({position:{x:width-10,y:height-10}});assert.equal(await drawer.isVisible(),false);
    assert.equal(await menu.locator('b').textContent(),'20');
    if(width>=1024)assert.equal((await queue.boundingBox()).width,280);
   }
   await screenshot('list');await first.click();
   const quote=page.locator('[data-message-id=reply] .sc-compact-quote');
   await quote.waitFor();
   assert.match(await quote.textContent(),/Özü.*Şəkil/);
   assert.doesNotMatch(await quote.textContent(),/Translation unavailable|Sample Customer/);
   assert.equal(await page.locator('[data-message-id=reply]').getByText('Sample Customer',{exact:true}).count(),1);
   assert.equal(await page.locator('[data-message-id=other-reply] .sc-quote-jump').textContent(),'Sample Operator');
   assert(await page.locator('[data-message-id=reply] .sc-self-reply-stack > .sc-author').isVisible());
   const thumbnail=await quote.locator('.sc-quote-thumbnail').boundingBox();
   assert.deepEqual([thumbnail.width,thumbnail.height],[30,30]);
   if(tablet)assert(await page.getByText('── 1 yeni mesaj ──',{exact:true}).isVisible());
   if(tablet&&width>=1024)assert(await menu.isVisible());
   if(width<1024){
    assert.equal(await queue.isVisible(),false);
    assert.equal(await page.locator('.ps-layout').evaluate(n=>getComputedStyle(n).position),'fixed');
   }
   await screenshot('thread');
   if(width<1024){await page.locator('.ps-back').click();assert(await queue.isVisible());}
   await page.close();
  }
  for(const [width,role] of [[1280,'admin'],[1600,'staff'],[1024,'admin'],[1023,'staff'],[390,'admin'],[390,'staff']]){
   const desktop=width>=1024;
   const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(4500);
   const errors=[];page.on('pageerror',error=>errors.push(error.message));
   await page.clock.setFixedTime(new Date(fixed));
   await page.goto('http://127.0.0.1:'+server.address().port+'/?layout='+role+'#canli-destek');
   const queue=page.locator('.ps-queue'),detail=page.locator('.ps-detail');
   const rows=queue.locator('.ps-thread'),first=rows.first(),back=detail.getByRole('button',{name:'Söhbət siyahısına qayıt'});
   await first.waitFor();
   assert.equal(await detail.isVisible(),desktop,'empty right pane occupies desktop only at '+width);
   if(desktop){
    assert(await detail.getByText('💬 Söhbət seçin',{exact:true}).isVisible());
    assert.equal((await queue.boundingBox()).width,width<1280?280:380);
    assert.equal((await first.boundingBox()).x,(await rows.nth(1).boundingBox()).x);
    const header=page.locator('main>header');
    for(const control of ['.ps-filters','.ps-audience','.ps-search'])assert(await header.locator(control).isVisible());
    const identity=await page.evaluate(()=>{window.layoutPage='unchanged';return window.layoutPage;});
    await queue.evaluate(node=>node.scrollTop=250);
    const scroll=await queue.evaluate(node=>node.scrollTop);
    assert(scroll>0);
    const target=rows.nth(5);
    await target.click();
    assert.equal(await queue.evaluate(node=>node.scrollTop),scroll);
    assert.equal(await page.evaluate(()=>window.layoutPage),identity,'no navigation on selection');
    const id=await target.getAttribute('data-thread-id');
    assert.equal(new URL(page.url()).searchParams.get('supportThread'),id);
    assert.equal(new URL(page.url()).hash,'#canli-destek');
    assert(await target.evaluate(node=>node.classList.contains('is-selected')));
    await page.reload();
    const heading=detail.getByRole('heading',{name:'Sınaq yazışması 6'});
    await heading.waitFor();
    assert(await heading.locator('span').first().evaluate(node=>node.scrollWidth<=node.clientWidth));
    assert(await queue.isVisible());
    assert.equal(await back.isVisible(),false);
    const composer=detail.getByRole('textbox',{name:'Əməkdaş cavabı'});
    assert((await composer.boundingBox()).y+(await composer.boundingBox()).height<=900);
    if(process.env.MIRPANEL_SUPPORT_LAYOUT_SHOTS&&width>1024){
     await first.click();
     await detail.getByRole('heading',{name:'Sınaq Müştəri'}).waitFor();
     await composer.focus();
     await page.locator('.sc-quick-strip button').first().waitFor();
     await page.screenshot({path:join(process.env.MIRPANEL_SUPPORT_LAYOUT_SHOTS,'iki-panel-'+width+'.png')});
    }
   }else{
    await first.click();
    assert.equal(await queue.isVisible(),false);
    assert.equal(await page.locator('.ps-layout').evaluate(node=>getComputedStyle(node).position),'fixed');
    assert(await back.isVisible());
    if(process.env.MIRPANEL_SUPPORT_LAYOUT_SHOTS&&width===390&&role==='admin')await page.screenshot({path:join(process.env.MIRPANEL_SUPPORT_LAYOUT_SHOTS,'mobil-sohbet-390.png')});
    await back.click();
    assert(await queue.isVisible());
    assert.equal(await detail.isVisible(),false);
    if(process.env.MIRPANEL_SUPPORT_LAYOUT_SHOTS&&width===390&&role==='admin')await page.screenshot({path:join(process.env.MIRPANEL_SUPPORT_LAYOUT_SHOTS,'mobil-siyahi-390.png')});
   }
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   assert.deepEqual(errors,[]);
   await page.close();
  }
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
   assert.equal(await notice.getByLabel('Oxundu').textContent(),'✓✓');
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
   assert.equal(await notice.getByLabel('Oxundu').textContent(),'✓✓');
   assert.equal(await notice.locator('.sc-problem-confirmation-card').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(29, 30, 35)');
   if(process.env.MIRPANEL_SUPPORT_A_SHOTS)await notice.screenshot({path:join(process.env.MIRPANEL_SUPPORT_A_SHOTS,'support-customer-'+width+'.png')});
   await page.close();
  }
  const customer=await browser.newPage({viewport:{width:390,height:844}});
  await customer.clock.setFixedTime(new Date(fixed));await customer.goto('http://127.0.0.1:'+server.address().port+'/?customer&tablet');
  const own=customer.locator('[data-message-id=reply]');await own.waitFor();
  assert(await own.locator(':scope > .sc-author').isVisible());
  assert.equal(await own.getByText('Sample Customer',{exact:true}).count(),1);
  assert.match(await own.locator('.sc-compact-quote').textContent(),/Özü.*Şəkil/);
  assert.doesNotMatch(await own.textContent(),/Translation unavailable/);
  if(process.env.MIRPANEL_SUPPORT_H_SHOTS)await customer.screenshot({path:join(process.env.MIRPANEL_SUPPORT_H_SHOTS,'390-customer-quote.png')});
  await customer.close();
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
