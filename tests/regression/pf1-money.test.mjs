// PF-1: Abunəliklərim, Ödənişlərim and Xərclərim show the server's own numbers, with nothing invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {extractAdminState} from '../../mirpanel-admin/core.mjs';
import {openProfile,addOrder,addTopup,addPurchasePayment,signedIn,bakuDay,day} from './pf1-site.mjs';
import {summarize} from '../../mirpanel-admin/community/public/subscription-state.js';

const {products}=extractAdminState(readFileSync('app.js','utf8'));
// Real catalogue products, so the renewal price is the one the server finds itself.
const item=(productId,title,extra={})=>{const plan=products.find(p=>p.id===productId).plans[0];return {productId,title,planName:plan.label||plan.name||'1 ay',sourcePlanKey:plan.id==null?'0':String(plan.id),unitCents:310,...extra};};
test('subscription total: enough, short, unknown price',()=>{
 const row=(renewalCents,days=5,more={})=>({id:String(Math.random()),days,renewalCents,...more});
 const total=rows=>{const s=summarize(rows);return [s.soon,s.total,s.unpriced];};
 assert.deepEqual(total([row(800),row(1999),row(500,45)]),[2,2799,0]);
 const [count,sum,unknown]=total([row(800),row(null)]);assert.equal(count,2);assert.equal(sum,800);assert.equal(unknown,1);
 assert.deepEqual(total([row(800,-1),row(700,3,{planStopped:true})]).slice(1),[0,0]);
});
test('subscriptions, payments and expenses on the real server',{timeout:115000},async()=>{
 const site=await openProfile({seed:async f=>{
  await f.pool.query("insert into mirpanel_community.wallet_accounts(user_id,cents) values('p1',1250) on conflict(user_id) do update set cents=1250");
  const o={};
  o.soon=await addOrder(f,'p1',{at:day(-25),expiresOn:bakuDay(5),items:[item('youtube','Sınaq abunəsi')]});
  o.gone=await addOrder(f,'p1',{at:day(-60),expiresOn:bakuDay(-3),items:[item('canva','Bitmiş abunə',{unitCents:500})]});
  o.back=await addOrder(f,'p1',{at:day(-7),status:'cancelled',delivered:false,refund:1899,items:[item('youtube','Ləğv qaytarma ilə',{unitCents:1899})],cancellation:{full:true,mode:'pending',at:day(-6).toISOString(),reason:'Sınaq',refundCents:1899,refundStatus:'wallet_refunded',lines:[{index:0,quantity:1}]}});
  o.none=await addOrder(f,'p1',{at:day(-9),status:'cancelled',delivered:false,items:[item('youtube','Ləğv qaytarılmadan',{unitCents:777})],cancellation:{full:true,mode:'pending',at:day(-8).toISOString(),reason:'Sınaq',lines:[{index:0,quantity:1}]}});
  await addPurchasePayment(f,'p1',o.soon.id,{cents:310,at:day(-25)});await addPurchasePayment(f,'p1',o.back.id,{cents:1899,at:day(-7)});await addPurchasePayment(f,'p1',o.none.id,{cents:777,at:day(-9)});
  for(let i=0;i<4;i++)await addTopup(f,'p1',{cents:300+i*110,at:day(-3-i*4)});
  for(let i=0;i<33;i++)await addTopup(f,'p1',{cents:500+i*10,status:'rejected',at:day(-2-i*1.5)});
  return o;
 }}),O=site.front.origin,{data:o,errors,pool}=site;
 try{
  const api=await signedIn(site),get=async path=>{const r=await api(path);assert.equal(r.status,200,path+' '+r.text.slice(0,200));return r.data;};
  const c=await site.context({viewport:{width:390,height:844}}),page=await c.newPage(),flat=async s=>(await page.locator(s).allInnerTexts()).map(x=>x.replace(/\s+/g,' ').trim());
  const go=async(tab,ready)=>{await page.goto(O+'/profil?tab='+tab);await page.locator(ready).first().waitFor();};
  const money=n=>(n/100).toFixed(2).replace('.',',')+' ₼';
  const noOverflow=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));

  await go('abuneliklerim','.subs-card');await noOverflow();
  const rows=(await get('/api/payments/shop/subscriptions')).subscriptions,active=rows.find(r=>r.orderCode===o.soon.code);
  const card=(await flat('.subs-card[data-subscription-id="'+active.id+'"]'))[0];assert(card.includes('Sınaq abunəsi')&&card.includes('5 gün qaldı')&&card.includes('bitir'),card);
  const wallet=(await flat('.subs-summary'))[0];
  if(Number.isSafeInteger(active.renewalCents))assert(wallet.includes(active.renewalCents<=1250?'Balansınız çatır':'çatmır'),wallet);
  else assert(!wallet.includes('çatır'),'an unknown price never promises enough balance: '+wallet);
  const group=page.locator('[data-expired-group]');assert((await group.innerText()).includes('Bitənlər · 1'));assert.equal(await group.evaluate(n=>n.open),false);
  await go('abuneliklerim&subscription='+rows.find(r=>r.orderCode===o.gone.code).id,'[data-expired-group][open]');

  await go('odenislerim','.mpa-pay');await noOverflow();
  const history=await get('/api/community/payment-history?view=final&status=all&page=1'),stats=async()=>Object.fromEntries(await page.locator('.paymentStats [data-stat]').evaluateAll(all=>all.map(n=>[n.dataset.stat,n.innerText.replace(/\s+/g,' ').trim()])));
  const first=await stats();for(const part of [money(Number(history.total)),String(history.approved),String(history.rejected)])assert(JSON.stringify(first).includes(part),part+JSON.stringify(first));
  assert.equal(await page.locator('.mpa-pay').count(),30);await page.locator('.paymentMore').click();await page.waitForFunction(()=>document.querySelectorAll('.mpa-pay').length===40);
  const body=await page.locator('.account-tab-content').innerText();for(const gone of ['Qaytarılan','Gözləyən','Təsdiqlənən'])assert(!body.includes(gone),gone);
  const pick=async(index,value)=>{await page.locator('.paymentFilterToggle').nth(index).click();await page.locator('[role=option][data-value="'+value+'"]:visible').click();};
  await pick(0,await page.locator('[role=option]',{hasText:'Uğurlu'}).first().getAttribute('data-value'));await page.waitForFunction(()=>document.querySelectorAll('.mpa-pay').length===7);assert.deepEqual(await stats(),first,'the cards do not follow the filter');
  await pick(0,'all');const search=page.getByPlaceholder('Məbləğ və ya nömrə');
  const opened=async amount=>{await search.fill(amount);await page.waitForFunction(x=>{const all=document.querySelectorAll('.mpa-pay');return all.length===1&&all[0].textContent.includes(x);},amount);await page.locator('.mpa-pay summary').click();await page.locator('.mpa-pay[open]').waitFor();await page.waitForTimeout(300);return (await flat('.mpa-pay'))[0];};
  let row=await opened('18,99');assert(row.includes('Sifariş')&&row.includes('Ləğv edilib')&&/Balansa qaytarılıb:? 18,99 ₼/.test(row),row);
  row=await opened('7,77');assert(row.includes('Ləğv edilib')&&!row.includes('qaytarılıb'),row);

  // The loading skeleton also contains .ex-metric. Wait for the rendered report.
  await go('xerclerim','.ex-basis');await noOverflow();
  const report=await get('/api/community/expenses'),metrics=(await flat('.ex-metric')).join(' | ');
  assert.equal(report.totalCents,310+500+777,'only the proven refund is taken off');assert(metrics.includes(money(report.totalCents))&&metrics.includes(money(report.monthCents)),metrics);
  const page1=await page.locator('.account-tab-content').innerText();
  assert(page1.includes('Bir çox saytda kartla ödəyəndə üstünə 2%-ə yaxın bank haqqı əlavə olunur. MirPanel.com onu özü ödəyir.'));assert(!/Məlumat yoxdur|\bdesign\b|\bsubscriptions\b|\bgames\b/.test(page1));
  assert.equal(await page.locator('.ex-bar').count(),12);
  const overview=await get('/api/community/account-overview');assert.equal(overview.monthCents,report.monthCents);assert.equal(overview.subscriptionCount,1);assert.equal(overview.balanceCents,1250);
  assert.deepEqual(errors,[]);
 }finally{await site.close();}
});
