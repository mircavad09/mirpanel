import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

test('sold search shows one current account over collapsed replacement history',{timeout:55000},async()=>{
 const pw=process.env.MIRPANEL_PLAYWRIGHT;
 const {chromium}=await import(pw?(pw.startsWith('file:')?pw:pathToFileURL(pw).href):'playwright');
 const browser=await chromium.launch(process.env.MIRPANEL_CHROME?{executablePath:process.env.MIRPANEL_CHROME}:process.platform==='win32'?{channel:'chrome'}:{});
 const js=await readFile('mirpanel-admin/public/ready-stock-browser.js','utf8'),css=await readFile('mirpanel-admin/public/ready-stock-admin.css','utf8');
 try{
  const now=new Date(new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Baku'})).getUTCFullYear();
  const steps=[{from:'first@example.com',to:'second@example.com',at:now+'-12-17T08:00:00Z'},
   {from:'second@example.com',to:'current@example.com',at:now+'-12-20T08:00:00Z'}];
  for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:844}});page.setDefaultTimeout(4000);
   const errors=[];page.on('pageerror',error=>errors.push(error.message));
   const origin='https://stock.example.test';
   await page.route(origin+'/**',route=>new URL(route.request().url()).pathname==='/stock.js'
    ?route.fulfill({contentType:'text/javascript',body:js})
    :route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{background:#0e0f12;color:#e8e8ea;font:14px Segoe UI,sans-serif;margin:16px}main{max-width:560px;margin:auto}.btn{background:#22242a;color:inherit;border:1px solid #353841;border-radius:8px}'+css+'</style><main></main>'}));
   await page.goto(origin);
   await page.evaluate(async({steps,now})=>{
    const {createStockBrowser}=await import('/stock.js');
    const rows=['first','second','current','single'].map((id,i)=>({id,kind:'account',saleKey:i===3?'single':'chain',
     orderCode:i===3?'200':'100',email:id+'@example.com',customer:'Test Buyer',memberNumber:'80',product:'CapCut Pro',
     active:true,expiresOn:(now+1)+'-01-11',soldAt:i===0?now+'-12-12T08:00:00Z':steps[Math.min(i-1,1)].at,
     chain:i===3?null:{before:steps[i-1]||null,after:steps[i]||null,flow:steps}}));
    const api=createStockBrowser({translate:x=>x,onProblem:row=>{window.issue=row.id;},onSoldView:row=>{window.view=row.id;},renderRow:row=>{
     const button=document.createElement('button');button.className='readyAccountEdit';button.onclick=()=>{window.edit=row.id;};return button;
    },search:async(_product,q)=>({matches:[],sold:{
     results:q==='200'?[rows[3]]:q.includes('@')?[rows[0]]:rows.slice(0,3),relatedResults:q.includes('@')?rows.slice(1,3):[],
     accountSummary:[{email:rows[0].email,sales:1,problem:1,active:0,replacements:0}]
    }})});
    document.querySelector('main').append(api.element);
    api.update('capcut',rows.map(row=>({...row,bucket:'sold',manage:true,data:row})));
   },{steps,now});
   await page.locator('[data-stock-tab=sold]').click();
   const box=page.locator('input[type=search]'),card=page.locator('.readyStockSearchCard');
   for(const query of ['100','first@example.com','Test Buyer']){
    await box.fill(query);
    const current=card.getByText('current@example.com',{exact:true});await current.waitFor();
    assert.equal(await card.count(),1);
    assert.match(await card.textContent(),/№100.*Test Buyer.*#80.*CapCut Pro.*11 yanvar/);
    assert(await card.getByText('✅ Hazırda müştəridədir',{exact:true}).isVisible());
    assert.equal(await page.getByText(/Bu e-poçt .*satışda istifadə olunub/).count(),0);
    const old=card.locator('details'),summary=old.locator('summary');
    assert.equal(await old.getAttribute('open'),null);
    assert(!await old.getByText('second@example.com',{exact:true}).isVisible());
    await summary.click();
    assert.deepEqual(await old.locator('.readyStockSearchOldEmail').allTextContents(),['second@example.com','first@example.com']);
    assert(await old.getByText('17 dekabr verildi → 20 dekabr problem, dəyişdirildi',{exact:true}).isVisible());
    if(query==='100'&&process.env.MIRPANEL_STOCK_CHAIN_SHOTS)await page.screenshot({path:join(process.env.MIRPANEL_STOCK_CHAIN_SHOTS,'stock-search-'+width+'.png')});
    await summary.click();
    assert.equal(await old.getAttribute('open'),null);
   }
   await card.getByRole('button',{name:'Problemli hesab'}).click();
   await card.getByRole('button',{name:'İdarə et'}).click();
   await card.getByRole('button',{name:'Redaktə et'}).click();
   assert.deepEqual(await page.evaluate(()=>[window.issue,window.view,window.edit]),['current','current','current']);
   await box.fill('200');await card.getByText('single@example.com',{exact:true}).waitFor();
   assert.equal(await card.locator('details').count(),0);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   assert.deepEqual(errors,[]);
   await page.close();
  }
 }finally{await browser.close();}
});
