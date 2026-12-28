// PF-1: old links and changing the account.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {openProfile,addCustomer,addOrder,addTopup,signedIn,bakuDay,day} from './pf1-site.mjs';
import {extractAdminState} from '../../mirpanel-admin/core.mjs';
import {shortCustomerRedirects} from '../../mirpanel-admin/product-pages.mjs';

const catalog=extractAdminState(readFileSync('app.js','utf8'));
const seed=async f=>{
 const item=(productId,title)=>{const plan=catalog.products.find(p=>p.id===productId).plans[0];return {productId,title,planName:plan.label||'1 ay',sourcePlanKey:plan.id==null?'0':String(plan.id),unitCents:310};},o={};
 o.gone=await addOrder(f,'p1',{at:day(-60),expiresOn:bakuDay(-3),items:[item('canva','Bitmiş sınaq')]});
 o.live=await addOrder(f,'p1',{at:day(-5),expiresOn:bakuDay(25),items:[item('youtube','Davam edən sınaq')]});
 o.last=await addOrder(f,'p1',{at:day(-1),items:[item('capcut','Son sınaq')]});
 o.topup=await addTopup(f,'p1',{cents:700,at:day(-4)});for(let n=0;n<3;n++)await addTopup(f,'p1',{cents:900+n,at:day(-2)});
 return o;
};
test('every old address still opens its place; tokens open Profilim',{timeout:110000},async()=>{
 const site=await openProfile({seed}),O=site.front.origin,o=site.data;
 try{
  const rows=(await (await signedIn(site))('/api/payments/shop/subscriptions')).data.subscriptions,id=code=>rows.find(r=>r.orderCode===code).id;
  const c=await site.context(),page=await c.newPage(),go=async path=>{await page.goto(O+path);await page.locator('.account-tab-content').waitFor();},active=()=>page.locator('.account-tabs [aria-current=page]').getAttribute('data-account-tab');
  for(const [name,tab] of Object.entries({profilim:'profile',profile:'profile',sifarislerim:'orders',orders:'orders',kodlarim:'codes',codes:'codes',abuneliklerim:'subscriptions',subscriptions:'subscriptions',odenislerim:'payments',payments:'payments',xerclerim:'expenses',expenses:'expenses',tokenlerim:'profile',tokens:'profile',yoxdur:'profile'})){await go('/profil?tab='+name);assert.equal(await active(),tab,name);}
  assert(shortCustomerRedirects.includes('/tokenlerim /profil?tab=profilim 301'));
  for(const line of shortCustomerRedirects.filter(x=>/profil\?tab/.test(x)))assert(readFileSync('_redirects','utf8').includes(line),line);
  const order=page.locator('[data-order-code="'+o.gone.code+'"]');
  await go('/profil?tab=orders&order='+o.gone.code);await order.locator('.browser-order-line').waitFor();assert.equal(await order.evaluate(n=>n.open),true);
  await go('/profil?tab=sifarislerim&order='+o.gone.code+'&guide=0');await page.locator('dialog[open]').waitFor();
  await go('/profil?tab=payments&topup='+o.topup);await page.waitForFunction(()=>document.querySelector('.mpa-pay[open]')?.textContent.includes('7,00 ₼'));
  for(const path of ['/profil?tab=subscriptions&renewSource='+id(o.live.code),'/profil?tab=abuneliklerim&renewOrder='+o.live.code,'/profil?tab=abuneliklerim&renewSource='+id(o.gone.code)]){await go(path);await page.locator('dialog.subs-package-picker[open]').waitFor();}
  await go('/profil?tab=subscriptions&subscription='+id(o.live.code));await page.locator('.subs-card[data-subscription-id="'+id(o.live.code)+'"]').waitFor();
  for(const query of ['ended=1','subscription='+id(o.gone.code)]){await go('/profil?tab=abuneliklerim&'+query);await page.locator('[data-expired-group][open]').waitFor();}
  await go('/profil?tab=abuneliklerim&renewDraft=00000000-0000-4000-8000-000000000000');assert.equal(await active(),'subscriptions');
  assert.deepEqual(site.errors.filter(e=>!/ 40\d |status of 40/.test(e)),[]);
  // Another account in the same tab: nothing of the first one stays on the page or in its stores.
  await addCustomer(site.pool,{id:'p2',email:'basqa@example.com',password:'Test-Pass-123',name:'Başqa Müştəri'});
  await go('/profil?tab=sifarislerim');await page.locator('[data-order-code="'+o.last.code+'"] [data-copy-delivery-field]').first().waitFor();const secret='hesab'+o.last.code+'@example.com';
  assert((await page.content()).includes(secret));
  const login=await c.request.post(O+'/api/auth/sign-out',{headers:{origin:O},data:{}});assert.equal(login.status(),200);
  assert.equal((await c.request.post(O+'/api/auth/sign-in/email',{headers:{origin:O},data:{email:'basqa@example.com',password:'Test-Pass-123'}})).status(),200);
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  for(const tab of ['sifarislerim','kodlarim','odenislerim','abuneliklerim','xerclerim','profilim']){await go('/profil?tab='+tab);await page.waitForTimeout(700);const all=await page.evaluate(()=>document.documentElement.outerHTML+JSON.stringify({...localStorage})+JSON.stringify({...sessionStorage}));for(const old of [secret,'Numune-Sifre-1','Nümunə Müştəri','Son sınaq','Davam edən'])assert(!all.includes(old),tab+' still has '+old);}
 }finally{await site.close();}
});
