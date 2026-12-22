import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdir,readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {adminOrderChatTimeline,orderChatCards,orderChatHistory,resolveOrderChatReply} from '../../mirpanel-admin/community/order-chat.mjs';
import {problemStockChatCards} from '../../mirpanel-admin/community/problem-stock.mjs';
import {orderNoticeTitle} from '../../mirpanel-admin/community/public/order-notice-title.js';
import {shopFixture} from '../../scripts/shop-test-fixture.mjs';

const at='2026-12-19T20:33:00.000Z';
const netflixAt='2026-12-19T20:40:00.000Z';
const spotifyAt='2026-12-20T21:43:00.000Z';
const netflix={productId:'netflix',title:'Netflix Şəxsi',planName:'1 aylıq',quantity:1};
const spotify={productId:'spotify',title:'Spotify Premium',planName:'1 ay',quantity:1};
const prime={productId:'prime',title:'Amazon Prime Video',planName:'3 ay',quantity:1};
const snapshot=items=>({cartVersion:2,items});
const order={order_code:'TEST-15421',status:'approved',payment_confirmed:true,payment_source:'wallet',
 created_at:at,amount:'10.99',currency:'AZN',checkout_snapshot:snapshot([netflix,spotify])};

test('payment notice keeps all purchased items and their plans',()=>{
 const [card]=orderChatCards(order);
 assert.equal(card.kind,'paid');
 assert.deepEqual(card.lines.map(({itemIndex,title,plan})=>[itemIndex,title,plan]),[
  [0,netflix.title,netflix.planName],[1,spotify.title,spotify.planName],
 ]);
});

test('delivery notices use the line just delivered and capture progress at that event',()=>{
 const first={line:0,quantity:1,at:netflixAt},second={line:1,quantity:1,at:spotifyAt};
 const [,partial]=orderChatCards({...order,delivery_records:[first]});
 assert.equal(orderNoticeTitle(partial),'Netflix Şəxsi hazırdır');
 assert.deepEqual(partial.progress,{ready:1,total:2,states:['delivered','preparing']});
 const [,earlier,final]=orderChatCards({...order,delivery_records:[second,first]});
 assert.deepEqual(earlier,partial);
 assert.equal(orderNoticeTitle(final),'Spotify Premium hazırdır');
 assert.deepEqual(final.progress,{ready:2,total:2,states:['earlier','delivered']});
 assert.equal(final.lines.find(x=>x.itemIndex===final.itemIndex).title,spotify.title);
});

test('replacement follows the saved delivery line and ignores the other items',async()=>{
 const db={async query(sql){
  if(sql.includes('to_regclass'))return {rows:[{name:'problem_stock_deliveries'}]};
  assert.match(sql,/p\.delivery_id/);
  return {rows:[{id:'replacement',order_id:'order',order_code:'TEST-13803',created_at:at,
   product_title:netflix.title,plan_name:netflix.planName,checkout_snapshot:snapshot([netflix,prime]),line_indexes:[1]}]};
 }};
 const [card]=await problemStockChatCards(db,'buyer');
 assert.deepEqual(card.lines.map(({itemIndex,title})=>[itemIndex,title]),[[1,prime.title]]);
});

