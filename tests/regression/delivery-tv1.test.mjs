import assert from 'node:assert/strict';
import test from 'node:test';
import {shopFixture} from '../../scripts/shop-test-fixture.mjs';
import {adminUnifiedDelivery} from '../../mirpanel-admin/community/order-delivery.mjs';
import {randomBytes} from 'node:crypto';
import {createPaymentSecurity} from '../../mirpanel-admin/payment-security.mjs';
import {sellerAccountFields} from '../../mirpanel-admin/team/seller-order-account.mjs';
import {readFile,mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

test('TV-1: delivery preview uses only product credentials, and optional password can be cleared', {timeout:60000}, async()=>{
 process.env.MIRPANEL_CART_V2_TEST='1';
 const config={encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')};
 const f=await shopFixture({paymentConfig:config}),{pool,shop,catalog,id}=f,security=createPaymentSecurity(config);
 try{
  const fields=[{key:'email',label:'Gmail',type:'email',required:true},{key:'password',label:'Şifrə',type:'password',required:false}];
  for(const productId of ['canva','spotify'])catalog.products.push({id:productId,title:productId,plans:[{label:'1 ay',months:1,price:6,formFields:fields}]});
  await pool.query("insert into wallet_accounts(user_id,cents) values('a',10000)");
  const buyer={user:'a'},key='a'.repeat(64),email='numune@example.com',password='Test-Pass-123';
  async function buy(productId){
   const item={productId,planIndex:0,quantity:1},quote=await shop.quote(buyer,[item],key),termsVersion=quote.items[0].termsVersion;
   const draft=await shop.saveDraft(buyer,key,{id:id(),productId,planIndex:0,values:{email,password},termsVersion});
   return (await shop.checkout(buyer,key,{requestId:id(),mode:'wallet',items:[{...item,termsVersion,draftId:draft.draftId}],consentAccepted:true})).orderId;
  }
  const order=await buy('canva'),spotify=await buy('spotify');
  const deliver=(order,input)=>adminUnifiedDelivery(pool,security,'owner',order,input,{sellerCatalog:catalog});
  assert.deepEqual((await deliver(order)).lines[0].customerAccount,{email,password});
  const input={requestId:id(),line:0,quantity:1,mode:'credentials',email,password:'',editedCredentials:['password']};
  await assert.rejects(deliver(spotify,input),{status:400});
  assert.equal((await deliver(order,input)).status,'completed');
  assert.equal((await deliver(order,input)).replayed,true);
  const stored=(await pool.query('select message_cipher from customer_order_deliveries where id=$1',[input.requestId])).rows[0];
  const payload=JSON.parse(security.decryptSecret(stored.message_cipher));
  assert.equal(payload.email,email);assert(!Object.hasOwn(payload,'password'));assert.equal(payload.credentialAudit.fields.password.previous,password);
  assert.equal((await pool.query('select count(*)::int n from customer_order_mail where delivery_id=$1',[input.requestId])).rows[0].n,1);
 }finally{await f.close();}
});

test('prefill is line-scoped and never uses ready stock or profile contact details',()=>{
 const security={decryptSecret:value=>value};
 const item=(values,extra={})=>({productId:'canva',detailsCipher:JSON.stringify(values),quantity:1,...extra});
 const order={id:'fixture',checkout_snapshot:{cartVersion:2,items:[item({email:'numune@example.com',password:'Test-Pass-123'}),item({profile_email:'numune@example.com',login_email:'numune@example.com',password:'Test-Pass-123'}),item({email:'numune@example.com'},{readyStock:true})]}};
 const account=(index,update)=>sellerAccountFields(order,{productId:'canva'},index,null,security,update);
 const update={productLineId:'fixture:1:0',password:'Test-Pass-123@@@'};
 assert.deepEqual(account(0,update),{email:'numune@example.com',password:'Test-Pass-123'});
 assert.deepEqual(account(1,update),{email:null,password:update.password});
 assert.deepEqual(account(2,{productLineId:'fixture:2:0',email:'numune@example.com'}),{email:null,password:null});
 assert.throws(()=>sellerAccountFields(order,{productId:'canva'},0,null,{decryptSecret(){throw Error('fixture');}}),{status:503});
});

test('admin dialog uses direct fields and keeps values through a rejected submission', {timeout:60000},async()=>{
 const pw=process.env.MIRPANEL_PLAYWRIGHT;
 const {chromium}=await import(pw?(pw.startsWith('file:')?pw:pathToFileURL(pw).href):'playwright');
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{}),shots=process.env.MIRPANEL_TV1_SHOTS;
 if(shots)await mkdir(shots,{recursive:true});
 try{for(const width of [320,390,1280]){
  const page=await browser.newPage({viewport:{width,height:590}});page.setDefaultTimeout(5000);const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',async route=>{
   const path=new URL(route.request().url()).pathname;
   if(path==='/')return route.fulfill({contentType:'text/html',body:`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><link rel=stylesheet href="/admin.css"><script src="/unified-delivery-admin.js"></script><button id=open>Open</button><script>
     window.calls=[];document.querySelector('#open').onclick=()=>window.MirpanelUnifiedDelivery.open('fixture',{code:'10001',customer:'Sintetik müştəri',apply(){},toast(){},api:async(url,init)=>{
     if(init){calls.push(JSON.parse(init.body));await new Promise(resolve=>setTimeout(resolve,60));if(calls.length===1)throw Object.assign(Error('Sintetik xəta'),{status:400});return {status:'completed'};}
     return {lines:window.testLines||[{index:0,productId:'spotify',title:'Spotify',plan:'1 ay',image:'/fixture.svg',deliveryAllowed:true,serviceAllowed:true,remaining:1,customerAccount:{email:'numune@example.com',password:'Test-Pass-123'},message:'Sintetik təlimat'}]};}});</script>`});
   if(path==='/fixture.svg')return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><circle cx="24" cy="24" r="23" fill="#1db954"/></svg>'});
   if(!['/admin.css','/team-seller-finance.css','/unified-delivery-admin.js'].includes(path))return route.fulfill({status:404});
   return route.fulfill({contentType:path.endsWith('.css')?'text/css':'text/javascript',body:await readFile('mirpanel-admin/public'+path)});
  });
  await page.goto('http://localhost/');await page.waitForFunction(()=>window.MirpanelUnifiedDelivery&&document.querySelector('#open')?.onclick);await page.locator('#open').evaluate(button=>button.onclick());
  const dialog=page.locator('dialog[open]'),password=dialog.locator('[name=password]'),submit=dialog.getByRole('button',{name:'Təhvil ver',exact:true});
  await dialog.waitFor().catch(error=>{throw Error(errors.join('; ')||error.message);});
  assert.equal(await password.inputValue(),'Test-Pass-123');assert.equal(await dialog.locator('[name=email]').inputValue(),'numune@example.com');
  assert.equal(await dialog.locator('button').filter({hasText:/✎|Vəziyyəti yenilə|Ləğv et/}).count(),0);
  assert(await dialog.locator('[name=line]').isHidden());assert(await dialog.locator('[name=quantity]').isHidden());
  assert(await dialog.locator('[name=message]').isHidden());await password.fill('');assert(await submit.isDisabled());
  await dialog.getByText('Spotify üçün şifrə lazımdır',{exact:true}).waitFor();
  assert(await dialog.getByRole('button',{name:'Şifrə kopyala'}).isDisabled());await password.fill('Test-Pass-123@@@');
  assert(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth));
  if(shots&&width!==320)await page.screenshot({path:shots+'/admin-'+width+'-after.png'});
  await dialog.getByText('Təlimat',{exact:true}).click();await dialog.locator('[name=message]').fill('Sintetik redaktə');
  if(width===390){
   await page.setViewportSize({width,height:325});await submit.scrollIntoViewIfNeeded();
   const target=await submit.boundingBox();assert(target.y>=0&&target.y+target.height<=325);
  }
  await submit.evaluate(button=>{button.click();button.click();});await dialog.getByRole('alert').getByText('Sintetik xəta').waitFor();
  assert.equal(await page.evaluate(()=>calls.length),1);assert.equal(await password.inputValue(),'Test-Pass-123@@@');assert.equal(await dialog.locator('[name=message]').inputValue(),'Sintetik redaktə');
  await submit.click();await dialog.waitFor({state:'detached'});assert.equal(await page.evaluate(()=>calls.length),2);
  if(width===390){
   await page.evaluate(()=>{window.testLines=[
    {index:0,productId:'fixture-voucher',title:'Kod məhsulu',remaining:2,mode:'voucher',deliveryAllowed:true,serviceAllowed:false,costPolicy:{provider:'epinby'},supplier:{willStop:true,canRecheck:true,state:'queued'}},
    {index:1,productId:'fixture-service',title:'Xidmət məhsulu',remaining:1,mode:'service',deliveryAllowed:true,serviceAllowed:true},
    {index:2,productId:'netflix',title:'Netflix',remaining:1,netflixStockDelivery:true,deliveryAllowed:true,serviceAllowed:false}
   ];});
   await page.locator('#open').click();await dialog.locator('[name=voucherCodes]').waitFor();
   assert(await dialog.locator('[name=quantity]').isVisible());assert(await dialog.locator('[data-epinby-cost]').isVisible());assert(await dialog.locator('[data-recheck]').isVisible());
   await dialog.locator('[name=quantity]').fill('2');await dialog.locator('[name=voucherCodes]').fill('TV1-001\nTV1-002');assert(await submit.isDisabled());
   await dialog.locator('[name=stopAutomatic]').check();await submit.click();await dialog.waitFor({state:'detached'});assert.deepEqual(await page.evaluate(()=>calls.at(-1).codes),['TV1-001','TV1-002']);
   await page.locator('#open').click();await dialog.locator('[name=line]').selectOption('1');await dialog.locator('[name=provided]').check();await submit.click();await dialog.waitFor({state:'detached'});assert.equal(await page.evaluate(()=>calls.at(-1).mode),'service');
   await page.locator('#open').click();await dialog.locator('[name=line]').selectOption('2');assert(await dialog.locator('[name=email]').isHidden());await submit.click();await dialog.waitFor({state:'detached'});assert.equal(await page.evaluate(()=>calls.at(-1).mode),'netflix-stock');
  }
  await page.close();
 }}finally{await browser.close();}
});

