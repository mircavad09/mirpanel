import fs from 'node:fs';import assert from 'node:assert/strict';
import {chromium,firefox,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const asset=f=>fs.readFileSync('mirpanel-admin/public/'+f,'utf8'),cms=asset('cms-admin.js');
const ordersMarkup=cms.slice(cms.indexOf('    const orderIcon='),cms.indexOf('    createView(',cms.indexOf('paymentOrdersNext')));
const markup=new Function('panel','createView',ordersMarkup+'\nreturn 1;');
let view;markup((title,description,body,icon)=>'<h2>'+icon+title+'</h2>'+body,(name,html)=>{assert.equal(name,'paymentOrders');view=html;});
const counts={pending:1,delivery:2,all:45,today:3,cancelled:4,expiring:8};
const row=(tab)=>({id:'00000000-0000-4000-9000-000000000001',orderCode:'12345',status:tab==='pending'?'preparing':'renewal_waiting',paymentConfirmed:true,productTitle:tab+' test',createdAt:'2026-12-07T02:00:00Z',currency:'AZN',amount:5,items:[],renewals:tab==='renewals'?[{line:0,due:false,title:'Renewal'}]:[],finance:{}});
const harness=`window.calls=[];window.toast=()=>{};window.api=async path=>{const q=new URL(path,location.href).searchParams;const t=q.get('tab');calls.push(path);if(path.includes('monthly'))return {archives:[]};if(q.has('countsOnly'))return {counts:${JSON.stringify(counts)}};await new Promise(r=>setTimeout(r,q.get('search')==='FAIL'?40:t==='renewals'?600:80));if(q.get('search')==='FAIL')throw Error('Sınaq bağlantı xətası');
return {orders:[(${row.toString()})(t)],counts:null,statistics:{},pagination:{total:1,page:1,totalPages:1},filters:{products:[{id:'spotify',title:'Spotify'}],durations:[{value:'1',label:'1 aylıq'}],methods:[]},appliedFilters:{durationMonths:q.get('durationMonths')||''},permissions:{},selection:{ids:[]}};};`;
for(const [name,engine] of [['Chrome',chromium],['Firefox',firefox],['WebKit',webkit]]){
 const b=await engine.launch({headless:true,...(name==='Chrome'?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{})});
 try{for(const width of [390,1440]){
  const page=await b.newPage({viewport:{width,height:1000}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('http://orders.test/**',r=>{const path=new URL(r.request().url()).pathname;return r.fulfill(path==='/payment-admin.js'?{contentType:'text/javascript',body:asset('payment-admin.js')}:path==='/admin.css'?{contentType:'text/css',body:asset('admin.css')}:{contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/admin.css"><button class="navBtn" data-view="paymentOrders">Sifarişlər</button><section id="paymentOrdersView">'+view+'</section><script>'+harness+'</script><script src="/payment-admin.js"></script>'});});
  const tab=id=>page.locator('[data-payment-order-tab='+id+']'),list=page.locator('#paymentOrdersList'),shown=async id=>page.waitForFunction(id=>new URLSearchParams(document.querySelector('#paymentOrdersList').dataset.orderPage).get('tab')===id,id);
  await page.goto('http://orders.test/');await page.locator('.navBtn').click();await shown('pending');
  assert.equal(await page.locator('[data-payment-pending-stage],[data-renewal-stage]').count(),0);
  assert.equal(await page.locator('.paymentOrderTab svg').count(),6);
  assert((await page.locator('#paymentPendingStages').innerText()).includes('Təhvil gözlənilir'));
  await page.waitForFunction(()=>document.querySelector('#paymentDeliveryCount').textContent==='2');
  assert(await page.evaluate(()=>calls.some(p=>p.includes('pendingStage=delivery')&&p.includes('listOnly=true'))));
  await tab('renewals').click();await tab('all').click();await shown('all');await page.waitForTimeout(650);assert((await list.innerText()).includes('all test'));
  await tab('renewals').click();await shown('renewals');assert((await list.innerText()).includes('Ödənilib'));
  await tab('all').click();await shown('all');const before=Date.now();await tab('renewals').click();await shown('renewals');assert(Date.now()-before<450);
  await page.locator('#paymentOrderSearch').fill('FAIL');await page.locator('#paymentOrderFilters').evaluate(f=>f.requestSubmit());
  await page.locator('[data-retry-payment-orders]').waitFor();assert((await page.locator('#paymentOrdersStatus').innerText()).includes('bağlantı xətası'));
  assert(await page.evaluate(()=>document.querySelector('.paymentOrderTabs').scrollWidth<=document.querySelector('.paymentOrderTabs').clientWidth+1));assert.deepEqual(errors,[]);
  console.log(name+' '+width+' PASS icons, direct delivery, counts, cached revisit, late response, filters and retry');await page.close();
 }}finally{await b.close();}
}
