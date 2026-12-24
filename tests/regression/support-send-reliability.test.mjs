import test from 'node:test';
import assert from 'node:assert/strict';
import {supportOutbox} from '../../mirpanel-admin/community/public/support-outbox.js';

test('three bounded retries keep the same client ID and can be restarted manually',async()=>{
 const delays=[],attempts=[];let fail=true;
 const box=supportOutbox({sleep:async ms=>delays.push(ms),transmit:async item=>{
  attempts.push(item.id);if(fail)throw Error('offline');return {};
 },accepted:async()=>{}});
 const item=box.enqueue({threadId:'first',body:'Synthetic reply'});
 await box.idle();
 assert.deepEqual(delays,[1000,3000,7000]);
 assert.deepEqual(attempts,Array(4).fill(item.id));
 assert(item.failed);
 fail=false;box.retry(item.id);await box.idle();
 assert.equal(attempts.at(-1),item.id);
 assert.equal(box.items.size,0);
});

test('page exit hands queued requests to the browser once and leaves in-flight sends alone',async()=>{
 let release;const slow=new Promise(resolve=>release=resolve),exits=[];
 const box=supportOutbox({transmit:()=>slow,accepted:async()=>{},exitSend:item=>exits.push(item.id)});
 const first=box.enqueue({threadId:'first'}),second=box.enqueue({threadId:'first'});
 await new Promise(resolve=>setImmediate(resolve));
 assert(first.sending);
 box.flush();box.flush();
 assert.deepEqual(exits,[second.id]);
 release();await box.idle();
});

test('ready messages enter the network before an earlier response or browser close',async()=>{
 let release;const reply=new Promise(resolve=>release=resolve),started=[];
 const box=supportOutbox({startReady:true,transmit:item=>{started.push(item.id);return reply;},accepted:async()=>{}});
 const first=box.enqueue({threadId:'same',payload:{}}),second=box.enqueue({threadId:'same',payload:{}});
 assert.deepEqual(started,[first.id,second.id]);
 release();await box.idle();
});
const initial=await import('node:http');
const {readFile,mkdir}=await import('node:fs/promises');
const {pathToFileURL}=await import('node:url');
const hasDatabase=Boolean(process.env.MIRPANEL_SHOP_TEST_PORT);

