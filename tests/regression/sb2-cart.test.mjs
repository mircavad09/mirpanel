import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {openProfile} from './pf1-site.mjs';

// SB-2: the compact cart window, the cart page and the fixed support button, on the real pages with a throwaway
// database. Only made-up data; every payment request is stopped here and counted.
const CART=[{productId:'hbomax',planIndex:0,quantity:1,termsVersion:'qa'},{productId:'prime',planIndex:0,quantity:1,termsVersion:'qa'}];
const SIZES=[[360,640],[390,844],[1280,800]];

test('SB-2: cart window, cart page and support button',{timeout:180000},async t=>{
 const site=await openProfile({seed:async f=>{await f.pool.query("insert into mirpanel_community.wallet_accounts(user_id,cents) values('p1',501) on conflict(user_id) do update set cents=501");}}),O=site.front.origin;
 const open=async([width,height],reducedMotion='reduce')=>{
  const phone=width<700,c=await site.context({viewport:{width,height},reducedMotion,...(phone?{isMobile:true,hasTouch:true}:{})}),posts=[];
  await c.addInitScript(items=>{try{if(!localStorage.getItem('mirpanel.cart.v1'))localStorage.setItem('mirpanel.cart.v1',JSON.stringify(items));}catch{}},CART);
  await c.route('**/api/payments/epoint/status*',r=>r.fulfill({json:{purchaseMethods:{card:true,birbank:true}}}));
  await c.route('**/api/payments/shop/quote',async r=>{const a=await r.fetch(),q=await a.json();for(const x of q.items||[])Object.assign(x,{termsMissing:false,detailsMissing:false,salesDisabled:false,available:5});await r.fulfill({response:a,json:q});});
  for(const path of ['epoint','checkout'])await c.route('**/api/payments/shop/'+path,async r=>{if(r.request().method()!=='POST')return r.fallback();posts.push(path);await new Promise(done=>setTimeout(done,400));await r.fulfill({status:503,json:{error:'Sınaq cavabı',code:'TEST'}});});
  return {c,posts,page:await c.newPage(),label:width+'px'};
 };
 const button=page=>page.evaluate(()=>{const r=document.querySelector('#aiSupportToggle').getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(Math.round);});
 // The account and the price list arrive on their own and restart the price check: go on once the account is
 // known, no check runs and nothing was redrawn for a second.
 const quiet=async(page,selector)=>{await page.evaluate(()=>{window.sb2Changed=performance.now();new MutationObserver(()=>{window.sb2Changed=performance.now();}).observe(document.querySelector('.mir-cart-drawer'),{childList:true,subtree:true});});
  await page.waitForFunction(s=>window.mirpanelAccountProfile&&!document.querySelector('.is-quote-busy')&&document.querySelector(s)&&performance.now()-window.sb2Changed>1000,selector);};
 const openWindow=async page=>{await page.evaluate(()=>[...document.querySelectorAll('.browser-bottom-nav [data-browser-nav=cart],#cartHeaderLink')].find(n=>n.getClientRects().length).click());
  await page.waitForFunction(()=>document.querySelectorAll('.mir-cart-modal-layer .mir-cart-warranty').length===2&&document.querySelectorAll('.mir-cart-modal-layer .mir-cart-suggestion').length>3);await quiet(page,'.mir-cart-modal-layer .mir-cart-warranty');};
 const settled=async page=>{await page.goto(O+'/sebet');await page.waitForFunction(()=>/7,48/.test(document.querySelector('.order-summary-total dd')?.textContent||'')&&document.querySelector('.checkout-consent input')?.disabled===false&&document.querySelector('input[name=paymentMode][value=card]:not(:disabled)'));await quiet(page,'.checkout-consent input:not(:disabled)');};
 const choose=(page,method)=>page.evaluate(m=>document.querySelector('input[name=paymentMode][value='+m+']').click(),method);
 // The page is drawn again whenever the price is confirmed: every look and tap finds the button afresh.
 const pay=page=>page.evaluate(()=>{const n=document.querySelector('.checkout-final-submit');return {closed:n.disabled,opacity:getComputedStyle(n).opacity};});
 // While a price check runs the shop takes no taps (it shows "Yüklənir…"): wait for its end and tap in one step.
 const tap=(page,times=1)=>page.waitForFunction(k=>{const n=document.querySelector('.checkout-final-submit');if(document.querySelector('.is-quote-busy')||!n||n.disabled)return false;while(k--)n.click();return true;},times);
 const covered=(page,selector)=>page.evaluate(s=>{const a=document.querySelector('#aiSupportToggle').getBoundingClientRect(),b=document.querySelector(s).getBoundingClientRect();return a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;},selector);
 try{
  await t.test('window: small icons, compact, only the middle scrolls, red strip, the support button stands still and covers nothing',async()=>{
   await Promise.all(SIZES.map(async size=>{const {c,page,label}=await open(size);
    try{await page.goto(O+'/mehsul/hbo-max');await page.waitForFunction(()=>window.MirpanelCart&&document.querySelector('#aiSupportToggle'));
     const before=await button(page);await page.evaluate(()=>scrollTo(0,400));await page.waitForTimeout(250);assert.deepEqual(await button(page),before,label+': scrolling');
     await openWindow(page);
     const got=await page.evaluate(()=>{const $=s=>document.querySelector('.mir-cart-modal-layer '+s),box=s=>$(s).getBoundingClientRect(),css=(s,k)=>getComputedStyle($(s))[k];
      const d=box('.mir-cart-drawer'),next=box('.mir-cart-next'),body=$('.mir-cart-body');body.scrollTop=99999;const after=box('.mir-cart-next');
      return {bin:[box('.mir-cart-remove svg').width,box('.mir-cart-remove svg').height],binTarget:box('.mir-cart-remove').width,cart:[css('.mir-cart-heading>svg','stroke'),css('.mir-cart-heading>svg','fill')],width:d.width,height:d.height,right:innerWidth-d.right,top:d.top,bottom:d.bottom,
       scrolled:body.scrollTop,still:next.top===after.top&&after.bottom<=innerHeight&&box('.mir-cart-sum').top>0,strip:[css('.mir-cart-savings','backgroundColor'),$('.mir-cart-savings').textContent],
       lights:document.querySelectorAll('.mir-cart-lights').length,inHeader:!!$('header .mir-cart-lights'),hat:!!$('.mir-cart-hat'),moving:css('.mir-cart-lights g','animationName'),
       item:$('.mir-cart-item').innerText.replace(/\s+/g,' '),old:!!$('.mir-cart-price-line del'),title:$('.mir-cart-heading').innerText.replace(/\s+/g,' ').trim(),closeIcon:!!$('.mir-cart-close svg')};});
     assert.deepEqual(got.bin,[16,16],label);assert(got.binTarget>=36,label);assert.deepEqual(got.cart,['rgb(241, 207, 122)','none'],label);
     assert(got.width<=(size[0]>700?380:size[0]-24)&&got.right>=8&&got.top>=0&&got.height<size[1]-130,label+' '+JSON.stringify(got));
     assert(got.scrolled>0&&got.still,label+': the total and the pay button stay');
     assert.equal(got.strip[0],'rgb(230, 0, 22)',label);assert.match(got.strip[1],/^Səbətin səni gözləyir — \d+,\d\d ₼ qənaət edirsən$/);
     assert.deepEqual([got.lights,got.inHeader,got.hat,got.moving,got.closeIcon],[1,true,false,'none',true],label);
     assert.match(got.item,/zəmanət/);assert(got.old,label+': the old price');assert.equal(got.title,'Səbət 2 məhsul');
     assert.deepEqual(await button(page),before,label+': window open');assert.equal(await covered(page,'.mir-cart-modal-layer .mir-cart-drawer'),false,label+': the window ends above the button');
     await page.locator('.mir-cart-close').click();await page.locator('.mir-cart-modal-layer').waitFor({state:'detached'});assert.deepEqual(await button(page),before,label+': window closed');
    }finally{await c.close();}}));
  });

  await t.test('page: small button scrolls to the order, no black frame, plain icons, shortfall, terms, one payment for one tap',async()=>{
   await Promise.all(SIZES.map(async(size,i)=>{const {c,page,label,posts}=await open(size,i===1?'no-preference':'reduce');
    try{await settled(page);const before=await button(page);
     const jump=page.locator('.mir-cart-jump');
     if(size[0]<1180){
      const r=await jump.boundingBox();assert(r.height<=36&&r.width<170&&r.x+r.width<=size[0],label);assert.equal((await jump.innerText()).trim(),'Ödənişə keç');
      if(i===1)assert.notEqual(await page.evaluate(()=>getComputedStyle(document.querySelector('.mir-cart-jump-arrow')).animationName),'none');
      await jump.click();await page.waitForFunction(()=>{const top=document.querySelector('#mirpanel-order-summary').getBoundingClientRect().top;return top>40&&top<260;});
      assert.deepEqual(await button(page),before,label+': after the jump');
     }else assert.equal(await jump.isVisible(),false,label);
     const look=await page.evaluate(()=>{const css=(s,k)=>getComputedStyle(document.querySelector(s))[k],names=document.querySelector('.order-summary-names');
      return {frame:[css('.checkout-unified-card','borderTopWidth'),css('.checkout-unified-card','backgroundColor'),css('.order-summary','borderTopWidth')],names:names.getClientRects().length&&names.textContent.split(', ').length,oneLine:names.getBoundingClientRect().height<24,thumbs:document.querySelectorAll('.order-summary-thumbs img').length,rows:document.querySelectorAll('.order-summary-item').length,edit:document.querySelector('.order-summary-edit').textContent,
       pictures:document.querySelectorAll('.checkout-methods img,.checkout-method-explanation img').length,icons:[...document.querySelectorAll('.checkout-tile .payment-tile-icon')].map(n=>n.dataset.icon),
       colors:['wallet','card'].map(m=>getComputedStyle(document.querySelector('.checkout-tile:has([value='+m+']) .payment-tile-icon')).color),
       lone:(()=>{const g=document.querySelector('.checkout-primary-methods').getBoundingClientRect(),n=document.querySelector('.checkout-tile:has([value=birbank])').getBoundingClientRect();return Math.abs(g.width-n.width)<1&&n.height<80;})()};});
     assert.deepEqual(look.frame,['0px','rgba(0, 0, 0, 0)','0px'],label);
     assert.deepEqual([look.names,look.oneLine,look.thumbs,look.rows,look.edit],[2,true,2,0,'Dəyiş'],label);
     assert.equal(look.pictures,0,label);assert.deepEqual(look.icons,['wallet','card','birbank','m10','bank-account'],label);assert.deepEqual(look.colors,['rgb(230, 224, 218)','rgb(255, 212, 0)'],label);assert(look.lone,label+': the last one fills the row');
     // Balance too small: the button stays closed, the amounts stay on one line.
     await choose(page,'wallet');await page.locator('.checkout-shortfall').waitFor();
     const short=await page.evaluate(()=>{const n=document.querySelector('.checkout-shortfall'),title=n.querySelector('strong'),a=n.querySelector('a');return {title:title.textContent,own:n.querySelector('small').textContent,href:a.getAttribute('href'),link:a.textContent.trim(),picture:!!n.querySelector('img'),line:title.getBoundingClientRect().height<24||title.textContent.includes('\u00a0₼'),apart:a.getBoundingClientRect().left>=title.getBoundingClientRect().right,note:n.querySelector('.checkout-shortfall-note').textContent,closed:document.querySelector('.checkout-final-submit').disabled};});
     assert.deepEqual(short,{title:'Balansda 2,47\u00a0₼ çatmır',own:'Balansınız: 5,01\u00a0₼',href:'/balans?returnTo=%2Fodenis%3Fmode%3Dwallet#balansi-artir',link:'Balansı artır',picture:false,line:true,apart:true,note:'Artırandan sonra səbətə qayıdıb ödənişi tamamlayın.',closed:true},label);
     // Terms not accepted: bright, a tap sends nothing, the box comes into view and says what to do.
     await choose(page,'card');await page.evaluate(()=>scrollTo(0,0));
     assert.deepEqual(await pay(page),{closed:false,opacity:'1'},label);
     await tap(page);await page.locator('.checkout-consent-hint').waitFor();
     assert.equal(await page.locator('.checkout-consent-hint').innerText(),'Əvvəlcə buranı işarələyin');
     await page.waitForFunction(()=>{const r=document.querySelector('.checkout-consent').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;});
     assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('.checkout-consent')).animationName),i===1?'checkout-consent-blink':'none',label);
     await page.evaluate(()=>window.dispatchEvent(new Event('mirpanel:cart')));await page.waitForTimeout(700);
     assert.equal(await page.locator('.checkout-consent-hint').isVisible(),true,label+': a new price check keeps the note');assert.deepEqual(posts,[],label+': no payment without the terms');
     // The pay button never lies under the support button, wherever the page stands.
     for(const block of ['end','center','start']){await page.evaluate(b=>document.querySelector('.checkout-final-submit').scrollIntoView({block:b,behavior:'instant'}),block);assert.equal(await covered(page,'.checkout-final-submit'),false,label+' '+block);assert.deepEqual(await button(page),before,label+' '+block);}
     await page.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));await page.waitForTimeout(150);
     assert.equal(await covered(page,'.checkout-trust p:last-child'),false,label+': the end of the page is free');
     assert.deepEqual(await page.evaluate(()=>{const f=document.querySelector('#aiSupportToggle').getBoundingClientRect(),n=[...document.querySelectorAll('.browser-bottom-nav')].find(x=>x.getClientRects().length)?.getBoundingClientRect();return [!!document.elementFromPoint(f.x+f.width/2,f.y+f.height/2).closest('#aiSupportToggle'),!n||f.bottom<=n.top];}),[true,true],label);
     await page.locator('.checkout-consent input').check();assert.equal(await page.locator('.checkout-consent-hint').isVisible(),false,label);assert.deepEqual(posts,[],label);
     await tap(page,2);await page.waitForTimeout(900);
     assert.deepEqual(posts,['epoint'],label+': one tap, one payment');
     assert.deepEqual(await button(page),before,label+': after everything');
    }finally{await c.close();}}));
  });

  await t.test('a renewal keeps its date and editor in the order, and a phone on its side still shows the pay button',async()=>{
   const {c,page}=await open([740,360]);
   try{await page.goto(O+'/mehsul/hbo-max');await page.waitForFunction(()=>window.MirpanelCart&&document.querySelector('#aiSupportToggle'));await openWindow(page);
    const r=await page.locator('.mir-cart-modal-layer .mir-cart-next').boundingBox();assert(r.y+r.height<=360);assert.equal(await covered(page,'.mir-cart-modal-layer .mir-cart-drawer'),false);
    const row=await page.evaluate(async()=>{const m=await import('/community-assets/checkout-summary.js?v=sb-2');let edited=null;const n=m.renderCheckoutSummary({totalCents:900,items:[{productId:'spotify',title:'Nümunə',planName:'1 ay',quantity:1,unitCents:900,renewalKind:'existing',renewalExpiresOn:'2027-01-05',detailsMissing:true}]},{onRenewalEdit:x=>{edited=x.productId;}});n.querySelector('.order-summary-renewal-edit').click();return [n.querySelector('.order-summary-item').textContent,edited];});
    assert.match(row[0],/Yeniləmə.*05\.01\.2027.*Redaktə et.*təsdiqləyin/);assert.equal(row[1],'spotify');
   }finally{await c.close();}
  });
 }finally{await site.close();}
});

test('SB-2: nothing in the support widget moves the button',()=>{
 const js=readFileSync('support-widget.js','utf8');assert.doesNotMatch(js,/keepClear|supportClear|--support-base/);
 assert.doesNotMatch(readFileSync('support-widget.css','utf8'),/data-support-clear/);
});
