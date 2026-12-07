import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {chromium,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {checkoutConsentVersion} from '../mirpanel-admin/community/public/checkout-consent.js';

const ref='90000000-0000-4000-8000-000000000001',wallet='90000000-0000-4000-8000-000000000002';
const item={productId:'ordinary',planIndex:0,quantity:1,title:'Sınaq məhsulu',planName:'Sınaq paket',unitCents:549,available:null,fields:[],termsVersion:'a'.repeat(64)};
const quote={items:[item],totalCents:549,balanceCents:549};
let state='pending',starts=0,debits=0,checks=0;
const order=(id,method='wallet')=>({id,orderId:id,mode:method,state:'submitted',orderCode:'SINAQ-549',totalCents:549,paidCents:549,paymentConfirmed:true,items:[item],payment:{state:'paid'}});
const server=http.createServer(async(req,res)=>{
 try {
 const url=new URL(req.url,'http://fixture'),p=url.pathname;
 const json=(d,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(d));};
 let body;if(req.method==='POST'){let raw='';for await(const c of req)raw+=c;body=JSON.parse(raw||'{}');}
 if(p==='/api/community/state')return json({profile:{id:'test-basket',emailVerified:true}});
 if(p==='/api/payments/shop/quote')return json(quote);
 if(p==='/api/payments/epoint/status')return json({purchaseMethods:{card:true,'apple-pay':true},methods:{'apple-pay':true},limits:{minCents:100,maxCents:50000}});
 if(p==='/api/payments/shop/epoint'&&body){assert.equal(body.expectedTotalCents,549);starts++;return json({id:ref,method:body.epointMethod,paymentUrl:'/odenis/epoint/odeme?ref='+ref});}
 if(p==='/api/payments/shop/payment-selection'){
  assert.equal(url.searchParams.get('id'),ref);
  if(url.searchParams.get('check')==='1')checks++;
  if(state==='offline')return json({error:'Isolated provider unavailable'},503);
  if(state==='success')return json({id:ref,status:'success'});
  return json({id:ref,status:state,attemptAbandoned:true,attemptClosed:state==='failed',canSwitch:state==='failed',method:'card',items:[item],quote,consentAccepted:true,checkoutConsentVersion});
 }
 if(p==='/api/payments/shop/checkout'){
  if(!body)return json(order(url.searchParams.get('id'),'epoint'));
  assert.equal(state,'failed');assert.equal(body.mode,'wallet');assert.equal(body.previousPayment,ref);assert.equal(body.expectedTotalCents,549);assert.equal(body.consentAccepted,true);
  debits++;return json(order(wallet));
 }
 if(p==='/odenis/epoint/odeme'){
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end('<h1>Sınaq bank pəncərəsi</h1><a href="/odenis?paymentReturn='+ref+'">Sifarişə qayıt</a>');
 }
 if(p==='/odenis'){
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(`<!doctype html><html lang="az"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link href="/community-assets/shop.css" rel="stylesheet"><main id="shopApp"></main><script>
   const items=${JSON.stringify([item])};
   window.MirpanelCart={apiVersion:7,set(){},clear(){},commitDraft(){},open(){},checkout:()=>items,read:()=>items,clearPaid(){},previewRows:()=>items};
   </script><script type="module" src="/community-assets/shop-ui.js"></script></html>`);
 }
 if(p==='/cart-ready.js'){res.writeHead(200,{'Content-Type':'text/javascript'});return res.end('export async function ensureCart(){}');}
 if(p.startsWith('/api/'))return json({});
 const path=p.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+p.slice(18):p.slice(1);
 if(!path||path.includes('..')||!fs.existsSync(path)||!fs.statSync(path).isFile()){res.writeHead(404);return res.end();}
 res.setHeader('Content-Type',path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':'application/octet-stream');res.end(fs.readFileSync(path));
 }catch(e){res.writeHead(500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:e.message}));}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
try {
 for(const [engine,width] of [[chromium,1440],[webkit,390]]){
  state='pending';const browser=await engine.launch(engine===chromium?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{});
  try{
   const ctx=await browser.newContext({viewport:{width,height:900}});
   await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
   const page=await ctx.newPage(),other=await ctx.newPage(),go=page.locator('.checkout-final-submit'),check=page.getByRole('button',{name:'Vəziyyəti yoxla',exact:true});
   await page.goto(origin+'/odenis');await page.locator('input[value="card"]').check();await page.locator('.checkout-consent input').check();await go.click();
   await page.getByRole('heading',{name:'Sınaq bank pəncərəsi'}).waitFor();await page.getByRole('link',{name:'Sifarişə qayıt'}).click();
   await check.waitFor();await page.locator('input[value="wallet"]').check();assert.equal(await go.isEnabled(),false);
   await page.reload();await check.waitFor();assert.equal(await page.locator('input[value="wallet"]').isChecked(),true);assert.equal(await go.isEnabled(),false);
   await other.goto(origin+'/odenis?paymentReturn='+ref);await other.getByRole('button',{name:'Vəziyyəti yoxla',exact:true}).waitFor();
   assert.equal(await other.locator('.checkout-final-submit').isEnabled(),false);
   state='success';await other.getByRole('button',{name:'Vəziyyəti yoxla',exact:true}).click();await other.locator('.shop-result').waitFor();assert.equal(debits,engine===chromium?0:1);
   state='offline';await page.reload();await check.waitFor();assert.equal(await go.isEnabled(),false);
   state='failed';await check.click();
   await page.getByRole('button',{name:'Sifarişi tamamla · 5,49 ₼'}).waitFor();assert.equal(await go.isEnabled(),true);
   await go.evaluate(btn=>{btn.click();btn.click();});await page.locator('.shop-result').waitFor();
   console.log('PASS '+engine.name()+' '+width+': Card → return → wallet → reload; open/unknown blocked, late success opens order, final failure enables 5.49 AZN, double click submits once');
  }finally{await browser.close();}
 }
 assert.equal(debits,2);assert.equal(starts,2);assert.equal(checks,4);
}finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
