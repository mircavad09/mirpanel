// PF-1: the profile windows, the settings switches and the unsaved-change guard.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openProfile,addOrder,addTopup,bakuDay,day} from './pf1-site.mjs';

const seed=async f=>{
 const item=(productId,title,extra={})=>({productId,title,planName:'1 ay',unitCents:310,oldUnitCents:2500,...extra});
 await addOrder(f,'p1',{at:day(-60),expiresOn:bakuDay(-3),items:[item('canva','Çox uzun adı olan sınaq məhsulu (Hazır şəxsi hesab)')]});
 await addOrder(f,'p1',{at:day(-2),expiresOn:bakuDay(26),items:[item('capcut','CapCut Pro (hazır hesab)'),item('youtube','YouTube Premium',{quantity:2})]});
 for(let n=0;n<4;n++)await addTopup(f,'p1',{cents:1000+n,status:n%2?'rejected':'approved',at:day(-3-n)});
};
test('windows, settings and the unsaved-change guard',{timeout:110000},async()=>{
 const site=await openProfile({seed}),O=site.front.origin;
 try{
  for(const width of [1280,390]){
   const c=await site.context({viewport:{width,height:width===390?844:900}}),page=await c.newPage();await page.goto(O+'/profil');await page.locator('.mpa-sts').waitFor();
   await page.locator('.mpa-settings [role=switch]:not([disabled])').first().waitFor();
   const sheet=page.locator('dialog.mpa-sheet[open]');
   for(const [name,part] of [['Üzlüyü dəyiş','Qalereyadan seç'],['Profil şəklini dəyiş','Pinqvin'],['Şifrəni yenilə','ünvanına 6 rəqəmli kod göndərəcəyik'],['Çıxış','Çıxmaq istədiyinizə əminsiniz?']]){
    const opener=page.getByRole('button',{name}).filter({visible:true}).first();
    for(const close of ['Escape','x','outside']){
     await opener.click();await sheet.waitFor();assert((await sheet.innerText()).includes(part)||await sheet.getByRole('button',{name:part}).count(),name+' '+part);
     if(name==='Üzlüyü dəyiş')assert.deepEqual(await sheet.locator('.mpa-cover').evaluateAll(all=>all.map(n=>/gradient|winter/.test(getComputedStyle(n).backgroundImage))),[true,true,true,true],'every ready cover shows its picture');
     const box=await sheet.locator('.mpa-bx').boundingBox();if(width===390)assert(Math.abs(box.y+box.height-844)<=2,'phone: from the bottom');else{assert(box.width<=441,'at most 440 px');assert(Math.abs(box.x+box.width/2-640)<12,'centred');}
     if(close==='Escape')await page.keyboard.press('Escape');else if(close==='x')await sheet.getByRole('button',{name:'Bağla'}).click();else await page.mouse.click(5,5);
     await sheet.waitFor({state:'detached'});assert.equal(await opener.evaluate(n=>n===document.activeElement),true,name+': focus returns');
    }
   }
   const reminder=page.locator('.mpa-settings [role=switch]').filter({hasText:'Abunəlik xatırlatması'});assert.equal(await reminder.getAttribute('aria-checked'),width===1280?'true':'false');
   if(width===1280){
    await page.route('**/api/community/subscription-reminders',route=>route.fulfill({status:503,json:{error:'Sınaq xətası'}}),{times:1});
    await reminder.click();await page.getByText('Seçim saxlanmadı. Yenidən cəhd edin').waitFor();assert.equal(await reminder.getAttribute('aria-checked'),'true','an error puts it back');
    await reminder.click();await page.waitForFunction(()=>[...document.querySelectorAll('.mpa-settings [role=switch]')].find(n=>n.textContent.includes('Abunəlik'))?.getAttribute('aria-checked')==='false');
   }
   // The one "Redaktə et" button opens the editor (MS-1), and it warns before a change is lost.
   const about=page.locator('.account-tab-content textarea');assert.equal(await about.isVisible(),false);await page.getByRole('button',{name:'Redaktə et'}).click();assert.equal(await about.isVisible(),true);await about.fill('Yeni mətn');
   await page.locator('.account-tabs [data-account-tab=orders]').click();await page.getByText('Saxlanmamış dəyişikliklər var.').waitFor();assert(new URL(page.url()).searchParams.get('tab')!=='sifarislerim');
   await c.close();
  }
  assert.deepEqual(site.errors.filter(e=>!/503/.test(e)),[]);
 }finally{await site.close();}
});
