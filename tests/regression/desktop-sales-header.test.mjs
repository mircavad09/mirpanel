import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import pg from '../../mirpanel-admin/node_modules/pg/lib/index.js';
import {randomBytes} from 'node:crypto';
import {purchaseName,purchasePrivacy,storefrontPurchases,storefrontHighlights} from '../../mirpanel-admin/community/storefront-purchases.mjs';

const today='2026-12-21T23:00:00Z';
const products=[{id:'sample',title:'Sample product',seoSlug:'sample',bestSeller:true,image:'/assets/logo.png',plans:[{price:4,oldPrice:6}]}];
test('recent purchases have a strict 50-entry public projection, exclude test/refund/cancellation, and honor privacy',async()=>{
 const port=Number(process.env.MIRPANEL_SHOP_TEST_PORT);assert.ok(port);
 const config={host:'127.0.0.1',port,user:process.env.MIRPANEL_SHOP_TEST_USER||'shop_test',password:process.env.MIRPANEL_SHOP_TEST_PASSWORD};
 const control=new pg.Pool({...config,database:'postgres'}),database='mirpanel_v_'+randomBytes(6).toString('hex');
 await control.query('create database '+database);
 const pool=new pg.Pool({...config,database,options:'-c statement_timeout=10000'});
 try{
  await pool.query(`
   create schema mirpanel_community;
   create table mirpanel_community."user"(id text primary key,email text,name text);
   create table mirpanel_community.community_profiles(user_id text primary key,display_name text);
   create table mirpanel_community.community_order_owners(order_id integer primary key,user_id text);
   create table mirpanel_community.community_refunds(order_id integer primary key,cents integer);
   create table payment_orders(id integer primary key, product_id text, payment_confirmed boolean,payment_source text,
    status text,fulfillment_cancellation jsonb,checkout_snapshot jsonb,created_at timestamptz,approved_at timestamptz);
   insert into mirpanel_community."user" values('a','synthetic@mock-fixture.dev','Sample Customer'),('t','numune@example.com','Test Buyer');
   insert into mirpanel_community.community_order_owners select n,case when n=59 then 't' else 'a' end from generate_series(1,60) n;
   insert into payment_orders select n,case when n=56 then '__cart__' else 'sample' end,n<>58,'epoint',
    case when n=60 then 'cancelled' else 'approved' end,null,
    case when n=56 then '{"cartVersion":"2","items":[{"productId":"sample"}]}'::jsonb else null end,
    '2026-12-20T20:00:00Z'::timestamptz+n*interval '1 second',null from generate_series(1,60) n;
   insert into mirpanel_community.community_refunds values(57,50);
  `);
  const catalog=async()=>({products}),clock=()=>Date.parse(today);
  const entries=await storefrontPurchases(pool,catalog,clock);
  assert.equal(entries.length,50);
  assert.equal(entries[0].at,'2026-12-20T20:00:56.000Z');
  assert.deepEqual(entries[0],{name:'Sample C.',title:'Sample product',href:'/mehsul/sample',image:'/assets/logo.png',at:'2026-12-20T20:00:56.000Z'});
  assert.strictEqual(await storefrontPurchases(pool,catalog,()=>clock()+59_999),entries);
  assert.notStrictEqual(await storefrontPurchases(pool,catalog,()=>clock()+60_000),entries);
  assert.equal(purchaseName('numune@example.com'),'M\u00fc\u015ft\u0259ri');
  await purchasePrivacy(pool,'a',true);
  assert.equal((await storefrontPurchases(pool,catalog,clock))[0].name,'M\u00fc\u015ft\u0259ri');
  const guest=await storefrontHighlights(pool,catalog,null),mine=await storefrontHighlights(pool,catalog,'a');
  assert.equal(guest.featured.oldPrice,6);assert.equal(guest.repeat.times,undefined);assert.equal(mine.repeat.times,56);
 }finally{await pool.end();await control.end();}
});

