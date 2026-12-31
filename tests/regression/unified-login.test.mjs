import test from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {createServer} from 'node:net';
import {join} from 'node:path';
import {readFile,mkdir} from 'node:fs/promises';
import {cartPageContent,cartPageScript,cartPageStyle} from '../../cart-page.mjs';
import {onRequest as teamEdge} from '../../functions/team/[[path]].js';
import {startTeamShell} from '../../scripts/team-shell-harness.mjs';

test('metal checkout uses a single-line price-free label and keeps the synchronous submit guard',async()=>{
 const source=await readFile('mirpanel-admin/community/public/shop-ui.js','utf8');
 assert.match(source,/el\('span','Sifarişi tamamla','checkout-submit-label'\)/);
 assert.match(source,/sending=true;updateChoice\(\);void run/);
 const css=await readFile('metal-button.css','utf8');
 assert.match(css,/white-space:nowrap/);
 assert.match(css,/prefers-reduced-motion/);
});

test('Cloudflare legacy team login redirects directly with HTTP 301',()=>{
 for(const path of ['/team/login','/team/login/']){
  const r=teamEdge({request:new Request('https://mirpanel.com'+path)});
  assert.equal(r.status,301);
  assert.equal(r.headers.get('location'),'https://mirpanel-frankfurt.onrender.com/login.html');
 }
 assert.equal(teamEdge({request:new Request('https://mirpanel.com/team')}).status,302);
});

test('unified login issues the existing role cookies and redirects the legacy URL', {timeout:90000},async()=>{
 process.env.MIRPANEL_RUNTIME_ROLE='web';
 const probe=createServer();
 await new Promise((resolve,reject)=>probe.once('error',reject).listen(0,'127.0.0.1',resolve));
 const {port}=probe.address();
 await new Promise((resolve,reject)=>probe.close(error=>error?reject(error):resolve()));
 const h=await startTeamShell({port});
 const browser=await launch();
 try{
  const old=await fetch(h.base+'/team/login',{redirect:'manual'});
  assert.equal(old.status,301);
  assert.equal(old.headers.get('location'),'/login.html');
  for(const [role,data,cookie] of [
   ['admin',h.ownerLogin,'mirpanel_session'],
   ['staff',{username:'qa.staff',password:'Synthetic-staff-1'},'mirpanel_team'],
   ['seller',{username:'qa.seller.a',password:'Synthetic-seller-1'},'mirpanel_team']
  ]){
   const r=await fetch(h.base+'/api/login',{method:'POST',headers:{origin:h.base,'content-type':'application/json'},
    body:JSON.stringify({...data,lang:'en',remember:false})});
   assert.equal(r.status,200,role);
   assert.equal((await r.json()).role,role);
   assert.match(r.headers.get('set-cookie'),new RegExp('^'+cookie+'='));
   assert.doesNotMatch(r.headers.getSetCookie()[0],/Max-Age/i);
   const page=await browser.newPage();
   await page.route('**/*',route=>new URL(route.request().url()).origin===h.base?route.continue():route.abort());
   try{
    await page.goto(h.base+'/login.html');
    await page.getByRole('button',{name:'EN',exact:true}).click();
    await page.locator('#username').fill(data.username);
    await page.locator('#password').fill(data.password);
    await page.getByRole('button',{name:'Sign in',exact:true}).click();
    await page.waitForURL(h.base+(role==='admin'?'/admin.html':'/team'),{waitUntil:'domcontentloaded',timeout:12000});
    await page.waitForFunction(expected=>document.documentElement.lang===expected,role==='staff'?'az':'en');
    if(role==='admin')await page.waitForFunction(()=>document.querySelector('.navBtn[data-view=categories]')?.textContent.trim()==='Categories');
   }finally{await page.close();}
  }
 }finally{await browser.close();await h.close();}
});


const artifactDir=process.env.MIRPANEL_LOGIN_ARTIFACTS;
const designDir=process.env.MIRPANEL_LOGIN_DESIGNS;
const pw=process.env.MIRPANEL_PLAYWRIGHT;
const engines=await import(pw?pathToFileURL(pw).href:'playwright');
const engine=engines[process.env.MIRPANEL_LOGIN_ENGINE||'chromium'];
const launch=()=>engine.launch(engine===engines.chromium&&process.platform==='win32'?{channel:'chrome'}:{});

