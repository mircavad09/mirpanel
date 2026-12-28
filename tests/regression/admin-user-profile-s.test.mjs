import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile,mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

test('customer profile keeps the wallet, history and account reachable at mobile and desktop widths',{timeout:65000},async()=>{
 const pw=process.env.MIRPANEL_PLAYWRIGHT;
 const {chromium}=await import(pw?(pw.startsWith('file:')?pw:pathToFileURL(pw).href):'playwright');
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 const out=process.env.MIRPANEL_PROFILE_S_SHOTS;
 try{
  if(out)await mkdir(out,{recursive:true});
  for(const width of [390,768,1280,1920]){
   const page=await browser.newPage({viewport:{width,height:844}});
   page.setDefaultTimeout(5000);
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
     <link rel="stylesheet" href="/admin.css"><link rel="stylesheet" href="/admin-community-panel.css"><link rel="stylesheet" href="/admin-mobile-v2.css">
     <style>body{background:#0c0f14;color:#f0f2f5}button{color:inherit;background:none;cursor:pointer}</style><main id=communityUsersView></main>
     <script type=module>import {mountUsers} from '/admin-wallet-users.js';
     const user={id:'abc',name:'Çox uzun adlı nümunə istifadəçisi – İkinci Soyad',memberNumber:1234,balanceCents:3235,spentCents:775,orderCount:2,email:'numune-'+('uzun'.repeat(26))+'@example.com',createdAt:'2026-12-21T00:00:00Z'};
     const items=Array.from({length:18},(_,i)=>({id:String(i),title:'Balans düzəlişi',cents:500,kind:'admin_credit',actor_name:'Test Admin',reason:'Sintetik qeyd',created_at:new Date(Date.now()-Math.floor(i/4)*86400000).toISOString()}));
     mountUsers({root:document.querySelector('main'),alive:()=>true,call:async(path,data)=>{
      if(data){window.lastOperation={path,data};return path==='/generate-user-password'?{password:'Test-Ab23-Cd45'}:{id:'fake'}}
      if(path.startsWith('/users?'))return {users:[user],total:1};
      if(path.startsWith('/users/'))return {user,totalCents:775,orders:[],profile:{phone:'000000000'},loginMethod:'google',tabCounts:{orders:2,replacements:1}};
      if(path.startsWith('/wallet?')){window.walletPath=path;return {cents:3235,items,total:18,historyTotal:18,debitAvailable:true};}
      if(path.startsWith('/user-controls'))return {canGeneratePassword:true,plans:[],identity:{id:'abc',email:user.email,password_login:true,emailVerified:true}};
      if(path.startsWith('/staff-role'))return {};
      if(path.startsWith('/user-replacements'))return {items:[{order_code:'12345',state:'completed',created_at:new Date().toISOString()}],total:1};
      throw Error('Unexpected route '+path);
     }});</script>`});
    if(path==='/admin-user-orders.js')return route.fulfill({contentType:'text/javascript',body:'export function renderUserOrders(){}'});
    if(!/^\/[a-z0-9-]+\.(js|css)$/.test(path))return route.fulfill({status:404});
    try{return route.fulfill({body:await readFile('mirpanel-admin/public'+path),contentType:path.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8'});}catch{return route.fulfill({status:404});}
   });
   await page.goto('http://127.0.0.1:48405');
   await page.getByRole('button',{name:/Çox uzun adlı/}).first().click();
   await page.locator('.wu-profile .wu-stat').last().waitFor({timeout:5000});
   assert.equal(await page.locator('.wu-stat').count(),4);
   assert.equal(await page.locator('.wu-tabs button').count(),7);
   assert.equal(await page.locator('.wu-tabs button .wu-tab-count').count(),7);
   await page.getByText('Bu gün',{exact:true}).waitFor({timeout:5000});
   assert(await page.getByText('Dünən',{exact:true}).isVisible());
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   if(out)await page.locator('.wu-profile').screenshot({path:out+'/wallet-'+width+'.png'});
   assert.equal(await page.locator('[data-wu-stat=date]').textContent(),'21 dekabr 2026');assert(await page.getByText('Google ilə giriş',{exact:true}).isVisible());
   if(width>=1280)assert(await page.locator('.wu-profile').evaluate(n=>n.getBoundingClientRect().width>=n.parentElement.clientWidth-2*parseFloat(getComputedStyle(n.parentElement).paddingInlineStart)-1));
   assert(await page.getByRole('button',{name:'Əlavə et',exact:true}).isVisible());assert(await page.getByRole('button',{name:'Çıx',exact:true}).isVisible());
   await page.getByRole('button',{name:'Artırma',exact:true}).click();
   await page.waitForFunction(()=>new URLSearchParams(window.walletPath.split('?')[1]).get('kind')==='credit');
   await page.getByRole('button',{name:'Əlavə et',exact:true}).click();
   await page.getByRole('textbox',{name:'AZN məbləği'}).fill('5');
   await page.getByRole('textbox',{name:'Səbəb (istəyə görə)',exact:true}).fill('Sintetik səbəb');
   await page.getByRole('button',{name:'Davam et',exact:true}).click();
   await page.getByRole('button',{name:'Təsdiqlə və əlavə et',exact:true}).click();
   await page.waitForFunction(()=>window.lastOperation?.data.reason==='Sintetik səbəb');
   assert.equal(await page.evaluate(()=>window.lastOperation.path),'/wallet/credit');
   await page.locator('[data-user-tab=replacements]').click();
   await page.getByText(/Sifariş №12345 · Əvəzlənib/).waitFor();
   await page.locator('[data-user-tab=other]').click();
   await page.locator('.uc-other-card').last().waitFor({timeout:5000});
   assert.equal(await page.locator('.uc-other-card').count(),2);
   assert.equal(await page.getByRole('button',{name:'Şifrəni sıfırla',exact:true}).count(),1);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   if(out)await page.locator('.wu-profile').screenshot({path:out+'/account-'+width+'.png'});
   {
    const generate=page.getByRole('button',{name:'Yeni şifrə yarat'});
    await page.evaluate(()=>{window.lastOperation=null;});page.once('dialog',d=>d.dismiss());await generate.click();assert.equal(await page.evaluate(()=>window.lastOperation),null);
    page.once('dialog',d=>d.accept());await generate.click();const secret=page.locator('[data-one-time-password]');await secret.waitFor();assert.equal(await secret.textContent(),'Test-Ab23-Cd45');
    await page.locator('[data-user-tab=balance]').click();assert.equal(await secret.textContent(),'');
    await page.reload();await page.getByRole('button',{name:/Çox uzun adlı/}).first().click();await page.locator('[data-user-tab=other]').click();await generate.waitFor();assert.equal(await secret.textContent(),'');
   }
   assert.deepEqual(errors,[]);
   await page.close();
  }
 }finally{await browser.close();}
});
