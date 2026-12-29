import test from 'node:test';
import assert from 'node:assert/strict';
import {openProfile} from './pf1-site.mjs';
import {withStorefrontHead} from '../../storefront-head.mjs';

const PAGES=['/','/mehsul','/mehsul/hbo-max','/profil','/profil?tab=orders','/balans','/elaqe'];
const cart=[{productId:'hbomax',planIndex:0,quantity:1,termsVersion:'qa'},{productId:'prime',planIndex:0,quantity:1,termsVersion:'qa'}];
const phone={viewport:{width:390,height:844},isMobile:true,hasTouch:true};

test('MS-1 site: one header, the support button everywhere, a steady page, the section row and one edit button',{timeout:170000},async t=>{
 const site=await openProfile(),O=site.front.origin;
 try{
  const wide=await site.context({viewport:{width:1280,height:800}}),small=await site.context(phone);
  for(const c of [wide,small])await c.addInitScript(items=>{if(!localStorage.getItem('mirpanel.cart.v1'))localStorage.setItem('mirpanel.cart.v1',JSON.stringify(items));},cart);

  await t.test('the capsule and the brand are the same on every page',async()=>{
   const read=async path=>{const page=await wide.newPage();
    try{await page.goto(O+path);await page.locator('.desktop-balance .desktop-add-icon').waitFor();await page.locator('#cartHeaderLink small:not(:empty)').waitFor();
     return await page.evaluate(()=>{const box=s=>{const r=document.querySelector(s).getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(Math.round);},css=(s,...k)=>k.map(x=>getComputedStyle(document.querySelector(s))[x]);
      return {capsule:box('.account-header-controls'),balance:box('.desktop-balance'),cart:box('#cartHeaderLink'),bell:box('.account-bell'),name:box('.account-toggle'),count:box('#cartHeaderLink small'),brand:box('.site-header-brand').slice(0,2),
       fonts:[css('.site-header-brand span','fontFamily','fontSize'),css('.desktop-balance','fontSize','color')],body:css('body','marginTop','marginLeft'),
       status:document.querySelector('[data-desktop-support-status]').tagName,font:[...document.querySelectorAll('link')].some(l=>l.href.includes('family=Cinzel')),overflow:document.documentElement.scrollWidth>innerWidth};});
    }finally{await page.close();}};
   const seen=[];for(let i=0;i<PAGES.length;i+=4)seen.push(...await Promise.all(PAGES.slice(i,i+4).map(read)));
   for(const [i,one] of seen.entries()){assert.deepEqual(one,seen[0],PAGES[i]);}
   const h=seen[0];assert.equal(h.status,'SPAN','the hours are plain text, never a button');assert.equal(h.font,true);assert.equal(h.overflow,false);assert.deepEqual(h.body,['0px','0px']);
   for(const [a,b] of [['balance','cart'],['cart','bell'],['bell','name']])assert(h[a][0]+h[a][2]<=h[b][0]+1,a+' then '+b);
   for(const part of ['balance','cart','bell','name'])assert(h[part][0]>=h.capsule[0]&&h[part][0]+h[part][2]<=h.capsule[0]+h.capsule[2]&&h[part][1]>=h.capsule[1],part+' is inside the capsule');
   assert(h.count[0]>h.cart[0]&&h.count[1]>=h.cart[1]&&h.count[0]+h.count[2]<=h.cart[0]+h.cart[2],'the number stands on the cart button');
  });

  await t.test('the support button stays clear of the price, the pay button and the bottom menu in cart and checkout',async()=>{
   const check=async(c,path,open)=>{const page=await c.newPage();
    try{await page.goto(O+path);await page.locator('#aiSupportToggle').waitFor();
     if(open){await page.waitForFunction(()=>window.MirpanelCart);await page.evaluate(()=>[...document.querySelectorAll('.browser-bottom-nav [data-browser-nav=cart],#cartHeaderLink')].find(n=>n.getClientRects().length).click());await page.locator('.mir-cart-sum strong').waitFor();}
     else if(path==='/odenis'||path==='/sebet')await page.waitForFunction(()=>/7[.,]48/.test(document.querySelector('#shopApp')?.innerText||''));
     await page.waitForTimeout(700);
     return await page.evaluate(()=>{const f=document.querySelector('#aiSupportToggle'),r=f.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
      const over=[...document.querySelectorAll('.browser-bottom-nav,.mir-cart-next,.checkout-final-submit,.mir-cart-sum,.mir-cart-modal-layer footer,strong,b')].filter(n=>!f.contains(n)&&n.getClientRects().length&&(n.matches('nav,button,footer,div')||/₼/.test(n.textContent)&&!n.childElementCount&&n.closest('.mir-cart-drawer,#shopApp'))).filter(n=>{const q=n.getBoundingClientRect();return q.left<r.right&&q.right>r.left&&q.top<r.bottom&&q.bottom>r.top&&!(document.querySelector('.mir-cart-modal-layer[open]')&&!n.closest('.mir-cart-modal-layer'));}).map(n=>n.className||n.textContent);
      return {on:!!hit?.closest('#aiSupportToggle'),over};});
    }finally{await page.close();}};
   const jobs=[];for(const [c,w] of [[wide,1280],[small,390]])for(const [path,open] of [['/',false],['/profil',false],['/mehsul/hbo-max',true],['/sebet',false],['/odenis',false],['/balans',false]])jobs.push([c,w,path,open]);
   for(let i=0;i<jobs.length;i+=4)await Promise.all(jobs.slice(i,i+4).map(async([c,w,path,open])=>assert.deepEqual(await check(c,path,open),{on:true,over:[]},w+' '+path+(open?' cart window':''))));
   // The sign-in page has it too, clear of the form's own button.
   for(const c of [wide,small]){const p=await c.browser().newContext({viewport:c===wide?{width:1280,height:800}:{width:390,height:844}}),page=await p.newPage();await page.goto(O+'/hesab');await page.locator('.auth-submit').first().waitFor();await page.waitForTimeout(500);
    assert.deepEqual(await page.evaluate(()=>{const f=document.querySelector('#aiSupportToggle'),r=f.getBoundingClientRect();return [!!document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('#aiSupportToggle'),[...document.querySelectorAll('.auth-form-panel :is(button,input,a)')].some(n=>{const q=n.getBoundingClientRect();return q.width&&q.left<r.right&&q.right>r.left&&q.top<r.bottom&&q.bottom>r.top;})];}),[true,false],'/hesab');await p.close();}
   const page=await small.newPage();await page.goto(O+'/mehsul/hbo-max');await page.waitForFunction(()=>window.MirpanelCart&&document.querySelector('#aiSupportToggle'));
   await page.evaluate(()=>document.querySelector('.browser-bottom-nav [data-browser-nav=cart]').click());await page.locator('.mir-cart-sum strong').waitFor();
   await page.locator('#aiSupportToggle').click();await page.locator('#aiSupportPanel.is-open').waitFor();await page.evaluate(()=>document.querySelector('#aiSupportClose').click());await page.locator('#aiSupportPanel').waitFor({state:'hidden'});
   assert.equal(await page.locator('.mir-cart-sum strong').isVisible(),true,'the cart stays open behind the chat');
   await page.locator('.mir-cart-drawer header button').click();await page.locator('.mir-cart-modal-layer').waitFor({state:'detached'});
   assert.equal(await page.evaluate(()=>document.querySelector('#supportWidget').isConnected&&!!document.querySelector('#aiSupportToggle').getClientRects().length),true,'closing the cart does not take the button with it');await page.close();
  });

  await t.test('no page grows on a phone and every field is at least 16px',async()=>{
   await Promise.all(['/','/profil','/odenis','/mehsul/hbo-max'].map(async path=>{const page=await small.newPage();
    try{await page.goto(O+path);await page.waitForTimeout(1500);
     const got=await page.evaluate(()=>({view:document.querySelector('meta[name=viewport]').content,touch:getComputedStyle(document.documentElement).touchAction,sizes:[...document.querySelectorAll('input:not([type=checkbox],[type=radio],[type=range],[type=file]),select,textarea')].map(n=>parseFloat(getComputedStyle(n).fontSize)),pinch:!document.dispatchEvent(new Event('gesturestart',{cancelable:true}))}));
     assert.match(got.view,/maximum-scale=1.*user-scalable=no/,path);assert.equal(got.touch,'pan-x pan-y',path);assert(got.sizes.length&&got.sizes.every(n=>n>=16),path+' '+got.sizes);assert.equal(got.pinch,true,path);
     await page.evaluate(()=>scrollTo(0,300));assert(await page.evaluate(()=>scrollY)>0||path==='/odenis','the page still scrolls');
    }finally{await page.close();}}));
   for(const html of ['<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>']){const once=withStorefrontHead(html);assert.equal(withStorefrontHead(once).match(/data-steady-page/g).length,1);}
  });

  await t.test('the section row hides on the way down, returns on the way up and moves nothing',async()=>{
   const page=await small.newPage();await page.goto(O+'/profil');await page.locator('.mpa-list').first().waitFor();
   const at=()=>page.evaluate(()=>({away:document.body.classList.contains('mpa-tabs-away'),top:document.querySelector('.account-tabs').getBoundingClientRect().bottom<=document.querySelector('.site-header').getBoundingClientRect().bottom,content:Math.round(document.querySelector('.account-tab-content').getBoundingClientRect().top+scrollY)}));
   const start=await at();assert.equal(start.away,false);
   for(const [y,away] of [[300,true],[220,false],[320,true],[0,false]]){await page.evaluate(v=>scrollTo(0,v),y);await page.waitForFunction(v=>document.body.classList.contains('mpa-tabs-away')===v,away);await page.waitForTimeout(80);const now=await at();assert.equal(now.top,away);assert.equal(now.content,start.content,'nothing below the row moves');}
   assert.equal(await page.getByText('Profili redaktə et',{exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:'Redaktə et'}).count(),1);
   assert.equal(await page.locator('.mpa-editor').isVisible(),false);await page.getByRole('button',{name:'Redaktə et'}).click();assert.equal(await page.locator('.mpa-editor').isVisible(),true);
   await page.getByLabel('Adınız',{exact:true}).fill('Yeni');await page.locator('.mpa-editor').getByRole('button',{name:'Yadda saxla'}).click();await page.getByText('Yadda saxlanıldı.',{exact:true}).waitFor();await page.close();
  });
 }finally{await site.close();}
});
