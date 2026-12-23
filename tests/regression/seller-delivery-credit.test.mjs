import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';

test('seller confirmation does not await the delivered-account reader',()=>{
 const ui=readFileSync('mirpanel-admin/public/team-seller-finance.js','utf8');
 const action=ui.split('const deliver=b(').at(-1).split('deliver.classList')[0];
 assert(!action.includes('readAccounts'));
 assert.match(ui,/if\(o\.state==='completed'\)\{\s*const panelHost/);
});


import {randomBytes} from 'node:crypto';
import {shopFixture} from '../../scripts/shop-test-fixture.mjs';
import {createSellerFinance} from '../../mirpanel-admin/team/seller-finance.mjs';
import {createTeamStore} from '../../mirpanel-admin/team/team-store.mjs';
import {createPaymentSecurity} from '../../mirpanel-admin/payment-security.mjs';
import {signature} from '../../mirpanel-admin/employee-security.mjs';
import {saveProductMessage} from '../../mirpanel-admin/community/ready-stock-product-messages.mjs';
import {ensureSellerBalance,appendSellerBalance,createSellerBalance} from '../../mirpanel-admin/team/seller-balance.mjs';
import {withDatabaseTransaction} from '../../mirpanel-admin/database-pool.mjs';
import {refundCompletedOrder} from '../../mirpanel-admin/community/completed-order-refund.mjs';

test('PostgreSQL seller delivery credits sale per unit, replay, scope, refund',{timeout:100000},async()=>{
 process.env.MIRPANEL_CART_V2_TEST='1';
 const config={encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')};
 const f=await shopFixture({paymentConfig:config}),{pool,db,id,catalog,shop}=f,security=createPaymentSecurity(config);
 try{
  for(const n of ['ready-stock-migration','ready-stock-product-messages-migration','netflix-room-stock','netflix-room-restock','subscriptions-migration','netflix-room-renewal','netflix-room-legacy','netflix-room-sale','netflix-room-form'])
   await db.exec(db.read('mirpanel-admin/community/'+n+'.sql'));
  await db.exec(db.read('supabase/migrations/202611090911_fulfillment_cancellation.sql'));
  const owner={role:'owner',login:'owner'},store=createTeamStore(async()=>pool);
  const a=await store.create(owner,{login:'fixture-seller-a',role:'seller',password:'Test-Pass-123',products:['spotify']});
  const b=await store.create(owner,{login:'fixture-seller-b',role:'seller',password:'Test-Pass-123',products:['ordinary']});
  const seller={role:'seller',id:a.id},other={role:'seller',id:b.id};
  const product={id:'spotify',title:'Spotify',plans:[{label:'1 ay',months:1,price:6}]};
  catalog.products.push(product);
  const finance=createSellerFinance({getPool:async()=>pool,loadCatalog:async()=>catalog,security,secret:config.tokenSecret,fetchRates:async()=>Response.json({})});
  await finance.save(owner,a.id,{items:[{productId:'spotify',signature:signature(product.plans[0]),sellUsd:2.28}]});
  await saveProductMessage(pool,security,catalog,{productId:'spotify',message:'Synthetic activation'});
  await ensureSellerBalance(pool);
  await withDatabaseTransaction(pool,c=>appendSellerBalance(c,{sellerId:a.id,kind:'adjust',refKey:'synthetic-initial',cents:-1992}));
  const balance=createSellerBalance({getPool:async()=>pool});
  await pool.query("insert into wallet_accounts(user_id,cents) values('a',10000)");
  const buyer={user:'a'},key='a'.repeat(64),item={productId:'spotify',planIndex:0,quantity:1};
  const quote=await shop.quote(buyer,[item],key);
  const draft=await shop.saveDraft(buyer,key,{id:id(),productId:'spotify',planIndex:0,values:{email:'numune@example.com',password:'Test-Pass-123'},termsVersion:quote.items[0].termsVersion});
  const {orderId}=await shop.checkout(buyer,key,{requestId:id(),mode:'wallet',items:[{...item,termsVersion:quote.items[0].termsVersion,draftId:draft.draftId}],consentAccepted:true});
  const input={requestId:id(),line:0,quantity:1};
  await assert.rejects(finance.deliver(other,orderId,input),{status:403});
  await assert.rejects(finance.deliver(seller,orderId,{...input,password:''}),{status:400,message:'Spotify üçün şifrə lazımdır'});
  const result=await finance.deliver(seller,orderId,input);
  assert.equal(result.status,'completed');assert.equal(result.deliveryCreditCents,228);
  assert.equal(Number((await balance.history(a.id)).balance),-1764);
  assert.equal((await finance.deliver(seller,orderId,input)).replayed,true);
  await assert.rejects(finance.deliver(seller,orderId,{...input,requestId:id()}),{status:403});
  const history=await balance.history(a.id);
  assert.equal(history.rows.filter(r=>r.kind==='order').length,1);
  assert.equal(history.rows[0].amount_cents,'228');assert.match(history.rows[0].description,/№ .*Spotify/);
  const lines=[{index:0,quantity:1}];
  const refund=await refundCompletedOrder(pool,'owner',orderId,{quote:true,lines});
  await refundCompletedOrder(pool,'owner',orderId,{lines,reason:'Synthetic cancellation',previewToken:refund.previewToken});
  assert.equal(Number((await balance.history(a.id)).balance),-1992);
  const nextDraft=await shop.saveDraft(buyer,key,{id:id(),productId:'spotify',planIndex:0,values:{email:'numune@example.com',password:'Test-Pass-123'},termsVersion:quote.items[0].termsVersion});
  const {orderId:multi}=await shop.checkout(buyer,key,{requestId:id(),mode:'wallet',items:[{...item,termsVersion:quote.items[0].termsVersion,draftId:nextDraft.draftId}],consentAccepted:true});
  assert.notEqual(multi,orderId);
  await pool.query("update public.payment_orders set quantity=2,checkout_snapshot=jsonb_set(checkout_snapshot,'{items,0,quantity}','2') where id=$1",[multi]);
  const first=await finance.deliver(seller,multi,{...input,requestId:id()});
  assert.equal(first.deliveryCreditCents,228);assert.equal(first.status,'preparing');
  const second=await finance.deliver(seller,multi,{...input,requestId:id()});
  assert.equal(second.status,'completed');assert.equal(second.deliveryCreditCents,228);
  assert.equal(Number((await balance.history(a.id)).balance),-1992+456);
 }finally{await f.close();}
});
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
test('390/1280 seller card confirmation works while optional reader returns 403/500',{timeout:60000},async()=>{
 const path=process.env.MIRPANEL_PLAYWRIGHT;
 const {chromium}=await import(path?pathToFileURL(path).href:'playwright');
 const server=createServer(async(req,res)=>{
  const name=new URL(req.url,'http://local').pathname;
  if(name==='/'){
   res.setHeader('Content-Type','text/html; charset=utf-8');
   return res.end(`<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/admin.css"><main id="host"></main>
    <script type="module">
    import {mountSellerOrderTabs} from '/team-seller-finance.js';
    let done=false;window.posts=0;window.failedReads=0;
    const money={USD:[2.28,1.76,.52],INR:[],PKR:[]};
    const order=()=>({id:'fixture',code:'90001',state:done?'completed':'pending',day:'2026-12-20',createdAt:'2026-12-20T10:34:00Z',
     completedAt:done?'2026-12-20T10:36:00Z':null,customer:{id:90},canDeliver:!done,canReportCorrection:done,
     lines:[{id:'spotify',title:'Spotify Premium',plan:'1 ay',quantity:1,remaining:done?0:1,account:{email:'numune@example.com',password:'Test-Pass-123'},delivery:{mode:'credentials',message:'Synthetic'},money}]});
    mountSellerOrderTabs(document.querySelector('#host'),async(path,body)=>{
     if(path.endsWith('/delivered-accounts')){
      if(!done){failedReads++;throw Object.assign(Error('Optional read failed'),{status:Number(new URL(location.href).searchParams.get('failure'))});}
      return {lines:[{title:'Spotify Premium',plan:'1 ay',accounts:[{kind:'own',at:'2026-12-20T10:36:00Z',fields:[{key:'email',label:'E-poçt',value:'numune@example.com'}]}]}]};
     }
     if(path.endsWith('/delivery')){posts++;done=true;return {status:'completed',deliveryCreditCents:228,sellerBalanceCents:-1764};}
     return {items:[order()],counts:{pending:done?0:1,today:done?1:0,all:done?1:0,cancelled:0},options:{products:[]},today:'2026-12-20',summary:{count:1,...money}};
    });
    </script>`);
  }
  if(!/^\/[a-z0-9.-]+\.(js|css)$/.test(name)){res.writeHead(404);return res.end();}
  try{const data=await readFile('mirpanel-admin/public'+name);res.setHeader('Content-Type',name.endsWith('.css')?'text/css':'text/javascript');res.end(data);}catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 const out=process.env.MIRPANEL_SELLER_DELIVERY_SHOTS;
 try{if(out)await mkdir(out,{recursive:true});
  for(const [width,failure] of [[390,403],[1280,500]]){
   const page=await browser.newPage({viewport:{width,height:850}});page.setDefaultTimeout(6000);
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto('http://127.0.0.1:'+server.address().port+'/?failure='+failure);
   const card=page.locator('.sellerOrderCard');
   await card.waitFor();await page.waitForFunction(()=>failedReads>0);
   assert.equal(await card.locator('.deliveredAccountPanel').count(),0);
   if(out)await card.screenshot({path:out+'/pending-'+width+'.png'});
   await card.locator('[data-seller-deliver]').click();
   const dialog=page.locator('.sellerDeliverySheet');
   assert.equal(await dialog.locator('[name=password]').inputValue(),'Test-Pass-123');
   assert.equal(await dialog.getByText('Instructions',{exact:true}).count(),1);
   assert.equal(await dialog.locator('button').filter({hasText:'✎'}).count(),0);
   if(out)await page.screenshot({path:out+'/seller-'+width+'-after.png'});
   await dialog.locator('[name=password]').fill('');assert(await dialog.getByRole('button',{name:'Deliver',exact:true}).isDisabled());
   await dialog.getByText('Password is required for Spotify',{exact:true}).waitFor();await dialog.locator('[name=password]').fill('Test-Pass-123');
   await dialog.getByRole('button',{name:'Deliver',exact:true}).click();
   await page.getByText('✅ Təhvil verildi · balansa +$2.28 əlavə olundu',{exact:true}).waitFor();
   await page.locator('.sellerOrderCard[data-state=completed]').waitFor();
   assert.equal(await page.evaluate(()=>posts),1);
   // Desktop opens automatically when the card intersects the viewport. A
   // check-then-click races with that observer and can close the open panel.
   if(width<=768)await card.locator('.deliveredAccountSummary').click();
   await card.locator('.deliveredAccountPanel[open]').waitFor();
   await card.getByText('numune@example.com',{exact:true}).waitFor();
   if(out){await card.screenshot({path:out+'/delivered-'+width+'.png'});}
   assert.deepEqual(errors,[]);
   await page.close();
  }
 }finally{await browser.close();await new Promise(r=>server.close(r));}
});
