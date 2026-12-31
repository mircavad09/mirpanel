import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {onRequest} from '../../functions/odenis/epoint/[[path]].js';

test('purchase success offers one gold link to orders and omits credentials shortcut',async()=>{
 const html=await onRequest({request:new Request('https://fixture.test/odenis/epoint/ugurlu')}).text();
 assert.doesNotMatch(html,/Kodlarım|data-epoint-codes/);
 assert.match(html,/data-epoint-orders hidden>.*Sifarişlərimə bax/);
 const external=await readFile('mirpanel-admin/community/public/epoint-return.js','utf8');
 assert.match(external,/orderChatDestination\(orderURL,d.orderCode\)/);
 assert.match(external,/orderURL='\/profil\?tab=sifarislerim'/);
 const local=await readFile('mirpanel-admin/community/public/shop-ui.js','utf8');
 assert.doesNotMatch(local,/Sifarişlərimə qayıt|shop-result-action--codes/);
});

import {pathToFileURL} from 'node:url';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';

test('gold cart, checkout and both success views preserve payment request and navigation contracts',{timeout:90000},async()=>{
 const browserModule=process.env.MIRPANEL_PLAYWRIGHT;
 const {chromium}=await import(browserModule?pathToFileURL(browserModule).href:'playwright');
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 const out=process.env.MIRPANEL_PAYMENT_GOLD_ARTIFACTS;
 const design=process.env.MIRPANEL_PAYMENT_GOLD_DESIGN;
 if(out)await mkdir(out,{recursive:true});
 const host='https://mirpanel.test',ref='90000000-0000-4000-8000-000000000003';
 const item={productId:'qa-netflix',planIndex:0,quantity:1,termsVersion:'qa'};
 const line={...item,title:'Netflix Şəxsi',planName:'1 aylıq',unitCents:349};
 const quote={balanceCents:600,totalCents:349,items:[line]};
 const posted=[];
 const page=await browser.newPage();
 page.setDefaultTimeout(6000);
 await page.addInitScript(({item})=>{
  localStorage.setItem('mirpanel.cart.v1',JSON.stringify([item]));
  window.ApplePaySession={canMakePayments:()=>true};
  window.PaymentRequest=class{async canMakePayment(){return true;}};
  Object.defineProperty(navigator,'userAgent',{value:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'});
 },{item});
 const shell=content=>'<!doctype html><html lang="az"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#08090b;color:white}</style>'+content;
 const checkoutShell=shell('<link rel="stylesheet" href="/community-assets/shop.css"><script src="/request-recovery.js"></script><main class="shop-page" id="shopApp"></main><script type="module" src="/community-assets/shop-ui.js"></script>');
 await page.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url()),p=url.pathname;
  if(p==='/cart-fixture')return route.fulfill({contentType:'text/html; charset=utf-8',body:shell('<script defer src="/cart-store.js"></script>')});
  if(p==='/odenis')return route.fulfill({contentType:'text/html; charset=utf-8',body:checkoutShell});
  if(p==='/odenis/epoint/ugurlu'){
   const html=await onRequest({request:new Request(url)}).text();
   return route.fulfill({contentType:'text/html; charset=utf-8',body:html});
  }
  if(p==='/profil')return route.fulfill({body:'Sifarişlərim'});
  if(p.endsWith('/quote'))return route.fulfill({json:quote});
  if(p.endsWith('/wallet'))return route.fulfill({json:{accountId:'fixture',cents:600}});
  if(p==='/api/community/state')return route.fulfill({json:{profile:{id:'fixture',emailVerified:true,balanceCents:600}}});
  if(p==='/api/payments/epoint/status')return route.fulfill({json:{status:'success',purpose:'purchase',cents:349,orderId:ref,
   orderCode:'DEMO-9001',deliveryStatus:'completed',purchaseMethods:{card:true,birbank:true,'apple-pay':true}}});
  if(p.startsWith('/api/')&&request.method()==='POST'&&/\/(?:epoint|checkout)$/.test(p)){
   posted.push({p,body:request.postDataJSON()});
   return route.fulfill({status:503,json:{error:'Sintetik ödəniş dayandırıldı'}});
  }
  if(p.endsWith('/checkout')&&url.searchParams.get('id')===ref)return route.fulfill({json:{id:ref,mode:'wallet',state:'submitted',items:[line],paymentConfirmed:true,
   orderCode:'DEMO-9001',paidCents:349,totalCents:349,deliverySummary:{ready:true,deliveryIds:[ref]}}});
  if(p.startsWith('/api/'))return route.fulfill({json:{methods:[],products:[]}});
  const filename=p.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+p.slice(18):p.slice(1);
  if(!/^[a-zA-Z0-9_/.\\-]+\.(?:m?js|css|svg)$/.test(filename)||filename.includes('..'))return route.fulfill({status:404});
  try{return route.fulfill({contentType:p.endsWith('.css')?'text/css':p.endsWith('.svg')?'image/svg+xml':'text/javascript',body:await readFile(filename)});}
  catch{return route.fulfill({status:404});}
 });
 const screenshot=async(name,width,element=page)=>{if(out)await element.screenshot({path:join(out,name+'-'+width+'.png')});};
 const gold=async button=>{
  await button.waitFor();
  const props=await button.evaluate(el=>{const css=getComputedStyle(el);return {color:css.color,gradient:css.backgroundImage,height:el.getBoundingClientRect().height};});
  assert.equal(props.color,'rgb(26, 19, 0)');
  assert.match(props.gradient,/rgb\(224, 138, 0\).*rgb\(255, 244, 196\)/);
  assert.equal(props.height,58);
 };
 try{
  if(design&&out){
   const reference=await browser.newPage({viewport:{width:1280,height:880}});
   await reference.goto(pathToFileURL(design).href);
   await reference.screenshot({path:join(out,'design-reference.png'),fullPage:true});
   await reference.close();
  }
  for(const width of [390,1280]){
   await page.setViewportSize({width,height:900});
   await page.goto(host+'/cart-fixture');
   await page.waitForFunction(()=>window.MirpanelCart?.open);
   await page.evaluate(()=>window.MirpanelCart.open());
   const cart=page.locator('.mir-cart-next');
   await page.waitForFunction(()=>!document.querySelector('.mir-cart-next')?.disabled&&!!document.querySelector('.mir-cart-next'));
   await gold(cart);
   await screenshot('cart',width,page.locator('.mir-cart-drawer'));
   await cart.click();await page.waitForURL(host+'/odenis');
   const submit=page.locator('.checkout-final-submit'),terms=page.locator('.checkout-consent input');
   // The page is drawn from the cart first and again, with a new button, when the quote is confirmed. Measure that last one.
   await page.waitForFunction(()=>document.querySelector('.checkout-consent input')?.disabled===false&&document.querySelector('.checkout-final-submit')?.disabled===false);
   await terms.waitFor();await page.waitForFunction(()=>document.querySelector('.checkout-final-submit .mbtn-lock'));await gold(submit);
   // SB-2: only the terms are missing, so the button is bright; a tap asks for them and posts nothing.
   assert.equal(await submit.evaluate(el=>getComputedStyle(el).opacity),'1');
   const before=posted.length;
   await submit.evaluate(el=>el.click());
   await page.locator('.checkout-consent-hint').waitFor();await page.waitForTimeout(300);
   assert.equal(posted.length,before);
   await submit.scrollIntoViewIfNeeded();await screenshot('checkout-terms',width);
   await terms.check();
   await screenshot('checkout',width);
   for(const method of ['wallet','card','apple-pay','birbank']){
    const toggle=page.locator('.checkout-other-toggle');
    const radio=page.locator('input[name=paymentMode][value="'+method+'"]');
    if(!await radio.isVisible()&&await toggle.isVisible()&&await toggle.getAttribute('aria-expanded')==='false')await toggle.click();
    await radio.evaluate(el=>el.click());
    await page.waitForFunction(()=>!document.querySelector('.checkout-final-submit').disabled);
    await gold(submit);
    const index=posted.length;
    await submit.evaluate(el=>{el.click();el.click();});
    await page.waitForFunction(()=>!document.querySelector('.checkout-final-submit').disabled);
    assert.equal(posted.length,index+1);
    const {p,body}=posted[index];
    assert.equal(p,'/api/payments/shop/'+(method==='wallet'?'checkout':'epoint'));
    assert.equal(body.mode,method==='wallet'?'wallet':'epoint');
    assert.equal(body.epointMethod,method==='wallet'?undefined:method);
    assert.equal(body.consentAccepted,true);
    assert.equal(body.expectedTotalCents,349);
    assert.equal(body.items[0].productId,item.productId);
   }
   for(const [surface,path] of [['epoint','/odenis/epoint/ugurlu?ref='+ref],['wallet','/odenis?completed='+ref]]){
    await page.goto(host+path);
    await page.getByRole('heading',{name:'Ödənişiniz uğurla tamamlandı!'}).waitFor();
    const orders=page.getByRole('link',{name:'Sifarişlərimə bax',exact:true});
    assert.equal(await page.getByRole('link',{name:'Kodlarım',exact:true}).count(),0);
    assert.equal(await orders.getAttribute('href'),'/profil?tab=sifarislerim&order=DEMO-9001&chatOrder=DEMO-9001');
    await gold(orders);
    assert.equal(await orders.locator('.payment-gold-arrow').evaluate(el=>{
     const a=el.getBoundingClientRect(),b=el.parentElement.getBoundingClientRect();
     return Math.round(b.right-a.right);
    }),11);
    await page.getByText('Hesab məlumatlarınız hazırdır. Sifarişlərim bölməsində görə bilərsiniz.',{exact:true}).waitFor();
    const badge=page.locator('.shop-result-badge');
    assert.equal(await badge.evaluate(el=>getComputedStyle(el,'::before').animationName),'payment-confirm-ring');
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.equal(await badge.evaluate(el=>getComputedStyle(el,'::before').display),'none');
    assert.equal(await badge.locator('svg path').evaluate(el=>getComputedStyle(el).strokeDashoffset),'0px');
    await screenshot('success-'+surface,width);
    await page.emulateMedia({reducedMotion:'no-preference'});
    await orders.click();await page.waitForURL('**/profil?tab=sifarislerim&order=DEMO-9001&chatOrder=DEMO-9001');
   }
  }
 }finally{await browser.close();}
});
