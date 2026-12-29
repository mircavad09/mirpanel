import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {supportLinkCatalog,validateSupportLinks,supportPages,supportLinkDirectory} from '../../mirpanel-admin/community/support-links.mjs';
import {teamRule} from '../../mirpanel-admin/team/team-access.mjs';
const catalog={products:[{id:'amazon',title:'Amazon Prime Video',image:'/images/amazon.webp',plans:[{price:4.99},{price:3.49},{price:1,active:false}]},{id:'netflix',title:'Netflix Şəxsi',image:'/images/netflix.png',plans:[{price:5.99}]},{id:'off',title:'Hidden',active:false}]};
test('active catalog image, price and canonical paths; only typed known references accepted',()=>{
 const items=supportLinkCatalog(catalog);
 assert.equal(items.length,2);assert.equal(items[0].image,catalog.products[0].image);assert.equal(items[0].price,3.49);
 assert.deepEqual(validateSupportLinks([{type:'product',id:'amazon'},{type:'page',id:'orders'}],catalog),[{type:'product',id:'amazon'},{type:'page',id:'orders'}]);
 for(const bad of [[{type:'product',id:'off'}],[{type:'product',id:'missing'}],[{type:'page',id:'orders',href:'https://example.com'}],Array(4).fill({type:'product',id:'amazon'})])assert.throws(()=>validateSupportLinks(bad,catalog));
 assert.equal(supportPages.length,6);assert.equal(teamRule('seller','GET','/api/admin/community/support/linkcatalog',{},[]).allow,false);
 assert.equal(teamRule('staff','GET','/api/admin/community/support/linkcatalog',{},[]).allow,true);
});
test('typed links use the existing outbox and reply path',async()=>{
 const server=await readFile('mirpanel-admin/community/private-support.mjs','utf8');
 const staff=await readFile('mirpanel-admin/community/public/private-support-staff.js','utf8');
 assert.match(server,/validateSupportLinks/);assert.match(staff,/draft\.links/);
 assert.match(staff,/outbox\.enqueue/);assert.match(server,/resolveOrderChatReply\(c,t.user_id/);
});
import {supportAdminFixture} from '../../scripts/support-admin-fixture.mjs';
import {supportStaff,supportCustomer} from '../../mirpanel-admin/community/private-support.mjs';
test('database: staff link-only send, replay, unauthorized IDs and customer transcript',{timeout:60000},async()=>{
 const f=await supportAdminFixture();
 try{
  let currentCatalog=catalog;
  const threadId=f.ids.a,staff=(action,body={},query={})=>supportStaff(f.pool,'owner',action,body,query,{loadCatalog:async()=>currentCatalog,adminTimeline:true});
  await staff('claim',{threadId,requestId:f.id()});
  assert.equal((await staff('linkcatalog')).products[0].image,catalog.products[0].image);
  const input={threadId,clientId:f.id(),body:'',links:[{type:'product',id:'amazon'},{type:'page',id:'orders'}]};
  const result=await staff('send',input);assert.equal(result.acceptedClientId,input.clientId);
  await staff('send',input);
  currentCatalog={products:catalog.products.map(p=>p.id==='amazon'?{...p,title:'Amazon Test',image:'/images/new.png'}:p)};
  assert.equal((await staff('linkcatalog')).products[0].image,'/images/new.png');
  assert.equal((await staff('linkcatalog')).products[0].title,'Amazon Test');
  const customer=await supportCustomer(f.pool,{userId:'a'},'thread',{}, {id:threadId});
  const messages=customer.messages.filter(m=>m.client_id===input.clientId);
  assert.equal(messages.length,1);assert.deepEqual(messages[0].orderReply.links,input.links);
  await assert.rejects(staff('send',{...input,clientId:f.id(),links:[{type:'product',id:'missing'}]}),e=>e.status===400);
  await assert.rejects(staff('send',{...input,clientId:f.id(),links:[{type:'category',id:'missing-category'}]}),e=>e.status===400);
  await assert.rejects(staff('send',{...input,links:[{type:'page',id:'profile'}]}),e=>e.status===409);
  await assert.rejects(supportCustomer(f.pool,{userId:'a'},'send',{...input,clientId:f.id()}),e=>e.status===403);
  const other=await supportCustomer(f.pool,{userId:'b'},'thread',{}, {id:f.ids.b});
  await assert.rejects(staff('send',{threadId,clientId:f.id(),body:'Test',replyTo:other.messages.find(m=>m.sender==='customer').id}),e=>e.status===404);
 }finally{await f.close();}
});
import {adminOrderChatTimeline} from '../../mirpanel-admin/community/order-chat.mjs';
import {extractAdminState} from '../../mirpanel-admin/core.mjs';
import {pathToFileURL} from 'node:url';
import {createServer} from 'node:net';
import {mkdir} from 'node:fs/promises';
test('actual admin page: picker, search, images, selection and outbox at 390 and 1280',{timeout:110000},async()=>{
 const {startTeamShell}=await import('../../scripts/team-shell-harness.mjs');
 process.env.MIRPANEL_RUNTIME_ROLE='web';
 let threadId;
 const probe=createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const {port}=probe.address();await new Promise(r=>probe.close(r));
 const h=await startTeamShell({port,prepare:async pool=>{
  threadId=(await supportCustomer(pool,{userId:'a'},'start')).thread.id;
  const result=await supportCustomer(pool,{userId:'a'},'send',{threadId,clientId:crypto.randomUUID(),body:'Sintetik məhsul sorğusu'});
  const problem=result.messages.find(m=>m.body==='Sintetik məhsul sorğusu');
  await pool.query('update mirpanel_community.support_messages set problem_payload=$2 where id=$1',[problem.id,{kind:'report',title:'Synthetic ordinary',orderCode:'971',description:'Sintetik problem',files:[]}]);
  const {rows:[order]}=await pool.query("select o.id from public.payment_orders o join mirpanel_community.community_order_owners l on l.order_id=o.id where l.user_id='a' order by o.order_code limit 1");
  const delivery=crypto.randomUUID();
  await pool.query("insert into mirpanel_community.customer_order_deliveries(id,order_id,line_index,quantity,message_cipher,actor) values($1,$2,0,1,'fixture','synthetic')",[delivery,order.id]);
  await pool.query('create table mirpanel_community.problem_stock_deliveries (id uuid primary key,request_id uuid not null,delivery_id uuid not null,order_id uuid not null,user_id text not null,created_at timestamptz not null default now(),cipher text,actor text)');
  await pool.query("insert into mirpanel_community.problem_stock_deliveries(id,request_id,delivery_id,order_id,user_id,cipher) values($1,$2,$3,$4,'a','fixture')",[crypto.randomUUID(),crypto.randomUUID(),delivery,order.id]);
 }});
 const {chromium}=await import(process.env.MIRPANEL_PLAYWRIGHT?pathToFileURL(process.env.MIRPANEL_PLAYWRIGHT).href:'playwright');
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 const out=process.env.MIRPANEL_SUPPORT_Y_SHOTS;if(out)await mkdir(out,{recursive:true});
 try{
  const directory=supportLinkDirectory(extractAdminState(await readFile('app.js','utf8'))),{products}=directory;
  for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:850}});page.setDefaultTimeout(10000);
   await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(req.resourceType()==='image'&&url.origin===h.base){
     const relative=decodeURIComponent(url.pathname).replace(/^\//,'');
     if((relative.startsWith('assets/')||relative.startsWith('uploads/'))&&!relative.includes('..')){
      try{return route.fulfill({body:await readFile(relative),contentType:relative.endsWith('.webp')?'image/webp':relative.endsWith('.png')?'image/png':'image/jpeg'});}catch{}
     }
    }
    return url.origin===h.base?route.continue():route.abort();
   });
   await page.goto(h.base+'/login.html');await page.locator('#username').fill(h.ownerLogin.username);await page.locator('#password').fill(h.ownerLogin.password);await page.locator('#loginForm button[type=submit]').click();await page.waitForURL(/\/admin\.html/);
   await page.goto(h.base+'/admin.html#canli-destek');
   await page.locator('.ps-thread[data-thread-id="'+threadId+'"]').click();
   const picker=page.locator('.sc-link-picker'),textarea=page.locator('.ps-compose textarea');
   await textarea.fill('Sintetik izah');
   await page.getByRole('button',{name:'Məhsul və səhifə linki'}).click();await picker.locator('.sc-link-grid button').first().waitFor();
   const search=picker.getByRole('searchbox');
   for(const query of ['amazon','AMAZON','sexsi']){
    await search.fill(query);assert.ok(await picker.locator('.sc-link-grid button').count(),query);
   }
   await search.fill('amazon');
   const amazon=products.find(p=>p.title.includes('Amazon Prime'));
   await picker.locator('.sc-link-grid button img').first().waitFor();await picker.locator('.sc-link-grid button img').first().scrollIntoViewIfNeeded();
   const img=picker.locator('.sc-link-grid button img').first();
   assert.equal(await img.getAttribute('src'),new URL(amazon.image,h.base).href);
   await page.waitForFunction(()=>document.querySelector('.sc-link-grid button img')?.naturalWidth>0);
   await search.fill('');
   const urls=await picker.locator('.sc-link-grid button img').evaluateAll(nodes=>nodes.map(n=>n.src));
   assert.ok(urls.every(url=>products.some(p=>p.image&&new URL(p.image,'http://'+new URL(url).host).href===url)));
   if(out){
    const checks=await picker.locator('.sc-link-grid').evaluate(async(grid,expected)=>{
     const found=[...grid.querySelectorAll('button')];
     const bad=[];
     await Promise.all(found.map(async(button,i)=>{
      const item=expected[i];if(!item?.image)return;
      const expectedUrl=new URL(item.image,location.origin).href;
      const source=button.querySelector('img')?.src;
      const probe=new Image();probe.src=expectedUrl;
      try{await probe.decode();}catch{}
      if(source!==expectedUrl||probe.naturalWidth===0)bad.push({title:item.title,source,expectedUrl,naturalWidth:probe.naturalWidth});
     }));
     return {products:found.length,imageMismatches:bad};
    },products);
    console.log('IMAGE CHECK',width,JSON.stringify(checks));
   }
   for(const name of ['Spotify Premium (Öz hesabınız)','YouTube Premium']){
    const item=picker.locator('.sc-link-grid button').filter({hasText:name}).first();
    const title=item.locator('.sc-link-title');
    assert.equal(await title.evaluate(n=>getComputedStyle(n).webkitLineClamp),'2');
    assert.equal(await item.locator('small').evaluate(n=>n.scrollWidth<=n.clientWidth),true);
   }
   const last=picker.locator('.sc-link-grid button').last();
   await last.scrollIntoViewIfNeeded();
   const lastVisible=await last.evaluate(button=>button.getBoundingClientRect().bottom<=button.closest('.sc-link-picker').getBoundingClientRect().bottom);
   assert.equal(lastVisible,true);
   await picker.evaluate(panel=>{panel.scrollTop=0;});
   if(out)await page.screenshot({path:out+'/picker-'+width+'.png'});
   await search.fill('amazon');
   const before=(await supportCustomer(h.pool,{userId:'a'},'thread',{}, {id:threadId})).messages.length;
   await picker.locator('.sc-link-grid button').first().click();assert.equal(await textarea.inputValue(),'Sintetik izah');
   assert.equal((await supportCustomer(h.pool,{userId:'a'},'thread',{}, {id:threadId})).messages.length,before);
   await page.locator('.ps-compose button[type=submit]').click();
   await page.waitForFunction(()=>[...document.querySelectorAll('.ps-message')].some(row=>row.textContent.includes('Sintetik izah')));
   await page.waitForFunction(()=>[...document.querySelectorAll('.ps-message')].some(row=>row.textContent.includes('Amazon Prime Video')));
   const dims=await page.evaluate(()=>[document.documentElement.scrollWidth,document.documentElement.clientWidth]);assert.ok(dims[0]<=dims[1],JSON.stringify(dims));
   for(const kind of ['paid','completed','replacement','problem']){
    const card=kind==='problem'?page.locator('.ps-message').filter({has:page.locator('.mp-problem-report')}).first():page.locator('.mp-chat-order-message[data-order-chat$=":'+kind+'"]').first();
    await card.locator(kind==='problem'?'.sc-reply':'.mp-chat-order-reply').click();
    await page.locator('.sc-quote:not(.sc-problem-note)').waitFor();
    const body='Sintetik karta cavab '+kind+' '+width;await textarea.fill(body);
    if(out&&kind==='replacement')await page.screenshot({path:out+'/reply-'+width+'.png'});
    await page.locator('.ps-compose button[type=submit]').click();
    const quote=page.locator('.ps-message').filter({hasText:body}).locator('.sc-message-quote button,button.sc-message-quote');
    await quote.waitFor();await quote.click();
   }
   await page.getByRole('button',{name:'Məhsul və səhifə linki'}).click();
   await picker.getByRole('button',{name:'Səhifələr'}).click();
   const categories=picker.getByRole('heading',{name:'Kateqoriyalar',exact:true}).locator('..');
   const account=picker.getByRole('heading',{name:'Müştərinin səhifələri',exact:true}).locator('..');
   assert.deepEqual(await categories.locator('button').allTextContents(),directory.categories.map(item=>item.title));
   assert.equal(new Set(await account.locator('svg path').evaluateAll(paths=>paths.map(path=>path.getAttribute('d')))).size,6);
   if(out){
    await page.screenshot({path:out+'/pages-'+width+'.png'});
    await categories.getByRole('heading').scrollIntoViewIfNeeded();
    await page.screenshot({path:out+'/categories-'+width+'.png'});
   }
   await categories.getByRole('button',{name:'Hazır hesablar',exact:true}).click();
   await page.getByRole('button',{name:'Məhsul və səhifə linki'}).click();
   await picker.getByRole('button',{name:'Sifarişlərim'}).click();
   await textarea.fill('<strong>Sintetik HTML</strong>');
   const receipt=page.waitForResponse(r=>r.url().endsWith('/api/admin/community/support/send')&&r.request().postDataJSON()?.links?.some(ref=>ref.id==='orders'));
   await page.locator('.ps-compose button[type=submit]').click();
   const response=await receipt;assert.equal(response.status(),200);
   const {acceptedClientId}=await response.json();assert.ok(acceptedClientId);
   const messageSelector='[data-client-id="'+acceptedClientId+'"]:not([data-pending])';
   await page.locator(messageSelector+' .sc-link-chip').filter({hasText:'Sifarişlərim'}).waitFor();
   await page.close();
   const buyer=await browser.newPage({viewport:{width,height:850}});buyer.setDefaultTimeout(12000);
   await buyer.addInitScript(()=>{window.mirpanelAccountProfile={id:'a',user_id:'a',display_name:'Sintetik Müştəri'};});
   await buyer.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url()),path=url.pathname;
    if(url.origin!==h.base)return route.abort();
    if(path.startsWith('/api/community/support/')){
     const action=path.split('/').at(-1),body=request.postDataJSON()||{},query=Object.fromEntries(url.searchParams);
     try{
      if(action==='linkcatalog')return route.fulfill({json:directory});
      if(action==='availability')return route.fulfill({json:{online:false}});
      if(action==='events')return route.fulfill({status:503,json:{}});
      if(action==='adopt')return route.fulfill({json:{ok:true}});
      return route.fulfill({json:await supportCustomer(h.pool,{userId:'a'},action,body,query)});
     }catch(e){return route.fulfill({status:e.status||500,json:{error:e.message}});}
    }
    if(path==='/api/community/order-chat')return route.fulfill({json:{items:await adminOrderChatTimeline(h.pool,'a'),pending:[],accountId:'a',nextPage:null}});
    if(path.startsWith('/api/'))return route.fulfill({json:{authenticated:true,user:{id:'a',name:'Sintetik Müştəri'},profile:{user_id:'a',id:'a',display_name:'Sintetik Müştəri'}}});
    if(path.startsWith('/community-assets/')||path==='/profil')return route.continue();
    const relative=path==='/'?'index.html':path==='/mehsul'?'mehsul.page':path.startsWith('/mehsul/')?path.slice(1)+'.page':path.slice(1);
    if(relative.includes('..'))return route.abort();
    try{
     const ext=relative.split('.').at(-1),type=({html:'text/html',page:'text/html',js:'text/javascript',mjs:'text/javascript',css:'text/css',png:'image/png',webp:'image/webp',jpeg:'image/jpeg',jpg:'image/jpeg',svg:'image/svg+xml',json:'application/json'})[ext];
     return route.fulfill({body:await readFile(relative),contentType:type||'application/octet-stream'});
    }catch{return route.fulfill({status:404,body:''});}
   });
   await buyer.goto(h.base+'/');
   if(!await buyer.locator('#aiSupportToggle').count())await buyer.addScriptTag({url:h.base+'/support-widget.js'});
   await buyer.locator('#aiSupportToggle').click();
   const received=buyer.locator('.support-private-message .sc-link-chip').filter({hasText:'Amazon Prime Video'}).last();
   await received.waitFor();
   const linkedMessage=buyer.locator(messageSelector);
   await linkedMessage.getByText('<strong>Sintetik HTML</strong>',{exact:true}).waitFor();
   assert.equal(await linkedMessage.locator('.sc-bubble p strong').count(),0);
   assert.equal(await buyer.locator('.sc-link-toggle').count(),0);
   await buyer.waitForTimeout(350);
   if(out)await buyer.screenshot({path:out+'/customer-'+width+'.png',animations:'disabled'});
   for(const kind of ['paid','completed','replacement','problem']){
    const event=kind==='problem'?buyer.locator('.support-private-message').filter({has:buyer.locator('.mp-problem-own')}).first():buyer.locator('.mp-chat-order-with-reply[data-order-chat$=":'+kind+'"]').first();
    await event.dispatchEvent('contextmenu');await event.locator('.sc-message-menu').getByRole('button',{name:'Cavab ver'}).click();
    const body='Sintetik müştəri karta cavab '+kind+' '+width;
    await buyer.locator('.support-private-compose textarea').fill(body);
    await buyer.locator('.support-private-compose button[type=submit]').click();
    await buyer.locator('.support-private-message').filter({hasText:body}).locator('.sc-message-quote button,button.sc-message-quote').click();
   }
   const customerText=buyer.locator('.support-private-compose textarea');await customerText.fill('Sintetik saxlanan qaralama');
   const tabs=buyer.context().pages().length;
   await received.click();await buyer.waitForURL(/\/mehsul\/amazon-prime-video/);
   assert.equal(buyer.context().pages().length,tabs);
   await buyer.goBack();
   if(await buyer.locator('#aiSupportToggle').getAttribute('aria-expanded')!=='true')await buyer.locator('#aiSupportToggle').click();
   await buyer.waitForFunction(()=>document.querySelector('.support-private-compose textarea')?.value==='Sintetik saxlanan qaralama');
   await linkedMessage.locator('.sc-link-chip').filter({hasText:'Hazır hesablar'}).click();
   await buyer.waitForURL(/\/mehsul\?delivery=instant/);
   assert.equal(buyer.context().pages().length,tabs);
   await buyer.goBack();
   if(await buyer.locator('#aiSupportToggle').getAttribute('aria-expanded')!=='true')await buyer.locator('#aiSupportToggle').click();
   await buyer.waitForFunction(()=>document.querySelector('.support-private-compose textarea')?.value==='Sintetik saxlanan qaralama');
   await linkedMessage.locator('.sc-link-chip').filter({hasText:'Sifarişlərim'}).click();
   await buyer.waitForURL(/\/profil\?tab=sifarislerim/);
   await buyer.locator('#communityApp').waitFor();
   assert.equal(buyer.context().pages().length,tabs);
   await buyer.close();
  }
 }finally{await browser.close();await h.close();}
});
