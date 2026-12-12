// (d) /quote keeps failing with 503 -> "Bağlantı problemi, yenidən cəhd edilir…", never "Kartdan pul tutulmayıb",
//     automatic retry -> payment button active.  (e) /checkout 403 CHECKOUT_EMAIL_UNVERIFIED -> clear message,
//     "Təsdiq məktubunu göndər" button, payment button closed. Synthetic only.
import assert from 'node:assert/strict';import {readdir,readFile} from 'node:fs/promises';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const origin='https://mirpanel.test',dir=new URL('../mirpanel-admin/community/public/',import.meta.url),root=new URL('../',import.meta.url);
const files=new Map();for(const n of await readdir(dir))if(/\.(js|css)$/.test(n))files.set(n,await readFile(new URL(n,dir)));
for(const n of ['session-state.js','request-recovery.js','page-navigation.js','bell-cart.js','checkout-sounds.js','top-notifications.js','cart-ready.js','cart-store.js','site-header.js'])try{files.set(n,await readFile(new URL(n,root)));}catch{}
const item={productId:'qa-netflix',planIndex:0,quantity:1,termsVersion:'qa'};
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
async function open(state){
 const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.addInitScript(line=>{localStorage.setItem('mirpanel.cart.v1',JSON.stringify([line]));},item);
 await page.route('**/*',async r=>{const {origin:host,pathname:path,search}=new URL(r.request().url());if(host!==origin)return r.abort();
  if(path==='/api/payments/shop/quote'){state.quotes++;if(state.fail())return r.fulfill({status:503,json:{error:'Əməliyyatın tamamlanması təsdiqlənmədi. Eyni sorğu ilə yenidən cəhd edin.'}});return r.fulfill({json:{balanceCents:600,totalCents:549,items:[{...item,title:'Sintetik Netflix',planName:'1 ay',unitCents:549}]}});}
  if(path==='/api/payments/shop/wallet'&&search.includes('summary=1'))return r.fulfill({json:{accountId:'qa',cents:600}});
  if(path==='/api/payments/shop/checkout'&&r.request().method()==='POST'){state.checkouts++;return r.fulfill({status:403,json:{error:'Sifariş vermək üçün e-poçt ünvanınızı təsdiqləyin.',code:'CHECKOUT_EMAIL_UNVERIFIED'}});}
  if(r.request().method()!=='GET')return r.abort();
  if(path==='/api/community/state')return r.fulfill({json:{profile:{id:'qa',emailVerified:true,balanceCents:600}}});
  if(path==='/api/payments/methods')return r.fulfill({json:{methods:[]}});
  if(path==='/api/payments/storefront')return r.fulfill({json:{products:[]}});
  if(path==='/odenis')return r.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><script src="/request-recovery.js"></script><link rel="stylesheet" href="/community-assets/shop.css"><main class="shop-page" id="shopApp"></main><script type="module" src="/community-assets/shop-ui.js"></script>'});
  const name=path.split('/').at(-1);if(files.has(name))return r.fulfill({contentType:name.endsWith('.css')?'text/css':'text/javascript',body:files.get(name)});return r.fulfill({status:404,body:''});});
 await page.goto(origin+'/odenis?mode=wallet');return {page,errors};
}
const noCardText=async page=>assert.equal(await page.getByText(/Kartdan pul tutulmayıb/).count(),0,'"Kartdan pul tutulmayıb" must not show for a quote failure');
try{
 // (d)
 {const s={quotes:0,checkouts:0,open:false,fail:()=>!s.open};const {page,errors}=await open(s);
  await page.waitForFunction(()=>[...document.querySelectorAll('*')].some(n=>n.children.length===0&&n.textContent==='Bağlantı problemi, yenidən cəhd edilir…'&&n.getClientRects().length),null,{timeout:240000}).catch(async e=>{console.log('DBG',(await page.locator('body').innerText()).slice(0,600));throw e;});await noCardText(page);
  const before=s.quotes;s.open=true;
  const submit=page.getByRole('button',{name:/Sifarişi tamamla/});await page.getByText('6,00 ₼').first().waitFor({timeout:30000});
  ok(s.quotes>before,'automatic retry without a click');await noCardText(page);
  await page.locator('input[name="paymentMode"][value="wallet"]').check();await page.getByRole('checkbox').check();assert.equal(await submit.isDisabled(),false,'button active after retry');
  assert.deepEqual(errors,[]);console.log('PASS (d) quote 503 -> connection message, auto retry, button active; quotes',s.quotes);await page.close();}
 // (e)
 {const s={quotes:0,checkouts:0,fail:()=>false};const {page,errors}=await open(s);const submit=page.getByRole('button',{name:/Sifarişi tamamla/});await submit.waitFor({timeout:20000});
  await page.locator('input[name="paymentMode"][value="wallet"]').check();await page.getByRole('checkbox').check();await submit.click();
  await page.locator('.checkout-email-block').waitFor({timeout:10000});
  assert.ok((await page.locator('.checkout-email-block').innerText()).includes('Sifariş vermək üçün e-poçtunuzu təsdiqləyin'));
  assert.equal(await page.getByRole('button',{name:'Təsdiq məktubunu göndər'}).count(),1);assert.equal(await submit.isDisabled(),true,'payment button closed');assert.equal(s.checkouts,1,'checkout called once');
  await page.screenshot({path:'outputs/quote-email-block.png'}).catch(()=>{});assert.deepEqual(errors,[]);console.log('PASS (e) e-mail block + button, payment closed');await page.close();}
}finally{await browser.close();}
function ok(c,m){assert.ok(c,m);}