test('PostgreSQL history records payment, each delivery, and replacement without another notification claim',{timeout:60000},async()=>{
 const fixture=await shopFixture(),{pool,id,method}=fixture;
 try{
  await pool.query(fixture.db.read('supabase/migrations/202611090911_fulfillment_cancellation.sql'));
  const orderId=id(),reservation=id();
  await pool.query(`insert into payment_reservations(id,method_id,product_id,plan_id,amount,idempotency_key,expires_at)
   values($1,$2,'ordinary','one',10.99,$3,now()+interval '10 minutes')`,[reservation,method,id()]);
  await pool.query(`insert into public.payment_orders(id,order_code,product_id,product_title,plan_name,quantity,amount,currency,status,
   payment_source,payment_confirmed,checkout_snapshot,receipt_bucket,receipt_path,receipt_mime,receipt_size,receipt_sha256,
   reservation_id,method_id,plan_id,consent_accepted,created_at)
   values($1,'15421','netflix','Netflix Şəxsi','1 aylıq',2,10.99,'AZN','approved','wallet',true,$2,'synthetic',$3,'image/png',3,$4,$5,$6,'one',true,$7)`,
   [orderId,order.checkout_snapshot,orderId+'.png','a'.repeat(64),reservation,method,at]);
  await pool.query("insert into mirpanel_community.community_order_owners(order_id,user_id) values($1,'a')",[orderId]);
  const history=()=>orderChatHistory(pool,'a');
  assert.deepEqual((await history()).items.map(event=>event.kind),['paid']);
  const deliver=async(line,date)=>{
   const delivery=id();
   await pool.query(`insert into mirpanel_community.customer_order_deliveries(id,order_id,line_index,quantity,message_cipher,actor,delivered_at)
    values($1,$2,$3,1,'fixture','synthetic',$4)`,[delivery,orderId,line,date]);
   return delivery;
  };
  await deliver(0,netflixAt);
  const partial=await history();
  assert.equal(partial.items.find(event=>event.kind==='completed').progress.ready,1);
  assert(!partial.pending.some(event=>event.kind==='completed'));
  assert.equal(await resolveOrderChatReply(pool,'b',orderId+':completed:0'),null);
  assert.equal((await resolveOrderChatReply(pool,'a',orderId+':completed:0')).itemIndex,0);

  const second=await deliver(1,spotifyAt);
  const full=await history();
  assert.deepEqual(full.items.map(event=>event.progress?.ready??event.kind),['paid',1,2]);
  assert.deepEqual(await history(),full);
  assert.equal(full.pending.filter(event=>event.kind==='completed').length,1);
  await pool.query(fixture.db.read('mirpanel-admin/community/ready-stock-migration.sql'));
  await pool.query(`create table mirpanel_community.problem_stock_deliveries (
   id uuid primary key,request_id uuid not null,delivery_id uuid not null,order_id uuid not null,user_id text not null,created_at timestamptz not null)`);
  await pool.query(`insert into mirpanel_community.problem_stock_deliveries values($1,$2,$3,$4,'a',$5)`,
   [id(),id(),second,orderId,'2026-12-20T22:00:00Z']);
  const customer=(await history()).items,admin=await adminOrderChatTimeline(pool,'a');
  assert.deepEqual(customer.map(({id:cardId,lines,progress})=>({cardId,lines,progress})),
   admin.map(({id:cardId,lines,progress})=>({cardId,lines,progress})));
  assert.deepEqual(customer.find(event=>event.kind==='replacement').lines.map(line=>line.title),[spotify.title]);
  const replacement=customer.find(event=>event.kind==='replacement');
  assert.equal((await resolveOrderChatReply(pool,'a',replacement.id)).id,replacement.id);
  assert.equal(await resolveOrderChatReply(pool,'b',replacement.id),null);
  assert.deepEqual((await orderChatHistory(pool,'b')).items,[]);

  await pool.query(`update mirpanel_community.order_chat_events set card=card-'itemIndex'-'progress' where order_id=$1 and kind='completed'`,[orderId]);
  assert.equal(orderNoticeTitle((await history()).items.find(event=>event.id===orderId+':completed')),'Spotify Premium hazırdır');
 }finally{await fixture.close();}
});

