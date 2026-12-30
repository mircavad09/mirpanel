import assert from 'node:assert/strict';
import test from 'node:test';
import * as links from '../../mirpanel-admin/community/support-links.mjs';

test('legacy support transcripts render typed links as text while keeping genuine quotes', async()=>{
 const refs=[{type:'product',id:'test-product'},{type:'page',id:'orders'},{type:'category',id:'shortcut:apps'}];
 const row={id:'message',body:'',orderReply:{links:refs}};
 const withQuote={...row,body:'Test',orderReply:{id:'order',body:'Sifariş №971',links:refs}};
 const deleted={...row,deleted_at:'2026-12-22T10:00:00Z'};
 const original={messages:[row,deleted],changes:[withQuote]};
 const load=async()=>({products:[{id:'test-product',title:'Sınaq məhsulu'}]});
 assert.equal(typeof links.legacySupportTranscript,'function');
 const result=await links.legacySupportTranscript(original,load);
 const lines=['Sınaq məhsulu: https://mirpanel.com/mehsul/test-product','Sifarişlərim: https://mirpanel.com/profil?tab=sifarislerim','Tətbiqlər: https://mirpanel.com/kateqoriyalar'];
 assert.equal(result.messages[0].body,lines.join('\n'));
 assert.equal(result.messages[0].orderReply,null);
 assert.deepEqual(result.changes[0].orderReply,{id:'order',body:'Sifariş №971'});
 assert.equal(result.changes[0].body,['Test',...lines].join('\n'));
 assert.equal(result.messages[1].body,'');
 assert.equal(row.body,'');
 assert.deepEqual(row.orderReply.links,refs);
});

