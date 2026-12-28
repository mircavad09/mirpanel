import test,{after,before} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';
import {extractAdminState} from '../../mirpanel-admin/core.mjs';
import {json,startSite} from './sr1-site.mjs';

const RETIRED=/whats\s*-?\s*app|wa\.me|51[\s-]*524[\s-]*35[\s-]*45/i;
const products=extractAdminState(readFileSync(new URL('../../app.js',import.meta.url),'utf8')).products;
const onSale=products.filter(p=>p.active!==false&&p.plans?.some(plan=>plan.active!==false&&Number(plan.price)>0));
const inventory=()=>({products:products.map(p=>({productId:p.id,scope:'none',salesDisabled:false,plans:[]}))});
const profile={user_id:'synthetic',name:'Nümunə',emailVerified:true};
let site,browser,stateDelay=0;
before(async()=>{
 site=await startSite({api:async(url,request)=>{
  if(url.pathname==='/api/payments/inventory')return json(inventory());
  if(url.pathname==='/api/community/state'&&/signed=1/.test(request.headers.get('cookie')||'')&&await new Promise(r=>setTimeout(r,stateDelay,true)))return json({profile});
  if(url.pathname==='/api/payments/shop/terms'){
   const product=products.find(p=>p.id===url.searchParams.get('productId')),planIndex=Number(url.searchParams.get('planIndex')),plan=product.plans[planIndex];
   return json({items:[{productId:product.id,planIndex,planName:plan.label||'1 ay',unitCents:Math.round(plan.price*100),quantity:1,available:5,terms:'Sınaq şərti.',note:'',termsVersion:'synthetic',confirmationEnabled:true,
    fields:(product.formFields||[]).filter(f=>f.enabled!==false).map(f=>({key:f.key,label:f.label,type:f.type,required:f.required,options:f.options||[],digits:f.digits||0,minLength:0,maxLength:200}))}]});
  }
 }});
 browser=await chromium.launch(process.env.MIRPANEL_CHROME?{executablePath:process.env.MIRPANEL_CHROME}:process.platform==='win32'?{channel:'chrome'}:{});
});
after(async()=>{await browser?.close();await site?.close();});
async function open(path,{width=1280,signed=false,hold}={}){
 const context=await browser.newContext({viewport:{width,height:width<700?844:900}}),errors=[];
 if(signed)await context.addCookies([{name:'signed',value:'1',url:site.origin}]);
 await context.route(url=>url.origin!==site.origin,route=>route.abort());
 if(hold)await context.route(url=>url.pathname==='/support-widget.js',async route=>{await hold;await route.continue();});
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 await page.goto(site.origin+path,hold?{waitUntil:'commit'}:{});
 return {page,context,errors};
}
const chatOpen=page=>page.waitForFunction(()=>document.getElementById('aiSupportToggle')?.getAttribute('aria-expanded')==='true',null,{timeout:15000});

