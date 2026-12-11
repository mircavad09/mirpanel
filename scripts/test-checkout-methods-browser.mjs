// Checkout button state + payment method layout (checkout and balance top-up). Synthetic data only.
// (a) balance arrives on the 2nd read -> consent -> button active
// (b) balance 5,51 / total 5,49 -> active, click sends the checkout request
// (c) balance too low -> button closed + "Balans çatmır: X ₼ var, Y ₼ lazımdır"
// (d) checkout: Balans · Bank kartı · Apple Pay · Birbank, no "Kartdan karta"; top-up: Kartdan karta first
// (e) "Tezliklə" methods cannot be selected   (f) 375px screenshots   + no console errors
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {readdir,readFile} from 'node:fs/promises';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const origin='https://mirpanel.test',dir=new URL('../mirpanel-admin/community/public/',import.meta.url),root=new URL('../',import.meta.url);
const files=new Map();for(const n of await readdir(dir))if(/\.(js|css)$/.test(n))files.set(n,await readFile(new URL(n,dir)));
for(const n of await readdir(root))if(/\.(js|css|mjs)$/.test(n)&&!files.has(n))files.set(n,await readFile(new URL(n,root)));
const out=new URL('../outputs/checkout-methods/',import.meta.url);fs.mkdirSync(out,{recursive:true});
const shot=name=>new URL(name+'.png',out).pathname.slice(1);
const item={productId:'qa-netflix',planIndex:0,quantity:1,termsVersion:'qa'};
const html=body=>'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><script src="/request-recovery.js"></script><link rel="stylesheet" href="/community-assets/shop.css">'+body+'<script type="module" src="/community-assets/shop-ui.js"></script>';
let checks=0;const ok=(c,m)=>{assert.ok(c,m);checks++;};
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
async function open(path,{quoteBalance=551,total=549,walletFails=0,quoteDelay=0}={}){
 const page=await browser.newPage({viewport:{width:375,height:812}}),errors=[],state={walletReads:0,checkout:0};
 page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errors.push(m.text());});
 await page.addInitScript(line=>{if(!localStorage.getItem('qa-init')){localStorage.setItem('qa-init','1');localStorage.setItem('mirpanel.cart.v1',JSON.stringify([line]));}},item);
 await page.route('**/*',async r=>{
  const {origin:host,pathname:p,search}=new URL(r.request().url()),method=r.request().method();
  if(host!==origin)return r.abort();
  if(p==='/api/payments/shop/quote'){if(quoteDelay)await new Promise(x=>setTimeout(x,quoteDelay));return r.fulfill({json:{...(quoteBalance==null?{balanceCents:null,balanceUnavailable:true}:{balanceCents:quoteBalance}),totalCents:total,documentPolicyVersion:'qa',items:[{...item,title:'Sintetik məhsul',planName:'1 ay',unitCents:total,available:5}]}});}
  if(p==='/api/payments/shop/wallet'&&search.includes('summary=1')){state.walletReads++;return state.walletReads<=walletFails?r.fulfill({status:500,json:{error:'synthetic'}}):r.fulfill({json:{accountId:'qa',cents:551}});}
  if(p==='/api/payments/shop/checkout'&&method==='POST'){state.checkout++;return r.fulfill({json:{preview:true,message:'Sintetik sifariş qəbul edildi.'}});}
  if(p==='/api/payments/epoint/status')return r.fulfill({json:{enabled:true,methods:{card:true,'apple-pay':true,'google-pay':false,m10:false,birbank:true},purchaseMethods:{card:true,'apple-pay':true,'google-pay':false,m10:false,birbank:true},limits:{minCents:100,maxCents:50000}}});
  if(p==='/api/community/state')return r.fulfill({json:{profile:{id:'qa',user_id:'qa',emailVerified:true,balanceCents:551}}});
  if(p==='/api/payments/shop/wallet')return r.fulfill({json:{accountId:'qa',cents:551,methods:[],transactions:[],topups:[]}});
  if(p==='/api/payments/methods')return r.fulfill({json:{methods:[]}});
  if(p==='/odenis')return r.fulfill({contentType:'text/html; charset=utf-8',body:html('<main class="shop-page" id="shopApp"></main>')});
  if(p==='/balans')return r.fulfill({contentType:'text/html; charset=utf-8',body:html('<main class="shop-page shop-wallet-page" id="shopApp"></main>')});
  if(method!=='GET')return r.fulfill({json:{}});
  const name=p.split('/').at(-1);
  if(files.has(name))return r.fulfill({contentType:name.endsWith('.css')?'text/css':'text/javascript',body:files.get(name)});
  return r.fulfill({status:404,body:''});
 });
 await page.goto(origin+path);
 return {page,errors,state};
}
const submit=page=>page.locator('.checkout-final-submit');
// Inputs are visually hidden inside their tiles; a click fires the same change event as a tap on the tile.
const tap=(page,selector)=>page.locator(selector).first().evaluate(n=>{if(!n.checked)n.click();});
const pickWallet=async page=>{await page.locator('.checkout-consent input:not(:disabled)').waitFor({state:'attached',timeout:15000});await page.locator('.checkout-other-toggle').waitFor({timeout:15000});await tap(page,'input[name="paymentMode"][value="wallet"]');};
const consent=page=>tap(page,'.checkout-consent input[type=checkbox]');
try{
 // (a)
 {const t=await open('/odenis',{quoteBalance:null,walletFails:1});
  await submit(t.page).waitFor({timeout:20000});
  await t.page.getByText('5,51 ₼').first().waitFor({timeout:15000});
  await pickWallet(t.page);await consent(t.page);
  ok(!(await submit(t.page).isDisabled()),'(a) button active after balance arrives on 2nd read');
  ok(t.state.walletReads===2,'(a) 2 balance reads');ok(t.errors.length===0,'(a) console '+t.errors);await t.page.close();}
 // (b)
 {const t=await open('/odenis');
  await submit(t.page).waitFor({timeout:20000});await t.page.getByText('5,51 ₼').first().waitFor({timeout:15000});
  await pickWallet(t.page);
  ok(await submit(t.page).isDisabled(),'(b) closed until terms are accepted');
  ok(await t.page.getByText('Davam etmək üçün şərtləri qəbul edin.').isVisible(),'(b) terms hint');
  await consent(t.page);
  ok(!(await submit(t.page).isDisabled()),'(b) 5,51 ≥ 5,49 -> active');
  ok((await submit(t.page).innerText()).includes('5,49 ₼'),'(b) label shows total');
  // Re-render triggers: a cart event with the same basket and a delayed method list must not close it.
  await t.page.evaluate(()=>window.dispatchEvent(new Event('mirpanel:cart')));await t.page.waitForTimeout(400);
  ok(!(await submit(t.page).isDisabled()),'(b) still active after a cart event with the same basket');
  await t.page.screenshot({path:shot('checkout-375')});
  await submit(t.page).click();await t.page.waitForTimeout(800);
  ok(t.state.checkout===1,'(b) click sends the checkout request');
  ok(t.errors.length===0,'(b) console '+t.errors);await t.page.close();}
 // (a2) Balans tapped before the bank method list has loaded: the choice must survive and drive the button.
 {const t=await open('/odenis');
  await submit(t.page).waitFor({timeout:20000});await t.page.getByText('5,51 ₼').first().waitFor({timeout:15000});
  await tap(t.page,'input[name="paymentMode"][value="wallet"]');await consent(t.page);
  await t.page.locator('.checkout-other-toggle').waitFor({timeout:15000});await t.page.waitForTimeout(800);
  const state=await t.page.evaluate(()=>({checked:[...document.querySelectorAll('input[name=paymentMode]:checked')].map(x=>x.value),disabled:document.querySelector('.checkout-final-submit')?.disabled}));
  ok(state.checked.join()==='wallet','(a2) Balans stays selected after the method list loads: '+state.checked);
  ok(state.disabled===false,'(a2) button active');await t.page.close();}
 // (a3) Balans tapped while the quote is still being checked (pending view): the choice survives.
 {const t=await open('/odenis',{quoteDelay:2500});
  const radio=t.page.locator('input[name="paymentMode"][value="wallet"]');await radio.waitFor({state:'attached',timeout:20000});
  await tap(t.page,'input[name="paymentMode"][value="wallet"]');
  await t.page.locator('.checkout-consent input:not(:disabled)').waitFor({state:'attached',timeout:15000});await t.page.waitForTimeout(1500);
  const checked=await t.page.evaluate(()=>[...document.querySelectorAll('input[name=paymentMode]:checked')].map(x=>x.value).join());
  ok(checked==='wallet','(a3) Balans chosen during the check stays selected: '+checked);await t.page.close();}
 // (c)
 {const t=await open('/odenis',{quoteBalance:300});
  await submit(t.page).waitFor({timeout:20000});await pickWallet(t.page);
  await consent(t.page);
  ok(await submit(t.page).isDisabled(),'(c) closed when balance is short');
  ok(await t.page.getByText('Balans çatmır: 3,00 ₼ var, 5,49 ₼ lazımdır').isVisible(),'(c) shortfall message');
  // Card method does not depend on balance.
  await t.page.locator('input[name="paymentMode"][value="card"]:not(:disabled)').waitFor({state:'attached',timeout:10000});
  await tap(t.page,'input[name="paymentMode"][value="card"]');
  ok(!(await submit(t.page).isDisabled()),'(c) card method active even with low balance');
  await t.page.screenshot({path:shot('checkout-short-375')});
  ok(t.errors.length===0,'(c) console '+t.errors);await t.page.close();}
 // (d)(e) checkout layout
 {const t=await open('/odenis');
  await t.page.locator('.checkout-other-toggle').waitFor({timeout:20000});
  const primary=await t.page.locator('.checkout-primary-methods > label input').evaluateAll(l=>l.map(x=>x.value));
  assert.deepEqual(primary,['wallet','card','apple-pay','birbank'],'(d) checkout order');checks++;
  const cols=await t.page.locator('.checkout-primary-methods').evaluate(n=>getComputedStyle(n).gridTemplateColumns.split(' ').length);ok(cols===2,'(d) 2 columns: '+cols);
  ok(!(await t.page.locator('.checkout-choices').innerText()).includes('Kartdan karta')&&await t.page.locator('input[value="transfer"]').count()===0,'(d) no Kartdan karta in checkout');
  const toggle=t.page.locator('.checkout-other-toggle');ok((await toggle.innerText()).includes('Daha çox göstər'),'(d) Daha çox göstər');
  await toggle.click();
  for(const [value,title] of [['m10','M10 hesaba köçürmə'],['bank-account','IBAN köçürmə']]){
   const input=t.page.locator('input[name="paymentMode"][value="'+value+'"]');ok(await input.isDisabled(),'(e) '+title+' disabled');
   const tile=input.locator('xpath=..');ok((await tile.innerText()).includes('Tezliklə')&&(await tile.innerText()).includes(title),'(e) '+title+' Tezliklə');
   await tile.click({force:true});ok(!(await input.isChecked()),'(e) '+title+' cannot be selected');ok(Number(await tile.evaluate(n=>getComputedStyle(n).opacity))<1,'(e) '+title+' grey');
  }
  await t.page.screenshot({path:shot('checkout-more-375'),fullPage:true});
  // Desktop keeps 2×2.
  await t.page.setViewportSize({width:1280,height:900});await t.page.waitForTimeout(300);
  ok(await t.page.locator('.checkout-primary-methods').evaluate(n=>getComputedStyle(n).gridTemplateColumns.split(' ').length)===2,'(d) desktop 2 columns');
  await t.page.screenshot({path:shot('checkout-desktop')});
  ok(t.errors.length===0,'(d) console '+t.errors);await t.page.close();}
 // (d)(e) top-up layout
 {const t=await open('/balans');
  const tiles=t.page.locator('.wallet-topup > .wallet-method-tiles > .wallet-method-tile');
  await tiles.first().waitFor({timeout:20000});await t.page.waitForTimeout(1500);
  const labels=await tiles.evaluateAll(l=>l.map(x=>x.querySelector('strong')?.textContent));
  ok(labels[0]==='Kartdan karta','(d) top-up starts with Kartdan karta: '+labels);
  assert.deepEqual(labels,['Kartdan karta','Bank kartı','Apple Pay','Birbank'],'(d) top-up order');checks++;
  const toggle=t.page.locator('.wallet-method-more-toggle');ok((await toggle.innerText()).includes('Daha çox göstər'),'(d) top-up Daha çox göstər');
  await toggle.click();
  for(const title of ['M10 hesaba köçürmə','IBAN köçürmə']){const tile=t.page.locator('.wallet-method-more-grid .wallet-method-tile',{hasText:title});ok(await tile.isDisabled()&&(await tile.innerText()).includes('Tezliklə'),'(e) top-up '+title+' Tezliklə + disabled');ok(Number(await tile.evaluate(n=>getComputedStyle(n).opacity))<1,'(e) top-up '+title+' grey');}
  await t.page.screenshot({path:shot('topup-375'),fullPage:true});
  ok(t.errors.length===0,'(top-up) console '+t.errors);await t.page.close();}
 console.log(`PASS: checkout methods (${checks} checks)`);
}finally{await browser.close();}
