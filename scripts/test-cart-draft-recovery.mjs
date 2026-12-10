import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import {execFileSync} from 'node:child_process';
import {chromium,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {shopFixture} from './shop-test-fixture.mjs';
import {termsInfo} from '../mirpanel-admin/cart-drafts.mjs';
import {createShop} from '../mirpanel-admin/shop.mjs';
import {handleShop} from '../mirpanel-admin/shop-http.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {createBrowserOrders} from '../mirpanel-admin/browser-orders.mjs';
import {extractAdminState} from '../mirpanel-admin/core.mjs';

process.env.MIRPANEL_CART_V2_TEST='1';
const fixture=await shopFixture(),{pool,store,catalog}=fixture;
const config={encryptionKey:crypto.randomBytes(32).toString('base64'),tokenSecret:crypto.randomBytes(32).toString('base64')};
const security=createPaymentSecurity(config),browserOrders=createBrowserOrders({security,store,enabled:true});
const liveCatalog=extractAdminState(await fs.readFile('app.js','utf8'));
const products=['spotify','canva'].map(id=>liveCatalog.products.find(p=>p.id===id&&p.active!==false));
catalog.products.push(...products);
let catalogReads=0;
const shop=createShop({context:async()=>({pool,user:null}),catalog:async()=>catalog,draftCatalog:async()=>{catalogReads++;return catalog;},store,config});
const requests=[];
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const baseline=process.argv.includes('--before');
const readBody=async req=>{const chunks=[];for await(const chunk of req)chunks.push(chunk);return JSON.parse(Buffer.concat(chunks));};
const json=async(req,res,status,value)=>{
 const mode=req.headers['x-test-mode'];
 const isSaved=req.method==='POST'&&req.url.startsWith('/api/payments/shop/draft')&&status===200&&value.draftId;
 if(isSaved){
  requests.push({kind:'saved',id:value.draftId,mode});
  if(mode==='late')await delay(950);
  if(mode==='weak')await delay(160);
 }
 if(!res.destroyed){res.setHeader('Content-Type','application/json');res.writeHead(status);res.end(JSON.stringify(value));}
};
const server=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://localhost');
  if(req.headers['x-test-cookie'])req.headers.cookie=req.headers['x-test-cookie'];
  if(url.pathname==='/'){
   res.setHeader('Content-Type','text/html; charset=utf-8');
   return res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><button id="start">Məhsulu seç</button><script src="/cart-store.js"></script><script type="module">import{startCartEntry}from'/community-assets/cart-entry.js';const p=${JSON.stringify(products)}.find(x=>x.id===new URL(location.href).searchParams.get('product'));document.querySelector('button').onclick=()=>startCartEntry(p,p.plans[0]);</script>`);
  }
  if(url.pathname.endsWith('/terms')){
   const p=catalog.products.find(x=>x.id===url.searchParams.get('productId'));
   return json(req,res,200,{items:[{productId:p.id,planIndex:0,planName:'1 ay',...termsInfo(p,p.plans[0],0)}]});
  }
  if(url.pathname==='/api/payments/shop/draft'){
   requests.push({kind:req.method,id:url.searchParams.get('id'),mode:req.headers['x-test-mode']});
   if(req.method==='GET'&&req.headers['x-test-mode']==='late'){
    const before=catalogReads,receipt=await shop.draftReceipt(req,browserOrders.read(req),url.searchParams.get('id'));
    assert.equal(catalogReads,before);
    assert.deepEqual(Object.keys(receipt).sort(),['draftId','lineId','mergeKey','planIndex','productId','termsVersion']);
   }
  }
  if(/^\/api\/payments\/shop\/draft(?:s|\/remove)?$/.test(url.pathname))
   return await handleShop({req,res,url,shop,browserOrders,security,readBody,store,config,json:(...args)=>void json(...args),rate:async()=>{}});
  if(url.pathname.startsWith('/api/'))return json(req,res,503,{error:'Sınaq səbətindən sonra sorğu dayandırılıb.'});
  const name=url.pathname.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+url.pathname.slice(18):url.pathname.slice(1);
  if(!/^[\w/-]+\.(?:m?js|css)$/.test(name))return json(req,res,404,{});
  const source=baseline&&name.endsWith('/cart-entry.js')?execFileSync('git',['show','09269979:'+name]):await fs.readFile(name);
  res.setHeader('Content-Type',name.endsWith('.css')?'text/css':'text/javascript');res.end(source);
 }catch(error){await json(req,res,error.status||500,{code:error.code,error:'Sınaq sorğusu tamamlanmadı.'});}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
try{
 if(!baseline){
  const [p]=products,id=crypto.randomUUID();
  const args={method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
   id,productId:p.id,planIndex:0,termsVersion:termsInfo(p,p.plans[0],0).termsVersion,values:{email:'buyer@example.invalid',password:'Synthetic-only'}
  })};
  const url=origin+'/api/payments/shop/draft?recoverable=1';
  const initial=await fetch(url,args);
  assert.equal(initial.status,428);
  assert.equal((await initial.json()).code,'CART_OWNER_REQUIRED');
  assert.equal((await pool.query('select id from shop_drafts where id=$1',[id])).rowCount,0);
  const ownerCookie=initial.headers.get('Set-Cookie').split(';')[0];
  assert.equal((await fetch(url,{...args,headers:{...args.headers,Cookie:ownerCookie}})).status,200);
  const receipt=url+'&id='+id;
  assert.equal((await fetch(receipt)).status,404);
  assert.equal((await fetch(receipt,{headers:{Cookie:ownerCookie}})).status,200);
 }
 for(const [engine,width] of baseline?[[chromium,390]]:[[chromium,1440],[webkit,390]]){
  const browser=await engine.launch(engine===chromium?{channel:'chrome'}:{});
  try{
   for(const p of baseline?[products[0]]:products){
    for(const mode of baseline?['late']:['normal','weak','late','offline']){
     requests.length=0;
     const page=await browser.newPage({viewport:{width,height:844},extraHTTPHeaders:{'x-test-mode':mode}});
     await page.addInitScript(()=>{
      const native=window.setTimeout;
      window.setTimeout=(callback,ms,...args)=>native(callback,ms===12000?650:ms,...args);
     });
     // Loopback transport is HTTP. Pass the production-format test cookie to
     // the fixture without relaxing the application's Secure cookie policy.
     const seed=await page.request.get(origin+'/api/payments/shop/drafts');
     const cookie=seed.headers()['set-cookie'].split(';')[0];
     await page.setExtraHTTPHeaders({'x-test-mode':mode,'x-test-cookie':cookie});
     const routes=[];
     let offline=mode==='offline';
     await page.route('**/api/payments/shop/draft?**',async route=>{
      routes.push(route.request().method());
      if(offline)return route.abort('internetdisconnected');
      return route.continue();
     });
     await page.goto(origin+'/?product='+p.id);
     await page.locator('#start').click();
     const dialog=page.locator('.cart-entry');
     await dialog.locator('form,.cart-warning-body').first().waitFor();
     if(await dialog.locator('.cart-warning-body').count()){
      await dialog.getByRole('checkbox').check();
      await dialog.getByRole('button',{name:'Təsdiqləyirəm'}).click();
     }
     const email='buyer@example.invalid';
     await dialog.locator('input[type=email]').fill(email);
     const password='Synthetic.Only!123';
     const input=dialog.getByLabel(/şifrəsi/i);
     if(p.id==='spotify')await input.fill(password);
     await dialog.getByRole('button',{name:'Davam et',exact:true}).evaluate(button=>{button.click();button.click();});
     if(baseline){
      await dialog.getByText(/Cavab gecikir/).waitFor();
      assert.equal(await page.evaluate(()=>MirpanelCart.read().length),0);
      const id=requests.find(r=>r.kind==='saved').id;
      assert.equal((await pool.query('select count(*)::int n from shop_drafts where id=$1',[id])).rows[0].n,1);
      console.log('PASS baseline: mobile draft persisted but the timed-out form never reached the cart');
     }else{
      if(offline){
       await dialog.getByRole('button',{name:'Yenidən cəhd et'}).waitFor({timeout:3000});
       assert.equal(await dialog.locator('input[type=email]').inputValue(),email);
       if(p.id==='spotify')assert.equal(await input.inputValue(),password);
       assert.equal(await page.evaluate(()=>MirpanelCart.read().length),0);
       if(engine===webkit&&p.id==='spotify'){
        await fs.mkdir('outputs/cart-draft-recovery',{recursive:true});
        await dialog.screenshot({path:'outputs/cart-draft-recovery/spotify-offline-mobile.png',mask:[dialog.locator('input[type=email]'),input]});
       }
       offline=false;
       await dialog.getByRole('button',{name:'Yenidən cəhd et'}).click();
      }
      await page.locator('.mir-cart-drawer[open]').waitFor();
      const lines=await page.evaluate(()=>MirpanelCart.read());
      assert.equal(lines.length,1);assert.equal(lines[0].quantity,1);assert.equal(lines[0].productId,p.id);
      assert.equal(requests.filter(r=>r.kind==='POST').length,1);
      assert.equal(requests.filter(r=>r.kind==='saved').length,1);
      if(mode==='late')assert.deepEqual(routes,['POST','GET']);
      const row=(await pool.query('select details_cipher from shop_drafts where id=$1',[lines[0].draftId])).rows[0];
      const values=JSON.parse(security.decryptSecret(row.details_cipher));
      assert.equal(values.email,email);
      if(p.id==='spotify')assert.equal(values.password,password);
      assert.equal(await page.evaluate(p=>JSON.stringify({...localStorage,...sessionStorage}).includes(p),password),false);
      console.log('PASS',engine.name(),width,p.id,mode);
     }
     await page.context().close();
    }
   }
  }finally{await browser.close();}
 }
 assert.equal((await pool.query('select count(*)::int n from payment_orders')).rows[0].n,0);
}finally{await new Promise(resolve=>server.close(resolve));await fixture.close();}
