// SK-1: compact order pages. One "Kopyala" per account gives only its values, every button stands in one column,
// two products are told apart, and nothing scrolls sideways at 390, 768 and 1280.
import test from 'node:test';import assert from 'node:assert/strict';
import {createServer} from 'node:http';import {existsSync} from 'node:fs';import {resolve} from 'node:path';
process.env.MIRPANEL_RUNTIME_ROLE='web';
const {chromium}=await import('playwright');
const {startTeamShell}=await import('../../scripts/team-shell-harness.mjs');
const {orders,fields,ownerAnswer,sellerAnswer,NOW,LONG}=await import('./sk1-orders-data.mjs');
const root=new URL('../../',import.meta.url),EMOJI=/[\u25A0-\u25FF\u2600-\u27BF\u{1F300}-\u{1FAFF}]/u;

async function open(t){
 const probe=createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const {port}=probe.address();await new Promise(r=>probe.close(r));
 const h=await startTeamShell({port}),browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 t.after(async()=>{await browser.close();await h.close();});
 return async(role,width,viewer='Sultan')=>{
  const context=await browser.newContext({viewport:{width,height:900},isMobile:width<700,hasTouch:width<700,locale:'az-AZ',timezoneId:'Asia/Baku',reducedMotion:'reduce'});
  const page=await context.newPage(),errors=[],answers=[];page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
  const seller=viewer==='Hammad'?{login:'qa.seller.b',password:'Synthetic-seller-2'}:{login:'qa.seller.a',password:'Synthetic-seller-1'};
  const login=await page.request.post(h.base+(role==='owner'?'/api/login':'/api/team/login'),{headers:{origin:h.base},data:role==='owner'?h.ownerLogin:role==='staff'?{login:'qa.staff',password:'Synthetic-staff-1'}:seller});
  assert.equal(login.ok(),true,role+' login');
  await page.clock.install({time:new Date(NOW)});
  // The clipboard is recorded; "mode" plays a browser that refuses it.
  await page.addInitScript(()=>{window.__copied=[];window.__mode='ok';
   const clipboard={writeText:async text=>{if(window.__mode!=='ok')throw new DOMException('denied','NotAllowedError');window.__copied.push(text);}};
   Object.defineProperty(navigator,'clipboard',{configurable:true,get:()=>window.__mode==='missing'?undefined:clipboard});
   document.execCommand=name=>{if(name!=='copy'||window.__mode==='dead')return false;const box=document.activeElement;window.__copied.push(box?.value?.slice(box.selectionStart,box.selectionEnd)??String(getSelection()));return true;};});
  await context.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.hostname==='mirpanel.com'){const file=resolve(new URL('.'+decodeURIComponent(url.pathname),root).pathname.replace(/^\/([A-Z]:)/,'$1'));return existsSync(file)?route.fulfill({path:file}):route.fulfill({status:404,body:''});}
   if(url.origin!==h.base)return route.abort();
   if(route.request().method()==='GET'){const known=role==='seller'?sellerAnswer(url.pathname+url.search,viewer):ownerAnswer(url.pathname+url.search,{role});
    if(known){answers.push([url.pathname,JSON.stringify(known)]);return route.fulfill({json:known}).catch(()=>{});}}
   // The account's own stylesheet comes late on a slow line; the card must look right before it.
   if(url.pathname==='/delivered-account-panel.css')await new Promise(r=>setTimeout(r,700));
   return route.continue().catch(()=>{});
  });
  await page.goto(h.base+(role==='owner'?'/admin.html':'/team'),{waitUntil:'domcontentloaded'});
  await page.locator('#adminSidebar [data-view].active').waitFor({state:'attached'});
  await page.locator('#adminSidebar [data-view="paymentOrders"]').first().evaluate(node=>node.click());
  await page.locator(role==='seller'?'.sellerOrderCard':'.moOrder').first().waitFor();
  return {page,errors,answers,close:()=>context.close()};
 };
}
const flat=text=>text.replace(/\s+/g,' ').trim();
const texts=locator=>locator.evaluateAll(nodes=>nodes.filter(n=>n.checkVisibility()).map(n=>n.textContent.replace(/\s+/g,' ').trim()));
const boxes=locator=>locator.evaluateAll(nodes=>nodes.filter(n=>n.checkVisibility()).map(n=>{const r=n.getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height),r:Math.round(r.right),b:Math.round(r.bottom)};}));
const copied=page=>page.evaluate(()=>window.__copied.splice(0));
// A live answer may replace a card while the page scrolls, so every step looks the card up anew.
const showAll=(page,list)=>page.evaluate(async list=>{const seen=()=>[...document.querySelectorAll(list)].filter(n=>n.checkVisibility());for(let i=0;i<seen().length;i++){seen()[i].scrollIntoView({block:'center',behavior:'instant'});await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(r,40))));}},list);
// Nothing leaves its card, no text lies on another one, the page never scrolls sideways.
// The short "Kopyalandı" floats over the head and leaves by itself.
const layout=async(page,card)=>{await page.waitForFunction(()=>!document.querySelector('.moCopied'));return page.evaluate(card=>{
 const wrong=[];if(document.documentElement.scrollWidth>innerWidth)wrong.push('page '+document.documentElement.scrollWidth);
 for(const box of document.querySelectorAll(card)){
  if(!box.checkVisibility())continue;const outer=box.getBoundingClientRect(),name=box.dataset.orderCode||'';
  const leaves=[...box.querySelectorAll('*')].filter(n=>n.checkVisibility({visibilityProperty:true})&&[...n.childNodes].some(x=>x.nodeType===3&&x.nodeValue.trim())&&!n.closest('.moSr'));
  const rects=leaves.map(n=>{const range=document.createRange();range.selectNodeContents(n);const r=range.getBoundingClientRect(),lines=[...range.getClientRects()];if(r.right>outer.right+1||r.left<outer.left-1)wrong.push(name+' leaves: '+n.textContent.slice(0,40));if(getComputedStyle(n).textOverflow==='ellipsis'&&n.scrollWidth>n.clientWidth)wrong.push(name+' cut: '+n.textContent.slice(0,40));return [n,lines];});
  for(let i=0;i<rects.length;i++)for(let j=i+1;j<rects.length;j++){const [a,p]=rects[i],[b,q]=rects[j];if(a.contains(b)||b.contains(a))continue;
   if(p.some(p=>q.some(q=>Math.min(p.right,q.right)-Math.max(p.left,q.left)>2&&Math.min(p.bottom,q.bottom)-Math.max(p.top,q.top)>4)))wrong.push(name+' overlap: '+a.textContent.slice(0,25)+' / '+b.textContent.slice(0,25));}
 }
 return wrong;
},card);};
const oneColumn=(list,name)=>{assert.ok(list.length>0,name);assert.equal(new Set(list.map(r=>r.x)).size,1,name+' one column');assert.equal(new Set(list.map(r=>r.w)).size,1,name+' one width');for(let i=1;i<list.length;i++)assert.ok(list[i].y>=list[i-1].b,name+' under each other');};

