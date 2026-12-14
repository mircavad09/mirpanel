import fs from 'node:fs';
import http from 'node:http';
import assert from 'node:assert/strict';
import {extractAdminState} from '../mirpanel-admin/core.mjs';
import {cartPageContent,cartPageScript,cartPageStyle} from '../cart-page.mjs';
const {chromium,webkit}=await import('file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs');
const products=extractAdminState(fs.readFileSync('app.js','utf8')).products;
const names=['Netflix Şəxsi','Amazon Prime Video','CapCut Pro','Spotify Premium','Zoom Pro'];
const items=names.map((title,i)=>({id:'test'+i,title,image:products.find(p=>p.title===title)?.image||products[i].image,plans:[{label:i===0?'1 ay — uzun paket adı, şəxsi profil və zəmanət':'1 ay',price:i===0?5.99:4.99,regularPrice:i===0?25:9.98}]}));
const out='outputs/cart-presentation';fs.mkdirSync(out,{recursive:true});let quoteFail=false;
const server=http.createServer(async(req,res)=>{
 const u=new URL(req.url,'http://local'),json=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
 if(u.pathname==='/api/payments/shop/quote'){
  let text='';for await(const b of req)text+=b;
  if(quoteFail)return json(503,{error:'Synthetic unavailable'});
  const rows=JSON.parse(text).items.map(x=>{const p=items.find(p=>p.id===x.productId),plan=p.plans[x.planIndex];return {...x,title:p.title,planName:plan.label,image:p.image,unitCents:Math.round(plan.price*100),standardCents:Math.round(plan.price*100),oldUnitCents:plan.regularPrice==null?null:Math.round(plan.regularPrice*100),available:3,termsMissing:false};});
  return json(200,{items:rows,totalCents:rows.reduce((n,x)=>n+x.unitCents*x.quantity,0),balanceCents:10000});
 }
 if(u.pathname==='/api/payments/storefront')return json(200,{products:items.map(p=>({...p,path:'/mehsul/'+p.id,priceCents:Math.round(p.plans[0].price*100)}))});
 if(u.pathname.startsWith('/api/'))return json(200,{});
 if(u.pathname==='/odenis'){res.writeHead(200,{'Content-Type':'text/html'});return res.end('<h1>Sintetik ödəniş mərhələsi</h1>');}
if(u.pathname==='/sebet'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><link rel="stylesheet" href="/mirpanel-admin/community/public/community.css">'+cartPageStyle+'<body class="community-page"><header style="padding:16px;border-bottom:1px solid #333">MIRPANEL · İzolyasiya edilmiş sınaq</header>'+cartPageContent+''+cartPageScript+'<script defer src="/page-navigation.js"></script>');}
 if(u.pathname==='/'||u.pathname.startsWith('/mehsul/')){
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
  return res.end(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#0d1013;color:white;font:15px system-ui}header{padding:24px;background:#191d20}main{padding:20px;display:grid;grid-template-columns:repeat(2,1fr);gap:12px}article{background:#232525;border-radius:14px;overflow:hidden}article img{width:100%}h2{font-size:16px;padding:8px}.browser-bottom-nav{position:fixed;bottom:0;height:60px;background:#20221b;width:100%;display:flex;align-items:center;justify-content:space-around}@media(min-width:700px){main{grid-template-columns:repeat(5,1fr)}.browser-bottom-nav{display:none}}</style><header>MIRPANEL · <a id="cartHeaderLink" href="/sebet">Səbət</a></header><main>${items.map(p=>'<article><img src="'+p.image+'"><h2>'+p.title+'</h2></article>').join('')}</main><nav class="browser-bottom-nav">Ana səhifə　Məhsullar　Balans　Səbət　Profilim</nav><script>const DATA=${JSON.stringify({products:items})};</script><script src="/cart-store.js"></script>`);
 }
 const file=decodeURIComponent(u.pathname.slice(1)).replace(/^community-assets\//,'mirpanel-admin/community/public/');if(file.includes('..')||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}
 res.writeHead(200,{'Content-Type':/\.m?js$/.test(file)?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.webp')?'image/webp':'image/png'});res.end(fs.readFileSync(file));
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;let writes=0;
try{for(const engine of [chromium,webkit]){const browser=await engine.launch(engine===chromium?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{});try{for(const width of [320,390,430,1440]){
 const ctx=await browser.newContext({viewport:{width,height:900}}),page=await ctx.newPage();page.setDefaultTimeout(10000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>localStorage.setItem('mirpanel.cart.v1',JSON.stringify([{productId:'test0',planIndex:0,quantity:1,termsVersion:'test'},{productId:'test1',planIndex:0,quantity:1,termsVersion:'test'}])));
 await page.route('**/api/payments/shop/quote',async r=>{const input=r.request().postDataJSON();const rows=input.items.map(x=>({...x,title:x.productId==='test0'?'Netflix Şəxsi — uzun məhsul adı':'Amazon Prime Video',planName:'1 aylıq paket',image:'/assets/logo.png',unitCents:x.productId==='test0'?599:499,oldUnitCents:x.productId==='test0'?2500:null,available:3,termsMissing:false,...(x.productId==='test0'?{warrantyMode:'guaranteed',warrantyDuration:27,warrantyUnit:'day'}:{})}));await r.fulfill({json:{items:rows,totalCents:rows.reduce((n,x)=>n+x.unitCents*x.quantity,0),balanceCents:10000}});});
 const checkAmount=async amount=>{
  await page.locator('.order-summary-total dd').filter({hasText:amount}).waitFor();
  if(width<1000)await page.getByRole('button',{name:'Ödənişə keç · '+amount,exact:true}).waitFor();
 };
 await page.goto(origin+'/sebet');const cart=page.locator('.mir-cart-page[open]');await page.locator('#mirpanel-order-summary').waitFor();await checkAmount('10,98 ₼');assert.equal(await page.locator('.mir-cart-jump').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(255, 212, 0)');assert.equal(await cart.getByRole('heading',{level:1,name:'Səbət · 2 məhsul',exact:true}).isVisible(),true);assert.equal(await cart.locator('.mir-cart-body del').count(),1);assert.match(await cart.locator('.mir-cart-saving').innerText(),/19,01/);assert.equal(await cart.locator('.mir-cart-warranty').innerText(),'27 gün zəmanət · təhvildən sonra');
 const url=page.url(),pages=ctx.pages().length;if(width<1000)await page.getByRole('button',{name:'Ödənişə keç · 10,98 ₼',exact:true}).click();await page.waitForTimeout(450);assert.equal(page.url(),url);assert.equal(ctx.pages().length,pages);assert.ok(await page.locator('#mirpanel-order-summary').evaluate(n=>n.getBoundingClientRect().top<innerHeight));
 await cart.getByRole('button',{name:'Artır: Netflix Şəxsi — uzun məhsul adı',exact:true}).click();await checkAmount('16,97 ₼');assert.match(await cart.locator('.order-summary-total dd').innerText(),/16,97/);assert.match(await cart.locator('.mir-cart-saving').innerText(),/38,02/);await cart.getByRole('button',{name:'Artır: Netflix Şəxsi — uzun məhsul adı',exact:true}).click();await checkAmount('22,96 ₼');assert.ok(await cart.getByRole('button',{name:'Artır: Netflix Şəxsi — uzun məhsul adı',exact:true}).isDisabled());
 await cart.getByRole('button',{name:'Azalt: Netflix Şəxsi — uzun məhsul adı',exact:true}).click();await checkAmount('16,97 ₼');assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));const plus=cart.getByRole('button',{name:'Artır: Netflix Şəxsi — uzun məhsul adı',exact:true});assert.equal(await plus.evaluate(n=>getComputedStyle(n).display),'grid');await page.evaluate(()=>scrollTo(0,0));if(engine===chromium)await page.screenshot({path:'outputs/cart-presentation/cart-'+width+'.png',fullPage:true});
 await cart.getByRole('button',{name:'Sil: Netflix Şəxsi — uzun məhsul adı',exact:true}).click();await checkAmount('4,99 ₼');assert.equal(await cart.locator('del,.mir-cart-saving,.mir-cart-warranty').count(),0);assert.match(await cart.locator('.order-summary-total dd').innerText(),/4,99/);assert.deepEqual(errors,[]);console.log('PASS '+engine.name()+' '+width+': page scroll only, quote/savings/summary synchronized, stock limit, no fake discount/warranty, no overflow; synthetic');await ctx.close();
 }}finally{await browser.close();}}}finally{await new Promise(r=>server.close(r));}
