// GQ-1, what the customer sees after coming back from the bank: every method is
// open at once, one line of text, no old buttons. Synthetic data; all routed.
import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {onRequest} from '../../functions/odenis/epoint/[[path]].js';
import {checkoutConsentVersion} from '../../mirpanel-admin/community/public/checkout-consent.js';

const host='https://mirpanel.test',cancelled='Əvvəlki ödəniş ləğv edildi. İstədiyiniz üsulu seçin.',confirming='Ödənişiniz təsdiqlənir, yenidən ödəməyin.';
const uuid=n=>'90000000-0000-4000-8000-'+String(n).padStart(12,'0');
const line={productId:'qa-item',planIndex:0,quantity:1,termsVersion:'qa',title:'Sınaq məhsulu',planName:'1 aylıq',unitCents:599};
const quote={balanceCents:1200,totalCents:599,items:[line]};
const old=/Ödənişə davam et|Vəziyyəti yoxla|Əvvəlki ödəniş yoxlanılır|Əvvəlki ödənişin nəticəsi|nəticəsini yoxla/;
const iphone='Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1';
const out=process.env.MIRPANEL_RETURN_ARTIFACTS;let phone,desktop;
before(async()=>{const m=process.env.MIRPANEL_PLAYWRIGHT,{webkit,chromium}=await import(m?(m.startsWith('file:')?m:pathToFileURL(m).href):'playwright');
 [phone,desktop]=await Promise.all([webkit.launch(),chromium.launch(process.platform==='win32'?{channel:'chrome'}:{})]);if(out)await mkdir(out,{recursive:true});});
