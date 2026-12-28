import test from 'node:test';
import assert from 'node:assert/strict';
import {shopFixture} from '../../scripts/shop-test-fixture.mjs';
import {ensurePrivateSupport,supportCustomer,supportStaff} from '../../mirpanel-admin/community/private-support.mjs';
import {balanceChatEvents,backfillReviewingTopups} from '../../mirpanel-admin/community/balance-chat.mjs';
import {mkdir,readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';

test('card-to-card notice is a single mutable event, private receipts and immutable ledger snapshot',{timeout:60000},async()=>{
 const f=await shopFixture(),{pool,shop,id,method}=f;
 try{
  await ensurePrivateSupport(pool);
  await pool.query(f.db.read('supabase/migrations/202611090911_fulfillment_cancellation.sql'));
  await pool.query('create table customer_read_staff(user_id text primary key references "user"(id),active boolean,support boolean)');
  await pool.query("insert into customer_read_staff values('b',true,true)");
  await pool.query('alter table wallet_topups add column if not exists rejection_reason text');
  const submit=async(user,mime='image/png')=>{
   const t=await shop.topup({user},{amount:'20',methodId:method,requestId:id()});
   const path='topup/'+t.id+'/synthetic';f.files.set(path,Buffer.from('abc'));
   await shop.savedReceipt({user},null,'topup',t.id,{path,size:3,mimeType:mime});
   await shop.submitTopup({user},t.id);return t.id;
  };
  const first=await submit('a'),thread=(await pool.query("select id from support_threads where user_id='a'")).rows[0].id;
  const read=(owner=false)=>balanceChatEvents(pool,thread,'a',{owner,customer:!owner});
  let [card]=await read();assert.equal(card.status,'reviewing');assert.equal(card.receiptMime,'image/png');assert.equal(card.customerRead,false);
  const customer=await supportCustomer(pool,{userId:'a'},'thread',{}, {id:thread});assert.equal(customer.balanceEvents?.[0].topupId,first);
  const queue=await supportStaff(pool,'owner','list');assert(queue.threads.some(row=>row.id===thread&&row.unread===1&&row.last_message.includes('20,00')));
  const staff=await supportStaff(pool,'b','thread',{}, {id:thread});assert.equal(staff.balanceEvents?.[0].topupId,first);assert.equal(staff.balanceEvents?.[0].receiptMime,undefined);
  const marker=(await pool.query('select seq::text from support_messages where id=$1',[first])).rows[0];
  await supportCustomer(pool,{userId:'a'},'read',{threadId:thread,seq:marker.seq});
  assert.equal((await supportStaff(pool,'b','thread',{}, {id:thread})).balanceEvents?.[0].customerRead,true);
  const quoted=await supportCustomer(pool,{userId:'a'},'send',{threadId:thread,clientId:id(),body:'Sintetik qəbz cavabı',orderEventId:'topup:'+first});
  assert(quoted.messages.some(m=>m.orderReply?.id==='topup:'+first&&m.orderReply.body==='Balans artırma'));
  const other=await supportCustomer(pool,{userId:'b'},'start');
  await assert.rejects(supportCustomer(pool,{userId:'b'},'send',{threadId:other.thread.id,clientId:id(),body:'Sintetik qəbz cavabı',orderEventId:'topup:'+first}),e=>e.status===404);
  assert.equal((await balanceChatEvents(pool,thread,'b',{customer:true})).length,0);
  assert.equal((await balanceChatEvents(pool,thread,'a',{}))[0].receiptMime,undefined);
  await assert.rejects(shop.admin(pool,{id:'b'},{action:'approve',id:first,amount:'20'}),e=>e.status===403);
  await assert.rejects(shop.topupReceipt({user:'b'},first));
  await Promise.all([1,2].map(()=>shop.admin(pool,{id:'owner'},{action:'approve',id:first,amount:'20'})));
  const after=await read(true);assert.equal(after.length,1);assert.equal(after[0].status,'approved');assert.equal(after[0].before,0);assert.equal(after[0].after,2000);
  const second=await submit('a','application/pdf');
  assert.equal((await read()).find(c=>c.topupId===second).receiptMime,'application/pdf');
  const race=await Promise.allSettled([shop.admin(pool,{id:'owner'},{action:'approve',id:second,amount:'20'}),shop.admin(pool,{id:'owner'},{action:'reject',id:second,reason:'Çek oxunmur'})]);
  assert.equal(race.filter(r=>r.status==='fulfilled').length,1);
  assert.equal((await read()).find(c=>c.topupId===first).after,2000);
  await pool.query('update wallet_topups set receipt_deleted_at=now() where id=$1',[first]);
  assert.equal((await read()).find(c=>c.topupId===first).receiptAvailable,false);
  const old=id(),reviewing=id();await pool.query("insert into wallet_topups(id,user_id,request_id,requested_cents,method_id,status) values($1,'a',$2,2000,$3,'rejected'),($4,'a',$5,2000,$3,'reviewing')",[old,id(),method,reviewing,id()]);
  await backfillReviewingTopups(pool);await backfillReviewingTopups(pool);assert.equal((await read()).length,3);
  assert(!(await read()).some(c=>c.topupId===old));
 }finally{await f.close();}
});

test('receipt and decision dialogs, single live icon animation, reduced motion and compact layout',{timeout:60000},async()=>{
 const pw=process.env.MIRPANEL_PLAYWRIGHT,{chromium}=await import(pw?(pw.startsWith('file:')?pw:pathToFileURL(pw).href):'playwright');
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{}),shots=process.env.MIRPANEL_BB1_SHOTS;
 try{
  if(shots)await mkdir(shots,{recursive:true});
  for(const width of [390,1280])for(const admin of [false,true]){
   const page=await browser.newPage({viewport:{width,height:844}}),errors=[];let baseline=false;page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',async route=>{
    const url=new URL(route.request().url()),file=url.pathname.split('/').at(-1);
    if(url.hostname==='fixture.supabase.co')return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="160" height="200"><rect width="160" height="200" rx="8" fill="white"/><text x="12" y="35" font-size="14">TEST RECEIPT</text><text x="12" y="80" font-size="20">20.00 AZN</text></svg>'});
    if(url.pathname==='/api/payments/shop/topup/receipt')return route.fulfill({json:{url:'https://fixture.supabase.co/receipt'}});
    if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><link rel=stylesheet href="/community-assets/order-chat-cards.css"><link rel=stylesheet href="/community-assets/${admin?'private-support':'customer-chat'}.css"><style>body{background:#151619;color:white;font:14px system-ui;margin:0}#chat{display:flex;flex-direction:column;gap:8px;width:min(100% - 24px,390px);margin:auto;padding:12px 0}</style><main id=chat></main><script type=module>${baseline?`import {orderChatCard} from '/community-assets/order-chat-cards.js';document.querySelector('#chat').append(orderChatCard({id:'old',kind:'paid',at:'2026-12-23T00:32:00+04:00',orderCode:'123',lines:[{title:'Test product',quantity:1}],amount:100,currency:'AZN'},{admin:${admin}}));`:`
     import {orderChatCard,createNoticeMotion} from '/community-assets/order-chat-cards.js';
     const host=document.querySelector('#chat'),motion=createNoticeMotion(),at='2026-12-23T00:32:00+04:00';
     window.calls=[];window.card={id:'topup:test',topupId:'test',kind:'topup',status:'reviewing',amount:2000,at,changedAt:at,receiptAvailable:true,receiptMime:'image/png',currentBalance:1601,canDecide:${admin}};
     const options={admin:${admin},customerName:'Synthetic customer',${admin?"onDecision:()=>draw(),topupAction:async b=>{if(b.action==='receipt')return {url:'https://fixture.supabase.co/receipt'};window.calls.push(b);if(window.failDecision===500)throw Error('Sintetik xəta');window.card={...window.card,status:b.action==='approve'||window.failDecision===409?'approved':'rejected',reason:b.reason,before:1601,after:3601,actor:'Test',changedAt:'2026-12-23T00:36:00+04:00'};if(window.failDecision===409)throw Object.assign(Error('Already decided'),{status:409});},":""}};
     const history={id:'old',kind:'paid',at,orderCode:'123',lines:[{title:'Test product',quantity:1}],amount:100,currency:'AZN'};
     function draw(){const events=[history,window.card],animate=motion(events);host.replaceChildren(...events.map(e=>orderChatCard(e,{...options,animate:animate.has(e.id)})));}window.draw=draw;draw();`}</script>`});
    if(url.pathname==='/checkout-sounds.js')return route.fulfill({contentType:'text/javascript',body:'export const playCheckoutSound=()=>{};'});
    if(!/^\/community-assets\/[a-z-]+\.(js|css)$/.test(url.pathname))return route.fulfill({status:404});
    const path='mirpanel-admin/community/public/'+file;
    return route.fulfill({contentType:file.endsWith('.css')?'text/css':'text/javascript',body:baseline&&['order-chat-cards.js','order-chat-cards.css'].includes(file)?execFileSync('git',['show','origin/main:'+path]):await readFile(path)});
   });
   if(shots){baseline=true;await page.goto('http://bb1.fixture/?before');await page.locator('.mp-chat-order').waitFor();await page.screenshot({path:shots+'/'+(admin?'admin':'customer')+'-'+width+'-before.png'});baseline=false;}
   await page.goto('http://bb1.fixture/');const card=page.locator('.mp-topup-card');await card.waitFor();
   assert.equal(await page.locator('.mp-notice-enter').count(),0);
   assert.equal(await card.locator('img').count(),0);
   assert(await card.evaluate(n=>n.scrollWidth<=n.clientWidth));
   await card.getByRole('button',{name:'Qəbzə bax →'}).click();await page.waitForFunction(()=>document.querySelector('dialog img')?.naturalWidth>0);await page.keyboard.press('Escape');await page.locator('dialog').waitFor({state:'detached'});
   if(shots){await page.evaluate(()=>document.activeElement?.blur());await page.screenshot({path:shots+'/'+(admin?'admin':'customer')+'-'+width+'-reviewing.png'});}
   if(admin){await card.getByRole('button',{name:'Tamamla'}).click();assert.equal(await page.evaluate(()=>window.calls.length),0);await page.getByRole('button',{name:'Bəli, əlavə et'}).click();await card.getByText('Balans artırıldı',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>window.calls.length),1);}
   else await page.evaluate(()=>{window.card={...window.card,status:'approved',before:1601,after:3601,actor:'Test',changedAt:'2026-12-23T00:36:00+04:00'};window.draw();});
   assert.equal(await page.locator('.mp-notice-enter').count(),1);assert.equal(await card.getByText('36,01 ₼',{exact:true}).count(),1);
   await page.emulateMedia({reducedMotion:'reduce'});assert.equal(await card.locator('.mp-notice-icon path').evaluate(n=>getComputedStyle(n).animationName),'none');
   await page.evaluate(()=>window.draw());assert.equal(await page.locator('.mp-notice-enter').count(),0);
   if(shots)await page.screenshot({path:shots+'/'+(admin?'admin':'customer')+'-'+width+'-approved.png'});
   await page.evaluate(()=>{window.card={...window.card,status:'reviewing',receiptMime:'application/pdf'};window.draw();});await card.getByRole('button',{name:'Qəbzə bax →'}).click();await page.locator('dialog iframe').waitFor();await page.keyboard.press('Escape');await page.locator('dialog').waitFor({state:'detached'});
   if(admin){
    await card.getByRole('button',{name:'Ləğv et'}).click();const inline=card.locator('.mp-topup-inline');assert.equal(await inline.getByRole('button',{name:'Ləğv et'}).isDisabled(),false,'the reason is optional');
    await inline.getByText('Çek oxunmur',{exact:true}).click();await inline.getByRole('textbox').fill('Çek oxunmur — sınaq');
    await page.evaluate(()=>{window.failDecision=500;});await inline.getByRole('button',{name:'Ləğv et'}).click();
    await inline.getByText('Sintetik xəta',{exact:true}).waitFor();assert.equal(await inline.getByRole('textbox').inputValue(),'Çek oxunmur — sınaq');
    await inline.evaluate(form=>{window.failDecision=null;window.calls=[];form.requestSubmit();form.requestSubmit();});
    await card.getByText('Çek oxunmur — sınaq',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>window.calls.filter(b=>b.action==='reject').length),1);
    await page.evaluate(()=>{window.card.status='reviewing';window.failDecision=409;window.draw();});
    await card.getByRole('button',{name:'Ləğv et'}).click();await inline.getByText('Çek oxunmur',{exact:true}).click();
    await inline.getByRole('button',{name:'Ləğv et'}).click();await card.getByText('Balans artırıldı',{exact:true}).waitFor();
   }else{
    const reason='S'.repeat(1000);await page.evaluate(reason=>{window.card={...window.card,status:'rejected',reason};window.draw();},reason);
    assert.equal(await card.locator('.mp-topup-reason').textContent(),reason);assert(await card.evaluate(n=>n.scrollWidth<=n.clientWidth));
   }
   await page.evaluate(()=>{window.card.receiptAvailable=false;window.draw();});assert.equal(await card.getByText('Qəbz artıq mövcud deyil').count(),1);
   assert.deepEqual(errors,[]);await page.close();
  }
 }finally{await browser.close();}
});
