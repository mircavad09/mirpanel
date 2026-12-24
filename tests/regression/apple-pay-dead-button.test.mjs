// The Apple Pay button on our payment page must never be silent. The Epoint widget
// loses its payment after a rejected authorisation, so later presses do nothing until
// the same operation is loaded again. Synthetic data; every request is routed.
import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {checkoutConsentVersion} from '../../mirpanel-admin/community/public/checkout-consent.js';
import {onRequest} from '../../functions/odenis/epoint/[[path]].js';

const host='https://mirpanel.test',ref='90000000-0000-4000-8000-000000000021',widget='https://epoint.az/api/1/token/widget/1?token=synthetic';
const agent='Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1';
// Same behaviour as the live widget: the payment is dropped after an authorisation.
const provider=`<!doctype html><meta name="viewport" content="width=device-width"><style>body{margin:8px}button{width:100%;height:40px;background:#000;color:#fff}</style><button id="pay">Buy with Apple Pay</button><script>
let payment={id:1},opened=0;const tell=m=>parent.postMessage(m,'*');
pay.onclick=async()=>{if(!payment?.id)payment=await getPayment();opened++;document.body.dataset.opened=opened;};
window.cancel=()=>tell({status:'error',message:'cancelled'});
window.reject=()=>{payment={};tell({status:'error',error:{status:'error'}});};</script>`;
const out=process.env.MIRPANEL_APPLE_ARTIFACTS;
let browser;
before(async()=>{const m=process.env.MIRPANEL_PLAYWRIGHT;const {webkit}=await import(m?(m.startsWith('file:')?m:pathToFileURL(m).href):'playwright');browser=await webkit.launch();if(out)await mkdir(out,{recursive:true});});
after(()=>browser?.close());

const line={productId:'qa-item',planIndex:0,quantity:1,termsVersion:'qa',title:'Sınaq məhsulu',planName:'1 aylıq',unitCents:599};
const shell='<!doctype html><html lang="az"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#08090b;color:white}</style><link rel="stylesheet" href="/community-assets/shop.css"><script src="/request-recovery.js"></script><script defer src="/cart-store.js"></script><main class="shop-page" id="shopApp"></main><script type="module" src="/community-assets/shop-ui.js"></script>';
async function open({start='/odenis/epoint/odeme?ref='+ref,session=true,method='apple-pay',frame=true}={}){
 const context=await browser.newContext({viewport:{width:390,height:844},userAgent:agent,hasTouch:true,isMobile:true});
 const page=await context.newPage(),writes=[],opened=[],records=new Set(),state={status:'pending',delay:0},errors=[];page.setDefaultTimeout(6000);
 page.on('pageerror',e=>errors.push(e.message));
 await context.addInitScript(({session})=>{if(session)window.ApplePaySession=class{};else delete window.ApplePaySession;},{session});
 await context.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url()),p=url.pathname;
  if(request.method()!=='GET')writes.push(p);
  if(url.hostname==='epoint.az'){let framed=false;try{framed=!!request.frame().parentFrame();}catch{} // A new window has no frame yet.
   opened.push([url.href,framed?'frame':'window']);
   if(!frame&&framed)return route.abort();
   return route.fulfill({contentType:'text/html',body:provider});}
  if(p.startsWith('/odenis/epoint/')){const r=await onRequest({request:new Request(url)});return route.fulfill({headers:Object.fromEntries(r.headers),body:await r.text()});}
  if(p==='/api/payments/epoint/checkout'){if(state.delay)await new Promise(r=>setTimeout(r,state.delay));
   return route.fulfill({json:{method,purpose:'purchase',cents:599,status:state.status,state:'ready',...(state.status==='pending'?{widget}:{})}}).catch(()=>{});}
  if(p==='/odenis')return route.fulfill({contentType:'text/html; charset=utf-8',body:shell});
  if(p.endsWith('/quote'))return route.fulfill({json:{balanceCents:0,totalCents:599,items:[line]}});
  if(p.endsWith('/wallet'))return route.fulfill({json:{accountId:'fixture',cents:0}});
  if(p==='/api/community/state')return route.fulfill({json:{profile:{id:'fixture',emailVerified:true,balanceCents:0}}});
  if(p==='/api/payments/epoint/status')return route.fulfill({json:{purchaseMethods:{card:true,birbank:true,'apple-pay':true}}});
  if(p==='/api/payments/shop/epoint'){records.add(request.postDataJSON().requestId);return route.fulfill({json:{id:ref,method:'apple-pay',paymentUrl:'/odenis/epoint/odeme?ref='+ref}});}
  if(p.startsWith('/api/'))return route.fulfill({json:{methods:[],products:[],checkoutConsentVersion}});
  const file=p.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+p.slice(18):p.slice(1);
  if(!/^[a-zA-Z0-9_/.\\-]+\.(?:m?js|css|svg)$/.test(file)||file.includes('..'))return route.fulfill({status:404,body:''});
  try{return await route.fulfill({contentType:file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':'text/javascript',body:await readFile(file)});}catch{return route.fulfill({status:404,body:''}).catch(()=>{});}
 });
 await page.addInitScript(({line})=>localStorage.setItem('mirpanel.cart.v1',JSON.stringify([{productId:line.productId,planIndex:0,quantity:1,termsVersion:'qa'}])),{line});
 await page.goto(host+start);
 return {page,context,records,writes,opened,state,errors,inner:()=>page.frames().find(f=>f.url().startsWith('https://epoint.az/')),
  shot:async name=>{if(out)await page.screenshot({path:out+'/'+name+'.png',fullPage:true});}};
}
const pay=page=>page.frameLocator('iframe').locator('#pay');
const separate=page=>page.getByRole('link',{name:'Apple Pay-i ayrıca pəncərədə aç',exact:true});

