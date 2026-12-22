import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';

const id='00000000-0000-4000-8000-000000000001',at=n=>`2026-12-23T00:${String(n).padStart(2,'0')}:00+04:00`;
const paid={id:'paid',kind:'paid',at:at(1),orderCode:'123',lines:[{title:'Test product',quantity:1}],amount:500,currency:'AZN'};
const topup=(status,changedAt)=>({id:'topup:fixture',topupId:'fixture',kind:'topup',status,at:at(2),changedAt,amount:500,before:611,after:1111,actor:'Test',reason:'Çek oxunmur',canDecide:false,receiptAvailable:true,receiptMime:'image/png'});
const pw=process.env.MIRPANEL_PLAYWRIGHT;
const {chromium}=await import(pw?(pw.startsWith('file:')?pw:pathToFileURL(pw).href):'playwright');
const shots=process.env.MIRPANEL_BB2_SHOTS,baseline=process.env.MIRPANEL_BB2_BEFORE_REF,phase=baseline?'before':'after';
const baselineFiles=new Set(['order-chat-cards.js','order-chat-cards.css','private-support-customer.js','private-support-staff.js']);
let browser;
test.before(async()=>{browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});if(shots)await mkdir(shots,{recursive:true});});
test.after(async()=>browser?.close());

for(const width of [320,390,1280])for(const admin of [false,true])test(`${admin?'admin':'customer'} ${width}: shared latest notice wave and isolated balance header`,{timeout:60000},async()=>{
 const page=await browser.newPage({viewport:{width,height:844}});page.setDefaultTimeout(6500);
 let balanceEvents=[topup('approved',at(3))],orders=[paid],messages=[{id:'m1',seq:'1',sender:'staff',body:'Sintetik mesaj',created_at:at(1)}];
 const thread={id,status:'new',mode:'bot',staffReadSeq:'0',customerReadSeq:'0'};
 const transcript=()=>({authenticated:true,accountId:'a',config:{aiEnabled:false},thread,messages,balanceEvents,orderEvents:orders,customerName:'Sintetik müştəri',threads:[{id,status:'new'}],more:false});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url()),path=url.pathname,action=path.split('/').at(-1);
  if(url.hostname==='fixture.supabase.co')return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="160" height="200"><rect width="160" height="200" rx="8" fill="white"/><text x="10" y="35">TEST</text></svg>'});
  if(path==='/')return route.fulfill({contentType:'text/html',body:`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><link rel=stylesheet href="/support-widget.css"><link rel=stylesheet href="/community-assets/private-support.css"><body style="background:#151619;color:white">${admin?`<main></main><script type=module>import {mountSupportDesk} from '/community-assets/private-support-staff.js';const api=async(a,b,q='')=>(await fetch('/fixture/'+a+q,b?{method:'POST',body:JSON.stringify(b)}:{})).json();window.desk=mountSupportDesk(document.querySelector('main'),{admin:true,api});</script>`:`<main id=supportWidget data-support-open=true><button id=aiSupportToggle aria-expanded=true></button><section id=aiSupportPanel class="support-panel is-open"><header><div class=support-heading><div><strong id=aiSupportTitle></strong><small id=supportLiveState></small></div></div></header><div class=support-messages></div></section></main><script>window.mirpanelAccountProfile={id:'a'}</script><script type=module>import {mountPrivateSupport} from '/community-assets/private-support-customer.js';mountPrivateSupport(document.querySelector('main'));</script>`}`});
  if(path==='/api/payments/shop/topup/receipt'||path==='/fixture/topup')return route.fulfill({json:{url:'https://fixture.supabase.co/receipt'}});
  if(path.startsWith('/api/')||path.startsWith('/fixture/')){
   if(action==='events')return route.fulfill({contentType:'text/event-stream',body:''});
   if(['session','thread','start'].includes(action))return route.fulfill({json:transcript()});
   if(action==='order-chat')return route.fulfill({json:{accountId:'a',items:orders,pending:[],nextPage:null}});
   if(action==='list')return route.fulfill({json:{owner:true,actor:'owner',counts:{all:1},threads:[{id,status:'new',mode:'bot',customer:'Sintetik müştəri'}]}});
   if(action==='faq')return route.fulfill({json:{start:'10:00',end:'00:00',categories:[]}});
   return route.fulfill({json:{ok:true,unread:0}});
  }
  if(path==='/checkout-sounds.js')return route.fulfill({contentType:'text/javascript',body:'export const playCheckoutSound=()=>{};'});
  if(!/^\/(?:community-assets\/[a-z0-9.-]+\.(?:js|css|svg)|[a-z0-9-]+\.(?:js|css)|assets\/logo.png)$/.test(path))return route.fulfill({status:404});
  const file=path.startsWith('/community-assets/')?'mirpanel-admin/community/public/'+action:path.slice(1);
  try{return route.fulfill({body:baseline&&baselineFiles.has(action)?execFileSync('git',['show',baseline+':'+file]):await readFile(file),contentType:path.endsWith('.css')?'text/css':path.endsWith('.svg')?'image/svg+xml':path.endsWith('.png')?'image/png':'text/javascript'});}catch{return route.fulfill({status:404});}
 });
 try{
  const enter=async()=>{await page.goto('http://127.0.0.1:48432/');if(admin){await page.waitForFunction(()=>window.desk).catch(e=>{throw Error(errors.join('; ')||e.message);});await page.evaluate(id=>window.desk.openThread(id),id);}await page.locator('.mp-topup-card').waitFor();await page.locator('[data-order-chat="paid"]').waitFor();};
  const refresh=async()=>{if(admin)await page.evaluate(()=>window.desk.refresh());else await page.evaluate(()=>{window.dispatchEvent(new Event('online'));window.dispatchEvent(new Event('focus'));});};
  const ring=()=>page.locator('.mp-notice-wave');
  const header=()=>page.locator('.mp-topup-card .mp-chat-order-head').evaluate(n=>{const css=getComputedStyle(n),i=n.children[0].getBoundingClientRect(),t=n.children[1].getBoundingClientRect(),a=n.children[2].getBoundingClientRect();return {bg:css.backgroundColor,border:css.borderBottomWidth,gap:Math.round(t.left-i.right),amountGap:Math.round(a.left-t.right),display:css.display,align:getComputedStyle(n.children[1]).textAlign,overflow:n.scrollWidth>n.clientWidth};});
  await enter();
  await page.waitForFunction(()=>document.querySelector('.mp-topup-card img')?.naturalWidth>0);
  if(shots&&width!==320)await page.screenshot({path:`${shots}/${admin?'admin':'customer'}-${width}-${phase}-approved.png`});
  const outer=admin?'.ps-detail header':'#aiSupportPanel > header';
  const outerStyle=()=>page.locator(outer).first().evaluate(n=>{const s=getComputedStyle(n);return [s.backgroundColor,s.borderBottomWidth,s.display,s.padding,s.gap];});
  const beforeOuter=await outerStyle();
  if(baseline){if(!admin)assert.equal((await header()).bg,'rgb(26, 27, 25)');assert.equal(await ring().count(),0);return;}
  const assertHeader=async()=>{const h=await header();assert.equal(h.bg,'rgba(0, 0, 0, 0)');assert.equal(h.border,'0px');assert.equal(h.gap,10);assert.equal(h.display,'grid');assert.equal(h.align,'left');assert(h.amountGap>=0&&!h.overflow);const radius=await page.locator('.mp-topup-thumb').evaluate(n=>getComputedStyle(n).borderRadius);assert(!radius.includes('%'));};
  await assertHeader();
  assert.equal(await ring().count(),1);assert.equal(await ring().evaluate(n=>n.closest('[data-order-chat]').dataset.orderChat),'topup:fixture');
  const animation=await ring().evaluate(n=>{const s=getComputedStyle(n,'::after'),i=n.getBoundingClientRect(),card=n.closest('article').getBoundingClientRect();return [s.animationDuration,s.animationIterationCount,s.pointerEvents,i.left-card.left>=8&&i.top-card.top>=8];});assert.deepEqual(animation,['3s','infinite','none',true]);
  assert.equal(await page.locator('.mp-notice-enter').count(),0);
  // A new order takes the wave across the two independently fetched event streams.
  orders=[paid,{...paid,id:'new-order',at:at(4),kind:'cancelled'}];await refresh();await page.locator('[data-order-chat="new-order"] .mp-notice-wave').waitFor();assert.equal(await ring().count(),1);
  // An approved/rejected topup's changedAt is newer than its original creation.
  balanceEvents=[topup('reviewing',at(5))];await refresh();await page.getByText('Balans artırma yoxlanılır',{exact:true}).waitFor();assert.equal(await ring().count(),0);await assertHeader();
  if(shots&&width!==320)await page.screenshot({path:`${shots}/${admin?'admin':'customer'}-${width}-${phase}-reviewing.png`});
  balanceEvents=[topup('rejected',at(6))];await refresh();await page.getByText('Balans artırma ləğv edildi',{exact:true}).waitFor();await assertHeader();assert.equal(await ring().count(),1);assert.equal(await ring().evaluate(n=>n.closest('[data-order-chat]').dataset.orderChat),'topup:fixture');
  assert.equal(await ring().locator('path').evaluate(n=>getComputedStyle(n).animationIterationCount),'1');
  if(shots&&width!==320)await page.screenshot({path:`${shots}/${admin?'admin':'customer'}-${width}-${phase}-rejected.png`});
  const phaseDelay=()=>ring().evaluate(n=>parseFloat(getComputedStyle(n,'::after').animationDelay));
  const beforeDelay=await phaseDelay();
  messages=[...messages,{id:'m2',seq:'2',sender:'staff',body:'Sintetik yenilənmə',created_at:at(7)}];await refresh();await page.getByText('Sintetik yenilənmə',{exact:true}).waitFor();assert.equal(await ring().count(),1);assert.equal(await page.locator('.mp-notice-enter').count(),0);assert(await phaseDelay()<beforeDelay);
  await enter();assert.equal(await ring().count(),1);assert.equal(await page.locator('.mp-notice-enter').count(),0);assert.deepEqual(await outerStyle(),beforeOuter);
  await page.emulateMedia({reducedMotion:'reduce'});assert.equal(await ring().evaluate(n=>getComputedStyle(n,'::after').animationName),'none');assert.equal(await ring().locator('path').evaluate(n=>getComputedStyle(n).animationName),'none');
  assert.deepEqual(errors,[]);
 }finally{await page.close();}
});
