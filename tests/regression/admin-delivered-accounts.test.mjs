import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readDeliveredAccounts} from '../../mirpanel-admin/admin-delivered-accounts.mjs';

test('delivered accounts must be independently authorized and never projected from checkout list',()=>{
 assert.equal(typeof readDeliveredAccounts,'function');
 const api=readFileSync('mirpanel-admin/payment-api.mjs','utf8');
 assert(!api.includes('order.fieldLines=adminOrderFields'));
 assert(api.includes('delivered-accounts'));
 const seller=readFileSync('mirpanel-admin/team/seller-orders.mjs','utf8');
 assert(seller.includes('credentials:false'));
 assert(seller.includes('line.account=maskedSellerAccount()'));
});
import {createPaymentSecurity} from '../../mirpanel-admin/payment-security.mjs';
import {shopFixture} from '../../scripts/shop-test-fixture.mjs';
import {teamRule} from '../../mirpanel-admin/team/team-access.mjs';
import {randomBytes} from 'node:crypto';

test('PostgreSQL: stock, own activation, code, replacement chain, multi-line, seller scope and cancelled history',{timeout:60000},async()=>{
 const f=await shopFixture(),{pool,id,method}=f;
 const security=createPaymentSecurity({encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')});
 const cipher=data=>security.encryptSecret(JSON.stringify(data));
 const order=id(),reservation=id(),seller=id(),foreign=id();
 const inputs={email:'numune@example.com',password:'Test-Pass-123'};
 const item=(productId,title,extra={})=>({productId,title,planName:'1 ay',quantity:1,unitCents:599,...extra});
 const items=[
  item('netflix','Netflix Şəxsi',{readyStock:true}),
  item('spotify','Spotify Premium (Öz hesabınız)',{fields:[{key:'email',label:'Email',type:'email'},{key:'password',label:'Password',type:'password'}],detailsCipher:cipher(inputs)}),
  item('psn','PlayStation Store Kodu'),
  item('prime','Amazon Prime Video'),
  item('legacy','Köhnə hesab məhsulu')
 ];
 try{
  await pool.query(f.db.read('supabase/migrations/202611090911_fulfillment_cancellation.sql'));
  await pool.query("insert into payment_reservations(id,method_id,product_id,plan_id,amount,idempotency_key,expires_at) values($1,$2,'ordinary','one',29.95,$3,now()+interval '10 minutes')",[reservation,method,id()]);
  await pool.query(`insert into public.payment_orders(id,order_code,product_id,product_title,plan_name,quantity,amount,currency,status,payment_source,payment_confirmed,checkout_snapshot,receipt_bucket,receipt_path,receipt_mime,receipt_size,receipt_sha256,reservation_id,method_id,plan_id,consent_accepted)
    values($1,'90000','ordinary','Sınaq məhsulu','1 ay',5,29.95,'AZN','approved','card',true,$2,'synthetic',$3,'image/png',3,$4,$5,$6,'one',true)`,
   [order,{cartVersion:2,items},order+'.png','a'.repeat(64),reservation,method]);
  await pool.query("insert into mirpanel_community.community_order_owners(order_id,user_id) values($1,'a')",[order]);
  const deliveryIds=items.map(()=>id()),values=[
   {...inputs,roomName:'Nümunə otaq',roomCode:'0408'},
   {kind:'service',message:'Aktivləşdirildi'},
   {kind:'voucher',codes:['SAMPLE-CODE'],instructions:'Sınaq'},
   {...inputs},
   {message:'E-poçt: numune@example.com\nŞifrə: Test-Pass-123\nOtaq kodu (PIN): 0408'}
  ];
  for(const [i,delivery] of deliveryIds.entries())await pool.query(`insert into mirpanel_community.customer_order_deliveries(id,order_id,line_index,quantity,message_cipher,actor,delivered_at)
    values($1,$2,$3,1,$4,$5,'2026-11-08T09:00:00Z')`,[delivery,order,i,cipher({id:delivery,order,line:i,...values[i]}),i===0?'team-seller:'+seller:i===3?'team-seller:'+foreign:'synthetic-staff']);
  await pool.query(f.db.read('mirpanel-admin/community/ready-stock-migration.sql'));
  const batch=id();
  await pool.query("insert into mirpanel_community.ready_stock_plans(product_id,plan_key,plan_signature) values('netflix','one','synthetic')");
  await pool.query("insert into mirpanel_community.ready_stock_batches(id,fingerprint,actor,units) values($1,'synthetic',$2,1)",[batch,'team-seller:'+seller]);
  await pool.query("insert into mirpanel_community.ready_stock_units(id,product_id,plan_key,plan_signature,batch_id,message_cipher,delivery_id) values($1,'netflix','one','synthetic',$2,$3,$4)",[id(),batch,cipher(inputs),deliveryIds[0]]);
  await pool.query(`create table mirpanel_community.problem_stock_deliveries(
   id uuid primary key,delivery_id uuid,order_id uuid,user_id text,cipher text,old_unit_id uuid,created_at timestamptz)`);
  let previous=inputs.email;
  for(const [i,email] of ['numune2@example.com','numune3@example.com'].entries()){
   const replacement=id(),credentials={email,password:inputs.password};
   await pool.query("insert into mirpanel_community.problem_stock_deliveries values($1,$2,$3,'a',$4,$5,$6)",
    [replacement,deliveryIds[3],order,cipher({id:replacement,orderId:order,deliveryId:deliveryIds[3],userId:'a',credentials,oldEmail:previous}),id(),new Date(Date.UTC(2026,10,9+i,10))]);
   previous=email;
  }
  await pool.query("create table if not exists mirpanel_community.team_audit_log(actor_id uuid,actor_role text,action text,target text,created_at timestamptz,id bigserial)");
  const owner=await readDeliveredAccounts(pool,security,order);
  assert.equal(owner.lines.length,5);
  assert.equal(owner.lines[4].accounts[0].fields.find(x=>x.key==='roomCode').value,'0408');
  assert.equal(owner.lines[0].accounts[0].kind,'stock');
  assert.equal(owner.lines[0].accounts[0].fields.find(x=>x.key==='roomCode').value,'0408');
  assert.equal(owner.lines[1].accounts[0].kind,'own');
  assert.equal(owner.lines[1].accounts[0].fields.find(x=>x.key==='password').value,inputs.password);
  assert.equal(owner.lines[2].accounts[0].fields[0].value,'SAMPLE-CODE');
  const current=owner.lines[3].accounts[0];assert.equal(current.fields[0].value,'numune3@example.com');
  assert.deepEqual(current.history.map(x=>x.email),['numune2@example.com','numune@example.com']);
  assert(current.replaced);
  assert.deepEqual(await readDeliveredAccounts(pool,security,order,{team:{role:'staff'}}),owner);
  const scoped=await readDeliveredAccounts(pool,security,order,{team:{role:'seller',id:seller,products:['netflix','prime']}});
  assert.deepEqual(scoped.lines.map(x=>x.index),[0]);
  assert.equal(scoped.lines[0].accounts[0].fields.find(x=>x.key==='roomCode').value,'0408');
  const sellerScope={role:'seller',id:seller,products:['netflix','prime']};
  const summary=await readDeliveredAccounts(pool,security,order,{team:sellerScope,problemAccount:{id:deliveryIds[0]}});
  assert.equal(summary.lines.length,1);
  assert.equal(summary.lines[0].accounts[0].fields.find(x=>x.key==='email').value,inputs.email);
  assert(summary.lines[0].accounts[0].fields.filter(x=>['roomCode','password'].includes(x.key)).every(x=>x.value===null));
  assert(!JSON.stringify(summary).includes(inputs.password));
  const revealed=await readDeliveredAccounts(pool,security,order,{team:sellerScope,problemAccount:{id:deliveryIds[0],reveal:true}});
  assert.deepEqual(revealed.lines[0].accounts[0].fields.map(x=>[x.key,x.value]),[['password',inputs.password],['roomCode','0408']]);
  assert.deepEqual((await readDeliveredAccounts(pool,security,order,{team:sellerScope,problemAccount:{id:deliveryIds[3],reveal:true}})).lines,[]);
  // A foreign product grant never causes its payload to be decrypted.
  await assert.rejects(readDeliveredAccounts(pool,security,order,{team:{role:'seller',id:seller,products:['prime']}}),{status:403});
  await assert.rejects(readDeliveredAccounts(pool,security,order,{team:{role:'seller',id:seller,products:['other']}}),{status:403});
  const route='/api/admin/payment-orders/'+order+'/delivered-accounts';
  assert(teamRule('seller','GET',route,{}).allow);assert(teamRule('staff','GET',route,{}).allow);
  assert(!teamRule('seller','POST',route,{}).allow);
  const renewed=id(),renewalReservation=id(),renewalDelivery=id();
  await pool.query("insert into payment_reservations(id,method_id,product_id,plan_id,amount,idempotency_key,expires_at) values($1,$2,'ordinary','one',5.99,$3,now()+interval '10 minutes')",[renewalReservation,method,id()]);
  await pool.query(`insert into public.payment_orders(id,order_code,product_id,product_title,plan_name,quantity,amount,currency,status,payment_source,payment_confirmed,checkout_snapshot,receipt_bucket,receipt_path,receipt_mime,receipt_size,receipt_sha256,reservation_id,method_id,plan_id,consent_accepted)
    values($1,'90001','ordinary','Spotify Premium','1 ay',1,5.99,'AZN','approved','card',true,$2,'synthetic',$3,'image/png',3,$4,$5,$6,'one',true)`,
   [renewed,{cartVersion:2,items:[item('spotify','Spotify Premium',{renewalKind:'existing',renewalOrderCode:'90000',renewalSourceLine:2,renewalSourceUnit:1})]},renewed+'.png','b'.repeat(64),renewalReservation,method]);
  await pool.query("insert into mirpanel_community.community_order_owners(order_id,user_id) values($1,'a')",[renewed]);
  await pool.query("insert into mirpanel_community.customer_order_deliveries(id,order_id,line_index,quantity,message_cipher,actor) values($1,$2,0,1,$3,'synthetic-staff')",[renewalDelivery,renewed,cipher({id:renewalDelivery,order:renewed,line:0,kind:'service',message:'Yenilənib'})]);
  const renewal=await readDeliveredAccounts(pool,security,renewed);
  assert.equal(renewal.lines[0].accounts[0].kind,'own');
  assert.equal(renewal.lines[0].accounts[0].fields.find(x=>x.key==='password').value,inputs.password);
  await pool.query("update public.payment_orders set status='cancelled' where id=$1",[order]);
  const cancelled=await readDeliveredAccounts(pool,security,order);
  assert(cancelled.cancelled);assert.equal(cancelled.lines[0].accounts[0].fields.find(x=>x.key==='roomCode').value,'0408');
 }finally{await f.close();}
});
import {spawn} from 'node:child_process';
import {mkdir} from 'node:fs/promises';
import {createServer} from 'node:net';
import {pathToFileURL} from 'node:url';

test('real owner card renderer lazily opens the delivered panel at 390 and 1280 px',{timeout:90000},async()=>{
 const pw=process.env.MIRPANEL_PLAYWRIGHT;
 const {chromium}=await import(pw?pathToFileURL(pw).href:'playwright');
 const probe=createServer();await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));
 const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
 const child=spawn(process.execPath,['scripts/payment-orders-browser-fixture.mjs'],{env:{...process.env,PORT:String(port),MIRPANEL_ORDER_LATENCY:'1'},stdio:['ignore','pipe','pipe'],windowsHide:true});
 let browser;
 try{
  await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('Fixture startup timeout')),10000);child.stdout.on('data',b=>{if(String(b).includes('Payment orders fixture')){clearTimeout(timeout);resolve();}});child.once('exit',()=>{clearTimeout(timeout);reject(Error('Fixture exited'));});});
  browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
  const output=process.env.MIRPANEL_DELIVERED_SHOTS;
  if(output)await mkdir(output,{recursive:true});
  const fixture={cancelled:false,lines:[{index:0,title:'Netflix Şəxsi',plan:'1 ay',accounts:[{kind:'stock',replaced:true,at:'2026-11-09T12:00:00Z',
   fields:[{key:'email',label:'E-poçt',value:'numune@example.com'},{key:'password',label:'Şifrə',value:'Test-Pass-123'},{key:'roomCode',label:'Otaq kodu (PIN)',value:'0408'}],
   history:[{email:'old@example.com',at:'2026-11-08T12:00:00Z'}]}]}]};
  for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:850}});
   await page.route('**/delivered-account-panel.js?*',r=>r.fulfill({contentType:'text/javascript',body:readFileSync('mirpanel-admin/public/delivered-account-panel.js')}));
   await page.route('**/delivered-account-panel.css?*',r=>r.fulfill({contentType:'text/css',body:readFileSync('mirpanel-admin/public/delivered-account-panel.css')}));
   await page.goto('http://127.0.0.1:'+port);
   await page.addStyleTag({content:readFileSync('mirpanel-admin/public/admin-mobile-v2.css','utf8')});
   await page.addScriptTag({content:readFileSync('mirpanel-admin/public/admin-mobile-v2.js','utf8')});
   await page.evaluate(fixture=>{
    document.querySelector('#paymentOrdersView').classList.add('cmsWorkspace');
    document.querySelector('.main').style.marginInlineStart=innerWidth>950?'238px':'0';
    window.panelReads=0;window.copied=[];
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.copied.push(text)}});
    const original=window.api;window.api=(path,options)=>path.endsWith('/delivered-accounts')?(window.panelReads++,Promise.resolve(fixture)):
      path.endsWith('/details')?Promise.resolve({lines:[{index:0,fields:[{label:'E-poçt',value:'numune@example.com'},{label:'Şifrə',value:'Test-Pass-123'}]}],replacements:[{deliveryId:'sample',newEmail:'numune@example.com',previousEmail:'old@example.com'}]}):original(path,options);
    const sample=window.__fixtureState.all[0];
    Object.assign(sample,{orderCode:'TEST-15451',productTitle:'Netflix Şəxsi',planName:'1 ay',paymentConfirmed:true,remainingDelivery:[0],finance:{saleCents:599,costCents:300,feeCents:18,profitCents:281}});
    const pending={...sample,id:'00000000-0000-4000-9000-000000009001',orderCode:'TEST-PENDING',status:'approved',deliveryPending:true,remainingDelivery:[1]};
    const cancelled={...sample,id:'00000000-0000-4000-9000-000000009002',orderCode:'TEST-CANCELLED',status:'cancelled',rawStatus:'cancelled',
      cancellation:{full:true,reason:'Sınaq',refundCents:599,refundStatus:'wallet_refunded'}};
    window.__fixtureState.all=innerWidth<=768?[sample,pending,cancelled]:[sample];
    window.__fixtureState.pending=[];window.__fixtureState.delivery=[];
   },fixture);
   await page.locator('.navBtn[data-view=paymentOrders]').click();
   await page.locator('[data-payment-order-tab=all]').click();
   const card=page.locator('[data-order-code=TEST-15451]');
   await card.getByText('№ TEST-15451',{exact:true}).waitFor();
   const panel=card.locator('.deliveredAccountPanel');
   await page.evaluate(async()=>{await document.fonts.ready;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));});
   assert.equal(await card.locator('.moDetails').isVisible(),true,'a card is open by default');
   await card.locator('.moGiven').scrollIntoViewIfNeeded();
   await panel.getByText('0408',{exact:true}).waitFor({timeout:5000});
   const reads=await page.evaluate(()=>window.panelReads);
   await page.evaluate(()=>{for(const toggle of document.querySelectorAll('.paymentOrderCardToggle'))toggle.click();});
   assert.equal(await card.locator('.moDetails').isVisible(),false);
   assert.equal(await card.getByText('0408',{exact:true}).count(),0,'a closed card keeps no account in the page');
   await page.waitForTimeout(150);assert.equal(await page.evaluate(()=>window.panelReads),reads,'a closed card reads no account');
   if(output)await card.screenshot({path:output+'/'+(width===390?'mobile':'desktop')+'-closed.png'});
   if(width===390){const height=(await card.boundingBox()).height;assert(height<=210,'closed completed mobile card exceeds 210px: '+height);}
   await card.locator('.paymentOrderCardToggle').evaluate(n=>n.click());
   await card.locator('[data-order-line-fields]').getByText('Test-Pass-123',{exact:true}).waitFor();
   await panel.scrollIntoViewIfNeeded();
   await panel.getByText('0408',{exact:true}).waitFor({timeout:5000});
   assert.equal(await panel.getByText('YENİ',{exact:true}).count(),1);
   assert.equal(await panel.locator('s').first().textContent(),'old@example.com');
   assert.equal(await card.locator('[data-order-line-fields] s').count(),0);
   // SK-1: one button gives the values of the whole account, each on its own line.
   assert.equal(await panel.locator('.deliveredAccountUnit button').count(),1);await panel.locator('.deliveredAccountUnit button').click();
   await page.waitForFunction(()=>window.copied.length);assert.equal(await page.evaluate(()=>window.copied.at(-1)),'numune@example.com\nTest-Pass-123\n0408');
   assert.equal(await page.evaluate(()=>window.panelReads),reads+1);
   assert(await card.evaluate(n=>n.scrollWidth<=n.clientWidth+1));
   if(width===1280){
    assert.equal(await card.locator('.moBody').evaluate(n=>{const [main,pay,actions]=['.moMain','.moPay','.moActions'].map(q=>n.querySelector(q).getBoundingClientRect());return main.right<=pay.left&&(pay.right<=actions.left||!actions.width);}),true,'the open card uses three columns on desktop');
   }
   if(output){
    await panel.getByRole('button',{name:'Kopyalandı'}).waitFor({state:'hidden'});
    await card.screenshot({path:output+(width===390?'/mobile-open.png':'/desktop-open.png')});
    await card.evaluate(node=>window.scrollBy(0,node.getBoundingClientRect().top-125));
    await page.screenshot({path:output+'/'+width+'-viewport.png',animations:'disabled'});
   }
   if(width===390){
    for(const [code,limit] of [['TEST-PENDING',240],['TEST-CANCELLED',160]]){
     const other=page.locator('[data-order-code='+code+']');
     await other.waitFor({timeout:7000});
     if(output)await other.screenshot({path:output+'/'+code+'.png'});
     const height=(await other.boundingBox()).height;
     assert(height<=limit,code+' card exceeds '+limit+'px: '+height);
    }
   }
   await page.close();
  }
 }finally{await browser?.close();child.kill();}
});
test('local authenticated server route: owner and staff read, same-product seller read, other seller denied',{timeout:60000},async()=>{
 process.env.MIRPANEL_RUNTIME_ROLE='web';
 const {startTeamShell}=await import('../../scripts/team-shell-harness.mjs');
 const probe=createServer();await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));
 const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
 const h=await startTeamShell({port});
 try{
  const pw=process.env.MIRPANEL_PLAYWRIGHT;
  const {request}=await import(pw?pathToFileURL(pw).href:'playwright');
  const endpoint='/api/admin/payment-orders/'+h.orders.ordinary+'/delivered-accounts';
  assert.equal((await fetch(h.base+endpoint)).status,401);
  for(const [role,credentials,expected] of [
   ['owner',h.ownerLogin,200],['staff',{username:'qa.staff',password:'Synthetic-staff-1'},200],
   ['seller',{username:'qa.seller.a',password:'Synthetic-seller-1'},200],['other seller',{username:'qa.seller.b',password:'Synthetic-seller-2'},403]
  ]){
   const context=await request.newContext({baseURL:h.base,extraHTTPHeaders:{origin:h.base}});
   try{
    const login=await context.post('/api/login',{data:{...credentials,lang:'az',remember:false}});
    assert.equal(login.status(),200,role+' login');
    const r=await context.get(role==='owner'?endpoint:'/api/team/panel/'+endpoint.slice('/api/'.length));
    assert.equal(r.status(),expected,role+' order read');
    if(expected===200){
     assert.match(r.headers()['cache-control'],/no-store/);
     assert.equal((await r.json()).lines.length,1);
    }
   }finally{await context.dispose();}
  }
 }finally{await h.close();}
});
