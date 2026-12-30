import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {createServer} from 'node:net';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import test from 'node:test';
import {startTeamShell} from '../../scripts/team-shell-harness.mjs';

const playwright=process.env.MIRPANEL_PLAYWRIGHT;
const {chromium}=await import(playwright?pathToFileURL(playwright).href:'playwright');
const az=/[əşığöüçƏŞİĞÖÜÇ]/u;

test('seller account language survives another device and English interface strings are complete',{timeout:100000},async()=>{
 process.env.MIRPANEL_RUNTIME_ROLE='web';
 const probe=createServer();
 await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));
 const port=probe.address().port;
 await new Promise(resolve=>probe.close(resolve));
 const h=await startTeamShell({port});
 await h.pool.query("insert into mirpanel_community.team_product_access(account_id,product_id) select id,'netflix' from mirpanel_community.team_accounts where login='qa.seller.a'");
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 const artifacts=process.env.MIRPANEL_SELLER_LANGUAGE_SHOTS;
 if(artifacts)await mkdir(artifacts,{recursive:true});
 const mismatches=[];
 const credentials={username:'qa.seller.a',password:'Synthetic-seller-1'};
 const open=async(width,credentials)=>{
  const page=await browser.newPage({viewport:{width,height:850}});
  await page.route('**/*',route=>new URL(route.request().url()).origin===h.base?route.continue():route.abort());
  if(credentials)assert.equal((await page.request.post(h.base+'/api/login',{headers:{origin:h.base},data:credentials})).status(),200);
  await page.goto(h.base+(credentials?'/team':'/login.html'),{waitUntil:'domcontentloaded'});
  return page;
 };
 async function scan(page,selector,name){
  const controls=page.locator(selector);
  await controls.first().waitFor({state:'visible'});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const visible=await controls.evaluateAll(roots=>{
   const strings=[];
   const ignored='[data-i18n-data],.teamChatText,.teamChatName,script,style,svg,.sr-only';
   for(const root of roots){
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT);
    for(let n=walker.nextNode();n;n=walker.nextNode()){
     const el=n.nodeType===3?n.parentElement:n;
     if(el.closest(ignored)||!el.getClientRects().length||getComputedStyle(el).visibility==='hidden')continue;
     if(n.nodeType===3)strings.push(n.nodeValue.trim());
     else for(const key of ['placeholder','title','aria-label'])if(n.hasAttribute(key))strings.push(n.getAttribute(key));
    }
   }
   return [...new Set(strings.filter(Boolean))];
  });
  for(const label of visible)if(az.test(label)||label==='Translation unavailable'||/^(?:team|seller)\.[a-z.]+$/i.test(label))mismatches.push(name+': '+label);
  if(artifacts)await page.screenshot({path:join(artifacts,name+'.png'),animations:'disabled',mask:[page.locator('input[type=email],input[type=password],input[name=pin],textarea,.readyStockRecordMain')]});
 }
 try{
  const first=await open(1280,credentials);
  await first.locator('.teamControls').waitFor({state:'attached'});
  assert.equal(await first.locator('html').getAttribute('lang'),'en','new seller defaults to English');
  await first.locator('.teamLangSwitch [data-lang=az]').evaluate(n=>n.click());
  await first.waitForFunction(()=>document.documentElement.lang==='az');
  const other=await open(1280,{...credentials,lang:'en'});
  await other.locator('.teamControls').waitFor({state:'attached'});
  assert.equal(await other.locator('html').getAttribute('lang'),'az','sign-in must preserve the stored account language');
  await other.locator('.teamLangSwitch [data-lang=en]').evaluate(n=>n.click());
  await other.waitForFunction(()=>document.documentElement.lang==='en');
  for(const width of [390,1280]){
   const login=await open(width);
   await login.locator('[data-l=en]').click();
   await scan(login,'#loginForm','seller-login-'+width);
   await login.close();
   const page=await open(width,credentials);
   await page.locator('#adminSidebar [data-view].active').waitFor({state:'attached'});
   const routes=await page.locator('#adminSidebar [data-view]').evaluateAll(nodes=>[...new Set(nodes.map(n=>n.dataset.view))]);
   assert.deepEqual(routes.sort(),['netflixAccounts','paymentOrders','readyStock','sellerFinance']);
   if(width<=768)await page.locator('.mobileMenuToggle').click();
   await scan(page,'#adminSidebar','seller-menu-'+width);
   if(width<=768)await page.locator('#adminSidebar .mobileMenuClose').click();
   for(const route of routes){
    await page.locator('#adminSidebar [data-view="'+route+'"]').first().evaluate(n=>n.click());
    // Ready stock is lazy-mounted, then localized by the team shell observer.
    if(route==='readyStock')await page.locator('#readyStockView').getByRole('heading',{name:'Ready stock by product',exact:true}).waitFor();
    // The list itself comes after the heading; it must be there, and translated, before it is read.
    if(route==='readyStock'){
     await page.locator('#readyStockView .readyStockBrowser').waitFor({state:'attached'});
     await page.waitForFunction(()=>!/Cəmi:/.test(document.querySelector('#readyStockView').textContent));
    }
    // The rows arrive after the heading: without this wait an untranslated row was seen only on a fast server.
    if(route==='sellerFinance')await page.locator('#sellerFinanceView .paymentCostRow').first().waitFor();
    await scan(page,'#'+route+'View','seller-'+route+'-'+width);
    if(route==='readyStock'){
     for(const tab of ['view','sales','settings']){
      await page.locator('[data-hs-tab="'+tab+'"]').click();
      await scan(page,'#readyStockView','seller-ready-stock-'+tab+'-'+width);
     }
    }
   }
   await page.evaluate(async()=>{
    const {openProblemStock}=await import('/problem-stock-admin.js');
    await openProblemStock({api:async(_path,{body})=>{
     const {action}=JSON.parse(body);
     return {rows:action==='open'?[{deliveryId:'fixture-delivery',code:'101',customer:'Test buyer',expiresOn:'2030-01-01'}]:[{count:2}]};
    },endpoint:'/fixture',source:{id:'fixture-stock',kind:'account',productId:'ordinary'},button:document.body,
    productName:'Fixture product',translate:text=>window.MirpanelTeamI18n.phrase(text)});
   });
   await scan(page,'.problemStockDialog','seller-problem-account-'+width);
   await page.keyboard.press('Escape');
   await page.locator('.teamSettingsButton').evaluate(n=>n.click());
   await scan(page,'.teamSettingsModal','seller-settings-'+width);
   for(const tab of ['Alerts','Security']){
    await page.locator('.teamSettingsModal nav').getByRole('button',{name:new RegExp(tab)}).click();
    await scan(page,'.teamSettingsModal','seller-'+tab.toLowerCase()+'-'+width);
   }
   await page.keyboard.press('Escape');
   await page.locator('.teamChatNav').evaluate(n=>n.click());
   await scan(page,'.teamChatPanel','seller-team-chat-'+width);
   await page.close();
  }
  assert.deepEqual([...new Set(mismatches)],[]);
 }finally{await browser.close();await h.close();}
});
