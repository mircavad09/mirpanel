import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {chromium,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {checkoutConsentVersion} from '../mirpanel-admin/community/public/checkout-consent.js';
import {onRequest as epointPage} from '../functions/odenis/epoint/[[path]].js';
import {finalPaymentHistory,projectPaymentHistory} from '../mirpanel-admin/customer-payment-history.mjs';

const earlierBirbank='90000000-0000-4000-8000-000000000010';
let twoBirbankAttempts=false;
const stale='90000000-0000-4000-8000-000000000009';
const unrelated='90000000-0000-4000-8000-000000000008';
const ref='90000000-0000-4000-8000-000000000001',wallet='90000000-0000-4000-8000-000000000002';
const item={productId:'ordinary',planIndex:0,quantity:1,title:'Sınaq məhsulu',planName:'Sınaq paket',unitCents:549,available:null,fields:[],termsVersion:'a'.repeat(64)};
const quote={items:[item],totalCents:549,balanceCents:550};
async function expectBankPoll(condition){
  const deadline=Date.now()+12000;
  while(!condition()&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,50));
  assert(condition(),'an automatic bank observation should complete');
}
let state='pending',starts=0,debits=0,checks=0,observations=0,automaticChecks=0,method='card',previousMethod='card',opening='ready',delayQuote=false,stallSession=false,stallSelection=false,externalBack=false,bridgeHits=0,delayOpen=false;
let focusedError=null,googleConfigured=true;
const qr='https://epoint.az/wallet/pay-with-wallet/bir_bank?payload=synthetic';
const out=process.env.MIRPANEL_VISUAL_DIR||'outputs/wallet-return-recovery';fs.mkdirSync(out,{recursive:true});
const restarted='90000000-0000-4000-8000-000000000003';
const order=(id,method='wallet')=>({id,orderId:id,mode:method,state:'submitted',orderCode:'SINAQ-549',totalCents:549,paidCents:549,paymentConfirmed:true,items:[item],payment:{state:'paid'}});
const bank=http.createServer((req,res)=>{res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end('<h1>Sintetik bank səhifəsi</h1><input autocomplete="off" aria-label="Sınaq kartı"><button type="button">Ödə</button>');});
await new Promise(r=>bank.listen(0,'127.0.0.1',r));
const bankOrigin='http://127.0.0.1:'+bank.address().port;
const server=http.createServer(async(req,res)=>{
 try {
 const url=new URL(req.url,'http://fixture'),p=url.pathname;
 const json=(d,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(d));};
 let body;if(req.method==='POST'){let raw='';for await(const c of req)raw+=c;body=JSON.parse(raw||'{}');}
 if(p==='/api/community/state'){if(stallSession)return res.on('close',()=>{});return json({profile:{id:'test-basket',emailVerified:true}});}
 if(p==='/api/community/payment-history'){
  const status=state==='success'?'success':['failed','cancelled'].includes(state)?'cancelled':'pending';
  const rows=[{id:ref,title:'Sınaq məhsulu',purpose:'purchase',cents:549,method:previousMethod,status}];
  if(twoBirbankAttempts)rows.push({...rows[0],id:earlierBirbank,title:'Əvvəlki sınaq cəhdi',method:'birbank',status:'failed'});
  return json(projectPaymentHistory(finalPaymentHistory(rows),'test-basket',url.searchParams));
 }
 if(p==='/api/payments/shop/quote'){if(delayQuote)await new Promise(r=>setTimeout(r,3000));return json(quote);}
 if(p==='/api/payments/epoint/status'){
  if(url.searchParams.has('ref'))return json({purpose:'purchase',status:['failed','cancelled'].includes(state)?'failed':'pending'});
  return json({purchaseMethods:{card:true,birbank:true,'apple-pay':true,'google-pay':googleConfigured,m10:true},methods:{'apple-pay':true,'google-pay':googleConfigured,m10:true},limits:{minCents:100,maxCents:50000}});
 }
 if(p==='/api/payments/epoint/checkout')return json({method:'card',purpose:'purchase',cents:549,status:'pending',redirect:'https://epoint.az/test-isolated-bank'});
 if(p==='/api/payments/shop/epoint'&&body){assert.equal(body.expectedTotalCents,quote.totalCents);starts++;assert.equal(body.epointMethod,method);
  if(body.separateFrom){assert.equal(body.separateFrom,ref);assert.equal(body.previousPayment,undefined);return json({id:restarted,method:body.epointMethod,paymentUrl:'/odenis/epoint/odeme?ref='+restarted});}
  if(delayOpen)await new Promise(r=>setTimeout(r,900));
  if(!body.previousPayment)previousMethod=body.epointMethod;
  if(opening==='declined'){opening='ready';state='not-issued';return json({code:'PAYMENT_OPENING_DECLINED',paymentRef:ref},409);}
  if(opening==='unknown'){opening='ready';state='missing-link';return json({code:'PAYMENT_OPENING_UNKNOWN',paymentRef:ref},503);}
  if(twoBirbankAttempts&&body.previousPayment===earlierBirbank){assert.equal(body.epointMethod,'birbank');previousMethod='birbank';return json({id:ref,method:body.epointMethod,paymentUrl:'/odenis/epoint/odeme?ref='+ref,providerRedirect:qr});}
  const id=body.previousPayment?restarted:ref;if(body.previousPayment){assert.ok(['cancelled','not-issued'].includes(state));assert.equal(body.previousPayment,ref);}return json({id,method:body.epointMethod,paymentUrl:'/odenis/epoint/odeme?ref='+id,...(externalBack&&body.epointMethod==='birbank'?{providerRedirect:qr}:{})});}
 if(p==='/api/payments/shop/payment-selection'){
  if(twoBirbankAttempts&&url.searchParams.get('id')===earlierBirbank)return json({id:earlierBirbank,status:'failed',attemptClosed:true,canSwitch:true,method:'birbank',items:[item],quote,consentAccepted:true,checkoutConsentVersion});
  if(url.searchParams.get('id')===stale)return json({},404);
  if(url.searchParams.get('id')===unrelated)return json({id:unrelated,status:'pending',method:'card',items:[{...item,productId:'old-basket'}],quote});
  assert.equal(url.searchParams.get('id'),ref);
  if(url.searchParams.get('check')==='observe')observations++;
  if(url.searchParams.get('check')==='1')checks++;
  if(stallSelection&&url.searchParams.get('check')==='1')await new Promise(r=>setTimeout(r,1600));
  if(url.searchParams.get('check')==='auto'){automaticChecks++;if(state==='cancel-on-auto')state='cancelled';}
  if(state==='offline')return json({error:'Isolated provider unavailable'},503);
  if(state==='success')return json({id:ref,status:'success',items:[item]});
  const failed=['failed','cancelled','not-issued'].includes(state);
  return json({id:ref,status:failed?'failed':'pending',cancelled:state==='cancelled',openingFailed:state==='not-issued',canResume:state!=='missing-link'&&method==='card',attemptAbandoned:method!=='card',orderCode:'SINAQ',attemptClosed:failed,canSwitch:failed,canStartSeparate:!failed,method,items:[item],quote:failed?quote:null,consentAccepted:true,checkoutConsentVersion});
 }
 if(p==='/api/payments/shop/checkout'){
  if(!body)return json(order(url.searchParams.get('id'),'epoint'));
  if(focusedError)return json({code:focusedError,paymentRef:ref,shortfallCents:125},focusedError==='CHECKOUT_EMAIL_UNVERIFIED'?403:409);
  assert.equal(body.mode,'wallet');assert.equal(body.previousPayment||null,['failed','cancelled'].includes(state)?ref:null);assert.equal(body.expectedTotalCents,quote.totalCents);assert.equal(body.consentAccepted,true);
  debits++;return json(order(wallet));
 }
 if(p==='/api/payments/shop/payment-abandon'){
  assert.equal(body.id,ref);state='cancelled';return json({closed:true,status:'failed'});
 }
 if(p==='/odenis/epoint/odeme'){
  bridgeHits++;
  if(externalBack){res.writeHead(302,{Location:bankOrigin+'/test-isolated-back?method='+encodeURIComponent(method)});return res.end();}
  if(url.searchParams.has('verifyHop')){const response=epointPage({request:new Request(url)});res.writeHead(response.status,Object.fromEntries(response.headers));return res.end(await response.text());}
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end('<h1>Sınaq bank pəncərəsi</h1><p data-bank-method>'+method+'</p><button onclick="location.href=\'/odenis?paymentReturn='+ref+'\'">Ləğv et</button>');
 }
 if(p==='/odenis/epoint/ugursuz'){
  const response=epointPage({request:new Request(url)});res.writeHead(response.status,Object.fromEntries(response.headers));return res.end(await response.text());
 }
 if(p==='/odenis'||p==='/sebet'){
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(`<!doctype html><html lang="az"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link href="/community-assets/community.css" rel="stylesheet"><link href="/community-assets/shop.css" rel="stylesheet"><body class="community-page"><main id="shopApp" class="shop-page">${p==='/sebet'?'<footer data-cart-summary></footer>':''}</main><script>
   const items=${JSON.stringify([item])};
   window.MirpanelCart={apiVersion:7,set(){},clear(){},commitDraft(){},open(){if(location.pathname==='/sebet')void fetch('/api/payments/shop/quote',{method:'POST',body:JSON.stringify({items})}).then(r=>r.json()).then(quote=>document.querySelector('#shopApp').dispatchEvent(new CustomEvent('mirpanel:cart-quote',{detail:{quote,items}})));},checkout:()=>items,read:()=>items,clearPaid(){},previewRows:()=>items};
   </script><script type="module" src="/community-assets/shop-ui.js"></script></html>`);
 }
 if(p==='/cart-ready.js'){res.writeHead(200,{'Content-Type':'text/javascript'});return res.end('export async function ensureCart(){}');}
 if(p==='/profil'){
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
  return res.end(`<meta name="viewport" content="width=device-width"><main></main><script type=module>
   import {mountPayments} from '/community-assets/payment-operations.js';
   const el=(tag,attrs,...children)=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);n.append(...children);return n;};
   mountPayments({content:document.querySelector('main'),el,api:async u=>(await fetch(u)).json(),
    button:(t,fn)=>{const n=el('button',{},t);n.onclick=fn;return n;},link:(t,href)=>el('a',{href},t)});
  </script>`);
 }
 if(p.startsWith('/api/'))return json({});
 const path=p.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+p.slice(18):p.slice(1);
 if(!path||path.includes('..')||!fs.existsSync(path)||!fs.statSync(path).isFile()){res.writeHead(404);return res.end();}
 res.setHeader('Content-Type',/\.m?js$/.test(path)?'text/javascript':path.endsWith('.css')?'text/css':path.endsWith('.svg')?'image/svg+xml':'application/octet-stream');res.end(fs.readFileSync(path));
 }catch(e){res.writeHead(500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:e.message}));}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