test('desktop storefront header, resize gate, ticker and highlights browser contract',{timeout:110000},async()=>{
 const imported=await import(process.env.MIRPANEL_V_PLAYWRIGHT?pathToFileURL(process.env.MIRPANEL_V_PLAYWRIGHT).href:'playwright');
 const chromium=imported.chromium||imported.default.chromium;
 const shots=process.env.MIRPANEL_V_SHOTS;if(shots)await mkdir(shots,{recursive:true});
 const header=await readFile('customer-header.html','utf8');
 const home=await readFile('index.html','utf8');
 const support=home.match(/<aside class="desktop-home-highlights"[\s\S]*?<\/aside>/)[0];
 const fixture=`<!doctype html><html lang=az><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
 <link rel=stylesheet href="/site-header.css"><link rel=stylesheet href="/account-header.css"><link rel=stylesheet href="/cart-store.css"><link rel=stylesheet href="/home-sections.css">
 <style>body{margin:0;background:#101112;color:#eee}.hero-slider-box{background:#163e2b;min-height:160px}.site-header-inner{box-sizing:border-box}#homeHero{display:grid}</style></head>
 <body class=home-page>${header}<div class=home-discovery>Mobile quick links</div><section id=homeHero><div class=hero-slider-box id=heroSlider>Banner</div>${support}</section>
 <button id=aiSupportToggle aria-expanded=false onclick="this.setAttribute('aria-expanded','true')">Chat</button>
 <script>
 const signed=location.search.includes('signed');
 if(signed)window.mirpanelAccountProfile={id:'sample',display_name:'Sample Long Customer Display Name',balanceCents:899999};
 document.querySelector('.site-header-tools').insertAdjacentHTML('beforeend',signed
 ?'<a id="cartHeaderLink" class="cart-header-link" href="/sebet"><span>Cart</span><small>5</small></a><div class="account-header-controls"><button class="account-bell">Bell</button><button class="account-toggle"><span class="account-avatar"></span><span>v</span></button></div>'
 :'<div class="account-header-controls account-guest-controls"><button class="account-guest-toggle">Daxil ol</button></div>');
 document.querySelector('.site-header-nav').insertAdjacentHTML('beforeend','<a data-browser-nav=orders href="/sifarislerim">Sifari\u015fl\u0259rim</a>');
 </script><script src="/desktop-header.js"></script></body></html>`;
 const now=new Date().toISOString();
 const server=createServer(async(req,res)=>{
  const {pathname}=new URL(req.url,'http://localhost');let content,type='text/html';
  if(pathname==='/')content=fixture;
  else if(pathname==='/api/community/recent-purchases'){type='application/json';content=JSON.stringify({purchases:[{name:'Sample C.',title:'Sample product',href:'/mehsul/sample',image:'/assets/logo.png',at:now}]});}
  else if(pathname==='/api/community/storefront-highlights'){type='application/json';content=JSON.stringify({featured:{...products[0],href:'/mehsul/sample',price:4},repeat:{...products[0],href:'/mehsul/sample',price:4,times:2}});}
  else if(pathname==='/mehsul')content='<script id="catalogCartProducts" type="application/json">[{"id":"sample","category":"games"}]</script><a href="/mehsul?category=games" data-catalog-category="games">Games</a>';
  else if(/^\/[\w-]+\.(css|js)$/.test(pathname)||pathname==='/assets/logo.png'){
   type=pathname.endsWith('.js')?'text/javascript':pathname.endsWith('.css')?'text/css':'image/png';
   try{content=await readFile('.'+pathname);}catch{res.writeHead(404).end();return;}
  }else {res.writeHead(404).end();return;}
  res.writeHead(200,{'content-type':type});res.end(content);
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch(process.env.MIRPANEL_V_CHROME?{channel:'chrome'}:{});
 try{
  for(const width of [390,1024,1280,1440,1920]){
   const page=await browser.newPage({viewport:{width,height:850},reducedMotion:'reduce'});
   const counts=[];page.on('request',req=>{if(req.url().includes('/api/community/recent-purchases'))counts.push(req.url());});
   await page.goto('http://127.0.0.1:'+server.address().port+'/?'+(width===1280?'guest':'signed'));
   await page.locator('[data-desktop-menu-state=ready]').waitFor({state:'attached'});
   if(width<1024){
    assert.equal(await page.locator('.desktop-service-strip').count(),0);
    assert.equal(counts.length,0);assert.equal(await page.locator('.home-discovery').isVisible(),true);
   }else{
    await page.locator('.desktop-purchase').first().waitFor();
    assert.equal(counts.length,1);
    const panel=page.locator('.desktop-category-toggle + [data-panel-services]');
    assert.equal(await panel.isVisible(),true);
    assert.equal(await panel.getAttribute('href'),'/panel-xidmetleri');
    assert.equal(await page.locator('.site-header-nav [data-panel-services]').count(),1);
    const ticker=await page.locator('.desktop-purchases').boundingBox();
    const button=await panel.boundingBox();
    assert.ok(ticker.x>=button.x+button.width-1 && ticker.width>180);
    assert.equal(await page.locator('.desktop-home-highlight').count(),2);
    assert.equal(await page.locator('.home-discovery').isVisible(),false);
    assert.equal(await page.locator(width===1280?'.desktop-signup':'.desktop-account-name').isVisible(),true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    const bounds=await page.locator('.site-header-nav').evaluate(nav=>[...nav.children].filter(e=>e.getClientRects().length).map(e=>[e.getBoundingClientRect().left,e.getBoundingClientRect().right]));
    const ordered=bounds.sort((a,b)=>a[0]-b[0]);assert.ok(ordered.every((bound,i)=>i===0||bound[0]>=ordered[i-1][1]-.1),JSON.stringify(bounds));
    await page.locator('.desktop-category-toggle').click();await page.locator('.desktop-category-item').first().waitFor();
    await page.keyboard.press('Escape');assert.equal(await page.locator('.desktop-category-panel').isVisible(),false);
    await page.locator('.desktop-support-link').click();assert.equal(await page.locator('#aiSupportToggle').getAttribute('aria-expanded'),'true');
   }
   if(shots)await page.screenshot({path:join(shots,'fixture-'+width+'.png')});
   await page.close();
  }
 }finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
