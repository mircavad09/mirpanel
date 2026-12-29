import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createHmac,randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import {mkdir,readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {createTeamStore} from '../../mirpanel-admin/team/team-store.mjs';
import {createTeamV2,infoBellItems,readInfoBell} from '../../mirpanel-admin/team/team-v2.mjs';
import {createCustomerOrderMailer} from '../../mirpanel-admin/community/order-delivery.mjs';
registerHooks({load(url,ctx,next){const entry=next(url,ctx);return url.endsWith('/community/owner-auth.mjs')?{...entry,source:String(entry.source).replace(/export const OWNER_EMAIL='[^']+';/,"export const OWNER_EMAIL='owner@example.test';")}:entry;}});
const {supportAdminFixture}=await import('../../scripts/support-admin-fixture.mjs');
const owner={role:'owner',id:null,login:'Synthetic operator'};
const svc=async f=>{await createTeamStore(async()=>f.pool).list();const v=createTeamV2(async()=>f.pool,{security:f.security});await v.questions();return v;};
const rows=async(f,id)=>(await f.pool.query('select id,status,completed_at,payment_confirmed,product_id,product_title,plan_name,quantity,checkout_snapshot,order_code from public.payment_orders where id=$1',[id])).rows[0];
test('legacy unscoped problem without stored user ID belongs only to the linked customer',{timeout:60000},async()=>{
 const f=await supportAdminFixture();try{const v=await svc(f),id=await f.order('a',{status:'reviewing',title:'Spotify Premium (Öz hesabınız)'});
 await f.pool.query("insert into mirpanel_community.order_info_requests(id,order_id,reason,note,requested_role,requested_by) values($1,$2,'password','Sınaq','owner','owner')",[f.id(),id]);
 const req=(await v.customerRequests('a')).find(x=>x.orderId===id);assert(req,'legacy open request is visible');
 assert.equal((await v.customerRequests('b')).some(x=>x.orderId===id),false);
 await v.customerUpdate('a',id,{password:'Test-Pass-123'});assert.equal((await v.states([id]))[id].customerUpdated,true);
 }finally{await f.close();}
});
test('new dialog sends a new problem, while replay of one request ID cannot enqueue again',{timeout:60000},async()=>{
 const f=await supportAdminFixture();try{const v=await svc(f),id=await f.order('a',{status:'reviewing',title:'Spotify Premium (Öz hesabınız)'}),o=await rows(f,id);
 const first={reason:'password',note:'Sınaq',requestId:f.id()},second={...first,note:'İkinci sınaq',requestId:f.id()};
 const one=await v.report(owner,o,first);assert((await infoBellItems(f.pool,'a')).items.some(x=>x.messageId==='info:'+one.id));
 await readInfoBell(f.pool,'b','info:'+one.id);assert(!(await infoBellItems(f.pool,'a')).items.find(x=>x.messageId==='info:'+one.id).readAt);
 await readInfoBell(f.pool,'a','info:'+one.id);assert((await infoBellItems(f.pool,'a')).items.find(x=>x.messageId==='info:'+one.id).readAt);
 const two=await v.report(owner,o,second);assert.notEqual(one.id,two.id);assert((await infoBellItems(f.pool,'a')).items.some(x=>x.messageId==='info:'+two.id&&!x.readAt));
 assert.equal((await v.report(owner,o,second)).id,two.id);assert.equal((await v.customerRequests('a')).find(x=>x.orderId===id).id,two.id);
 assert.equal((await f.pool.query("select count(*)::int n from mirpanel_community.customer_order_mail where order_id=$1 and event_key like 'password-correction:%'",[id])).rows[0].n,2);
 await f.pool.query('alter table mirpanel_community.customer_order_mail add column if not exists topup_id uuid,add column if not exists topup_snapshot jsonb,add column if not exists legacy_id uuid');
 await f.pool.query("update mirpanel_community.customer_order_mail set next_at=now()+interval '1 day' where order_id is distinct from $1 or event_key not like 'password-correction:%'",[id]);
 const inbox=[];const mailer=createCustomerOrderMailer(f.pool,async(_kind,message)=>{inbox.push(message);return {id:'test-provider-'+inbox.length};},'https://mirpanel.com');
 await mailer.wake();assert.equal(inbox.length,2);assert.equal(new Set(inbox.map(m=>m.idempotencyKey)).size,2);
 for(const mail of inbox){assert(mail.textBody.includes('/sifarislerim?order='+o.order_code));assert(!mail.textBody.includes('SYNTHETIC-ONLY'));}
 assert.deepEqual((await v.states([id],{history:true}))[id].history.map(x=>x.state),['sent','sent']);
 }finally{await f.close();}
});

test('two authenticated Chromium sessions report, respond and report again',{timeout:105000},async()=>{
 const {startTeamShell}=await import('../../scripts/team-shell-harness.mjs');
 process.env.MIRPANEL_RUNTIME_ROLE='web';const probe=createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const {port}=probe.address();await new Promise(r=>probe.close(r));
 const h=await startTeamShell({port,syntheticOwnerEmail:'owner@example.test',prepare:pool=>createTeamV2(async()=>pool).ready()});let browser;
 try{
  const id=h.orders.ordinary,original=await rows(h,id),sellerProduct=original.checkout_snapshot?.items?.[0]?.productId||'ordinary';
  const product='Spotify Premium (Öz hesabınız) · 1 Ay (Öz hesabınızda aktiv edilir)',raw=original.checkout_snapshot;
  const fixtureLine=(title,image)=>({productId:sellerProduct,title,planName:'1 Ay',quantity:1,unitCents:500,image,fields:[{key:'email',label:'Gmail',type:'email'},{key:'password',label:'Şifrə',type:'password'}],detailsCipher:h.security.encryptSecret(JSON.stringify({email:'numune@example.com',password:'Test-Pass-123'}))});
  const logo='uploads/products/spotify-1796818597320-8b3d8e90.png';
  await h.pool.query("update public.payment_orders set product_title=$2,checkout_snapshot=$3,status='reviewing',completed_at=null,payment_confirmed=true where id=$1",[id,product,{...raw,cartVersion:2,items:[fixtureLine(product,logo+'?v=1796818597320')]}]);
  const token=randomBytes(24).toString('hex');await h.pool.query(`insert into mirpanel_community.session(id,"userId",token,"expiresAt","createdAt","updatedAt") values($1,'a',$2,now()+interval '1 day',now(),now())`,[h.f.id(),token]);
  const sign=encodeURIComponent(token+'.'+createHmac('sha256',h.authSecret).update(token).digest('base64'));
  browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
  const out=process.env.MIRPANEL_O_SHOTS;if(out)await mkdir(out,{recursive:true});
  const ownerRequest=await browser.newContext();const login=await ownerRequest.newPage();await login.goto(h.base+'/login.html');
  await login.locator('#username').fill(h.ownerLogin.username);await login.locator('#password').fill(h.ownerLogin.password);
  await login.locator('#loginForm button[type=submit]').click();await login.waitForURL(/\/admin\.html/);await login.close();
  for(const width of [390,1280]){
   await h.pool.query("update mirpanel_community.order_info_requests set status='resolved' where order_id=$1 and status='waiting_customer'",[id]);
   const viewport={width,height:850},admin=await ownerRequest.newPage();await admin.setViewportSize(viewport);
   const customerContext=await browser.newContext({viewport});await customerContext.addCookies([{name:'mirpanel_owner.session_token',value:sign,url:h.base,httpOnly:true}]);
   await customerContext.addInitScript(()=>sessionStorage.setItem('mirpanel.marketing.dismissed:a','1'));
   const customer=await customerContext.newPage();admin.setDefaultTimeout(8500);customer.setDefaultTimeout(8500);
   await admin.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin===h.base)return r.continue();if(u.origin==='https://mirpanel.com'&&u.pathname==='/'+logo)return r.fulfill({body:await readFile(logo),contentType:'image/png'});return r.abort();});
   // Cloudflare serves storefront static modules from the checkout, while the
   // Render origin serves authenticated dynamic routes. Keep every API real.
   await customer.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==h.base)return r.abort();
    if(/^\/[a-z0-9-]+\.(?:m?js|css)$/i.test(u.pathname)){try{return await r.fulfill({body:await readFile('.'+u.pathname),contentType:u.pathname.endsWith('.css')?'text/css':'text/javascript'});}catch{}}
    return r.continue();});
   await admin.goto(h.base+'/admin.html#paymentOrders');
   const card=admin.locator('[data-payment-order-id="'+id+'"]');await card.waitFor();
   let posts=0;admin.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/problem'))posts++;});
   const open=async()=>{const toggle=card.locator('.paymentOrderCardToggle');if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.evaluate(n=>n.click());};
   const report=async(note)=>{await open();const loaded=admin.waitForResponse(r=>r.request().method()==='GET'&&r.url().endsWith('/problem'));await card.locator('[data-team-problem]').click();const form=admin.locator('.teamProblemForm');
    const defaults=await loaded,metadata=await defaults.json();assert(defaults.ok()&&metadata.products?.length===1,JSON.stringify({status:defaults.status(),error:metadata.error,products:metadata.products?.length}));
    await form.locator('textarea').fill(note);const submit=form.getByRole('button',{name:'Bildir',exact:true});
    assert.equal(await form.getByRole('radio').isChecked(),true);
    await admin.waitForFunction(()=>document.querySelector('.teamProblemLogo img')?.naturalWidth>0);
    const measures=await admin.locator('.teamDialog').evaluate(d=>({row:Math.round(d.querySelector('.teamProblemProducts label').getBoundingClientRect().height),overflow:d.scrollWidth-d.clientWidth,radio:Math.round(d.querySelector('[type=radio]').getBoundingClientRect().width),image:d.querySelector('.teamProblemLogo img').naturalWidth}));
    assert(measures.row>=44&&measures.row<=64&&measures.overflow<=0&&measures.radio>=16&&measures.radio<=20&&measures.image>0);console.log('O2_ONE_PRODUCT',width,measures);
    assert(await admin.locator('.teamDialog').evaluate(d=>d.getBoundingClientRect().height<innerHeight));
    if(out&&posts===0)await admin.screenshot({path:out+'/actual-dialog-'+width+'.png'});
    const response=admin.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/problem'));
    await form.evaluate(f=>{f.requestSubmit();f.requestSubmit();});const result=await response;
    assert(result.ok(),JSON.stringify({status:result.status(),error:(await result.json()).error}));await submit.waitFor({state:'detached'});
   };
   await report('Sınaq · https://accounts.spotify.com/en/password-reset');assert.equal(posts,1);
   await admin.locator('[data-payment-pending-stage="customer"]').click();
   await card.getByText(/dəqiqədir gözləyir|saatdır gözləyir|gündür cavab yoxdur/).waitFor();
   if(out)await card.screenshot({path:out+'/actual-admin-waiting-'+width+'.png'});
   for(const [username,password,label] of [['qa.staff','Synthetic-staff-1','Sizdən cavab gözlənilir'],['qa.seller.a','Synthetic-seller-1','Waiting for customer response']]){
    const context=await browser.newContext({viewport}),member=await context.newPage();member.setDefaultTimeout(8500);
    await member.route('**/*',r=>new URL(r.request().url()).origin===h.base?r.continue():r.abort());
    await member.goto(h.base+'/login.html');await member.locator('#username').fill(username);await member.locator('#password').fill(password);await member.locator('#loginForm button[type=submit]').click();await member.waitForURL(/\/team/);
    const state=await context.request.get(h.base+'/api/team/info-requests?ids='+id);assert.equal(state.status(),200);const row=(await state.json()).requests[id];assert(row,username+' must see the assigned order');assert.equal(row.presentation.status,'needs_info');assert.equal(username==='qa.staff'?row.presentation.label:row.presentation.en,label);
    await member.goto(h.base+'/team');await member.locator('#adminSidebar [data-view].active').waitFor({state:'attached'});await member.locator('#adminSidebar [data-view="paymentOrders"]').evaluate(n=>n.click());await member.locator('#paymentOrdersView').waitFor();
    if(username==='qa.staff')await member.locator('[data-payment-pending-stage="customer"]').click();
    const memberCard=member.locator('[data-payment-order-id="'+id+'"]');await memberCard.getByText(username==='qa.staff'?/dəqiqədir gözləyir|saatdır gözləyir|gündür cavab yoxdur/:label,{exact:true}).first().waitFor().catch(async e=>{throw Error(JSON.stringify({role:username,cards:await member.locator('[data-payment-order-id]').count(),status:await memberCard.locator('.statusPill').allTextContents()}),{cause:e});});
    if(out)await memberCard.screenshot({path:out+'/actual-'+(username==='qa.staff'?'staff':'seller')+'-waiting-'+width+'.png'});
    await context.close();
   }
   const diagnostic=[];customer.on('response',r=>{const p=new URL(r.url()).pathname;if(/my-orders|order-info-request|\/profil|account-panel|profile-entry|browser-orders/.test(p))diagnostic.push([p,r.status()]);});customer.on('pageerror',e=>diagnostic.push(['pageerror',e.message]));
   await customer.goto(h.base+'/profil?tab=sifarislerim&order='+original.order_code);
   const dst=customer.locator('[data-order-id="'+id+'"]');await dst.getByText('Sizdən cavab gözlənilir',{exact:true}).waitFor().catch(async e=>{throw Error(JSON.stringify({url:new URL(customer.url()).pathname,diagnostic,cards:await customer.locator('[data-order-id]').count(),status:await dst.locator('.browser-order-status').allTextContents(),modules:await customer.evaluate(()=>[!!window.mountBrowserOrders,!!window.mirpanelOrderInfoRequest,!!window.MirpanelPreview,!!window.MirpanelStorefrontView])}),{cause:e});});
   assert.equal(await dst.getAttribute('open'),'');await dst.getByText('Sizin göndərdiyiniz',{exact:true}).waitFor();await dst.locator('dd').filter({hasText:'numune@example.com'}).waitFor();
   assert.equal(await dst.getByText('Sifarişiniz hazırlanır.',{exact:true}).isVisible(),false);
   await dst.getByRole('link',{name:/password-reset/}).waitFor();
   if(out)await dst.screenshot({path:out+'/actual-customer-'+width+'.png'});
   await dst.getByText('Şifrəni yenilə',{exact:true}).click();await dst.locator('input[name=password]').fill('Test-Pass-123@@@');
   const reply=customer.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/info-request'));
   await dst.getByRole('button',{name:'Göndər',exact:true}).click();const result=await reply;assert(result.ok(),JSON.stringify({status:result.status(),error:(await result.json()).error}));await dst.getByText('Şifrəniz göndərildi, əməkdaşlarımız yoxlayır.').waitFor().catch(async e=>{throw Error(JSON.stringify({states:await dst.locator('[data-info-request]').evaluateAll(es=>es.map(x=>[x.dataset.state,x.isConnected])),status:await dst.locator('.browser-order-status').allTextContents(),db:(await h.pool.query('select status from mirpanel_community.order_info_requests where order_id=$1 order by created_at desc limit 1',[id])).rows}),{cause:e});});
   await admin.reload();await card.getByText(/Müştəri şifrəni yenilədi/).first().waitFor();
   const info=await ownerRequest.request.get(h.base+'/api/admin/team/info-requests?ids='+id);assert.equal((await info.json()).requests[id].values.password,'Test-Pass-123@@@');
   if(out)await card.screenshot({path:out+'/actual-admin-card-'+width+'.png'});
   await report('İkinci sınaq · https://accounts.spotify.com/en/password-reset');assert.equal(posts,2);
   await customer.reload();await dst.getByText(/İkinci sınaq/).waitFor();
   const legacyId=h.orders.unlimited,legacyOrder=await rows(h,legacyId);
   await h.pool.query("update public.payment_orders set status='reviewing',completed_at=null,payment_confirmed=true where id=$1",[legacyId]);
   await h.pool.query("update mirpanel_community.order_info_requests set status='resolved' where order_id=$1 and status<>'resolved'",[legacyId]);
   await h.pool.query("insert into mirpanel_community.order_info_requests(id,order_id,reason,note,requested_role,requested_by) values($1,$2,'password','Köhnə formatlı sınaq','owner','owner')",[h.f.id(),legacyId]);
   await customer.goto(h.base+'/profil?tab=sifarislerim&order='+legacyOrder.order_code);
   const legacyCard=customer.locator('[data-order-id="'+legacyId+'"]');await legacyCard.getByText('Köhnə formatlı sınaq',{exact:true}).waitFor();
   await legacyCard.getByText('Şifrəni yenilə',{exact:true}).click();await legacyCard.locator('input[name=password]').fill('Test-Pass-123');await legacyCard.getByRole('button',{name:'Göndər',exact:true}).click();await legacyCard.getByText('Şifrəniz göndərildi, əməkdaşlarımız yoxlayır.').waitFor();
   await customerContext.close();await admin.close();
  }
 }finally{await browser?.close();await h.close();}
});
