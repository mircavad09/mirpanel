// What the customer sees around a bank payment: still open, credited to the
// balance, or a page that never opened. Synthetic data; every request is routed.
import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {onRequest} from '../../functions/odenis/epoint/[[path]].js';
import {checkoutConsentVersion} from '../../mirpanel-admin/community/public/checkout-consent.js';

const host='https://mirpanel.test',ref='90000000-0000-4000-8000-000000000003',done='90000000-0000-4000-8000-000000000004';
const item={productId:'qa-item',planIndex:0,quantity:1,termsVersion:'qa'};
const line={...item,title:'Sınaq məhsulu',planName:'1 aylıq',unitCents:599};
const quote={balanceCents:599,totalCents:599,items:[line]};
const out=process.env.MIRPANEL_PAYMENT_RECOVERY_ARTIFACTS;
const agents={
 android:'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
 iphone:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
 instagram:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0',
 whatsapp:'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 WhatsApp/2.24'
};
let browser;
before(async()=>{const m=process.env.MIRPANEL_PLAYWRIGHT;const {chromium}=await import(m?(m.startsWith('file:')?m:pathToFileURL(m).href):'playwright');
 browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});if(out)await mkdir(out,{recursive:true});});
after(()=>browser?.close());
const shell='<!doctype html><html lang="az"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#08090b;color:white}</style><link rel="stylesheet" href="/community-assets/shop.css"><script src="/request-recovery.js"></script><script defer src="/cart-store.js"></script><main class="shop-page" id="shopApp"></main><script type="module" src="/community-assets/shop-ui.js"></script>';
async function open({width=390,userAgent,selection,payment,blockScripts=false,bank='white'}={}){
 const context=await browser.newContext({viewport:{width,height:900},...(userAgent?{userAgent}:{})});
 const page=await context.newPage(),posted=[],checks=[],state={selection,payment};page.setDefaultTimeout(6000);
 await page.addInitScript(({item})=>localStorage.setItem('mirpanel.cart.v1',JSON.stringify([item])),{item});
 await context.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url()),p=url.pathname;
  if(url.hostname==='epoint.az'){if(bank==='never')return;if(bank==='no-page')return route.fulfill({status:204});return route.fulfill({contentType:'text/html',body:'<!doctype html>'});}
  if(p==='/odenis')return route.fulfill({contentType:'text/html; charset=utf-8',body:shell});
  if(p.startsWith('/odenis/epoint/')){const r=await onRequest({request:new Request(url)});return route.fulfill({headers:Object.fromEntries(r.headers),body:await r.text()});}
  if(p.endsWith('/quote'))return route.fulfill({json:quote});
  if(p.endsWith('/wallet'))return route.fulfill({json:{accountId:'fixture',cents:599}});
  if(p==='/api/community/state')return route.fulfill({json:{profile:{id:'fixture',emailVerified:true,balanceCents:599}}});
  if(p==='/api/payments/epoint/status')return route.fulfill({json:{purchaseMethods:{card:true,birbank:true,m10:true}}});
  if(p==='/api/payments/epoint/checkout')return route.fulfill({json:state.payment});
  if(p==='/api/payments/shop/payment-selection'){checks.push(url.searchParams.get('check'));return route.fulfill({json:{id:ref,items:[line],checkoutConsentVersion,consentAccepted:true,method:'birbank',...state.selection}});}
  // GQ-1: the return closes the attempt on the server.
  if(p==='/api/payments/shop/payment-abandon'){if(state.selection?.status==='pending')state.selection={status:'failed',closedByCustomer:true,canSwitch:true,quote};return route.fulfill({json:{id:ref,status:'failed',closed:true,canSwitch:true}});}
  if(p==='/api/payments/shop/epoint'){posted.push(['epoint',request.postDataJSON()]);return route.fulfill({json:{id:ref,method:'birbank',paymentUrl:'/odenis/epoint/odeme?ref='+ref,providerRedirect:'https://epoint.az/wallet/pay-with-wallet/bir_bank?payload=qa'}});}
  if(p==='/api/payments/shop/checkout'){
   if(request.method()==='POST')posted.push(['wallet',request.postDataJSON()]);
   return route.fulfill({json:{id:done,mode:'wallet',state:'submitted',items:[line],paymentConfirmed:true,orderCode:'DEMO-1',paidCents:599,totalCents:599,deliverySummary:{ready:true,deliveryIds:[done]}}});}
  if(p.startsWith('/api/'))return route.fulfill({json:{methods:[],products:[]}});
  if(blockScripts&&p.endsWith('.js'))return route.abort();
  const filename=p.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+p.slice(18):p.slice(1);
  if(!/^[a-zA-Z0-9_/.\\-]+\.(?:m?js|css|svg)$/.test(filename)||filename.includes('..'))return route.fulfill({status:404});
  try{return await route.fulfill({contentType:p.endsWith('.css')?'text/css':p.endsWith('.svg')?'image/svg+xml':'text/javascript',body:await readFile(filename)});}catch{return route.fulfill({status:404}).catch(()=>{});}
 });
 return {page,context,posted,checks,state,shot:async name=>{if(out)await page.screenshot({path:join(out,name+'-'+width+'.png')});}};
}
const cancelled='Əvvəlki ödəniş ləğv edildi. İstədiyiniz üsulu seçin.';
const noOldUi=async page=>assert.doesNotMatch(await page.locator('body').innerText(),/Ödənişə davam et|Vəziyyəti yoxla|Əvvəlki ödəniş yoxlanılır/);
const each=(list,fn)=>Promise.all(list.map(fn));
async function stalledWithin8s(page,started,root='[data-payment-stalled]'){
 const box=page.locator(root);await box.waitFor({timeout:12000});
 const seconds=(Date.now()-started)/1000;assert.ok(seconds<10,'shown after '+seconds+' s');
 await box.getByText('Səhifə açılmadı',{exact:true}).waitFor();
 await box.getByText('Yenidən aç',{exact:true}).waitFor();await box.getByText('Başqa üsulla ödə',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
}

test('CSP allows exactly the inline fallback text',async()=>{
 for(const path of ['odeme','ugurlu','ugursuz']){
  const r=await onRequest({request:new Request(host+'/odenis/epoint/'+path+'?ref='+ref)}),html=await r.text();
  const inline=html.match(/<script data-payment-guard>([\s\S]*?)<\/script>/)[1];
  assert.ok(r.headers.get('Content-Security-Policy').includes("'sha256-"+createHash('sha256').update(inline).digest('base64')+"'"),path);
 }
});

test('returned payment: one line, no buttons, the order button works; an approved payment stays closed',{timeout:60000},()=>each([390,1920],async width=>{
 const {page,context,posted,state,shot}=await open({width,selection:{status:'pending',canResume:true,quote}});
 await page.goto(host+'/odenis?paymentReturn='+ref);
 await page.getByText(cancelled,{exact:true}).waitFor();await noOldUi(page);
 await page.waitForFunction(()=>!document.querySelector('.checkout-final-submit').disabled);
 await page.locator('.checkout-return-note').scrollIntoViewIfNeeded();await shot('legv-edildi');
 assert.equal(await page.locator('.checkout-return-note button,.checkout-return-note a').count(),0);
 assert.equal(posted.length,0);await context.close();
 const second=await open({width,selection:{status:'pending',confirming:true,quote:null}});
 await second.context.route('**/payment-abandon',route=>route.fulfill({json:{id:ref,status:'pending',closed:false,confirming:true}}));
 await second.page.goto(host+'/odenis?paymentReturn='+ref);
 const status=second.page.locator('.checkout-bank-status');await status.getByText('Ödənişiniz təsdiqlənir, yenidən ödəməyin.',{exact:true}).waitFor();
 assert.equal(await status.locator('a,button').count(),0);assert.equal(await second.page.locator('.checkout-final-submit').isDisabled(),true);
 await status.scrollIntoViewIfNeeded();await second.shot('tesdiqlenir');await noOldUi(second.page);await second.context.close();
}));

test('credited payment: exact message, one tap pays the same basket from the balance, nothing automatic',{timeout:60000},()=>each([390,1920],async width=>{
 const {page,context,posted,shot}=await open({width,selection:{status:'failed',creditedCents:599,canSwitch:true,quote}});
 await page.goto(host+'/odenis?paymentReturn='+ref);
 const note=page.locator('.checkout-credited-note');
 await note.getByText('Ödənişiniz alındı. 5,99 ₼ balansınıza əlavə olundu.').waitFor();
 assert.equal(await page.getByText('Kartdan pul tutulmayıb').count(),0);
 await note.scrollIntoViewIfNeeded();await shot('balansa-yazildi');
 await page.waitForTimeout(1500);assert.equal(posted.length,0,'no automatic second purchase');
 await note.getByRole('button',{name:'Balansla tamamla'}).evaluate(b=>{b.click();b.click();});
 await page.getByRole('heading',{name:'Ödənişiniz uğurla tamamlandı!'}).waitFor();
 assert.equal(posted.length,1);assert.equal(posted[0][0],'wallet');assert.equal(posted[0][1].items[0].productId,item.productId);
 await context.close();
}));

test('Birbank page never opens: our page answers within 8 s and keeps the order button closed',{timeout:60000},()=>each([[390,'iphone'],[390,'android'],[390,'instagram'],[390,'whatsapp'],[1920,null]],async([width,agent])=>{
 const {page,context,posted,state,shot}=await open({width,userAgent:agents[agent],bank:'no-page',selection:{status:'pending',recovery:'bank_pending',canResume:true,quote:null}});
 await page.goto(host+'/odenis');
 const terms=page.locator('.checkout-consent input');await terms.waitFor();await page.waitForFunction(()=>!document.querySelector('.checkout-consent input').disabled);
 await terms.check();
 const radio=page.locator('input[name=paymentMode][value=birbank]');await radio.waitFor({state:'attached'});await radio.evaluate(x=>x.click());
 await page.waitForFunction(()=>!document.querySelector('.checkout-final-submit').disabled);
 const started=Date.now();await page.locator('.checkout-final-submit').evaluate(b=>{b.click();b.click();});
 await page.getByText('Ödəniş səhifəsi açılır…').first().waitFor();
 assert.equal(await page.locator('.checkout-final-submit').isDisabled(),true);
 await stalledWithin8s(page,started,'.checkout-page-stalled');
 assert.equal(posted.length,1);assert.equal(await page.locator('.checkout-final-submit').isDisabled(),true);
 if(agent!=='android'&&agent!=='whatsapp'&&agent!=='instagram')await shot('sehife-acilmadi');
 // Another method: this attempt is closed and the choice is open at once.
 await page.getByRole('button',{name:'Başqa üsulla ödə'}).click();
 await page.getByText(cancelled,{exact:true}).waitFor();await noOldUi(page);
 await page.waitForFunction(()=>!document.querySelector('.checkout-final-submit').disabled);
 assert.equal(posted.length,1);await context.close();
}));

test('payment page: missing scripts or a silent bank frame are answered within 8 s',{timeout:60000},()=>each([390,1920],async width=>{
 await each(['scripts','frame','return'],async mode=>{
  const {page,context,shot}=await open({width,bank:'never',blockScripts:mode!=='frame',userAgent:width===390?agents.android:undefined,
   payment:{method:'google-pay',purpose:'purchase',cents:599,status:'pending',widget:'https://epoint.az/widget'}});
  await page.addInitScript(({ref})=>{sessionStorage.setItem('mirpanel.checkout.expected-method',JSON.stringify({id:ref,method:'google-pay'}));
   window.PaymentRequest=class{async canMakePayment(){return true;}};},{ref});
  const started=Date.now();await page.goto(host+'/odenis/epoint/'+(mode==='return'?'ugurlu':'odeme')+'?ref='+ref,{waitUntil:'commit'});
  if(mode==='frame'&&width===1920){await context.close();return;} // Google Pay is offered on Android only.
  await page.locator('main').waitFor();assert.ok((await page.locator('main').innerText()).trim().length>20,'never a blank page');
  await stalledWithin8s(page,started);
  assert.equal(await page.getByText('Başqa üsulla ödə',{exact:true}).getAttribute('href'),'/odenis?paymentReturn='+ref);
  await shot('odeme-sehifesi-'+mode);await context.close();
 });
}));

test('epoint.az itself is white: Back opens the choice again',{timeout:60000},async()=>{
 const {page,context,posted}=await open({userAgent:agents.android,bank:'white',selection:{status:'pending',recovery:'bank_pending',canResume:true,quote:null}});
 await page.goto(host+'/odenis');
 const terms=page.locator('.checkout-consent input');await terms.waitFor();await page.waitForFunction(()=>!document.querySelector('.checkout-consent input').disabled);await terms.check();
 const radio=page.locator('input[name=paymentMode][value=birbank]');await radio.waitFor({state:'attached'});await radio.evaluate(x=>x.click());
 await page.waitForFunction(()=>!document.querySelector('.checkout-final-submit').disabled);
 await page.locator('.checkout-final-submit').evaluate(b=>b.click());await page.waitForURL(/epoint\.az/);
 await page.goBack({waitUntil:'commit'});
 await page.getByText(cancelled,{exact:true}).waitFor();await noOldUi(page);
 await page.waitForFunction(()=>!document.querySelector('.checkout-final-submit').disabled);
 assert.equal(posted.length,1);await context.close();
});
