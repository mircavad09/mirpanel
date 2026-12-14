
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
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
import {SPOTIFY_RESET,passwordNoticeParts} from '../mirpanel-admin/community/password-correction.mjs';

const fixture=await supportAdminFixture(),{pool,security}=fixture;
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const folder='docs/password-correction-checks';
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
 const p=await browser.newPage({viewport:{width:390,height:820}});
 p.setDefaultTimeout(4500);
 const adminShell=role=>`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{background:#15171a;color:white;font:14px system-ui}dialog{background:#23262b;color:white;width:min(88vw,480px)}input,textarea{width:95%}</style><link rel="stylesheet" href="/team-v2.css"><article data-payment-order-id="synthetic-other-order"></article><article data-payment-order-id="${id}"><header class="paymentOrderCardMeta"><span class="statusPill">Hazırlanır</span></header><div class="paymentOrderCardDetails"><section>Məhsul</section><div class="paymentOrderActions"><button data-order-delivery>Təhvil et</button>${role==='seller'?'<button type=button data-team-problem onclick=\"MirpanelTeamV2.openSellerProblem(&quot;'+id+'&quot;)\">Problem bildir</button>':''}</div></div></article><script>${role==='owner'?'':'window.MirpanelTeam={role:'+JSON.stringify(role)+',csrfToken:"test"}'}</script><script src="/team-i18n.js"></script><script src="/team-v2.js"></script>`;
 let role='seller';
 await p.route('https://fixture.test/**',async route=>{
  try{
   const req=route.request(),u=new URL(req.url()),path=u.pathname;
   const reply=(value,status=200)=>route.fulfill({status,json:value});
   if(path==='/admin')return route.fulfill({contentType:'text/html; charset=utf-8',body:adminShell(role)});
   if(path==='/customer')return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{background:#15171a;color:white;font:14px system-ui}</style><article data-order-id="${id}"><span class="browser-order-status"></span></article><script src="/order-info-request.js"></script>`});
   if(/^\/(?:team-v2|team-i18n|order-info-request)\.(?:css|js)$/.test(path))return route.fulfill({contentType:path.endsWith('css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8',body:await read((path.includes('team-')?'mirpanel-admin/public/':'')+path.slice(1))});
   if(path.endsWith('/info-requests'))return reply(path.includes('my-orders')?{requests:await v2.customerRequests('a')}:{requests:await v2.states([id])});
   if(path.endsWith('/problem'))return reply(req.method()==='POST'?await v2.report(actor(role),order,req.postDataJSON()):u.searchParams.has('review')?{review:await v2.passwordReview(id)}:await v2.passwordDefaults(order));
   if(path.endsWith('/info-request'))return reply(await v2.customerUpdate('a',id,req.postDataJSON()));
   return reply({csrfToken:'test'});
  }catch(e){return route.fulfill({status:e.status||500,json:{error:e.message}});}
 });
 await p.goto('https://fixture.test/admin');
 await p.getByRole('button',{name:'Problem bildir',exact:true}).click();
 await p.waitForFunction(()=>document.querySelector('dialog textarea')?.value.includes('https://'));
 assert.equal(await p.locator('dialog textarea').inputValue(),input.note);
 assert.match(input.note,new RegExp(SPOTIFY_RESET));
 await p.screenshot({path:folder+'/report.png'});
 await p.getByRole('button',{name:'Bildir',exact:true}).click();
 await p.locator('.statusPill').filter({hasText:'Müştəri gözlənilir'}).waitFor();
 for(const r of roles.slice(1)){role=r;await p.reload();await p.locator('.statusPill').filter({hasText:'Müştəri gözlənilir'}).waitFor();}
 console.log('T1 PASS');
 await assert.rejects(v2.customerUpdate('b',id,{password:updated}),e=>e.status===404);
 assert.equal((await v2.customerRequests('b')).some(x=>x.orderId===id),false);
 assert.equal(passwordNoticeParts('javascript:alert(1)').some(x=>x.href),false);
 await p.goto('https://fixture.test/customer');
 assert.equal(await p.locator('.order-info-password-message a').getAttribute('href'),SPOTIFY_RESET);
 assert.equal(await p.locator('.order-info-password-message a').getAttribute('target'),'_blank');
 await p.getByText(email,{exact:true}).waitFor();await p.getByText(original,{exact:true}).waitFor();
 await p.screenshot({path:folder+'/customer.png'});
 console.log('T2 PASS');
 const jobs=()=>pool.query("select event_key,state,attempts from mirpanel_community.customer_order_mail where order_id=$1 and event_key like 'password-correction:%' order by created_at",[id]).then(x=>x.rows);
 const duplicate=await Promise.all([v2.report(actor('seller'),order,input),v2.report(actor('staff'),order,input)]);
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
 for(const [index,value] of ['Sintetik Müştəri',order.order_code,order.product_title,email,'#fff4bf','Yeni şifrəni göndər →'].entries())assert(letter.html.includes(value),'Expected template field '+index);
 assert(!JSON.stringify(letter).includes(original));assert(!JSON.stringify(letter).includes(updated));
 await fs.writeFile(folder+'/email.html',letter.html);
 console.log('T3 PASS');
 await p.getByLabel('Yeni Spotify şifrəniz').fill(updated);await p.getByRole('button',{name:'✓ Göndər'}).click();
 await p.getByText('Şifrəniz göndərildi, əməkdaşlarımız yoxlayır.').waitFor();
 assert.equal((await v2.customerRequests('a')).find(x=>x.orderId===id).statusLabel,'Hazırlanır');
 assert.deepEqual(await v2.passwordReview(id),{spotify:true,previous:original,current:updated});
 await p.goto('https://fixture.test/admin');
 await p.locator('.teamPasswordReview s').filter({hasText:original}).waitFor();
 assert.equal(await p.locator('.teamPasswordReview strong').innerText(),updated);
 assert.equal(await p.locator('article').first().getAttribute('data-payment-order-id'),id);
 assert.equal(await p.locator('.teamPasswordReview strong').evaluate(x=>getComputedStyle(x).color),'rgb(74, 222, 128)');
 await p.screenshot({path:folder+'/updated.png'});
 await p.getByRole('button',{name:'⚠ Yenə problem'}).click();
 await p.waitForFunction(()=>document.querySelector('dialog textarea')?.value.includes('https://'));
 await p.getByRole('button',{name:'Bildir',exact:true}).click();
 await p.locator('.statusPill').filter({hasText:'Müştəri gözlənilir'}).waitFor();
 assert.equal((await jobs()).length,2);
 await mailer.wake();assert((await jobs()).every(x=>x.state==='accepted'));
 await v2.customerUpdate('a',id,{password:'Test-Pass-789'});
 assert.equal((await v2.passwordReview(id)).previous,updated);
 await pool.query("update public.payment_orders set completed_at=now() where id=$1",[id]);
 assert.deepEqual(await v2.passwordReview(id),{spotify:true,previous:'••••',current:'••••',masked:true});
 console.log('T4 PASS: previous/current credentials, updated card priority, second mail, closed masking');
}finally{await browser.close();await fixture.close();}
