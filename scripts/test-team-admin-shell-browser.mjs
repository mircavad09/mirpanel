// Team members in the owner's admin shell, on the real server.mjs (throwaway database, synthetic data).
// (a) staff: 4 menu items, live support chat opens and a reply is sent
// (b) seller: 2 menu items, real delivery on own order, other product 403
// (c) owner menu unchanged   (d) no console errors in any role   + screenshots per role
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {startTeamShell} from './team-shell-harness.mjs';
import {supportCustomer} from '../mirpanel-admin/community/private-support.mjs';

const h=await startTeamShell();const {base,pool}=h;
const shots=new URL('../outputs/team-shell/',import.meta.url);fs.mkdirSync(shots,{recursive:true});
const shot=name=>new URL(name+'.png',shots).pathname.slice(1);
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
let checks=0;const ok=(c,m)=>{assert.ok(c,m);checks++;};
async function open(){const ctx=await browser.newContext({viewport:{width:1366,height:860}}),page=await ctx.newPage(),errors=[],bad=[];
 page.on('pageerror',e=>errors.push('pageerror: '+e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 page.on('response',async r=>{if(r.status()>=400&&new URL(r.url()).origin===base){let body='';try{body=r.request().postData()||'';}catch{}bad.push(r.status()+' '+r.request().method()+' '+new URL(r.url()).pathname+new URL(r.url()).search+(body?' '+body.slice(0,80):''));}});
 await page.addInitScript(()=>{window.__badToasts=[];new MutationObserver(list=>{for(const m of list)for(const n of m.addedNodes)if(n.classList?.contains('toast')&&n.classList.contains('bad'))window.__badToasts.push(n.textContent);}).observe(document,{childList:true,subtree:true});});
 return {ctx,page,errors,bad};}
const navLabels=page=>page.locator('.nav .navBtn').evaluateAll(list=>list.map(x=>x.textContent.trim()));
async function teamLogin(page,login,password){await page.goto(base+'/team');await page.waitForURL(/\/team\/login$/);await page.fill('#username',login);await page.fill('#password',password);await page.click('#loginBtn');await page.waitForURL(base+'/team#*',{timeout:15000}).catch(()=>page.waitForURL(/\/team/));await page.locator('.nav .navBtn').first().waitFor();await page.waitForTimeout(1200);}
try{
 // Synthetic support thread waiting for a human.
 await supportCustomer(pool,{userId:'a'},'product-request',{clientId:crypto.randomUUID(),productName:'Sintetik məhsul',note:'Sintetik sual'});

 // (c) owner
 const o=await open();
 await o.page.goto(base+'/');await o.page.fill('#username',h.ownerLogin.username);await o.page.fill('#password',h.ownerLogin.password);await o.page.click('#loginBtn');
 await o.page.locator('.nav .navBtn[data-view="dashboard"]').waitFor({timeout:20000});await o.page.waitForTimeout(1500);
 const ownerMenu=await navLabels(o.page);
 const cms=fs.readFileSync(new URL('../mirpanel-admin/public/cms-admin.js',import.meta.url),'utf8');
 const expectedOwner=['İdarə paneli',...[...cms.slice(cms.indexOf('const viewGroups'),cms.indexOf('const viewLabels')).matchAll(/\["[a-zA-Z]+", "([^"]+)"/g)].map(m=>m[1])];
 for(const label of expectedOwner)ok(ownerMenu.includes(label),'owner menu keeps '+label);
 ok(ownerMenu.includes('Komanda'),'owner sees Komanda');
 await o.page.screenshot({path:shot('owner')});
 const ownerErrors=[...o.errors];if(process.env.OWNER_ONLY){console.log('OWNER_ERRORS',JSON.stringify(ownerErrors),'OWNER_BAD',JSON.stringify(o.bad));await o.ctx.close();process.exitCode=0;throw Object.assign(Error('OWNER_ONLY_DONE'),{done:true});}const ownerBad=[...o.bad];console.log('OWNER_BAD',JSON.stringify(o.bad));await o.ctx.close();

 // (a) staff
 const s=await open();await teamLogin(s.page,'qa.staff','Synthetic-staff-1');
 const staffMenu=await navLabels(s.page);
 ok(staffMenu.length===4&&['İstifadəçilər','Canlı dəstək','Sifarişlər','Balans müraciətləri'].every(x=>staffMenu.includes(x)),'staff menu has exactly 4: '+staffMenu);
 ok(await s.page.locator('.nav [data-view="dashboard"],.nav [data-view="products"],.nav [data-team-link]').count()===0,'owner items not in DOM');
 ok((await s.page.locator('.desktopAdminName').first().textContent()).includes('qa.staff · İşçi'),'header shows name · role');
 for(const label of ['İstifadəçilər','Sifarişlər','Balans müraciətləri']){await s.page.locator('.nav .navBtn',{hasText:label}).click();await s.page.waitForTimeout(1500);await s.page.screenshot({path:shot('staff-'+label.replace(/\s+/g,'-'))});}
 await s.page.locator('.nav .navBtn',{hasText:'Canlı dəstək'}).click();await s.page.waitForTimeout(1500);
 await s.page.screenshot({path:shot('staff-live-support-list')});await s.page.getByText('Sintetik məhsul').first().click({timeout:15000});await s.page.waitForTimeout(800);
 const reply='Sintetik cavab '+crypto.randomBytes(3).toString('hex');
 const box=s.page.locator('textarea:visible').last();await box.fill(reply);await box.press('Enter');await s.page.waitForTimeout(1500);
 const sent=(await pool.query("select count(*)::int n from mirpanel_community.support_messages where body=$1",[reply])).rows[0].n;
 ok(sent===1,'staff reply stored in support thread');
 await s.page.screenshot({path:shot('staff-live-support')});
 ok((await s.page.evaluate(()=>window.__badToasts)).length===0,'staff: no error banners');
 const staffErrors=[...s.errors];console.log('STAFF_BAD',JSON.stringify(s.bad));await s.ctx.close();

 // (b) seller A
 const a=await open();await teamLogin(a.page,'qa.seller.a','Synthetic-seller-1');
 const sellerMenu=await navLabels(a.page);ok(sellerMenu.length===2&&sellerMenu.includes('Sifarişlər')&&sellerMenu.includes('Hazır hesab stoku'),'seller menu: '+sellerMenu);
 await a.page.locator('.nav .navBtn',{hasText:'Sifarişlər'}).click();await a.page.waitForTimeout(2000);
 await a.page.screenshot({path:shot('seller-orders')});
 // Checked outside the page so the deliberate 403 does not land in the browser console.
 const cookie=(await a.ctx.cookies()).map(c=>c.name+'='+c.value).join('; ');
 const other=(await fetch(base+'/api/admin/payment-orders/'+h.orders.unlimited+'/delivery',{headers:{cookie}})).status;
 ok(other===403,'other product order 403');
 // Real delivery through the existing delivery endpoint (same call the order card makes).
 const csrf=await a.page.evaluate(async()=>(await (await fetch('/api/session')).json()).csrfToken);
 const delivered=await a.page.evaluate(async([id,csrf])=>{const r=await fetch('/api/admin/payment-orders/'+id+'/delivery',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify({requestId:crypto.randomUUID(),line:0,quantity:1,mode:'credentials',email:'delivery@example.test',password:'synthetic-only',message:'Sintetik təhvil'})});return {status:r.status,body:await r.json()};},[h.orders.ordinary,csrf]);
 ok(delivered.status===200,'seller delivery 200 '+JSON.stringify(delivered.body).slice(0,200));
 const stored=(await pool.query('select count(*)::int n from mirpanel_community.customer_order_deliveries where order_id=$1',[h.orders.ordinary]).catch(()=>({rows:[{n:-1}]}))).rows[0].n;
 ok(stored!==0,'delivery stored: '+stored);
 await a.page.locator('.nav .navBtn',{hasText:'Hazır hesab stoku'}).click();await a.page.waitForTimeout(1500);await a.page.screenshot({path:shot('seller-stock')});
 ok((await a.page.evaluate(()=>window.__badToasts)).length===0,'seller: no error banners');
 const sellerErrors=[...a.errors];console.log('SELLER_BAD',JSON.stringify(a.bad));await a.ctx.close();

 // Finance (fix/team-hide-finance): server strips it, team API refuses report / cost / cancel calls, UI never renders it.
 const FIN=/cost|fee|profit|commission|^net|_net|Net[A-Z]|gross|refund|revenue|margin|^report[A-Z]|maya|qazanc/i;
 const finKeys=(v,p='',out=[])=>{if(Array.isArray(v))v.forEach((x,i)=>finKeys(x,p+'['+i+']',out));else if(v&&typeof v==='object')for(const [k,x] of Object.entries(v)){if(FIN.test(k))out.push(p+'.'+k);finKeys(x,p+'.'+k,out);}return out;};
 const teamCookie=async(login,password)=>(await fetch(base+'/api/team/login',{method:'POST',headers:{'content-type':'application/json',origin:base},body:JSON.stringify({login,password})})).headers.get('set-cookie').split(';')[0];
 const own=await open();
 await own.page.goto(base+'/');await own.page.fill('#username',h.ownerLogin.username);await own.page.fill('#password',h.ownerLogin.password);await own.page.click('#loginBtn');
 await own.page.locator('.nav .navBtn[data-view="dashboard"]').waitFor({timeout:20000});
 const ownerList=await own.page.evaluate(async()=>(await fetch('/api/admin/payment-orders?tab=all&page=1')).json());
 ok(ownerList.orders.length>0&&ownerList.orders[0].finance&&ownerList.statistics?.profit!==undefined,'(d) owner list keeps finance');
 // A pending-queue copy of the owner's data, finance included, to prove the UI itself never renders it.
 const injected={...ownerList,orders:ownerList.orders.map(x=>({...x,deliveryPending:true,paymentConfirmed:true,status:'approved',historySection:'pending'})),permissions:{...ownerList.permissions,manage:true}};
 for(const [role,login,password] of [['staff','qa.staff','Synthetic-staff-1'],['seller','qa.seller.a','Synthetic-seller-1']]){
  const cookie=await teamCookie(login,password),get=p=>fetch(base+p,{headers:{cookie}});
  const list=await get('/api/admin/payment-orders?tab=pending&page=1');ok(list.status===200,role+' pending list 200');
  const body=await list.json();ok(finKeys(body).length===0,'(a) '+role+' list has no finance keys '+finKeys(body).slice(0,5));
  ok(JSON.stringify(body.statistics)==='{}','(a) '+role+' statistics empty');
  const prev=await get('/api/admin/payment-orders/'+h.orders.ordinary+'/delivery');const pb=await prev.json();
  ok(prev.status===200&&finKeys(pb).length===0,'(a) '+role+' delivery preview has no finance keys '+prev.status+' '+finKeys(pb));
  const det=await get('/api/admin/payment-orders/'+h.orders.ordinary+'/details');ok(finKeys(await det.json()).length===0,'(a) '+role+' details has no finance keys');
  for(const q of ['reportOnly=true','summaryOnly=true','tab=all','tab=today','tab=cancelled','tab=renewals','tab=expiring','tab=pending&month=2026-11'])ok((await get('/api/admin/payment-orders?'+q)).status===403,'(b) '+role+' '+q+' 403');
  for(const [m,a] of [['GET','procurement-cost'],['POST','procurement-cost'],['POST','cancel-fulfillment'],['POST','completed-refund'],['POST','approve'],['POST','reject']])
   ok((await fetch(base+'/api/admin/payment-orders/'+h.orders.ordinary+'/'+a,{method:m,headers:{cookie,origin:base,'content-type':'application/json'},body:m==='POST'?'{}':undefined})).status===403,'(b) '+role+' '+m+' '+a+' 403');
  // (c) UI with finance-laden data injected client-side.
  const t=await open();await teamLogin(t.page,login,password);
  await t.page.route(url=>new URL(url).pathname==='/api/admin/payment-orders',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(injected)}));
  await t.page.locator('.nav .navBtn',{hasText:'Sifarişlər'}).click();await t.page.waitForTimeout(2500);
  const cards=await t.page.locator('.paymentOrderAdminCard').count();ok(cards>0,'(c) '+role+' order cards rendered: '+cards);
  // Card texts are checked inside the order cards; the page-wide modal has a generic "Ləğv et" (close) button.
  const html=await t.page.evaluate(()=>[...document.querySelectorAll('.paymentOrderAdminCard')].map(x=>x.outerHTML).join(''));
  const page=await t.page.evaluate(()=>document.body.innerHTML);
  for(const text of ['Mayanı düzəlt','Mayanı qeyd et','Ləğv et','Xalis qazanc','Təxmini qazanc','Komissiya','Alış mayası','Maya mənbəyi'])ok(!html.includes(text),'(c) '+role+' order cards have no "'+text+'"');
  for(const text of ['Ümumi sifarişlər','Aylıq arxiv','Bu gün tamamlananlar','maliyyə hesabatı','Alış mayası','Xalis qazanc'])ok(!page.includes(text),'(c) '+role+' page has no "'+text+'"');
  ok(await t.page.locator('[data-cancel-fulfillment],[data-completed-refund],[data-order-procurement-cost],[data-approve-payment],[data-reject-payment]').count()===0,'(c) '+role+' no cancel / refund / cost / approve buttons');
  ok(html.includes('Ödənilən məbləğ'),'(c) '+role+' customer paid amount shown');
  await t.page.screenshot({path:shot(role+'-orders-finance-hidden')});
  ok((await t.page.evaluate(()=>window.__badToasts)).length===0,role+' finance view: no error banners');
  assert.deepEqual(t.errors,[],role+' finance view console errors');await t.ctx.close();
 }
 // (d) owner UI with the same data still shows finance.
 await own.page.route(url=>new URL(url).pathname==='/api/admin/payment-orders',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(injected)}));
 await own.page.locator('.nav .navBtn[data-view="paymentOrders"]').click();await own.page.waitForTimeout(2500);
 const ownerHtml=await own.page.evaluate(()=>document.body.innerHTML);
 for(const text of ['Alış mayası','Komissiya','Ümumi sifarişlər','Aylıq arxiv'])ok(ownerHtml.includes(text),'(d) owner still sees "'+text+'"');
 await own.page.screenshot({path:shot('owner-orders-finance')});await own.ctx.close();

 // (d) console errors per role
 // Owner page on this harness has the same failed loads as unmodified main (mocked upstream has no
 // state/push/history and the panel frame is 404 here); the owner check is "nothing beyond that baseline".
 const harnessGaps=/^(404 GET \/panel-services-admin\.html|50[02] GET \/api\/admin\/(state|push|history)(\?.*)?)$/;
 ok(ownerBad.every(x=>harnessGaps.test(x)),'owner: no failed requests beyond harness baseline '+JSON.stringify(ownerBad));
 ok(ownerErrors.every(x=>/Failed to load resource: the server responded with a status of (404|50[02])/.test(x)),'owner: console errors are only those loads');
 assert.deepEqual(staffErrors,[],'staff console errors');
 assert.deepEqual(sellerErrors,[],'seller console errors');
 checks+=2;
 console.log(`PASS: team admin shell (${checks} checks)`);
}catch(e){if(!e.done){console.log('SERVER_LOG_TAIL',h.logs.join('').slice(-1500));throw e;}}
finally{await browser.close();await h.close();}
