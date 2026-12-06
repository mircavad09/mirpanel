import { chromium } from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import { existingAdminCredentials } from './support-authorized-access.mjs';
const host='https://mirpanel-frankfurt.onrender.com';
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try {
 for(const width of [390,1440]){
  const c=await b.newContext({baseURL:host,viewport:{width,height:950}});
  const login=await c.request.post('/api/login',{data:await existingAdminCredentials()});if(!login.ok())throw Error('Login '+login.status());
  const csrf=(await (await c.request.get('/api/session')).json()).csrfToken;
  const page=await c.newPage(),timing=[];
  await page.route('**/*',r=>['GET','HEAD','OPTIONS'].includes(r.request().method())?r.continue():r.abort());
  page.on('response',r=>{const u=new URL(r.url());if(u.pathname==='/api/admin/payment-orders'&&!u.searchParams.has('countsOnly'))timing.push({tab:u.searchParams.get('tab'),status:r.status(),server:r.headers()['server-timing']});});
  const started=Date.now();await page.goto('/admin.html#paymentOrders',{waitUntil:'domcontentloaded'});
  for(const [tab,repeat] of [['pending',false],['renewals',false],['all',false],['pending',true],['renewals',true],['all',true]]){
   const button=page.locator('[data-payment-order-tab='+tab+']');await button.waitFor();const start=tab==='pending'&&!repeat?started:Date.now();
   if(tab!=='pending'||repeat)await button.click();
   await page.waitForFunction(tab=>new URLSearchParams(document.querySelector('#paymentOrdersList')?.dataset.orderPage).get('tab')===tab,tab,{timeout:90000});
   console.log(JSON.stringify({width,tab,repeat,visibleMs:Date.now()-start,requests:timing.splice(0)}));
  }
  await c.request.post('/api/logout',{headers:{'X-CSRF-Token':csrf},data:{}});await c.close();
 }
} finally{await b.close();}