test('390 px: the widget is visible, nothing covers it, and a refresh does not replace it',{timeout:60000},async()=>{
 const {page,context,opened,errors,shot}=await open();
 await pay(page).waitFor();const box=await pay(page).boundingBox();
 assert.ok(box.width>200&&box.height>=30&&box.x>=0&&box.x+box.width<=390);
 assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.tagName,{x:box.x+box.width/2,y:box.y+box.height/2}),'IFRAME');
 await page.locator('iframe').evaluate(n=>{n.dataset.same='1';});
 await page.waitForTimeout(4600);
 assert.equal(await page.locator('iframe').getAttribute('data-same'),'1','the 4 s status read keeps the same frame');
 await pay(page).click();assert.equal(await page.frameLocator('iframe').locator('body').getAttribute('data-opened'),'1');
 assert.equal(opened.length,1);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 assert.deepEqual(errors,[]);await shot('gorunus');await context.close();
});

test('checkout: choose Apple Pay, press five times, one payment and a working widget',{timeout:60000},async()=>{
 const {page,context,records,writes}=await open({start:'/odenis'});
 const terms=page.locator('.checkout-consent input');await terms.waitFor();await page.waitForFunction(()=>!document.querySelector('.checkout-consent input').disabled);await terms.check();
 const radio=page.locator('input[name=paymentMode][value=apple-pay]');await radio.waitFor({state:'attached'});await radio.evaluate(x=>x.click());
 await page.waitForFunction(()=>!document.querySelector('.checkout-final-submit').disabled);
 await page.locator('.checkout-final-submit').evaluate(b=>{for(let i=0;i<5;i++)b.click();});
 await page.waitForURL('**/odenis/epoint/odeme?ref=*');await pay(page).click();
 assert.equal(await page.frameLocator('iframe').locator('body').getAttribute('data-opened'),'1');
 assert.equal(writes.filter(x=>x==='/api/payments/shop/epoint').length,1);assert.equal(records.size,1);assert.equal([...records][0]?.length,36);
 await context.close();
});

