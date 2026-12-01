import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
import {chromium,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {extractAdminState,patchAppSource} from '../mirpanel-admin/core.mjs';import {generateProductPageFiles} from '../mirpanel-admin/product-pages.mjs';import {termsInfo} from '../mirpanel-admin/cart-drafts.mjs';import {pubgGroups} from './pubg-package-split.mjs';
import {inventoryAvailability} from '../inventory-availability.mjs';
const source=fs.readFileSync('app.js','utf8'),admin=extractAdminState(source),fixture=structuredClone(admin),out='../../outputs/pubg-split-20261202',origin='https://pubg-split.test',results=[];
const targets=fixture.products.filter(p=>pubgGroups.some(g=>g.id===p.id));for(const p of targets)for(const plan of p.plans){plan.active=true;plan.price=5;}
const pages=generateProductPageFiles(fixture.products,fixture.siteSections,fixture.cms,fixture.content),app=patchAppSource(source,fixture);
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.page':'text/html; charset=utf-8','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml'};
for(const engine of [chromium,webkit]){const browser=await engine.launch(engine===chromium?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{});try{for(const width of [320,390,430,1440]){
 const ctx=await browser.newContext({viewport:{width,height:950},hasTouch:width<600,reducedMotion:'reduce'});let businessWrites=0;
 await ctx.route('**/*',async r=>{const req=r.request(),u=new URL(req.url()),p=u.pathname;
  if(p==='/api/payments/shop/quote'){const items=req.postDataJSON().items.map(x=>{const product=targets.find(p=>p.id===x.productId),plan=product.plans[x.planIndex];return {...x,title:product.title,planName:plan.label,unitCents:500,...termsInfo(product,plan,x.planIndex),available:100,accountCheck:true};});return r.fulfill({json:{items,totalCents:500}});}
  if(p==='/api/payments/shop/terms'){const product=targets.find(p=>p.id===u.searchParams.get('productId')),index=Number(u.searchParams.get('planIndex')),plan=product.plans[index];return r.fulfill({json:{items:[{productId:product.id,planIndex:index,title:product.title,planName:plan.label,unitCents:500,...termsInfo(product,plan,index),accountCheck:true}],totalCents:500}});}
  if(p==='/api/community/state')return r.fulfill({json:{profile:{id:'synthetic',emailVerified:true},notifications:[]}});
  if(p==='/api/payments/shop/epinby-account')return r.fulfill({json:{state:'verified',name:'Sınaq oyunçusu',allowCheckout:true}});
  if(p==='/api/payments/inventory')return r.fulfill({json:{products:targets.map(p=>inventoryAvailability(p,{scope:'plan',plans:p.plans.map((plan,i)=>({planKey:String(i),tracked:false,supplierStock:{provider:'epinby',status:'available',count:null,checkedAt:new Date().toISOString()}}))}))}});
  if(req.method()!=='GET'){if(/checkout|draft|order|balance|refund|delivery/.test(p))businessWrites++;return r.abort();}
  if(p==='/api/admin/state')return r.fulfill({json:{data:admin,sha:'isolated',csrfToken:'isolated'}});
  if(p.startsWith('/api/'))return r.fulfill({json:{products:[],items:[],rows:[],counts:{}}});
  if(u.origin!==origin)return r.abort();
  let file=p.slice(1);if(p==='/admin.html')file='mirpanel-admin/public/admin.html';else if(p.startsWith('/admin-assets/'))file='mirpanel-admin/public/'+p.slice(14);else if(p.startsWith('/community-assets/'))file='mirpanel-admin/community/public/'+p.slice(18);
  try{const body=p==='/app.js'?app:pages.get(file+'.page')||fs.readFileSync(file);return r.fulfill({contentType:pages.has(file+'.page')?'text/html; charset=utf-8':mime[path.extname(file)]||'text/plain',body});}catch{return r.fulfill({status:404});}
 });
 const page=await ctx.newPage();page.setDefaultTimeout(10000);
 // Customer forms, using synthetic sale activation only, never published prices.
 for(const product of targets){await page.goto(origin+'/mehsul/'+product.seoSlug,{waitUntil:'domcontentloaded'});await page.locator('#pp-plans-container .pp-plan-label').first().waitFor();
  for(let i=0;i<product.plans.length;i++){
   await page.locator('#pp-plans-container .pp-plan-label').nth(i).click();await page.locator('#pp-order-btn').click();const terms=page.getByRole('dialog',{name:'Sifariş şərtləri'});await terms.waitFor();await terms.getByLabel('Oxudum və təsdiqlədim').check();await terms.getByRole('button',{name:'Növbəti',exact:true}).click();
   const dialog=page.getByRole('dialog',{name:'Oyunçu ID-ni daxil et'});await dialog.waitFor();assert.equal(await dialog.locator('input:not([type=checkbox]):not([type=hidden])').count(),1);const input=dialog.getByLabel('User ID',{exact:true});await input.fill('000123');assert.equal(await input.inputValue(),'000123');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await dialog.getByRole('button',{name:'Bağla',exact:true}).click();await dialog.waitFor({state:'hidden'});await page.waitForFunction(()=>!document.querySelector('dialog.cart-entry'));
  }
 }
 assert.equal(businessWrites,0);results.push({engine:engine.name(),width,skuForms:15,onlyPlayerId:true,leadingZeros:true,noOverflow:true,realWrites:0});console.log('PASS',engine.name(),width);await ctx.close();
 }}finally{await browser.close();}}
fs.writeFileSync(out+'/browser-checks.json',JSON.stringify({fixture:true,results},null,2));