try {
 if(process.argv.includes('--terminal-wallet')){
  const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  const userAgents={
   ios:'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',
   ipad:'Mozilla/5.0 (iPad) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',
   mac:'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15',
   android:'Mozilla/5.0 (Linux; Android 14) Chrome/141.0 Mobile Safari/537.36',
   chrome:'Mozilla/5.0 (Macintosh) Chrome/141.0 Safari/537.36'
  };
  const create=async(device)=>{
   const page=await browser.newPage({userAgent:userAgents[device],viewport:{width:390,height:844}});
   page.setDefaultTimeout(4500);
   await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
   await page.addInitScript(()=>{
    Object.defineProperty(window,'ApplePaySession',{value:{canMakePayments:()=>true}});
    Object.defineProperty(window,'PaymentRequest',{value:class{async canMakePayment(){return true;}}});
   });
   return page;
  };
  try{
   for(const [code,copy] of [
    ['CHECKOUT_EMAIL_UNVERIFIED','Sifariş vermək üçün e-poçtunuzu təsdiqləyin.'],
    ['CHECKOUT_BALANCE_INSUFFICIENT','Balansınız kifayət etmir. Çatışmayan:'],
    ['PAYMENT_PREVIOUS_PENDING','Əvvəlki kart ödənişiniz hələ açıqdır.']
   ]){
    state='pending';focusedError=code;
    const page=await create('ios');
    await page.goto(origin+'/odenis');
    await page.locator('input[value="wallet"]').check();
    await page.locator('.checkout-consent input').check();
    await page.locator('.checkout-final-submit').click();
    await page.getByText(copy,{exact:false}).first().waitFor();
    if(code==='CHECKOUT_EMAIL_UNVERIFIED')await page.getByRole('button',{name:'Təsdiq linkini yenidən göndər'}).waitFor();
    if(code==='CHECKOUT_BALANCE_INSUFFICIENT')await page.getByRole('link',{name:'Balansı artır'}).first().waitFor();
    if(code==='PAYMENT_PREVIOUS_PENDING'){
     await page.getByRole('button',{name:'Əvvəlki ödənişi ləğv et'}).click();
     await page.getByText('Ödəniş ləğv edildi. Kartdan pul tutulmayıb.',{exact:false}).waitFor();
     await page.getByRole('button',{name:'Yenidən cəhd et',exact:true}).waitFor();
    }
    await page.close();
   }
   console.log('PASS B5: checkout errors show separate copy and actions; provider closure shows retry');
   for(const [device,enabled] of [['ios',true],['ipad',true],['mac',true],['android',true],['android',false],['chrome',true]]){
    googleConfigured=enabled;
    const page=await create(device);
    await page.goto(origin+'/odenis');
    await page.getByRole('button',{name:'Daha çox göstər'}).click();
    assert.equal(await page.locator('input[value="apple-pay"]').count(),Number(['ios','ipad','mac'].includes(device)));
    assert.equal(await page.locator('input[value="google-pay"]').count(),Number(device==='android'&&enabled));
    await page.close();
   }
   console.log('PASS B6: Apple Pay DOM only in capable Safari; Google Pay DOM only with Android Chrome and configuration');
  }finally{await browser.close();}
 }else{
  for(const [engine,width,device,deviceMethods] of [[chromium,1440,'desktop',['birbank','card']],[webkit,390,'iphone',['birbank','apple-pay']],[chromium,412,'android',['birbank','google-pay','m10']]]){
  state='pending';method='card';opening='ready';const browser=await engine.launch(engine===chromium?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{});
  try{
   const ctx=await browser.newContext({viewport:{width,height:900}});
   await ctx.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.href===qr)return r.fulfill({contentType:'text/html',body:'<h1>Sintetik Birbank QR</h1>',headers:{'cache-control':'no-store'}});
    if(u.href==='https://epoint.az/test-isolated-bank')return r.fulfill({contentType:'text/html',body:'<h1>Sintetik Visa / Mastercard</h1>'});
    return [origin,bankOrigin].includes(u.origin)?r.continue():r.abort();
   });
   await ctx.addInitScript(device=>{
    Object.defineProperty(navigator,'userAgent',{get:()=>device==='android'?'Mozilla/5.0 Android Chrome':device==='iphone'?'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)':'Mozilla/5.0 Windows NT 10.0 Chrome'});
    Object.defineProperty(window,'ApplePaySession',{value:{canMakePayments:()=>true}});
    Object.defineProperty(window,'PaymentRequest',{value:class{async canMakePayment(){return true;}}});
    const set=window.setTimeout;window.setTimeout=(fn,ms,...args)=>set(fn,ms===15000?3000:ms,...args);
    const now=Date.now,started=now();Date.now=()=>started+(now()-started)*5;
   },device);
   const page=await ctx.newPage(),other=await ctx.newPage(),go=page.locator('.checkout-final-submit'),check=page.getByRole('button',{name:'Vəziyyəti yoxla',exact:true}),pending=page.getByText(/^Bankın yekun cavabı gözlənilir/);
   delayQuote=true;const start=Date.now();await page.goto(origin+'/odenis',{waitUntil:'domcontentloaded'});
   await page.locator('#mirpanel-order-summary').waitFor({timeout:2000});await page.getByText('Məbləğ və stok yoxlanılır…',{exact:true}).waitFor({timeout:2000});
   await page.locator('.checkout-choices input[value="birbank"]').waitFor({state:'attached',timeout:2000});
   console.log('Initial summary and methods while quote delayed: '+engine.name()+' '+width+' '+(Date.now()-start)+' ms');
   assert.equal(await go.isEnabled(),false);delayQuote=false;
   await page.goto(origin+'/odenis/epoint/odeme?verifyHop=1&ref='+ref);
   await page.getByRole('heading',{name:'Sintetik Visa / Mastercard'}).waitFor();
   assert.equal(page.url(),'https://epoint.az/test-isolated-bank');
   for(const failure of ['declined','unknown']){
    await page.goto(origin+'/odenis');await page.evaluate(()=>localStorage.clear());await page.reload();
    await page.locator('input[value="card"]').check();await page.locator('.checkout-consent input').check();
    const before=starts;opening=failure;await go.click();
    if(failure==='unknown'){
     await pending.waitFor();assert.equal(await go.isVisible(),true);assert.equal(await go.isEnabled(),false);assert.equal(await check.count(),0);
     assert.equal(await page.getByRole('link',{name:'Mövcud ödənişə davam et'}).count(),0);
     assert.equal(starts,before+1);
    }else{
     const retry=page.getByRole('button',{name:'Yenidən cəhd et',exact:true});
     await page.getByText(/Ödəniş səhifəsi açıla bilmədi\./).first().waitFor();await retry.waitFor();
     if(width===390)await page.locator('.checkout-choices').screenshot({path:out+'/visa-opening-retry-mobile.png'});
     await retry.click();await page.waitForURL('**/odenis/epoint/odeme?ref='+restarted);
     assert.equal(starts,before+2);
    }
   }
   await page.evaluate(()=>localStorage.clear());
   quote.balanceCents=600;
   for(const [cents,url] of [[549,'/odenis'],[550,'/odenis?paymentReturn='+stale],[549,'/odenis?paymentReturn='+unrelated],[549,'/odenis?paymentReturn='+unrelated+'&stored=1']]){
    state='pending';item.unitCents=quote.totalCents=cents;
    if(url.includes('stored=1'))await page.evaluate(({unrelated})=>localStorage.setItem('mirpanel.cart.checkout.v1',JSON.stringify({id:unrelated,cartFingerprint:JSON.stringify([['old-basket',0,null,1,null]])})),{unrelated});
    await page.goto(origin+url);
    await page.locator('input[value="wallet"]').check();
    await page.locator('.checkout-consent input').check();
    assert.equal(await go.isEnabled(),true);
    assert.equal(new URL(page.url()).searchParams.has('paymentReturn'),false);
    if(width===390&&url.includes('stored=1')){
     const dismiss=page.getByRole('button',{name:'Bildirişi bağla'});
     if(await dismiss.isVisible()){await dismiss.click();await dismiss.waitFor({state:'hidden'});}
     await go.scrollIntoViewIfNeeded();
     await page.screenshot({path:out+'/wallet-600-unblocked-mobile.png'});
    }
    const before=debits;await go.evaluate(btn=>{btn.click();btn.click();});
    await page.locator('.shop-result').waitFor();assert.equal(debits,before+1);
   }
   quote.balanceCents=550;
   item.unitCents=quote.totalCents=551;
   await page.goto(origin+'/odenis');
   await page.locator('input[value="wallet"]').check();await page.locator('.checkout-consent input').check();
   await page.getByText('0,01 ₼ çatmır',{exact:true}).waitFor();assert.equal(await go.isEnabled(),false);
   item.unitCents=quote.totalCents=549;
   method='card';state='pending';item.unitCents=quote.totalCents=299;quote.balanceCents=360;
   await page.goto(origin+'/odenis');await page.evaluate(()=>localStorage.clear());await page.reload();
   await page.locator('input[value="card"]').check();await page.locator('.checkout-consent input').check();await go.click();
   await page.getByRole('heading',{name:'Sınaq bank pəncərəsi'}).waitFor();
   await page.getByRole('button',{name:'Ləğv et',exact:true}).click();
   await pending.waitFor();
   await page.locator('input[value="wallet"]').check();
   await page.locator('.checkout-consent input').check();assert.equal(await go.isEnabled(),false);
   const beforeAuto=automaticChecks;
   state='cancel-on-auto';
   await page.getByText(/^Ödəniş uğursuz oldu/).waitFor();
   assert.ok(automaticChecks>beforeAuto);assert.equal(await go.isEnabled(),true);
   assert.match(await go.innerText(),/2,99 ₼/);assert.equal(await page.locator('.checkout-consent input').isChecked(),true);
   if(width===390){ const choices=page.locator('.checkout-choices'); await choices.screenshot({path:out+'/visa-299-wallet-360-mobile.png'}); }
   const beforeVisaDebit=debits;await go.evaluate(btn=>{btn.click();btn.click();});
   await page.locator('.shop-result').waitFor();assert.equal(debits,beforeVisaDebit+1);
   console.log('PASS '+engine.name()+' '+width+' Visa 2.99/3.60: bank cancellation verified automatically, consent/cart preserved, one wallet submission');
   item.unitCents=quote.totalCents=549;quote.balanceCents=600;
   const cartTab=await ctx.newPage();
   await cartTab.goto(origin+'/sebet');
   await cartTab.evaluate(async ({item,ref})=>{
    localStorage.setItem('mirpanel.cart.v1',JSON.stringify([item]));
    await import('/cart-store.js');
    window.MirpanelCart.useSeparateOrder(ref);
    if(window.MirpanelCart.read().length!==1)throw Error('separate basket was not copied');
    window.MirpanelCart.clearPaid();
    if(window.MirpanelCart.read().length)throw Error('paid separate basket was not cleared');
    window.MirpanelCart.useSeparateOrder(null);
    if(window.MirpanelCart.read().length!==1)throw Error('main basket was cleared by a separate payment');
    localStorage.removeItem('mirpanel.cart.v1');
   },{item,ref});
   await cartTab.close();
   const beforeMethods=debits;
   {
    method='card';state='pending';
    await page.goto(origin+'/sebet?paymentReturn='+ref);
    const newOrder=page.getByRole('link',{name:'Ayrıca yeni sifariş başlat'});
    await newOrder.waitFor();assert.equal(await go.isEnabled(),false);
    await page.locator('.checkout-consent input').check();
    await newOrder.click();await page.waitForURL(url=>url.searchParams.get('separateFrom')===ref);
    await page.locator('input[value="card"]').check();
    const consent=page.locator('.checkout-consent input');assert.equal(await consent.isChecked(),false);await consent.check();
    const before=starts;externalBack=true;await go.evaluate(btn=>{btn.click();btn.click();});
    await page.waitForURL(bankOrigin+'/test-isolated-back?method=card');
    await page.getByRole('textbox',{name:'Sınaq kartı'}).waitFor();
    assert.equal(starts,before+1);externalBack=false;
    console.log('PASS '+device+' separate cart opens a real fixture card form while the old Birbank status remains pending');
   }
   for(const selected of deviceMethods){
    method=selected;state='pending';
    twoBirbankAttempts=selected==='birbank';
    await page.goto(origin+(twoBirbankAttempts?'/sebet?paymentReturn='+earlierBirbank:'/odenis'));await page.evaluate(()=>localStorage.clear());await page.reload();
    if(['google-pay','m10'].includes(selected))await page.getByRole('button',{name:'Digər ödəniş üsulları'}).click();
    await page.locator('input[value="'+selected+'"]').check();await page.locator('.checkout-consent input').check();
    externalBack=true;
    const beforeBridge=bridgeHits;
    await go.click();
    await page.waitForURL(selected==='birbank'?qr:bankOrigin+'/test-isolated-back?method='+selected);
    await page.getByRole('heading',{name:selected==='birbank'?'Sintetik Birbank QR':'Sintetik bank səhifəsi'}).waitFor();
    if(selected==='birbank'){assert.equal(bridgeHits,beforeBridge);assert.equal(ctx.pages().length,2);console.log('DIRECT '+device+' Birbank: same-tab QR, no MirPanel bridge requested');}
    if(selected!=='birbank')assert.equal(await page.getByRole('textbox',{name:'Sınaq kartı'}).inputValue(),'');
    const beforeBack=starts;
    const safariReturn=width===390&&['birbank','apple-pay'].includes(selected);
    if(safariReturn){stallSession=true;stallSelection=true;quote.balanceCents=null;quote.balanceUnavailable=true;}
    await page.goBack();
    assert.equal(new URL(page.url()).searchParams.get('paymentReturn'),ref,'Back returns to the ID just opened, even when the checkout previously showed another attempt');
    externalBack=false;
    if(safariReturn){
     await page.locator('input[value="card"]').check({timeout:1300});
     assert.equal(await page.locator('.checkout-consent input').isChecked(),true);
     assert.equal(await go.isEnabled(),false);
     await page.evaluate(()=>window.dispatchEvent(new CustomEvent('mirpanel:account',{detail:{id:'test-basket',emailVerified:true}})));
    }
    await pending.waitFor();
    if(safariReturn){stallSession=stallSelection=false;quote.balanceCents=600;delete quote.balanceUnavailable;}
    const replacement=selected==='card'?'birbank':'card';
    await page.locator('input[value="'+replacement+'"]').check();
    assert.equal(await page.locator('input[value="'+replacement+'"]').isChecked(),true);
    assert.equal(await page.locator('.checkout-consent input').isChecked(),true);
    await go.evaluate(btn=>btn.click());
    assert.equal(starts,beforeBack,'Back with unchanged provider status must not create a payable retry');
    assert.equal(new URL(page.url()).origin,origin);
    await page.locator('input[value="'+replacement+'"]').evaluate(input=>{window.beforeBankPoll=input;});
    await page.waitForFunction(()=>window.beforeBankPoll?.isConnected&&document.querySelector('.checkout-bank-status')?.textContent.includes('yekun'));
    const observed=observations;
    await expectBankPoll(()=>observations>observed);
    assert(await page.evaluate(()=>window.beforeBankPoll.isConnected&&window.beforeBankPoll.checked));

    await other.goto(origin+'/profil');
    await other.getByRole('heading',{name:'Ödənişlərim'}).waitFor();
    if(twoBirbankAttempts){
     await other.locator('.paymentOperationRow').getByText('Uğursuz',{exact:true}).waitFor();
     assert.equal(await other.locator('.paymentOperationRow').count(),1);
     assert.match(await other.locator('.paymentOperationRow').innerText(),/Əvvəlki sınaq cəhdi/);
    }else await other.getByText('Bu seçimə uyğun əməliyyat yoxdur.').waitFor();
    assert.equal(await other.locator('[data-stat=pending]').count(),0);
    console.log('BLOCKED '+device+' '+selected+': browser Back only, unresolved attempt stays off the final history; no replacement window');
    if(width===390&&selected==='apple-pay'){
     const close=page.getByRole('button',{name:'Bildirişi bağla'});
     if(await close.isVisible())await close.click();
     await page.locator('.checkout-choices').screenshot({path:out+'/wallet-600-pending-mobile.png'});
    }
    assert.equal(await go.isVisible(),true);assert.equal(await go.isEnabled(),false);assert.equal(await check.count(),0);assert.equal(await page.getByText(/Sifariş №SINAQ/).count(),0);
    const beforeReload=checks;await page.reload();await pending.waitFor();await page.waitForFunction(()=>document.querySelector('.checkout-final-submit'));assert.ok(checks>beforeReload,'reload asks server to check now');
    await other.goto(origin+'/odenis?paymentReturn='+ref);await other.getByText(/^Bankın yekun cavabı gözlənilir/).waitFor();
    assert.equal(await other.locator('.checkout-final-submit').isEnabled(),false);
    state='offline';await page.getByText(/bankdan cavab alınmadı/i).waitFor();assert.equal(await go.isEnabled(),false);
    state='success';await other.getByRole('heading',{name:/Ödənişiniz uğurla tamamlandı/}).waitFor();
    await page.getByRole('heading',{name:/Ödənişiniz uğurla tamamlandı/}).waitFor();
    assert.equal(debits,beforeMethods);
    state='failed';await page.goto(origin+'/odenis/epoint/ugursuz?ref='+ref);
    await page.waitForURL('**/odenis?paymentReturn='+ref);
    await page.getByText(/^Ödəniş uğursuz oldu/).waitFor();assert.equal(await go.isEnabled(),true);
    await page.locator('input[value="wallet"]').check();assert.equal(await go.isEnabled(),true);
    state='pending';await page.reload();await pending.waitFor();
    method=['card','apple-pay'].includes(selected)?'birbank':'card';
    await page.locator('input[value="'+method+'"]').check();
    state='cancel-on-auto';await page.getByText(/^Ödəniş uğursuz oldu/).waitFor();
    assert.equal(await page.locator('input[value="'+method+'"]').isChecked(),true);
    assert.equal(await page.locator('.checkout-consent input').isChecked(),true);
    {
     await other.goto(origin+'/profil');
     const recent=other.locator('.paymentOperationRow').filter({hasText:'Sınaq məhsulu'});
     await recent.getByText('Uğursuz',{exact:true}).waitFor();
     assert.equal(await recent.locator('.paymentStatusCell').textContent(),'Uğursuz');
     await other.reload();
     await recent.getByText('Uğursuz',{exact:true}).waitFor();
     const close=page.getByRole('button',{name:'Bildirişi bağla'});
     if(await close.isVisible())await close.click();
     await page.screenshot({path:out+'/'+device+'-'+selected+'.png',fullPage:true});
    }
    const before=starts,clickAt=performance.now();delayOpen=true; externalBack=true;
    const openingResponse=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/payments/shop/epoint'&&r.request().method()==='POST').then(async r=>{
     assert.equal(r.status(),200);assert.equal(await r.finished(),null);return performance.now()-clickAt;
    });
    const firstPaint=await go.evaluate(btn=>{const at=performance.now();btn.click();btn.click();return new Promise(resolve=>requestAnimationFrame(()=>resolve({elapsed:performance.now()-at,text:btn.innerText})));});
    assert.match(firstPaint.text,/Ödəniş səhifəsi açılır/);assert.ok(firstPaint.elapsed<1000);
    await page.getByText('Ödəniş səhifəsi açılır…',{exact:true}).waitFor();
    assert.equal(await page.locator('.checkout-return-note').count(),0);
    await page.waitForURL(method==='birbank'?qr:bankOrigin+'/test-isolated-back?method='+method);
    delayOpen=false;
    await page.getByRole('heading',{name:method==='birbank'?'Sintetik Birbank QR':'Sintetik bank səhifəsi'}).waitFor();
    if(method==='card')await page.getByRole('textbox',{name:'Sınaq kartı'}).waitFor();
    externalBack=false;
    const windowMs=performance.now()-clickAt,responseMs=await openingResponse;
    console.log('TIMING '+device+' '+selected+' → '+method+': first paint '+Math.round(firstPaint.elapsed)+'ms; checkout response '+Math.round(responseMs)+'ms; synthetic bank window '+Math.round(windowMs)+'ms (900ms provider fixture)');
    assert.equal(starts,before+1);
    console.log('PASS '+engine.name()+' '+width+' '+selected+': pending, reload, automatic check, connection error, late success in two tabs, failure, confirmed cancellation and one correct retry');
   }
  }finally{await browser.close();}
 }
 assert.equal(debits,15);assert.equal(starts,29);
 }
}finally{for(const listener of [server,bank]){listener.closeAllConnections();await new Promise(r=>listener.close(r));}}
