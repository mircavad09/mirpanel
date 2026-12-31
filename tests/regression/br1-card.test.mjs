// BR-1 C: the order card in the real panel with synthetic answers.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {existsSync} from 'node:fs';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {answer,data,order,NOW} from './ms1-orders-data.mjs';

const SHOTS=process.env.MIRPANEL_BR1_SHOTS,WIDTHS=[1280,900,390,320];
const art=(...names)=>names.map(([title,picture])=>({title,image:'/assets/'+picture+'.png'}));
const done=(at,x={})=>({status:'completed',customerStatus:'completed',completedAt:at,createdAt:'2026-12-29T15:00:00Z',...x});
const items=(...rows)=>rows.map(([title,planName,quantity,unitCents])=>({title,planName,quantity,unitCents}));
const LONG='Nümunə Uzunsoyadlı Müştəri Adıgözəlzadə';
// Two and three products, large sums, a loss, a payment error and a delivery that stands still.
const own=(()=>{
 const two=order(17001,done('2026-12-29T17:10:00Z',{title:'CapCut Pro',cents:2498,remainingDelivery:[0,0],customerName:LONG,items:items(['CapCut Pro','1 aylıq',1,499],['Netflix Ümumi','1 aylıq',1,1999]),artwork:art(['CapCut Pro','capcut'],['Netflix Ümumi','netflix'])}));
 const many=order(17002,done('2026-12-29T17:05:00Z',{title:'CapCut Pro',cents:1234567,remainingDelivery:[0,0,0,0],finance:{saleCents:1234567,feeCents:37037,costCents:1300000,profitCents:-102470,feeState:'confirmed'},
  costEvidence:[],items:items(['CapCut Pro','1 aylıq',2,499],['Netflix Ümumi','1 aylıq',1,1999],['Spotify Premium (Öz hesabınız)','12 aylıq',1,500],['Canva Pro','1 aylıq',1,499]),artwork:art(['CapCut Pro','capcut'],['Netflix Ümumi','netflix'],['Spotify Premium (Öz hesabınız)','spotify'],['Canva Pro','canva'])}));
 const stands=order(17003,{status:'approved',remainingDelivery:[1],supplierProgress:{waitingBalance:true},createdAt:'2026-12-29T16:20:00Z',workforce:null});
 const failed=order(17004,{status:'approved',remainingDelivery:[1],paymentConfirmed:false,epointEvidence:{status:'failed',code:'116',message:'Balans çatmır',rrn:'600000000444',transaction:'te_sintetik_x',cardMask:'•••• 4419'},externalPayment:null});
 return {two,many,stands,failed};
})();
// One order for every button; BUTTONS is what the MS-1 card held (1b235642), it is never fitted to the new card.
const kinds=(()=>{
 const waiting={status:'approved',remainingDelivery:[1]},old=done('2026-12-20T17:10:00Z',{remainingDelivery:[0]});
 return {delivery:order(18001,waiting),renewal:order(18002,{...waiting,renewal:{line:0,due:true,title:'Netflix Ümumi',sourceOrderCode:'12001',expiresOn:'2026-12-28'},items:[{title:'Netflix Ümumi',planName:'1 aylıq',quantity:1,renewalKind:'renew'}]}),
  review:order(18003,{status:'reviewing',paymentConfirmed:false,paymentSource:'card',epointEvidence:null,externalPayment:null,receiptAvailable:true}),
  worker:order(18004,{status:'reviewing',paymentConfirmed:false,paymentSource:'card',epointEvidence:null,externalPayment:null,receiptAvailable:true,workforce:{ownerRole:'employee'}}),
  finished:order(18005,{...old,receiptAvailable:true,canStopPlan:true}),stopped:order(18006,{...old,planStop:{stopped:true,canUndo:true,used:1,months:3}}),
  noCost:order(18007,{...waiting,finance:{saleCents:360,feeCents:11,costCents:null,profitCents:null,feeState:'confirmed',costReason:'Maya yazılmayıb'}}),
  held:order(18008,{...waiting,externalPayment:{hold:true,state:'paid',feeBasisPoints:300}}),recovery:order(18009,{...waiting,deliveryCredentialRecovery:true})};
})();
const BUTTONS={
 'owner all':{"delivery":"orderDelivery teamProblem","renewal":"renewalComplete teamProblem","review":"openReceipt orderDelivery teamProblem","worker":"openReceipt orderDelivery teamProblem","finished":"completedRefund openReceipt orderProcurementCost orderStatusShare planStop","stopped":"completedRefund orderProcurementCost orderStatusShare planStop","noCost":"orderDelivery orderProcurementCost teamProblem","held":"orderDelivery teamProblem","recovery":"completedRefund orderDelivery teamProblem"},
 'owner pending':{"delivery":"cancelFulfillment orderDelivery teamProblem","renewal":"cancelFulfillment renewalComplete teamProblem","review":"cancelFulfillment orderDelivery teamProblem","worker":"cancelFulfillment orderDelivery teamProblem","finished":"completedRefund orderProcurementCost orderStatusShare planStop","stopped":"completedRefund orderProcurementCost orderStatusShare planStop","noCost":"cancelFulfillment orderDelivery orderProcurementCost teamProblem","held":"cancelFulfillment orderDelivery teamProblem","recovery":"completedRefund orderDelivery teamProblem"},
 'staff pending':{"delivery":"orderDelivery teamProblem","renewal":"renewalComplete teamProblem","review":"orderDelivery teamProblem","worker":"orderDelivery teamProblem","finished":"completedRefund orderStatusShare","stopped":"completedRefund orderStatusShare","noCost":"orderDelivery teamProblem","held":"orderDelivery teamProblem","recovery":"completedRefund orderDelivery teamProblem"}};