after(()=>Promise.all([phone?.close(),desktop?.close()]));
const html=body=>'<!doctype html><html lang="az"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>*{box-sizing:border-box}body{margin:0;background:#08090b;color:white}</style><link rel="stylesheet" href="/community-assets/shop.css">'+body;
const shell=html('<script src="/request-recovery.js"></script><script defer src="/cart-store.js"></script><main class="shop-page" id="shopApp"></main><script type="module" src="/community-assets/shop-ui.js"></script>');
// A small server model: attempts are closed by the return, or by the next payment.
async function open({wide=false,abandon='close',abandonDelay=0,balanceDelay=0,quoteDelay=0,noBalance=false}={}){
 const context=await (wide?desktop:phone).newContext(wide?{viewport:{width:1280,height:900}}:{viewport:{width:390,height:844},userAgent:iphone,hasTouch:true,isMobile:true});
 const page=await context.newPage(),attempts=new Map(),paid=[],signals=[],closes=[],errors=[],state={abandon,topup:null};let serial=0;page.setDefaultTimeout(7000);
 page.on('pageerror',e=>errors.push(e.message));
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const view=a=>({id:a.id,items:[line],method:a.method,checkoutConsentVersion,consentAccepted:true,...(a.state==='open'?{status:'pending',canResume:true,quote:{...quote}}:a.state==='confirming'?{status:'pending',confirming:true,quote:null}:a.state==='paid'?{status:'success'}:{status:'failed',closedByCustomer:true,canSwitch:true,quote:{...quote}})});
 const close=a=>{if(!a)return {};if(a.state==='open'){if(state.abandon==='paid')a.state='paid';else if(state.abandon==='confirming')a.state='confirming';else a.state='closed';}
  return a.state==='paid'?{id:a.id,status:'success',closed:false}:a.state==='confirming'?{id:a.id,status:'pending',closed:false,confirming:true}:{id:a.id,status:'failed',closed:true,closedByCustomer:true,canSwitch:true,purpose:a.purpose};};
 await context.addInitScript(()=>{window.ApplePaySession=class{static canMakePayments(){return true;}static supportsVersion(){return true;}};});
 await context.addInitScript(({item})=>{if(!localStorage.getItem('mirpanel.cart.v1'))localStorage.setItem('mirpanel.cart.v1',JSON.stringify([item]));},{item:{productId:line.productId,planIndex:0,quantity:1,termsVersion:'qa'}});
 await context.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url()),p=url.pathname,json=(value,status=200)=>route.fulfill({status,json:value}).catch(()=>{}),body=()=>request.postDataJSON();
  if(url.hostname==='epoint.az')return route.fulfill({contentType:'text/html',body:'<!doctype html><button id="ok" onclick="parent.postMessage({status:\'success\'},\'*\')">Apple Pay</button>'});
  if(p==='/odenis')return route.fulfill({contentType:'text/html; charset=utf-8',body:shell});
  if(p==='/topup')return route.fulfill({contentType:'text/html; charset=utf-8',body:html(`<main class="shop-page"><section id="f"></section></main><script type="module">
   import {mountWalletSelection} from '/community-assets/wallet-selection.js';
   const el=(t,x,c)=>{const n=document.createElement(t);if(x)n.textContent=x;if(c)n.className=c;return n;},button=(x,f)=>{const b=el('button',x);b.type='button';b.onclick=f;return b;},form=document.getElementById('f');
   await mountWalletSelection({form,accountId:'fixture',getCents:()=>700,signal:new AbortController().signal,el,button,deviceSupports:async()=>true,
    walletTile:(m,pick,off)=>{const tile=button(m,pick);tile.dataset.method=m;tile.disabled=!!off;form.append(tile);return {tile};},
    request:async(path,o)=>{const r=await fetch('/api/payments/epoint/'+path,o),d=await r.json();if(!r.ok)throw Object.assign(Error(d.error),{status:r.status});return d;}});
   document.body.dataset.ready='1';</script>`)});
  if(p.startsWith('/odenis/epoint/')){const r=await onRequest({request:new Request(url)});return route.fulfill({headers:Object.fromEntries(r.headers),body:await r.text()});}
  if(p==='/api/payments/shop/payment-abandon'||p==='/api/payments/epoint/leave'){const id=body().id||body().ref;closes.push(id);if(abandonDelay)await wait(abandonDelay);if(state.abandon==='offline')return route.abort().catch(()=>{});return json(close(attempts.get(id)));}
  if(p==='/api/payments/shop/payment-selection'){const a=attempts.get(url.searchParams.get('id'));return a?json(view(a)):json({error:'yoxdur'},404);}
  if(p==='/api/payments/epoint/widget-issue'){signals.push(body());const a=attempts.get(body().ref);if(body().code==='confirmed'&&a?.state==='open')a.state='confirming';return json({ok:true});}
  if(p==='/api/payments/epoint/checkout'||p==='/api/payments/epoint/status'&&url.searchParams.get('ref')){const a=attempts.get(url.searchParams.get('ref'));if(!a)return json({},404);
   return json({method:a.method,purpose:a.purpose,cents:599,state:'ready',status:a.state==='paid'?'success':a.state==='closed'?'failed':'pending',...(a.state==='closed'?{closedByCustomer:true,attemptAbandoned:true}:{}),...(a.state==='confirming'?{confirming:true}:{}),
    ...(a.state==='paid'?{orderId:uuid(900),orderCode:'DEMO-1',balanceCents:1900,deliveryStatus:'completed'}:{}),...(a.state==='open'?a.method==='apple-pay'?{widget:'https://epoint.az/widget'}:{redirect:'https://epoint.az/pay'}:{})});}
  if(p==='/api/payments/epoint/status')return json({enabled:true,methods:{card:true,birbank:true,'apple-pay':true},purchaseMethods:{card:true,birbank:true,'apple-pay':true},limits:{minCents:100,maxCents:50000}});
  if(p==='/api/payments/shop/epoint'||p==='/api/payments/epoint/start'){
   const b=body(),purpose=p.endsWith('/start')?'topup':'purchase';for(const a of attempts.values()){const left=close(a);if(left.confirming)return json({error:confirming,code:'PAYMENT_PREVIOUS_PENDING',paymentRef:a.id},409);}
   const id=purpose==='topup'?b.requestId:uuid(++serial);attempts.set(id,{id,method:b.epointMethod||b.method,state:'open',purpose,previous:b.previousPayment});
   return json(purpose==='topup'?{state:'ready'}:{id,method:b.epointMethod,paymentUrl:'/odenis/epoint/odeme?ref='+id});}
  if(p==='/api/payments/shop/checkout'){
   if(request.method()==='POST'){for(const a of attempts.values())if(close(a).confirming)return json({error:confirming,code:'PAYMENT_PREVIOUS_PENDING',paymentRef:a.id},409);paid.push(body());}
   return json({id:uuid(901),mode:request.method()==='POST'?'wallet':'epoint',state:'submitted',items:[line],paymentConfirmed:true,orderCode:'DEMO-1',paidCents:599,totalCents:599,deliverySummary:{ready:true,deliveryIds:[uuid(902)]}});}
  if(p.endsWith('/quote')){if(quoteDelay)await wait(quoteDelay);return json(noBalance?{totalCents:599,items:[line],balanceUnavailable:true}:quote);}
  if(p==='/api/payments/shop/wallet'){if(balanceDelay)await wait(balanceDelay);return json({accountId:'fixture',cents:1200});}
  if(p==='/api/community/state')return json({profile:{id:'fixture',emailVerified:true,...(noBalance?{}:{balanceCents:1200})}});
  if(p.startsWith('/api/'))return json({methods:[],products:[]});
  const file=p.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+p.slice(18):p.slice(1);
  if(!/^[a-zA-Z0-9_/.\\-]+\.(?:m?js|css|svg)$/.test(file)||file.includes('..'))return route.fulfill({status:404,body:''});
  try{return await route.fulfill({contentType:file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':'text/javascript',body:await readFile(file)});}catch{return route.fulfill({status:404,body:''}).catch(()=>{});}
 });
 const seen=[];await page.exposeFunction('seenText',text=>{seen.push(text);});
 await context.addInitScript(source=>{const re=new RegExp(source);new MutationObserver(()=>{const m=re.exec(document.body?.innerText||'');if(m)void window.seenText?.(m[0]);}).observe(document,{childList:true,subtree:true,characterData:true});},old.source);
 return {page,context,attempts,paid,signals,closes,errors,seen,state,
  // Like a finger: only an open tile can be chosen.
  choose:method=>page.waitForFunction(m=>{const x=document.querySelector('input[name=paymentMode][value="'+m+'"]');if(!x||x.disabled)return false;x.click();return x.checked;},method),
  ready:()=>page.waitForFunction(()=>document.querySelector('.checkout-final-submit')?.disabled===false),
  submit:()=>page.locator('.checkout-final-submit').evaluate(b=>b.click()),
  opened:async n=>{for(let i=0;i<120&&attempts.size<n;i++)await wait(50);assert.equal(attempts.size,n);},
  last:()=>[...attempts.values()].at(-1),
  shot:async name=>{if(out)await page.screenshot({path:out+'/'+name+'-'+(wide?1280:390)+'.png',fullPage:true});}};
}
async function begin(s,method='apple-pay'){
 await s.page.goto(host+'/odenis');const terms=s.page.locator('.checkout-consent input');await terms.waitFor();
 await s.page.waitForFunction(()=>document.querySelector('.checkout-consent input')?.disabled===false);await terms.check();await s.choose(method);await s.ready();await s.submit();
 await s.page.waitForURL(method==='apple-pay'?/\/odenis\/epoint\/odeme/:url=>url.hostname==='epoint.az');
 if(method==='apple-pay')await s.page.locator('iframe[data-loaded]').waitFor();
}
const clean=async s=>{assert.deepEqual(s.seen,[],'an old text was visible');assert.deepEqual(s.errors,[]);assert.deepEqual(await s.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth?[]:[...document.querySelectorAll('body *')].filter(n=>n.getBoundingClientRect().right>innerWidth+1).slice(0,5).map(n=>n.className+' '+Math.round(n.getBoundingClientRect().right))),[],'horizontal overflow');await s.context.close();};
const each=(list,fn)=>Promise.all(list.map(fn));

