// MS-1 (13-15): the staff notification card, one rule for a customer's active orders, real product pictures.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {supportAdminFixture} from '../../scripts/support-admin-fixture.mjs';
import {supportStaff} from '../../mirpanel-admin/community/private-support.mjs';
import {supportCustomerProfile} from '../../mirpanel-admin/community/support-customer-profile.mjs';
import {customerStatus,unpaidOutcome} from '../../mirpanel-admin/community/order-delivery.mjs';
import {data,day,stockTables} from './ds1-data.mjs';

test('an unfinished or refused payment is never an active order',{timeout:60000},async()=>{
 const f=await supportAdminFixture();
 try{
  await stockTables(f);const d=data(f.pool,f.security);await d.person('say','Say','Sınağı');const thread=await d.say('say','Salam');
  const live=await d.order('say',{expires:day(9)}),waits=await d.order('say',{deliver:false}),manual=await d.order('say',{deliver:false,confirmed:false});
  const bad={};
  for(const [name,payment] of Object.entries({left:{attemptAbandoned:true,state:'awaiting_payment'},refused:{providerStatus:'failed'},closed:{providerStatus:'returned',cancelled:true},halfway:{state:'awaiting_payment'}})){
   bad[name]=(await d.order('say',{deliver:false,confirmed:false})).id;
   await f.pool.query("update public.payment_orders set checkout_snapshot=checkout_snapshot||jsonb_build_object('epointPayment',$2::jsonb) where id=$1",[bad[name],payment]);
  }
  const load=q=>supportStaff(f.pool,'owner','orders',{},{id:thread,...q},{loadCatalog:async()=>({products:[{id:'capcut',image:'/uploads/products/cari.png'}]})});
  const all=await load({});
  assert.deepEqual(all.counts,{all:7,active:3,ended:0,cancelled:4});
  assert.deepEqual((await load({filter:'active'})).orders.map(o=>o.id).sort(),[live,waits,manual].map(o=>o.id).sort());
  assert.deepEqual((await load({filter:'cancelled'})).orders.map(o=>o.id).sort(),Object.values(bad).sort());
  const profile=await supportCustomerProfile(f.pool,thread),chat=(await supportStaff(f.pool,'owner','thread',{},{id:thread,overview:'1'})).overview;
  assert.deepEqual([profile.orderCount,profile.activeCount,chat.orderCount,chat.activeCount],[7,3,7,3],'the profile and the chat read the same numbers');
  // The order card and the counts share one rule.
  const order=epointPayment=>({status:'reviewing',payment_confirmed:false,quantity:1,amount:1,checkout_snapshot:{epointPayment}});
  for(const [payment,status] of [[{attemptAbandoned:true},'rejected'],[{providerStatus:'error'},'rejected'],[{providerStatus:'failed',cancelled:true},'cancelled']]){assert.equal(customerStatus(order(payment),[]),status);assert.equal(unpaidOutcome(order(payment)),status);}
  assert.equal(unpaidOutcome({...order({attemptAbandoned:true}),payment_confirmed:true}),null,'money that arrived later wins');
  assert(all.orders.every(o=>o.items[0].image==='/uploads/products/cari.png'),'the catalog\'s present picture');
 }finally{await f.close();}
});

test('every current catalog picture has a light copy',async()=>{
 const {extractAdminState}=await import('../../mirpanel-admin/core.mjs');
 const names=readFileSync('functions/_fast-product-images.js','utf8');
 for(const p of extractAdminState(readFileSync('app.js','utf8')).products){
  const path=new URL(p.image||'/',  'https://mirpanel.com').pathname;if(!/^\/uploads\/products\/[a-z0-9_-]+\.png$/i.test(path)||readFileSync(path.slice(1)).length<5e5)continue;
  if(!names.includes("'"+path.split('/').at(-1)+"'"))continue; // a picture added later in the panel still opens, only heavier
  assert(existsSync(path.slice(1).replace(/\.png$/,'.perf.webp')),path);
 }
});