test('login language stays selected and checkout submits exactly once', {timeout:60000},async()=>{
 const browser=await launch();
 try{
  const host='https://mirpanel.test';
  const filenames=new Set(['login.html','login.js','panel-login.css','panel-login-language.js','mirpanel-ai-logo.svg']);
  const login=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
  await login.route('**/*',async route=>{
   const name=new URL(route.request().url()).pathname.slice(1);
   if(name==='api/login')return route.fulfill({status:401,json:{code:'INVALID_CREDENTIALS'}});
   if(!filenames.has(name)&&name!=='metal-button.css')return route.fulfill({status:404});
   const file=name==='metal-button.css'?name:'mirpanel-admin/public/'+name;
   const contentType=name.endsWith('.svg')?'image/svg+xml':name.endsWith('.css')?'text/css':name.endsWith('.js')?'text/javascript':'text/html';
   return route.fulfill({contentType:contentType+'; charset=utf-8',body:await readFile(file)});
  });
  const out=artifactDir&&designDir;
  const reference=out?await browser.newPage({reducedMotion:'reduce'}):null;
  const comparison=out?await browser.newPage({reducedMotion:'reduce'}):null;
  if(out)await mkdir(artifactDir,{recursive:true});
  async function compare(page,design,caseName,width){
   if(!out)return;
   await reference.setViewportSize({width,height:844});
   await reference.goto(pathToFileURL(join(designDir,design)).href);
   if(caseName.includes('-en'))await reference.getByRole('button',{name:'EN',exact:true}).click();
   if(caseName.includes('error'))await reference.getByRole('button',{name:'Xəta görünüşü'}).click();
   if(caseName.includes('disabled'))await reference.locator('#agree').uncheck();
   const [before,after]=await Promise.all([reference.screenshot(),page.screenshot()]);
   await comparison.setViewportSize({width:2*width,height:844});
   await comparison.setContent('<style>body{margin:0;display:flex}img{width:50%}</style>'+[before,after].map(img=>'<img src="data:image/png;base64,'+img.toString('base64')+'">').join(''));
   await comparison.screenshot({path:join(artifactDir,caseName+'-'+width+'.png')});
  }
  for(const width of [390,1280]){
   await login.setViewportSize({width,height:844});
   await login.goto(host+'/login.html');
   await login.getByRole('button',{name:'AZ',exact:true}).click();
   await compare(login,'admin-giris-dizayn.html','login-az',width);
   await login.getByRole('button',{name:'EN',exact:true}).click();
   await login.reload();
   await login.getByRole('heading',{name:'Welcome back'}).waitFor();
   assert.equal(await login.locator('#remember').isChecked(),true);
   assert.equal(await login.locator('#password').getAttribute('type'),'password');
   await login.getByRole('button',{name:'Show password'}).click();
   assert.equal(await login.locator('#password').getAttribute('type'),'text');
   await login.getByRole('button',{name:'Hide password'}).press('Enter');
   assert.equal(await login.locator('#password').getAttribute('type'),'password');
   await compare(login,'admin-giris-dizayn.html','login-en',width);
   await login.locator('#username').fill('fixture');
   await login.locator('#password').fill('Synthetic-fixture');
   await login.getByRole('button',{name:'Sign in'}).click();
   await login.getByText('Incorrect username or password. Please try again.',{exact:true}).waitFor();
   await login.locator('#username').clear();
   await login.locator('#password').clear();
   await compare(login,'admin-giris-dizayn.html','login-en-error',width);
  }
  const checkout=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
  checkout.setDefaultTimeout(10000);
  const item={productId:'qa-netflix',planIndex:0,quantity:1,termsVersion:'qa'};
  await checkout.addInitScript(line=>localStorage.setItem('mirpanel.cart.v1',JSON.stringify([line])),item);
  let posts=0;
  const submitted=[];
  const rootFiles=new Set(['metal-button.css','top-notifications.js','bell-cart.js','checkout-sounds.js','cart-ready.js','request-recovery.js','session-state.js','site-header.js','cart-store.js','cart-store.css','request-lifecycle.mjs']);
  const shell='<style>body{margin:0;background:#060607}</style><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/community-assets/shop.css"><script src="/request-recovery.js"></script><main class="shop-page" id="shopApp"></main><script type="module" src="/community-assets/shop-ui.js"></script>';
  await checkout.route('**/*',async route=>{
   const path=new URL(route.request().url()).pathname;
   const name=path.split('/').at(-1);
   if(path==='/cart-fixture')return route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><style>body{margin:0;background:#060607}</style><meta name="viewport" content="width=device-width,initial-scale=1"><script defer src="/cart-store.js"></script>'});
   if(path==='/sebet')return route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><style>body{margin:0;background:#060607}</style><meta name="viewport" content="width=device-width,initial-scale=1">'+cartPageStyle+cartPageContent+cartPageScript});
   if(path==='/odenis')return route.fulfill({contentType:'text/html; charset=utf-8',body:shell});
   if(path.endsWith('/quote'))return route.fulfill({json:{balanceCents:600,totalCents:549,items:[{...item,title:'Synthetic Netflix',planName:'1 ay',unitCents:549}]}});
   if(path.endsWith('/checkout')&&route.request().method()==='POST'){
    posts++;
    submitted.push({path,body:route.request().postDataJSON()});
    await new Promise(r=>setTimeout(r,350));
    return route.fulfill({status:403,json:{code:'CHECKOUT_EMAIL_UNVERIFIED'}});
   }
   if(path.endsWith('/wallet'))return route.fulfill({json:{accountId:'fixture',cents:600}});
   if(path==='/api/community/state')return route.fulfill({json:{profile:{id:'fixture',emailVerified:true,balanceCents:600}}});
   if(path.endsWith('/methods'))return route.fulfill({json:{methods:[]}});
   if(path.endsWith('/storefront'))return route.fulfill({json:{products:[]}});
   if(rootFiles.has(name)||path.startsWith('/community-assets/')){
    try{return route.fulfill({contentType:name.endsWith('.css')?'text/css':'text/javascript',body:await readFile(rootFiles.has(name)?name:'mirpanel-admin/community/public/'+name)});}
    catch{}
   }
   return route.fulfill({status:404});
  });
  for(const width of [390,1280]){
   await checkout.setViewportSize({width,height:844});
   await checkout.goto(host+'/cart-fixture');
   await checkout.waitForFunction(()=>window.MirpanelCart?.open);
   await checkout.evaluate(()=>window.MirpanelCart.open());
   const drawerButton=checkout.locator('.mir-cart-next.mbtn');
   await drawerButton.waitFor();
   assert.deepEqual(await drawerButton.evaluate(el=>[getComputedStyle(el).whiteSpace,Math.round(el.getBoundingClientRect().height)]),['nowrap',58]);
   await compare(checkout,'odenis-duymeleri-dizayn.html','cart-drawer',width);
   await checkout.goto(host+'/sebet');
   // The drawer's next button is replaced by the payment form; wait for the settled page, not that brief state.
   await checkout.locator('.checkout-final-submit').waitFor();
   await checkout.waitForFunction(()=>/5,49/.test(document.querySelector('.order-summary-total dd')?.textContent||''));
   assert.equal(await checkout.locator('.mir-cart-next').count(),0);
   const cartButton=checkout.locator('.mir-cart-jump');
   if(width===390){
    const style=await cartButton.evaluate(el=>[getComputedStyle(el).whiteSpace,Math.round(el.getBoundingClientRect().height)]);
    assert.deepEqual(style,['nowrap',34]);
    const bounds=await cartButton.boundingBox();
    assert(bounds.x>=0&&bounds.x+bounds.width<=width,'cart button stays inside the mobile viewport');
   }
   await compare(checkout,'odenis-duymeleri-dizayn.html','cart',width);
   await checkout.goto(host+'/odenis?mode=wallet');
   const go=checkout.locator('.checkout-final-submit');
   await go.waitFor();
   // SB-2: without the terms the button is bright, a tap asks for them and posts nothing.
   await checkout.locator('input[name="paymentMode"][value="wallet"]').check();
   await checkout.waitForFunction(()=>document.querySelector('.checkout-consent input')?.disabled===false&&document.querySelector('.checkout-final-submit')?.disabled===false);
   const disabledPosts=posts;
   await go.evaluate(button=>button.click());
   await checkout.locator('.checkout-consent-hint').waitFor();
   assert.equal(posts,disabledPosts);
   assert.equal(await go.evaluate(button=>getComputedStyle(button).opacity),'1');
   await checkout.waitForFunction(()=>{
    const button=document.querySelector('.checkout-final-submit');
    return button&&getComputedStyle(button).whiteSpace==='nowrap'&&button.getBoundingClientRect().height===58;
   },null,{timeout:10000});
   assert.equal((await go.innerText()).trim(),'Sifarişi tamamla');
   await checkout.getByRole('checkbox').waitFor();

   await checkout.locator('input[name="paymentMode"][value="wallet"]').check();
   await go.scrollIntoViewIfNeeded();
   await compare(checkout,'odenis-duymeleri-dizayn.html','checkout-disabled',width);
   await checkout.getByRole('checkbox').check();
   assert.equal(await go.isEnabled(),true);
   assert.match(await go.evaluate(button=>getComputedStyle(button).backgroundImage),/rgb\(224, 138, 0\).*rgb\(255, 244, 196\)/);
   await compare(checkout,'odenis-duymeleri-dizayn.html','checkout-active',width);
   const before=posts;
   await go.evaluate(el=>{el.click();el.click();});
   await checkout.locator('.checkout-email-block').waitFor();
   assert.equal(posts,before+1);
   const {path,body}=submitted.at(-1);
   assert.equal(path,'/api/payments/shop/checkout');
   assert.equal(body.mode,'wallet');
   assert.equal(body.consentAccepted,true);
   assert.equal(body.expectedTotalCents,549);
   assert.deepEqual(body.items.map(({productId,planIndex,quantity})=>({productId,planIndex,quantity})),[item].map(({productId,planIndex,quantity})=>({productId,planIndex,quantity})));
  }
 }finally{await browser.close();}
});
