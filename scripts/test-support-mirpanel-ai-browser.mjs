import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';

const browser=await chromium.launch({executablePath:process.env.MIRPANEL_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 for(const width of [375,1280]){
  const page=await browser.newPage({viewport:{width,height:820}});
  page.setDefaultTimeout(4500);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const id='00000000-0000-4000-8000-000000000001';
  let state={authenticated:true,accountId:'test',thread:{id,mode:'bot',aiMode:'ai',aiAvailable:true,status:'new'},
   messages:[{id:'bot',seq:'1',sender:'bot',name:'MirPanel AI',body:'Salam, sizə necə kömək edə bilərəm?'}],unread:0};
  await page.route('http://localhost:47882/**',async route=>{
   const path=new URL(route.request().url()).pathname;
   if(path==='/')return route.fulfill({contentType:'text/html',body:`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
    <link rel="stylesheet" href="/support-widget.css"><main id="supportWidget" data-support-open="true">
    <button id="aiSupportToggle" aria-expanded="true"></button><section id="aiSupportPanel" class="support-panel is-open">
    <header><div class="support-heading"><h2 id="aiSupportTitle"></h2><small id="supportLiveState"></small></div></header>
    <div class="support-messages"></div></section></main><img id="logo-large" width="256" height="256" src="/community-assets/mirpanel-ai-logo.svg">
    <img id="logo-small" width="32" height="32" src="/community-assets/mirpanel-ai-logo.svg">
    <script>window.mirpanelAccountProfile={id:'test'}</script>
    <script type="module">import {mountPrivateSupport} from '/community-assets/private-support-customer.js';mountPrivateSupport(document.querySelector('main'));</script>`});
   if(path.endsWith('/faq'))return route.fulfill({json:{categories:[]}});
   if(path.endsWith('/send')){
    const req=route.request().postDataJSON();
    assert(req.handoff);
    state={...state,thread:{...state.thread,status:'waiting',mode:'waiting',aiMode:'operator'},messages:[...state.messages,
     {id:'customer',client_id:req.clientId,seq:'2',sender:'customer',body:'Operatorla danışmaq istəyirəm.'},
     {id:'handoff',seq:'3',sender:'bot',name:'MirPanel AI',body:'Sizi operatora qoşuram.'}]};
    return route.fulfill({json:{...state,acceptedClientId:req.clientId}});
   }
   if(path.startsWith('/api/'))return route.fulfill({json:state});
   const file=/^\/community-assets\/[a-z.-]+$/.test(path)?'mirpanel-admin/community/public'+path.slice(17):/^\/(?:checkout-sounds\.js|support-widget\.css)$/.test(path)?path.slice(1):null;
   if(!file)return route.fulfill({status:204,body:''});
   return route.fulfill({contentType:file.endsWith('.svg')?'image/svg+xml':file.endsWith('.css')?'text/css':'text/javascript',body:await readFile(file)});
  });
  await page.goto('http://localhost:47882/');
  await page.locator('#aiSupportTitle').getByText('MirPanel AI').waitFor();
  assert(await page.getByRole('button',{name:'AI-dan soruş'}).isVisible());
  const logo=page.locator('#logo-large');
  assert.equal(await logo.evaluate(img=>img.naturalWidth),256);
  assert.equal(await page.locator('#logo-small').evaluate(img=>img.width),32);
  assert.equal(await page.locator('.support-private-log .sc-avatar img').count(),1);
  await page.getByRole('button',{name:'💬 Birbaşa operatora yaz'}).click();
  await page.getByText('Sizi operatora qoşuram.',{exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'AI-dan soruş'}).isVisible(),false);
  assert.equal(await page.locator('.support-private-log .is-system').count(),0);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
  await page.close();
 }
 console.log('T11 browser 375/1280: AI identity, SVG, handoff, controls, no horizontal overflow or page errors');
}finally{await browser.close();}
