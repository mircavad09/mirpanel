import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';

const out='outputs/renewal-repair-ui';await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const repair='/api/admin/community/renewals/repair';
const sample=['a','b','b','c'].map((issue,i)=>({code:'2700'+(i+1),product:i?'Sınaq Prime':'Sınaq Netflix',plan:'1 ay',date:'2026-12-18',issue}));
try{
 for(const width of [375,1280]){
  for(const role of ['owner','staff','seller']){
   const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(6000);
   await page.route('https://repair.test/**',async route=>{
    const url=new URL(route.request().url()),path=url.pathname;
    if(path==='/admin'||path==='/team')return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html>
     <meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/admin.css">
     <section id="paymentOrdersView"><button data-payment-order-tab="renewals">Yenilənənlər</button><button data-payment-order-tab="pending">Gözləyən sifarişlər</button>
     <div id="paymentOrdersStatus"></div><div id="paymentOrdersList"></div></section>
     <script>window.toast=()=>{};window.requests=[];window.failPost=true;window.rows=${JSON.stringify(sample)};
      if(${JSON.stringify(role)}!=='owner')window.MirpanelTeam={role:${JSON.stringify(role)}};
      window.api=async (url,options={})=>{
       window.requests.push({url,method:options.method||'GET',body:options.body});
       if(url===${JSON.stringify(repair)}){
        if(options.method!=='POST')return {rows:window.rows};
        if(window.failPost)throw Error('Sınaq xətası');
        await new Promise(r=>setTimeout(r,120));
        const states={27001:'display_only',27002:'delivered',27003:'awaiting_delivery',27004:'paid_waiting'};
        const {orderCodes}=JSON.parse(options.body);
        window.rows=window.rows.filter(row=>!orderCodes.includes(row.code)||row.code==='27003');
        return {results:orderCodes.map(code=>({code,state:states[code]}))};
       }
       if(url.includes('filter=delivery'))return {rows:[{orderCode:'27003',reason:'Yeniləmə · stok yoxdur'}]};
       if(url.includes('/renewals?')||url.includes('/order-renewals?'))return {rows:[],counts:{paid:0},page:1,pages:1,total:0,policies:[]};
       return {orders:[],counts:{},statistics:{},filters:{products:[],plans:[],methods:[]},pagination:{page:1,totalPages:1},permissions:{},selection:{ids:[]}};
      };</script><script src="/payment-admin.js"></script>`});
    if(/^\/community-assets\/[a-z.-]+\.(?:js|css)$/.test(path))return route.fulfill({contentType:path.endsWith('.css')?'text/css':'text/javascript',body:await readFile('mirpanel-admin/community/public/'+path.slice(18))});
    if(path==='/admin.css'||path==='/payment-admin.js')return route.fulfill({contentType:path.endsWith('.css')?'text/css':'text/javascript',body:await readFile('mirpanel-admin/public'+path)});
    return route.fulfill({status:404});
   });
   const loaded=[];page.on('request',r=>loaded.push(r.url()));
   await page.goto('https://repair.test/'+(role==='owner'?'admin':'team'));
   await page.getByRole('button',{name:'Yenilənənlər',exact:true}).click();
   if(role!=='owner'){
    await page.getByRole('button',{name:'Gözləyən sifarişlər',exact:true}).click();
    assert.equal(await page.locator('#adminRenewalRepair').count(),0);
    assert(!loaded.some(url=>url.includes('/admin-renewal-repair.js')));
    assert(!await page.evaluate(path=>requests.some(r=>r.url===path),repair));
    await page.close();continue;
   }
   const block=page.locator('.renewalRepairBlock'),trigger=block.getByRole('button',{name:'Seçilənləri düzəlt'});
   await page.getByRole('heading',{name:'İlişmiş köhnə yeniləmələr · 4'}).waitFor();
   assert.equal(await block.locator('input:checked').count(),4);
   assert.match(await block.textContent(),/18\.12\.2026/);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.screenshot({path:`${out}/owner-${width}.png`,fullPage:true});
   await block.getByRole('checkbox',{name:'№ 27004'}).uncheck();
   await trigger.click();
   await page.getByRole('dialog',{name:'3 sifariş düzəldiləcək. Davam edilsin?'}).getByRole('button',{name:'Ləğv et'}).click();
   assert(!await page.evaluate(path=>requests.some(r=>r.url===path&&r.method==='POST'),repair));
   await trigger.click();
   await page.getByRole('dialog').getByRole('button',{name:'Düzəlt',exact:true}).click();
   await page.getByText('Təmir tamamlanmadı: Sınaq xətası').waitFor();
   assert.equal(await block.getByRole('checkbox').count(),4);
   await page.evaluate(()=>{window.failPost=false;});
   await block.getByRole('checkbox',{name:'№ 27004'}).check();
   await trigger.click();
   await page.getByRole('dialog').getByRole('button',{name:'Düzəlt',exact:true}).click();
   const working=block.getByRole('button',{name:'Düzəldilir…'});await working.waitFor();
   assert(await working.isDisabled());
   await page.getByText('№ 27003 — stok yoxdur, Gözləyən-də qaldı',{exact:true}).waitFor();
   await page.getByText('№ 27002 — təhvil verildi',{exact:true}).waitFor();
   await page.getByText('№ 27004 — Yenilənənlər-ə köçürüldü',{exact:true}).waitFor();
   await page.getByRole('heading',{name:'İlişmiş köhnə yeniləmələr · 1'}).waitFor();
   await page.waitForFunction(()=>requests.some(r=>r.url.includes('tab=pending')&&r.url.includes('listOnly=true')));
   await page.waitForFunction(()=>requests.some(r=>r.url.includes('tab=pending')&&r.url.includes('countsOnly=true')));
   assert.deepEqual(await page.evaluate(path=>requests.filter(r=>r.url===path&&r.method==='POST').map(r=>JSON.parse(r.body)),repair),[
    {apply:true,orderCodes:['27001','27002','27003']},{apply:true,orderCodes:['27001','27002','27003','27004']}
   ]);
   await page.getByRole('button',{name:'Gözləyən sifarişlər',exact:true}).click();assert(!await block.isVisible());
   await page.evaluate(()=>{window.rows=[];});
   await page.getByRole('button',{name:'Yenilənənlər',exact:true}).click();
   await page.waitForFunction(()=>document.querySelector('.renewalRepairBlock')?.hidden);
   assert(!await block.isVisible());
   await page.close();
  }
  console.log('PASS '+width+' px: owner selection, confirmation, error and refresh; staff/seller do not load the module');
 }
}finally{await browser.close();}
