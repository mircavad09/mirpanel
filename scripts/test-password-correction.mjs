
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {registerHooks} from 'node:module';
registerHooks({load(url,context,nextLoad){
 const entry=nextLoad(url,context);
 if(!url.endsWith('/community/owner-auth.mjs'))return entry;
 return {...entry,source:String(entry.source).replace(/export const OWNER_EMAIL='[^']+';/,"export const OWNER_EMAIL='owner@example.test';")};
}});
const {supportAdminFixture}=await import('./support-admin-fixture.mjs');
import {createTeamStore} from '../mirpanel-admin/team/team-store.mjs';
import {createTeamV2} from '../mirpanel-admin/team/team-v2.mjs';
import {createCustomerOrderMailer} from '../mirpanel-admin/community/order-delivery.mjs';
import {createOrderMailTransport} from '../mirpanel-admin/community/order-mail-transport.mjs';
import {SPOTIFY_RESET,passwordCorrectionMail,passwordNoticeParts} from '../mirpanel-admin/community/password-correction.mjs';

const netflixReset='https://www.netflix.com/LoginHelp';
const netflixMail=passwordCorrectionMail(
 {order_code:'9001',product_title:'Netflix',email:'numune@example.com',name:'Sintetik Müştəri'},
 'https://mirpanel.com',
 {note:netflixReset}
);
assert.equal(netflixMail.subject,'MirPanel · Sifariş № 9001 — şifrəniz yanlışdır');
for(const body of [netflixMail.htmlBody,netflixMail.textBody]){
 assert(body.includes('Daxil etdiyiniz Netflix şifrəsi yanlışdır.'));
 assert(!body.includes('Daxil etdiyiniz şifrəsi'));
 assert(body.includes(netflixReset));
 assert(!body.includes(SPOTIFY_RESET));
}
assert(netflixMail.htmlBody.includes('href="'+netflixReset+'"'));
console.log('Netflix email PASS');

const fixture=await supportAdminFixture(),{pool,security}=fixture;
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const folder='outputs/password-correction-appearance';
const original='Test-Pass-123',updated='Test-Pass-456',email='numune@example.com';
try{
 await fs.mkdir(folder,{recursive:true});
 await pool.query(`alter table mirpanel_community.customer_order_mail
  add column if not exists topup_id uuid, add column if not exists topup_snapshot jsonb,
  add column if not exists legacy_id uuid`);
 const id=await fixture.order('a',{title:'Spotify Premium (Öz hesabınız)'});
 await pool.query(`update "user" set name='Sintetik Müştəri',email='synthetic-inbox@example.test' where id='a'`);
 await pool.query(`insert into mirpanel_community.customer_order_contacts(order_id,name) values($1,'Sintetik Müştəri')
  on conflict(order_id) do update set name=excluded.name`,[id]);
 await pool.query(`update public.payment_orders set checkout_snapshot=$2 where id=$1`,[id,{productId:'spotify',fields:[{key:'email',type:'email'},{key:'password',type:'password'}],detailsCipher:security.encryptSecret(JSON.stringify({email,password:original}))}]);
 const order=(await pool.query('select * from public.payment_orders where id=$1',[id])).rows[0];
 await createTeamStore(async()=>pool).list();
 const v2=createTeamV2(async()=>pool,{security});
 const input={reason:'password',...(await v2.passwordDefaults(order))};
 const roles=['seller','owner','staff'],actor=role=>({id:null,role,login:'synthetic-'+role});
 const read=path=>fs.readFile(path,'utf8');
 const p=await browser.newPage({viewport:{width:375,height:820},reducedMotion:'reduce'});
 p.setDefaultTimeout(4500);
 const adminShell=role=>`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{background:#15171a;color:white;font:14px system-ui}dialog{background:#23262b;color:white;width:min(88vw,480px)}input,textarea{width:95%}</style><link rel="stylesheet" href="/team-v2.css"><article data-payment-order-id="synthetic-other-order"></article><article data-payment-order-id="${id}"><header class="paymentOrderCardMeta"><span class="statusPill">Hazırlanır</span></header><div class="paymentOrderCardDetails"><section>Məhsul <div><span data-order-field-label>Spotify şifrəniz</span><span data-order-field-value>Test-Pass-123</span></div></section><div class="paymentOrderActions"><button data-order-delivery>Təhvil et</button>${role==='seller'?'<button type=button data-team-problem onclick=\"MirpanelTeamV2.openSellerProblem(&quot;'+id+'&quot;)\">Problem bildir</button>':''}</div></div></article><script>${role==='owner'?'':'window.MirpanelTeam={role:'+JSON.stringify(role)+',csrfToken:"test"}'}</script><script src="/team-i18n.js"></script><script src="/team-v2.js"></script>`;
 let role='seller';
 let customerMode='normal';
 const baseline=Object.fromEntries(['browser-orders.js','order-info-request.js','order-info-request.css'].map(file=>[file,execFileSync('git',['show','d58d4b91:'+file],{encoding:'utf8'})]));
 const orders=[{id,orderCode:order.order_code,product:order.product_title,status:'preparing',paymentConfirmed:true,createdAt:'2026-12-07T00:00:00Z',amount:5.99,currency:'AZN',
  items:[{title:order.product_title,planName:'1 ay',quantity:1,unitCents:599}],deliveries:[]}];
 const lines=[{index:0,fields:[{label:'Spotify Gmail-iniz',value:email},{label:'Spotify şifrəniz',value:original}]}];
 await p.route('https://fixture.test/**',async route=>{
  try{
   const req=route.request(),u=new URL(req.url()),path=u.pathname;
   const reply=(value,status=200)=>route.fulfill({status,json:value});
   if(path==='/admin')return route.fulfill({contentType:'text/html; charset=utf-8',body:adminShell(role)});
   if(path==='/customer')return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/browser-orders.css"><body style="background:#15171a;color:white;font:14px system-ui"><main class="account-panel"><h1>Sifarişlərim</h1><div id="browserOrders"></div></main><p id="browserOrdersError"></p><button id="browserOrdersMore" hidden></button><dialog id="browserReceipt"><button id="browserReceiptClose"></button><div id="browserReceiptContent"></div></dialog><script>window.mirpanelAccountMounting=true;</script><script src="/browser-orders.js"></script><script>mountBrowserOrders({profile:true,api:async(path)=>path.endsWith('/inputs')?{accountId:'fixture',orderId:${JSON.stringify(id)},lines:${JSON.stringify(lines)}}:{accountId:'fixture',orders:${JSON.stringify(orders)}}});</script>`});
   if(['/browser-orders.js','/browser-orders.css','/order-card-presentation.mjs','/top-notifications.js','/checkout-sounds.js'].includes(path))return route.fulfill({contentType:path.endsWith('css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8',body:(customerMode.startsWith('baseline')&&baseline[path.slice(1)])||await read(path.slice(1))});
   if(customerMode.startsWith('baseline')&&baseline[path.slice(1)])return route.fulfill({contentType:path.endsWith('css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8',body:baseline[path.slice(1)]});
   if(/^\/(?:team-v2|team-i18n|order-info-request)\.(?:css|js)$/.test(path))return route.fulfill({contentType:path.endsWith('css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8',body:await read((path.includes('team-')?'mirpanel-admin/public/':'')+path.slice(1))});
   if(path.endsWith('/info-requests'))return reply(path.includes('my-orders')?{requests:customerMode.endsWith('normal')?[]:await v2.customerRequests('a')}:{requests:await v2.states([id])});
   if(path.endsWith('/problem'))return reply(req.method()==='POST'?await v2.report(actor(role),order,req.postDataJSON()):u.searchParams.has('review')?{review:await v2.passwordReview(id)}:await v2.passwordDefaults(order));
   if(path.endsWith('/info-request'))return reply(await v2.customerUpdate('a',id,req.postDataJSON()));
   return reply({csrfToken:'test'});
  }catch(e){return route.fulfill({status:e.status||500,json:{error:e.message}});}
 });
 await p.goto('https://fixture.test/admin');
 await p.locator('[data-team-problem]').click();
 await p.waitForFunction(()=>document.querySelector('dialog textarea')?.value.includes('https://'));
 assert.equal(await p.locator('dialog textarea').inputValue(),input.note);
 assert.match(input.note,new RegExp(SPOTIFY_RESET));
 await p.screenshot({path:folder+'/report.png'});
 await p.locator('dialog[open] form button[type=submit]').click();
 await p.locator('.statusPill').filter({hasText:/Müştəridən geri dönüş gözlənilir|Waiting for customer response/}).waitFor();
 for(const r of roles.slice(1)){role=r;await p.reload();await p.locator('.statusPill').filter({hasText:/Müştəridən geri dönüş gözlənilir|Waiting for customer response/}).waitFor();}
 assert.equal(await p.locator('[data-order-delivery]').isVisible(),false);
 console.log('T1 PASS');
 await assert.rejects(v2.customerUpdate('b',id,{password:updated}),e=>e.status===404);
 assert.equal((await v2.customerRequests('b')).some(x=>x.orderId===id),false);
 assert.equal(passwordNoticeParts('javascript:alert(1)').some(x=>x.href),false);
 const customer=()=>p.goto('https://fixture.test/customer');
 const submitted=p.locator('[data-customer-inputs]:visible');
 const header=p.locator('.browser-order-header');
 const upper=()=>p.locator('.browser-order-header,.browser-order-line-main').evaluateAll(nodes=>nodes.map(node=>({html:node.outerHTML.replace('order-guide-button is-animating','order-guide-button'),styles:[node,...node.querySelectorAll('*')].map(el=>{
  const style=getComputedStyle(el);return [style.color,style.backgroundColor,style.fontSize,style.padding,style.margin,style.display];
 })})));
 customerMode='baseline-normal';await customer();await submitted.waitFor();
 const normal=await submitted.evaluate(node=>node.outerHTML);
 const normalUpper=await upper();
 customerMode='normal';await customer();await submitted.waitFor();
 assert.equal(await submitted.evaluate(node=>node.outerHTML),normal);
 assert.deepEqual(await upper(),normalUpper);
 console.log('Appearance T5 PASS');
 customerMode='baseline-correction';await customer();
 await p.locator('.order-info-password-message').waitFor();
 const pendingUpper=await upper();
 await header.screenshot({path:folder+'/baseline-header-375.png'});
 customerMode='correction';await customer();
 await p.locator('.spotify-correction-warning').waitFor();
 assert.deepEqual(await upper(),pendingUpper);
 assert((await header.screenshot()).equals(await fs.readFile(folder+'/baseline-header-375.png')),'375 px header screenshot differs');
 console.log('Appearance T1 PASS');
 assert.equal(await p.locator('.spotify-correction-warning a').getAttribute('href'),SPOTIFY_RESET);
 assert.equal(await p.locator('.spotify-correction-warning a').getAttribute('target'),'_blank');
 await p.getByText(email,{exact:true}).waitFor();await p.getByText(original,{exact:true}).waitFor();
 assert.equal(await p.getByText(email,{exact:true}).count(),1);
 assert.equal(await p.getByText(original,{exact:true}).count(),1);
 assert.equal(await p.locator('[data-info-request]').count(),0);
 await p.screenshot({path:folder+'/A-375.png'});
 console.log('Appearance T2 PASS');
 console.log('T2 PASS');
 const jobs=()=>pool.query("select event_key,state,attempts from mirpanel_community.customer_order_mail where order_id=$1 and event_key like 'password-correction:%' order by created_at",[id]).then(x=>x.rows);
 const originalRequest=(await v2.states([id]))[id].id;
 const duplicate=await Promise.all([v2.report(actor('seller'),order,{...input,requestId:originalRequest}),v2.report(actor('seller'),order,{...input,requestId:originalRequest})]);
 assert(duplicate.every(x=>x.duplicate));assert.equal((await jobs()).length,1);
 await pool.query("update mirpanel_community.customer_order_mail set next_at=now()+interval '1 day' where event_key not like 'password-correction:%'");
 const sent=[];
 const transport=createOrderMailTransport({ORDER_MAIL_PROVIDER:'resend',ORDER_MAIL_FROM:'orders@mirpanel.com',ORDER_MAIL_RESEND_API_KEY:'synthetic-test'},null,{fetcher:async(url,opt)=>{
  sent.push({key:opt.headers['Idempotency-Key'],body:JSON.parse(opt.body)});
  return sent.length===1?Response.json({name:'rate_limit_exceeded'},{status:429}):Response.json({id:'synthetic-receipt-'+sent.length});
 }});
 const mailer=createCustomerOrderMailer(pool,transport,'https://mirpanel.com',{passwordSecurity:security});
 await mailer.wake();assert.equal((await jobs())[0].state,'queued');assert.equal((await jobs())[0].attempts,1);
 await pool.query("update mirpanel_community.customer_order_mail set next_at=now() where event_key=$1",[(await jobs())[0].event_key]);
 await mailer.wake();assert.equal((await jobs())[0].state,'accepted');
 assert.equal(sent[0].key,sent[1].key);
 const letter=sent[1].body;
 for(const body of [letter.html,letter.text]){
  for(const value of ['Sintetik Müştəri',order.order_code,order.product_title,order.plan_name,email,'🔑 1. Spotify şifrəsini sıfırla','✓ 3. Yeni şifrəni göndər',SPOTIFY_RESET,'https://mirpanel.com/sifarislerim?order='])assert(body.includes(value),value);
  assert(!body.includes(original));
 }
 assert.equal(letter.subject,'MirPanel · Sifariş № '+order.order_code+' — Spotify şifrəniz yanlışdır');
 await fs.writeFile(folder+'/email.html',letter.html);
 const preview=await browser.newPage({viewport:{width:375,height:820}});
 await preview.setContent(letter.html);
 await preview.screenshot({path:folder+'/email-375.png',fullPage:true});await preview.close();
 console.log('Appearance T4 PASS');
 console.log('T3 PASS');
 await p.getByLabel('Yeni Spotify şifrəsi').fill(updated);await p.getByRole('button',{name:'✓ Göndər'}).click();
 const sentBox=p.locator('.spotify-correction-sent');
 for(const reload of [false,true]){
  if(reload)await p.reload();
  await sentBox.waitFor();
  await p.locator('.browser-order-status .order-preparing-icon').waitFor();
  assert.equal((await p.locator('.browser-order-status').innerText()).replace(/\s+/g,' ').trim(),'⏳ Hazırlanır');
  assert.equal(await p.locator('.spotify-correction-password').innerText(),updated);
  assert.equal(await p.locator('.spotify-correction-password').evaluate(x=>getComputedStyle(x).color),'rgb(61, 220, 132)');
  assert.equal(await p.locator('.spotify-correction-form,.spotify-correction-warning').count(),0);
 }
 assert.deepEqual(await upper(),normalUpper);
 await p.screenshot({path:folder+'/B-375.png'});
 console.log('Appearance T3 PASS');
 assert.equal((await v2.customerRequests('a')).find(x=>x.orderId===id).statusLabel,'Hazırlanır');
 assert.deepEqual(await v2.passwordReview(id),{spotify:true,previous:original,current:updated});
 await p.goto('https://fixture.test/admin');
 await p.locator('.teamPasswordReview s').filter({hasText:original}).waitFor();
 assert.equal(await p.locator('.teamPasswordReview strong').innerText(),updated);
 assert.equal(await p.locator('article').first().getAttribute('data-payment-order-id'),'synthetic-other-order');
 assert.equal(await p.locator('.paymentOrderCardMeta .teamInfoBadge.isUpdated').count(),1);
 assert.equal(await p.locator('[data-order-delivery]').isVisible(),true);
 assert.equal(await p.locator('.teamPasswordReview strong').evaluate(x=>getComputedStyle(x).color),'rgb(74, 222, 128)');
 await p.screenshot({path:folder+'/updated.png'});
 await p.locator('[data-team-problem]').click();
 await p.waitForFunction(()=>document.querySelector('dialog textarea')?.value.includes('https://'));
 await p.locator('dialog[open] form button[type=submit]').click();
 await p.locator('.statusPill').filter({hasText:/Müştəridən geri dönüş gözlənilir|Waiting for customer response/}).waitFor();
 assert.equal((await jobs()).length,2);
 await mailer.wake();assert((await jobs()).every(x=>x.state==='accepted'));
 await v2.customerUpdate('a',id,{password:updated});
 assert.equal((await v2.passwordReview(id)).previous,updated);
 await pool.query("update public.payment_orders set completed_at=now() where id=$1",[id]);
 assert.deepEqual(await v2.passwordReview(id),{spotify:true,previous:'••••',current:'••••',masked:true});
 console.log('T4 PASS: previous/current credentials, header badge and server-controlled order, second mail, closed masking');
 console.log('Appearance T6 PASS');
}finally{await browser.close();await fixture.close();}