import {execFileSync} from 'node:child_process';
import {readFile,mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {startTeamShell} from '../../scripts/team-shell-harness.mjs';
import {makePublicAuth} from '../../mirpanel-admin/community/public-auth.mjs';
import {supportCustomer} from '../../mirpanel-admin/community/private-support.mjs';
import {orderChatHistory} from '../../mirpanel-admin/community/order-chat.mjs';

test('staff send to real customer transcript: link versions, retry and navigation',{timeout:105000},async()=>{
 process.env.MIRPANEL_RUNTIME_ROLE='web';
 let id;
 const h=await startTeamShell({prepare:async pool=>{
  id=(await supportCustomer(pool,{userId:'a'},'start')).thread.id;
  await supportCustomer(pool,{userId:'a'},'send',{threadId:id,clientId:crypto.randomUUID(),body:'Sintetik müştəri müraciəti'});
 }});
 const {chromium}=await import(process.env.MIRPANEL_PLAYWRIGHT?pathToFileURL(process.env.MIRPANEL_PLAYWRIGHT).href:'playwright');
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 const shots=process.env.MIRPANEL_SUPPORT_Y3_SHOTS;
 const historical=process.env.MIRPANEL_SUPPORT_OLD_REF;
 if(shots)await mkdir(shots,{recursive:true});
 try{
  const password='Synthetic-Y3-Customer';
  const auth=makePublicAuth(h.pool,{origin:h.base,secret:h.authSecret,clientId:'synthetic',clientSecret:'synthetic'},async()=>{}, {enqueue:async()=>{}});
  const hash=await (await auth.$context).password.hash(password);
  await h.pool.query('insert into account(id,"accountId","providerId","userId",password,"updatedAt") values($1,\'a\',\'credential\',\'a\',$2,now())',[crypto.randomUUID(),hash]);
  const launcher=await fetch(h.base+'/community-assets/private-support-customer.js?v=support-y-1',{redirect:'manual'});
  assert.equal(launcher.status,307);
  assert.equal(launcher.headers.get('location'),'/community-assets/private-support-customer.js?v=kl-1');
  const directory=await (await fetch(h.base+'/api/community/support/linkcatalog')).json();
  const code=(await h.pool.query('select order_code from public.payment_orders where id=$1',[h.orders.ordinary])).rows[0].order_code;
  const card=(await orderChatHistory(h.pool,'a',{focus:String(code)})).items.find(x=>x.kind==='paid');
  assert(card);
  const choices=[directory.products.find(p=>p.id==='prime'),directory.pages.find(p=>p.id==='orders'),directory.categories.find(p=>p.id==='shortcut:game')||directory.categories[0]];
  for(const width of [390,1280].filter(width=>!process.env.MIRPANEL_Y3_WIDTH||width===Number(process.env.MIRPANEL_Y3_WIDTH))){
   if(width!==390)await h.pool.query('update mirpanel_community.support_threads set assigned_to=null where id=$1',[id]);
   const viewport={width,height:850};
   console.log('Link check width',width);
   const customer=await browser.newPage({viewport}),staff=await browser.newPage({viewport});
   for(const page of [customer,staff])page.setDefaultTimeout(8500);
   const requests=[];
   const assetChecks=[],pageErrors=[];
   staff.on('pageerror',e=>pageErrors.push(e.message));
   staff.on('console',m=>{if(m.type()==='error')pageErrors.push(m.text());});
   staff.on('requestfailed',r=>{if(r.url().includes('support'))assetChecks.push([new URL(r.url()).pathname,r.failure()?.errorText]);});
   staff.on('response',res=>{if(/support.*\.(?:js|css)|team-i18n\.js/.test(res.url()))assetChecks.push([new URL(res.url()).pathname,res.status()]);});
   staff.on('response',res=>{if(res.request().method()==='POST')requests.push([new URL(res.url()).pathname,res.status()]);});
   const signIn=await customer.request.post(h.base+'/api/auth/sign-in/email',{headers:{origin:h.base},data:{email:'a@example.test',password}});
   assert.equal(signIn.status(),200);
   const operator=width===390?h.ownerLogin:{username:'qa.staff',password:'Synthetic-staff-1'};
   assert.equal((await staff.request.post(h.base+'/api/login',{headers:{origin:h.base},data:operator})).status(),200);
   let mode='modern',catalogDelay=null,pendingCatalog=false,versionMismatch=false;
   const historicalSources=new Map();
   if(historical)for(const file of ['private-support-customer.js','support-chat-ui.js']){
    historicalSources.set(file,execFileSync('git',['show',historical+':mirpanel-admin/community/public/'+file],{encoding:'utf8'}));
   }
   await customer.route('**/*',async route=>{
    const url=new URL(route.request().url()),path=url.pathname;
    if(url.origin!==h.base)return route.abort();
    if(path==='/y3-buyer'){versionMismatch=false;return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><body style="background:#111;color:#eee"><h1>MirPanel · Sintetik sınaq</h1><script>window.mirpanelAccountProfile={id:"a",user_id:"a"};</script><script src="/support-widget.js"></script>'});}
    if(path==='/api/community/support/linkcatalog'&&catalogDelay){
     pendingCatalog=true;await catalogDelay;return route.fulfill({status:503,json:{error:'synthetic outage'}});
    }
    if(['/api/community/support/thread','/api/community/support/session'].includes(path)){
     if(mode==='baseline')url.searchParams.set('typedLinks','1');
     if(versionMismatch){const result=await route.fetch();return route.fulfill({response:result,headers:{...result.headers(),'x-mirpanel-chat-version':'future-release'}});}
     if(mode==='baseline')return route.continue({url:url.href});
    }
    if(path.startsWith('/community-assets/')&&mode!=='modern'&&historicalSources.has(path.split('/').at(-1))){
     return route.fulfill({contentType:'text/javascript',body:historicalSources.get(path.split('/').at(-1))});
    }
    if(/^\/[a-z0-9-]+\.(?:js|mjs|css)$/.test(path)){
     try{return route.fulfill({body:await readFile(path.slice(1)),contentType:path.endsWith('.css')?'text/css':'text/javascript'});}catch{}
    }
    return route.continue();
   });
   await staff.context().route('**/*',route=>{
    const url=new URL(route.request().url());
    return url.origin===h.base?route.continue():url.origin==='https://mirpanel.com'&&route.request().isNavigationRequest()?route.fulfill({body:'Sintetik keçid'}):route.abort();
   });
   const threadSelector='.ps-thread[data-thread-id="'+id+'"]';
   await staff.goto(h.base+(width===390?'/admin.html#canli-destek':'/team'),{waitUntil:'domcontentloaded'});
   if(width!==390){
    await staff.waitForFunction(()=>window.mirpanelPrivateSupportAdmin===true).catch(async e=>{
     console.log('Support bootstrap URL and DOM',staff.url(),assetChecks,pageErrors,await staff.locator('.ps-status').allTextContents());
     throw e;
    });
    await staff.locator('#adminSidebar [data-view="liveSupport"]').click();
   }
   await staff.locator(threadSelector).click();
   const textarea=staff.locator('.ps-compose textarea');
   const picker=staff.locator('.sc-link-picker');
   async function send(count,body,items=choices.slice(0,count)){
    await staff.bringToFront();
    if(body)await textarea.fill(body);
    for(const item of items){
     await staff.getByRole('button',{name:'Məhsul və səhifə linki'}).click();
     if(item.type==='product'){
      await picker.getByRole('button',{name:'Məhsullar',exact:true}).click();
      await picker.getByRole('searchbox').fill(item.title);
     }else await picker.getByRole('button',{name:'Səhifələr',exact:true}).click();
     await picker.locator('button[data-link-id="'+item.id+'"]').click();
    }
    const receipt=staff.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/support/send')&&r.request().postDataJSON()?.links?.length===count);
    // A live refresh redraws the form: found in one step and submitted in the next, it could already be off the page,
    // where a submit is silently dropped. Finding the enabled button and submitting are one step in the page.
    await staff.waitForFunction(()=>{const form=document.querySelector('.ps-compose');if(form?.querySelector('button[type=submit]')?.disabled!==false)return false;form.requestSubmit();return true;});
    const result=await receipt.catch(async error=>{
     console.log('Synthetic send diagnostics',width,requests,await staff.locator('.ps-status,.ps-send-state').allTextContents());
     throw error;
    });
    assert.equal(result.status(),200);
    const {acceptedClientId}=await result.json();
    return '[data-client-id="'+acceptedClientId+'"]:not([data-pending])';
   }
   const openBuyer=async()=>{
    await customer.goto(h.base+'/y3-buyer',{waitUntil:'domcontentloaded'});
    const toggle=customer.locator('#aiSupportToggle');
    if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.evaluate(button=>button.click());
   };
   const probe=await send(1,'Oxunma sınağı '+width);
   const tick=staff.locator(probe+' .sc-receipt');
   await tick.waitFor();
   assert.equal(await tick.getAttribute('aria-label'),'Göndərildi');
   const cardTick=staff.locator('[data-order-chat="'+card.id+'"] .mp-chat-order-receipt');
   await cardTick.waitFor();
   if(width===390)assert.equal(await cardTick.getAttribute('aria-label'),'Çatdırıldı');
   if(shots)await staff.screenshot({path:shots+'/grey-'+width+'.png'});
   const buyerReady=customer.waitForResponse(r=>r.url().includes('/api/community/support/session')&&r.ok());
   await openBuyer();await buyerReady;
   await staff.locator(probe+' .sc-receipt.is-read').waitFor();
   await customer.locator('[data-order-chat="'+card.id+'"]').evaluate(el=>el.scrollIntoView({block:'center'}));
   await staff.locator('[data-order-chat="'+card.id+'"] .mp-chat-order-receipt.is-read').waitFor();
   assert.equal(await tick.evaluate(el=>getComputedStyle(el).color),'rgb(59, 158, 255)');
   if(shots)await staff.screenshot({path:shots+'/blue-'+width+'.png'});
   const first=await send(1,'');
   console.log('Link check: sent one item',width);
   const one=customer.locator(first);
   await one.locator('.sc-link-chip').waitFor();
   assert.equal(await one.locator('.sc-message-quote').count(),0);
   assert.equal(await one.locator('p').count(),0);
   assert.equal(await one.locator('.sc-bubble').evaluate(n=>getComputedStyle(n).backgroundColor),'rgba(0, 0, 0, 0)');
   const second=await send(3,'Sintetik izah '+width);
   console.log('Link check: sent three items',width);
   const row=customer.locator(second);
   await row.locator('.sc-link-chip').nth(2).waitFor();
   assert.equal(await row.locator('.sc-link-chip').count(),3);
   if(shots)await customer.screenshot({path:shots+'/new-'+width+'.png'});
   const legacy=await (await customer.request.get(h.base+'/api/community/support/thread?id='+id)).json();
   const displayed=legacy.messages.find(m=>second.includes(m.client_id));
   assert.equal(displayed.orderReply,null);
   assert.match(displayed.body,/Sifarişlərim: https:\/\/mirpanel\.com\/profil\?tab=sifarislerim/);
   const saved=await (await customer.request.get(h.base+'/api/community/support/thread?typedLinks=1&id='+id)).json();
   assert.equal(saved.messages.find(m=>second.includes(m.client_id)).body,'Sintetik izah '+width);

   const links=staff.locator(second+' .sc-link-chip');
   await links.nth(2).waitFor().catch(async error=>{
    if(shots)await staff.screenshot({path:shots+'/staff-debug-'+width+'.png'});
    console.log(width,'staff diagnostics',await staff.evaluate(()=>({
     pathname:location.pathname,
     status:document.querySelector('.ps-status')?.textContent,
     messages:[...document.querySelectorAll('.ps-message[data-client-id]')].map(row=>[row.dataset.clientId,row.querySelector('.sc-link-list')?.textContent,row.getBoundingClientRect().height]),
     linkCount:document.querySelectorAll('.ps-message .sc-link-chip').length
    })));
    throw error;
   });
   if(shots)await staff.screenshot({path:shots+'/staff-'+width+'.png'});
   for(const item of [choices[0],choices[2]]){
    const anchor=links.filter({hasText:item.title});
    assert.equal(await anchor.getAttribute('href'),new URL(item.href,'https://mirpanel.com').href);
    assert.equal(await anchor.getAttribute('target'),'_blank');
    assert.equal(await anchor.getAttribute('rel'),'noopener');
    const popup=staff.context().waitForEvent('page',{timeout:7000});
    await anchor.evaluate(link=>link.click());const opened=await popup;
    await opened.waitForURL(new URL(item.href,'https://mirpanel.com').href,{waitUntil:'domcontentloaded'});
    await opened.close();
   }
   await staff.bringToFront();
   await links.filter({hasText:'Sifarişlərim'}).evaluate(button=>button.click());
   await staff.locator('dialog[open]').waitFor();
   await staff.keyboard.press('Escape');
   const profile=directory.pages.find(p=>p.id==='profile');
   const profileRow=await send(1,'',[profile]);
   await staff.locator(profileRow+' .sc-link-chip').evaluate(button=>button.click());
   await staff.locator('.ps-profile-panel[open]').waitFor();
   await staff.keyboard.press('Escape');

   if(historical){
    mode='baseline';await openBuyer();
    const quote=customer.locator(first+' .sc-message-quote');
    await quote.waitFor();assert.equal((await quote.textContent()).trim(),'');
    if(shots)await customer.screenshot({path:shots+'/old-broken-'+width+'.png'});
    mode='legacy';await openBuyer();
    await customer.locator(first+' a[href^="https://mirpanel.com/mehsul/"]').waitFor();
    assert.equal(await customer.locator(first+' .sc-message-quote').count(),0);
    if(shots)await customer.screenshot({path:shots+'/old-fixed-'+width+'.png'});
    mode='modern';
   }

   let releaseCatalog;
   catalogDelay=new Promise(resolve=>{releaseCatalog=resolve;});
   await openBuyer();
   await row.getByText('Link yüklənir…',{exact:true}).waitFor();
   assert(pendingCatalog);
   catalogDelay=null;releaseCatalog();
   const retry=row.getByRole('button',{name:'Link açılmadı. Yenidən yoxla'});
   await retry.waitFor();
   await customer.evaluate(()=>window.dispatchEvent(new Event('online')));
   await retry.click();
   await row.locator('.sc-link-chip').nth(2).waitFor();
   assert.equal(await row.locator('.sc-link-chip').count(),3);
   const draft=customer.locator('.support-private-compose textarea');
   await draft.fill('Saxlanacaq qaralama '+width);
   versionMismatch=true;
   await customer.evaluate(()=>window.dispatchEvent(new Event('online')));
   const refresh=customer.getByRole('button',{name:'Çat yeniləndi · Yenilə'});
   await refresh.waitFor();
   await Promise.all([customer.waitForEvent('domcontentloaded'),refresh.evaluate(button=>button.click())]);
   await customer.waitForFunction(v=>document.querySelector('.support-private-compose textarea')?.value===v,'Saxlanacaq qaralama '+width);
   assert.equal(await customer.locator('#aiSupportToggle').getAttribute('aria-expanded'),'true');
   await row.getByRole('button',{name:/Sifarişlərim/}).click();
   await customer.waitForURL(/\/profil\?tab=sifarislerim/);
   assert.equal(customer.context().pages().length,1);
   await staff.close();await customer.close();
  }
 }finally{await browser.close();await h.close();}
});

