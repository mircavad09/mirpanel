// PL-1: a customer with an open problem reads like every other conversation, and
// the payment can be returned from the problem window. Real server, synthetic data.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {createServer} from 'node:net';
import {pathToFileURL} from 'node:url';
import test from 'node:test';
import {startTeamShell} from '../../scripts/team-shell-harness.mjs';
import {supportCustomer} from '../../mirpanel-admin/community/private-support.mjs';
import {problemThanks} from '../../mirpanel-admin/community/support-problem-form.mjs';
import {adminDelivery,deliveryRecords} from '../../mirpanel-admin/community/order-delivery.mjs';

const green='rgb(34, 197, 94)',shots=process.env.MIRPANEL_PL1_SHOTS;
async function until(read,expected,label){
 for(let n=0;n<80;n++){const value=await read();if(value===expected)return;await new Promise(r=>setTimeout(r,100));}
 assert.equal(await read(),expected,label);
}
for(const width of [390,1280])test('problem conversation, notice card and refund at '+width+' px',{timeout:110000},async()=>{
 process.env.MIRPANEL_RUNTIME_ROLE='web';
 let thread;
 const probe=createServer();
 await new Promise((resolve,reject)=>probe.once('error',reject).listen(0,resolve));
 const {port}=probe.address();
 await new Promise(resolve=>probe.close(resolve));
 const h=await startTeamShell({port,prepare:async pool=>{
  thread=(await supportCustomer(pool,{userId:'a'},'start')).thread.id;
 }});
 const {chromium}=await import(process.env.MIRPANEL_PLAYWRIGHT?pathToFileURL(process.env.MIRPANEL_PLAYWRIGHT).href:'playwright');
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 if(shots)await mkdir(shots,{recursive:true});
 const {pool}=h,order=h.orders.ordinary;
 const rows=async(sql,args)=>(await pool.query(sql,args)).rows;
 const write=body=>supportCustomer(pool,{userId:'a'},'send',{threadId:thread,clientId:randomUUID(),body});
 const notify=()=>pool.query("select pg_notify('mirpanel_support_live',$1)",[JSON.stringify({thread})]);
 try{
  await adminDelivery(pool,h.security,'fixture-admin',order,{requestId:randomUUID(),line:0,quantity:1,message:'E-poçt: numune@example.com\nŞifrə: Test-Pass-123'});
  const [delivery]=await deliveryRecords(pool,[order]);
  const [{order_code:code,amount}]=await rows('select order_code,amount from public.payment_orders where id=$1',[order]);
  const paid=Number(amount).toFixed(2).replace('.',',')+' ₼';
  const page=await browser.newPage({viewport:{width,height:850},reducedMotion:'reduce'});page.setDefaultTimeout(9000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>new URL(route.request().url()).origin===h.base?route.continue():route.abort());
  assert.equal((await page.request.post(h.base+'/api/login',{headers:{origin:h.base},data:h.ownerLogin})).status(),200);
  // Only messages after the first summary are news for this browser.
  const listening=()=>page.waitForResponse(r=>r.url().includes('/support/summary')&&r.ok()).then(r=>r.finished());
  const opened=listening();
  await page.goto(h.base+'/admin.html#canli-destek',{waitUntil:'domcontentloaded'});await opened;
  const row=page.locator('.ps-thread[data-thread-id="'+thread+'"]'),preview=row.locator('.ps-thread-body > .ps-thread-line').nth(1).locator('> span').first();
  await row.waitFor();
  const cards=page.locator('.ps-alert[data-support-thread="'+thread+'"]');

  // 1. A new report: the customer's own words, not the automatic thanks after it.
  const message=randomUUID(),payload={kind:'report',description:'Hesab açılmır',files:[],orderCode:String(code),title:'Sınaq məhsulu',orderId:order,deliveryId:delivery.id,productLineId:order+':0:0'};
  await pool.query("insert into mirpanel_community.support_messages(id,thread_id,client_id,sender,body,problem_payload) values($1,$2,$1,'customer','Problem bildirişi',$3)",[message,thread,payload]);
  await pool.query(`insert into mirpanel_community.support_problem_reports(thread_id,request_id,message_id,prompt_id,subscription_id,user_id,order_id,product_line_id,delivery_id,description,files,product,order_code)
   values($1,$2,$2,$2,$4,'a',$3,$5,$4,'Hesab açılmır','[]','Sınaq məhsulu',$6)`,[thread,message,order,delivery.id,order+':0:0',String(code)]);
  await pool.query("insert into mirpanel_community.support_messages(id,thread_id,client_id,sender,body) values($1,$2,$1,'system',$3)",[randomUUID(),thread,problemThanks]);
  await pool.query("update mirpanel_community.support_threads set updated_at=clock_timestamp() where id=$1",[thread]);await notify();
  await until(()=>preview.innerText(),'Hesab açılmır','the report itself is shown');
  assert.match(await row.locator('.ps-problem-badge').innerText(),new RegExp('№'+code));
  // The owner's panel opens a fresh report by itself; close it and go on.
  await page.locator('dialog[open]').first().waitFor({timeout:2500}).then(()=>page.keyboard.press('Escape')).catch(()=>{});
  await page.locator('dialog[open]').waitFor({state:'detached'});
  await cards.first().click();
  await page.locator('.ps-compose').waitFor();
  await until(()=>row.locator('.ps-unread-count').count(),0,'reading clears the count');
  // Leave the conversation, so that the next message is unread.
  await page.evaluate(()=>history.replaceState(null,'',location.pathname+'#canli-destek'));
  const again=listening();await page.reload({waitUntil:'domcontentloaded'});await again;await row.waitFor();
  await page.waitForTimeout(500);
  assert.equal(await cards.count(),0,'an old message is not announced again');

  // 2. Every later message is announced once and becomes the visible last message.
  await write('İkinci mesajım budur');await notify();
  await until(()=>preview.innerText(),'İkinci mesajım budur','the last message is visible while the problem is open');
  await until(()=>cards.count(),1,'one card');
  await notify();await page.waitForTimeout(700);assert.equal(await cards.count(),1,'one message, one card');
  assert.match(await cards.innerText(),/İkinci mesajım budur/);assert.match(await cards.innerText(),new RegExp('Sınaq məhsulu · №'+code));assert.match(await cards.innerText(),/Sintetik Müştəri/);
  const count=row.locator('.ps-unread-count');
  assert.equal(await count.innerText(),'1');
  assert.equal(await count.evaluate(el=>getComputedStyle(el).backgroundColor),green);
  assert.equal(await row.locator('.ps-thread-time').evaluate(el=>getComputedStyle(el).color),green);
  await page.locator('.ps-thread').first().scrollIntoViewIfNeeded();
  if(shots)await page.screenshot({path:shots+'/siyahi-ve-kart-'+width+'.png'});
  await cards.click();await page.locator('.ps-compose').waitFor();

  // 3. Our answer: grey ticks, blue after the customer reads, without a reload.
  const claim=page.getByRole('button',{name:/Söhbəti götür|Götür/});if(await claim.count())await claim.first().click();
  await until(()=>row.locator('.ps-unread-count').count(),0,'opening the card reads the conversation');
  await page.locator('.ps-compose textarea').fill('Yoxlayırıq');
  await page.waitForFunction(()=>document.querySelector('.ps-compose button[type=submit]')?.disabled===false);
  await page.locator('.ps-compose').evaluate(form=>form.requestSubmit());
  await page.evaluate(()=>{window.pl1Kept=true;});
  const tick=row.locator('.ps-list-tick');
  await until(async()=>/Siz:\s*Yoxlayırıq/.test(await preview.textContent()),true,'our answer');
  await until(()=>tick.getAttribute('class'),'ps-list-tick','not read yet');
  const grey=await tick.evaluate(el=>getComputedStyle(el).color);
  const last=(await rows('select max(seq)::text seq from mirpanel_community.support_messages where thread_id=$1',[thread]))[0].seq;
  await supportCustomer(pool,{userId:'a'},'read',{threadId:thread,seq:last});
  await until(()=>tick.getAttribute('class'),'ps-list-tick is-read','read');
  assert.notEqual(await tick.evaluate(el=>getComputedStyle(el).color),grey);
  assert.equal(await page.evaluate(()=>window.pl1Kept),true,'without a reload');

  // 4. Refund from the problem window; "Geri" keeps the window as it was.
  await page.locator('.ps-log').getByRole('button',{name:/Sifarişi aç/}).evaluate(button=>button.click());
  const problem=page.locator('dialog.problemStockDialog'),refund=problem.getByRole('button',{name:'Ödənişi geri qaytar',exact:true});
  await refund.waitFor().catch(async e=>{console.log('DIALOGS',await page.locator('dialog[open]').allInnerTexts());if(shots)await page.screenshot({path:shots+'/dbg-'+width+'.png'});throw e;});
  const box=async locator=>locator.boundingBox();
  const works=await box(problem.getByRole('button',{name:/Hesab işləyir/})),broken=await box(problem.getByRole('button',{name:/xarabdır/})),third=await box(refund);
  assert(third.y>=Math.max(works.y+works.height,broken.y+broken.height),'below the two buttons');
  const middle=(Math.min(works.x,broken.x)+Math.max(works.x+works.width,broken.x+broken.width))/2;
  assert(Math.abs(third.x+third.width/2-middle)<=2,'centered');
  assert.match(await refund.evaluate(el=>getComputedStyle(el).backgroundColor),/rgba\(0, 0, 0, 0\)|transparent/);
  if(shots)await page.screenshot({path:shots+'/problem-'+width+'.png'});
  await refund.click();
  const dialog=page.locator('dialog.refundDialog');
  await dialog.getByRole('heading',{name:'Ödəniş geri qaytarılsın?'}).waitFor();
  await dialog.getByRole('button',{name:paid+' geri qaytar'}).waitFor();
  await dialog.getByRole('button',{name:'Geri',exact:true}).click();
  await dialog.waitFor({state:'detached'});assert.equal(await problem.count(),1);assert.equal(await refund.isVisible(),true);
  await refund.click();await dialog.getByRole('button',{name:paid+' geri qaytar'}).waitFor();
  await dialog.locator('input[name=amount]').fill('2,00');
  await dialog.getByLabel('Səbəb (istəyə görə)').fill('Sınaq səbəbi');
  const confirm=dialog.getByRole('button',{name:'2,00 ₼ geri qaytar'});
  await page.waitForFunction(()=>document.querySelector('.refundDialog button[type=submit]')?.disabled===false);
  if(shots)await page.screenshot({path:shots+'/legv-problemden-'+width+'.png'});
  await confirm.click();
  await dialog.waitFor({state:'detached'});await problem.waitFor({state:'detached'});
  await until(()=>row.locator('.ps-problem-badge').count(),0,'the problem is closed in the list');
  assert.equal((await rows('select count(*)::int n from mirpanel_community.support_problem_reports where resolved_at is null'))[0].n,0);
  assert.equal((await rows("select cents::int from mirpanel_community.wallet_ledger where request_id=$1 and kind='purchase_refund'",[order]))[0].cents,200);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.deepEqual(errors,[]);

  // 5. Permissions are decided by the server.
  if(width===1280){
   for(const path of ['/refund-dialog.css','/completed-order-refund.js','/cancellation-message-form.js'])
    for(const prefix of ['','/community-assets']){const res=await page.request.get(h.base+prefix+path+'?v=pl-1');assert.equal(res.status(),200,prefix+path);assert.match(res.headers()['content-type'],path.endsWith('.css')?/text\/css/:/javascript/);}
   const other=h.orders.unlimited,url=h.base+'/api/team/panel/admin/payment-orders/'+other+'/completed-refund';
   await adminDelivery(pool,h.security,'fixture-admin',other,{requestId:randomUUID(),line:0,quantity:1,message:'Sintetik təhvil'});
   for(const [login,password,status] of [['qa.staff','Synthetic-staff-1',200],['qa.seller.b','Synthetic-seller-2',403]]){
    const ctx=await browser.newContext(),api=ctx.request;
    assert.equal((await api.post(h.base+'/api/login',{headers:{origin:h.base},data:{username:login,password}})).status(),200);
    const csrf=(await (await api.get(h.base+'/api/team/me')).json()).csrfToken;
    const post=data=>api.post(url,{headers:{origin:h.base,'x-csrf-token':csrf},data});
    assert.equal((await api.get(url)).status(),status,login);
    const lines=[{index:0,quantity:1}];
    assert.equal((await post({quote:true,lines})).status(),status);
    assert.equal((await post({quote:true,lines,refundCents:1})).status(),403,login+' cannot choose the amount');
    await ctx.close();
   }
  }
  await page.close();
 }finally{await browser.close();await h.close();}
});