test('admin and worker: compact page top and order cards',{timeout:240000},async t=>{
 const start=await open(t);
 for(const width of [1280,768,390])await t.test('admin '+width,async()=>{
  const {page,errors,close}=await start('owner',width),card=o=>page.locator(`.moOrder[data-payment-order-id="${o.id}"]`),phone=width===390;
  // A. The page top.
  const tabs=await boxes(page.locator('.paymentOrderTab')),place=async s=>(await boxes(page.locator(s)))[0];
  assert.equal(tabs.length,6);assert.ok(tabs.every(r=>r.x>=0&&r.r<=width),'every section is on the screen');
  assert.equal(new Set(tabs.map(r=>r.w)).size<=2,true);
  const search=await place('.moSearch'),filter=await place('#paymentFilterToggle'),refresh=await place('#paymentOrdersRefresh'),title=await place('#paymentOrdersView h2');
  assert.ok(Math.abs(search.y-filter.y)<=2&&Math.abs(filter.y-refresh.y)<=2,'one search row');assert.ok(search.b<=tabs[0].y,'search stands above the sections');
  const chips=await boxes(page.locator('#paymentPendingStages .moChip')),count=page.locator('#paymentOrdersStatus');
  assert.equal(chips[0].y,chips[1].y);assert.match(await count.textContent(),/nəticə/);
  if(phone){
   assert.deepEqual([new Set(tabs.map(r=>r.x)).size,new Set(tabs.map(r=>r.y)).size],[3,2],'three columns, two rows');
   assert.ok(Math.abs(chips[0].w-chips[1].w)<=1,'equal width');assert.ok([...tabs,...chips,filter,refresh].every(r=>r.h>=40));
   assert.deepEqual(await texts(page.locator('#paymentFilterToggle span')),[],'only the icon');
   const seen=await place('#paymentOrdersStatus');assert.ok(seen.w<=2&&seen.h<=2,'the count is only for the screen reader');
  }else{
   assert.ok(title.y<search.b&&title.r<=search.x,'the title and the search share a row');
   if(width===1280)assert.equal(new Set(tabs.map(r=>r.y)).size,1);
   const seen=await place('#paymentOrdersStatus');assert.ok(seen.y<chips[0].b&&seen.b>chips[0].y&&seen.x>chips[1].r,'the count shares the row');
  }
  // B. The card.
  await showAll(page,'.moOrder');await page.waitForFunction(n=>document.querySelectorAll('.moOwn .moField').length>=n,12);
  const one=card(orders.one);
  assert.equal(await one.locator('.moHead button:visible').count(),2,'the number and the arrow');
  await one.locator('.paymentOrderCardNumber').click();assert.deepEqual(await copied(page),['17103']);await one.getByText('Kopyalandı',{exact:true}).waitFor();
  assert.equal(await one.locator('.paymentOrderCardToggle').getAttribute('aria-expanded'),'true','copying never closes the card');
  assert.equal(await page.getByText('Hamısını kopyala').count(),0);
  assert.deepEqual(await texts(one.locator('.moOwn .moField>span')),['Gmail','nigar.numune@example.com','Şifrə','Numune1122']);
  assert.equal(await one.locator('.moOwn button').count(),1);
  await one.locator('.moOwn button').click();assert.deepEqual(await copied(page),['nigar.numune@example.com\nNumune1122']);
  await one.locator('.moOwn').getByText('Kopyalandı').waitFor();
  assert.deepEqual((await texts(one.locator('.moPay>div'))).map(flat),['Ödənilib5,49 ₼','Maya0,70 ₼','Komissiya0,16 ₼','Qazanc4,63 ₼']);
  const buttons=one.locator('.moActions .btn');assert.deepEqual(await texts(buttons),['Təhvil et','Problem bildir','Ləğv et']);
  for(const o of Object.values(orders)){
   const list=await boxes(card(o).locator('.moActions .btn'));oneColumn(list,o.orderCode);if(phone)assert.ok(list.every(r=>r.h>=40),'touch size');
   const [main,pay,accounts,who]=[await boxes(card(o).locator('.moGoods')),await boxes(card(o).locator('.moPay')),await boxes(card(o).locator('.moOwn')),await boxes(card(o).locator('.moWho'))].map(x=>x[0]);
   assert.ok(accounts?main.b<=accounts.y&&accounts.b<=who.y:main.b<=who.y,'product, account, customer');
   assert.ok(pay.r<=list[0].x,'money beside the buttons');
   if(width===1280)assert.ok(main.r<=pay.x);else assert.ok(who.b<=pay.y);
  }
  assert.equal((await boxes(card(orders.bare).locator('.moBox'))).length,0,'no account, no box');
  const [bareGoods]=await boxes(card(orders.bare).locator('.moGoods')),[bareWho]=await boxes(card(orders.bare).locator('.moWho'));assert.ok(bareWho.y-bareGoods.b<=14,'and no empty place');
  // C. Several products.
  const two=card(orders.two),same=card(orders.same),many=card(orders.many);
  assert.equal(flat(await two.locator('.moNames>b').innerText()),'Spotify Premium (Öz hesabınız) + Netflix Şəxsi');
  assert.equal(flat(await two.locator('.moNames small').innerText()),'1 Ay · 1 ədəd + 1 Ay · 1 ədəd');
  assert.equal(flat(await same.locator('.moNames>b').innerText()),'Spotify Premium (Öz hesabınız) + Spotify Premium (Öz hesabınız)');
  assert.equal(flat(await same.locator('.moNames small').innerText()),'1 Ay · 2 ədəd');
  assert.equal(flat(await many.locator('.moNames>b').innerText()),'Spotify Premium (Öz hesabınız) × 4 + Canva Pro');
  for(const [item,pictures] of [[two,2],[same,2],[many,3],[one,1]]){
   const list=await boxes(item.locator('.paymentOrderArtworkUnit'));assert.equal(list.length,pictures);
   for(let i=1;i<list.length;i++){const lap=list[i-1].r-list[i].x;assert.ok(lap>0&&lap<=list[i].w*.45,'only a little of a picture is covered');}
  }
  assert.equal(flat(await many.locator('.paymentOrderArtworkMore').innerText()),'+2');assert.equal(await two.locator('.paymentOrderArtworkMore').count(),0);
  assert.deepEqual(await texts(two.locator('.moOwn h4')),['Spotify Premium (Öz hesabınız)']);
  assert.deepEqual(await texts(same.locator('.moOwn h4')),['1-ci hesab','2-ci hesab']);
  for(const button of await same.locator('.moOwn button').all())await button.click();
  assert.deepEqual(await copied(page),['kamran.numune@example.com\nSinaq.4455','leyla.numune@example.com\nSinaq.7788'],'each button gives only its own account');
  assert.deepEqual(await texts(many.locator('.moOwn .moField>span:first-child')),['Gmail','Şifrə','PIN','Profil adı']);
  await many.locator('.moOwn button').click();assert.deepEqual(await copied(page),['dord.numune@example.com\nDord-1\n0408\nNümunə']);
  await two.locator('.moInfo>summary').click();
  const facts=flat(await two.locator('.moFacts').innerText());assert.match(facts,/Netflix Şəxsi · 1 Ay 1 ədəd · 7,99 ₼ · qalıb 1 ədəd/);
  // D. A delivered account is named apart from the customer's own one.
  const partly=card(orders.partly);await partly.scrollIntoViewIfNeeded();await partly.locator('.moGiven .deliveredAccountUnit').waitFor();
  assert.match(flat(await partly.locator('.moNames small').innerText()),/qalıb 1 ədəd/);
  assert.match((await texts(partly.locator('.moOwn h4')))[0],/^Müştərinin verdiyi hesab/);assert.match(flat(await partly.locator('.moGiven').innerText()),/^Verilən hesab/);
  assert.equal(await partly.locator('.moGiven button').count(),1);await partly.locator('.moGiven button').click();assert.deepEqual(await copied(page),['verilen.numune@example.com\nVerilen-1']);
  // G. Copying without the modern clipboard, and a clear word when nothing works.
  for(const mode of ['missing','denied']){await page.evaluate(m=>window.__mode=m,mode);await same.locator('.moOwn button').first().click();assert.deepEqual(await copied(page),['kamran.numune@example.com\nSinaq.4455'],mode);}
  await page.evaluate(()=>window.__mode='dead');await same.locator('.moOwn button').last().click();await page.getByText(/^Kopyalama alınmadı/).first().waitFor();await page.evaluate(()=>window.__mode='ok');
  assert.match(await card(orders.long).innerText(),new RegExp(LONG.password.slice(0,12)));
  assert.deepEqual(await layout(page,'.moOrder'),[]);
  for(const tab of ['renewals','today','all','cancelled','expiring']){
   await page.locator(`[data-payment-order-tab="${tab}"]`).click();await page.locator('.moOrder:visible').first().waitFor();await showAll(page,'.moOrder');
   assert.deepEqual(await layout(page,'.moOrder'),[],tab);
   for(const item of await page.locator('.moOrder:visible').all()){const list=await boxes(item.locator('.moActions .btn'));if(list.length)oneColumn(list,tab);}
   assert.doesNotMatch(await page.locator('#paymentOrdersView').innerText(),EMOJI,tab);
  }
  assert.deepEqual(errors,[]);await close();
 });
 for(const width of [1280,390])await t.test('worker '+width,async()=>{
  const {page,errors,answers,close}=await start('staff',width);
  await showAll(page,'.moOrder');await page.waitForFunction(()=>document.querySelectorAll('.moOwn .moField').length>=12);
  const view=await page.locator('#paymentOrdersView').innerText();
  assert.doesNotMatch(view,/₼|AZN|Maya|Komissiya|Qazanc|Ödənilib|Zərər/);assert.equal(await page.locator('.moPay').count(),0);
  assert.doesNotMatch(answers.filter(([path])=>path==='/api/admin/payment-orders').map(x=>x[1]).join(''),/"finance"|"costEvidence"/);
  const card=page.locator(`.moOrder[data-payment-order-id="${orders.one.id}"]`);
  const list=await boxes(card.locator('.moActions .btn'));oneColumn(list,'worker');
  const who=(await boxes(card.locator('.moWho')))[0],edge=(await boxes(card.locator('.moBody')))[0];
  if(width===390)assert.ok(who.y<list.at(-1).b&&who.b>list[0].y,'no empty place where the money was');else assert.ok(edge.r-list[0].r<=20);
  assert.deepEqual(await texts(card.locator('.moOwn .moField>span:first-child')),['Gmail','Şifrə']);
  assert.deepEqual(await layout(page,'.moOrder'),[]);assert.deepEqual(errors,[]);await close();
 });
});

