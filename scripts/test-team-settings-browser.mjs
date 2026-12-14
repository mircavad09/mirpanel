import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';

const assets=new Set(['admin.css','team-i18n.js','team-shell.js','team-v2.js','team-v2.css','team-seller-finance.js','team-seller-finance.css','team-settings-page.js','team-settings-page.css']);
const server=http.createServer(async(req,res)=>{
 const u=new URL(req.url,'http://fixture'),file=u.pathname.slice(1);
 if(assets.has(file)){res.setHeader('content-type',file.endsWith('.js')?'text/javascript':'text/css');return res.end(await fs.readFile('mirpanel-admin/public/'+file));}
 if(file==='synthetic.svg'){res.setHeader('content-type','image/svg+xml');return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#a00014"/><text x="22" y="41" fill="#fff" font-size="26">N</text></svg>');}
 if(file.startsWith('api/')){res.setHeader('content-type','application/json');return res.end(JSON.stringify(file==='api/team/settings'?{stock_threshold:3,products:['Netflix'],status:'online'}:{}));}
 res.setHeader('content-type','text/html; charset=utf-8');
 const role=u.searchParams.get('role')==='staff'?'staff':'seller';
 res.end(`<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/admin.css"><header class="topbar"><div class="headerActions"></div></header><main class="main"><section id="paymentOrdersView" class="workspace"></section></main>
 <script>window.MirpanelTeam={role:${JSON.stringify(role)},lang:'ur',login:'synthetic',routes:[],views:[],csrfToken:'synthetic'};</script>
 <script src="/team-i18n.js"></script><script src="/team-shell.js"></script><script src="/team-v2.js" defer></script>
 <script type="module">
 import {mountSellerOrderTabs} from '/team-seller-finance.js';
 import {openTeamSettings} from '/team-settings-page.js';
 const host=document.querySelector('main section'),image='/synthetic.svg';
 const data={counts:{pending:1,today:0,all:2371,cancelled:0},options:{products:[],plans:[],banks:[]},currencies:['INR'],
 groups:[{day:'2026-12-14',count:1,USD:[3.40,2.82,.58]}],items:[{id:'synthetic',code:'14897',state:'pending',day:'2026-12-14',
 createdAt:'2026-12-14T09:02:00Z',canDeliver:true,bank:'Birbank',customer:{name:'Synthetic Buyer',id:'111'},
 lines:[{title:'Netflix Private',image,plan:'1 month',quantity:1,money:{USD:[3.40,2.82,.58],INR:[272,225.6,46.4]}}]}]};
 window.mountFixture=()=>mountSellerOrderTabs(host,async()=>data);
 window.mountStaffFixture=()=>{
  host.innerHTML='<article class="paymentOrderAdminCard" data-payment-order-id="fixture"><div class="paymentOrderCardHeader"><button class="paymentOrderCardToggle"><span class="paymentOrderCardMeta"><span class="statusPill status-preparing">Preparing</span></span><span class="paymentOrderCardPreview">Netflix Private</span><b class="paymentOrderCardPreview">5.99</b></button></div><div class="paymentOrderCardDetails"><dl><div><dt><img src="/synthetic.svg"></dt><dd><span class="paymentOrderPackage">1 month</span></dd></div></dl><section class="paymentOrderFinance"><div class="paymentOrderMoney">5.99</div><div class="paymentOrderActions"><button data-order-delivery>Deliver</button></div></section></div></article>';
 };
 window.openFixture=()=>openTeamSettings({api:p=>fetch(p).then(r=>r.json()),profile:()=>{},tab:'email'});
 </script>`);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port,out='docs/team-settings-checks';
await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try{
 for(const role of ['staff','seller']){
  for(const width of [1440,390]){
   const page=await browser.newPage({viewport:{width,height:950}});page.setDefaultTimeout(3500);
   await page.goto(base+'/?role='+role);
   assert.equal(await page.evaluate(()=>window.MirpanelTeamI18n.lang()),'en');
   assert.deepEqual(await page.evaluate(()=>window.MirpanelTeamI18n.languages),['az','en']);
   if(role==='seller'){
    await page.evaluate(()=>window.mountFixture());
    await page.locator('.sellerOrderCard').waitFor();
    assert.equal(await page.locator('[data-seller-tab]').count(),4);
    await page.getByText(/All orders.*2,371/).waitFor();
    await page.getByText('14 December 2026',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Deliver',exact:true}).waitFor();
    assert.equal(await page.locator('.teamOrderArt').evaluate(e=>getComputedStyle(e).width),'64px');
    assert.equal(await page.locator('.sellerCompactMeta').evaluate(e=>getComputedStyle(e).whiteSpace),'nowrap');
    assert.equal(await page.locator('.sellerOrderCard').evaluate(e=>getComputedStyle(e).borderLeftWidth),'4px');
    await page.screenshot({path:out+'/seller-orders-'+width+'.png',fullPage:true});
   }else{
    await page.evaluate(()=>window.mountStaffFixture());
    await page.locator('[data-team-compact] .teamOrderArt img').waitFor();
    assert.equal(await page.locator('.paymentOrderMoney').isVisible(),false);
    await page.screenshot({path:out+'/staff-orders-'+width+'.png',fullPage:true});
   }
   await page.evaluate(()=>window.openFixture());
   await page.getByText('Your Gmail',{exact:true}).waitFor();
   assert.equal(await page.locator('.teamSettingsPage nav button').count(),6);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   await page.screenshot({path:out+'/'+role+'-settings-'+width+'.png',fullPage:true});
   await page.close();
  }
 }
 console.log('T1 PASS: staff and seller migrate Urdu to English; AZ/EN only');
 console.log('T2 partial: seller and staff layouts checked; actual Deliver/Report requests and staff finance parity not exercised');
}finally{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