test('notification card and orders window on the panel page',{timeout:100000},async t=>{
 const {chromium}=await import(process.env.MIRPANEL_PLAYWRIGHT?pathToFileURL(process.env.MIRPANEL_PLAYWRIGHT).href:'playwright');
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 const origin='https://panel.test',png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
 async function open(width){
  const page=await browser.newPage({viewport:{width,height:800},hasTouch:width<500}),errors=[],asked=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(6000);
  await page.route('**/*',route=>{const u=new URL(route.request().url());
   if(u.origin==='https://mirpanel.com'){asked.push(u.pathname);return u.pathname.includes('yoxdur')?route.fulfill({status:404}):route.fulfill({contentType:'image/png',body:png});}
   if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="az"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/community-assets/private-support.css"><body style="margin:0;background:#0b0c0f;min-height:1600px"></body></html>'});
   const name=u.pathname.split('/').at(-1),file=['mirpanel-admin/community/public/','mirpanel-admin/public/','./'].map(dir=>dir+name).find(existsSync);
   return file&&/\.(js|css)$/.test(name)?route.fulfill({contentType:file.endsWith('.css')?'text/css':'text/javascript',body:readFileSync(file)}):route.fulfill({status:404,body:''});});
  await page.clock.install({time:new Date('2026-12-29T13:17:00Z')});
  await page.goto(origin+'/');
  await page.evaluate(async()=>{
   const m=await import('/community-assets/private-support-staff.js');window.news=[];window.opened=[];let seq=0;
   const bar=document.createElement('aside');bar.hidden=true;document.body.append(bar);
   window.say=(name,body,extra={})=>window.news.push({id:'m'+(++seq),seq:String(seq),sender:'customer',thread_id:'t'+seq,notice_name:name,customer:name,body,created_at:'2026-12-29T13:17:00Z',...extra});
   m.supportSummaryPolling({container:bar,link:document.createElement('a'),onThread:id=>window.opened.push(id),api:async()=>{const events=window.news.splice(0);return {unread:events.length,event_seq:String(seq),events};}});
  });
  await page.waitForTimeout(100);
  const push=async(...list)=>{await page.evaluate(list=>{for(const x of list)window.say(...x);window.dispatchEvent(new Event('online'));},list);await page.waitForFunction(n=>document.querySelectorAll('.ps-alert:not(.is-leaving)').length>=n,list.length);await page.clock.runFor(300);await page.waitForFunction(()=>!document.querySelector('.ps-alert.is-entering')&&!document.getAnimations().length);};
  return {page,errors,asked,push,cards:page.locator('.ps-alert:not(.is-leaving)')};
 }
 try{
  await Promise.all([390,1280].map(width=>t.test('card '+width,async()=>{
   const {page,errors,push,cards}=await open(width);
   await push(['Nərmin Məmmədova','Buyurun, qəbzi göndərdim']);await cards.waitFor();
   const box=await cards.boundingBox();if(width===390)assert(box.x===10&&box.width===370&&box.y<=16,JSON.stringify(box));else assert(box.x+box.width===1264&&box.width===350&&box.y===16,JSON.stringify(box));
   assert.match(await cards.innerText(),/NM\s*Nərmin Məmmədova\s*17:17\s*Buyurun, qəbzi göndərdim/);assert.equal(await cards.evaluate(n=>n.classList.contains('is-problem')),false);
   assert.doesNotMatch(await cards.innerText(),/\p{Extended_Pictographic}/u);
   await page.mouse.move(200,700);await page.clock.runFor(3600);assert.equal(await cards.count(),1);await page.clock.runFor(1500);assert.equal(await cards.count(),0,'five seconds');
   // The mouse over the card stops the clock.
   await push(['Aliyə Yusifova','Hesaba girə bilmirəm',{open_problem:'14570',notice_product:'Netflix Şəxsi'}]);await cards.waitFor();
   assert.match(await cards.innerText(),/Netflix Şəxsi · №14570/);assert.equal(await cards.evaluate(n=>getComputedStyle(n).borderLeftColor),'rgb(255, 80, 88)');
   await cards.hover();await page.clock.runFor(20000);assert.equal(await cards.count(),1,'waits under the mouse');
   await cards.getByRole('button',{name:'Bildirişi bağla'}).click();assert.equal(await cards.count(),0);assert.deepEqual(await page.evaluate(()=>window.opened),[],'X opens nothing');
   // Several messages lie on top of each other.
   await push(['Bir','1'],['İki','2'],['Üç','3']);await page.locator('.ps-alert-more').filter({hasText:'və daha 2 mesaj'}).waitFor();
   assert.equal(await cards.count(),3);{const [a,b]=await page.locator('.ps-alert:not(.is-leaving)').evaluateAll(all=>all.map(n=>n.getBoundingClientRect()).sort((x,y)=>x.bottom-y.bottom).slice(0,2).map(r=>r.bottom));assert(b-a>=5,'the edge of the next card is seen');}assert.equal(await page.locator('.ps-alert:not(.is-behind):not(.is-leaving)').innerText().then(x=>/Üç/.test(x)),true);
   const front=page.locator('.ps-alert:not(.is-behind):not(.is-leaving)');
   const drag=async(dx,dy)=>{const b=await front.boundingBox(),x=b.x+100,y=b.y+50;await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx/2,y+dy/2);await page.clock.runFor(8000);assert.equal(await page.locator('.ps-alert.is-dragging').count(),1,'held by the finger');await page.mouse.move(x+dx,y+dy);await page.mouse.up();await page.mouse.move(200,700);};
   await drag(120,0);assert.equal(await cards.count(),2,'pulled to the right');await page.clock.runFor(400);await drag(0,-60);assert.equal(await cards.count(),1,'pulled up');await page.clock.runFor(400);
   await drag(-60,0);assert.equal(await cards.count(),1,'to the left it returns');assert.deepEqual(await page.evaluate(()=>window.opened),[],'a pull is not a press');
   await page.clock.runFor(400);if(process.env.MS1_SHOTS){await push(['Nuray Səfərova','Təşəkkür edirəm',{open_problem:'14570',notice_product:'Netflix Şəxsi'}]);await page.screenshot({path:process.env.MS1_SHOTS+'/bildiris-'+width+'.png'});await page.locator('.ps-alert:not(.is-behind):not(.is-leaving) .ps-alert-close').click();}await front.click();assert.deepEqual(await page.evaluate(()=>window.opened),['t3'],'the pressed message\'s own conversation');assert.equal(await cards.count(),0);
   // An open window keeps its buttons free and the message is not lost behind it.
   await page.evaluate(()=>{const d=document.createElement('dialog');d.style.cssText='margin:0 0 0 auto;width:360px;max-width:100%;height:200px';d.innerHTML='<button style="width:100%;height:100%">Bağla</button>';document.body.append(d);d.showModal();d.firstChild.onclick=()=>d.close();});
   await push(['Dörd','4']);await page.clock.runFor(9000);assert.equal(await cards.count(),1);await page.getByRole('button',{name:'Bağla',exact:true}).click();assert.equal(await page.locator('dialog[open]').count(),0);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.deepEqual(errors,[]);await page.close();
  })));
  await t.test('product pictures on Render\'s own address',async()=>{
   for(const width of [390,1280]){
    const {page,errors,asked}=await open(width);
    await page.evaluate(async()=>{const {openSupportOrders}=await import('/community-assets/support-orders.js');
     const row=(id,image,product)=>({id,order_code:id,amount:4.99,currency:'AZN',items:[{product,package:'1 aylıq',quantity:1,image}],presentation:{state:'preparing',label:'Hazırlanır'}});
     openSupportOrders({threadId:'t',name:'Nümunə',api:async()=>({canViewDetails:true,counts:{all:3,active:3,ended:0,cancelled:0},orders:[row('1','/uploads/products/netflix.png','Netflix Şəxsi'),row('2','/uploads/yoxdur.png','CapCut Pro'),row('3',null,'Zoom Pro')]})});});
    const art=page.locator('.ps-sheet-art');await page.locator('.ps-sheet-art.has-image').waitFor();
    assert.deepEqual(asked.sort(),['/uploads/products/netflix.png','/uploads/yoxdur.png']);
    const b=await art.first().boundingBox();assert.deepEqual([Math.round(b.width),Math.round(b.height)],[64,36]);
    assert.equal(await art.first().evaluate(n=>getComputedStyle(n).color),'rgba(0, 0, 0, 0)');
    assert.deepEqual(await art.allInnerTexts(),['N','C','Z']);assert.equal(await art.nth(1).locator('img').count(),0);assert.equal(await art.nth(2).evaluate(n=>getComputedStyle(n).color),'rgb(255, 216, 77)');
    assert(await page.locator('.ps-order-accordion-trigger').first().evaluate(n=>n.querySelector('.ps-order-accordion-label').getBoundingClientRect().left>=n.querySelector('.ps-sheet-art').getBoundingClientRect().right+4),'the picture does not cover the name');
    assert.equal(await page.locator('.ps-orders-dialog').evaluate(n=>n.scrollWidth<=n.clientWidth),true);
    if(process.env.MS1_SHOTS)await page.screenshot({path:process.env.MS1_SHOTS+'/sifaris-penceresi-'+width+'.png'});
    assert.deepEqual(errors,[]);await page.close();
   }
  });
 }finally{await browser.close();}
});
