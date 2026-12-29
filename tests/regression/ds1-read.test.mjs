// DS-1 (1.4, 1.5): a mark turns blue on the open panel only when the customer has the card on a visible screen.
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {supportCustomer} from '../../mirpanel-admin/community/private-support.mjs';
import {orderChatHistory,claimOrderChatEvent,readOrderBell} from '../../mirpanel-admin/community/order-chat.mjs';
import {creditWallet} from '../../mirpanel-admin/community/wallet.mjs';
import {randomUUID} from 'node:crypto';
import {data} from './ds1-data.mjs';
import {openPanel} from './hm1-panel.mjs';

const wait=ms=>new Promise(ok=>setTimeout(ok,ms));
test('cards and the list: grey until the customer sees them, blue without a reload, a hidden page reads nothing',{timeout:110000},async()=>{
 const p=await openPanel(),{pool}=p.h,user='farid';
 try{
  await pool.query(await readFile(new URL('../../supabase/migrations/202611090905_admin_wallet_debit.sql',import.meta.url),'utf8'));
  const d=data(pool,p.h.security);await d.person(user,'Fərid','Sınaq');const thread=await d.say(user,'Salam');await d.age(thread,60);
  await orderChatHistory(pool,user);
  // The customer's own page: the real chat files; its requests run the real functions for this customer.
  const c=await p.context({viewport:{width:390,height:844}}),read=[];
  await c.addInitScript(()=>{let hidden=true;Object.defineProperty(document,'hidden',{get:()=>hidden});Object.defineProperty(document,'visibilityState',{get:()=>hidden?'hidden':'visible'});
   window.look=on=>{hidden=!on;document.dispatchEvent(new Event('visibilitychange'));};});
  await c.route('**/api/community/**',async route=>{
   const r=route.request(),u=new URL(r.url()),q=Object.fromEntries(u.searchParams),b=r.method()==='POST'?JSON.parse(r.postData()||'{}'):{},json=body=>route.fulfill({contentType:'application/json',body:JSON.stringify(body)});
   try{
    if(u.pathname==='/api/community/order-chat')return json({...await orderChatHistory(pool,user,{page:Number(q.page||0),includeCancellations:true}),accountId:user});
    if(u.pathname==='/api/community/order-chat/shown')return json({event:await claimOrderChatEvent(pool,user,b.id)});
    if(u.pathname==='/api/community/notifications/read'){read.push(b);for(const id of b.orderMessageIds||[b.messageId])await readOrderBell(pool,user,id);return json({ok:true});}
    const action=u.pathname.match(/^\/api\/community\/support\/(session|faq|ping|start|thread|typing|send)$/)?.[1];if(u.pathname.endsWith('/adopt'))return json({});
    return action?json(await supportCustomer(pool,{userId:user},action,b,q)):route.fulfill({status:404,body:'{}'});
   }catch(e){return route.fulfill({status:e.status||500,contentType:'application/json',body:'{"error":"x"}'});}
  });
  const css=await readFile(new URL('../../support-widget.css',import.meta.url),'utf8');await c.route('**/ds1-widget.css',route=>route.fulfill({contentType:'text/css',body:css}));
  await c.route('**/ds1-customer',route=>route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/ds1-widget.css"><style>.support-panel{height:800px;display:flex;flex-direction:column}</style><main id="supportWidget" data-support-open="true"><button id="aiSupportToggle" aria-expanded="true"></button><section id="aiSupportPanel" class="support-panel is-open"><header><strong>MirPanel</strong></header><div class="support-messages"></div></section></main><script>window.mirpanelAccountProfile={id:"farid"}</script><script type="module">import {mountPrivateSupport} from "/community-assets/private-support-customer.js";mountPrivateSupport(document.querySelector("main"));</script>'}));

  await creditWallet(pool,{id:'owner'},{userId:user,amount:'2',confirmed:true,requestId:randomUUID()});
  const order=await d.order(user,{title:'Spotify Premium',cents:220,deliver:false,ago:1});await d.cancel(order.id,user,{cents:220,ago:0});
  const s=await p.context();await p.login(s);const panel=await s.newPage();await panel.goto(p.h.base+'/admin.html#canli-destek',{waitUntil:'domcontentloaded'});
  const row=panel.locator(`.ps-thread[data-thread-id="${thread}"]`);await row.waitFor({state:'attached'});await row.evaluate(x=>x.click());
  const cards=panel.locator('.ps-log .mp-chat-order-message'),blue=panel.locator('.ps-log .mp-chat-order-receipt.is-read');
  await cards.filter({hasText:'Balansa 2,00 ₼ əlavə edildi'}).waitFor();await cards.filter({hasText:'Spotify'}).first().waitFor();
  assert.match(await row.textContent(),/Sifariş ləğv edildi · 2,20 ₼ qaytarıldı/);
  const customer=await c.newPage();await customer.goto(p.h.base+'/ds1-customer');await wait(2500);
  assert.deepEqual(read,[],'a hidden page reads nothing');assert.equal(await blue.count(),0);assert.equal(await row.locator('.ps-list-tick.is-read').count(),0);
  // The customer looks at the chat.
  const count=await cards.count();await customer.evaluate(()=>window.look(true));
  await customer.locator('[data-order-chat]').first().waitFor();const seen=Date.now();
  await panel.waitForFunction(()=>{const n=[...document.querySelectorAll('.ps-log .mp-chat-order-receipt')];return n.length&&n.every(x=>x.classList.contains('is-read'));});
  await row.locator('.ps-list-tick.is-read').waitFor();
  console.log('blue after',Date.now()-seen,'ms');assert.equal(await blue.count(),count);
  assert.doesNotMatch(await panel.locator('.ps-log').innerText(),/Görüldü|Çatdı|Oxundu/);
  assert.doesNotMatch(await customer.locator('main').innerText(),/owner|Səbəb/);
  if(process.env.MIRPANEL_DS1_SHOTS)await customer.screenshot({path:process.env.MIRPANEL_DS1_SHOTS+'/musteri-kart-390.png'});
  assert.deepEqual(p.errors,[]);
 }finally{await p.close();}
});
