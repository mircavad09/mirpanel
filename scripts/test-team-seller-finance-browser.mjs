import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const assets=new Set(['team-seller-finance.js','team-seller-finance.css','admin.css']);
const server=http.createServer(async(req,res)=>{
 const path=new URL(req.url,'http://fixture').pathname;
 if(assets.has(path.slice(1))){res.setHeader('content-type',path.endsWith('.js')?'text/javascript':'text/css');return res.end(await fs.readFile('mirpanel-admin/public'+path));}
 if(path==='/netflix.svg'){res.setHeader('content-type','image/svg+xml');return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="#b20710"/><text x="8" y="24" fill="white">N</text></svg>');}
 res.setHeader('content-type','text/html; charset=utf-8');
 res.end(`<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/admin.css"><div style="padding:12px"><main id="finance"></main><section id="orders"></section></div>
 <script type="module">
 import {mountSellerFinance,mountSellerOrderTabs} from '/team-seller-finance.js';
 const owner=location.pathname==='/owner',plan={signature:'synthetic',name:'1 ay',active:true,sellUsd:9,costUsd:7};
 const key=owner?'owner':'seller';Object.assign(plan,JSON.parse(sessionStorage.getItem(key)||'{}'));
 const stats={count:1,unpriced:0,missingRates:0,USD:[9,7,2],INR:[720,560,160],PKR:[2520,1960,560]};
 const request=async (path,body)=>{
  if(path.includes('seller-orders'))return {counts:{pending:1,today:0,all:1,cancelled:1},options:{products:[],plans:[],banks:[]},groups:[{day:'2026-12-10',count:1,USD:[0,0,0]}],items:[{id:'synthetic',code:'SINAQ',state:'cancelled',day:'2026-12-10',lines:[{title:'Netflix',plan:'1 ay',quantity:1,money:{USD:[0,0,0],INR:[0,0,0],PKR:[0,0,0]}}]}]};
  if(body){const {sellUsd,costUsd}=body.items[0];Object.assign(plan,owner?{sellUsd}:{costUsd});sessionStorage.setItem(key,JSON.stringify(owner?{sellUsd}:{costUsd}));return {ok:true};}
  return {products:[{id:'netflix',title:'Netflix',image:'/netflix.svg',active:true,category:'Abunəlik',plans:[plan]}],month:'2026-12',today:stats,monthly:stats,currencies:['INR','PKR'],exchange:{INR:80,PKR:280}};
 };
 mountSellerFinance(document.querySelector('#finance'),{owner,accountId:owner?'synthetic':undefined,request});
 if(!owner)mountSellerOrderTabs(document.querySelector('#orders'),request);
 </script>`);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port,out=process.env.MIRPANEL_SELLER_SHOTS||'outputs/seller-finance';
await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try{
 for(const width of [1366,390]){
  for(const owner of [false,true]){
   const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(4500);
   await page.goto(origin+(owner?'/owner':'/seller'));
   const input=page.getByRole('textbox',{name:(owner?'Satış qiyməti':'Maya dəyəri')+' — Netflix · 1 ay'});
   await input.waitFor();
   assert.equal(await page.locator('.paymentCostProduct img').evaluate(async n=>{await n.decode();return n.naturalWidth;}),32);
   await page.getByText('Satış sayı: 1',{exact:true}).first().waitFor();
   await page.getByText('22.22%',{exact:true}).waitFor();
   await input.fill(owner?'10':'6.50');
   await page.getByText(owner?'30.00%':'27.78%',{exact:true}).waitFor();
   await page.getByRole('button',{name:'Yadda saxla',exact:true}).click();
   await page.getByText('Yadda saxlanıldı.',{exact:true}).waitFor();
   await page.reload();await input.waitFor();assert.equal(Number(await input.inputValue()),owner?10:6.5);
   if(!owner){
    await page.getByRole('button',{name:/Ləğv edilənlər · 1/}).click();
    assert.equal(await page.locator('[data-seller-tab]').count(),4);
    await page.getByText('№SINAQ',{exact:true}).waitFor();
    if(width===390)assert.equal(await page.locator('.sellerOrderSwitch').evaluate(n=>getComputedStyle(n).gridTemplateColumns.split(' ').length),2);
   }
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   await page.screenshot({path:out+'/'+(owner?'owner':'seller')+'-'+width+'.png',fullPage:true});
   await page.close();
  }
 }
 console.log('T8 PASS: mobile and desktop, both roles, synthetic UI fixture');
}finally{await browser.close();await new Promise(r=>server.close(r));}