test('after a rejected authorisation the button works again on the same operation',{timeout:60000},async()=>{
 const {page,context,opened,writes,inner}=await open();
 await pay(page).click();await inner().evaluate(()=>window.reject());
 await page.getByText(/Apple Pay ödənişi tamamlanmadı/).waitFor();
 await page.waitForFunction(()=>document.querySelector('iframe')?.dataset.loaded==='');
 for(let i=0;i<5;i++)await pay(page).click();
 assert.equal(await page.frameLocator('iframe').locator('body').getAttribute('data-opened'),'5');
 assert.deepEqual([...new Set(opened.map(x=>x[0]))],[widget]);assert.equal(opened.length,2);assert.deepEqual(writes,[]);
 // A second rejection right after a cancel is not lost to the message throttle.
 await inner().evaluate(()=>{window.cancel();window.reject();});
 await page.waitForTimeout(700);await pay(page).click();
 assert.equal(await page.frameLocator('iframe').locator('body').getAttribute('data-opened'),'1');
 await context.close();
});

test('a rejection that was in fact paid never offers the button again',{timeout:60000},async()=>{
 const {page,context,opened,state,inner}=await open();
 await pay(page).click();state.status='success';await inner().evaluate(()=>window.reject());
 await page.waitForURL('**/odenis/epoint/ugurlu?ref=*');assert.equal(opened.length,1);await context.close();
});

test('separate window: a clear button, the same operation, five presses create nothing',{timeout:60000},async()=>{
 const {page,context,opened,writes,shot}=await open({frame:false});
 const button=separate(page);await button.waitFor();const box=await button.boundingBox(),style=await button.evaluate(n=>{const s=getComputedStyle(n);return [s.backgroundColor,s.textDecorationLine];});
 assert.ok(box.height>=44&&box.width>=200,'a button, not a small link');assert.notEqual(style[0],'rgba(0, 0, 0, 0)');assert.equal(style[1],'none');
 assert.equal(await button.getAttribute('href'),widget);
 const other=page.getByRole('link',{name:'Başqa üsulla ödə',exact:true});
 assert.equal(await other.count(),1);assert.equal(await other.getAttribute('href'),'/odenis?paymentReturn='+ref);await shot('ayrica-pencere');
 // The real browser hides this page behind the new tab.
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{get:()=>window.away===true,configurable:true});window.away=true;});
 const popups=[];context.on('page',p=>popups.push(p));
 for(let i=0;i<5;i++)await button.click();
 await page.getByText(/ayrıca pəncərədə açılır/).waitFor();await page.waitForTimeout(2000);
 assert.equal(popups.length,5);assert.deepEqual([...new Set(opened.map(x=>x[0]))],[widget]);assert.deepEqual(writes,[]);
 assert.match(page.url(),/\/odenis\/epoint\/odeme/);await context.close();
});

test('a blocked new window opens the same operation in this window instead of staying silent',{timeout:60000},async()=>{
 const {page,context,writes}=await open();await separate(page).waitFor();
 await page.evaluate(()=>{document.hasFocus=()=>true;document.querySelector('[data-payment-external]').addEventListener('click',e=>e.preventDefault());});
 await separate(page).click();await page.waitForURL(widget);assert.deepEqual(writes,[]);await context.close();
});

test('a browser without Apple Pay says so and keeps both ways out',{timeout:60000},async()=>{
 const {page,context}=await open({session:false});
 await page.getByText(/Bu brauzerdə Apple Pay düyməsi görünməyə bilər.*Safari/).waitFor();
 await separate(page).waitFor();await page.getByRole('link',{name:'Başqa üsulla ödə',exact:true}).waitFor();await context.close();
});

test('controls stay in place while the status is read; other methods do not get them',{timeout:60000},async()=>{
 const a=await open();await pay(a.page).waitFor();await separate(a.page).waitFor();a.state.delay=900;
 await a.page.evaluate(()=>window.dispatchEvent(new Event('focus')));await a.page.waitForTimeout(300);
 assert.equal(await separate(a.page).isVisible(),true);await a.context.close();
 const b=await open({method:'google-pay'});await b.page.getByText(/Google Pay üçün uyğun/).waitFor();
 assert.equal(await separate(b.page).count(),0);await b.context.close();
});