test('a) Apple Pay → Back → Birbank, card, balance, Apple Pay again; the choice is open within 1 s',{timeout:90000},()=>each([false,true],async wide=>{
 // The desktop shows no Apple Pay: the same return is tried with a card there.
 for(const next of wide?['birbank','card','wallet']:['birbank','card','wallet','apple-pay']){
  const s=await open({wide,abandonDelay:2500});await begin(s,wide?'card':'apple-pay');const first=s.last();
  await s.page.goBack({waitUntil:'commit'});
  const at=Date.now();await s.choose(next);const took=Date.now()-at;assert.ok(took<1000,next+' after '+took+' ms');
  await s.ready();assert.equal(await s.page.locator('.checkout-consent input').isChecked(),true,'terms kept');
  if(next==='birbank'){await s.page.getByText(cancelled,{exact:true}).waitFor();assert.equal(await s.page.evaluate(()=>[...document.querySelectorAll('input[name=paymentMode]')].filter(x=>x.checked).map(x=>x.value).join()),'birbank','choice kept');
   assert.equal(await s.page.locator('.checkout-return-note button,.checkout-return-note a').count(),0);await s.page.locator('.checkout-return-note').scrollIntoViewIfNeeded();await s.shot('sonra-geri-qayidis');}
  await s.submit();
  if(next==='wallet'){await s.page.getByRole('heading',{name:'Ödənişiniz uğurla tamamlandı!'}).waitFor();assert.equal(s.paid.length,1);assert.equal(s.paid[0].previousPayment,first.id);assert.equal(s.paid[0].items[0].productId,line.productId);}
  else{await s.opened(2);if(next==='apple-pay')await s.page.locator('iframe[data-loaded]').waitFor();else await s.page.waitForURL(url=>url.hostname==='epoint.az');assert.equal(s.last().method,next);assert.equal(s.last().previous,first.id);assert.equal(first.state,'closed');}
  assert.equal(s.closes.filter(x=>x===first.id).length,1,'one closing request');await clean(s);
 }
}));

