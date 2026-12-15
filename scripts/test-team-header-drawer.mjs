import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import {pathToFileURL} from 'node:url';
import {teamViewsFor} from '../mirpanel-admin/team/team-access.mjs';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const root=new URL('../mirpanel-admin/public/',import.meta.url);
const file=name=>fs.readFile(new URL(name,root),'utf8');
const html=await file('admin.html'), cms=await file('cms-admin.js'), assets=new Set([
 'admin.css','admin-mobile-menu.css','admin-mobile-v2.css','admin-mobile-menu.js','admin-mobile-v2.js',
 'team-i18n.js','team-shell.js','team-v2.js','team-v2.css','team-chat.js','team-chat.css',
 'team-seller-balance.js','team-seller-balance.css','team-settings-page.js','team-settings-page.css'
]);
// Exercise the production navigation renderer and its group definitions without loading unrelated panels.
const navCode=cms.slice(cms.indexOf('  const sellerTeam='),cms.indexOf('  const slug ='))+
 cms.slice(cms.indexOf('  function esc('),cms.indexOf('  function cms('))+
 cms.slice(cms.indexOf('  function installNavigation('),cms.indexOf('  function activateView('));
const roles={
 'seller-prime':{role:'seller',label:'Test Seller A',status:'offline',products:['prime'],balance:'1234'},
 'seller-netflix':{role:'seller',label:'Test Seller B',status:'online',products:['netflix','prime'],balance:'4820'},
 staff:{role:'staff',label:'Sınaq İşçi',status:'busy',products:[]},
 owner:{role:'owner',label:'Sınaq Admin',products:[]}
};
const out=new URL('../outputs/team-header-drawer/',import.meta.url);
await fs.mkdir(out,{recursive:true});
const server=http.createServer(async(req,res)=>{
 const u=new URL(req.url,'http://local'),name=u.pathname.slice(1);
 if(assets.has(name)){
  res.setHeader('content-type',name.endsWith('.js')?'text/javascript':'text/css');return res.end(await file(name));
 }
 if(name==='avatar.svg'){
  res.setHeader('content-type','image/svg+xml');return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="46" height="46"><rect width="46" height="46" fill="#3d4f71"/><circle cx="23" cy="17" r="8" fill="#fff"/><ellipse cx="23" cy="40" rx="15" ry="12" fill="#fff"/></svg>');
 }
 if(name.startsWith('api/')){
  const id=req.headers.cookie?.split('=')[1],x=roles[id]||{};
  if(name.startsWith('api/team/avatar')){res.writeHead(302,{location:'/avatar.svg'});return res.end();}
  const profile={displayName:x.label,hasAvatar:true,key:'synthetic',avatarVersion:1,initials:'TS'};
  const values={'api/team/settings':{status:x.status,notify_order:true},'api/team/profile':profile,'api/admin/team/profile':profile,
   'api/team/chat/unread':{unread:2},'api/admin/team/chat/unread':{unread:2},'api/team/seller-balance':{balance:x.balance,rows:[],added:0,deducted:0},
   'api/team/seller-orders':{counts:{pending:3},options:{products:(x.products||[]).map(id=>({id,title:id==='netflix'?'Netflix':'Prime'}))}}};
  res.setHeader('content-type','application/json');return res.end(JSON.stringify(values[name]||{}));
 }
 if(name==='team/login')return res.end('Signed out');
 const id=u.searchParams.get('as'),x=roles[id];if(!x){res.statusCode=404;return res.end();}
 const team=x.role==='owner'?null:{...x,login:id,id,lang:'az',profile:{displayName:x.label},routes:[],views:teamViewsFor(x),csrfToken:'synthetic'};
 res.setHeader('content-type','text/html; charset=utf-8');res.setHeader('set-cookie','fixture='+id+'; Path=/');
 res.end(html.slice(0,html.indexOf('      <section class="workspace"')).replace(/<link [^>]+>/g,'')+
  '<p id="paymentPendingTabCount" hidden>5</p></main></div>'+
  ['admin.css','admin-mobile-menu.css','team-v2.css','admin-mobile-v2.css'].map(s=>'<link rel="stylesheet" href="/'+s+'">').join('')+
  '<script>window.MirpanelTeam='+JSON.stringify(team)+';</script>'+
  (team?'<script src="/team-i18n.js"></script><script src="/team-shell.js"></script>':'')+
  '<script>(()=>{'+navCode+`
  function activateView(id){for(const a of document.querySelectorAll('.navBtn[data-view]'))a.classList.toggle('active',a.dataset.view===id);}
  installNavigation();activateView(homeView);
  window.fixtureLinks=[...document.querySelectorAll('.nav .navBtn')].map(x=>x.dataset.view||x.getAttribute('href'));
  document.querySelector('.headerActions').insertAdjacentHTML('afterend','<div class="ps-notifications"><button aria-pressed="false">Sound</button></div>');
  })()</script>`+
  ['admin-mobile-menu.js','team-v2.js','team-chat.js','admin-mobile-v2.js'].map(s=>'<script src="/'+s+'"></script>').join(''));
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});
try{
 for(const [id,fixture] of Object.entries(roles)){
  const page=await browser.newPage({viewport:{width:375,height:740}});page.setDefaultTimeout(4500);
  const calls=[];page.on('request',r=>calls.push(new URL(r.url()).pathname));
  const snapshot=async suffix=>page.screenshot({path:new URL(id+'-'+suffix+'.png',out).pathname.replace(/^\/(?=[A-Za-z]:)/,'')});
  await page.goto(base+'/team?as='+id);
  const menu=page.locator('.mobileMenuToggle'),drawer=page.locator('#adminSidebar');
  await menu.waitFor();await page.locator('.mpDrawerAvatar img').waitFor({state:'attached'});
  assert.match(await page.locator('.mpMenuBrand').innerText(),new RegExp(fixture.label));
  assert.equal(await menu.evaluate(b=>b.getBoundingClientRect().width),36);
  assert.equal(await page.locator('.mpMenuBrand').evaluate(b=>getComputedStyle(b).textAlign),'left');
  assert.equal(await page.locator('.adminMenuHeader .mv2Bell').isVisible(),true);
  if(fixture.role==='seller')await page.waitForFunction(()=>document.querySelector('.mpBalancePill b')?.textContent.startsWith('$'));
  await snapshot('header');
  await menu.click();
  await drawer.waitFor();
  await drawer.locator('[data-view="paymentOrders"]').evaluate(b=>{b.dataset.pendingCount='11';});
  assert.equal(await drawer.locator('[data-view="paymentOrders"]').evaluate(b=>getComputedStyle(b,'::after').content),'none');
  assert.equal(Math.round((await drawer.boundingBox()).width),290);
  await page.locator('.teamChatBadge').waitFor();
  assert.equal(await page.locator('.teamChatBadge').innerText(),'2');
  const keys=await drawer.locator('.nav .navBtn').evaluateAll(l=>l.map(x=>x.dataset.view||(x.classList.contains('teamChatNav')?'chat':x.classList.contains('teamSettingsNav')?'preferences':x.getAttribute('href'))).filter(Boolean));
  assert.equal(new Set(keys).size,keys.length);
  assert.deepEqual([...keys].sort(),[...await page.evaluate(()=>window.fixtureLinks),'chat','preferences'].sort());
  if(fixture.role!=='owner')assert.deepEqual([...keys].sort(),[...teamViewsFor(fixture).map(([key])=>key),'chat','preferences'].sort());
  else assert.ok(keys.includes('ownerTeam')&&keys.includes('chat'));
  if(fixture.role==='seller'){
   const expected='$'+(Number(fixture.balance)/100).toFixed(2);
   assert.equal(await page.locator('.mpBalancePill b').innerText(),expected);
   assert.equal(await drawer.locator('.mpDrawerWallet b').innerText(),expected);
   assert.equal(await drawer.locator('.mpDrawerCount').innerText(),'3');
   assert.ok(calls.includes('/api/team/seller-balance'));
  }else{
   assert.equal(await page.locator('.mpBalancePill,.mpDrawerWallet').count(),0);
   assert.ok(!calls.some(p=>p.includes('seller-balance')));
  }
  if(id==='seller-netflix'){
   const group=drawer.locator('summary',{hasText:'Product management'});
   await group.click();assert.equal(await drawer.locator('[data-view="netflixAccounts"]').isVisible(),true);
  }
  await snapshot('drawer');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await drawer.locator('.mobileMenuClose').click();assert.equal(await drawer.isVisible(),false);
  await menu.click();await page.locator('.mv2Backdrop.mv2Open').click({position:{x:350,y:260}});await drawer.waitFor({state:'hidden'});
  if(fixture.role==='seller'){
   await page.locator('.mpBalancePill').click();await page.locator('dialog.sellerBalanceDialog[open]').waitFor();
   await page.keyboard.press('Escape');
   await menu.click();await drawer.locator('.mpBalanceHistory').click();await page.locator('dialog.sellerBalanceDialog[open]').waitFor();
   await page.keyboard.press('Escape');
  }
  if(id==='seller-netflix'){
   await menu.click();
   if(!await drawer.locator('[data-view="netflixAccounts"]').isVisible())await drawer.locator('summary',{hasText:'Product management'}).click();
   await drawer.locator('[data-view="netflixAccounts"]').click();
   assert.equal(await drawer.isVisible(),false);
   await menu.click();assert.equal(await drawer.locator('[data-view="netflixAccounts"].active').isVisible(),true);
  }else await menu.click();
  if(fixture.role!=='owner'){
   await Promise.all([page.waitForURL('**/team/login'),drawer.locator('#logoutBtn').click()]);
   assert.ok(calls.includes('/api/team/logout'));
  }
  await page.setViewportSize({width:1440,height:860});
  await page.goto(base+'/team?as='+id);
  await page.locator('.mpDrawerAvatar img').waitFor({state:'attached'});
  await drawer.waitFor();
  assert.equal(await drawer.evaluate(b=>getComputedStyle(b).position),'fixed');
  assert.equal(await menu.isVisible(),false);
  assert.equal(await drawer.locator('.mobileMenuClose').isVisible(),false);
  assert.equal(await page.locator('.mv2Backdrop.mv2Open').count(),0);
  assert.ok((await page.locator('.adminMenuHeader').boundingBox()).x>=(await drawer.boundingBox()).width);
  if(fixture.role==='seller')await page.waitForFunction(()=>document.querySelector('.mpBalancePill b')?.textContent.startsWith('$'));
  await drawer.locator('[data-view="paymentOrders"]').click();
  assert.equal(await drawer.isVisible(),true);
  await snapshot('1440');
  await page.setViewportSize({width:375,height:740});
  await drawer.waitFor({state:'hidden'});
  await menu.waitFor();
  await page.close();
 }
 console.log('T1–T5 PASS: four role fixtures, 375px screenshots, balance + history, request isolation, unchanged menu grants, drawer interactions');
}finally{await browser.close();server.close();}
