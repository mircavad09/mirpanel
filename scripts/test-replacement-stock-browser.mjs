import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {pathToFileURL} from 'node:url';
const playwright=process.env.MIRPANEL_PLAYWRIGHT;
const {chromium}=await import(playwright?(playwright.startsWith('file:')?playwright:pathToFileURL(playwright).href):'playwright');
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 if(path==='/'){
  res.setHeader('content-type','text/html; charset=utf-8');
  return res.end(`<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/ready-stock-admin.css"><main></main><button id="open">Open</button><script type="module">
   import {openProblemStock} from '/problem-stock-admin.js';
   import {createStockBrowser} from '/ready-stock-browser.js';
   window.requests=[];window.available=0;
   document.querySelector('#open').onclick=()=>openProblemStock({endpoint:'/mock',source:{id:'unit',kind:'account',productId:'capcut'},
    button:document.querySelector('#open'),translate:x=>x,productName:'CapCut',api:async(_url,{body})=>{
     const req=JSON.parse(body);window.requests.push(req);
     if(req.action==='open')return {rows:[{deliveryId:'delivery',code:'100',customer:'Test Buyer',expiresOn:'2030-01-01'}]};
     if(req.action==='count')return {rows:[{deliveryId:'delivery',count:window.available}]};
     if(req.action==='reserve')return {rows:[{deliveryId:'delivery',id:'target',email:'numune@example.com',password:'Test-Pass-123',expiresAt:new Date(Date.now()+900000)}]};
     return {sent:1};
    }});
   const day='2026-02-01T00:00:00Z';
   const flow=[{from:'old@example.com',to:'middle@example.com',at:day,orderCode:'100'},
    {from:'middle@example.com',to:'new@example.com',at:day,orderCode:'100'}];
   const records=['old','middle','new','plain'].map((name,i)=>({kind:'account',id:name,saleKey:i===3?'delivery-3':'delivery-0',
    orderCode:i===3?'103':'100',email:name+'@example.com',soldAt:day,customer:'Test Buyer',memberNumber:'100',customerId:'fixture',
    chain:i===3?null:{before:flow[i-1]||null,after:flow[i]||null,flow}}));
   const stock=createStockBrowser({translate:x=>x,onProblem:row=>{window.problem=row.id;},onAccountAction:(row,action)=>{window.edited=[row.id,action];},
    renderRow:row=>{
     const button=document.createElement('button');button.className='readyAccountEdit';
     button.onclick=()=>{window.edited=row.id;};return button;
    },search:async(_product,q)=>({matches:[],sold:{
     results:records.filter(row=>row.email.includes(q)),
     relatedResults:q.includes('old')?records.slice(1,3):[],
     accountSummary:records.filter(row=>row.email.includes(q)).map(row=>({email:row.email,sales:1,problem:row.chain?.after?1:0,active:row.chain?.after?0:1,replacements:row.chain?.before?1:0})),
     warnings:q.includes('plain')?[{kind:'shared',occupied:2,limit:5}]:[]
    }})});
   document.querySelector('main').append(stock.element);
   stock.update('capcut',[...records.map(row=>({...row,product:'CapCut',bucket:'sold',manage:true,data:row})),{kind:'account',id:'ready',email:'numune@example.com',product:'Synthetic',plan:'1 ay',bucket:'ready',manage:true,data:{}}]);
   </script>`);
 }
 if(!['/problem-stock-admin.js','/ready-stock-browser.js','/ready-stock-admin.css','/problem-stock-modal.css'].includes(path)){res.writeHead(404);return res.end();}
 res.setHeader('content-type',path.endsWith('.css')?'text/css':'text/javascript');
 res.end(await readFile(new URL('../mirpanel-admin/public'+path,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
 browser=await chromium.launch(process.env.MIRPANEL_CHROME?{executablePath:process.env.MIRPANEL_CHROME}:process.platform==='win32'?{channel:'chrome'}:{});
 const page=await browser.newPage({viewport:{width:390,height:844}});
 page.setDefaultTimeout(4500);
 const errors=[];page.on('pageerror',err=>errors.push(err.message));
 await page.goto('http://127.0.0.1:'+server.address().port);
 await page.locator('#open').click();
 const dialog=page.locator('.problemStockDialog'),take=dialog.getByRole('button',{name:'📦 Stokdan'});
 await dialog.getByRole('button',{name:'✗ Hesab həqiqətən xarabdır'}).click();
 await dialog.getByText('Stokda hazır hesab yoxdur',{exact:true}).waitFor();
 assert.equal(await take.isDisabled(),true);
 await dialog.getByRole('button',{name:'Bağla',exact:true}).click();
 await page.evaluate(()=>{window.available=2;});
 await page.locator('#open').click();
 await dialog.getByRole('button',{name:'✗ Hesab həqiqətən xarabdır'}).click();
 await dialog.getByText('Stokda uyğun hesab: 2',{exact:true}).waitFor();
 await take.click();
 await dialog.getByText('Stok məlumatları dolduruldu.',{exact:true}).waitFor();
 assert.equal(await dialog.locator('input[name=email]').inputValue(),'numune@example.com');
 await dialog.getByRole('button',{name:'Bağla',exact:true}).click();
 await page.waitForFunction(()=>window.requests.some(x=>x.action==='release'));
 const actions=await page.evaluate(()=>window.requests.map(({action,draftId})=>({action,draftId})));
 assert.equal(actions.find(x=>x.action==='reserve').draftId,actions.find(x=>x.action==='release').draftId);
 assert.equal(actions.some(x=>x.action==='send'),false);
 await page.locator('[data-stock-record="account:ready"]').getByRole('button',{name:'Redaktə et'}).click();
 assert.deepEqual(await page.evaluate(()=>window.edited),['ready','edit']);
 assert.equal(await page.locator('[data-stock-record="account:ready"] .readyStockRecordOperations').count(),0);
 for(const width of [390,1280]){
  await page.setViewportSize({width,height:844});
  await page.locator('[data-stock-tab=sold]').click();
  const search=page.locator('input[type=search]');
  await search.fill('old@example.com');
  await page.getByText('✅ Hazırda müştəridədir',{exact:true}).waitFor();
  const card=page.locator('.readyStockSearchCard'),record=card.locator('[data-stock-record]');
  assert.equal(await record.count(),1);
  assert.equal(await record.locator('.readyStockRecordHeading strong').textContent(),'new@example.com');
  await card.locator('summary').click();
  assert.equal(await card.getByText('❗ Problemli',{exact:true}).count(),2);
  assert(await record.getByRole('button',{name:'İdarə et'}).isEnabled());
  if(width===390){const height=(await record.boundingBox()).height;assert(height<=88,`Current stock row height: ${height}px`);}
  if(process.env.MIRPANEL_REPLACEMENT_SHOTS)await page.screenshot({path:process.env.MIRPANEL_REPLACEMENT_SHOTS+'/problem-'+width+'.png'});
  await record.getByRole('button',{name:'İdarə et'}).click();
  const chain=page.locator('.readyStockChainDialog');assert.equal(await chain.locator('li').count(),2);
  if(process.env.MIRPANEL_REPLACEMENT_SHOTS)await page.screenshot({path:process.env.MIRPANEL_REPLACEMENT_SHOTS+'/chain-'+width+'.png'});
  await chain.getByRole('button',{name:'Bağla'}).click();
  await record.getByRole('button',{name:'Problemli hesab'}).click();
  await record.getByRole('button',{name:'Redaktə et'}).click();
  assert.deepEqual(await page.evaluate(()=>[window.problem,window.edited]),['new','new']);
  await search.fill('plain');
  await page.getByText('Paylaşılan hesab · 2/5 yer dolu',{exact:true}).waitFor();
  assert.equal(await page.getByRole('link',{name:'Test Buyer · #100'}).count(),1);
  assert(!await page.locator('main').getByText('Test-Pass-123').count());
  await search.fill('');
 }
 assert.deepEqual(errors,[]);
 console.log('PASS browser: unified sold rows, replacement chain, compact layout, shared capacity, profile links, empty stock disable, reserve preview and cancel release.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
