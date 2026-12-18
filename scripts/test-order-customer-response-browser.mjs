import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 for(const width of [375,1280]){
  const p=await browser.newPage({viewport:{width,height:800}}),errors=[];
  p.on('pageerror',error=>errors.push(error.message));
  p.setDefaultTimeout(5000);
  const id='00000000-0000-4000-8000-000000000001';
  let state={status:'waiting_customer',statusLabel:{az:'Müştəridən geri dönüş gözlənilir'},reason:'password',customerUpdated:false,id:'fixture'};
  await p.route('http://localhost:47883/**',async route=>{
   const path=new URL(route.request().url()).pathname;
   if(path==='/')return route.fulfill({contentType:'text/html',body:`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width">
    <link rel=stylesheet href="/team-v2.css"><style>body{background:#181818;color:white}.paymentOrderCardMeta{display:flex;flex-wrap:wrap;gap:5px}</style>
    <article data-payment-order-id="other"></article><article data-payment-order-id="${id}"><header class=paymentOrderCardMeta><span class=statusPill>Hazırlanır</span></header>
    <div class=paymentOrderCardDetails><section>Sınaq</section><div class=paymentOrderActions><button data-order-delivery>Təhvil et</button><button>Ləğv et</button></div></div></article>
    <script>window.MirpanelTeam={role:'staff',csrfToken:'fixture'}</script><script src="/team-i18n.js"></script><script src="/team-v2.js"></script>`});
   if(path.endsWith('/info-requests'))return route.fulfill({json:{requests:{[id]:state}}});
   if(path.startsWith('/api/'))return route.fulfill({json:{}});
   if(/^\/team-(?:v2|i18n)\.(?:js|css)$/.test(path))return route.fulfill({contentType:path.endsWith('css')?'text/css':'text/javascript',body:await fs.readFile('mirpanel-admin/public'+path)});
   return route.fulfill({status:204,body:''});
  });
  await p.goto('http://localhost:47883');
  await p.locator('.statusPill').filter({hasText:'Müştəridən geri dönüş gözlənilir'}).waitFor();
  assert.equal(await p.locator('[data-order-delivery]').isVisible(),false);
  assert(await p.getByRole('button',{name:'Ləğv et'}).isVisible());
  assert(await p.getByRole('button',{name:'Yenidən problem bildir'}).isVisible());
  state={...state,status:'customer_updated',customerUpdated:true};
  await p.reload();
  await p.locator('.paymentOrderCardMeta .teamInfoBadge.isUpdated').waitFor();
  assert(await p.locator('[data-order-delivery]').isVisible());
  assert.equal(await p.locator('article').first().getAttribute('data-payment-order-id'),'other');
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
  await p.close();
 }
 console.log('PASS 375/1280 waiting badge, hidden delivery, header response badge, no DOM pin, no page errors');
}finally{await browser.close();}
