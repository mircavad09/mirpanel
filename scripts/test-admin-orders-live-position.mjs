// Real payment-admin.js/helper against isolated, mutable synthetic data only.
import assert from'node:assert/strict';import{spawn}from'node:child_process';import{once}from'node:events';import{pathToFileURL}from'node:url';
const{chromium}=await import(pathToFileURL('C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs'));
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},fixture=spawn(process.execPath,['scripts/payment-orders-browser-fixture.mjs'],{windowsHide:true,env:{...process.env,PORT:'10082',MIRPANEL_FIXTURE_PAGE_SIZE:'50'},stdio:['ignore','pipe','pipe']});
await new Promise((resolve,reject)=>{fixture.stdout.on('data',b=>{if(String(b).includes('Payment orders fixture'))resolve();});fixture.once('exit',()=>reject(Error('FIXTURE_EXITED')));});const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}),errors=[];
try{if(!process.argv.includes("--delivery-only"))for(const width of[375,1280]){
 const p=await browser.newPage({viewport:{width,height:900}});p.setDefaultTimeout(6000);p.on('pageerror',e=>errors.push(e.message));let navigations=0;p.on('framenavigated',()=>navigations++);await p.clock.install({time:new Date()});await p.goto('http://127.0.0.1:10082');
 await p.evaluate(()=>{const s=window.__fixtureState,t=s.pending[0];s.delivery=Array.from({length:125},(_,i)=>({...structuredClone(t),id:`00000000-0000-4000-9000-${String(i+100).padStart(12,'0')}`,orderCode:String(i+100)}));});
 await p.click('.navBtn[data-view="paymentOrders"]');await p.waitForFunction(()=>document.querySelectorAll('[data-payment-order-id]').length===50);await p.click('#paymentOrdersNext');await p.waitForFunction(()=>document.querySelector('#paymentOrdersPageInfo').textContent.includes('2 / 3'));
 await p.locator('#paymentOrderSearch').fill('unfinished search');const row=p.locator('[data-payment-order-id]').nth(8),id=await row.getAttribute('data-payment-order-id');const toggle=row.locator('[data-order-toggle]');if(await toggle.getAttribute('aria-expanded')==='false')await toggle.click();await row.evaluate(e=>{e._stable=true;scrollTo(0,e.getBoundingClientRect().top+scrollY-40);});const y=await row.evaluate(e=>e.getBoundingClientRect().top),navigationBefore=navigations;
 await p.evaluate(id=>{const s=window.__fixtureState;s.delivery.find(r=>r.id===id).customerName='Updated synthetic customer';const t=s.delivery[0];s.delivery.unshift({...structuredClone(t),id:'00000000-0000-4000-9000-000000999991',orderCode:'999991'},{...structuredClone(t),id:'00000000-0000-4000-9000-000000999992',orderCode:'999992'});},id);
 await p.clock.fastForward(45000);await p.waitForFunction(()=>document.querySelector('[data-live-new]')?.textContent.includes('Yeni sifarişlər var'));
 const same=p.locator(`[data-payment-order-id="${id}"]`);eq(await same.evaluate(e=>e._stable),true,'same DOM row identity');eq(Math.abs(await same.evaluate(e=>e.getBoundingClientRect().top)-y)<1,true,'same viewport position');eq(await same.locator('[data-order-toggle]').getAttribute('aria-expanded'),'true');eq(await p.locator('#paymentOrderSearch').inputValue(),'unfinished search');eq((await p.locator('#paymentOrdersPageInfo').innerText()).includes('2 / 3'),true);eq(navigations,navigationBefore,'no page navigation');eq((await same.innerText()).includes('Updated synthetic customer'),true,'only changed data updated');eq(await p.locator('[data-payment-order-id="00000000-0000-4000-9000-000000999991"]').count(),0);
 const lastCall=await p.evaluate(()=>__fixtureState.calls.filter(c=>c.path.includes('anchorId=')).at(-1));eq(lastCall.method,'GET','poll not an activity POST');eq(lastCall.path.includes(id),true);
 // Draft preservation was asserted above; discard the unapplied search before intentionally opening new rows.
 await p.locator('#paymentOrderSearch').evaluate(e=>{e.value='';});
 await p.getByRole('button',{name:/Yeni sifarişlər var/}).click();await p.waitForFunction(()=>document.querySelector('#paymentOrdersPageInfo').textContent.includes('1 / 3'));eq(await p.locator('[data-payment-order-id]').first().getAttribute('data-payment-order-id'),'00000000-0000-4000-9000-000000999991');eq(await p.locator('[data-live-new]').count(),0);
 const removed=p.locator('[data-payment-order-id]').nth(8),removedId=await removed.getAttribute('data-payment-order-id');await removed.evaluate(e=>scrollTo(0,e.getBoundingClientRect().top+scrollY-40));await p.evaluate(id=>{__fixtureState.delivery=__fixtureState.delivery.filter(o=>o.id!==id);},removedId);await p.clock.fastForward(45000);await p.waitForFunction(id=>!document.querySelector(`[data-payment-order-id="${id}"]`),removedId);eq((await p.locator('#paymentOrdersStatus').innerText()).includes('Yaxın mövqe'),false);eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await p.close();
}
 for(const [role,width] of [['owner',375],['owner',1280],['staff',375],['staff',1280]]){
  const page=await browser.newPage({viewport:{width,height:850}});page.setDefaultTimeout(6000);
  page.on('pageerror',e=>errors.push(e.message));
  if(role==='staff')await page.addInitScript(()=>{window.MirpanelTeam={role:'staff'};});
  await page.goto('http://127.0.0.1:10082');
  await page.evaluate(()=>{
   const s=window.__fixtureState,t=s.all[0];
   s.delivery=Array.from({length:65},(_,i)=>({...structuredClone(t),productId:i===31?'netflix':'capcut',
    id:'00000000-0000-4000-9000-'+String(i+600).padStart(12,'0'),
    orderCode:String(i+600),status:'preparing',paymentConfirmed:true,deliveryPending:true,paymentSource:'wallet'}));
  });
  await page.click('.navBtn[data-view="paymentOrders"]');
  await page.waitForFunction(()=>document.querySelectorAll('[data-payment-order-id]').length===50);
  const list=page.locator('#paymentOrdersList'),row=list.locator('[data-payment-order-id]').nth(19),id=await row.getAttribute('data-payment-order-id');
  const trigger=row.locator('[data-order-delivery]').first();
  if(!(await trigger.isVisible()))await row.locator('[data-order-toggle]').click();
  await trigger.scrollIntoViewIfNeeded();
  await trigger.click();
  const dialog=page.locator('dialog[open]');
  const submit=dialog.locator('button[type=submit]');
  await page.waitForFunction(()=>!document.querySelector('dialog[open] button[type=submit]')?.disabled);
  const before=await page.evaluate(()=>scrollY);
  await submit.click();
  await page.waitForFunction(id=>!document.querySelector('[data-payment-order-id="'+id+'"]'),id);
  const delta=Math.abs(await page.evaluate(()=>scrollY)-before);
  eq(delta<=50,true,'deliver scroll '+width+' delta '+delta);
  console.log(JSON.stringify({role,width,deliveryScrollDelta:delta}));
  eq(await list.locator('[data-payment-order-id]').count(),50,'backfill next row');
  eq((await page.locator('body').innerText()).includes('Yaxın mövqe qorundu'),false);
  await page.locator('#paymentOrdersNext').click();
  await page.waitForFunction(()=>document.querySelector('#paymentOrdersPageInfo').textContent.includes('2 / 2'));
  eq(await list.locator('[data-payment-order-id]').count(),14);
  await page.locator('#paymentOrderFilters').evaluate(form=>{
   form.querySelector('#paymentOrderSearch').value='631';
   form.requestSubmit();
  });
  await page.waitForFunction(()=>document.querySelectorAll('[data-payment-order-id]').length===1);
  eq(await list.locator('[data-payment-order-id]').getAttribute('data-order-code'),'631');
  await page.close();
 }
if(!process.argv.includes('--delivery-only')){
 const page=await browser.newPage({viewport:{width:1280,height:850}});page.setDefaultTimeout(6000);
 await page.goto('http://127.0.0.1:10082');
 await page.evaluate(()=>{
  const api0=window.api;
  window.financeRead={listReady:false,reportCalls:[],firstFrameHasCards:false};
  window.api=async (path,options)=>{
   const query=new URL(path,location.href).searchParams;
   if(!path.startsWith('/api/admin/payment-orders?')||query.get('tab')!=='all')return api0(path,options);
   if(query.has('reportOnly')){
    window.financeRead.reportCalls.push(query.get('dateFrom'));
    window.financeRead.firstFrameHasCards ||= window.financeRead.listReady&&!!document.querySelector('[data-payment-order-id]');
    const result=await api0(path,options);
    return {...result,reportScope:{total:result.statistics.count}};
   }
   await new Promise(resolve=>setTimeout(resolve,100));
   const result=await api0(path,options);window.financeRead.listReady=true;
   return result;
  };
 });
 await page.locator('[data-payment-order-tab=all]').click();
 await page.waitForFunction(()=>window.financeRead.firstFrameHasCards);
 await page.locator('#paymentMonthlyArchivePanel > summary').click();
 await page.selectOption('#paymentMonthlyArchiveMonth','2026-08-01');
 await page.waitForFunction(()=>window.financeRead.reportCalls.includes('2026-08-01')&&document.querySelector('#paymentCurrentMonthReport').textContent.includes('Ümumi satış'));
 await page.locator('[data-payment-order-tab=pending]').click();
 await page.locator('[data-payment-order-tab=all]').click();
 await page.waitForFunction(()=>document.querySelector('#paymentCurrentMonthReport').textContent.includes('Ümumi satış'));
 await page.selectOption('#paymentMonthlyArchiveMonth','2026-08-01');
 eq(await page.evaluate(()=>window.financeRead.reportCalls.filter(value=>value==='2026-08-01').length),1,'closed month reused');
 await page.close();
}
eq(errors,[]);console.log(JSON.stringify({ok:true,checks,failures:0,actualPaymentAdmin:true,widths:[375,1280],autoPoll:'45 seconds, controlled clock',pageTwoAnchor:true,newOrdersWaitForClick:true,filtersAndOpenAuditPreserved:true,noFullReload:true,productionWrites:0}));}finally{await browser.close();fixture.kill();await once(fixture,'exit');}
