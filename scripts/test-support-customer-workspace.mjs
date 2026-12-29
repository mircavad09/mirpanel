import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {supportAdminFixture} from './support-admin-fixture.mjs';
import {supportStaff} from '../mirpanel-admin/community/private-support.mjs';
import {adminDirectory} from '../mirpanel-admin/community/admin-directory.mjs';

const baseline=process.env.MIRPANEL_SUPPORT_BASELINE==='1';
const f=await supportAdminFixture(),{pool,ids}=f;
let server,browser;
try{
 await pool.query(`create table if not exists community_customer_activity(user_id text primary key,last_seen timestamptz);
  create table if not exists user_special_prices(user_id text,product_id text,cents bigint);
  create table if not exists community_presence(user_id text,session_id text,tab_id text,last_seen timestamptz);
  create table if not exists session(id text,"userId" text,"expiresAt" timestamptz);
  create table if not exists problem_stock_deliveries(id uuid primary key,delivery_id uuid,order_id uuid,user_id text,actor text,cipher text,created_at timestamptz)`);
 const waiting=await f.order('a',{title:'Sınaq hazırlanır',status:'reviewing'});
 const cancelled=await f.order('a',{title:'Sınaq ləğv edildi',status:'cancelled'});
 await f.order('a',{title:'Sınaq ödənilməyib',status:'reviewing',paid:false});
 await pool.query(`update payment_orders set amount=3.49,status='reviewing',approved_at='2026-12-14 23:59:00Z' where id=$1`,[f.orders.a]);
 const {rows:[{id:delivery}]}=await pool.query('select id from customer_order_deliveries where order_id=$1',[f.orders.a]);
 for(let i=1;i<=2;i++){
  const id=f.id(),cipher=f.security.encryptSecret(JSON.stringify({id,deliveryId:delivery,orderId:f.orders.a,userId:'a',credentials:{email:'numune@example.com',password:'Test-Pass-123'},oldEmail:'numune@example.com',reason:'Sınaq səbəbi '+i}));
  await pool.query("insert into problem_stock_deliveries values($1,$2,$3,'a','owner:owner',$4,current_timestamp+$5*interval '1 second')",[id,delivery,f.orders.a,cipher,i]);
 }
 const {orders}=await supportStaff(pool,'owner','orders',{}, {id:ids.a});
 assert.equal(orders.length,4);
 const detail=await f.detail('owner',ids.a,f.orders.a);
 await assert.rejects(f.detail('staff',ids.a,f.orders.a),{status:403});
 await assert.rejects(supportStaff(pool,'seller','orders',{}, {id:ids.a}),{status:403});
 await assert.rejects(f.detail('owner',ids.b,f.orders.a),{status:404});
 const directory=await adminDirectory(pool,{total:async()=>0,config:async()=>({tiers:[]})},{id:'a',loadCatalog:async()=>({products:[]})});
 if(baseline){
  assert.equal(directory.user.orderCount,0);
  assert.equal(directory.totalCents,0);
  assert.equal(detail.replacements,undefined);
  console.log('BASELINE: profil sayğacı 0, əvəzləmə tarixçəsi yoxdur; staff/seller icazə sərhədləri eynidir.');
 }else{
  const {supportCustomerProfile}=await import('../mirpanel-admin/community/support-customer-profile.mjs');
  const stats=await supportCustomerProfile(pool,ids.a);
  assert.equal(stats.orderCount,orders.length,'the profile and the orders window count the same rows');assert.equal(stats.spentCents,'948');
  assert.equal(directory.user.orderCount,2);assert.equal(directory.totalCents,Number(stats.spentCents));
  assert.deepEqual(detail.replacements.map(r=>r.reason),['Sınaq səbəbi 2','Sınaq səbəbi 1']);
  assert(!JSON.stringify(detail.replacements).includes('Test-Pass-123'));
  assert.equal(orders.find(o=>o.id===waiting).presentation.label,'Hazırlanır');
  assert.equal(orders.find(o=>o.id===cancelled).presentation.label,'Ləğv edildi');
  assert.equal(orders.find(o=>o.id===f.orders.a).presentation.label,'Tamamlanıb');
  console.log('PASS PostgreSQL: counts, status, history, thread ownership and staff/seller access.');
  if(!process.argv.includes('--data-only')){
  const {chromium}=await import('file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs');
  let sent=0;const calls=[];
  server=http.createServer(async(req,res)=>{
   const u=new URL(req.url,'http://local'),p=u.pathname,action=p.split('/').at(-1);
   const json=(body,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(body));};
   try{
    if(p==='/api/session')return json({csrfToken:'synthetic'});
    if(p==='/mock-profile/users/a')return json(directory);
    if(p==='/mock-profile/wallet')return json({cents:'0',items:[],debitAvailable:true});
    if(p==='/mock-profile/staff-role')return json({enabled:false});
    if(p.startsWith('/api/admin/community/support/')){
     calls.push(action);
     let b={};if(req.method==='POST'){let raw='';for await(const s of req)raw+=s;b=JSON.parse(raw||'{}');}
     const q=Object.fromEntries(u.searchParams);
     if(action==='events')return json({},404);
     if(action==='profile')return json(await supportCustomerProfile(pool,q.id));
     if(action==='order')return json(await f.detail('owner',q.id,q.order));
     if(action==='send')sent++;
     return json(await supportStaff(pool,'owner',action,b,q,{adminTimeline:true}));
    }
    if(p==='/admin.html'){
     res.setHeader('Content-Type','text/html; charset=utf-8');
     if(u.searchParams.has('topupUser'))return res.end(`<meta name="viewport" content="width=device-width"><main id="root"></main><script type="module">
      import {mountUsers} from '/admin-wallet-users.js';
      mountUsers({root:document.querySelector('#root'),alive:()=>true,call:async path=>{
       const response=await fetch('/mock-profile'+path);if(!response.ok)throw Error('Sınaq sorğusu bağlıdır.');return await response.json();
      }});
     </script>`);
     return res.end('<meta name="viewport" content="width=device-width"><style>body{margin:0;background:#101214;color:#ddd}</style><header class="topbar"></header><div id="liveSupportView"></div><script>localStorage.setItem("mirpanel.team.lang","en")</script><script type="module" src="/admin-private-support.js"></script>');
    }
    const dir=p.startsWith('/community-assets/')?'mirpanel-admin/community/public/':
     ['/notification-sounds.js','/checkout-sounds.js','/order-card-presentation.mjs'].includes(p)?'':p==='/assets/logo.png'?'assets/':'mirpanel-admin/public/';
    const asset=p.split('/').at(-1);
    if(!/^[a-z0-9._-]+\.(?:m?js|css|webp|svg|json|png)$/i.test(asset))return json({},404);
    const data=await readFile(dir+asset);
    res.setHeader('Content-Type',asset.endsWith('.css')?'text/css':/\.m?js$/.test(asset)?'text/javascript':'application/octet-stream');res.end(data);
   }catch(e){json({error:e.status?e.message:'Sınaq sorğusu alınmadı.'},e.status||404);}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  await mkdir('outputs/support-customer-workspace',{recursive:true});
  for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:850}}),errors=[],failedAssets=[];
   page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{
    if(r.status()>=400&&r.request().resourceType()==='script')failedAssets.push(new URL(r.url()).pathname+' '+r.status());
   });page.setDefaultTimeout(4500);
   await page.goto(origin+'/admin.html#canli-destek');
   await page.getByPlaceholder('Ad, e-poçt və ya sifariş nömrəsi').waitFor().catch(e=>{
    throw Error('Dəstək açılmadı: '+JSON.stringify({errors,failedAssets}),{cause:e});
   });
   assert.equal(await page.locator('.ps-filters button').count(),5);
   await page.locator('[data-thread-id="'+ids.a+'"]').click();
   const composer=page.getByPlaceholder('Cavabınızı yazın…');await composer.fill('Sınaq qaralaması');await composer.blur();
   await page.locator('.ps-orders-open').click();
   let d=page.getByRole('dialog');await d.getByRole('heading',{name:/· 4 sifariş/}).waitFor();
   assert.equal(await d.locator('[aria-expanded=true]').count(),0);
   assert.match(await d.innerText(),/Hazırlanır/);assert.match(await d.innerText(),/Ləğv edildi/);
   await d.locator('.ps-order-card').filter({hasText:'Əvəzləmə'}).click();
   await d.getByText('Əvəzləmə №2',{exact:false}).waitFor();
   assert.equal(await d.getByLabel('Şifrə',{exact:true}).getAttribute('type'),'text');
   assert.match(await d.innerText(),/Alınıb \/ Təhvil/);
   await page.screenshot({path:'outputs/support-customer-workspace/orders-'+width+'.png'});
   await page.keyboard.press('Escape');await d.waitFor({state:'detached'});
   await page.locator('.ps-more summary').click();
   const start=performance.now();
   await page.getByRole('button',{name:/Müştəri profili/}).click();
   const profile=page.getByRole('complementary',{name:'Müştəri profili'});
   await profile.getByText('Ümumi xərcləyib',{exact:true}).waitFor();
   const ms=Math.round(performance.now()-start);
   assert(ms<1000,'Profile time: '+ms);
   assert.match(await profile.getByRole('link',{name:'Tam profil ↗'}).getAttribute('href'),/topupUser=a#communityUsers/);
   if(width===1280){
    const [popup]=await Promise.all([page.waitForEvent('popup'),profile.getByRole('link',{name:'Tam profil ↗'}).click()]);
    popup.setDefaultTimeout(4500);
    await popup.locator('.wu-detail-stats').getByText('9.48 AZN').waitFor();
    assert.equal(await popup.locator('.wu-detail-stats span').textContent(),'2');
    await popup.close();
    const [balancePopup]=await Promise.all([page.waitForEvent('popup'),profile.getByRole('link',{name:'Balansı idarə et'}).click()]);
    balancePopup.setDefaultTimeout(4500);
    await balancePopup.getByRole('dialog',{name:'Balansı idarə et'}).waitFor();await balancePopup.close();
   }
   assert.equal(await composer.inputValue(),'Sınaq qaralaması');
   assert.equal(page.url(),origin+'/admin.html#canli-destek');
   assert(!calls.includes('state'));
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.screenshot({path:'outputs/support-customer-workspace/profile-'+width+'.png'});
   if(width<=768){
    const box=await profile.boundingBox();assert.equal(Math.round(box.width),width);
    await profile.getByRole('button',{name:'Müştəri profilini bağla'}).click();await profile.waitFor({state:'hidden'});
    await page.getByRole('button',{name:'Söhbət siyahısına qayıt',exact:true}).click();
   }
   await page.locator('[data-thread-id="'+ids.b+'"]').click();
   if(width<=768){await page.locator('.ps-more summary').click();await page.getByRole('button',{name:/Müştəri profili/}).click();}
   await profile.getByText('Bu müştərinin hələ sifarişi yoxdur.',{exact:true}).waitFor();
   await page.keyboard.press('Escape');await profile.waitFor({state:'hidden'});
   await page.locator('.ps-orders-open').click();
   d=page.getByRole('dialog');await d.getByText('Bu müştərinin hələ sifarişi yoxdur.',{exact:true}).waitFor();
   await page.keyboard.press('Escape');assert.deepEqual(errors,[]);
   console.log(`PASS Chromium ${width}px: orders, history, authorized account, dates, profile ${ms} ms, empty state and no new page errors.`);
   await page.close();
  }
  assert.equal(sent,0);
  }
 }
}finally{
 await browser?.close();if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}await f.close();
}