test('c) every way back closes the attempt: our Back, "Başqa üsulla ödə", bfcache, reload, closed tab, basket opened again',{timeout:90000},()=>each(['own','other','bfcache-shop','bfcache-page','reload','tab'],async way=>{
 const s=await open();
 if(way==='bfcache-page'){await begin(s,'card');const ref=s.last().id;await s.page.goto(host+'/odenis/epoint/odeme?ref='+ref,{waitUntil:'commit'}).catch(()=>{});await s.page.goto(host+'/odenis?paymentReturn='+ref);}
 else await begin(s);
 const {page}=s,first=s.last();
 if(way==='own')await page.locator('[data-payment-back]').click();
 if(way==='other')await page.locator('[data-payment-switch]').click();
 if(way==='bfcache-shop'){
  // The shop page itself is restored from memory: only pageshow(persisted) runs.
  await page.goto(host+'/odenis');await page.locator('.checkout-choices').waitFor();await page.getByText(cancelled,{exact:true}).waitFor();
  first.state='open';s.closes.length=0;const again=uuid(500);s.attempts.set(again,{id:again,method:'card',state:'open',purpose:'purchase'});
  await page.evaluate(id=>{history.replaceState(null,'','/odenis?paymentReturn='+id);window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));},again);
  await page.waitForFunction(()=>document.querySelector('.checkout-final-submit')?.disabled===false);
  await assert.doesNotReject(async()=>{for(let i=0;i<60&&!s.closes.includes(again);i++)await page.waitForTimeout(50);assert.ok(s.closes.includes(again));});
  assert.equal(s.attempts.get(again).state,'closed');await page.getByText(cancelled,{exact:true}).waitFor();await clean(s);return;
 }
 if(way==='reload'){await page.goto(host+'/odenis?paymentReturn='+first.id);await page.reload();}
 if(way==='tab'){const next=await s.context.newPage();await page.close();await next.goto(host+'/odenis');await next.getByText(cancelled,{exact:true}).waitFor();assert.equal(first.state,'closed');
  assert.doesNotMatch(await next.locator('body').innerText(),old);await s.context.close();return;}
 await page.waitForURL(/\/odenis\?paymentReturn=/);await page.getByText(cancelled,{exact:true}).waitFor();await s.ready();assert.equal(first.state,'closed');await clean(s);
}));

test('d) already paid: the finished order is shown, no "ləğv" text',{timeout:60000},()=>each([false,true],async wide=>{
 const s=await open({wide,abandon:'paid'});await begin(s,wide?'card':'apple-pay');await s.page.goBack({waitUntil:'commit'});
 await s.page.getByRole('heading',{name:'Ödənişiniz uğurla tamamlandı!'}).waitFor();assert.doesNotMatch(await s.page.locator('body').innerText(),/ləğv edildi/);await clean(s);
}));

test('e) approved in the Apple Pay window: signal is sent, no buttons, no new payment, the result appears by itself',{timeout:60000},async()=>{
 const s=await open({abandon:'close'});await begin(s);const {page}=s,first=s.last();
 await page.frameLocator('iframe').locator('#ok').click();await page.getByText(confirming,{exact:true}).waitFor();
 assert.deepEqual(s.signals,[{ref:first.id,code:'confirmed'}]);assert.equal(await page.locator('main a:visible,main button:visible').count(),0,'no button while confirming');await s.shot('sonra-tesdiqlenir-odeme');
 await page.goto(host+'/odenis');await page.getByText(confirming,{exact:true}).waitFor();
 assert.equal(await page.locator('.checkout-final-submit').isDisabled(),true);await s.choose('card');assert.equal(await page.locator('.checkout-final-submit').isDisabled(),true);
 await s.shot('sonra-tesdiqlenir');assert.equal(s.attempts.size,1);assert.equal(first.state,'confirming');
 first.state='paid';await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await page.getByRole('heading',{name:'Ödənişiniz uğurla tamamlandı!'}).waitFor();await clean(s);
});

