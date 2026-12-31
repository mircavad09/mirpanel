// MS-1 (16-23): the "Sifarişlər" section in the real panel with synthetic answers.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {answer,data,NOW} from './ms1-orders-data.mjs';

const TABS=['pending','renewals','today','all','cancelled','expiring'];
const technical=/fulfillment_cancelled|Mənbə|Mail statusu|Yekun maliyyə hesabatı|Completed by|•••• 0000|undefined|null|NaN/;

test('orders section: counts, cards, months, roles and sizes',{timeout:115000},async t=>{
 process.env.MIRPANEL_RUNTIME_ROLE='web';
 const {startTeamShell}=await import('../../scripts/team-shell-harness.mjs');
 const probe=createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const {port}=probe.address();await new Promise(r=>probe.close(r));
 const h=await startTeamShell({port});
 const {chromium}=await import(process.env.MIRPANEL_PLAYWRIGHT?pathToFileURL(process.env.MIRPANEL_PLAYWRIGHT).href:'playwright');
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 // hook(url) may delay an answer or replace it; undefined keeps the synthetic one.
 async function panel(width,role='owner',{hook,mock=true}={}){
  const c=await browser.newContext({viewport:{width,height:900},isMobile:width<700,hasTouch:width<700,locale:'az-AZ',timezoneId:'Asia/Baku',reducedMotion:'reduce'}),page=await c.newPage(),errors=[],calls=[];
  page.setDefaultTimeout(9000);page.on('pageerror',e=>errors.push(e.message));
  const login=await page.request.post(h.base+(role==='owner'?'/api/login':'/api/team/login'),{headers:{origin:h.base},data:role==='owner'?h.ownerLogin:role==='staff'?{login:'qa.staff',password:'Synthetic-staff-1'}:{login:'qa.seller.a',password:'Synthetic-seller-1'}});
  assert(login.ok(),role+' sign-in');
  if(mock)await page.clock.install({time:new Date(NOW)});
  await c.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.hostname==='mirpanel.com'){calls.push(u.href);const file=resolve('.'+decodeURIComponent(u.pathname));return existsSync(file)?route.fulfill({path:file}):route.fulfill({status:404,body:''});}
   if(u.origin!==h.base)return route.abort();
   if(mock&&route.request().method()==='GET'){
    const known=answer(u.pathname+u.search,{role});
    if(known){calls.push(u.pathname+u.search);const other=await hook?.(u,known);return other?.status?route.fulfill({status:other.status,json:{error:'Sintetik xəta'}}).catch(()=>{}):route.fulfill({json:other||known}).catch(()=>{});}
   }
   return route.continue();
  });
  await page.goto(h.base+(role==='owner'?'/admin.html':'/team'),{waitUntil:'domcontentloaded'});
  await page.locator('#adminSidebar [data-view].active').waitFor({state:'attached'});
  const tap=async q=>{const n=page.locator(q).first();await n.waitFor({state:'attached'});await n.evaluate(e=>e.click());};
  await tap('#adminSidebar [data-view="paymentOrders"]');
  const card=o=>page.locator(`#paymentOrdersList [data-payment-order-id="${o.id}"]`);
  const open=async o=>{await card(o).waitFor();const b=card(o).locator('.paymentOrderCardToggle');if(await b.getAttribute('aria-expanded')!=='true')await b.evaluate(e=>e.click());await card(o).locator('.moDetails').waitFor();await card(o).locator('.moInfo').evaluate(e=>{e.open=true;});await card(o).scrollIntoViewIfNeeded();return card(o);};
  const text=async n=>(await n.innerText()).replace(/\s+/g,' ');
  const noOverflow=async where=>assert.deepEqual(await page.evaluate(()=>{const w=innerWidth,out=[];if(document.documentElement.scrollWidth>w)out.push('page '+document.documentElement.scrollWidth);
   for(const r of document.querySelectorAll('.moCard :is(.moRow,.moHead)'))if(r.offsetParent){const cells=[...r.children].map(e=>[e,e.getBoundingClientRect()]).filter(([,b])=>b.width);for(const [e,b] of cells)if(b.right>r.getBoundingClientRect().right+1)out.push('cell '+e.className);
    for(let i=0;i<cells.length;i++)for(let j=i+1;j<cells.length;j++){const a=cells[i][1],b=cells[j][1];if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>2&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>2&&!/Toggle|Select/.test(cells[i][0].className+cells[j][0].className))out.push(cells[i][0].className+' x '+cells[j][0].className);}}
   return out;}),[],where);
  return {page,c,tap,card,open,text,noOverflow,errors,calls,tab:k=>tap(`[data-payment-order-tab="${k}"]`)};
 }
 const sizes=(name,fn,role)=>Promise.all([1280,390].map(width=>t.test(name+' '+width,async()=>{const p=await panel(width,role);await fn(p,width);assert.deepEqual(p.errors,[]);await p.c.close();})));
 try{
  await sizes('counts come only from the server and stay the same in every section',async p=>{
   const numbers=()=>p.page.evaluate(()=>['paymentPendingTabCount','paymentDeliveryCount','paymentWaitingCount','paymentTodayCount','paymentAllCount','paymentCancelledCount','paymentExpiringCount'].map(id=>document.getElementById(id).textContent.replace(/\D/g,'')));
   // The counts have their own request and may come after the list; until then a dash stands there.
   await p.card(data.delivery[0]).waitFor();await p.page.waitForFunction(()=>/\d/.test(document.getElementById('paymentPendingTabCount').textContent));const first=await numbers();
   assert.deepEqual(first,['29','29','12','37','5572','417','86']);
   for(const tab of TABS){await p.tab(tab);await p.page.locator(`[data-payment-order-tab="${tab}"][aria-selected=true]`).waitFor();
    await p.page.locator('.moCard:visible').first().waitFor();assert.deepEqual(await numbers(),first,tab);await p.noOverflow(tab);
    assert.doesNotMatch(await p.text(p.page.locator('#paymentOrdersView')),technical,tab);}
   await p.tab('pending');await p.tap('[data-payment-pending-stage=customer]');await p.card(data.customer[0]).waitFor();assert.deepEqual(await numbers(),first,'customer list');
  });
  await sizes('waiting card: what was asked, no delivery until the reply; an open card survives a refresh',async(p,width)=>{
   await p.tap('[data-payment-pending-stage=customer]');
   const late=await p.open(data.customer[0]),fresh=p.card(data.customer[1]);
   await late.locator('[data-order-request] b').waitFor();
   assert.equal(await p.text(late.locator('[data-order-request]')),'Müştəridən gözlənilir: Şifrə səhvdir');
   assert.match(await p.text(late.locator('.moInfo')),/Göndərilib 26 dekabr, 20:10 Göndərən Nümunə İşçi Müştəri oxuyub 26 dekabr, 22:22/);
   assert.match(await p.text(late.locator('.moHead')),/3 gündür cavab yoxdur.*|Cavab gözlənilir/);
   assert(await late.locator('.moLate').count()>=2&&!await fresh.locator('.moLate').count(),'only an old question is red');
   await p.open(data.customer[1]);await fresh.locator('[data-order-request] b').waitFor();
   const unknown=await p.text(fresh.locator('.moInfo'));assert.match(unknown,/Müştəri oxuyub Xeyr/);assert.doesNotMatch(unknown,/Göndərən/);
   for(const card of [late,fresh]){assert.equal(await card.locator('[data-order-delivery]:visible').count(),0);assert.equal(await card.locator('[data-cancel-fulfillment]:visible').count(),1);
    assert.match(await p.text(card),/Müştəri cavab verəndə sifariş özü “Təhvil verilməli” siyahısına keçir\./);assert.doesNotMatch(await p.text(card),/Təhvil qeydi yoxdur|Hazırlanır/);}
   await late.scrollIntoViewIfNeeded();await late.getByText('musteri@example.com',{exact:true}).waitFor();
   const reads=p.calls.length;await p.tap('#paymentOrdersRefresh');await p.page.waitForFunction(()=>!document.querySelector('#paymentOrdersList[aria-busy]'));
   assert(p.calls.length>=reads);await p.page.waitForTimeout(300);
   assert.equal(await late.locator('.moDetails').isVisible(),true,'a refresh does not close the card');
   if(width<700)assert((await p.page.locator('.moCard').nth(1).evaluate(n=>n.querySelector('.moHead').getBoundingClientRect().height))<=90);
  });
  await sizes('cancelled cards: full, partial and missing refunds as they are',async(p,width)=>{
   await p.tab('cancelled');const [full,part,none,unpaid]=data.cancelled;
   const seen=[];for(const o of [full,part,none,unpaid]){const c=await p.open(o);await c.locator('.moAccount').getByText(/Hesab verilməyib|kohne@example\.com/).waitFor();seen.push(await p.text(c));assert.equal(await c.locator('[data-order-delivery]').count(),0);}
   assert.match(seen[0],/Ləğv etdi: Nümunə İşçi.*Ləğvin səbəbi Müştəri fikrini dəyişdi.*Ödənilib 3,60 ₼ Qaytarılıb 3,60 ₼ Hara Balansa/);
   assert.match(seen[1],/Ləğvin səbəbi Yazılmayıb.*Ödənilib 5,99 ₼ Qaytarılıb 2,50 ₼ Hara Balansa/);assert.match(seen[1],/kohne@example\.com/);assert.doesNotMatch(seen[1],/Ləğv etdi|Ləğv edən/,'nobody is invented');
   assert.match(seen[2],/Qaytarılıb Qaytarılmayıb/);assert.doesNotMatch(seen[2],/Balansa/);
   assert.match(seen[3],/Ödənilib Alınmayıb/);assert.doesNotMatch(seen[3],/qaytarılıb|Balansa/i);
   for(const s of seen)assert.doesNotMatch(s,technical);
   await p.noOverflow('cancelled');
  });
  await sizes('finished orders keep their selection, today shows who delivered, pictures come from the site',async p=>{
   await p.tab('expiring');await p.card(data.ended[0]).waitFor();assert.equal(await p.card(data.ended[0]).locator('.statusPill').textContent(),'Bitib');
   await p.card(data.ended[0]).locator('[data-expiring-order-select]').evaluate(n=>n.click());await p.page.getByRole('button',{name:'1 sifarişi təsdiqlə'}).waitFor();
   await p.tab('today');const [first,auto,claim]=data.today;await p.card(first).getByText('Tamamladı: Nümunə İşçi',{exact:true}).waitFor();await p.card(auto).getByText('Avtomatik təhvil',{exact:true}).waitFor();
   const steps=(await p.open(claim)).locator('[data-order-steps]');await steps.getByText('Nümunə Satıcı götürdü').waitFor();
   assert.match(await p.text(steps),/Sifariş gəldi.*götürdü.*təhvil verdi/);assert.doesNotMatch(await p.text(p.card(claim).locator('.moHead')),/götürdü/,'the heading stays one line');
   await p.page.locator('#paymentCurrentMonthReport').getByText('Bu gün mənfəət').waitFor();
   await p.tab('pending');await p.card(data.delivery[0]).waitFor();
   const picture=p.card(data.delivery[0]).locator('.moGoods img');await picture.evaluate(async n=>{await n.decode();});
   assert.match(await picture.evaluate(n=>n.currentSrc),/^https:\/\/mirpanel\.com\//);
   const box=await picture.evaluate(n=>{const b=n.getBoundingClientRect();return b.width/b.height;});assert(Math.abs(box-1)<.05,'a small square picture, not '+box);
   assert.equal(await p.card(data.delivery[4]).locator('.moGoods img').count(),0,'no picture is invented');
  });
  await t.test('a month moves the figures and the list together; the last choice wins; a failure can be retried',async()=>{
   let slow=0,fail=false,release;const gate=new Promise(r=>release=r);
   const p=await panel(1280,'owner',{hook:async u=>{const from=u.searchParams.get('dateFrom')||'';
    if(slow&&from.startsWith('2026-11')){slow++;await gate;}
    if(fail&&u.searchParams.get('reportOnly')==='true')return {status:503};}});
   await p.tab('all');await p.page.locator('[data-report-month="2026-12-01"][aria-pressed=true]').waitFor();await p.card(data.all[4]).waitFor();await p.page.locator('[data-report-toggle]').first().waitFor();
   const sales=()=>p.text(p.page.locator('#paymentCurrentMonthReport'));const december=await sales();
   assert.equal(await p.page.locator('#paymentMonthlyArchiveMonth').count(),0);
   await p.tap('[data-report-month="2026-11-01"]');await p.card(data.november[0]).waitFor();
   await p.page.waitForFunction(old=>document.querySelector('#paymentCurrentMonthReport').innerText.replace(/\s+/g,' ')!==old,december);
   assert.equal(await p.card(data.all[4]).count(),0,'the list belongs to the chosen month too');
   const list=p.calls.filter(x=>x.includes('/payment-orders?')&&x.includes('dateFrom=2026-11-01')&&!x.includes('reportOnly=true')&&!x.includes('countsOnly'));assert(list.length&&list.every(x=>x.includes('dateTo=2026-11-30')));
   // November again, but its answers hang; December is chosen before they arrive.
   await p.tap('[data-report-month="2026-12-01"]');await p.card(data.all[4]).waitFor();
   slow=1;await p.tap('[data-report-month="2026-11-01"]');await p.page.waitForTimeout(150);await p.tap('[data-report-month="2026-12-01"]');await p.card(data.all[4]).waitFor();
   release();await p.page.waitForTimeout(500);assert(slow>1,'the late answers really existed');
   assert.equal(await p.page.locator('[data-report-month="2026-12-01"]').getAttribute('aria-pressed'),'true');assert.equal(await p.card(data.november[0]).count(),0);assert.equal(await sales(),december,'a late answer never replaces the chosen month');
   // Products open their plans; a second click closes them.
   const row=p.page.locator('[data-report-toggle]').first();assert.equal(await row.getAttribute('aria-expanded'),'false');await row.evaluate(n=>n.click());assert.equal(await row.getAttribute('aria-expanded'),'true');
   fail=true;const today=p.page.locator('#paymentCurrentMonthReport');await p.tab('today');
   await today.getByRole('button',{name:'Yenidən yoxla'}).waitFor({timeout:15000});assert.doesNotMatch(await p.text(today),/yüklənir/i);
   fail=false;await today.getByRole('button',{name:'Yenidən yoxla'}).evaluate(n=>n.click());await today.getByText('Bu gün mənfəət').waitFor();
   assert.deepEqual(p.errors,[]);await p.c.close();
  });
  await sizes('staff see the same cards without any money report',async p=>{
   await p.open(data.delivery[0]);const text=await p.text(p.page.locator('#paymentOrdersView'));assert.doesNotMatch(text,/Alış mayası|Komissiya|qazanc|Qazanc|mənfəət/);
   assert.equal(await p.page.locator('#paymentMonthlyReports').count(),0);
   await p.tap('[data-payment-pending-stage=customer]');const c=await p.open(data.customer[0]);await c.locator('[data-order-request] b').waitFor();await p.noOverflow('staff');
  },'staff');
  await t.test('real server: staff and seller answers hold no cost or profit; the seller screen stays English',async()=>{
   const money=/"(finance|costCents|feeCents|profitCents|costPriceSnapshot|profitSnapshot|costEvidence|estimatedProfitCents|purchaseCost)"/;
   for(const role of ['staff','seller']){
    const p=await panel(390,role,{mock:false}),get=async path=>{const r=await p.page.request.get(h.base+path);return [r.status(),await r.text()];};
    const [status,body]=await get('/api/team/panel/admin/payment-orders?tab=pending&pendingStage=delivery');assert.equal(status,200);assert.doesNotMatch(body,money,role);
    for(const q of ['tab=all','tab=all&reportOnly=true','tab=today'])assert.equal((await get('/api/team/panel/admin/payment-orders?'+q))[0],403,role+' '+q);
    if(role==='seller'){await p.page.locator('#paymentOrdersView').waitFor();// The panel translates a late answer in the frame that first shows it, so the text is read right after a frame.
     const text=await p.page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>setTimeout(()=>done(document.getElementById('paymentOrdersView').innerText.replace(/\s+/g,' '))))));assert.match(text,/Pending/);assert.doesNotMatch(text,/Gözləyən|Yenilənən|Təhvil|Müştəri|Filtr\b/);assert.equal(await p.page.locator('#paymentOrdersView .moCard').count(),0,'the seller keeps the old card');}
    await p.c.close();
   }
  });
 }finally{await browser.close();await h.close();}
});
