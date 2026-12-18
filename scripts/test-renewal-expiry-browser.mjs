import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';

const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const out='outputs/renewal-badges';await mkdir(out,{recursive:true});
const rows=[
 {title:'Sınaq Spotify',plan:'1 ay',sourceOrderCode:'25001',dueAt:'2026-12-18T00:00:00+04:00',paidAt:'2026-12-16T00:00:00+04:00',state:'paid_waiting',method:'operator',stockAvailable:false,periodUnit:'months',periodCount:1},
 {title:'Sınaq Netflix',plan:'1 ay',sourceOrderCode:'25002',dueAt:'2026-12-19T00:00:00+04:00',paidAt:'2026-12-16T00:00:00+04:00',state:'paid_waiting',method:'new_account',stockAvailable:false,periodUnit:'months',periodCount:1},
 {title:'Sınaq Prime',plan:'1 ay',sourceOrderCode:'25003',dueAt:'2026-12-21T00:00:00+04:00',paidAt:'2026-12-16T00:00:00+04:00',state:'paid_waiting',method:'new_account',stockAvailable:true,periodUnit:'months',periodCount:1}
];
try{
 for(const width of [375,1280]){
  const page=await browser.newPage({viewport:{width,height:860}});
  page.setDefaultTimeout(6000);
  await page.clock.install({time:new Date('2026-12-17T10:00:00+04:00')});
  await page.route('https://renewal.test/**',async route=>{
   const path=new URL(route.request().url()).pathname;
   if(path==='/admin')return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
    <link rel="stylesheet" href="/admin.css"><div id="paymentOrdersView">
    <button data-payment-order-tab="renewals">Yenilənənlər <span id="paymentRenewalCount"></span></button><div id="paymentOrdersStatus"></div><div id="paymentOrdersList"></div></div>
    <script>window.toast=()=>{};window.api=async url=>url.includes('/community/renewals?')?
     {rows:${JSON.stringify(rows)},counts:{all:3,paid:3},page:1,pages:1,total:3,policies:[]}: {orders:[],counts:{},filters:{products:[],plans:[],methods:[]},pagination:{page:1,totalPages:1},permissions:{},selection:{ids:[]}};</script>
    <script src="/payment-admin.js"></script>`});
   if(path==='/profil')return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
    <link rel="stylesheet" href="/community-assets/account-panel.css"><body style="margin:12px;background:#101317;color:#ddd"><main id="app"></main><script type="module">
    import {mountSubscriptions} from '/community-assets/account-subscriptions.js';
    const el=(tag,a={},...children)=>{const e=document.createElement(tag);for(const[k,v]of Object.entries(a))if(v!==undefined)e.setAttribute(k,String(v));e.append(...children.flat().filter(v=>v!=null));return e;};
    const button=(label,fn)=>{const e=el('button',{type:'button'},label);e.onclick=fn;return e;};
    const rows=${JSON.stringify(rows)}.slice(0,2).map((r,i)=>({...r,id:'synthetic-'+i,productId:i?'netflix':'spotify',days:i,renewalBlocked:true,expiresOn:i?'2026-12-18':'2026-12-17',renewUrl:'/məhsul/test',options:[],paidRenewal:{method:r.method,state:r.state,expiresOn:i?'2026-12-18':'2026-12-17',plannedStartsOn:i?'2026-12-19':'2026-12-18',plannedEndsOn:i?'2027-01-18':'2027-01-17'}}));
    mountSubscriptions({content:document.querySelector('#app'),el,button,link:(text,href)=>el('a',{href},text),api:async()=>({accountId:'test',subscriptions:rows,renewals:[]}),validate(){}});</script>`});
   if(/^\/community-assets\/[a-z.-]+\.(?:js|css)$/.test(path))return route.fulfill({contentType:path.endsWith('.css')?'text/css':'text/javascript',body:await readFile('mirpanel-admin/community/public/'+path.slice(18))});
   if(path==='/admin.css'||path==='/payment-admin.js')return route.fulfill({contentType:path.endsWith('.css')?'text/css':'text/javascript',body:await readFile('mirpanel-admin/public'+path)});
   return route.fulfill({status:404});
  });
  await page.goto('https://renewal.test/admin');
  await page.locator('[data-payment-order-tab="renewals"]').click();
  const box=page.locator('.renewalExpiry').first();
  assert.match(await box.locator('time').textContent(),/17\.12\.2026.*Ertəsi gün 00:00, Bakı vaxtı/);
  assert.deepEqual(await page.locator('.renewalDays').evaluateAll(nodes=>nodes.map(n=>[n.dataset.urgency,n.textContent])),[['high','Bu gün bitir'],['high','Sabah bitir · 1 gün'],['soon','3 gün qalıb']]);
  assert.equal(await page.locator('#paymentRenewalCount').textContent(),'3');
  assert.equal(await page.locator('[data-stock=yes]').textContent(),'Stok var → avtomatik təhvil');
  assert.equal(await page.locator('[data-stock=no]').textContent(),'Stok yoxdur → Gözləyən sifarişlər');
  assert.equal(await page.locator('.renewalTag:not(.renewalTagMethod) svg[stroke="currentColor"]').count(),3);
  assert(!/\p{Extended_Pictographic}/u.test(await page.locator('.renewalRows').innerText()));
  await page.waitForFunction(()=>!!document.querySelector('link[data-renewal-card-style]')?.sheet);
  const bounds=await page.locator('.hasExpiry').first().evaluate(node=>{
   const text=node.children[0].getBoundingClientRect(),date=node.children[1].getBoundingClientRect();
   return {below:date.top>=text.bottom,right:date.left>=text.right,overflow:document.documentElement.scrollWidth>innerWidth};
  });
  assert.equal(width<=640?bounds.below:bounds.right,true);
  assert.equal(bounds.overflow,false);
  await page.screenshot({path:`${out}/admin-${width}.png`,fullPage:true});
  await page.goto('https://renewal.test/profil?tab=abuneliklerim');
  await page.locator('.subs-renewed-badge').first().waitFor();
  assert.equal(await page.locator('.subs-renewed-badge svg[stroke="currentColor"]').count(),2);
  assert.equal(await page.locator('button.subs-renewed-button:disabled').count(),2);
  assert.match(await page.locator('.subs-renewed-details').last().textContent(),/18\.12\.2026.*Qalıb: 1 gün/);
  assert.match(await page.locator('.subs-renewed-details').last().textContent(),/Yeni müddət: 19\.12\.2026 – 18\.01\.2027/);
  assert.match(await page.locator('.subs-summary').textContent(),/· 2 abunəlik/);
  assert.match(await page.locator('.subs-card').last().textContent(),/Yeniləmə ödənilib — 19\.12\.2026 tarixində aktivləşəcək/);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:`${out}/subscriptions-${width}.png`,fullPage:true});
  console.log('PASS admin and customer renewal cards '+width+' px');
  await page.close();
 }
}finally{await browser.close();}