test('customer and admin card renderer show the same scoped facts at 390 and 1280 px',{timeout:60000},async()=>{
 const pw=process.env.MIRPANEL_PLAYWRIGHT;
 const {chromium}=await import(pw?pathToFileURL(pw).href:'playwright');
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 const output=process.env.MIRPANEL_ITEM_NOTICE_SHOTS;
 const reference=process.env.MIRPANEL_ITEM_NOTICE_REFERENCE;
 const assets='mirpanel-admin/community/public/';
 const events=orderChatCards({...order,delivery_records:[{line:0,quantity:1,at:netflixAt},{line:1,quantity:1,at:spotifyAt}]});
 events.push({kind:'replacement',orderCode:'TEST-13803',at,lines:[{itemIndex:1,title:prime.title,plan:prime.planName,quantity:1}]});
 try{
  if(output)await mkdir(output,{recursive:true});
  for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:900}});
   await page.route('https://notices.test/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><meta charset=utf-8><link rel="stylesheet" href="/private-support.css"><link rel="stylesheet" href="/order-chat-cards.css">
     <style>body{background:#0b0d12;color:#eee;font:13px 'Segoe UI',Arial;margin:12px}main{display:flex;gap:18px;flex-wrap:wrap}section{width:min(100%,400px)}#admin{height:auto;max-height:none;overflow:visible}h2{font-size:14px;color:#ffd84d}.mp-chat-order-message{margin-bottom:12px}</style>
     <main><section id="customer"><h2>Müştəri</h2></section><section id="admin" class="private-support-desk ps-staff-chat"><h2>Admin</h2></section></main>
     <script type=module>import {orderChatCard} from '/order-chat-cards.js';const events=${JSON.stringify(events)};for(const admin of [false,true])for(const [i,event] of events.entries()){
      document.querySelector(admin?'#admin':'#customer').append(orderChatCard({...event,id:String(i),orderId:'synthetic'},{admin}));}
     </script>`});
    if(path==='/checkout-sounds.js')return route.fulfill({contentType:'text/javascript',body:'export function playCheckoutSound(){}'});
    if(!/^\/[a-z-]+\.(js|css)$/.test(path))return route.abort();
    return route.fulfill({contentType:path.endsWith('.css')?'text/css':'text/javascript',body:await readFile(assets+path.slice(1))});
   });
   await page.goto('https://notices.test/');
   for(const role of ['customer','admin']){
    const box=page.locator('#'+role),cards=box.locator('article');
    await cards.nth(3).waitFor();
    assert.match(await cards.nth(0).innerText(),/Netflix Şəxsi \+ Spotify Premium[\s\S]*2 məhsul[\s\S]*Netflix Şəxsi · 1 aylıq[\s\S]*Spotify Premium · 1 ay/);
    assert.match(await cards.nth(1).innerText(),/Netflix Şəxsi hazırdır[\s\S]*Spotify Premium · hazırlanır[\s\S]*1\/2 hazır/);
    assert.match(await cards.nth(2).innerText(),/Spotify Premium hazırdır[\s\S]*✓ Netflix Şəxsi · əvvəl verilib[\s\S]*Sifariş tam tamamlandı · 2\/2/);
    assert.match(await cards.nth(3).innerText(),/Amazon Prime Video/);
    assert.doesNotMatch(await cards.nth(3).innerText(),/Netflix|\d məhsul/);
    assert(await cards.evaluateAll(nodes=>nodes.every(n=>n.scrollWidth<=n.clientWidth+1)));
   }
   if(output&&reference){
    const actual=await Promise.all(['customer','admin'].map(role=>page.locator('#'+role).screenshot()));
    await page.setContent(await readFile(reference,'utf8'));
    await page.evaluate(()=>{const cards=[...document.querySelectorAll('.grid .k.ok')];document.body.replaceChildren();
     document.body.style.display='block';const column=document.createElement('main');column.style.cssText='width:330px;display:grid;gap:12px';document.body.append(column);
     for(const i of [0,2,1,3])column.append(cards[i]);});
    assert.equal(await page.locator('main .k.ok').count(),4);
    const design=await page.locator('main').screenshot();
    await page.setViewportSize({width:1220,height:1000});
    const columns=[design,...actual].map((bytes,i)=>'<figure><figcaption>'+['Dizayn nümunəsi','Müştəri · '+width+' px','Admin · '+width+' px'][i]+'</figcaption><img src="data:image/png;base64,'+bytes.toString('base64')+'"></figure>');
    await page.setContent('<style>body{background:#0b0d12;color:#ffd84d;display:flex;gap:14px;font:600 15px Segoe UI}figure{margin:4px}figcaption{padding:8px}</style>'+columns.join(''));
    await page.screenshot({path:output+'/muqayise-'+width+'.png',fullPage:true});
   }
   await page.close();
  }
 }finally{await browser.close();}
});