test('customer sees email alone or a copy-only Link in the real order renderer',{timeout:60000},async()=>{
 const pw=process.env.MIRPANEL_PLAYWRIGHT;
 const {chromium}=await import(pw?(pw.startsWith('file:')?pw:pathToFileURL(pw).href):'playwright');
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{}),shots=process.env.MIRPANEL_TV1_SHOTS;
 const base={email:'numune@example.com',text:'Sintetik təlimat'},url='https://example.com/'+ 'synthetic/'.repeat(18);
 const details={email:{...base,text:base.text+'\nŞifrə: —'},link:{...base,password:url,text:base.text+'\nŞifrə: '+url}};
 const orders=Object.keys(details).map((key,i)=>({id:'00000000-0000-4000-8000-00000000000'+(i+1),orderCode:'TV1-'+i,status:'completed',paymentConfirmed:true,amount:5,currency:'AZN',createdAt:'2026-12-01T19:00:00Z',items:[{title:'Canva Pro',planName:'1 ay',quantity:1,unitCents:500}],deliveries:[{id:key,line:0,quantity:1}]}));
 try{for(const width of [320,390,1280]){
  const page=await browser.newPage({viewport:{width,height:760}});page.setDefaultTimeout(5000);const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',async route=>{
   const path=new URL(route.request().url()).pathname;
   if(path==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><link rel=stylesheet href="/account-design.css"><link rel=stylesheet href="/browser-orders.css"><style>body{background:#101214;color:white;font:14px system-ui}</style><body class="account-panel"><div id=browserOrders></div><p id=browserOrdersError></p><button id=browserOrdersMore></button><dialog id=browserReceipt><button id=browserReceiptClose></button><div id=browserReceiptContent></div></dialog><script>window.mirpanelAccountMounting=true;</script><script src="/browser-orders.js"></script>'});
   if(!['/browser-orders.js','/browser-orders.css','/delivery-message.mjs','/order-card-presentation.mjs','/account-kit.mjs','/account-design.css'].includes(path))return route.fulfill({status:404});
   return route.fulfill({contentType:path.endsWith('.css')?'text/css':'text/javascript',body:await readFile('.'+path)});
  });
  await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{write:async items=>{window.copied=await(await items[0].getType('text/plain')).text();},writeText:async value=>{window.copied=value;}}}));
  await page.goto('http://localhost/');await page.evaluate(({orders,details})=>{
   const data={accountId:'synthetic',orders,nextCursor:null};
   window.mountBrowserOrders({initial:data,api:async path=>path.startsWith('my-orders/codes/')?details[path.split('/').at(-1)]:path.endsWith('/inputs')?{accountId:data.accountId,orderId:path.split('/')[1],lines:[{index:0,ownAccount:true,fields:[{key:'password',label:'Şifrə',masked:true}]}]}:data});
  },{orders,details});
  await page.locator('[data-order-id]').first().waitFor().catch(async error=>{throw Error(errors.join('; ')||await page.locator('#browserOrdersError').textContent()||error.message);});
  const open=async order=>{const card=page.locator('[data-order-id="'+order.id+'"]');if(!await card.evaluate(n=>n.open))await card.locator('summary').click();return card;};
  const email=page.locator('[data-delivery=email]'),link=page.locator('[data-delivery=link]');
  const emailOrder=await open(orders[0]);await email.locator('[data-copy-delivery-field=email]').waitFor();
  assert(!((await emailOrder.textContent()).includes('Şifrə')));
  await open(orders[1]);await link.locator('.browser-delivery-link-field').waitFor();assert.equal(await link.locator('a').count(),0);
  assert.equal(await link.getByRole('button',{name:'Link kopyala'}).count(),1);assert.equal(await link.getByRole('button',{name:'Aç',exact:true}).count(),0);
  await link.getByRole('button',{name:'Link kopyala'}).click();await page.waitForFunction(value=>window.copied===value,url);
  await link.locator('[data-copy-delivery]').click();await page.waitForFunction(value=>window.copied.includes('Link: '+value),url);
  assert(!((await page.evaluate(()=>window.copied)).includes('Şifrə:')));assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(shots&&width!==320)await link.screenshot({path:shots+'/customer-'+width+'-after.png'});
  await page.close();
 }}finally{await browser.close();}
});
