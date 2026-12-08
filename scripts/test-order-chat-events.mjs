import fs from 'node:fs';import http from 'node:http';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import pg from '../mirpanel-admin/node_modules/pg/lib/index.js';
import {orderChatCards,orderChatHistory,claimOrderChatEvent,orderBellItems,readOrderBell} from '../mirpanel-admin/community/order-chat.mjs';
import {subscriptionBellSeeds} from '../mirpanel-admin/community/subscription-bell.mjs';
import {onRequest} from '../functions/odenis/epoint/[[path]].js';
import {webkit,chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const port=Number(process.env.MIRPANEL_SHOP_TEST_PORT);assert(port>1024&&port<65536);
const conn={host:'127.0.0.1',port,user:'shop_test'},db='mirpanel_order_chat_'+randomUUID().replaceAll('-','');
const root=new pg.Pool({...conn,database:'postgres'});await root.query('create database '+db);
const pool=new pg.Pool({...conn,database:db});
const at=new Date(Math.max(Date.now(),Date.parse('2026-12-08T22:40:00Z'))).toISOString();
const out=process.argv[2]||'outputs/order-chat-events';fs.mkdirSync(out,{recursive:true});
const rows=new Map();let server,contextUser='a',signedIn=true,loginProbe=false;
const add=async({source='wallet',user=contextUser,title='CapCut Pro',paid=true}={})=>{
 const order={id:randomUUID(),code:'TEST-'+(rows.size+101),source,user,title};rows.set(order.id,order);
 await pool.query('insert into payment_orders values($1,$2,$3,$4,$5,1,5.99,\'AZN\',\'approved\',$6,$6,null,$7,$8,$9)',[order.id,order.code,title.toLowerCase(),title,'1 aylıq',at,source,paid,{orderConsent:{format:1,acceptedAt:at,policy:{sections:[]},items:[{warranty:'20 gün',secret:'NOT-FOR-CHAT'}]}}]);
 await pool.query('insert into mirpanel_community.community_order_owners values($1,$2)',[order.id,user]);
 if(source==='epoint')await pool.query('insert into mirpanel_community.epoint_purchases values($1,$2,$3)',[order.id,user,paid?at:null]);return order;
};
const deliver=async o=>pool.query('insert into mirpanel_community.customer_order_deliveries values($1,0,1,$2)',[o.id,new Date(Date.parse(at)+1000).toISOString()]);
try{
 await pool.query(`create schema mirpanel_community;create table payment_orders(id uuid primary key,order_code text,product_id text,product_title text,plan_name text,quantity int,amount numeric,currency text,status text,created_at timestamptz,approved_at timestamptz,completed_at timestamptz,payment_source text,payment_confirmed boolean,checkout_snapshot jsonb);
 create table mirpanel_community.community_order_owners(order_id uuid,user_id text);
 create table mirpanel_community.customer_order_deliveries(order_id uuid,line_index int,quantity int,delivered_at timestamptz);
 create table mirpanel_community.epoint_purchases(order_id uuid,user_id text,paid_at timestamptz)`);
 const pending=await add({source:'epoint',user:'db',paid:false}),wallet=await add({user:'db'});assert.deepEqual((await orderChatHistory(pool,'db')).items.map(x=>x.id),[wallet.id+':paid']);
 await deliver(wallet);const events=(await orderChatHistory(pool,'db')).items;assert.equal(events.length,2);assert(!JSON.stringify(events).includes('NOT-FOR-CHAT'));
 assert.equal((await claimOrderChatEvent(pool,'other',events[0].id)).event,null);
 const claims=await Promise.all([claimOrderChatEvent(pool,'db',events[0].id),claimOrderChatEvent(pool,'db',events[0].id)]);
 assert.equal(claims.filter(x=>x.event).length,1);assert.equal((await orderChatHistory(pool,'db')).items.length,2);
 assert.equal((await orderBellItems(pool,'db')).unread,2);
 await readOrderBell(pool,'other','order:'+events[0].id);assert.equal((await orderBellItems(pool,'db')).unread,2);
 await Promise.all([readOrderBell(pool,'db','order:'+events[0].id),readOrderBell(pool,'db','order:'+events[0].id)]);
 assert.equal((await orderBellItems(pool,'db')).unread,1);
 const sub={id:wallet.id,startsOn:'2026-11-10',expiresOn:'2026-12-12',title:'Amazon Prime'};
 for(const [day,days] of [['2026-12-09',[3]],['2026-12-10',[3,2]],['2026-12-11',[3,2,1]],['2026-12-12',[3,2,1]],['2026-12-13',[0]]])assert.deepEqual(subscriptionBellSeeds([sub],day).map(x=>x.days),days);
 await pool.query('update payment_orders set payment_confirmed=true where id=$1',[pending.id]);await pool.query('update mirpanel_community.epoint_purchases set paid_at=$2 where order_id=$1',[pending.id,at]);
 assert.equal((await orderChatHistory(pool,'db')).items.length,3);
 assert.equal(orderChatCards({payment_confirmed:true,created_at:at,payment_source:'wallet',order_code:'P',amount:5,status:'completed',quantity:2,delivery_records:[{line:0,quantity:1,at}]}).length,1);
 console.log('PASS PostgreSQL: methods, authoritative timestamps, partial delivery, owner isolation, atomic concurrent claim, durable history, no credentials');

 const dashboard=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{background:#111;color:white;font:16px system-ui}main{padding:10px}.account-notices{width:260px;background:#1c1e22;border:1px solid #414248;border-radius:14px;padding:12px}.account-row{display:block;color:white;padding:10px;border-bottom:1px solid #333}</style><link rel="stylesheet" href="/community-notices.css"><button class="account-bell" onclick="document.getElementById('accountNotifications').hidden=false">Bildirişlər</button><div id="accountNotifications" class="account-notices" hidden></div><main id="shopApp"><h1>Sintetik MirPanel</h1></main><script>window.mirpanelAccountProfile={user_id:'test'}</script><script src="/community-notices.js"></script><script src="/support-widget.js"></script>`;
 server=http.createServer(async(req,res)=>{const u=new URL(req.url,'http://fixture'),path=u.pathname,user=contextUser;
  const json=(value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});return res.end(JSON.stringify(value));};
  try{
   if(path==='/api/community/order-chat')return signedIn?json(await orderChatHistory(pool,user,{page:Number(u.searchParams.get('page')),focus:u.searchParams.get('focus')})):json({},401);
   if(path==='/api/community/order-chat/shown'){let raw='';for await(const chunk of req)raw+=chunk;return json(await claimOrderChatEvent(pool,user,JSON.parse(raw).id));}
   if(path==='/api/community/notifications'){const bell=await orderBellItems(pool,user);return json({...bell,...(loginProbe?{loginSound:'synthetic-login'}:{})});}
   if(path==='/api/community/notifications/read'){let raw='';for await(const chunk of req)raw+=chunk;await readOrderBell(pool,user,JSON.parse(raw).messageId);return json({ok:true});}
   if(path.startsWith('/api/community/support/'))return json({authenticated:signedIn,online:true,messages:[],thread:null});
   const order=rows.get(u.searchParams.get('id')||u.searchParams.get('ref'));
   if(path==='/api/payments/epoint/status')return json({purpose:'purchase',status:'success',cents:599,orderId:order.id,orderCode:order.code,checkoutId:order.id,deliveryStatus:'preparing'});
   if(path==='/api/payments/shop/checkout'&&req.method==='GET')return json({id:order.id,orderCode:order.code,mode:'wallet',paidCents:599,totalCents:599,paymentConfirmed:true,state:'submitted',items:[]});
   if(path==='/api/community/state')return json({profile:{user_id:user,emailVerified:true}});
   if(path.startsWith('/api/'))return json({});
   if(path.startsWith('/odenis/epoint/')){const r=onRequest({request:new Request(u)});res.writeHead(r.status,Object.fromEntries(r.headers));return res.end(await r.text());}
   const f=path.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+path.slice(18):path.slice(1);
   if(f&&!f.includes('..')&&fs.existsSync(f)&&fs.statSync(f).isFile()){res.setHeader('Content-Type',f.endsWith('.css')?'text/css;charset=utf-8':f.endsWith('.png')?'image/png':f.endsWith('.wav')?'audio/wav':'text/javascript;charset=utf-8');return res.end(fs.readFileSync(f));}
   res.setHeader('Content-Type','text/html; charset=utf-8');res.end(dashboard+(path==='/odenis'?'<script type="module" src="/community-assets/shop-ui.js"></script>':''));
  }catch(e){console.error(path,e.message);return json({},500);}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 for(const engine of [webkit,chromium]){
  const browser=await engine.launch(engine===webkit?{}:{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  try{
   const mobile=engine===webkit,ctx=await browser.newContext({viewport:{width:mobile?390:1440,height:844},isMobile:mobile,hasTouch:mobile});
   await ctx.addInitScript(()=>{
    localStorage.setItem('mirpanel.support.sound:','on');
    window.AudioContext=window.webkitAudioContext=class{state='running';currentTime=0;destination={};async resume(){} async decodeAudioData(bytes){if(bytes.byteLength!==826524)throw Error('wrong audio');return{duration:4.68};}createBufferSource(){return{connect(){},disconnect(){},start(){localStorage.setItem('synthetic-dings',String(+(localStorage.getItem('synthetic-dings')||0)+1));}}}createGain(){return{gain:{},connect(){},disconnect(){}}}};
   });
   const page=await ctx.newPage();page.setDefaultTimeout(13000);let caseNumber=0;
   for(const [source,button,path] of [['wallet','Sifarişlərimə qayıt','/profil'],['epoint','Ana səhifə','/'],['epoint','Məhsullara bax','/mehsul']]){
    contextUser=engine.name()+'-'+(++caseNumber);const order=await add({source,title:source==='wallet'?'CapCut Pro':'Amazon Prime Video'});
    const result=source==='wallet'?'/odenis?completed='+order.id:'/odenis/epoint/ugurlu?ref='+order.id;
    await page.goto(base+result);const action=page.getByRole('link',{name:button,exact:true});await action.waitFor();
    assert.equal(await page.locator('#aiSupportPanel.is-open').count(),0);await action.click();await page.waitForURL(u=>u.pathname===path&&u.searchParams.get('chatOrder')===order.code);
    const card=page.locator(`[data-order-chat="${order.id}:paid"]`);await card.waitFor();await card.locator('text=Ödəniş qəbul edildi').waitFor();assert.match(await card.textContent(),new RegExp(order.title));assert(await page.locator('#aiSupportPanel').isVisible());
    if(caseNumber===1)await page.locator('#aiSupportPanel').screenshot({path:out+'/'+engine.name()+'-payment.png'});
    await page.locator('#aiSupportClose').click();await page.locator('#aiSupportPanel').waitFor({state:'hidden'});
    await page.reload();await page.locator('#aiSupportToggle').waitFor();await page.waitForTimeout(300);assert.equal(await page.locator('#aiSupportToggle').getAttribute('aria-expanded'),'false');
    if(caseNumber===1){
     await deliver(order);const other=await ctx.newPage();await other.goto(base+'/');await other.locator('#aiSupportToggle').waitFor();
     const completed=`[data-order-chat="${order.id}:completed"]`;const winner=(await Promise.any([page,other].map(async p=>{await p.locator(completed).waitFor({state:'visible',timeout:10000});return p;})));
     assert.equal((await orderChatHistory(pool,contextUser)).pending.length,0);assert.equal(await winner.locator(completed).count(),1);
     await winner.locator('#aiSupportPanel').screenshot({path:out+'/'+engine.name()+'-completion.png'});
     assert.equal(await winner.locator(completed+' a').getAttribute('href'),'/profil?tab=sifarislerim&order='+order.code);await other.close();
     await page.goto(base+'/');await page.locator('.account-bell [data-tag-count]').getByText('2').waitFor();
     await page.locator('.account-bell').click();const bell=page.locator('#accountNotifications');await bell.getByText('Sifariş tamamlandı').waitFor();
     await bell.screenshot({path:out+'/'+engine.name()+'-bell.png'});
     await bell.getByText('Sifariş tamamlandı').click();await page.locator('.account-bell [data-tag-count]').getByText('1').waitFor();
    }
   }
   contextUser=engine.name()+'-offline';const offline=await add({source:'epoint',title:'Spotify Premium'});
   await page.goto(base+'/odenis/epoint/ugurlu?ref='+offline.id);await page.locator('[data-result=paid]').waitFor();await page.goto('about:blank');
   signedIn=false;await page.goto(base+'/');await page.locator('#aiSupportToggle').waitFor();assert.equal(await page.locator('[data-order-chat]').count(),0);
   signedIn=true;await page.reload();await page.locator(`[data-order-chat="${offline.id}:paid"]`).waitFor();
   await page.waitForFunction(()=>+(localStorage.getItem('synthetic-dings')||0)===6);
   loginProbe=true;
   await page.evaluate(()=>window.dispatchEvent(new Event('mirpanel:notification-refresh')));
   await page.waitForFunction(()=>+localStorage.getItem('synthetic-dings')===7);
   await page.evaluate(async()=>{
    const n=await import('/top-notifications.js?v=1');n.cartNotice('test-product',0,'add');
    const {createSupportNotifier}=await import('/community-assets/support-notifications.js?v=order-chat-1');
    const status=document.createElement('span'),button=document.createElement('button'),notice=createSupportNotifier(button,status,null,{site:true});
    await notice.update({actor:'test-operator',event_seq:'1'});await notice.update({actor:'test-operator',event_seq:'2'});await notice.update({actor:'test-operator',event_seq:'2'});notice.stop();
   });
   await page.waitForFunction(()=>+localStorage.getItem('synthetic-dings')===9);
   loginProbe=false;
   await page.evaluate(async()=>{const s=await import('/checkout-sounds.js?v=bell-939-1');s.setCheckoutSound(false);await s.playCheckoutSound('muted','test');});
   assert.equal(await page.evaluate(()=>+localStorage.getItem('synthetic-dings')),9);
   console.log('PASS '+engine.name()+': wallet and external result, three destinations, exit/login, delayed delivery, tabs, reload and enabled audio');
  }finally{await browser.close();}
 }
}finally{if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}await pool.end();await root.end();}