test('SR-1.5: pages drawn in the browser contain neither the messenger nor its number',async()=>{
 const slug=products.find(p=>p.formFields?.some(f=>/telefon nömrəniz/i.test(f.label))).seoSlug.replace(/-almaq$/,'');
 await Promise.all(['/','/mehsul','/sertler','/haqqimizda','/elaqe','/sebet','/balans','/mehsul/'+slug,'/mehsul/netflix-sexsi'].map(async path=>{
  const {page,context,errors}=await open(path,{width:path==='/'?390:1280});
  await page.waitForFunction(()=>document.getElementById('aiSupportToggle'),null,{timeout:15000});
  // Everything a customer can see, hover, follow or a search engine can read; internal order-flow values are not shown.
  const text=await page.evaluate(()=>{const copy=document.documentElement.cloneNode(true);copy.querySelectorAll('script:not([type="application/ld+json"]),style').forEach(n=>n.remove());return copy.outerHTML;});
  assert.ok(text.length>3000,path);assert.doesNotMatch(text,RETIRED,path+': '+(text.match(/.{0,80}(?:whats ?app|wa\.me).{0,60}/i)||[''])[0]);
  assert.deepEqual(errors,[],path);await context.close();
 }));
});
test('SR-1.1: the terms layout keeps one text line, two contents columns on desktop and one on a phone',async()=>{
 for(const width of [1280,390]){
  const {page,context}=await open('/sertler#sertler-6',{width});
  const view=await page.evaluate(()=>{const css=(s,p)=>getComputedStyle(document.querySelector(s))[p];const copy=document.querySelector('.terms-page-copy').getBoundingClientRect();
   return {columns:css('.terms-toc ol','gridTemplateColumns').split(' ').length,list:css('.terms-toc ol','listStyleType'),color:css('.terms-page-copy','color'),size:css('.terms-page-copy','fontSize'),head:css('.terms-page-copy h2','fontSize'),num:css('.terms-num','color'),link:css('.terms-page-copy a','color'),width:copy.width,
    starts:[...new Set([...document.querySelectorAll('.terms-text')].map(n=>Math.round(n.getBoundingClientRect().left)))].length,overflow:document.documentElement.scrollWidth-innerWidth,
    top:document.getElementById('sertler-6').getBoundingClientRect().top,header:document.querySelector('.site-header').getBoundingClientRect().bottom};});
  assert.deepEqual([view.columns,view.list,view.color,view.size,view.head,view.num,view.link],[width===390?1:2,'none','rgb(195, 198, 203)',width===390?'14px':'15px',width===390?'18px':'21px','rgb(116, 120, 127)','rgb(240, 207, 90)']);
  assert.ok(view.width<=860);assert.equal(view.starts,1);assert.ok(view.overflow<=0);assert.ok(view.top>=view.header-1,'heading hidden under the header');
  await context.close();
 }
});
test('SR-1.6: live support links open the chat, even when pressed before the chat script arrives',async()=>{
 let release;const hold=new Promise(resolve=>{release=resolve;});
 const early=await open('/elaqe',{width:390,hold});
 await early.page.waitForFunction(()=>window.MirpanelChat);
 await early.page.getByRole('link',{name:'Canlı dəstəyə yaz'}).click();
 assert.equal(await early.page.evaluate(()=>document.getElementById('aiSupportToggle')),null);
 release();await chatOpen(early.page);await early.context.close();
 for(const path of ['/sertler','/haqqimizda']){
  const {page,context}=await open(path);await page.waitForSelector('#aiSupportToggle');
  await page.locator('main a[href="#chat"]').first().click();await chatOpen(page);assert.equal(new URL(page.url()).pathname,path);await context.close();
 }
 const direct=await open('/elaqe#chat');await chatOpen(direct.page);await direct.context.close();
 for(const target of ['/balans','/sifarislerim']){
  const {page,context}=await open('/sertler');
  await page.locator('main a[href="'+target+'"]').first().click();
  await page.waitForURL(url=>url.pathname!=='/sertler');assert.equal(new URL(page.url()).pathname.replace(/\.html$/,'')===target||/profil|hesab/.test(page.url()),true,page.url());
  await context.close();
 }
});
test('SR-1.8: the order button of every product on sale enters the site checkout under each order flow',async()=>{
 assert.ok(onSale.length>=30);
 const start=onSale.find(p=>p.formFields?.some(f=>/telefon nömrəniz/i.test(f.label)));
 const {page,context,errors}=await open('/mehsul/'+start.seoSlug.replace(/-almaq$/,''),{signed:true});
 await page.waitForFunction(()=>window.MirpanelInventory?.canOpenOrder(currentProduct,currentPlanIdx)&&!document.getElementById('pp-order-btn').disabled);
 await page.evaluate(()=>{window.opened=[];window.open=(...a)=>{window.opened.push(String(a[0]));return null;};});
 const flows=['direct_whatsapp','form_then_whatsapp','confirm_then_whatsapp','form_confirm_whatsapp'];
 const visit=(id,flow)=>page.evaluate(async({id,flow})=>{
  const product=DATA.products.find(p=>p.id===id);if(flow)product.orderFlow=flow;
  currentProduct=product;currentPlanIdx=product.plans.findIndex(p=>p.active!==false&&Number(p.price)>0);
  document.querySelectorAll('#pp-plans-container .pp-plan-label').forEach((row,i)=>row.classList.toggle('selected',i===currentPlanIdx));
  const button=document.getElementById('pp-order-btn');button.disabled=false;button.click();
  for(let i=0;i<400;i++){const dialog=document.querySelector('dialog.cart-entry[open]');if(dialog&&!dialog.querySelector('[role=status]')&&dialog.querySelector('form,.cart-entry-terms')){const text=dialog.textContent;dialog.querySelector('header button').click();await new Promise(r=>setTimeout(r,20));return text;}await new Promise(r=>setTimeout(r,20));}
  return null;
 },{id,flow});
 for(const flow of flows)assert.ok(await visit(start.id,flow),flow);
 for(const product of onSale){const text=await visit(product.id);assert.ok(text,product.id+' opened nothing');assert.doesNotMatch(text,RETIRED,product.id);}
 // The phone question itself: visible under its new name and required.
 await page.evaluate(id=>{currentProduct=DATA.products.find(p=>p.id===id);currentPlanIdx=0;const b=document.getElementById('pp-order-btn');b.disabled=false;b.click();},start.id);
 await page.locator('.cart-entry-consent input').check();await page.getByRole('button',{name:'Təsdiqləyirəm'}).click();
 const phone=page.getByLabel('Telefon nömrəniz').first();await phone.fill('+994 00 000 00 00');assert.equal(await phone.evaluate(n=>n.required),true);
 assert.deepEqual(await page.evaluate(()=>window.opened),[]);assert.equal(context.pages().length,1);assert.deepEqual(errors,[]);
 await context.close();
});
test('SR-1.8: a press survives an account refresh that replaces its session request',async()=>{
 const start=onSale.find(p=>p.formFields?.some(f=>/telefon nömrəniz/i.test(f.label)));
 const {page,context}=await open('/mehsul/'+start.seoSlug.replace(/-almaq$/,''),{signed:true});
 try{
  await page.waitForFunction(()=>window.refreshCommunityNav&&window.MirpanelInventory?.canOpenOrder(currentProduct,currentPlanIdx)&&!document.getElementById('pp-order-btn').disabled);
  await page.waitForFunction(()=>sessionStorage.getItem('mirpanel.account.present')==='1');
  stateDelay=600;
  const asked=page.waitForRequest(r=>r.url().endsWith('/api/community/state'));
  await page.locator('#pp-order-btn').click();await asked;
  await page.evaluate(()=>import('/session-state.js?v=bounded-1').then(m=>m.invalidateCommunityState()));
  await page.locator('dialog.cart-entry[open] .cart-entry-terms').waitFor({timeout:8000});
 }finally{stateDelay=0;await context.close();}
});
test('SR-1.8: the next press opens its window even when a slow device reports the last closing late',async()=>{
 const start=onSale.find(p=>p.formFields?.some(f=>/telefon nömrəniz/i.test(f.label)));
 const {page,context}=await open('/mehsul/'+start.seoSlug.replace(/-almaq$/,''),{signed:true});
 await page.waitForFunction(()=>sessionStorage.getItem('mirpanel.account.present')==='1'&&window.MirpanelInventory?.canOpenOrder(currentProduct,currentPlanIdx)&&!document.getElementById('pp-order-btn').disabled);
 await page.evaluate(()=>window.addEventListener('close',event=>{if(event.late||!(event.target instanceof HTMLDialogElement))return;event.stopImmediatePropagation();const again=Object.assign(new Event('close'),{late:true}),dialog=event.target;setTimeout(()=>dialog.dispatchEvent(again),1500);},true));
 const terms=page.locator('dialog.cart-entry[open] .cart-entry-terms');
 for(let i=0;i<3;i++){await page.locator('#pp-order-btn').click();await terms.waitFor({timeout:8000});await page.locator('dialog.cart-entry[open] header button').click();}
 await page.locator('#pp-order-btn').click();await terms.waitFor({timeout:8000});
 await page.waitForTimeout(1700);assert.equal(await terms.isVisible(),true);assert.equal(await page.evaluate(()=>document.body.classList.contains('orderConfirmationActive')),true);
 await context.close();
});
test('SR-1.8: saved links of the retired route lead to the orders page',async()=>{
 const response=await fetch(site.origin+'/api/payments/shop/whatsapp?id=11111111-1111-4111-8111-111111111111',{redirect:'manual'});
 assert.equal(response.status,302);assert.equal(response.headers.get('Location'),'/profil?tab=sifarislerim');
 const {handleShop}=await import('../../mirpanel-admin/shop-http.mjs');let sent;
 await handleShop({req:{method:'GET',headers:{}},res:{writeHead:(status,headers)=>{sent=[status,headers.Location];},end(){}},url:new URL('https://x.test/api/payments/shop/whatsapp?id=1')});
 assert.deepEqual(sent,[302,'https://mirpanel.com/profil?tab=sifarislerim']);
});
