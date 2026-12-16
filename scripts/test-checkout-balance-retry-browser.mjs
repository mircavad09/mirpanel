// Checkout balance (375 px): the quote arrives without a balance. The header's balance is shown at once;
// with no header value the card says "Balans yoxlanılır…" (+ "Yenidən yoxla") and the balance is re-read
// after 1, 2, 4, 8 s. "Balans yüklənmədi" never appears. Unverified e-mail: balance shown + yellow note.
// Synthetic only (numune@example.com); no order is placed.
import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const origin='https://mirpanel.test',dir=new URL('../mirpanel-admin/community/public/',import.meta.url),root=new URL('../',import.meta.url);
const files=new Map();for(const n of await readdir(dir))if(/\.(js|css)$/.test(n))files.set(n,await readFile(new URL(n,dir)));
for(const n of ['session-state.js','request-recovery.js','page-navigation.js','bell-cart.js','checkout-sounds.js','top-notifications.js','cart-ready.js','cart-store.js','site-header.js'])try{files.set(n,await readFile(new URL(n,root)));}catch{}
const item={productId:'qa-netflix',planIndex:0,quantity:1,termsVersion:'qa'};
const gate={open:false};
let quoteCalls=0;
const run=async({failReads,label,quote503=0,header=null,emailVerified=true,lateHeader=false})=>{quoteCalls=0;
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{
  const page=await browser.newPage({viewport:{width:375,height:812}}),errors=[];let reads=0,writes=0;
  page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errors.push(m.text());});
  await page.addInitScript(([line,header,emailVerified,late])=>{if(!localStorage.getItem('qa-init')){localStorage.setItem('qa-init','1');localStorage.setItem('mirpanel.cart.v1',JSON.stringify([line]));}
   // The site header's account state (browser-nav): its balance, as the header shows "Balans 5,99 ₼".
   const profile={id:'qa',user_id:'qa',email:'numune@example.com',emailVerified,balanceCents:header};
   if(header!==null&&!late)window.mirpanelAccountProfile=profile;
   if(header!==null&&late)setTimeout(()=>{window.mirpanelAccountProfile=profile;window.dispatchEvent(new CustomEvent('mirpanel:account',{detail:profile}));},1500);},[item,header,emailVerified,lateHeader]);
  await page.route('**/*',async r=>{
   const {origin:host,pathname:path,search}=new URL(r.request().url());
   if(host!==origin)return r.abort();
   if(path==='/api/payments/shop/quote'){if(++quoteCalls<=quote503)return r.fulfill({status:503,json:{error:'Əməliyyatın tamamlanması təsdiqlənmədi.'}});return r.fulfill({json:{balanceCents:null,balanceUnavailable:true,totalCents:549,items:[{...item,title:'Sintetik Netflix',planName:'1 ay',unitCents:549}]}});}
   if(path==='/api/payments/shop/wallet'&&search.includes('summary=1')){reads++;return (failReads==='until-open'?!gate.open:reads<=failReads)?r.fulfill({status:500,json:{error:'synthetic'}}):r.fulfill({json:{accountId:'qa',cents:600,emailVerified}});}
   if(r.request().method()!=='GET'){writes++;return r.abort();}
   if(path==='/api/community/state')return r.fulfill({json:{profile:{id:'qa',emailVerified,balanceCents:header}}});
   if(path==='/api/payments/methods')return r.fulfill({json:{methods:[]}});
   if(path==='/api/payments/storefront')return r.fulfill({json:{products:[]}});
   if(path==='/odenis')return r.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><script src="/request-recovery.js"></script><link rel="stylesheet" href="/community-assets/shop.css"><main class="shop-page" id="shopApp"></main><script type="module" src="/community-assets/shop-ui.js"></script>'});
   const name=path.split('/').at(-1);
   if(files.has(name))return r.fulfill({contentType:name.endsWith('.css')?'text/css':'text/javascript',body:files.get(name)});
   return r.fulfill({status:404,body:''});
  });
  await page.goto(origin+'/odenis?mode=wallet');
  const submit=page.getByRole('button',{name:/Sifarişi tamamla/});
  try{await submit.waitFor({timeout:20000});}catch(e){console.log('DEBUG',JSON.stringify({errors,text:(await page.locator('body').innerText()).slice(0,400)}));throw e;}
  return {page,submit,errors,reads:()=>reads,writes:()=>writes,browser,started:Date.now()};
 }catch(e){await browser.close();throw e;}
};
const noOldText=async t=>assert.equal(await t.page.getByText(/Balans yüklənmədi/).count(),0,'"Balans yüklənmədi" is gone');
// (a) the header knows 5,99 ₼, the quote and every balance re-read fail -> the card shows 5,99 ₼ at once.
{const t=await run({failReads:'until-open',header:599});try{
 const tile=t.page.locator('label.checkout-tile:has(input[value="wallet"])');
 await tile.getByText('5,99 ₼').waitFor({timeout:3000});
 await t.page.locator('.checkout-consent input:not([disabled])').waitFor({state:'attached',timeout:8000});await t.page.locator('input[name="paymentMode"][value="wallet"]').check();await t.page.getByRole('checkbox').check();
 assert.equal(await t.submit.isDisabled(),false,'5,99 ₼ covers 5,49 ₼: "Sifarişi tamamla" is active');
 await new Promise(r=>setTimeout(r,3500));await noOldText(t);
 assert.ok(t.reads()>=1&&t.reads()<=3,'background re-reads after 1 s, 2 s: '+t.reads());
 await tile.getByText('5,99 ₼').waitFor();assert.equal(t.writes(),0);assert.deepEqual(t.errors,[]);
 await t.page.locator('.checkout-choices').screenshot({path:'payment-test-artifacts/checkout-balance-375.png'});
}finally{await t.browser.close();}}
// (b) no header value: "Balans yoxlanılır…" + "Yenidən yoxla"; reads at 1 s, 3 s, 7 s; the button checks at once.
{gate.open=false;const t=await run({failReads:'until-open'});try{
 await t.page.locator('input[name="paymentMode"][value="wallet"]').check();
 await t.page.getByText('Balans yoxlanılır…').first().waitFor({timeout:3000});
 const again=t.page.getByRole('button',{name:'Yenidən yoxla'});await again.waitFor({timeout:3000});
 await new Promise(r=>setTimeout(r,7600-(Date.now()-t.started)));const reads=t.reads();assert.ok(reads>=2&&reads<=4,'1, 2, 4 s backoff: '+reads);
 assert.equal(await t.page.locator('.checkout-choices .shop-error').count(),0,'no red error text');await noOldText(t);
 gate.open=true;await again.click();await t.page.getByText('6,00 ₼').first().waitFor({timeout:10000});await noOldText(t);assert.deepEqual(t.errors,[]);
}finally{await t.browser.close();}}
// (c) the header's balance arrives after the checkout is drawn.
{gate.open=false;const t=await run({failReads:'until-open',header:599,lateHeader:true});try{
 await t.page.locator('label.checkout-tile:has(input[value="wallet"])').getByText('5,99 ₼').waitFor({timeout:6000});await noOldText(t);assert.deepEqual(t.errors,[]);
}finally{await t.browser.close();}}
// (d) unverified e-mail: the balance is shown, a yellow note asks for the confirmation, paying with it stays closed.
{gate.open=false;const t=await run({failReads:'until-open',header:599,emailVerified:false});try{
 await t.page.locator('label.checkout-tile:has(input[value="wallet"])').getByText('5,99 ₼').waitFor({timeout:3000});
 await t.page.getByText('Balansla ödəmək üçün e-poçtunuzu təsdiqləyin').waitFor();await t.page.getByRole('button',{name:'Təsdiq linki göndər'}).waitFor();
 await t.page.locator('.checkout-consent input:not([disabled])').waitFor({state:'attached',timeout:8000});await t.page.locator('input[name="paymentMode"][value="wallet"]').check();await t.page.getByRole('checkbox').check();
 assert.equal(await t.submit.isDisabled(),true,'balance payment needs the confirmation');await noOldText(t);assert.deepEqual(t.errors,[]);
 await t.page.locator('.checkout-choices').screenshot({path:'payment-test-artifacts/checkout-balance-unverified-375.png'});
}finally{await t.browser.close();}}
// (quote) /quote 503 once -> quietly re-asked after 2 s, card active.
{gate.open=false;const t=await run({failReads:0,quote503:1});try{
 await t.page.getByText('6,00 ₼').first().waitFor({timeout:12000});
 await t.page.locator('.checkout-consent input:not([disabled])').waitFor({state:'attached',timeout:8000});await t.page.locator('input[name="paymentMode"][value="wallet"]').check();await t.page.getByRole('checkbox').check();
 assert.equal(await t.submit.isDisabled(),false);assert.ok(quoteCalls>=2);assert.deepEqual(t.errors,[]);
}finally{await t.browser.close();}}
console.log('PASS: header balance shown at once (375 px), late header, "Balans yoxlanılır…" + "Yenidən yoxla" with 1/2/4 s backoff, unverified e-mail note, /quote 503 re-asked; "Balans yüklənmədi" nowhere; no console errors');
