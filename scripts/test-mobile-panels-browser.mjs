// Phone layout of the admin shell (staff, seller, owner) on the real server.mjs, throwaway database, synthetic data.
// 375×812 and 430×932: (1) no sideways scroll  (2) drawer opens over a backdrop, closes on ✕ / backdrop, body locked
// (3) filters collapsed behind one button  (4) order card + opened card screenshots  (5) EN: no Azerbaijani letters
// outside customer / product data  (6) EN survives sign-out / sign-in  (7) seller counter = list count
// (8) 1440px: phone layer inactive, header as before  (9) staff: no owner-only invite form, API 403
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {startTeamShell} from './team-shell-harness.mjs';

const h=await startTeamShell();const {base,pool}=h;
const dir=new URL('../outputs/mobile-panels/',import.meta.url);fs.mkdirSync(dir,{recursive:true});
const shot=name=>new URL(name+'.png',dir).pathname.slice(1);
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
let checks=0;const ok=(c,m)=>{assert.ok(c,m);checks++;};
const DATA='[data-team-no-translate],.ps-log,.sc-bubble,.ps-queue,.ps-list,.teamTemplates,.paymentOrderCustomer,.paymentOrderCardPreview,.paymentOrderProductName,.paymentOrderPackage,.paymentOrderFieldValues,.paymentOrderLineFields,.paymentOrderArtwork,.paymentOrderCardNumber,.teamInfoBadge,option,.wallet-user-name,[data-customer-data]';
for(let i=0;;i++){try{await pool.query('update public.payment_orders set payment_confirmed=true,created_at=clock_timestamp() where id=any($1)',[Object.values(h.orders)]);break;}catch(e){if(e.code!=='40P01'||i>4)throw e;await new Promise(r=>setTimeout(r,500));}}

async function signIn(page,who,lang){
 if(who.owner){await page.goto(base+'/');await page.fill('#username',h.ownerLogin.username);await page.fill('#password',h.ownerLogin.password);await page.click('#loginBtn');await page.locator('.nav .navBtn').first().waitFor({state:'attached',timeout:30000});await page.waitForTimeout(2500);return;}
 await page.goto(base+'/team/login');if(lang)await page.locator('.teamLangSwitch [data-lang='+lang+']').click();
 await page.fill('#username',who.login);await page.fill('#password',who.password);await page.click('#loginBtn');
 await page.waitForURL(u=>new URL(u).pathname==='/team',{timeout:30000});await page.locator('.nav .navBtn').first().waitFor({state:'attached',timeout:20000});await page.waitForTimeout(2000);
}
const noSideScroll=page=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.body.scrollWidth<=innerWidth);
async function go(page,view){
 await page.locator('.mobileMenuToggle').click();await page.locator('#adminSidebar.mobileMenuOpen').waitFor({timeout:5000});
 await page.locator('.nav .navBtn',{hasText:view}).first().click();await page.waitForTimeout(1800);
}
// One click, then read the first card fresh from the DOM (no locator chain kept across re-renders).
async function expand(card){const page=card.page();await page.locator('#paymentOrdersList [data-order-toggle]').first().click();await page.waitForTimeout(1500);
 const st=await page.evaluate(()=>{const x=document.querySelector('#paymentOrdersList [data-payment-order-id]');return {exp:x?.querySelector('[data-order-toggle]')?.getAttribute('aria-expanded'),d:Math.round(x?.querySelector('.paymentOrderCardDetails')?.getBoundingClientRect().height||0)};});
 return st.exp==='true'&&st.d>0;}
const leftovers=page=>page.evaluate(DATA=>{const rx=/[əöğıüşçƏÖĞİÜŞÇ]/,out=[];const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n;
 while((n=w.nextNode())){const e=n.parentElement;if(!e||e.closest('script,style,'+DATA))continue;if(!e.getClientRects().length)continue;const s=getComputedStyle(e);if(s.visibility==='hidden'||s.display==='none')continue;const t=n.nodeValue.trim();if(t&&rx.test(t))out.push(t.slice(0,90));}
 for(const e of document.querySelectorAll('[placeholder],[aria-label]'))for(const a of ['placeholder','aria-label']){const v=e.getAttribute(a);if(v&&rx.test(v)&&e.getClientRects().length&&!e.closest(DATA))out.push('@'+a+': '+v.slice(0,90));}
 return [...new Set(out)];},DATA);