test('real support writes survive a slow response, switching threads, and closing the tab',{timeout:110000,skip:!hasDatabase},async()=>{
 const {supportAdminFixture}=await import('../../scripts/support-admin-fixture.mjs');
 const {supportStaff,supportCustomer}=await import('../../mirpanel-admin/community/private-support.mjs');
 const pw=process.env.MIRPANEL_PLAYWRIGHT;
 const {chromium}=await import(pw?pathToFileURL(pw).href:'playwright');
 const fixture=await supportAdminFixture();
 const requests=[];let browser;
 const server=initial.createServer(async(req,res)=>{
  const u=new URL(req.url,'http://local'),route=u.pathname;
  const json=(data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
  try{
   if(route==='/api/session')return json({csrfToken:'fixture'});
   if(route.endsWith('/events'))return res.writeHead(503).end();
   if(route.endsWith('/adopt'))return json({authenticated:true});
   const isAdmin=route.startsWith('/api/admin/community/support/'),isStaff=route.startsWith('/api/community/support/staff/');
   if(isAdmin||isStaff||route.startsWith('/api/community/support/')){
    let raw='';for await(const chunk of req)raw+=chunk;
    const input=raw?JSON.parse(raw):{},action=route.split('/').at(-1),query=Object.fromEntries(u.searchParams);
    if(action==='send'){
     requests.push({id:input.clientId,body:input.body});
     await new Promise(resolve=>setTimeout(resolve,550));
     if(input.body==='Sinaq: Getmedi'&&requests.filter(p=>p.body===input.body).length<=4)return json({error:'Fixture offline'},503);
    }
    const result=isAdmin||isStaff?await supportStaff(fixture.pool,isStaff?'staff':'owner',action,input,query):
     await supportCustomer(fixture.pool,{userId:'a'},action,input,query);
    if(action==='send'&&input.body==='Sinaq: cavab itdi'&&requests.filter(p=>p.body===input.body).length===1)return json({error:'Lost response'},503);
    return json(result);
   }
   if(['/owner','/employee','/customer'].includes(route)){
    const script=route==='/owner'?'<section id="liveSupportView"></section><script type="module" src="/admin-private-support.js"></script>':
     route==='/employee'?'<section id="privateSupportStaff"></section><script type="module" src="/community-assets/private-support-staff.js"></script>':
     '<script src="/support-widget.js"></script>';
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
    return res.end('<!doctype html><meta name="viewport" content="width=device-width"><body style="background:#101112;color:white">'+script);
   }
   if(!/^\/(?:community-assets\/)?[a-z0-9.-]+$/.test(route))return res.writeHead(404).end();
   const file=route.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+route.slice(18):
    ['/admin-private-support.js','/team-i18n.js'].includes(route)?'mirpanel-admin/public'+route:route.slice(1);
   const asset=await readFile(file);
   res.writeHead(200,{'Content-Type':route.endsWith('.css')?'text/css':route.endsWith('.svg')?'image/svg+xml':'text/javascript'});res.end(asset);
  }catch(error){if(req.url.endsWith('/send'))console.error('fixture send failure',error.status,error.message);if(!res.headersSent)json({error:error.code==='ENOENT'?'Asset unavailable':error.message},error.status||(error.code==='ENOENT'?404:500));}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 const count=async body=>Number((await fixture.pool.query('select count(*) n from support_messages where body=$1',[body])).rows[0].n);
 async function written(body,n=1){
  for(let i=0;i<60;i++){if(await count(body)===n)return;await new Promise(resolve=>setTimeout(resolve,100));}
  assert.equal(await count(body),n,body+' attempts='+requests.filter(r=>r.body===body).length);
 }
 try{
  browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
  const output=process.env.MIRPANEL_SEND_SHOTS;if(output)await mkdir(output,{recursive:true});
  for(const [role,width,thread] of [['employee',390,'b'],['owner',1280,'c'],['customer',390,'a']]){
   const page=await browser.newPage({viewport:{width,height:840}});page.setDefaultTimeout(18000);
   page.on('dialog',d=>d.accept());
   await page.goto(base+'/'+role+(role==='owner'?'#canli-destek':''));
   if(role==='customer')await page.locator('#aiSupportToggle').click();
   else await page.locator('[data-thread-id="'+fixture.ids[thread]+'"]').click();
   const input=page.locator(role==='customer'?'.support-private-compose textarea':'.ps-compose textarea');
   const send=page.getByRole('button',{name:role==='customer'?'Mesajı göndər':'Cavabı göndər',exact:true});
   const body='Sinaq: '+role;
   await input.fill(body);await send.click();
   await page.locator('[data-pending]').filter({hasText:body}).getByText('⏳ göndərilir',{exact:true}).waitFor();
   assert.equal(await input.inputValue(),'');
   if(role==='employee'){
    await page.getByRole('button',{name:'Söhbət siyahısına qayıt'}).click();
    await page.locator('[data-thread-id="'+fixture.ids.d+'"]').click();
    await written(body);
    assert.equal(await page.locator('.ps-log').getByText(body,{exact:true}).count(),0);
    await page.getByRole('button',{name:'Söhbət siyahısına qayıt'}).click();
    await page.locator('[data-thread-id="'+fixture.ids.b+'"]').click();
    await input.waitFor();
   }
   if(role==='owner'||role==='employee'){
    const failing=role==='owner'?'Sinaq: Getmedi':'Sinaq: cavab itdi';
    await input.fill(failing);await send.click();
    if(role==='owner'){
     await page.getByText('1 mesaj göndərilmədi',{exact:true}).waitFor({timeout:22000});
     assert.equal(requests.filter(r=>r.body===failing).length,4);
     if(output)await page.screenshot({path:output+'/desktop.png'});
     await page.getByRole('button',{name:'↻ Yenidən göndər',exact:true}).click();
    }
    await written(failing);
    await page.locator('[data-client-id]:not([data-pending])').filter({hasText:failing}).locator('.sc-receipt').waitFor();
    assert.equal(new Set(requests.filter(r=>r.body===failing).map(r=>r.id)).size,1);
    assert.equal(await count(failing),1);
   }
   for(const tail of ['in-flight','queued']){
    await input.fill(body+' '+tail);await send.click();
   }
   await page.locator('[data-pending]').filter({hasText:body+' queued'}).waitFor();
   // The pending DOM is painted before the async CSRF fetch and keepalive POST.
   // Close only after the first send is actually in flight, not while the UI is drawing.
   const deadline=Date.now()+4000;
   while(!requests.some(r=>r.body===body+' in-flight')&&Date.now()<deadline)await new Promise(r=>setTimeout(r,10));
   assert.ok(requests.some(r=>r.body===body+' in-flight'));
   if(role==='employee'&&output)await page.screenshot({path:output+'/mobile.png'});
   const closed=page.waitForEvent('close');
   await page.close({runBeforeUnload:true});
   await closed;
   await Promise.all(['in-flight','queued'].map(tail=>written(body+' '+tail)));
  }
 }finally{
  await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await fixture.close();
 }
});
