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
  return res.end(`<!doctype html><meta name="viewport" content="width=device-width"><main></main><button id="open">Open</button><script type="module">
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
   const stock=createStockBrowser({translate:x=>x,search:async()=>({matches:[],sold:{customerCount:3,results:['sale','replacement','replaced'].map((type,i)=>({
    type,orderCode:String(100+i),id:'unit-'+i,email:'numune@example.com',soldAt:'2026-02-01T00:00:00Z',customer:'Test Buyer',memberNumber:'100',customerId:'fixture'
   }))}})});
   document.querySelector('main').append(stock.element);stock.update('capcut',[]);
   </script>`);
 }
 if(!['/problem-stock-admin.js','/ready-stock-browser.js'].includes(path)){res.writeHead(404);return res.end();}
 res.setHeader('content-type','text/javascript');
 res.end(await readFile(new URL('../mirpanel-admin/public'+path,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
 browser=await chromium.launch(process.env.MIRPANEL_CHROME?{executablePath:process.env.MIRPANEL_CHROME}:process.platform==='win32'?{channel:'chrome'}:{});
 const page=await browser.newPage({viewport:{width:390,height:844}});
 page.setDefaultTimeout(2500);
 const errors=[];page.on('pageerror',err=>errors.push(err.message));
 await page.goto('http://127.0.0.1:'+server.address().port);
 await page.locator('#open').click();
 const dialog=page.locator('.problemStockDialog'),take=dialog.getByRole('button',{name:'📦 Stokdan'});
 await dialog.getByText('Stokda hazır hesab yoxdur',{exact:true}).waitFor();
 assert.equal(await take.isDisabled(),true);
 await dialog.getByRole('button',{name:'Bağla',exact:true}).click();
 await page.evaluate(()=>{window.available=2;});
 await page.locator('#open').click();
 await dialog.getByText('Stokda uyğun hesab: 2',{exact:true}).waitFor();
 await take.click();
 await dialog.getByText('Stok məlumatları dolduruldu.',{exact:true}).waitFor();
 assert.equal(await dialog.locator('input[name=email]').inputValue(),'numune@example.com');
 await dialog.getByRole('button',{name:'Bağla',exact:true}).click();
 await page.waitForFunction(()=>window.requests.some(x=>x.action==='release'));
 const actions=await page.evaluate(()=>window.requests.map(({action,draftId})=>({action,draftId})));
 assert.equal(actions.find(x=>x.action==='reserve').draftId,actions.find(x=>x.action==='release').draftId);
 assert.equal(actions.some(x=>x.action==='send'),false);
 await page.locator('[data-stock-tab=sold]').click();
 await page.locator('input[type=search]').fill('numune');
 await page.getByText('Bu hesab 3 müştəriyə verilib',{exact:true}).waitFor();
 for(const label of ['Satış','Əvəzləmə','Əvəzlənib'])assert.equal(await page.getByText(label,{exact:true}).count(),1);
 assert.equal(await page.getByRole('link',{name:'Test Buyer · #100'}).count(),3);
 assert(!await page.locator('main').getByText('Test-Pass-123').count());
 assert.deepEqual(errors,[]);
 console.log('PASS browser: sold search labels, duplicate-customer banner, profile links, empty stock disable, reserve preview and cancel release.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
