import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
const {chromium}=await import(process.env.MIRPANEL_PLAYWRIGHT??'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs');
const output='scripts/team-locale-checks';
await fs.mkdir(output,{recursive:true});
const nav={orders:'Sifarişlər',stock:'Hazır hesab stoku',finance:'Maya dəyəri və qazanc',netflix:'Netflix hesabları'};
const server=http.createServer(async(req,res)=>{
 const u=new URL(req.url,'http://fixture'),p=u.pathname;
 if(p.startsWith('/api/team/')){
  if(req.method==='POST')for await(const _ of req){}
  const reply=p==='/api/team/profile'?{firstName:'Test',lastName:'User',initials:'TU'}:p==='/api/team/chat'?{langChosen:true,messages:[{id:'sample',authorKey:'test',author:'Sınaq əməkdaşı',text:'Bu mətn tərcümə edilməsin.',createdAt:'2026-12-14T10:00:00Z'}]}:p==='/api/team/netflix-registry'?{today:'2026-12-14',accounts:[]}:{};
  res.setHeader('content-type','application/json');return res.end(JSON.stringify(reply));
 }
 if(p==='/team-shell'){
  const role=u.searchParams.get('role'),views=role==='seller'?['paymentOrders','readyStock','sellerFinance','netflixAccounts']:['communityUsers','liveSupport','paymentOrders','communityShop','readyStock','netflixAccounts'];
  const html=await fs.readFile('mirpanel-admin/public/admin.html','utf8');
  const team={role,lang:'en',id:'synthetic',login:'Test user',views:views.map(id=>[id,id]),routes:[['GET','.*'],['POST','.*']]};
  res.setHeader('content-type','text/html; charset=utf-8');
  return res.end(html.replace('<head>','<head><script>window.MirpanelTeam='+JSON.stringify(team)+'</script><script src="/team-i18n.js"></script><script src="/team-shell.js"></script>'));
 }
 if(p.startsWith('/api/')){
  const reply=p==='/api/admin/payment-ready-stock'?{products:[],accounts:[],netflixRooms:[]}:p==='/api/admin/payment-orders'?{orders:[],counts:{}}:{};
  res.setHeader('content-type','application/json');return res.end(JSON.stringify(reply));
 }
 if(p==='/team'){
  const role=u.searchParams.get('role');
  res.setHeader('content-type','text/html; charset=utf-8');
  return res.end(`<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/admin.css"><link rel="stylesheet" href="/ready-stock-admin.css"><header class="topbar"></header>
 <aside id="adminSidebar"><nav class="nav">${Object.entries(nav).filter(([k])=>role==='seller'||k!=='finance').map(([k,label])=>'<button class="navBtn" data-target="'+k+'">'+label+'</button>').join('')}</nav></aside><main id="region"></main>
 <script>window.initial=performance.timeOrigin;window.MirpanelTeam={id:'synthetic',role:${JSON.stringify(role)},login:'Test user',views:[],routes:[],csrfToken:'synthetic'};</script>
 <script src="/team-i18n.js"></script><script src="/team-shell.js"></script><script defer src="/team-v2.js"></script><script defer src="/team-chat.js"></script>
 <script type="module">
 import {mountSellerFinance,mountSellerOrderTabs} from '/team-seller-finance.js';
 import {mountReadyStock} from '/ready-stock-admin.js';
 import {mountNetflixRegistry} from '/netflix-registry-admin.js';
 import {supportComposer} from '/community-assets/support-chat-ui.js';
 const hosts={},root=document.querySelector('#region'),amount={USD:[9,7,2],INR:[45,35,10],PKR:[1260,980,280]};
 const plans=[{index:0,signature:'one',title:'1 aylıq',name:'1 aylıq',sales:5,ready:7,allowWaiting:true,autoWallet:true,active:true,sellUsd:9,costUsd:7}];
 const products=[{id:'netflix',title:'Netflix Şəxsi',readyTotal:0,plans,active:true},{id:'prime',title:'Prime Video',readyTotal:7,plans,active:true}];
 const noSale={count:1,missingRates:0,unpriced:0,...amount};
 const order={id:'synthetic',code:'TEST1',state:'completed',day:'2026-12-14',createdAt:'2026-12-14T12:00:00Z',customer:{name:'Sınaq müştərisi'},lines:[{id:'netflix',title:'Netflix Şəxsi',plan:'1 aylıq',quantity:1,money:amount}]};
 const data={orders:{items:[order],groups:[{...noSale,day:order.day}],counts:{pending:1,today:1,all:1,cancelled:1},options:{products,plans:['1 aylıq'],banks:[]},report:null,currencies:['INR','PKR'],month:'2026-12'},
  stock:{products,accounts:[],netflixRooms:[],netflixSheetManual:[]},
  finance:{products,month:'2026-12',today:noSale,monthly:noSale,currencies:['INR','PKR'],exchange:{INR:5,PKR:140}},
  netflix:{today:'2026-12-14',accounts:[{email:'test@example.com',password:'Test-Pass-123',endsOn:'2026-12-10',roomList:[{name:'Şəxsi otaq',pin:'0001',customerName:'Sınaq müştərisi',customerId:'123'}]}]}};
 const mounts={orders:(host,request)=>mountSellerOrderTabs(host,async path=>{
  const result=await request(path);
  if(new URL(path,location.href).searchParams.get('tab')==='pending'){result.items[0].state='pending';result.items[0].canDeliver=true;}
  return result;
 }),stock:mountReadyStock,finance:(host,request)=>mountSellerFinance(host,{request}),netflix:mountNetflixRegistry};
 window.openQuickReplies=()=>{
  document.querySelector('#quickFixture')?.remove();
  const form=document.createElement('form'),text=document.createElement('textarea');form.id='quickFixture';form.append(text);root.append(form);
  supportComposer(form,text,{templates:async()=>[{id:'test',text:'Nümunə cavab dəyişməsin.'}]});
 };
 for(const button of document.querySelectorAll('[data-target]'))button.onclick=()=>{
  const key=button.dataset.target;for(const host of Object.values(hosts))host.hidden=true;
  if(!hosts[key]){const host=hosts[key]=document.createElement('section');host.dataset.page=key;root.append(host);mounts[key](host,async()=>structuredClone(data[key]));}
  hosts[key].hidden=false;
 };
 </script>`);
 }
 if(!/^\/(?:community-assets\/)?[a-z\d-]+\.(?:js|css)$/.test(p)){res.writeHead(404);return res.end();}
 const local=p.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+p.split('/').at(-1):'mirpanel-admin/public'+p;
 try{const file=await fs.readFile(local);res.setHeader('content-type',p.endsWith('.js')?'text/javascript':'text/css');res.end(file);}catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,executablePath:process.env.MIRPANEL_CHROME??'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const leaks=[];
try{
 for(const role of ['seller','staff']){
  const page=await browser.newPage({viewport:{width:1440,height:950}});
  page.setDefaultTimeout(2500);
  await page.goto('http://127.0.0.1:'+server.address().port+'/team?role='+role);
  const scan=async(label)=>{
   const remaining=await page.evaluate(()=>{
    const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT),found=new Set();let n;
    const az=/[əğıışçöüƏĞİŞÇÖÜ]|\b(?:və|hesab|sifariş|maya|yadda)\b/iu;
    while((n=w.nextNode())){
     const p=n.parentElement;if(!p||p.closest('script,style,textarea,[data-i18n-skip],[hidden]')||!p.getClientRects().length||getComputedStyle(p).visibility==='hidden')continue;
     const word=n.nodeValue.trim();if(word&&az.test(word))found.add(word);
    }
    return [...found];
   });
   for(const value of remaining){console.error(label+': '+value);leaks.push(label+': '+value);}
  };
  const origin=await page.evaluate(()=>performance.timeOrigin);
  for(const lang of ['en','ur','hi']){
   await page.locator('.teamControls [data-lang='+lang+']').click();
   await page.waitForFunction(code=>document.documentElement.lang===code,lang);
   for(const name of (role==='seller'?Object.keys(nav):['orders','stock','netflix'])){
    await page.locator('[data-target='+name+']').click();
    const root=page.locator('[data-page='+name+']');
    if(name==='orders'){
     await root.locator('.sellerOrderCard').waitFor();
     for(const tab of ['pending','today','all','cancelled']){await root.locator('[data-seller-tab='+tab+']').click();await root.locator('.sellerOrderCard').waitFor();await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));await scan(role+'/'+lang+'/'+name+'/'+tab);}
     await root.locator('[data-seller-tab=pending]').click();await root.locator('[data-team-problem]').click();
     await page.locator('.teamProblemForm').waitFor();await scan(role+'/'+lang+'/problem');await page.keyboard.press('Escape');
    }
    if(name==='stock'){
     const selector=root.locator('[name=product]');await selector.selectOption('prime');await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));await scan(role+'/'+lang+'/prime');
     await selector.selectOption('netflix');
    }
    if(name==='netflix')await root.locator('.nrBadge').waitFor();
    if(name==='finance')await root.locator('.paymentCostRow').first().waitFor();
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    await scan(role+'/'+lang+'/'+name);
    if(lang==='en'&&name==='finance'){
     await root.getByText('Report month (Baku time)',{exact:true}).waitFor();
     assert.ok((await root.innerText()).includes('₹10.00'));assert.ok((await root.innerText()).includes('Rs 280'));
    }
    if(lang==='en'&&name==='orders')await root.getByRole('heading',{name:'14 December 2026',exact:true}).waitFor();
    if(lang==='en')await page.screenshot({path:output+'/'+role+'-'+name+'.png',fullPage:true});
   }
   await page.locator('.teamSettingsButton').click();await page.locator('.teamSettingsForm').waitFor();
   await scan(role+'/'+lang+'/settings');await page.keyboard.press('Escape');
   await page.locator('.teamChatNav').click();await page.locator('.teamChatText').waitFor();
   assert.equal(await page.locator('.teamChatText').textContent(),'Bu mətn tərcümə edilməsin.');await scan(role+'/'+lang+'/chat');await page.locator('.teamChatClose').click();
   await page.evaluate(()=>window.openQuickReplies());await page.locator('.sc-templates-button').click();await page.locator('.sc-template').waitFor();await scan(role+'/'+lang+'/quick-replies');await page.locator('#quickFixture').evaluate(el=>el.remove());
   assert.equal(await page.evaluate(()=>performance.timeOrigin),origin);
  }
  await page.reload();await page.waitForFunction(()=>document.documentElement.lang==='hi');
  await page.locator('.teamControls [data-lang=az]').click();
  await page.waitForFunction(()=>document.documentElement.lang==='az');
  assert.equal(await page.locator('[data-target=netflix]').textContent(),'Netflix hesabları');
  const dictionaries=await page.evaluate(()=>window.MirpanelTeamI18n.dict);
  for(const k of Object.keys(dictionaries.az))for(const c of ['az','en','ur','hi'])assert.ok(dictionaries[c][k]?.trim(),k+'/'+c);
  assert.ok(await page.evaluate(()=>[...window.MirpanelTeamI18n.phrases].every(([az,en])=>az.trim()&&en.trim())));
  await page.close();
 }
 assert.deepEqual(leaks,[],'Untranslated visible text');
 console.log('Core views passed in EN/UR/HI; reversible AZ and local persistence checked');
 for(const role of ['staff','seller']){
  const page=await browser.newPage({viewport:{width:1440,height:950}});page.setDefaultTimeout(2500);
  await page.goto('http://127.0.0.1:'+server.address().port+'/team-shell?role='+role);
  const buttons=page.locator('.navBtn[data-view]');await buttons.first().waitFor();
  const viewIds=await buttons.evaluateAll(xs=>[...new Set(xs.map(x=>x.dataset.view))]);
  for(const lang of ['en','ur','hi']){
   if(lang!=='en'){await page.locator('.teamControls [data-lang='+lang+']').click();await page.waitForFunction(code=>document.documentElement.lang===code,lang);}
   for(const id of viewIds){
   await buttons.filter({visible:true}).and(page.locator('[data-view='+id+']')).first().click();
   if(id==='readyStock')await page.locator('.readyStockLayout').waitFor();
   if(id==='netflixAccounts')await page.locator('.netflixRegistry').waitFor();
   await page.evaluate(()=>new Promise(r=>setTimeout(()=>requestAnimationFrame(()=>requestAnimationFrame(r)),120)));
   const leftovers=await page.evaluate(()=>{
    const nodes=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT),found=new Set();let n;
    while((n=nodes.nextNode())){
     const p=n.parentElement,v=n.nodeValue.trim();if(!v||!p||p.closest('style,script,textarea,[data-i18n-skip],[hidden]')||!p.getClientRects().length||getComputedStyle(p).visibility==='hidden')continue;
     if(/[əğıışçöüƏĞİŞÇÖÜ]|\b(?:və|hesab|sifariş|maya|yadda)\b/iu.test(v))found.add(v);
    }
    return [...found];
   });
   for(const v of leftovers){console.error(role+'/'+lang+'/shell/'+id+': '+v);leaks.push(role+'/'+lang+'/'+id+': '+v);}
   if(lang==='en')await page.screenshot({path:output+'/shell-'+role+'-'+id+'.png',fullPage:true});
   }
  }
  await page.close();
 }
 assert.deepEqual(leaks,[],'Untranslated text in shared team shell');
 console.log('T1–T5 PASS: team shell, expanded synthetic components, no reload, dictionaries');
}finally{await browser.close();await new Promise(r=>server.close(r));}