const line=(title,email)=>({title,plan:'1 aylıq',accounts:[{kind:'stock',at:'2026-12-29T17:02:00Z',fields:[{key:'email',label:'E-poçt',value:email},{key:'password',label:'Şifrə',value:'Numune-1'}]}]});
function reply(url,role,every){
 const u=new URL(url,'http://local'),known=answer(url,{role}),q=u.searchParams;
 if(u.pathname.endsWith('/delivered-accounts')&&u.pathname.includes(own.two.id))return {cancelled:false,lines:[line('CapCut Pro','capcut.numune@example.com'),line('Netflix Ümumi','netflix.numune@example.com')]};
 if(!known?.orders||q.get('search'))return known;
 const strip=o=>{if(role==='owner')return o;const {finance,costEvidence,...rest}=o;return rest;};
 if(every)return {...known,orders:Object.values(kinds).map(strip)};
 const extra={today:[own.two,own.many],pending:q.get('pendingStage')==='customer'?[]:[own.stands,own.failed]}[q.get('tab')||'pending']||[];
 return {...known,orders:[...extra.map(strip),...known.orders]};
}

test('order card: open by default, three parts, pictures one behind the other, roles and sizes',{timeout:115000},async t=>{
 process.env.MIRPANEL_RUNTIME_ROLE='web';
 const {startTeamShell}=await import('../../scripts/team-shell-harness.mjs');
 const probe=createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const {port}=probe.address();await new Promise(r=>probe.close(r));
 const h=await startTeamShell({port});
 const {chromium}=await import(process.env.MIRPANEL_PLAYWRIGHT?pathToFileURL(process.env.MIRPANEL_PLAYWRIGHT).href:'playwright');
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 if(SHOTS)await mkdir(SHOTS,{recursive:true});
 async function panel(width,role='owner',every=false){
  const c=await browser.newContext({viewport:{width,height:900},isMobile:width<700,hasTouch:width<700,locale:'az-AZ',timezoneId:'Asia/Baku',reducedMotion:'reduce'}),page=await c.newPage(),errors=[],calls=[];
  page.setDefaultTimeout(9000);page.on('pageerror',e=>errors.push(e.message));
  const login=await page.request.post(h.base+(role==='owner'?'/api/login':'/api/team/login'),{headers:{origin:h.base},data:role==='owner'?h.ownerLogin:{login:'qa.staff',password:'Synthetic-staff-1'}});
  assert(login.ok(),role+' sign-in');
  await page.clock.install({time:new Date(NOW)});
  await c.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.hostname==='mirpanel.com'){const file=resolve('.'+decodeURIComponent(u.pathname));return existsSync(file)?route.fulfill({path:file}):route.fulfill({status:404,body:''});}
   if(u.origin!==h.base)return route.abort();
   if(route.request().method()==='GET'){const known=reply(u.pathname+u.search,role,every);if(known){calls.push(u.pathname+u.search);return route.fulfill({json:known}).catch(()=>{});}}
   return route.continue();
  });
  await page.goto(h.base+(role==='owner'?'/admin.html':'/team'),{waitUntil:'domcontentloaded'});
  await page.locator('#adminSidebar [data-view].active').waitFor({state:'attached'});
  const tap=async q=>{const n=page.locator(q).first();await n.waitFor({state:'attached'});await n.evaluate(e=>e.click());};
  await tap('#adminSidebar [data-view="paymentOrders"]');
  const card=o=>page.locator(`#paymentOrdersList [data-payment-order-id="${o.id}"]`),text=async n=>(await n.innerText()).replace(/\s+/g,' ').trim();
  const shot=async(name,o)=>{if(!SHOTS)return;await page.waitForTimeout(250);await (o?card(o):page).screenshot({path:`${SHOTS}/${name}-${width}.png`});};
  // Nothing leaves the page or its card, and no two parts of a card cover each other.
  const tidy=async where=>assert.deepEqual(await page.evaluate(()=>{const out=[];if(document.documentElement.scrollWidth>innerWidth)out.push('page '+document.documentElement.scrollWidth);
   for(const c of document.querySelectorAll('.moOrder'))if(c.offsetParent){const edge=c.getBoundingClientRect();
    const leaf=[...c.querySelectorAll('.moHead>:not(.paymentOrderCardToggle),.moGoods>*,.moName>*,.moWho>*,.moPay>*,.moPay b,.moBox,.moBox h4,.moField>*,.deliveredAccountField>*,.moProductName,.moFacts b,.moInfo>summary,.moActions>*,.moNotes p')].map(e=>[e,e.getBoundingClientRect()]).filter(([e,b])=>b.width&&b.height&&e.checkVisibility());
    for(const [e,b] of leaf)if(b.right>edge.right+.5||b.left<edge.left-.5||e.tagName!=='BUTTON'&&e.scrollWidth>e.clientWidth+1&&getComputedStyle(e).display!=='inline')out.push(c.dataset.orderCode+' out '+e.className+' '+e.textContent.slice(0,30));
    for(let i=0;i<leaf.length;i++)for(let j=i+1;j<leaf.length;j++){const [a,x]=leaf[i],[b,y]=leaf[j];if(a.contains(b)||b.contains(a))continue;if(Math.min(x.right,y.right)-Math.max(x.left,y.left)>1&&Math.min(x.bottom,y.bottom)-Math.max(x.top,y.top)>1)out.push(c.dataset.orderCode+' '+a.className+' x '+b.className);}}
   return out;}),[],where);
  const settle=()=>page.waitForFunction(()=>!document.querySelector('#paymentOrdersList[aria-busy=true]'));
  return {page,c,tap,card,text,shot,tidy,errors,calls,settle,tab:k=>tap(`[data-payment-order-tab="${k}"]`)};
 }
 const sizes=(name,fn,role)=>Promise.all(WIDTHS.map(width=>t.test(name+' '+width,async()=>{const p=await panel(width,role);await fn(p,width);assert.deepEqual(p.errors,[]);await p.c.close();})));
 // The buttons a card holds, by what they do.
 const buttons=n=>n.evaluate(c=>[...c.querySelectorAll('.moActions button')].filter(b=>!b.hidden).map(b=>Object.keys(b.dataset).filter(k=>k!=='teamNoTranslate')[0]).sort().join(' '));
 const box=(p,o,q)=>p.card(o).locator(q).first().evaluate(n=>{const b=n.getBoundingClientRect();return {x:b.x,y:b.y,right:b.right,bottom:b.bottom,w:b.width,h:b.height};});
 // Cards above grow while their accounts load, so a part is brought to the screen until its account is there.
 const bring=(p,o,q,text)=>p.page.waitForFunction(([id,q,text])=>{const n=document.querySelector(`#paymentOrdersList [data-payment-order-id="${id}"] ${q}`);if(!n)return false;if(n.innerText.includes(text))return true;(n.offsetParent?n:n.closest('.moOrder')).scrollIntoView({block:n.offsetParent?'center':'start',behavior:'instant'});return false;},[o.id,q,text]);
 const boxes=(p,o,qs)=>p.card(o).evaluate((c,qs)=>qs.map(q=>{const b=c.querySelector(q).getBoundingClientRect();return {x:b.x,y:b.y,right:b.right,bottom:b.bottom,w:b.width,h:b.height};}),qs);
 try{
  for(const [role,tab] of [['owner','all'],['owner','pending'],['staff','pending']])await t.test('no button is lost: '+role+' '+tab,async()=>{
   const p=await panel(1280,role,true);if(tab!=='pending')await p.tab(tab);await p.card(kinds.recovery).waitFor();await p.card(kinds.recovery).locator('[data-team-problem]').waitFor();
   const seen={};for(const [name,o] of Object.entries(kinds))seen[name]=await buttons(p.card(o));
   if(SHOTS)console.log('BUTTONS',role+' '+tab,JSON.stringify(seen));assert.deepEqual(seen,BUTTONS[role+' '+tab]);assert.deepEqual(p.errors,[]);await p.c.close();
  });
  await sizes('waiting: open, three parts, the reason stands on the card, a closed card stays closed',async(p,width)=>{
   const first=data.delivery[0],card=p.card(first);await card.waitFor();
   assert.equal(await card.locator('.moDetails').isVisible(),true,'open by default');
   assert.equal(await p.page.locator('.paymentOrderCardToggle[aria-expanded=false]').count(),0);
   await bring(p,first,'.moOwn','musteri@example.com');
   const asked=new Set(p.calls.filter(x=>x.endsWith('/details'))).size,shown=await p.page.locator('.moOrder').count();
   assert(shown>=7&&asked<shown,'only cards near the screen ask for the account: '+asked+' of '+shown);
   await card.locator('[data-team-problem]').waitFor();
   const [main,pay,box1]=await boxes(p,first,['.moMain','.moPay','.moActions']);
   if(width===1280||width===900)assert(main.right<=pay.x&&pay.right<=box1.x,'product, money, buttons');
   else assert(main.bottom<=pay.y&&main.bottom<=box1.y&&pay.right<=box1.x,'money and buttons under the product');
   assert.match(await p.text(card),/^№ 16102 Təhvil gözləyir Bu gün, 21:16 ?14 dəqiqədir gözləyir Netflix Ümumi 1 aylıq · 1 ədəd Gmail musteri@example\.com Şifrə Test-Pass-123 Kopyala Müştəri Nümunə Müştəri 1 Ödəniş Birbank Ətraflı Ödənilib 3,60 ₼ Maya 0,70 ₼ Komissiya 0,11 ₼ Qazanc 2,79 ₼ Təhvil et Problem bildir Ləğv et$/i);
   assert.deepEqual(await card.evaluate(n=>[n,n.querySelector('.moPay .isPaid b'),n.querySelector('.moPay .moGain b'),n.querySelector('.moActions .primary'),n.querySelector('.statusPill')].map((e,i)=>getComputedStyle(e)[i===0||i===3?'backgroundColor':'color'])),['rgb(20, 21, 24)','rgb(245, 200, 66)','rgb(74, 222, 128)','rgb(245, 200, 66)','rgb(245, 200, 66)']);
   assert.equal(await p.page.locator('[data-payment-order-tab=pending]').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(244, 201, 61)','the chosen section is yellow');
   const danger=await box(p,first,'.moActions .danger');assert(danger.right>=(await card.boundingBox()).x+(await card.boundingBox()).width-20,'cancel stands on the right');
   assert.match(await p.text(p.card(own.stands).locator('.moNotes')),/Avtomatik alış balans gözləyir/);
   assert.match(await p.text(p.card(own.failed).locator('.moNotes')),/Ödəniş alınmadı · Kod 116 · Balans çatmır/);
   await p.shot('gozleyen',first);
   // RRN and dates wait under "Ətraflı".
   assert.doesNotMatch(await p.text(card),/RRN|600000000|te_sintetik|4419|22001|Gediş/);
   await card.locator('.moInfo>summary').evaluate(n=>n.click());
   const more=await p.text(card.locator('.moInfo'));assert.match(more,/Sifariş verilib 29 dekabr, 21:16.*Ödəniş təsdiqi 29 dekabr, 21:16.*RRN 600000000101.*Əməliyyat te_sintetik_1.*Kart •••• 4419.*Müştəri № #22001.*Komissiya faizi 3%/);assert.doesNotMatch(more,/Gediş/);
   await p.tidy('waiting '+width);await p.shot('etrafli',first);
   // The owner closes one card; a refresh keeps it closed and the others open.
   const other=p.card(data.delivery[1]);await other.locator('.paymentOrderCardToggle').evaluate(n=>n.click());assert.equal(await other.locator('.moDetails').isVisible(),false);
   assert.match(await p.text(other),/№ 16101 .*CapCut Pro · Nümunə Müştəri 2 · 5,99 ₼$/);
   for(let i=0;i<2;i++){await p.tap('#paymentOrdersRefresh');await p.settle();await p.page.waitForTimeout(200);}
   assert.equal(await other.locator('.moDetails').isVisible(),false,'stays closed');assert.equal(await card.locator('.moDetails').isVisible(),true);
   assert.equal(await card.locator('.moInfo').evaluate(n=>n.open),true);await p.tidy('closed '+width);
   await p.tap('[data-payment-pending-stage=customer]');const wait=p.card(data.customer[0]);await wait.locator('.moRequest b').waitFor();
   assert.match(await p.text(wait.locator('.moNotes [data-order-request]')),/^Müştəridən gözlənilir: Şifrə səhvdir$/);assert.match(await p.text(wait),/3 gündür cavab yoxdur/);
   await wait.locator('.moInfo>summary').evaluate(n=>n.click());assert.match(await p.text(wait.locator('.moInfo')),/Göndərilib 26 dekabr, 20:10 Göndərən Nümunə İşçi Müştəri oxuyub 26 dekabr, 22:22/);
   assert.equal(await buttons(wait),'cancelFulfillment');await p.tidy('customer '+width);
  });
  await sizes('several products: pictures one behind the other, every name and account on its own',async(p,width)=>{
   await p.tab('today');const card=p.card(own.two);await card.waitFor();await bring(p,own.two,'.moGiven','netflix.numune@example.com');await card.locator('[data-completed-refund]').waitFor();
   for(const [o,n] of [[own.two,2],[own.many,3]]){
    await p.card(o).scrollIntoViewIfNeeded();
    await p.page.waitForFunction(([id,n])=>{const all=[...document.querySelectorAll(`[data-payment-order-id="${id}"] .paymentOrderArtwork img`)];return all.length===n&&all.every(i=>i.complete&&i.naturalWidth);},[o.id,n]);
    const seen=await p.card(o).evaluate(c=>{c.querySelector('.paymentOrderArtwork').scrollIntoView({block:'center',behavior:'instant'});const frame=c.querySelector('.paymentOrderArtwork').getBoundingClientRect();return [...c.querySelectorAll('.paymentOrderArtworkUnit')].map(n=>{const b=n.getBoundingClientRect();let own=0,all=0;for(let x=1;x<20;x++)for(let y=1;y<20;y++){all++;if(n.contains(document.elementFromPoint(b.x+b.width*x/20,b.y+b.height*y/20)))own++;}return {x:b.x,y:b.y,part:own/all,ratio:b.width/b.height,inside:b.right<=frame.right+1&&b.top>=frame.top-1&&b.bottom<=frame.bottom+1};});});
    assert.equal(seen.length,n);assert(seen[0].part>.95,'the first product stands in front: '+JSON.stringify(seen));
    for(let i=1;i<n;i++)assert(seen[i].x>seen[i-1].x+15&&seen[i].part>.5&&seen[i].inside,'picture '+i+' looks out to the right: '+JSON.stringify(seen[i]));
    assert(seen.every(x=>Math.abs(x.ratio-1)<.05));
   }
   assert.equal(await p.text(p.card(own.many).locator('.paymentOrderArtworkMore')),'+2','five units, three pictures');
   const text=await p.text(card);
   assert.match(text,/CapCut Pro ?\+ ?Netflix Ümumi 1 aylıq · 1 ədəd \+ 1 aylıq · 1 ədəd/);
   await card.locator('.moInfo>summary').evaluate(n=>n.click());assert.match(await p.text(card.locator('.moFacts')),/CapCut Pro · 1 aylıq 1 ədəd · 4,99 ₼.*Netflix Ümumi · 1 aylıq 1 ədəd · 19,99 ₼/);await card.locator('.moInfo>summary').evaluate(n=>n.click());
   assert.match(await p.text(card.locator('.moGiven')),/^Verilən hesab · CapCut Pro Gmail capcut\.numune@example\.com Şifrə Numune-1 Kopyala Verilən hesab · Netflix Ümumi Gmail netflix\.numune@example\.com Şifrə Numune-1 Kopyala$/);
   const many=p.card(own.many);assert.equal(await many.locator('.moNames>b>strong,.moNames>b>span:not(.moPlus,.moTimes)').count(),5);assert.match(await p.text(many.locator('.moPay')),/12 345,67 ₼ Maya 13 000,00 ₼ Komissiya 370,37 ₼ Zərər -1 024,70 ₼/);
   assert.equal(await many.locator('.moLoss b').evaluate(n=>getComputedStyle(n).color),'rgb(255, 154, 163)');
   const rows=await card.locator('.moPay>div').evaluateAll(ns=>[new Set(ns.map(n=>Math.round(n.getBoundingClientRect().y))).size,ns.length]);
   assert.equal(rows[0],rows[1],'the money stands one under another');
   const auto=p.card(data.today[1]);await auto.getByText('Avtomatik təhvil',{exact:true}).waitFor();
   assert.equal(await buttons(card),'completedRefund orderProcurementCost orderStatusShare');
   const claim=p.card(data.today[2]);await claim.locator('.moInfo').filter({hasText:'Nümunə Satıcı götürdü'}).waitFor();assert.doesNotMatch(await p.text(claim),/götürdü/);await claim.locator('.moInfo>summary').evaluate(n=>n.click());assert.match(await p.text(claim.locator('.moInfo')),/Nümunə Satıcı götürdü/);
   await p.tidy('today '+width);await p.shot('iki-mehsul',own.two);await p.shot('cox-mehsul',own.many);
  });
  await sizes('cancelled: paid, returned and where; the reason waits under "Ətraflı"',async(p,width)=>{
   await p.tab('cancelled');const [full,part,none,unpaid]=data.cancelled,card=p.card(full);await card.locator('[data-order-by]').filter({hasText:'Ləğv etdi'}).waitFor();
   assert.match(await p.text(card.locator('.moHead')),/№ 16071 Ləğv edilib Bu gün, 16:31 ?Ləğv etdi: Nümunə İşçi/i);
   assert.match(await p.text(card.locator('.moPay')),/^Ödənilib 3,60 ₼ Qaytarılıb 3,60 ₼ Hara Balansa$/);
   assert.match(await p.text(p.card(part).locator('.moPay')),/^Ödənilib 5,99 ₼ Qaytarılıb 2,50 ₼ Hara Balansa$/);
   assert.match(await p.text(p.card(none).locator('.moPay')),/^Ödənilib 4,99 ₼ Qaytarılıb Qaytarılmayıb$/);
   assert.match(await p.text(p.card(unpaid).locator('.moPay')),/^Ödənilib Alınmayıb$/);
   assert.doesNotMatch(await p.text(card),/fikrini dəyişdi/);await card.locator('.moInfo>summary').evaluate(n=>n.click());assert.match(await p.text(card.locator('.moInfo')),/Ləğvin səbəbi Müştəri fikrini dəyişdi/);
   await bring(p,part,'.moGiven','kohne@example.com');assert.match(await p.text(p.card(part).locator('.moGiven')),/^Əvvəl verilən hesab/);
   assert.equal(await buttons(card),'');await p.tidy('cancelled '+width);await p.shot('legv',part);
   await p.tab('expiring');await p.card(data.ended[0]).waitFor();assert.equal(await p.card(data.ended[0]).locator('.moDetails').isVisible(),true);assert.match(await buttons(p.card(data.ended[0])),/contactedPayment/);await p.tidy('ended '+width);
  });
  await sizes('a worker sees the same card without money and keeps every button',async(p,width)=>{
   const card=p.card(data.delivery[0]);await bring(p,data.delivery[0],'.moOwn','Test-Pass-123');
   for(const one of await p.page.locator('.moOrder').all())assert.doesNotMatch(await p.text(one),/₼|Maya|Komissiya|Qazanc|Ödənilib/);
   assert.equal(await p.page.locator('.moPay').count(),0);
   if(width>=900){const [body,actions]=await boxes(p,data.delivery[0],['.moBody','.moActions']);assert(body.right-actions.right<=20,'no empty place where the money was');}
   await card.locator('[data-team-problem]').waitFor();assert.equal(await buttons(card),'orderDelivery teamProblem');await p.tidy('worker '+width);await p.shot('isci',data.delivery[0]);
  },'staff');
 }finally{await browser.close();await h.close();}
});
