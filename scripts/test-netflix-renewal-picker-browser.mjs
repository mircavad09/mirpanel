import fs from 'node:fs';
import http from 'node:http';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {chromium,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {shopFixture} from './shop-test-fixture.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {adminDelivery} from '../mirpanel-admin/community/order-delivery.mjs';
import {bakuDate,shiftCalendarDays} from '../mirpanel-admin/payment-order-lifecycle.mjs';
import {saveNetflixRooms} from '../mirpanel-admin/community/netflix-room-stock.mjs';

const out=process.env.MIRPANEL_VISUAL_DIR||'outputs/netflix-renewal-picker-20261207';
fs.mkdirSync(out,{recursive:true});
process.env.MIRPANEL_CART_V2_TEST='1';
const config={allowLegacyRenewalCheckout:false,encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')};
const f=await shopFixture({paymentConfig:config}),{pool,shop,id,catalog,db}=f,security=createPaymentSecurity(config);
const account={user:'a'},owner='a'.repeat(64),product='netflix',sourceDates=[],attempts=[];
let expiredBankResult='pending';
const expiredCases=[{id:'expired-new',productId:product,title:'Netflix Şəxsi',plan:'1 aylıq',expired:true,days:0,expiresOn:'2026-12-09',renewalCents:599,renewUrl:'/mehsul/netflix-sexsi'},
 {id:'expired-pending',productId:product,title:'Netflix Şəxsi',plan:'1 aylıq',expired:true,days:0,expiresOn:'2026-12-09',renewalCents:599,renewalStatus:'renewal_waiting',openRenewal:{paid:true,orderCode:'12345'}}];
let server,checkoutCalls=0,origin;
const amount=()=>shop.wallet(account,{summary:'1'});
try {
 for(const file of ['ready-stock-migration.sql','subscriptions-migration.sql'])await db.exec(db.read('mirpanel-admin/community/'+file));
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',10000)");
 catalog.products.push({id:product,title:'Netflix Şəxsi',image:'/assets/netflix.png',active:true,
  plans:[[1,5.99],[3,16.49],[6,29.99],[12,99]].map(([months,price])=>({months,price,label:months+' aylıq'}))});
 for(const [planIndex,days] of [5,15].entries()){
  const item={productId:product,planIndex,quantity:1},q=await shop.quote(account,[item],owner);
  const first=await shop.checkout(account,owner,{items:[{...item,termsVersion:q.items[0].termsVersion}],mode:'wallet',requestId:id(),consentAccepted:true});
  await adminDelivery(pool,security,'fixture',first.orderId,{requestId:id(),line:0,quantity:1,message:'Sınaq abunəliyi'});
  const end=shiftCalendarDays(bakuDate(),days);
  await pool.query('update payment_orders set service_expires_on=$2 where id=$1',[first.orderId,end]);
  sourceDates.push(end);
 }
 server=http.createServer(async(req,res)=>{
  const u=new URL(req.url,'http://fixture'),p=u.pathname,json=d=>{res.setHeader('content-type','application/json');res.end(JSON.stringify(d));};
  try {
   let b;if(req.method==='POST'){let raw='';for await(const z of req)raw+=z;b=JSON.parse(raw||'{}');}
   if(p==='/api/payments/shop/subscriptions'){
    const data=await shop.subscriptions(account);
    const first=expiredCases[0],state=expiredBankResult==='pending'?{renewalStatus:'pending',expiredRenewalPaymentId:first.id,appleRenewalPayment:{state:'pending'}}:{renewalStatus:'failed',appleRenewalPayment:{state:'retry'}};
    return json({...data,subscriptions:[...data.subscriptions,{...first,...state},expiredCases[1]]});
   }
   if(p==='/api/payments/shop/renewal'){
    attempts.push({action:b.action,id:b.sourceId,fields:!!b.roomChanges});
    if(b.action==='cart-select')assert.equal(b.roomChanges.roomCode,'0012');
    return json(await shop.renewal(account,b,owner));
   }
   if(p==='/api/payments/shop/quote')return json(await shop.quote(account,b.items,owner));
   if(p==='/api/payments/shop/terms')return json(await shop.quote(account,[{productId:u.searchParams.get('productId'),planIndex:Number(u.searchParams.get('planIndex')),quantity:1}],owner));
   if(p==='/api/payments/shop/drafts')return json(await shop.listDrafts(account,owner));
   if(p==='/api/payments/shop/draft'&&b){
    assert.deepEqual(b.values,{});assert.equal(b.renewalId,undefined);assert.equal(b.renewalKind,undefined);
    return json(await shop.saveDraft(account,owner,b));
   }
   if(p==='/api/payments/shop/draft/remove')return json(await shop.removeDrafts(account,owner,b.ids));
   if(p==='/api/payments/shop/wallet')return json(await amount());
   if(p==='/api/payments/shop/checkout'){
    if(!b)return json(await shop.get(account,owner,u.searchParams.get('id')));
    checkoutCalls++;assert.equal(b.mode,'wallet');return json(await shop.checkout(account,owner,b));
   }
   if(p==='/api/community/state')return json({profile:{user_id:'a',emailVerified:true},authFormPolicy:{}});
   if(p==='/api/payments/storefront')return json({products:[],completedOrders:0});
   if(p==='/api/payments/epoint/status')return json({purchaseMethods:{card:true}});
   if(p.startsWith('/api/'))return json({});
   const file=p.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+p.slice(18):p.slice(1);
   if(file&&!file.includes('..')&&fs.existsSync(file)&&fs.statSync(file).isFile()){
    res.setHeader('content-type',/\.m?js$/.test(file)?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':'image/png');return res.end(fs.readFileSync(file));
   }
   res.setHeader('content-type','text/html; charset=utf-8');
   if(p==='/mehsul/netflix-sexsi')return res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/product-page.css"><body data-product-id="netflix"><main class="product-page-root" id="productPageView"><h1 id="pp-main-title">Netflix Şəxsi</h1><div id="pp-plans-container"></div></main><script>window.DATA=${JSON.stringify(catalog)};window.openProductPage=()=>{};</script><script src="/request-recovery.js"></script><script src="/product-page.js"></script>`);
   const module=['/odenis','/sebet'].includes(p)?'import"/community-assets/shop-ui.js";':`
    import {mountSubscriptions} from '/community-assets/account-subscriptions.js';
    const el=(t,a={},...c)=>{const n=document.createElement(t);for(const[k,v]of Object.entries(a))if(v!=null)n.setAttribute(k,v);n.append(...c.filter(x=>x!=null));return n;};
    const button=(s,f)=>{const n=el('button',{type:'button'},s);n.onclick=f;return n;};
   const link=(s,href)=>el('a',{href},s), api=async(u,b)=>{const r=await fetch(u,{method:b?'POST':'GET',headers:{'content-type':'application/json'},body:b?JSON.stringify(b):undefined});const d=await r.json();if(!r.ok)throw Object.assign(Error(d.error),{code:d.code});return d;};
    mountSubscriptions({content:document.querySelector('#subs'),el,button,link,api,validate:()=>true});
   `;
   res.end(`<!doctype html><html lang="az"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/cart-store.css"><link rel="stylesheet" href="/community-assets/community.css"><link rel="stylesheet" href="/community-assets/shop.css"><body style="margin:12px;background:#101010;color:white;font:14px system-ui"><main id="shopApp" class="shop-page"></main><div id="subs"></div><script>window.DATA=${JSON.stringify(catalog)};</script><script src="/request-recovery.js"></script><script type="module">${module}</script></body></html>`);
  }catch(e){console.error('Fixture route:',p,e.message);res.statusCode=e.status||500;json({error:e.message,code:e.code});}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;
 const dates=[...sourceDates].reverse();
 for(const [engine,width,end] of [[chromium,1440,dates[0]],[webkit,390,dates[1]]]){
  const browser=await engine.launch(engine===chromium?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{});
  try{
   const context=await browser.newContext({viewport:{width,height:900}});
   await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
   const page=await context.newPage(),tail=engine.name()+'-'+width,photo=(name,target)=>target.screenshot({path:out+'/'+name+'-'+tail+'.png'});
   page.setDefaultTimeout(12000);
   const source=(await shop.subscriptions(account)).subscriptions.find(s=>s.expiresOn===end);
   assert(source);assert.equal(source.openRenewal,undefined);
   const selection={action:'cart-select',productId:product,sourceId:source.id,expiresOn:end,planIndex:0};
   await assert.rejects(shop.renewal(account,{...selection,roomChanges:{roomName:'',roomCode:'0012'}},owner),{status:400});
   await assert.rejects(shop.renewal(account,{...selection,roomChanges:{roomName:'Sınaq',roomCode:'12'}},owner),{status:400});
   await assert.rejects(shop.renewal(account,{...selection,planIndex:3,roomChanges:{roomName:'Sınaq',roomCode:'0012'}},owner),{status:409});
   await page.goto(origin+'/profil?tab=abuneliklerim');
   await page.locator('[data-expired-group] summary').click();
   const expiredRow=page.locator('[data-subscription-id="expired-new"]'),pendingRow=page.locator('[data-subscription-id="expired-pending"]');
   assert.equal(await expiredRow.locator('.subs-prices').count(),0);
   assert.equal(await pendingRow.getByRole('link',{name:'Yenidən al'}).count(),0);
   await pendingRow.getByRole('button',{name:'Müraciətə bax'}).waitFor();
   const attemptCount=attempts.length,paidCount=checkoutCalls;
   await expiredRow.getByText('Əvvəlki ödəniş avtomatik yoxlanılır.').waitFor();
   assert.equal(await expiredRow.getByRole('button',{name:'Vəziyyəti yoxla'}).count(),0);
   assert.equal(await expiredRow.getByRole('link',{name:'Yenidən al'}).count(),0);
   expiredBankResult='failed';
   await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
   const buyAgain=expiredRow.getByRole('link',{name:'Yenidən al',exact:true});
   await buyAgain.waitFor();
   assert.equal(await expiredRow.getByText('Ödənişin nəticəsi bankdan gözlənilir').count(),0);
   assert.equal(await expiredRow.getByText('Əvvəlki ödəniş avtomatik yoxlanılır.').count(),0);
   expiredBankResult='pending';
   await buyAgain.click();
   await expiredRow.locator('.subs-renew-status').waitFor();
   assert.match(page.url(),/profil/);
   expiredBankResult='failed';
   await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
   await buyAgain.waitFor();
   await photo('expired-netflix-repurchase',expiredRow);
   await buyAgain.click();
   const chooser=page.getByRole('dialog',{name:'Netflix Şəxsi · Paket seç'});
   await chooser.getByRole('button',{name:/^1 aylıq/}).click();
   expiredBankResult='pending';
   const newDrawer=page.locator('.mir-cart-drawer');
   await newDrawer.waitFor().catch(async e=>{throw Error(e.message+'\n'+await page.locator('body').innerText());});
   assert.equal(await page.locator('dialog.cart-entry[open]').count(),0);
   assert.equal(await newDrawer.getByText('Yeniləmə',{exact:true}).count(),0);
   const fresh=(await shop.listDrafts(account,owner)).items;
   assert.equal(fresh.length,1);assert.equal(fresh[0].renewalSourceId,undefined);
   assert.equal(attempts.length,attemptCount);assert.equal(checkoutCalls,paidCount);
   await shop.removeDrafts(account,owner,fresh.map(x=>x.draftId));
   await page.evaluate(()=>localStorage.removeItem('mirpanel.cart.v1'));
   await page.goto(origin+'/profil?tab=abuneliklerim');
   const entry=page.locator('.subs-card').filter({has:page.locator('time[datetime="'+end+'"]')});
   assert.equal(await entry.getByText('Yenilənəcək',{exact:true}).count(),0);
   await entry.getByRole('button',{name:'Yenilə',exact:true}).click();
   const modal=page.locator('dialog.subs-picker[open]'),choose=modal.getByRole('button',{name:'Davam et',exact:true});
   await choose.waitFor();assert.equal(await choose.isEnabled(),false);
   await modal.locator('.subs-picker-icon img').waitFor();assert.match(await modal.innerText(),new RegExp(end.split('-').reverse().join('\\.')));
   const plans=modal.locator('[data-plan-index]');
   assert.equal(await plans.count(),3);
   for(const [i,price] of ['5,99 ₼','16,49 ₼','29,99 ₼'].entries())assert((await plans.nth(i).innerText()).includes(price));
   await plans.first().click();assert.equal(await plans.first().getAttribute('aria-pressed'),'true');assert.equal(await choose.isEnabled(),true);
   assert.equal(await page.locator('.mir-cart-drawer').count(),0);
   assert.equal((await shop.listDrafts(account,owner)).items.length,0);
   await photo('1-paket',modal);
   await choose.click();
   await modal.getByRole('heading',{name:'Netflix Şəxsi · Yeniləmə'}).waitFor();
   assert.equal((await shop.listDrafts(account,owner)).items.length,0);
   const form=modal.locator('form'),pin=form.locator('input[inputmode="numeric"]');
   await form.getByRole('button',{name:'Davam et',exact:true}).click();
   assert.equal((await shop.listDrafts(account,owner)).items.length,0);
   await form.getByRole('textbox',{name:'Otağın adı'}).fill('Sınaq otağı');
   await pin.fill('0012');
   assert.equal(await pin.inputValue(),'0012');assert.equal(await pin.getAttribute('type'),'text');await photo('2-forma',modal);
   await form.getByRole('button',{name:'Davam et',exact:true}).evaluate(n=>{n.click();n.click();});
   const drawer=page.locator('.mir-cart-drawer');
   await drawer.getByText('Yeniləmə',{exact:true}).waitFor();await photo('3-sebet',drawer);
   const drafts=(await shop.listDrafts(account,owner)).items;
   assert.equal(drafts.length,1);assert.equal(drafts[0].renewalSourceId,source.id);
   assert.equal(attempts.filter(x=>x.id===source.id&&x.action==='cart-select').length,1);
   assert(!(await page.evaluate(()=>localStorage.getItem('mirpanel.cart.v1'))).includes('0012'));
   await drawer.locator('.mir-cart-next').click();await page.waitForURL(origin+'/odenis');
   const balance=page.locator('input[name=paymentMode][value=wallet]');await balance.check();
   await page.locator('.checkout-consent input').check();
   const finish=page.getByRole('button',{name:'Sifarişi tamamla · 5,99 ₼'});await finish.waitFor();
   assert.equal(await page.locator('.order-summary-renewal-edit, dialog.cart-entry[open]').count(),0);
   assert.equal(await finish.isEnabled(),true);await page.screenshot({path:out+'/4-odenis-'+tail+'.png',fullPage:true});
   assert.equal((await shop.subscriptions(account)).subscriptions.find(x=>x.id===source.id).openRenewal,undefined);
   await finish.click();await page.locator('.shop-result').waitFor();
   await page.goto(origin+'/profil?tab=abuneliklerim');
   await entry.getByText(/Yenilənəcək/).waitFor();await photo('5-sinaq-yenilenecek',entry);
   const renewed=(await shop.subscriptions(account)).subscriptions.find(x=>x.id===source.id);
   assert.equal(renewed.openRenewal.paid,true);assert.equal(renewed.expiresOn,end);
   console.log('PASS '+tail+': bound source/expiry; 1/3/6 and exact prices; no draft on first two stages; required room and zero PIN; one cart line; checkout no room editor; paid-only status and immutability');
  }finally{await browser.close();}
 }
 assert.equal(checkoutCalls,2);
 for(const file of ['ready-stock-product-messages-migration.sql','netflix-room-stock.sql','netflix-room-restock.sql','netflix-room-renewal.sql','netflix-room-legacy.sql','netflix-room-sale.sql'])
  await db.exec(db.read('mirpanel-admin/community/'+file));
 await pool.query("insert into wallet_accounts(user_id,cents) values('b',10000)");
 const day=days=>shiftCalendarDays(bakuDate(),days);
 const batch={requestId:id(),email:'fixture-rooms@example.test',password:'Synthetic.Test!',endsOn:day(90),saleMode:'ready',
  rooms:['1','2'].map(name=>({name,pin:'0012'}))};
 await saveNetflixRooms(pool,security,config.tokenSecret,'owner',batch);
 const oneMonth={productId:product,planIndex:0,quantity:1};
 async function buy(who,planIndex=0){
  const item={...oneMonth,planIndex},q=await shop.quote(who,[item],owner);
  return shop.checkout(who,owner,{mode:'wallet',items:[{...item,termsVersion:q.items[0].termsVersion}],requestId:id(),consentAccepted:true});
 }
 const original=await buy(account),other=await buy(account,1);
 assert.notEqual(original.orderId,other.orderId);
 await pool.query('update payment_orders set service_expires_on=$2 where id=$1',[original.orderId,day(1)]);
 const assigned=(await pool.query(`select r.id,d.id delivery_id from netflix_room_units r
  join customer_order_deliveries d on d.id=r.delivery_id where d.order_id=$1`,[original.orderId])).rows[0];
 const stillActive=(await pool.query('select id from customer_order_deliveries where order_id=$1',[other.orderId])).rows[0].id;
 const source=assigned.delivery_id;
 const quote={action:'existing-quote',sourceId:source,productId:product,planIndex:0,expiresOn:day(1)};
 const existingQuote=await shop.renewal(account,quote,owner);
 assert.equal(existingQuote.source.roomId,assigned.id);
 const draft=await shop.renewal(account,{...quote,action:'cart-select',roomChanges:{roomName:'1',roomCode:'0012'}},owner);
 const read=async who=>(await shop.subscriptions(who)).subscriptions;
 const orderCount=async()=>(await pool.query('select count(*)::int n from payment_orders')).rows[0].n;
 const count=await orderCount();
 const browser=await webkit.launch();
 try{
  const page=await browser.newPage({viewport:{width:390,height:900}});
  await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  await page.goto(origin+'/profil?tab=abuneliklerim');
  const originalCard=page.locator('[data-subscription-id="'+source+'"]');
  await originalCard.getByRole('button',{name:'Yenilə',exact:true}).waitFor();
  await originalCard.getByText(/1 gün qaldı/).waitFor();
  // The admin restock operation records the old assignment before clearing it.
  await pool.query(`with released as (
   update netflix_room_units set delivery_id=null,sale_reservation_id=null,availability='available'
   where id=$1 returning id
  ) insert into netflix_room_assignment_history(id,room_id,delivery_id,actor,ends_on)
   select $2,id,$3,'owner',$4 from released`,[assigned.id,id(),source,day(1)]);
  assert.equal((await read(account)).find(x=>x.id===source).roomDetached,true);
  assert.equal((await read(account)).find(x=>x.id===stillActive).roomDetached,undefined);
  const detached={status:409,code:'NETFLIX_ROOM_DETACHED'};
  await assert.rejects(shop.renewal(account,quote,owner),detached);
  await assert.rejects(shop.renewal(account,{...quote,action:'cart-select',roomChanges:{roomName:'1',roomCode:'0012'}},owner),detached);
  await assert.rejects(shop.checkout(account,owner,{mode:'wallet',items:[{...oneMonth,draftId:draft.draftId,termsVersion:draft.termsVersion}],requestId:id(),consentAccepted:true}),detached);
  assert.equal(await orderCount(),count);
  await shop.removeDrafts(account,owner,[draft.draftId]);
  await originalCard.getByRole('button',{name:'Yenilə',exact:true}).click();
  const modal=page.locator('dialog.subs-picker[open]');
  await modal.getByRole('link',{name:'Yenidən al'}).waitFor();
  assert.equal(await modal.locator('input').count(),0);
  await modal.getByRole('button',{name:'Bağla',exact:true}).last().click();
  await originalCard.getByRole('link',{name:'Yenidən al'}).waitFor();
  const buyer={user:'b'},resold=await buy(buyer);
  const resale=(await pool.query(`select r.id,d.id delivery_id from netflix_room_units r join customer_order_deliveries d on d.id=r.delivery_id
   where d.order_id=$1`,[resold.orderId])).rows[0];
  assert.equal(resale.id,assigned.id);
  assert.equal((await read(buyer)).find(x=>x.id===resale.delivery_id).roomDetached,undefined);
  await page.reload();
  await originalCard.getByText(/1 gün qaldı/).waitFor();
  await page.locator('[data-subscription-id="'+stillActive+'"]').getByRole('button',{name:'Yenilə',exact:true}).waitFor();
  await originalCard.getByRole('link',{name:'Yenidən al'}).click();
  const chooser=page.getByRole('dialog',{name:'Netflix Şəxsi · Paket seç'});
  await chooser.getByRole('button',{name:/^1 aylıq/}).click();
  await page.locator('.mir-cart-drawer').waitFor();
  assert.equal(await page.locator('dialog.cart-entry[open] input').count(),0);
  const fresh=(await shop.listDrafts(account,owner)).items;
  assert.equal(fresh.length,1);assert.equal(fresh[0].renewalSourceId,undefined);
  assert.equal(await orderCount(),count+1);
  console.log('PASS detached one-day room, stale picker and checkout, resale, independent active room and ordinary repurchase');
 }finally{await browser.close();}
}finally{if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}await f.close();}
