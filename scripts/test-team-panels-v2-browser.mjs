// Team panels v2 on the real server.mjs (throwaway database, synthetic data only).
// (1) no bot editor for team, config API 403      (2) worker name + photo reach the customer, never login/Gmail
// (3) avatar upload, >2MB / wrong MIME rejected    (4) template click -> box -> send; owner template CRUD
// (5) EN: no untranslated keys, choice remembered  (6) seller: no payment method / share; owner keeps share
// (7) Təhvil dialog filled with e-mail / password  (8) Problem bildir -> Məlumat gözlənilir, no money change,
//     customer notice -> customer sends new password -> Təsdiq gözlənilir; seller cancel API 403
// (9) "QA.Staff" signs in as qa.staff              (10) everything above runs before the owner ever signs in
// (11) sign-in retries on 503                      + screenshots per role AZ/EN, 375px and desktop; no console errors
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {startTeamShell} from './team-shell-harness.mjs';
import {supportCustomer} from '../mirpanel-admin/community/private-support.mjs';

const h=await startTeamShell();const {base,pool}=h;
const shots=new URL('../outputs/team-panels-v2/',import.meta.url);fs.mkdirSync(shots,{recursive:true});
const shot=name=>new URL(name+'.png',shots).pathname.slice(1);
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
let checks=0;const ok=(c,m)=>{assert.ok(c,m);checks++;};
const allErrors=[];
async function open(viewport={width:1366,height:860}){
 const ctx=await browser.newContext({viewport}),page=await ctx.newPage(),errors=[];
 page.on('pageerror',e=>errors.push('pageerror: '+e.message));page.on('console',m=>{if(m.type()==='error'&&!/status of (403|401|503|413|415)/.test(m.text()))errors.push(m.text());});
 page.on('response',r=>{if(r.status()>=404&&r.status()!==403)errors.push(r.status()+' '+new URL(r.url()).pathname+' @'+new URL(page.url()).pathname);});
 allErrors.push(errors);return {ctx,page,errors};
}
async function teamLogin(page,login,password){
 await page.goto(base+'/team/login');await page.fill('#username',login);await page.fill('#password',password);await page.click('#loginBtn');
 await page.waitForURL(u=>new URL(u).pathname==='/team',{timeout:20000});await page.locator('.nav .navBtn').first().waitFor({state:'attached',timeout:20000});await page.waitForTimeout(800);
}
const csrfOf=async page=>(await (await page.request.get(base+'/api/team/me')).json()).csrfToken;
const post=async(page,path,data,extra={})=>page.request.post(base+path,{data,headers:{Origin:base,'X-CSRF-Token':await csrfOf(page),...extra}});
// The list may re-render right after it loads: click until the card stays open.
async function expand(card){for(let i=0;i<10;i++){if(await card.locator('[data-order-toggle]').getAttribute('aria-expanded')!=='true')await card.locator('[data-order-toggle]').click();await card.page().waitForTimeout(400);if(await card.locator('[data-order-toggle]').getAttribute('aria-expanded')==='true'&&await card.locator('.paymentOrderCardDetails').isVisible())return;}throw Error('card did not open');}
const AZ_LETTERS=/[əğıöşüçƏĞİÖŞÜÇ]/;
const owners=async()=>(await pool.query("select count(*)::int n from mirpanel_community.team_audit_log where actor_role='owner'")).rows[0].n;
// 1×1 PNG (synthetic).
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==','base64');
try{
 const ownerAuditBefore=await owners();
 // Approved card orders are paid: put them in the delivery queue (throwaway database).
 for(let i=0;;i++){try{await pool.query('update public.payment_orders set payment_confirmed=true where id=any($1)',[Object.values(h.orders)]);break;}catch(e){if(e.code!=='40P01'||i>4)throw e;await new Promise(r=>setTimeout(r,500));}}
 await supportCustomer(pool,{userId:'a'},'product-request',{clientId:crypto.randomUUID(),productName:'Sintetik sual',note:'Sintetik qeyd'});

 // (11) sign-in page retries 503 with "Server oyanır…", (9) case-insensitive login.
 const s=await open();
 let fails=2;await s.page.route('**/api/team/login',route=>{if(fails-->0)return route.fulfill({status:503,contentType:'application/json',body:'{"error":"synthetic"}'});return route.continue();});
 await s.page.goto(base+'/team/login');
 ok((await s.page.title()).includes('Komanda girişi')&&(await s.page.locator('h1').textContent()).includes('MirPanel · Komanda girişi'),'(4.1) team sign-in page title');
 await s.page.fill('#username','QA.Staff');await s.page.fill('#password','Synthetic-staff-1');await s.page.click('#loginBtn');
 await s.page.locator('#loginWake:not([hidden])').waitFor({timeout:5000});ok((await s.page.locator('#loginWake').textContent()).includes('Server oyanır'),'(11) "Server oyanır…" shown during 503');
 await s.page.waitForURL(u=>new URL(u).pathname==='/team',{timeout:60000});await s.page.locator('.nav .navBtn').first().waitFor({state:'attached',timeout:20000});
 ok(fails<0,'(11) login retried after two 503 answers');ok(true,'(9) "QA.Staff" signed in');
 const apiCase=await s.page.request.post(base+'/api/team/login',{data:{login:'QA.STAFF',password:'Synthetic-staff-1'},headers:{Origin:base}});ok(apiCase.status()===200,'(9) API accepts "QA.STAFF"');
 ok((await s.page.locator('.sidebarBrand span').first().textContent()).includes('Komanda paneli · İşçi'),'(4.2) header: Komanda paneli · İşçi');
 await s.page.unroute('**/api/team/login');

 // (1) bot answers editor: not rendered, API 403.
 await s.page.locator('.nav .navBtn',{hasText:'Canlı dəstək'}).click();await s.page.waitForTimeout(1500);
 ok(await s.page.getByText('Bot cavablarını redaktə et').count()===0,'(1) bot editor not rendered for staff');
 const cfg=await post(s.page,'/api/admin/community/support/config',{topics:[],version:1});ok(cfg.status()===403,'(1) support config POST 403 for staff: '+cfg.status());

 // (3) profile: name (Azerbaijani letters), avatar MIME / size checks.
 await s.page.locator('.teamSettingsButton').click();await s.page.locator('.teamSettingsForm').waitFor();
 await s.page.fill('.teamSettingsForm [name=firstName]','Şəbnəm');await s.page.fill('.teamSettingsForm [name=lastName]','Əliyeva');
 await s.page.screenshot({path:shot('staff-settings-az')});
 await s.page.locator('.teamSettingsForm [type=submit]').click();await s.page.locator('.teamSettingsForm').waitFor({state:'detached',timeout:10000});
 const prof=await (await s.page.request.get(base+'/api/team/profile')).json();ok(prof.displayName==='Şəbnəm Əliyeva','(1.4) display name saved (Unicode) '+JSON.stringify(prof));
 const bad=await post(s.page,'/api/team/profile',{firstName:'A',lastName:'1x'});ok(bad.status()===400,'(1.4) invalid name rejected');
 const big=await s.page.request.post(base+'/api/team/avatar',{data:Buffer.concat([PNG,Buffer.alloc(2*1024*1024+10)]),headers:{Origin:base,'X-CSRF-Token':await csrfOf(s.page),'Content-Type':'application/octet-stream'}});ok(big.status()===413,'(3) >2MB rejected: '+big.status());
 const txt=await s.page.request.post(base+'/api/team/avatar',{data:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),headers:{Origin:base,'X-CSRF-Token':await csrfOf(s.page),'Content-Type':'image/png'}});ok(txt.status()===415,'(3) wrong MIME (SVG sent as image/png) rejected: '+txt.status());
 const good=await s.page.request.post(base+'/api/team/avatar',{data:PNG,headers:{Origin:base,'X-CSRF-Token':await csrfOf(s.page),'Content-Type':'application/octet-stream'}});const goodJson=await good.json();
 ok(good.status()===200&&goodJson.hasAvatar,'(3) PNG avatar accepted: '+good.status()+' '+JSON.stringify(goodJson).slice(0,120));
 const me=await (await s.page.request.get(base+'/api/team/me')).json();
 const stored=(await pool.query('select octet_length(avatar) n,substring(avatar from 1 for 4) head,substring(avatar from 9 for 4) kind from mirpanel_community.team_profiles p join mirpanel_community.team_accounts a on a.id=p.account_id where a.login=$1',[me.login])).rows[0];
 ok(stored.kind.toString('latin1')==='WEBP','(3) server re-encoded the avatar to webp');

 // (4) template click -> text box (editable) -> Enter sends.
 await s.page.reload();await s.page.locator('.nav .navBtn').first().waitFor({state:'attached',timeout:20000});
 await s.page.locator('.nav .navBtn',{hasText:'Canlı dəstək'}).click();await s.page.waitForTimeout(1200);
 await s.page.getByText('Sintetik sual').first().click({timeout:15000});await s.page.locator('#liveSupportView .sc-templates-button').click({timeout:10000});await s.page.locator('.sc-template-sheet:not([hidden]) .sc-template').first().waitFor({timeout:10000});
 const tpl='Salam, buyurun, sizə necə kömək edə bilərəm?';
 await s.page.locator('.sc-template-sheet .sc-template',{hasText:'Salam, buyurun'}).click();
 const box=s.page.locator('#liveSupportView .ps-detail form textarea');ok(await box.inputValue()===tpl,'(4) template text placed in the box');
 await box.press('End');await box.type(' 🙂');await box.press('Enter');await s.page.waitForTimeout(1500);
 const sentRow=(await pool.query("select id::text from mirpanel_community.support_messages where body=$1 and sender='staff'",[tpl+' 🙂'])).rows[0];ok(!!sentRow,'(4) edited template sent with Enter');
 await s.page.screenshot({path:shot('staff-support-az')});

 // (2) customer transcript: display name + photo, never login or Gmail.
 const transcript=await supportCustomer(pool,{userId:'a'},'session',{},{});
 const msg=transcript.messages.find(m=>m.body===tpl+' 🙂');
 ok(msg&&msg.name==='Şəbnəm Əliyeva','(2) customer sees worker display name: '+msg?.name);
 ok(/^\/api\/team\/avatar\/[0-9a-f-]{36}\?v=\d+$/.test(msg?.avatarUrl||''),'(2) customer gets worker photo URL');
 const raw=JSON.stringify(transcript);ok(!raw.includes('qa.staff')&&!/gmail/i.test(raw),'(2) no login / Gmail in customer data');
 ok(transcript.thread.operatorName==='Şəbnəm Əliyeva','(2) operator name is the worker');

 // (5) EN: switch, everything translated, choice remembered.
 await s.page.locator('.teamLangSwitch [data-lang=en]').click();await s.page.waitForLoadState('load');await s.page.locator('.nav .navBtn').first().waitFor({state:'attached',timeout:20000});await s.page.waitForTimeout(1200);
 const navEn=await s.page.locator('.nav .navBtn').evaluateAll(l=>l.map(x=>x.textContent.trim()));
 ok(['Users','Live support','Orders','Balance requests'].every(x=>navEn.includes(x)),'(5) EN menu: '+navEn);
 ok((await s.page.locator('.sidebarBrand span').first().textContent()).includes('Team panel · Staff'),'(5) EN header');
 const parity=await s.page.evaluate(()=>{const d=window.MirpanelTeamI18n.dict;const az=Object.keys(d.az),en=Object.keys(d.en);return {missing:az.filter(k=>!d.en[k]?.trim()),extra:en.filter(k=>!(k in d.az)),count:az.length};});
 ok(!parity.missing.length&&!parity.extra.length&&parity.count>40,'(5) dictionary az/en complete: '+JSON.stringify(parity));
 const untranslated=async page=>page.evaluate(re=>{const rx=new RegExp(re);const out=[];
  for(const n of document.querySelectorAll('.nav .navBtn,.sidebarBrand,.topbar button,.teamControls,h1,h2,h3,label,th,summary,.emptyState,button:not([data-team-no-translate] button),[placeholder]')){if(!n.offsetParent||!n.getClientRects().length)continue;if(n.closest('[data-team-no-translate],.ps-log,.sc-bubble,.ps-queue,.teamTemplates,.paymentOrderCustomer'))continue;const c=n.cloneNode(true);c.querySelectorAll?.('select,option').forEach(x=>x.remove());const t=(n.getAttribute('placeholder')||c.textContent||'').trim();if(t&&rx.test(t))out.push(t.slice(0,60));}
  return [...new Set(out)];},AZ_LETTERS.source);
 for(const view of ['Users','Orders','Balance requests','Live support']){await s.page.locator('.nav .navBtn',{hasText:view}).click();await s.page.waitForTimeout(1500);const left=await untranslated(s.page);if(process.env.HARVEST){console.log('HARVEST',JSON.stringify(left));continue;}ok(left.length===0,'(5) EN '+view+' has untranslated UI: '+JSON.stringify(left));}
 await s.page.screenshot({path:shot('staff-en-desktop')});
 await s.page.setViewportSize({width:375,height:812});await s.page.waitForTimeout(600);await s.page.screenshot({path:shot('staff-en-375')});
 const lang=(await pool.query("select p.lang from mirpanel_community.team_profiles p join mirpanel_community.team_accounts a on a.id=p.account_id where a.login='qa.staff'")).rows[0]?.lang;ok(lang==='en','(5) language saved on the account');
 await s.ctx.close();
 const s2=await open({width:375,height:812});await teamLogin(s2.page,'qa.staff','Synthetic-staff-1');
 ok((await s2.page.locator('.nav .navBtn').evaluateAll(l=>l.map(x=>x.textContent.trim()))).includes('Orders'),'(5) next sign-in opens in EN');
 await s2.page.locator('.mv2Gear').waitFor({timeout:10000});await s2.page.locator('.mv2Gear').click();await s2.page.locator('.teamLangSwitch [data-lang=az]').click();await s2.page.waitForLoadState('load');await s2.page.locator('.nav .navBtn').first().waitFor({state:'attached',timeout:20000});await s2.page.waitForTimeout(800);
 await s2.page.screenshot({path:shot('staff-az-375')});await s2.page.setViewportSize({width:1366,height:860});await s2.page.waitForTimeout(500);await s2.page.screenshot({path:shot('staff-az-desktop')});
 await s2.ctx.close();

 // (6)(7)(8) seller A on its own order.
 const order=h.orders.ordinary;
 const walletBefore=(await pool.query("select coalesce((select cents from mirpanel_community.wallet_accounts where user_id='a'),0)::text c")).rows[0].c;
 const statusBefore=(await pool.query('select status from public.payment_orders where id=$1',[order])).rows[0].status;
 const a=await open();await teamLogin(a.page,'qa.seller.a','Synthetic-seller-1');
 ok((await a.page.locator('.sidebarBrand span').first().textContent()).includes('Komanda paneli · Satıcı'),'(4.2) header: Komanda paneli · Satıcı');
 await a.page.locator('.nav .navBtn',{hasText:'Sifarişlər'}).click();
 const list=await (await a.page.request.get(base+'/api/admin/payment-orders?tab=pending&pendingStage=delivery')).json();
 const mine=list.orders.find(o=>o.id===order);ok(!!mine,'seller sees own order: '+JSON.stringify(list).slice(0,300));
 for(const k of ['paymentSource','paymentMethodLabel','externalPayment','paymentConfirmedAtBaku'])ok(!(k in mine),'(6) seller list has no '+k);
 const one=await (await a.page.request.get(base+'/api/admin/payment-orders/'+order)).json();const oneRaw=JSON.stringify(one);
 ok(!/paymentMethodLabel|paymentSource|externalPayment|Elektron ödəniş|MirPanel-də ödəniş/.test(oneRaw),'(6) seller detail has no payment method / electronic payment');
 ok(/Ad|Sintetik/.test(mine.customerName||'')||!!mine.customerNumber,'(3.3) seller sees customer name / number');
 const share=await a.page.request.get(base+'/api/admin/payment-orders/'+order+'/status-share');ok(share.status()===403,'(6) seller status-share API 403: '+share.status());
 await a.page.locator('[data-payment-order-id="'+order+'"]').waitFor({timeout:20000});
 const card=a.page.locator('[data-payment-order-id="'+order+'"]');
 await expand(card);
 ok(await card.locator('[data-order-status-share]').count()===0,'(6) no "Status üçün paylaş" for seller');
 ok(!(await card.innerText()).includes('Ödəniş üsulu'),'(6) no payment method row for seller');
 const cardText=await card.innerText();ok(!!mine.customerName&&cardText.includes(mine.customerName+' · #'+mine.customerNumber),'(3.3) customer "Ad Soyad · #ID" on the card: '+cardText.slice(0,300));
 // seller cannot cancel (refund) orders.
 const cancel=await post(a.page,'/api/admin/payment-orders/'+order+'/cancel-fulfillment',{});ok(cancel.status()===403,'(8) seller cancel API 403: '+cancel.status());
 const reject=await post(a.page,'/api/admin/payment-orders/'+order+'/reject',{reason:'x'});ok(reject.status()===403,'(8) seller reject API 403: '+reject.status());
 // (8) Problem bildir.
 await card.locator('[data-team-problem]').waitFor({timeout:10000});await card.locator('[data-team-problem]').click();
 await a.page.locator('.teamProblemForm select').selectOption('password');await a.page.screenshot({path:shot('seller-problem-az')});
 await a.page.locator('.teamProblemForm [type=submit]').click();
 // (10) success toast, main status "Məlumat gözlənilir", Təhvil et locked.
 await a.page.locator('.teamToast.is-ok').waitFor({timeout:10000});ok((await a.page.locator('.teamToast.is-ok').first().textContent()).includes('Müştəriyə bildiriş göndərildi'),'(10) green toast "Müştəriyə bildiriş göndərildi"');
 await a.page.waitForTimeout(800);
 ok((await card.locator('.paymentOrderCardMeta .statusPill').textContent()).trim()==='Məlumat gözlənilir','(10) main status "Məlumat gözlənilir"');
 ok(await card.locator('[data-order-delivery]').first().isDisabled(),'(10) Təhvil et disabled while waiting');
 await card.locator('.teamInfoBadge').waitFor({timeout:10000});ok((await card.locator('.teamInfoBadge').textContent()).includes('Məlumat gözlənilir'),'(8) status "Məlumat gözlənilir" on the card');
 const walletAfter=(await pool.query("select coalesce((select cents from mirpanel_community.wallet_accounts where user_id='a'),0)::text c")).rows[0].c;
 const statusAfter=(await pool.query('select status from public.payment_orders where id=$1',[order])).rows[0].status;
 ok(walletAfter===walletBefore&&statusAfter===statusBefore,'(8) no money / order status change: '+walletBefore+'→'+walletAfter+' '+statusBefore+'→'+statusAfter);
 const notice=(await pool.query("select m.body from mirpanel_community.support_messages m join mirpanel_community.support_threads t on t.id=m.thread_id where t.user_id='a' and m.sender='bot' order by m.seq desc limit 1")).rows[0]?.body||'';
 ok(notice.includes('şifrəsi yanlışdır')&&notice.includes('sifarislerim?order='),'(8) customer live-support notice with order link');
 // (11) four steps + Spotify reset link (owner default for "spotify" titles) + "Sifarişlərimə keç".
 const steps=['1) ','2) ','3) ','4) '].every(x=>notice.includes(x));
 await pool.query("update public.payment_orders set product_title='Spotify Premium (sintetik)' where id=$1",[order]);
 const req2=await (await fetch(base+'/api/payments/my-orders/info-requests',{headers:{Cookie:(globalThis.__cookie||'')}})).json().catch(()=>({}));void req2;
 ok(steps&&notice.includes('Sifarişlərimə keç →')&&notice.includes('Sifarişiniz ləğv olunmayıb'),'(11) notice has 4 steps + order button: '+notice.slice(0,120));
 const resetUrl=(await pool.query("select url from mirpanel_community.product_reset_links where product_match='spotify'")).rows[0]?.url;ok(resetUrl==='https://www.spotify.com/password-reset/','(11) Spotify reset link seeded');
 // (12) repeat report: no second notice.
 const noticeCount=async()=>(await pool.query("select count(*)::int n from mirpanel_community.support_messages m join mirpanel_community.support_threads t on t.id=m.thread_id where t.user_id='a' and m.sender='bot'")).rows[0].n;
 const before12=await noticeCount();const again=await post(a.page,'/api/team/orders/'+order+'/problem',{reason:'password'});const againBody=await again.json();
 ok(again.status()===200&&againBody.duplicate===true&&await noticeCount()===before12,'(12) repeat click creates no second notice');
 const bell=(await pool.query("select count(*)::int n from mirpanel_community.order_info_requests where order_id=$1 and status='waiting_customer'",[order])).rows[0].n;ok(bell===1,'(12) one open request');
 // Customer sends the new password through the public endpoint (signed synthetic session).
 const token=crypto.randomBytes(16).toString('hex');await pool.query('insert into session(id,"userId",token,"expiresAt","createdAt","updatedAt") values($1,$2,$3,clock_timestamp()+interval \'1 day\',clock_timestamp(),clock_timestamp())',[crypto.randomUUID(),'a',token]);
 const cookie='mirpanel_owner.session_token='+encodeURIComponent(token+'.'+crypto.createHmac('sha256',h.authSecret).update(token).digest('base64'));
 const guest=await fetch(base+'/api/payments/my-orders/info-requests');ok(guest.status===401,'(8) customer endpoint needs a session');
 const reqs=await (await fetch(base+'/api/payments/my-orders/info-requests',{headers:{Cookie:cookie}})).json();
 const open1=(reqs.requests||[]).find(r=>r.orderId===order);ok(open1&&open1.statusLabel==='Məlumat gözlənilir'&&open1.fields.includes('password')&&open1.message.includes('https://www.spotify.com/password-reset/'),'(8) customer sees the request: '+JSON.stringify(reqs).slice(0,200));
 const newPass='Synthetic-New-'+crypto.randomBytes(3).toString('hex');
 const upd=await fetch(base+'/api/payments/my-orders/'+order+'/info-request',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({password:newPass})});
 ok(upd.status===200&&(await upd.json()).statusLabel==='Təsdiq gözlənilir','(8) customer update -> "Təsdiq gözlənilir"');
 const auditRows=(await pool.query("select action from mirpanel_community.team_audit_log where target=$1 order by id",[order])).rows.map(r=>r.action);
 ok(auditRows.includes('order.problem')&&auditRows.includes('order.customer-update'),'(8) team_audit_log: '+auditRows);
 // Back in the seller queue with the badge; Təhvil dialog filled with the new password (7).
 await a.page.reload();await a.page.locator('.nav .navBtn').first().waitFor({state:'attached',timeout:20000});await a.page.locator('.nav .navBtn',{hasText:'Sifarişlər'}).click();
 await card.waitFor({timeout:20000});await card.locator('.teamInfoBadge.isUpdated').waitFor({timeout:10000});
 ok((await card.locator('.teamInfoBadge').textContent()).includes('Müştəri məlumatı yenilədi'),'(8) "Müştəri məlumatı yenilədi" badge in seller queue');
 await a.page.waitForTimeout(600);ok((await card.locator('.paymentOrderCardMeta .statusPill').textContent()).trim()==='Təsdiq gözlənilir','(13) status "Təsdiq gözlənilir"');
 ok(!(await card.locator('[data-order-delivery]').first().isDisabled()),'(13) Təhvil et enabled again');
 const w14=(await pool.query("select coalesce((select cents from mirpanel_community.wallet_accounts where user_id='a'),0)::text c")).rows[0].c;ok(w14===walletBefore,'(14) wallet unchanged after customer update');
 await expand(card);await a.page.waitForTimeout(400);
 await card.locator('[data-order-delivery]').click();const pass=a.page.locator('dialog[open] [name=password]');await pass.waitFor({timeout:15000});
 await a.page.waitForFunction(v=>document.querySelector('dialog[open] [name=password]')?.value===v,newPass,{timeout:8000}).catch(()=>{});
 ok(await pass.inputValue()===newPass,'(7) Təhvil dialog filled with the customer password');
 await a.page.screenshot({path:shot('seller-delivery-az')});await a.page.keyboard.press('Escape');
 await a.page.screenshot({path:shot('seller-az-desktop')});await a.page.setViewportSize({width:375,height:812});await a.page.waitForTimeout(600);await a.page.screenshot({path:shot('seller-az-375')});
 await a.page.setViewportSize({width:1366,height:860});await a.page.locator('.teamLangSwitch [data-lang=en]').click();await a.page.waitForLoadState('load');await a.page.locator('.nav .navBtn').first().waitFor({state:'attached',timeout:20000});await a.page.waitForTimeout(1200);
 for(const view of ['Orders','Ready account stock']){await a.page.locator('.nav .navBtn',{hasText:view}).click();await a.page.waitForTimeout(1500);const left=await untranslated(a.page);if(process.env.HARVEST){console.log('HARVEST',JSON.stringify(left));continue;}ok(left.length===0,'(5) seller EN '+view+' untranslated: '+JSON.stringify(left));}
 await a.page.locator('.nav .navBtn',{hasText:'Orders'}).click();await a.page.waitForTimeout(1200);
 await a.page.screenshot({path:shot('seller-en-desktop')});await a.page.setViewportSize({width:375,height:812});await a.page.waitForTimeout(600);await a.page.screenshot({path:shot('seller-en-375')});
 // Seller B cannot report on seller A's order.
 await a.ctx.close();
 const b=await open();await teamLogin(b.page,'qa.seller.b','Synthetic-seller-2');
 const foreign=await post(b.page,'/api/team/orders/'+order+'/problem',{reason:'password'});ok(foreign.status()===403,'(8) other seller cannot report: '+foreign.status());
 await b.ctx.close();

 // (10) all of the above without any owner sign-in.
 ok((await owners())===ownerAuditBefore,'(10) owner never acted before team work');

 // Owner: share button kept, template CRUD, problem button available.
 const o=await open();
 await o.page.goto(base+'/');await o.page.fill('#username',h.ownerLogin.username);await o.page.fill('#password',h.ownerLogin.password);await o.page.click('#loginBtn');
 await o.page.locator('.nav .navBtn[data-view="dashboard"]').waitFor({timeout:20000});
 const oc=async()=>(await (await o.page.request.get(base+'/api/session')).json()).csrfToken;
 const created=await o.page.request.post(base+'/api/team/templates',{data:{az:'Sintetik şablon',en:'Synthetic template'},headers:{Origin:base,'X-CSRF-Token':await oc()}});ok(created.status()===201,'(4) owner creates template: '+created.status());
 const tid=(await created.json()).id;
 const edited=await o.page.request.fetch(base+'/api/team/templates/'+tid,{method:'PATCH',data:{az:'Sintetik şablon 2',en:'Synthetic template 2'},headers:{Origin:base,'X-CSRF-Token':await oc()}});ok(edited.status()===200,'(4) owner edits template');
 ok((await (await o.page.request.get(base+'/api/team/templates')).json()).templates.some(x=>x.az==='Sintetik şablon 2'),'(4) edited template listed');
 const removed=await o.page.request.fetch(base+'/api/team/templates/'+tid,{method:'DELETE',headers:{Origin:base,'X-CSRF-Token':await oc()}});ok(removed.status()===200,'(4) owner deletes template');
 const qq=await o.page.request.post(base+'/api/team/quick-questions',{data:{az:'Sintetik sual?',en:'Synthetic question?'},headers:{Origin:base,'X-CSRF-Token':await oc()}});ok(qq.status()===201,'(1.5) owner adds quick question');
 const pub=await (await fetch(base+'/api/payments/support/quick-questions')).json();ok(pub.questions.length>=5&&pub.questions.some(x=>x.kind==='operator'&&x.az==='Operatorla danış'),'(1.5) widget quick questions incl. operator');
 const staffTpl=await (await fetch(base+'/api/team/templates')).status;ok(staffTpl===401,'templates need a session');
 await o.page.locator('.nav .navBtn',{hasText:'Sifarişlər'}).first().click();await o.page.waitForTimeout(2500);
 const ocard=o.page.locator('[data-payment-order-id="'+h.orders.unlimited+'"]');await ocard.waitFor({timeout:20000});
 await expand(ocard);await o.page.waitForTimeout(500);
 ok(await ocard.locator('[data-order-status-share]').count()===1,'(6) owner keeps "Status üçün paylaş"');
 ok(await ocard.locator('[data-team-problem]').count()===1,'(3.5) owner has Problem bildir');
 await o.page.screenshot({path:shot('owner-az-desktop')});await o.page.setViewportSize({width:375,height:812});await o.page.waitForTimeout(500);await o.page.screenshot({path:shot('owner-az-375')});
 await o.page.goto(base+'/');await o.page.waitForTimeout(300);
 await o.page.goto(base+'/login.html').catch(()=>{});
 await o.ctx.close();
 const lp=await open({width:375,height:812});await lp.page.goto(base+'/');ok(await lp.page.locator('a[href="/team/login"]').count()===1,'(4.1) owner sign-in links to team sign-in');
 await lp.page.screenshot({path:shot('owner-login-375')});
 await lp.page.goto(base+'/team/login');await lp.page.screenshot({path:shot('team-login-az-375')});await lp.page.locator('.teamLangSwitch [data-lang=en]').click();
 ok((await lp.page.locator('h1').textContent()).includes('Team sign-in'),'(5) EN sign-in page');await lp.page.screenshot({path:shot('team-login-en-375')});
 await lp.ctx.close();

 // Same harness gaps as test-team-admin-shell-browser (no state / push backend in the throwaway server) and the deliberate 503s.
 const harnessGaps=/^(404 \/panel-services-admin\.html|50[02] \/api\/admin\/(state|push|history)|503 \/api\/team\/login) @/;
 const errs=allErrors.flat().filter(e=>!e.startsWith('Failed to load resource')&&!harnessGaps.test(e));ok(errs.length===0,'no console errors: '+JSON.stringify(errs.slice(0,5)));
 console.log(`PASS: team panels v2 (${checks} checks)`);
}finally{await browser.close();await h.close();}