const STAFF={login:'qa.staff',password:'Synthetic-staff-1',name:'staff'},SELLER={login:'qa.seller.a',password:'Synthetic-seller-1',name:'seller'},OWNER={owner:true,name:'owner'};
try{
 for(const vp of [{width:375,height:812},{width:430,height:932}]){
  for(const who of [STAFF,SELLER,OWNER]){
   const ctx=await browser.newContext({viewport:vp,reducedMotion:'reduce'}),page=await ctx.newPage();const tag=who.name+'-'+vp.width;
   await signIn(page,who);
   // (1) + header: one row, 56px
   const head=await page.locator('.adminMenuHeader').boundingBox();ok(head&&head.height<=57,'(A1) '+tag+' header 56px: '+head?.height);
   ok(await page.locator('.mv2Gear').isVisible(),'(A1) '+tag+' ⚙ visible');
   const toggle=await page.locator('.mobileMenuToggle').boundingBox();ok(toggle.width>=44&&toggle.height>=44,'(A7) '+tag+' ☰ 44×44');
   ok(await noSideScroll(page),'(1) '+tag+' no sideways scroll (start)');
   // (2) drawer
   await page.locator('.mobileMenuToggle').click();await page.locator('#adminSidebar.mobileMenuOpen').waitFor({timeout:5000});
   await page.waitForTimeout(400);const side=await page.locator('#adminSidebar').boundingBox();
   ok(side.x===0&&side.height>=vp.height-1&&await page.locator('.mv2Backdrop.mv2Open').isVisible(),'(2) '+tag+' full-height drawer over backdrop: '+JSON.stringify(side)+' '+await page.locator('.mv2Backdrop').evaluate(e=>e.className+' '+getComputedStyle(e).display));
   ok(await page.evaluate(()=>getComputedStyle(document.body).overflow==='hidden'),'(2) '+tag+' body scroll locked');
   await page.screenshot({path:shot(tag+'-drawer')});
   await page.mouse.click(vp.width-10,vp.height/2);await page.waitForTimeout(400);
   ok(!(await page.locator('#adminSidebar.mobileMenuOpen').count()),'(2) '+tag+' backdrop click closes');
   await page.locator('.mobileMenuToggle').click();await page.locator('#adminSidebar .mobileMenuClose').click();await page.waitForTimeout(300);
   ok(!(await page.locator('#adminSidebar.mobileMenuOpen').count())&&await page.evaluate(()=>getComputedStyle(document.body).overflow!=='hidden'),'(2) '+tag+' ✕ closes and unlocks');
   // Orders view
   const ordersLabel=who.owner?'Sifarişlər':'Sifarişlər';await go(page,ordersLabel);
   ok(await noSideScroll(page),'(1) '+tag+' no sideways scroll (orders)');
   // (3) filters
   const ft=page.locator('.mv2FilterToggle');await ft.waitFor({timeout:10000});
   ok(await page.locator('#paymentOrderFilters').isHidden(),'(3) '+tag+' filters collapsed');
   await ft.click();ok(await page.locator('#paymentOrderFilters').isVisible(),'(3) '+tag+' filters open');
   const widths=await page.locator('#paymentOrderFilters > label:not(.paymentCustomDate):visible').evaluateAll(l=>l.map(x=>Math.round(x.getBoundingClientRect().width)));
   ok(widths.length&&widths.every(w=>w===widths[0]),'(A3) '+tag+' one column: '+widths);
   await page.screenshot({path:shot(tag+'-filters')});await ft.click();
   // (5 review / 6 counter) empty review box is not rendered
   ok(!(await page.locator('#employeeReviewSection:visible').count()),'(A5) '+tag+' empty "Admin təsdiqi gözlənilir" not shown');
   // (4) cards
   const cards=page.locator('#paymentOrdersList [data-payment-order-id]:visible');await cards.first().waitFor({timeout:20000});
   if(who===SELLER){const n=await cards.count(),c=(await page.locator('#paymentDeliveryCount').textContent()).trim();ok(c===String(n),'(7) '+tag+' counter '+c+' = list '+n);}
   await page.screenshot({path:shot(tag+'-orders')});
   const card=page.locator('#paymentOrdersList [data-payment-order-id]').first();const copy=await card.locator('[data-copy-order-id]').boundingBox();
   ok(copy.width>=44&&copy.height>=44&&(await card.locator('[data-copy-order-id]').evaluate(b=>getComputedStyle(b).fontSize))==='0px','(A4) '+tag+' copy icon 44px, no text');
   const opened=await expand(card);ok(opened,'(4) '+tag+' card opens');await page.waitForTimeout(400);
   ok(await noSideScroll(page),'(1) '+tag+' no sideways scroll (opened card)');
   {const btns=await page.locator('#paymentOrdersList [data-payment-order-id]').first().locator('.paymentOrderActions button:visible').evaluateAll(l=>l.map(b=>{const r=b.getBoundingClientRect();return [Math.round(r.height),Math.round(r.width)];}));
   ok(btns.every(([hh])=>hh>=44),'(A4) '+tag+' card buttons ≥44px: '+JSON.stringify(btns));
   }await page.locator('#paymentOrdersList [data-payment-order-id]').first().screenshot({path:shot(tag+'-card-open')});
   // users / support views for staff and owner
   if(who!==SELLER){await go(page,who.owner?'İstifadəçilər':'İstifadəçilər');ok(await noSideScroll(page),'(1) '+tag+' no sideways scroll (users)');await page.screenshot({path:shot(tag+'-users')});}
   if(who===STAFF){
    ok(!(await page.getByText('Dəstək işçisi dəvət et').count()),'(9) staff: no "Dəstək işçisi dəvət et"');
    const csrf=(await (await page.request.get(base+'/api/team/me')).json()).csrfToken;
    const inv=await page.request.post(base+'/api/admin/community/support-invite',{data:{email:'x@example.invalid',permissions:{}},headers:{Origin:base,'X-CSRF-Token':csrf}});ok(inv.status()===403||inv.status()===401,'(9) staff invite API refused: '+inv.status());
    for(const p of ['/api/team/accounts','/api/team/reset-links']){const r=await page.request.get(base+p);ok(r.status()===403,'(9) staff '+p+' 403: '+r.status());}
   }
   await ctx.close();
  }
 }
 // (5)(6) EN: every view, then sign out / sign in.
 for(const who of [STAFF,SELLER]){
  const ctx=await browser.newContext({viewport:{width:375,height:812},reducedMotion:'reduce'}),page=await ctx.newPage();
  await signIn(page,who,'en');
  // Settings item sits right under Balance requests and opens the profile dialog (drawer closes).
  const order=await page.locator('.nav .navBtn').evaluateAll(l=>l.map(x=>x.className.includes('teamSettingsNav')?'SETTINGS':x.dataset.view||''));
  ok(order.includes('SETTINGS')&&(!order.includes('communityShop')||order.indexOf('SETTINGS')===order.indexOf('communityShop')+1),'(1) settings item under balance requests: '+order.join(','));
  await page.locator('.mobileMenuToggle').click();await page.locator('.nav .teamSettingsNav').click();await page.locator('dialog.teamDialog[open]').waitFor({timeout:8000});ok(!(await page.locator('#adminSidebar.mobileMenuOpen').count()),'drawer closed for settings');await page.keyboard.press('Escape');await page.waitForTimeout(300);
  const views=await page.locator('.nav .navBtn:not(.teamSettingsNav)').evaluateAll(l=>l.map(x=>x.textContent.trim()));
  for(const v of views){await go(page,v);const c=page.locator('#paymentOrdersList [data-payment-order-id]').first();if(await c.isVisible())await expand(c);
   await page.locator('.mv2Gear').click();await page.waitForTimeout(200);
   const left=await leftovers(page);ok(left.length===0,'(5) '+who.name+' EN '+v+' Azerbaijani text: '+JSON.stringify(left));
   await page.keyboard.press('Escape');}
  await page.screenshot({path:shot(who.name+'-375-en')});
  await page.locator('.mobileMenuToggle').click();await page.locator('#logoutBtn').click();await page.waitForURL(u=>new URL(u).pathname==='/team/login',{timeout:20000});
  await ctx.close();
  const ctx2=await browser.newContext({viewport:{width:375,height:812},reducedMotion:'reduce'}),p2=await ctx2.newPage();await signIn(p2,who);
  const nav=await p2.locator('.nav .navBtn').evaluateAll(l=>l.map(x=>x.textContent.trim()));ok(nav.includes('Orders'),'(6) '+who.name+' EN after sign-out / sign-in: '+nav);
  ok(await p2.evaluate(()=>document.documentElement.lang)==='en','(A8) html lang en before render');
  await ctx2.close();
 }
 // (8) desktop 1440: phone layer inactive, header unchanged.
 for(const who of [STAFF,SELLER,OWNER]){
  const ctx=await browser.newContext({viewport:{width:1440,height:900}}),page=await ctx.newPage();await signIn(page,who);
  const d=await page.evaluate(()=>({gear:!!document.querySelector('.mv2Gear')&&getComputedStyle(document.querySelector('.mv2Gear')).display,toggle:getComputedStyle(document.querySelector('.mobileMenuToggle')).display,controls:document.querySelector('.topbar .teamControls,.topbar .headerActions')?.parentElement?.classList.contains('topbar'),side:document.getElementById('adminSidebar').classList.contains('mobileMenuOpen')||document.documentElement.classList.contains('mv2DrawerOpen')}));
  ok((d.gear===false||d.gear==='none')&&d.toggle==='none'&&d.controls&&d.side===false,'(8) '+who.name+' 1440 unchanged: '+JSON.stringify(d));
  await page.screenshot({path:shot(who.name+'-1440')});await ctx.close();
 }
 console.log('PASS: mobile panels ('+checks+' checks)');
}finally{await browser.close();await h.close?.();}
process.exit(0);
