// PF-1: Sifarişlərim — the open card, order states, search, filters and links on the page.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openProfile,addOrder,bakuDay,day} from './pf1-site.mjs';

const item=(title,extra={})=>({productId:'ordinary',title,planName:'1 ay',unitCents:310,...extra});
const seed=async f=>{
  const o={},add=(name,at,order)=>addOrder(f,'p1',{at:day(at),...order}).then(x=>{o[name]=x;});
  for(let n=0;n<35;n++)await addOrder(f,'p1',{at:day(-40-n),items:[item('Sınaq məhsulu')],expiresOn:bakuDay(-5)});
  await add('oldest',-75,{items:[item('Çiçək Şəkli İşığı')],expiresOn:bakuDay(-5)});
  await add('refused',-30,{status:'cancelled',delivered:false,items:[item('Ləğv qaytarılmadan')],cancellation:{full:true,mode:'pending',at:day(-29).toISOString(),reason:'Məhsul stokda qalmadı',lines:[{index:0,quantity:1}]}});
  await add('returned',-28,{status:'cancelled',delivered:false,refund:310,items:[item('Ləğv qaytarma ilə')],cancellation:{full:true,mode:'pending',at:day(-27).toISOString(),reason:'Məhsul stokda qalmadı',refundCents:310,refundStatus:'wallet_refunded',lines:[{index:0,quantity:1}]}});
  await add('waiting',-26,{delivered:false,items:[item('Hazırlanan məhsul')]});
  await add('partial',-24,{items:[item('Qismən məhsul',{quantity:2,delivery:[{email:'bir@example.com',password:'Numune-1'}]})]});
  await add('several',-22,{items:[item('Birinci məhsul'),item('İkinci məhsul',{productId:'unlimited',quantity:2,delivery:[{email:'iki@example.com',password:'Numune-2',message:'1. Tətbiqi açın\n2. Daxil olun'},{email:'uc@example.com',password:'Numune-3',message:'1. Tətbiqi açın\n2. Daxil olun'}]})]});
  await add('code',-20,{items:[item('Oyun kodu',{delivery:{message:'Kod: ABCD-EFGH-1234'}})]});
  await add('room',-18,{items:[item('Otaqlı məhsul',{delivery:{email:'otaq@example.com',password:'Numune-4',message:'Otaq adı: SINAQ 7\nOtaq kodu: 0417\n1. Tətbiqi açın\n2. Otağı seçin'}})]});
  await add('plain',-16,{items:[item('Endirimsiz məhsul')],expiresOn:bakuDay(20)});
  await add('last',-1,{items:[item('Son məhsul',{oldUnitCents:2500})],expiresOn:bakuDay(26)});
  return o;
};
test('the order page: numbers, open card, order states, search and links',{timeout:110000},async()=>{
 const site=await openProfile({seed}),O=site.front.origin,{data:o,errors}=site;
 try{
  const c=await site.context({viewport:{width:1280,height:1000}}),page=await c.newPage();await page.goto(O+'/profil?tab=sifarislerim');
  const card=code=>page.locator('[data-order-code="'+code+'"]'),opened=page.locator('[data-order-id][open]');
  await card(o.last.code).locator('[data-copy-delivery-field]').first().waitFor();
  assert.equal(await opened.count(),1);assert.equal(await opened.getAttribute('data-order-code'),o.last.code,'the newest order comes open');
  const chips=async()=>(await page.locator('.browser-order-tools .mpa-chip').allTextContents()).map(x=>x.replace(/\s+/g,' ').trim());
  assert.deepEqual(await chips(),['Hamısı 45','Tamamlanıb 41','Ləğv edilib 2']);
  const text=async code=>(await card(code).innerText()).replace(/\s+/g,' ');
  let t=await text(o.last.code);for(const part of ['Son məhsul','№ '+o.last.code,'Tamamlanıb','1 × 3,10 ₼','25,00 ₼','21,90 ₼ qənaət','tarixində bitir','Təlimat','Alınmış hesablar','E-poçt','Şifrə','Endirim','Cəmi','Operatora yaz','Sənəd (PDF)','Sifarişdən əvvəl qəbul etdiklərim'])assert(t.includes(part),part+' :: '+t);
  for(const gone of ['Yenidən al','Problem bildir','Necə daxil olmalı','🔁'])assert(!t.includes(gone),gone);
  assert.deepEqual(await card(o.last.code).locator('.browser-order-delivery ol li').allTextContents(),['Tətbiqi açın','E-poçt və şifrəni yazın','Hesabın şifrəsini dəyişməyin']);
  const open=async code=>{await card(code).locator('.browser-order-header').click();await page.waitForFunction(id=>document.querySelector('[data-order-code="'+id+'"]')?.open,code);await page.waitForFunction(()=>document.querySelectorAll('[data-order-id][open]').length===1);};
  await open(o.plain.code);t=await text(o.plain.code);assert(!t.includes('qənaət')&&!t.includes('Endirim '),'no invented old price');
  await open(o.room.code);await card(o.room.code).getByText('0417').first().waitFor();t=await text(o.room.code);for(const part of ['Otaq adı','SINAQ 7','Otaq kodu','0417'])assert(t.includes(part),part);
  await open(o.code.code);await card(o.code.code).getByText('ABCD-EFGH-1234').first().waitFor();t=await text(o.code.code);assert(t.includes('Alınmış kodlar'));
  await open(o.several.code);for(const login of ['iki@example.com','uc@example.com'])await card(o.several.code).getByText(login).waitFor();t=await text(o.several.code);for(const part of ['Birinci məhsul','İkinci məhsul','iki@example.com','uc@example.com'])assert(t.includes(part),part);
  await open(o.partial.code);t=await text(o.partial.code);assert(t.includes('Qismən təhvil verildi · 1/2'));
  await open(o.waiting.code);t=await text(o.waiting.code);assert(t.includes('Hazırlanır'));
  await page.getByRole('button',{name:'Daha çox göstər'}).click();await card(o.refused.code).waitFor({timeout:3000}).catch(()=>{});
  await page.waitForFunction(()=>document.querySelectorAll('[data-order-id]').length===40);
  await page.getByRole('button',{name:'Daha çox göstər'}).click();await page.waitForFunction(()=>document.querySelectorAll('[data-order-id]').length===45);

  await page.locator('.mpa-chip',{hasText:'Ləğv edilib'}).click();await page.waitForFunction(()=>document.querySelectorAll('[data-order-id]').length===2);
  assert.deepEqual(await chips(),['Hamısı 45','Tamamlanıb 41','Ləğv edilib 2']);
  if(!await card(o.returned.code).evaluate(n=>n.open))await open(o.returned.code);t=await text(o.returned.code);assert(t.includes('Məhsul stokda qalmadı')&&t.includes('3,10 ₼ balansınıza qaytarıldı')&&t.includes('Operatora yaz'),t);
  await open(o.refused.code);t=await text(o.refused.code);assert(t.includes('Məhsul stokda qalmadı')&&!t.includes('qaytarıldı'),t);
  await page.locator('.mpa-chip',{hasText:'Hamısı'}).click();const search=page.getByPlaceholder('Məhsul adı və ya sifariş nömrəsi');
  await search.pressSequentially('cicek sekli');await page.waitForFunction(()=>document.querySelectorAll('[data-order-id]').length===1);
  assert((await page.locator('.browser-order-heading b').innerText()).includes('Çiçək Şəkli'));assert.equal(await search.evaluate(n=>n===document.activeElement),true);
  await search.fill('sinaq');await page.waitForFunction(()=>document.querySelectorAll('[data-order-id]').length===20);
  await page.getByRole('button',{name:'Daha çox göstər'}).click();await page.waitForFunction(()=>document.querySelectorAll('[data-order-id]').length===35);
  assert.equal((await page.locator('.browser-order-heading b').allTextContents()).every(x=>x==='Sınaq məhsulu'),true);

  // A link opens its own order, also far down the list, in the profile and on the old page.
  const oldest=o.oldest.code;
  for(const path of ['/profil?tab=sifarislerim&order=','/profil?tab=orders&order=','/sifarislerim?order=']){
   await page.goto(O+path+oldest);await card(oldest).locator('.browser-order-body,.browser-order-line').first().waitFor();
   assert.equal(await card(oldest).evaluate(n=>n.open),true,path);assert.equal(await opened.count(),1);
  }
  assert.deepEqual(errors,[]);
 }finally{await site.close();}
});