test('sellers: compact page top and order cards',{timeout:240000},async t=>{
 const start=await open(t);
 for(const [viewer,width] of [['Sultan',1280],['Hammad',1280],['Sultan',768],['Sultan',390],['Hammad',390]])await t.test(viewer+' '+width,async()=>{
  const {page,errors,answers,close}=await start('seller',width,viewer),other=viewer==='Sultan'?'Hammad':'Sultan',phone=width===390;
  const card=n=>page.locator(`.sellerOrderCard[data-payment-order-id="sk1-${n}"]`),view=page.locator('.sellerOrders');
  assert.equal(flat(await view.locator('h2').first().innerText()),'Orders');
  const tabs=view.locator('[data-seller-tab]');assert.deepEqual((await texts(tabs)).map(x=>x.replace(/\s*\d+\s*/,'')),['Orders','Waiting for date','Delivered','All','Cancelled']);
  assert.equal(new Set((await boxes(tabs)).map(r=>r.y)).size,1,'one row');
  const sum=await boxes(view.locator('.sellerCurrentReport .sellerOrderMetric'));assert.equal(sum.length,4);assert.equal(new Set(sum.map(r=>r.y)).size,1);assert.ok((await boxes(view.locator('.sellerCurrentReport')))[0].h<=62,'a thin row');
  const refresh=view.getByRole('button',{name:'Refresh'}),before=answers.filter(x=>x[0]==='/api/team/seller-orders').length;await refresh.click();
  await assert.doesNotReject(async()=>{for(let i=0;i<50&&answers.filter(x=>x[0]==='/api/team/seller-orders').length===before;i++)await new Promise(r=>setTimeout(r,60));assert.ok(answers.filter(x=>x[0]==='/api/team/seller-orders').length>before);});
  await showAll(page,'.sellerOrderCard');
  await page.waitForFunction(()=>document.querySelector('[data-payment-order-id="sk1-8"]')?.innerText.includes('Iki-B')&&document.querySelector('[data-payment-order-id="sk1-2"]')?.innerText.includes('Numune2027'));
  // New: the login is neither on the screen nor in the answer.
  assert.match(await card(1).innerText(),/Take the order to see the login/);assert.match(await card(1).innerText(),/Only you can see this for 4 min/);assert.deepEqual(await texts(card(1).locator('.moActions .btn')),['Take order']);assert.equal((await boxes(card(1).locator('.moBox'))).length,0);
  assert.doesNotMatch(answers.filter(x=>x[0]==='/api/team/seller-orders').map(x=>x[1]).join(''),/numune@example|Numune2027/);assert.equal(answers.some(x=>/sk1-[13]\/delivered/.test(x[0])),false,'an order that is not taken never asks for the login');
  // Yours.
  const mine=card(2);assert.match(await mine.innerText(),/Yours/);assert.match(await mine.innerText(),/\d\d:\d\d/);assert.match(await mine.innerText(),/Customer replied/);assert.match(await mine.innerText(),/No action in 30 min/);
  assert.deepEqual(await texts(mine.locator('.moActions .btn')),['Deliver','Not expired yet','Report problem','Pass to '+other]);
  assert.equal(await mine.locator('.moBox button').count(),1);await mine.locator('.moBox button').click();assert.deepEqual(await copied(page),['aysel.numune@example.com\nNumune2027']);
  assert.doesNotMatch(await mine.innerText(),/\$|Sale|Profit/,'a Spotify card never shows a price');
  assert.match(await card(3).innerText(),new RegExp(other+' is working'));assert.equal((await boxes(card(3).locator('.moBox'))).length,0);assert.equal(await card(3).locator('.moActions .btn').count(),0);
  assert.match(await card(4).innerText(),/Waiting for customer/);
  // Ordinary products.
  assert.deepEqual((await texts(card(5).locator('.moPay>div'))).map(flat),['Sale$2.80','Cost$1.90','Profit$0.90']);
  assert.deepEqual(await texts(card(5).locator('.moActions .btn')),['Deliver','Wrong password']);
  await card(5).locator('.moBox button').click();assert.deepEqual(await copied(page),['nigar.numune@example.com\nNumune1122']);
  await card(5).locator('.paymentOrderCardNumber').click();assert.deepEqual(await copied(page),['17244']);
  assert.match(await card(6).innerText(),/Updated password[\s\S]*Customer updated the password/);
  const both=card(8);assert.equal(flat(await both.locator('.moNames>b').innerText()),'Netflix Private + Canva Pro');
  assert.deepEqual(await texts(both.locator('.moBox h4')),['Netflix Private','Canva Pro']);
  assert.deepEqual((await texts(both.locator('.moPay>div'))).map(flat),['Sale$4.30','Cost$2.90','Profit$1.40'],'the sum of the order');
  for(const button of await both.locator('.moBox button').all())await button.click();assert.deepEqual(await copied(page),['iki.a@example.com\nIki-A','iki.b@example.com\nIki-B']);
  assert.equal((await boxes(card(9).locator('.moBox'))).length,0,'no login, no box');
  for(const n of [1,2,5,6,7,8,9]){const list=await boxes(card(n).locator('.moActions .btn'));
   // SS-1: on a phone the two rarer buttons of a taken Spotify order share the last row.
   if(phone&&n===2){const [deliver,early,report,pass]=list;oneColumn([deliver,early],'card 2');assert.ok(early.b<=report.y&&report.y===pass.y&&report.r<=pass.x&&Math.abs(report.w-pass.w)<=1&&pass.r<=deliver.r+1,'card 2 last row');}
   else oneColumn(list,'card '+n);if(phone)assert.ok(list.every(r=>r.h>=40));}
  assert.deepEqual(await layout(page,'.sellerOrderCard'),[]);
  const words=await view.innerText();assert.doesNotMatch(words,EMOJI);assert.doesNotMatch(words,/[əƏşŞğĞıİ]/,'English only');
  await mine.locator('.paymentOrderCardToggle').click();await refresh.click();await page.waitForTimeout(400);
  assert.equal(await mine.locator('.moBody').isVisible(),false,'a closed card stays closed after the list is read again');
  await tabs.nth(1).click();const given=card(20);await given.waitFor();await given.locator('.deliveredAccountSummary').waitFor({state:'attached'});
  assert.equal(await given.locator('.deliveredAccountSummary').isVisible(),false,'one heading, also before the late stylesheet');
  await showAll(page,'.sellerOrderCard');
  await given.locator('.deliveredAccountUnit').waitFor();assert.match(await given.innerText(),/Delivered account/);assert.equal(await given.locator('.deliveredAccountUnit button').count(),1);
  await given.locator('.deliveredAccountUnit button').click();assert.deepEqual(await copied(page),['verilen.numune@example.com\nVerilen-1']);
  assert.deepEqual(await layout(page,'.sellerOrderCard'),[]);assert.deepEqual(errors,[]);await close();
 });
});
