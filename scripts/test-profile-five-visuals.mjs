import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import {chromium,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {profileShell} from '../mirpanel-admin/community/public/profile-shell.js';

const live=process.argv.includes('--live'),out='../../outputs/profile-five-visuals';
const id='12345678-1234-4234-8234-000000000001',delivery='12345678-1234-4234-8234-000000000002';
const profile={user_id:'sample',display_name:'Sınaq müştərisi',member_number:1000,email:'sample@example.invalid',balanceCents:360,emailVerified:true,tier:{id:'standard',progress:0}};
const orders={accountId:'sample',orders:[{id,orderCode:'12666',status:'completed',product:'CapCut Pro',amount:1.12,createdAt:'2026-11-09T12:22:00Z',items:[{title:'CapCut Pro',planName:'7 gün',quantity:1,unitCents:112}],deliveries:[{id:delivery,line:0,quantity:1}]}]};
const server=http.createServer(async(req,res)=>{
 const u=new URL(req.url,'http://localhost'),p=u.pathname;
 const send=(type,body)=>{res.setHeader('Content-Type',type+'; charset=utf-8');res.end(body);};
 if(p==='/api/community/state')return send('application/json',JSON.stringify({profile,unread:0}));
 if(p.endsWith('/inputs'))return send('application/json',JSON.stringify({accountId:'sample',orderId:id,lines:[]}));
 if(p==='/api/payments/my-orders')return send('application/json',JSON.stringify(orders));
 if(p==='/api/payments/my-orders/codes/'+delivery)return send('application/json',JSON.stringify({email:'••••••',password:'••••••',text:'Sınaq giriş təlimatı. Tətbiqi açın və hesabınıza daxil olun.'}));
 if(p.startsWith('/api/'))return send('application/json','{}');
 if(p==='/profil')return send('text/html','<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/site-header.css"><link rel="stylesheet" href="/community-assets/community.css"><body class="community-page profile-screen">'+await fs.readFile('customer-header.html','utf8')+'<main id="communityApp" class="community-shell" data-profile-entry>'+profileShell(u.search)+'</main><script defer src="/site-header.js"></script><script type="module" src="/community-assets/profile-entry.js"></script>');
 if(p==='/balans'||p==='/mehsul')return send('text/html','<!doctype html><title>Test destination</title>');
 const file=p.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+p.slice(18):p.slice(1);
 try{if(!/\.(?:css|m?js|png|webp)$/.test(file))throw Error();const data=await fs.readFile(file);
 if(/\.(png|webp)$/.test(file)){res.setHeader('Content-Type',file.endsWith('.png')?'image/png':'image/webp');return res.end(data);}
 return send(file.endsWith('.css')?'text/css':'text/javascript',data);
 }catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const local='http://127.0.0.1:'+server.address().port,origin=live?'https://mirpanel.com':local;
await fs.mkdir(out,{recursive:true});
try{
 for(const [engine,width] of [[chromium,320],[chromium,390],[chromium,1440],[webkit,390],[webkit,1440]]){
  const b=await engine.launch(engine===chromium?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{});
  try{
   const p=await b.newPage({viewport:{width,height:1000},isMobile:width<500,hasTouch:width<500});
   if(live)await p.route('**/*',async r=>{
    const u=new URL(r.request().url());if(r.request().method()!=='GET'||u.origin!==origin)return r.abort();
    if(!u.pathname.startsWith('/api/')&&u.pathname!=='/profil'&&u.pathname!=='/balans'&&u.pathname!=='/mehsul')return r.continue();
    const result=await fetch(local+u.pathname+u.search);return r.fulfill({status:result.status,contentType:result.headers.get('content-type'),body:await result.text()});
   });
   p.on('pageerror', e=>console.log('page error',e.message));
   await p.addInitScript(()=>{sessionStorage.setItem('mirpanel.account.present','1');});
   await p.goto(origin+'/profil?tab=sifarislerim&order=12666');
   p.setDefaultTimeout(8500);
   const card=p.locator('[data-order-code="12666"]');
   await card.getByRole('heading',{name:'Hesab məlumatlarınız'}).waitFor({timeout:6000}).catch(async e=>{console.log(p.url(),await p.locator('main').innerText());throw e;});
   const header=card.locator('summary').first();
   assert.equal(await header.locator('.browser-order-heading>strong').count(),0);
   assert.equal(await header.locator('.browser-order-code').innerText(),'Sifariş №12666');
   assert(await header.locator('.browser-order-code').evaluate(e=>parseFloat(getComputedStyle(e).fontSize)>parseFloat(getComputedStyle(e.parentElement.querySelector('time')).fontSize)));
   await card.getByText('Sınaq giriş təlimatı.',{exact:false}).waitFor();
   assert(await card.getByRole('button',{name:'Kopyala',exact:true}).first().isVisible());
   const search=p.locator('.site-header input[type=search]:visible').first();
   await search.waitFor();
   for(const focused of [false,true]){
    if(focused)await search.focus();
    assert(await search.evaluate(e=>{const css=getComputedStyle(e),form=getComputedStyle(e.form);return css.borderTopWidth==='0px'&&css.outlineStyle==='none'&&css.backgroundColor==='rgba(0, 0, 0, 0)'&&form.borderTopWidth==='1px';}));
   }
   await search.blur();
   const ordersLink=p.locator('.site-header-nav [data-browser-nav=orders]');
   await p.waitForFunction(()=>document.querySelector('.site-header-nav [data-browser-nav=orders] svg'));
   const box=await ordersLink.locator('svg').evaluate(e=>({width:getComputedStyle(e).width,height:getComputedStyle(e).height,color:getComputedStyle(e).color}));
   assert.equal(box.color,'rgb(20, 20, 20)');
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   if(width!==320&&engine===chromium)await p.screenshot({path:out+'/'+(live?'live':'preview')+'-'+width+'-order.png',maskColor:'#101214',mask:[p.locator('.account-sidebar-person'),p.locator('.account-sidebar-id'),p.locator('.browser-delivery-credentials strong')]});
   await header.click();assert.equal(await card.evaluate(x=>x.open),false);await header.click();assert.equal(await card.evaluate(x=>x.open),true);
   await p.goto(origin+'/profil');
   const topup=p.locator(width<500?'.profile-topup':'.account-sidebar-topup');await topup.waitFor();
   const other=await ordersLink.locator('svg').evaluate(e=>({width:getComputedStyle(e).width,height:getComputedStyle(e).height,color:getComputedStyle(e).color}));
   assert.deepEqual(other,{...box,color:'rgb(255, 212, 0)'});
   assert(await topup.evaluate(e=>getComputedStyle(e).backgroundImage.includes('linear-gradient')&&getComputedStyle(e,'::before').maskImage.includes('data:image/svg')));
   if(width===390&&engine===chromium)await p.screenshot({path:out+'/'+(live?'live':'preview')+'-390-balance.png',maskColor:'#101214',mask:[p.locator('.profile-heading-group')]});
   await topup.click();await p.waitForURL('**/balans');
   await p.goto(origin+'/profil');
   await p.locator('.site-header input[type=search]:visible').first().fill('CapCut');
   await p.locator('.site-header input[type=search]:visible').first().press('Enter');await p.waitForURL('**/mehsul?search=CapCut');
   console.log('PASS',engine.name(),width,live?'live assets + synthetic account':'local');
  }finally{await b.close();}
 }
}finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