test('e2) the bank sends the customer to the success address before its result: confirming, then the result',{timeout:60000},async()=>{
 const s=await open(),id=uuid(700);s.attempts.set(id,{id,method:'card',state:'open',purpose:'purchase'});
 await s.page.goto(host+'/odenis/epoint/ugurlu?ref='+id+'&bank=1');await s.page.getByText('Ödənişiniz təsdiqlənir',{exact:true}).waitFor();
 assert.deepEqual(s.signals,[{ref:id,code:'confirmed'}]);s.attempts.get(id).state='paid';await s.page.getByText('Ödənişiniz uğurla tamamlandı!').waitFor();await clean(s);
 // The same address opened from our own link is a return, not an approval.
 const t=await open(),other=uuid(701);t.attempts.set(other,{id:other,method:'card',state:'open',purpose:'purchase'});
 await t.page.goto(host+'/odenis/epoint/ugurlu?ref='+other);await t.page.waitForURL(/\/odenis\?paymentReturn=/);await t.page.getByText(cancelled,{exact:true}).waitFor();assert.deepEqual(t.signals,[]);await clean(t);
});

test('h) the closing request fails: the choice is still open and a new payment starts',{timeout:60000},async()=>{
 const s=await open({abandon:'offline'});await begin(s);await s.page.goBack({waitUntil:'commit'});await s.choose('card');await s.ready();await s.submit();await s.opened(2);await s.page.waitForURL(url=>url.hostname==='epoint.az');await clean(s);
});

test('i) a slow balance: a card can be used, "Yenidən yoxla" after 5 s, nothing spins forever',{timeout:60000},()=>each([false,true],async wide=>{
 const s=await open({wide,balanceDelay:7500,noBalance:true}),{page}=s;await page.goto(host+'/odenis');await page.locator('.checkout-balance-loading').first().waitFor();const at=Date.now();
 const terms=page.locator('.checkout-consent input');await page.waitForFunction(()=>document.querySelector('.checkout-consent input')?.disabled===false);await terms.check();
 await s.choose('card');await s.ready();
 await page.locator('.checkout-tile .checkout-balance-again').waitFor({timeout:6500});const took=Date.now()-at;assert.ok(took>3500&&took<6600,'after '+took+' ms');
 assert.equal(await page.getByText('Balans yoxlanılır…').filter({visible:true}).count(),0);await s.shot('sonra-balans-gecikir');assert.equal(await page.locator('.checkout-final-submit').isDisabled(),false);
 await s.choose('wallet');assert.equal(await page.locator('.checkout-final-submit').isDisabled(),true);
 await page.getByText('12,00 ₼').first().waitFor({timeout:12000});await s.ready();await clean(s);
}));

test('top-up: methods open at once, one line, a new attempt every time; an approved one waits',{timeout:60000},()=>each([false,true],async wide=>{
 const s=await open({wide,abandonDelay:1500}),{page}=s,id=uuid(800);s.attempts.set(id,{id,method:'card',state:'open',purpose:'topup'});
 await page.goto(host+'/topup?paymentReturn='+id);await page.locator('[data-method=card]').click();
 assert.equal(await page.getByRole('button',{name:'Balans əlavə et'}).isDisabled(),false);await page.getByText(cancelled,{exact:true}).waitFor();await s.shot('sonra-balans-artirma');
 await page.getByRole('button',{name:'Balans əlavə et'}).click();await page.getByRole('button',{name:'Təsdiq et'}).click();
 await page.waitForURL(url=>url.hostname==='epoint.az');assert.equal(s.attempts.size,2);assert.equal(s.last().previous,id);assert.equal(s.attempts.get(id).state,'closed');
 const wait=uuid(801);s.attempts.clear();s.attempts.set(wait,{id:wait,method:'card',state:'confirming',purpose:'topup'});
 await page.goto(host+'/topup?paymentReturn='+wait);await page.getByText(confirming,{exact:true}).waitFor();await page.locator('[data-method=card]').click();
 assert.equal(await page.getByRole('button',{name:'Balans əlavə et'}).isDisabled(),true);await clean(s);
}));

test('b) the old buttons and texts are not left in any customer screen',async()=>{
 const files=['shop-ui','wallet-selection','epoint-payment','epoint-return','payment-operations','account-subscriptions','subscription-picker'].map(x=>'mirpanel-admin/community/public/'+x+'.js').concat('browser-orders.js','functions/odenis/epoint/[[path]].js','mirpanel-admin/order-payment-view.mjs','mirpanel-admin/customer-payment-history.mjs');
 for(const file of files)assert.doesNotMatch(await readFile(file,'utf8'),/Ödənişə davam et|Vəziyyəti yoxla<|'Vəziyyəti yoxla'|Əvvəlki ödəniş yoxlanılır|Mövcud ödənişə davam et|Mövcud ödəniş cəhdi/,file);
});
