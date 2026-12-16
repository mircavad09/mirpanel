import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {chromium,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';

const output='../../outputs/chat-notice-layout';
await fs.mkdir(output,{recursive:true});
const assets='mirpanel-admin/community/public/';
for(const [engine,width] of [[webkit,320],[webkit,390],[chromium,1440]]){
 const browser=await engine.launch(engine===chromium?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{});
 try{
  const page=await browser.newPage({viewport:{width,height:900},isMobile:engine===webkit,hasTouch:engine===webkit});
  await page.route('https://chat-layout.test/**',async route=>{
   const path=new URL(route.request().url()).pathname;
   if(path==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><html lang="az"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/order-chat-cards.css"><style>body{margin:0;background:#111315;color:#eee;font:14px system-ui}.chat{box-sizing:border-box;width:min(100%,420px);margin:16px auto;background:#191a1c;border:1px solid #363739;border-radius:22px}.chat h1{font-size:14px;margin:0;padding:14px;border-bottom:1px solid #363739}.support-private-log{display:flex;flex-direction:column;gap:5px;padding:11px}</style><main class="chat"><h1>MirPanel köməkçisi</h1><div class="support-private-log"></div></main><script type="module">
    import {orderChatCard} from '/order-chat-cards.js';
    const event={orderCode:'TEST-101',at:'2026-12-09T02:00:00Z',lines:[{title:'Canva Premium',plan:'1 aylıq',quantity:1}],amount:299,currency:'AZN',hasTerms:true};
    const log=document.querySelector('.support-private-log');
    log.append(orderChatCard({...event,id:'paid',kind:'paid'}));
    log.append(orderChatCard({...event,id:'completed',kind:'completed'}));
   </script></html>`});
   if(path==='/checkout-sounds.js')return route.fulfill({contentType:'text/javascript',body:'export function playCheckoutSound(){}'});
   if(['/order-chat-cards.js','/order-chat-cards.css','/order-notice-title.js'].includes(path))return route.fulfill({path:assets+path.slice(1),contentType:path.endsWith('.css')?'text/css':'text/javascript'});
   return route.abort();
  });
  await page.goto('https://chat-layout.test/');
  for(const [id,title] of [['paid','Ödəniş qəbul edildi'],['completed','Sifariş tamamlandı']]){
   const message=page.locator('[data-order-chat="'+id+'"]');
   const card=message.locator('article'),name=message.getByText('Bildiriş',{exact:true}),bell=message.locator('.mp-chat-order-bell');
   await card.getByText(title,{exact:true}).waitFor();
   for(const extraLine of [false,true]){
    if(extraLine)await card.locator('ul').evaluate(list=>{const item=document.createElement('li');item.textContent='Uzun məhsul məlumatı iki və ya daha çox sətirdə görünür';list.append(item);});
    const [a,b,c]=await Promise.all([name.boundingBox(),bell.boundingBox(),card.boundingBox()]);
    assert(a.y+a.height<=c.y&&Math.abs(a.x-c.x)<1,'sender sits above the card');
    assert(b.x+b.width<c.x&&Math.abs(b.y+b.height-(c.y+c.height-2))<1,'bell sits alongside the card bottom');
    assert(b.x>=0&&c.x+c.width<=width,'fits viewport');
   }
   await card.locator('ul > li:last-child').evaluate(n=>n.remove());
   assert.equal(await card.getByText('Bildiriş',{exact:true}).count(),0);
   assert.equal(await card.getByText('2,99 ₼',{exact:true}).count(),1);
   const action=card.getByRole('link',{name:'Sifarişə bax →'});
   assert.equal(await action.getAttribute('href'),'/profil?tab=sifarislerim&order=TEST-101');
   assert.equal(await action.evaluate(n=>n.classList.contains('mp-chat-order-button')&&getComputedStyle(n).backgroundImage.startsWith('linear-gradient')),true);
   assert.equal(await card.evaluate(n=>n.scrollWidth<=n.clientWidth),true);
   assert.equal(await card.locator('time').count(),1);
  }
  if(width!==320)await page.locator('.chat').screenshot({path:output+'/'+(width<500?'mobile':'desktop')+'.png'});
  console.log('PASS',engine.name(),width,'both cards, bottom alignment after content grows, amount, date and order link');
 }finally{await browser.close();}
}
