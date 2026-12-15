import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';

const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const root='mirpanel-admin/public/',out='outputs/stock-sales-review';
await fs.mkdir(out,{recursive:true});
const email='numune@example.com',password='Test-Pass-123',day='2026-12-14';
const money={USD:[9,7,2],INR:[720,560,160],PKR:[2520,1960,560]};
const line={title:'Nümunə məhsulu',plan:'1 ay',quantity:1,remaining:1,money,account:{email,password},delivery:{message:'Sintetik təhvil'}};
const one={id:'example-one',code:'14909',state:'pending',day,createdAt:day+'T13:12:00Z',customer:{name:'Nümunə müştəri',id:'2495'},canDeliver:true,passwordUpdatedAt:day+'T13:15:00Z',lines:[line]};
const two={...one,id:'example-two',code:'14910',passwordUpdatedAt:null,lines:[{...line,title:'Çox uzun sintetik məhsul adı üçün yığcam başlıq sınağı',account:{}}]};
const closed={...one,state:'completed',canDeliver:false,lines:[{...line,remaining:0}]};
const posts=[];
async function open(account,width){
 const page=await browser.newPage({viewport:{width,height:812}});
 page.setDefaultTimeout(4500);
 await page.addInitScript(({id})=>{
  window.MirpanelTeam={id,role:'seller',csrfToken:'synthetic'};
  Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>{window.copied=value;}}});
 },{id:account});
 await page.route('https://fixture.test/**',async route=>{
  const request=route.request(),url=new URL(request.url()),path=url.pathname;
  const reply=json=>route.fulfill({json});
  if(path==='/team')return route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/admin.css"><link rel="stylesheet" href="/team-v2.css"><main id="orders"></main><script src="/team-i18n.js"></script><script src="/team-v2.js"></script><script type="module">import {mountSellerOrderTabs} from "/team-seller-finance.js";mountSellerOrderTabs(document.querySelector("#orders"));</script>'});
  if(path==='/api/team/seller-orders'){
   const pending=url.searchParams.get('tab')==='pending';
   const summary=pending?{count:2,USD:[18,14,4]}:{count:1,...money};
   return reply({items:pending?[one,two]:[closed],groups:[{day}],counts:{pending:2,today:1,all:1,cancelled:0},options:{products:[]},currencies:[],month:'2026-12',summary});
  }
  if(path==='/api/team/info-requests')return reply({requests:{'example-one':{id:'review-1',reason:'password',customerUpdated:true}}});
  if(path.endsWith('/problem')&&url.searchParams.has('review'))return reply({review:{previous:'••••',current:password}});
  if(request.method()==='POST'&&(path.endsWith('/problem')||path.endsWith('/delivery'))){
   posts.push({path,body:request.postDataJSON()});return reply(path.endsWith('/delivery')?{status:'completed'}:{statusLabel:{az:'Müştəri gözlənilir'}});
  }
  if(path.endsWith('/problem'))return reply({note:'Sintetik yoxlama qeydi'});
  if(path.startsWith('/api/'))return reply({});
  if(/^\/[a-z0-9.-]+\.(?:js|css)$/.test(path)){
   try{return route.fulfill({contentType:path.endsWith('.js')?'text/javascript; charset=utf-8':'text/css; charset=utf-8',body:await fs.readFile(root+path.slice(1))});}catch{}
  }
  return route.fulfill({status:404,body:''});
 });
 await page.goto('https://fixture.test/team');
 await page.locator('.sellerCredentialValue s').waitFor();
 return page;
}
try{
 const page=await open('synthetic-seller-a',375),cards=page.locator('.sellerOrderCard');
 assert.equal(await cards.count(),2);
 await cards.first().evaluate(card=>card.closest('.sellerOrderDay').scrollIntoView({block:'start'}));
 for(const card of await cards.all()){const rect=await card.boundingBox();assert(rect.y>=0&&rect.y+rect.height<=812&&rect.width<=375,JSON.stringify(rect));}
 assert.equal(await page.locator('.sellerOrderSwitch + .sellerCurrentReport').count(),1);
 assert.equal(await page.locator('.teamOrderDayPills').count(),0);
 assert.deepEqual((await page.locator('.sellerCurrentReport strong').allTextContents()).map(s=>s.replace(/\s/g,'')),['2','$18.00','$14.00','$4.00']);
 await page.evaluate(()=>window.scrollTo(0,0));
 await page.screenshot({path:out+'/mobile-375.png',fullPage:true});
 const first=cards.first(),field=first.locator('[data-seller-password-value]');
 assert.equal(await field.locator('s').evaluate(x=>getComputedStyle(x).textDecorationLine),'line-through');
 assert.equal(await field.locator('strong').evaluate(x=>getComputedStyle(x).color),'rgb(61, 220, 132)');
 assert.equal(await first.locator('.teamPasswordReview').count(),0);
 await field.locator('..').getByRole('button').click();
 assert.equal(await page.evaluate(()=>copied),password);console.log('T2 PASS');
 assert.deepEqual((await first.locator('.sellerOrderMetric strong').allTextContents()).map(s=>s.replace(/\s/g,'')),['$9.00','$7.00','$2.00']);
 assert.doesNotMatch(await page.locator('.sellerOrders').innerText(),/\bRs\b/);
 for(const card of await cards.all())assert.doesNotMatch(await card.innerText(),/₹|PKR|INR/);console.log('T3 PASS');
 const second=await open('synthetic-seller-b',375);
 assert.deepEqual(await second.locator('.sellerOrderCard').allTextContents(),await cards.allTextContents());
 assert.doesNotMatch(await cards.nth(1).innerText(),/@|Test-Pass/);
 await second.locator('[data-seller-tab=today]').click();
 const completed=second.locator('.sellerOrderCard[data-state=completed]');
 await completed.waitFor();
 assert.equal(await completed.locator('.sellerCardToggle').getAttribute('aria-expanded'),'true');
 assert.deepEqual(await completed.locator('.sellerCredentialValue').allTextContents(),[email,password]);
 await completed.locator('.sellerCredentialRow button').last().click();
 assert.equal(await second.evaluate(()=>copied),password);
 assert.deepEqual((await second.locator('.sellerCurrentReport strong').allTextContents()).map(s=>s.replace(/\s/g,'')),['1','$9.00','$7.00','$2.00']);
 await completed.locator('.sellerCardToggle').click();
 assert.equal(await completed.locator('.sellerCardToggle').getAttribute('aria-expanded'),'false');
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await second.close();console.log('T4 PASS');
 const desktop=await open('synthetic-seller-a',1440);
 await desktop.screenshot({path:out+'/desktop-1440.png'});await desktop.close();
 await first.getByRole('button',{name:'⚠ Yenidən bildir'}).click();
 const problem=page.locator('dialog');
 await problem.locator('textarea').fill('Sintetik yoxlama qeydi');
 await problem.getByRole('button',{name:'Bildir',exact:true}).click();
 await problem.waitFor({state:'hidden'});
 await cards.first().getByRole('button',{name:'✓ Təhvil ver'}).click();
 await page.getByRole('button',{name:/Təhvili təsdiqlə/}).click();
 await page.locator('.sellerDeliverySheet').waitFor({state:'hidden'});
 assert.deepEqual(posts.map(x=>x.path.split('/').at(-1)),['problem','delivery']);
 assert.equal(posts[0].body.reason,'password');assert.equal(posts[1].body.line,0);assert.equal(posts[1].body.quantity,1);
 console.log('T5 PASS');
}finally{await browser.close();}
