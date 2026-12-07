import fs from 'node:fs';
import assert from 'node:assert/strict';
import {chromium,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const live='https://mirpanel.com/uploads/products/spotify-1792446476574-ac5a1948.png?v=1792446476574';
const asset=await fetch(live);assert.equal(asset.status,200);assert.match(asset.headers.get('content-type'),/^image\//);
await asset.arrayBuffer();
const out='../../outputs/customer-order-images';fs.mkdirSync(out,{recursive:true});
const bad='https://orders.test/missing.png',original='https://orders.test/original.png';
const order=(id,status,data)=>({id,orderCode:id,product:'Spotify (sınaq)',plan:'1 ay',status,paymentConfirmed:true,createdAt:'2026-12-07T00:00:00Z',amount:5.49,deliveries:[],...data});
const orders=[order('TEST-NEW','preparing',{items:[{title:'Spotify',productId:'spotify',quantity:1,image:bad,imageFallback:live}]}),order('TEST-OLD','cancelled',{image:live}),order('TEST-ORIGINAL','renewal_waiting',{image:original,imageFallback:live}),order('TEST-NONE','cancelled',{image:bad,imageFallback:'https://orders.test/missing-fallback.png'}),order('TEST-MIX','preparing',{items:[{title:'Spotify',productId:'spotify',quantity:1,image:bad,imageFallback:live},{title:'Canva',productId:'canva',quantity:1,image:original}]})];
for(const [name,engine,width] of [['WebKit',webkit,390],['Chrome',chromium,1440]]){
 const b=await engine.launch({headless:true,...(name==='Chrome'?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{})});
 try{
  const p=await b.newPage({viewport:{width,height:960},isMobile:name==='WebKit',hasTouch:name==='WebKit'}),errors=[],requests=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>requests.push(r.url()));
  await p.route('https://orders.test/**',r=>{const path=new URL(r.request().url()).pathname;
   if(['/browser-orders.js','/browser-orders.css'].includes(path))return r.fulfill({contentType:(path.endsWith('.js')?'text/javascript':'text/css')+'; charset=utf-8',body:fs.readFileSync('.'+path)});
   if(path==='/original.png')return r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><rect width="48" height="48" fill="#19d1b8"/></svg>'});
   if(path!=='/profil')return r.fulfill({status:404,body:''});
   return r.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/browser-orders.css"><body style="background:#101214;color:white;font-family:system-ui"><main class="account-panel"><h1>Sifarişlərim</h1><div id="browserOrders"></div></main><p id="browserOrdersError"></p><button id="browserOrdersMore" hidden></button><dialog id="browserReceipt"><button id="browserReceiptClose"></button><div id="browserReceiptContent"></div></dialog><script>window.mirpanelAccountMounting=true;</script><script src="/browser-orders.js"></script><script>mountBrowserOrders({profile:true,api:async(path)=>path.endsWith('/inputs')?{accountId:'fixture',orderId:path.split('/')[1],lines:[]}:{accountId:'fixture',orders:${JSON.stringify(orders)}}});</script>`});
  });
  await p.goto('https://orders.test/profil');
  const card=id=>p.locator('[data-order-code="'+id+'"]');
  const rendered=async (id,src)=>{await p.waitForFunction(({id,src})=>[...document.querySelectorAll('[data-order-code="'+id+'"] .browser-order-image img')].some(i=>i.currentSrc===src&&i.complete&&i.naturalWidth>0&&i.getBoundingClientRect().width>0),{id,src});};
  await rendered('TEST-NEW',live);await rendered('TEST-OLD',live);await rendered('TEST-ORIGINAL',original);
  await card('TEST-NONE').locator('.browser-order-image svg').waitFor();
  await p.waitForFunction(()=>!document.querySelector('[data-order-code="TEST-NONE"] .browser-order-image img'));
  assert.equal(requests.filter(x=>x.endsWith('/missing-fallback.png')).length,1);
  await card('TEST-NEW').locator('summary').click();assert(await card('TEST-NEW').evaluate(n=>n.open));await rendered('TEST-NEW',live);
  await card('TEST-NEW').locator('summary').click();assert(!(await card('TEST-NEW').evaluate(n=>n.open)));await rendered('TEST-NEW',live);
  await card('TEST-MIX').locator('[data-order-image="1"]').press('Enter');await rendered('TEST-MIX',original);await rendered('TEST-MIX',live);
  assert.deepEqual(errors,[]);await p.screenshot({path:out+'/orders-'+width+'.png'});
  console.log(name+' '+width+' PASS: real Spotify asset decoded; primary, fallback, missing, expanded/collapsed, multi-product.');
 }finally{await b.close();}
}
