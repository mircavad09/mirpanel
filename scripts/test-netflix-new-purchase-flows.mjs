import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import {chromium,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {shopFixture} from './shop-test-fixture.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {saveNetflixRooms} from '../mirpanel-admin/community/netflix-room-stock.mjs';
import {adminUnifiedDelivery,adminPendingDeliveries,ownerCodes} from '../mirpanel-admin/community/order-delivery.mjs';
import {createShop} from '../mirpanel-admin/shop.mjs';
import {reconcileEpoint} from '../mirpanel-admin/epoint-reconcile.mjs';
import {ensureRenewalTiming,reconcileRenewalTiming} from '../mirpanel-admin/community/renewal-timing.mjs';
import {renewalPresentations} from '../mirpanel-admin/community/renewal-contract.mjs';
import {adminOrderPage} from '../mirpanel-admin/community/admin-order-page.mjs';
import {bakuDate,shiftCalendarDays} from '../mirpanel-admin/payment-order-lifecycle.mjs';
process.env.MIRPANEL_CART_V2_TEST='1';
Object.assign(process.env,{EPOINT_CHECKOUT_ENABLED:'true',EPOINT_PRODUCT_PURCHASES_ENABLED:'true',EPOINT_PRODUCT_CARD_ENABLED:'true',EPOINT_PUBLIC_KEY:'synthetic',EPOINT_PRIVATE_KEY:'synthetic'});
const config={epointProductPaymentsEnabled:true,encryptionKey:crypto.randomBytes(32).toString('base64'),tokenSecret:crypto.randomBytes(32).toString('base64')};
const f=await shopFixture({paymentConfig:config}),{pool,id,catalog,db}=f;
const security=createPaymentSecurity(config),user={user:'a'},owner='a'.repeat(64),productId='netflix';
const deliver=(order,input)=>adminUnifiedDelivery(pool,security,'fixture-admin',order,input,{roomStockSecret:config.tokenSecret});
const day=n=>shiftCalendarDays(bakuDate(),n);
let bankSuccess=false;
const send=async(url,options)=>{
 const p=JSON.parse(Buffer.from(options.body.get('data'),'base64').toString());
 const ref=p.order_id?.slice(6)||p.transaction?.slice(3);
 if(url.endsWith('get-status'))return Response.json({transaction:'tx_'+ref,order_id:'mp_ep_'+ref,status:bankSuccess?'success':'new',code:bankSuccess?'000':null,amount:5.99,currency:'AZN'});
 return Response.json({status:'success',transaction:'tx_'+ref,redirect_url:'https://epoint.az/test'});
};
const shop=createShop({context:async req=>({pool,user:req.user}),catalog:async()=>catalog,snapshot:()=>f.rpc('inventory_snapshot'),store:f.store,config,epointTransport:send});
const email=n=>'synthetic-netflix-'+n+'@example.test';
try{
 for(const file of ['ready-stock-migration.sql','ready-stock-product-messages-migration.sql','subscriptions-migration.sql','netflix-room-stock.sql','netflix-room-restock.sql','netflix-room-sheets.sql','netflix-room-renewal.sql','netflix-room-legacy.sql','netflix-room-sale.sql'])
  await db.exec(db.read('mirpanel-admin/community/'+file));
 await pool.query('alter table public.payment_orders add column if not exists fulfillment_cancellation jsonb');
 catalog.products.push({id:productId,title:'Netflix Şəxsi',stockEnabled:true,plans:[1,3,6].map((months,i)=>({label:months+' ay',months,price:5.99+i}))});
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',50000)");
 for(let n=0;n<4;n++)await saveNetflixRooms(pool,security,config.tokenSecret,'owner',{requestId:id(),email:email(n),password:'Example-only-'+n,endsOn:day(60),saleMode:'ready',rooms:[{name:'1',pin:'0042'}]});
 const item=planIndex=>({productId,planIndex,quantity:1});
 const buy=(items,requestId=id())=>shop.checkout(user,owner,{items,mode:'wallet',requestId,consentAccepted:true});
 const old=[];
 for(const plan of [0,1]){
  const initialItem=item(plan),q=await shop.quote(user,[initialItem],owner),order=await buy([{...initialItem,termsVersion:q.items[0].termsVersion}]);
  const date=day(plan===0?2:-2),dueAt=new Date(date+'T16:10:00+04:00').toISOString();
  await pool.query("update payment_orders set service_expires_on=$2,checkout_snapshot=jsonb_set(checkout_snapshot,'{items,0,serviceExpiresAt}',to_jsonb($3::text)) where id=$1",[order.orderId,date,dueAt]);
  old.push({order,date,dueAt});
 }
 const pageUrl='https://netflix-new-purchases.test';
 const files=['account-subscriptions.js','account-subscriptions.css','subscription-picker.js'];
 const description=await shop.subscriptions(user);
 for(const [engine,width] of [[chromium,1440],[webkit,390]]){
  const browser=await engine.launch(engine===chromium?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{});
  try{
   const page=await browser.newPage({viewport:{width,height:900}});
   for(const [index,origin] of old.entries()){
    const source=description.subscriptions.find(r=>r.orderCode===origin.order.orderCode);
    const requests=[];
    await page.route(pageUrl+'/**',async route=>{
     const url=new URL(route.request().url()),file=url.pathname.split('/').at(-1);
     if(files.includes(file))return route.fulfill({contentType:file.endsWith('.css')?'text/css':'text/javascript',body:await fs.readFile('mirpanel-admin/community/public/'+file)});
     if(file==='cart-ready.js')return route.fulfill({contentType:'text/javascript',body:"export async function ensureCart(){return {commitDraft(){},open(){document.body.dataset.cart='open';}}}"});
     if(url.pathname.endsWith('/subscriptions'))return route.fulfill({json:description});
     if(url.pathname.endsWith('/renewal')){
      const data=route.request().postDataJSON();requests.push(data);
      return route.fulfill({json:await shop.renewal(user,data,owner)});
     }
     if(url.pathname!=='/')return route.abort();
     return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><meta name="viewport" content="width=device-width"><main></main><script type="module">
      import {mountSubscriptions} from '/community-assets/account-subscriptions.js';
      const el=(tag,attrs={},...content)=>{const x=document.createElement(tag);for(const [k,v] of Object.entries(attrs))if(v!=null)x.setAttribute(k,v);x.append(...content.filter(y=>y!=null));return x;};
      const button=(text,fn)=>{const x=el('button',{type:'button'},text);x.onclick=fn;return x;};
      const api=(url,data)=>fetch(url,data?{method:'POST',body:JSON.stringify(data)}:{}).then(r=>r.json());
      mountSubscriptions({content:document.querySelector('main'),el,button,link:(label,href)=>el('a',{href},label),api,validate:()=>{}});
      </script>`});
    });
    await page.goto(pageUrl+'/');
    if(index)await page.getByText(/^Bitənlər/).click();
    await page.locator('[data-subscription-id="'+source.id+'"]').getByRole('button',{name:index?'Yenidən al':'Yenilə',exact:true}).click();
    const dialog=page.locator('dialog[open]');
    await dialog.getByRole('heading',{name:'Netflix Şəxsi · Paket seç'}).waitFor();
    assert.equal(await dialog.locator('[data-plan-index]').count(),3);
    assert.equal(await dialog.locator('input').count(),0);
    await dialog.locator('[data-plan-index="0"]').click();
    await page.locator('body[data-cart="open"]').waitFor();
    assert.deepEqual(requests.map(r=>r.action),['options','cart-select']);
    assert(!requests.some(r=>r.roomChanges));
    await page.unroute(pageUrl+'/**');
   }
   console.log(engine.name(),width,'PASS both package pickers, selection opens cart without room or PIN');
  }finally{await browser.close();}
 }
 const beforeStock=(await pool.query('select count(*)::int n from netflix_room_units where delivery_id is not null')).rows[0].n;
 assert.equal(beforeStock,2);
 for(const origin of old){
  const active=origin===old[0],source=(await shop.subscriptions(user)).subscriptions.find(r=>r.orderCode===origin.order.orderCode);
  assert(source);assert.equal(source.expired,!active);
  const select={action:'cart-select',sourceId:source.id,expiresOn:source.expiresOn,productId,planIndex:0};
  await assert.rejects(shop.renewal({user:'b'},select,'b'.repeat(64)),{status:404});
  const saved=await shop.renewal(user,select,owner);
  assert.equal((await shop.renewal(user,select,owner)).draftId,saved.draftId);
  const draft=await shop.getDraft(user,owner,saved.draftId);
  assert.deepEqual(draft.fields,[]);assert.deepEqual(draft.values,{});
  const line={...item(0),draftId:saved.draftId,lineId:saved.lineId,termsVersion:saved.termsVersion};
  const before=(await pool.query("select cents::int from wallet_accounts where user_id='a'")).rows[0].cents;
  const request=id();
  let paid;
  if(active){
   paid=await buy([line],request);
   assert.equal((await buy([line],request)).orderId,paid.orderId);
  }else{
   const started=await shop.startProductPayment(user,owner,{items:[line],mode:'epoint',epointMethod:'card',expectedTotalCents:599,requestId:request,consentAccepted:true});
   await assert.rejects(shop.renewal(user,select,owner),{status:409});
   bankSuccess=true;
   await reconcileEpoint(pool,started.id,{user:'a',force:true,send});
   await reconcileEpoint(pool,started.id,{user:'a',force:true,send});
   paid=await shop.get(user,owner,started.id);
   assert.equal(paid.paymentConfirmed,true);
  }
  assert.equal((await pool.query("select cents::int from wallet_accounts where user_id='a'")).rows[0].cents,before-(active?599:0));
  const getOrder=async()=>(await pool.query('select checkout_snapshot from payment_orders where id=$1',[paid.orderId])).rows[0].checkout_snapshot;
  const snapshot=await getOrder();
  assert.equal(snapshot.items[0].netflixPurchase,true);
  assert.equal(snapshot.items[0].renewalRoomId,undefined);
  assert.equal(snapshot.items[0].detailsCipher,undefined);
  assert.equal((await shop.subscriptions(user)).subscriptions.find(r=>r.id===source.id).openRenewal.orderCode,paid.orderCode);
  await assert.rejects(shop.renewal(user,select,owner),{status:409});
  const stockInput={requestId:id(),line:0,quantity:1,mode:'netflix-stock'};
  const inQueue=async()=>(await adminPendingDeliveries(pool,[paid.orderId])).includes(paid.orderId);
  if(active){
   const phase=renewalPresentations(snapshot)[0];assert.equal(phase.dueAt,origin.dueAt);assert.equal(phase.due,false);
   const renewals=await adminOrderPage(pool,{tab:'renewals',page:1,pageSize:50});
   assert(renewals.ids.includes(paid.orderId));
   assert.equal(await inQueue(),false);
   await assert.rejects(deliver(paid.orderId,stockInput),{status:409});
   await ensureRenewalTiming(pool);
   await reconcileRenewalTiming(pool,{now:Date.parse(origin.dueAt)+10});
   assert.equal((await pool.query('select state from renewal_execution_timing where order_id=$1',[paid.orderId])).rows[0].state,'due');
   await pool.query("update payment_orders set checkout_snapshot=jsonb_set(checkout_snapshot,'{items,0,renewalDueAt}',to_jsonb($2::text)) where id=$1",[paid.orderId,new Date(Date.now()-1000).toISOString()]);
  }else assert.deepEqual(renewalPresentations(snapshot),[]);
  assert.equal(await inQueue(),true);
  const preview=await deliver(paid.orderId,null);
  assert.equal(preview.lines[0].netflixStockDelivery,true);
  assert.equal(preview.lines[0].deliveryAllowed,true);
  assert.equal((await deliver(paid.orderId,stockInput)).status,'completed');
  assert.equal((await deliver(paid.orderId,stockInput)).replayed,true);
  const codes=(await pool.query('select id from customer_order_deliveries where order_id=$1',[paid.orderId])).rows;
  assert.equal(codes.length,1);
  const supplied=JSON.parse(security.decryptSecret((await ownerCodes(pool,'a',codes[0].id))[0].message_cipher));
  const previous=JSON.parse(security.decryptSecret((await pool.query('select message_cipher from customer_order_deliveries where id=$1',[source.id])).rows[0].message_cipher));
  assert.notEqual(supplied.email,previous.email);
  console.log(active?'PASS active: paid once, renewal queue, exact due transition, admin new-stock delivery':'PASS expired: paid once, immediate pending queue, admin new-stock delivery');
 }
}finally{await f.close();}
