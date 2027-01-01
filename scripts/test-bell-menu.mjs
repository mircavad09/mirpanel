import assert from 'node:assert/strict';import fs from 'node:fs';import http from 'node:http';
import {publicationNews} from '../mirpanel-admin/publication-news.mjs';
import {subscriptionBellSeeds} from '../mirpanel-admin/community/subscription-bell.mjs';
import {cartIdentity,cartReminder,paidCartReminder} from '../bell-cart.js';
import {chromium,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const stamp='2026-12-09T07:00:00Z',sub='11111111-1111-4111-8111-111111111111',ref='22222222-2222-4222-8222-222222222222';
const product={id:'demo',title:'PUBG Mobile UC',active:true,seoSlug:'pubg-demo'};
const news=publicationNews({products:[]},{products:[product,{id:'draft',title:'Draft',active:false}],cms:{homepage:{announcement:{enabled:true,text:'Sınaq elanı'}}}},[],stamp);
assert.equal(news.length,2);assert(!JSON.stringify(news).includes('Draft'));assert.equal(publicationNews({products:[product]},{products:[]},news,stamp).length,0);
const entries=[{id:sub,expiresOn:'2026-12-08',startsOn:'2026-11-08',title:'Amazon Prime Video'}];
assert.deepEqual(subscriptionBellSeeds(entries,'2026-12-09').map(x=>x.days),[0]);assert.deepEqual(subscriptionBellSeeds(entries,'2026-12-06').map(x=>x.days),[]);assert.deepEqual(subscriptionBellSeeds(entries,'2026-12-07').map(x=>x.days),[1]);
const exact={...entries[0],expiresOn:'2026-12-09',expiresAt:'2026-12-09T08:00:00Z'};
assert.deepEqual(subscriptionBellSeeds([exact],'2026-12-09',Date.parse(exact.expiresAt)-1).map(x=>x.days),[1]);
assert.deepEqual(subscriptionBellSeeds([exact],'2026-12-09',Date.parse(exact.expiresAt)).map(x=>x.days),[0]);
const rows=[{productId:'demo',planIndex:0,quantity:1}];const data=new Map(),store={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
assert.match(cartReminder(rows,store,1).text,/1 məhsul/);assert.match(cartReminder(rows,store,172800001).product,/2 gündür/);
assert(paidCartReminder(cartIdentity(rows),rows,store));assert.equal(cartReminder(rows,store,172800002),null);assert(cartReminder([{...rows[0],quantity:2}],store,172800003));
const out=process.argv[2]||'outputs/bell-menu';fs.mkdirSync(out,{recursive:true});
let paid=false,checked=0;
const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://local'),p=u.pathname;
 const json=d=>{res.setHeader('content-type','application/json');res.end(JSON.stringify(d));};
 if(p==='/publication-news.json')return json(news);
 if(p==='/api/community/notifications')return json({unread:2,items:[
 {messageId:'order:test:paid',kind:'preparing',text:'Sifarişiniz hazırlanır',product:'Canva Premium',createdAt:stamp,href:'/profil?tab=sifarislerim&order=TEST-12'},
 {messageId:'subscription:'+sub+':2026-12-08:0',kind:'expired',text:'Amazon Prime Video: abunəliyin müddəti bitib',product:'1 gün əvvəl bitib',href:'/profil?tab=abuneliklerim&subscription='+sub+'&ended=1'}]});
 if(p==='/api/payments/shop/checkout'){assert.equal(u.searchParams.get('id'),ref);checked++;return json({id:ref,paymentConfirmed:paid});}
 if(p==='/api/payments/shop/subscriptions')return json({subscriptions:[{id:sub,title:'Amazon Prime Video',plan:'1 aylıq',days:0,expired:true,expiresOn:'2026-12-08',renewUrl:'/mehsul/demo',options:[{index:0,label:'1 aylıq',cents:599,canRenew:true}]}]});
 if(p==='/api/payments/shop/renewal'){res.statusCode=503;return json({error:'Sınaq'});}
 if(p.startsWith('/api/'))return json({ok:true});
 const f=p.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+p.slice(18):p.slice(1);
 if(f&&!f.includes('..')&&fs.existsSync(f)&&fs.statSync(f).isFile()){res.setHeader('Content-Type',f.endsWith('.css')?'text/css':'text/javascript');return res.end(fs.readFileSync(f));}
 res.setHeader('content-type','text/html; charset=utf-8');res.end(`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><link rel=stylesheet href="/community-notices.css"><style>body{background:#0d0f11;color:#eee;font:16px system-ui;margin:16px}.account-notices{background:#191b20;width:min(305px,95%);border:1px solid #3b3e44;border-radius:15px;padding:10px}.account-notices h2{font-size:16px;padding:4px 8px}.account-notices[hidden]{display:none}.account-bell{padding:10px;margin-bottom:7px}</style>
 <button class=account-bell onclick="panel.hidden=false">Bildirişlər</button><div class=account-notices hidden id=accountNotifications></div><main id=content></main><script>
 window.mirpanelAccountProfile={user_id:'synthetic'};const panel=document.getElementById('accountNotifications');
 window.rows=${JSON.stringify(rows)};window.MirpanelCart={read:()=>window.rows};
 </script><script src="/community-notices.js"></script>
 ${p==='/profil'&&u.searchParams.get('tab')==='abuneliklerim'?`<script type=module>import {mountSubscriptions} from '/community-assets/account-subscriptions.js';
 const el=(t,a={},...c)=>{const n=document.createElement(t);for(const[k,v]of Object.entries(a))if(v!=null)n.setAttribute(k,v);n.append(...c.filter(x=>x!=null));return n;};
 const button=(s,f)=>{const n=el('button',{type:'button'},s);n.onclick=f;return n;};mountSubscriptions({content:document.querySelector('main'),el,button,api:u=>fetch(u).then(r=>r.json()),validate:()=>{}});</script>`:''}`);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
try{for(const engine of [webkit,chromium]){const b=await engine.launch(engine===webkit?{}:{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});try{
 paid=false;const p=await b.newPage({viewport:{width:engine===webkit?390:1440,height:844}});p.setDefaultTimeout(12000);
 await p.addInitScript(({ref,fingerprint})=>{localStorage.setItem('mirpanel.cart.checkout.v1',JSON.stringify({id:ref,cartFingerprint:fingerprint}));if(!localStorage.getItem('mirpanel.bell-cart-start'))localStorage.setItem('mirpanel.bell-cart-start',String(Date.now()-173000000));},{ref,fingerprint:cartIdentity(rows)});
 await p.goto(base+'/');await p.getByRole('button',{name:'Bildirişlər'}).click();
 const bell=p.locator('#accountNotifications');await bell.getByText('Səbətində 1 məhsul var').waitFor();await bell.getByText('Yeni məhsul: PUBG Mobile UC').waitFor();assert.equal(await bell.getByText('Sənin üçün').count(),1);assert.equal(await bell.getByText('Yeniliklər',{exact:true}).count(),1);assert.equal(await bell.getByText('2 gündür gözləyir',{exact:false}).count(),1);
 await bell.screenshot({path:out+'/'+engine.name()+'-menu.png'});assert.equal(await bell.getByRole('link',{name:/Səbətində/}).getAttribute('href'),'/sebet');
 paid=true;await bell.getByText('Səbətində 1 məhsul var').waitFor({state:'hidden',timeout:22000});assert(checked>=2);
 await bell.getByRole('link',{name:/abunəliyin müddəti bitib/}).click();const ended=p.locator('[data-expired-group]');await ended.waitFor();assert(await ended.evaluate(e=>e.open));await ended.getByRole('button',{name:'Yenilə',exact:true}).waitFor();
 console.log('PASS '+engine.name()+': cart age, confirmed payment suppression, expired subscription and renewal action, published product/announcement, icons');
 }finally{await b.close();}}}finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
