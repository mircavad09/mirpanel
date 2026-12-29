import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import {pathToFileURL} from 'node:url';

test('compact support notices, inline decision and link-only affordances are wired',async()=>{
 const read=name=>readFile('mirpanel-admin/community/public/'+name,'utf8');
 const [cards,chat,staff,customer]=await Promise.all(['order-chat-cards.js','support-chat-ui.js','private-support-staff.js','private-support-customer.js'].map(read));
 assert.match(cards,/Qəbzə bax →/);
 assert.match(cards,/✓ Təhvil verildi · 1\/1/);
 assert.match(cards,/mp-topup-inline/);
 assert.match(staff,/mp-topup-inline/);
 assert.match(chat,/sc-link-only/);
 assert.match(chat,/m\.reactions\.length===1.*m\.myReaction/);
 assert.match(customer,/away\?'10:00-da cavab verəcəyik'/);
});

test('real chat message renderer keeps link-only bubbles clear and reactions compact',{timeout:60000},async()=>{
 const pw=process.env.MIRPANEL_PLAYWRIGHT;
 const {chromium}=await import(pw?(pw.startsWith('file:')?pw:pathToFileURL(pw).href):'playwright');
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 try{
  for(const width of [320,390,1280]){
   const page=await browser.newPage({viewport:{width,height:844},hasTouch:width<768});
   await page.route('**/*',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/')return route.fulfill({contentType:'text/html',body:`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><link rel=stylesheet href="/support-widget.css"><link rel=stylesheet href="/community-assets/customer-chat.css"><link rel=stylesheet href="/community-assets/private-support.css"><main id=supportWidget data-support-open=true><section id=aiSupportPanel class="support-panel is-open"><div class=support-messages><div class=support-private-log></div></div></section></main><script type=module>
     import {supportMessage} from '/community-assets/support-chat-ui.js';
     const log=document.querySelector('.support-private-log'),links=[{type:'page',id:'orders'},{type:'page',id:'wallet'}];
     window.mutations=[];const menu={allow:true,mutate:async(...args)=>window.mutations.push(args[2].emoji),error:()=>{}};
     for(const [id,body,own] of [['link','',false],['text','Sintetik mesaj',true],['last','sdfh',false]])log.append(supportMessage({id,body,sender:own?'customer':'staff',created_at:'2026-12-23T00:00:00Z',...(id!=='last'?{orderReply:{links}}:{}),...(id==='link'?{reactions:['💛'],myReaction:'💛'}:{})},{own,menu,reply:()=>{},className:'support-private-message'}));
     </script>`});
    if(path.startsWith('/api/'))return route.fulfill({json:{products:[],categories:[],pages:[{id:'orders',title:'Sifarişlər',href:'/profil?tab=sifarislerim'},{id:'wallet',title:'Balans',href:'/profil?tab=balans'}]}});
    const file=path.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+path.split('/').at(-1):path.slice(1);
    if(!/^[a-z0-9/.-]+\.(?:js|css)$/.test(file))return route.fulfill({status:404});
    try{return route.fulfill({contentType:file.endsWith('.css')?'text/css':'text/javascript',body:await readFile(file)});}catch{return route.fulfill({status:404});}
   });
   await page.goto('http://127.0.0.1:48435/');
   const link=page.locator('[data-message-id=link]'),text=page.locator('[data-message-id=text]');
   await link.locator('.sc-link-only .sc-bubble, .sc-bubble').waitFor();
   assert.equal(await link.locator('.sc-bubble').evaluate(n=>getComputedStyle(n).backgroundColor),'rgba(0, 0, 0, 0)');
   assert.notEqual(await text.locator('.sc-bubble').evaluate(n=>getComputedStyle(n).backgroundColor),'rgba(0, 0, 0, 0)');
   const badge=link.locator('.sc-reactions'),tag=await badge.boundingBox(),row=await link.boundingBox(),next=await text.boundingBox();
   assert.equal(Math.round(tag.height),23);assert(tag.y>=row.y+row.height-16&&tag.y+tag.height<=next.y);
   await badge.click();assert.deepEqual(await page.evaluate(()=>window.mutations),['💛']);
   for(const id of ['link','last']){
    const row=page.locator('[data-message-id='+id+']');if(width<768){await row.locator('.sc-bubble').dispatchEvent('contextmenu');}else{await row.hover();await row.locator('.sc-menu-trigger').click();}
    // MS-1 (11): one quiet button for the mouse, press and hold for the finger.
    assert.equal(await row.locator('.sc-message-actions button:visible').count(),1);
    const menu=row.locator('.sc-message-menu');assert.deepEqual(await menu.locator('.sc-menu-reactions button').allTextContents(),['👍','💛']);
    const rect=await menu.boundingBox();assert(rect.x>=0&&rect.y>=0&&rect.x+rect.width<=width&&rect.y+rect.height<=844);
    assert.deepEqual(await menu.locator('.sc-menu-items button svg').count(),2);
    await page.keyboard.press('Escape');
   }
   await page.close();
  }
 }finally{await browser.close();}
});
