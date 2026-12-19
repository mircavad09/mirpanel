import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const pw=process.env.MIRPANEL_PLAYWRIGHT;
const {chromium}=await import(pw?(pw.startsWith('file:')?pw:pathToFileURL(pw).href):'playwright');
const dir='mirpanel-admin/public/';
const assets=['admin.css','admin-mobile-v2.css','admin-mobile-v2.js','admin-wallet-users.css','admin-wallet-users.js','admin-staff-support.js','admin-user-controls.js'];
const baseRef=process.env.MIRPANEL_MOBILE_BASELINE;
const baseline=baseRef?new Map(assets.map(name=>[name,execFileSync('git',['-c','safe.directory='+process.cwd().replaceAll('\\','/'),'show',baseRef+':'+dir+name])])):null;
const card=(state)=>`<article class="paymentOrderAdminCard" data-payment-order-id="${state}"><div class="paymentOrderCardHeader"><strong class="paymentOrderCardNumber">№ 12345</strong><button class="btn compact" data-copy-order-id>Kopyala</button><button class="paymentOrderCardToggle" aria-expanded="true"><span class="paymentOrderCardMeta"><span class="statusPill status-${state}">${{preparing:'Hazırlanır',completed:'Tamamlanıb',cancelled:'Ləğv edildi'}[state]}</span><time>19.12 · 13:30</time></span><span class="paymentOrderCardPreview">Netflix</span><b class="paymentOrderCardPreview">5,49 ₼</b><span class="paymentOrderCardArrow">⌄</span></button></div><div class="paymentOrderCardDetails"><p class="paymentFieldHelp">MirPanel-də ödəniş təsdiqi · 19.12.2026</p>${state==='cancelled'?'<dl class="paymentCancellationArchive"><div><dt>Səbəb / xəta kodu</dt><dd>fulfillment_cancelled</dd></div><div><dt>Ləğv tarixi</dt><dd>19.12.2026</dd></div></dl>':''}<dl><div><dt><span>Məhsul</span><div class="paymentOrderArtwork"><figure class="paymentOrderArtworkUnit"><div class="paymentOrderArtworkFrame">N</div></figure></div></dt><dd><ul><li><strong class="paymentOrderProductName">Netflix Şəxsi</strong><span class="paymentOrderPackage">1 ay · 1 ədəd</span>${state!=='cancelled'?'<div class="paymentOrderLineFields"><button class="btn compact paymentOrderFieldsCopy">⧉</button><div class="paymentOrderFieldValues"><div><strong>E-poçt</strong>: <span>numune@example.com</span></div><div><strong>Şifrə</strong>: <span>Test-Pass-123</span></div></div></div>':''}</li></ul></dd></div><div><dt>Ödəniş üsulu</dt><dd>Birbank</dd></div><div><dt>Müştəri</dt><dd>Test Müştəri · #100</dd></div></dl><section class="paymentOrderFinance"><dl class="paymentOrderMoney">${[['sale','Ödənilən məbləğ','5,49 ₼'],['cost','Alış mayası','3,84 ₼'],['fee','Komissiya','0,00 ₼'],['gain','Xalis qazanc','1,65 ₼']].map(([key,name,val])=>`<div class="orderMoney-${key}"><dt>${name}</dt><dd>${val}</dd></div>`).join('')}</dl><div class="paymentOrderActions"><button class="btn paymentOrderCostButton" data-order-procurement-cost>Mayanı düzəlt</button>${state==='preparing'?'<button class="btn" data-order-problem>Problem bildir</button><div class="paymentFulfillmentActions"><button class="btn primary" data-order-delivery>Təhvil et</button><button class="btn danger" data-cancel-fulfillment>Ləğv et</button></div>':state==='completed'?'<button class="btn" data-order-status-share>Status üçün paylaş</button><button class="btn danger" data-completed-refund>Ləğv et</button>':''}</div></section></div></article>`;
const pageHtml='<!doctype html><meta name="viewport" content="width=device-width"><meta charset="utf-8">'+assets.filter(a=>a.endsWith('.css')).map(a=>`<link rel="stylesheet" href="/${a}">`).join('')+`<main class="workspace"><div id="paymentOrdersList" class="paymentOrdersAdminList">${['preparing','completed','cancelled'].map(card).join('')}</div><section class="wallet-users"><nav class="wu-tabs">${['Balans','Xüsusi qiymətlər','Statistika','Referallar','Digər','Sifarişlər'].map(x=>`<button class="btn">${x}</button>`).join('')}</nav></section></main><script defer src="/admin-mobile-v2.js"></script>`;
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://local').pathname,isBaseline=path.startsWith('/baseline/');
 const name=path.slice(isBaseline?10:1);
 if(name==='admin-user-orders.js'){res.setHeader('Content-Type','text/javascript');return res.end('export function renderUserOrders(){}');}
 if(name==='profile'){
  res.setHeader('Content-Type','text/html; charset=utf-8');
  return res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/admin.css"><link rel="stylesheet" href="/admin-mobile-v2.css"><main id="profile" class="workspace"></main><script defer src="/admin-mobile-v2.js"></script><script type="module">
   import {mountUsers} from '/admin-wallet-users.js';
   const user={id:'sample',name:'Sınaq istifadəçisi',memberNumber:100,balanceCents:400,orderCount:2};
   window.polls=[];window.reads=0;
   const interval=window.setInterval;window.setInterval=(fn,delay)=>{window.polls.push({fn,delay});return interval(fn,delay);};
   mountUsers({root:document.querySelector('main'),alive:()=>true,call:async path=>{
    if(path.startsWith('/users?'))return {users:[user],total:1};
    if(path==='/users/sample'){window.reads++;return {user,totalCents:549,orders:[]};}
    if(path.startsWith('/wallet?'))return {cents:400,items:[],total:0};
    if(path.startsWith('/user-statistics?'))return {period:new URLSearchParams(path.split('?')[1]).get('period'),items:[]};
    if(path.startsWith('/user-controls?'))return {seller:true,rule:'Sınaq',plans:[
     {productId:'a',product:'Məhsul A',planKey:'a1',plan:'1 ay',standard:549,special:null},
     {productId:'b',product:'Məhsul B',planKey:'b1',plan:'1 ay',standard:549,special:500},
     {productId:'b',product:'Məhsul B',planKey:'b2',plan:'2 ay',standard:999,special:null}]};
    return {enabled:false};
   }});</script>`);
 }
 if(!name){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(isBaseline?pageHtml.replace(/(href|src)="\//g,'$1="/baseline/'):pageHtml);}
 if(!assets.includes(name)){res.writeHead(404);return res.end();}
 res.setHeader('Content-Type',name.endsWith('.css')?'text/css':'text/javascript');
 res.end(isBaseline?baseline.get(name):await readFile(dir+name));
});
test('mobile order heights and single-row profile tabs',{timeout:105000},async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch(process.env.MIRPANEL_CHROME?{executablePath:process.env.MIRPANEL_CHROME}:process.platform==='win32'?{channel:'chrome'}:{});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const url='http://127.0.0.1:'+server.address().port;
  await page.goto(url);
  const out=process.env.MIRPANEL_MOBILE_ARTIFACTS;if(out)await mkdir(out,{recursive:true});
  async function compareShot(beforePage,afterPage,name){
   const [before,after]=await Promise.all([beforePage.screenshot({fullPage:true,animations:'disabled'}),afterPage.screenshot({fullPage:true,animations:'disabled'})]);
   const pair=await afterPage.evaluate(async ([left,right])=>{
    const images=await Promise.all([left,right].map(async src=>{const image=new Image();image.src='data:image/png;base64,'+src;await image.decode();return image;}));
    const canvas=document.createElement('canvas');canvas.width=images[0].width+images[1].width;canvas.height=Math.max(...images.map(i=>i.height));
    const context=canvas.getContext('2d');context.drawImage(images[0],0,0);context.drawImage(images[1],images[0].width,0);
    return canvas.toDataURL().split(',')[1];
   },[before.toString('base64'),after.toString('base64')]);
   await writeFile(join(out,name),Buffer.from(pair,'base64'));
  }
  if(baseline){
   const other=await browser.newPage({viewport:{width:390,height:844}});
   try{
    await other.goto(url+'/baseline/');
    for(const n of await other.locator('[data-payment-order-id]').all()){
     console.log('BASELINE_ORDER_HEIGHT',await n.getAttribute('data-payment-order-id'),Math.round((await n.boundingBox()).height));
    }
    if(out)await compareShot(other,page,'orders-before-after-390.png');
    await Promise.all([page.setViewportSize({width:1280,height:844}),other.setViewportSize({width:1280,height:844})]);
    await page.goto(url);
    const [before,after]=await Promise.all([other.screenshot({animations:'disabled'}),page.screenshot({animations:'disabled'})]);
    assert.equal(Buffer.compare(before,after),0,'1280px order/profile fixture must be pixel-identical');
    console.log('DESKTOP_ORDER_FIXTURE_PIXEL_DIFF 0');
   }finally{await other.close();}
  }
  for(const width of [360,390,414]){
   await page.setViewportSize({width,height:844});await page.waitForTimeout(150);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   for(const [state,limit] of [['preparing',240],['completed',210],['cancelled',160]]){
    const box=await page.locator('[data-payment-order-id="'+state+'"]').boundingBox();
    console.log('ORDER_HEIGHT',width,state,Math.round(box.height));
    assert(box.height<=limit,state+' '+width+': '+box.height+' > '+limit);
    const card=page.locator('[data-payment-order-id="'+state+'"]');
    assert(await card.getByText('Netflix Şəxsi',{exact:true}).isVisible());
    assert.equal(await card.locator('.paymentOrderFieldValues').isVisible(),state!=='cancelled');
    assert.equal(await card.locator('.mpOrderMenu>summary').count(),1);
    assert.equal(await card.locator('.mpOrderExtra').isVisible(),false);
   }
   const basics=await page.locator('[data-payment-order-id=preparing]').evaluate(card=>{
    const box=selector=>card.querySelector(selector).getBoundingClientRect();
    return {problem:box('[data-order-problem]').y,deliver:box('[data-order-delivery]').y,
     copy:box('[data-copy-order-id]').width,details:!!card.querySelector('.mpOrderMenu:not([open]) .mpOrderExtra:not([open])'),
     chips:[...card.querySelectorAll('.paymentOrderMoney>div')].map(n=>n.getBoundingClientRect().y)};
   });
   assert.equal(basics.problem,basics.deliver);assert.equal(basics.copy,32);
   assert(basics.details);assert.equal(new Set(basics.chips).size,1);
   assert(!await page.getByText('fulfillment_cancelled',{exact:true}).isVisible());
   const ys=await page.locator('.wu-tabs button').evaluateAll(ns=>ns.map(n=>Math.round(n.getBoundingClientRect().y)));
   assert.equal(new Set(ys).size,1);
   if(out&&width===390)await page.screenshot({path:join(out,'compact-orders-390.png'),fullPage:true});
  }
  assert.deepEqual(errors,[]);
  // Dialog forms live outside the replaceable list. Verify the same
  // production guard blocks all three background refreshes for each.
  for(const label of ['Problem bildir','Əvəzləmə','Stokdan','Balansı idarə et','Tənzimləmələr','AI bilik bazası']){
   const result=await page.evaluate(label=>{
    const host=document.createElement('div'),dialog=document.createElement('dialog'),form=document.createElement('form'),input=document.createElement('input');
    form.dataset.adminPreserve='';form.setAttribute('aria-label',label);input.value='Sintetik qaralama';form.append(input);dialog.append(form);host.append(dialog);document.body.append(host);
    dialog.showModal();input.dispatchEvent(new Event('input',{bubbles:true}));input.blur();
    let commits=0;
    const refresh=()=>{if(!window.MirpanelAdminEditorActive(host)){commits++;host.replaceChildren();}};
    for(let i=0;i<3;i++)refresh();
    const same=input.isConnected&&input.value==='Sintetik qaralama',activeCommits=commits;
    form.reset();dialog.close();refresh();host.remove();
    return {same,activeCommits,closedCommits:commits};
   },label);
   assert.deepEqual(result,{same:true,activeCommits:0,closedCommits:1},label);
  }
  await page.goto('http://127.0.0.1:'+server.address().port+'/profile');
  await page.getByRole('button',{name:/Sınaq istifadəçisi/}).first().click();
  await page.getByRole('button',{name:'Xüsusi qiymətlər',exact:true}).click();
  const product=page.getByRole('combobox',{name:'Məhsul',exact:true}),plan=page.getByRole('combobox',{name:'Paket',exact:true});
  const amount=page.getByRole('textbox',{name:'İstifadəçinin qiyməti (₼)',exact:true});
  await product.selectOption('b');await plan.selectOption('b2');await amount.fill('8.75');await amount.blur();
  const original=await product.elementHandle();
  for(let i=0;i<3;i++){
   await page.evaluate(()=>window.polls.find(x=>x.delay===600000).fn());
   await page.waitForFunction(n=>window.reads>=n,i+2);
   assert.equal(await product.inputValue(),'b');assert.equal(await plan.inputValue(),'b2');assert.equal(await amount.inputValue(),'8.75');
   assert(await original.evaluate(n=>n.isConnected));
  }
  assert.deepEqual(errors,[]);
  if(baseline&&out){
   const other=await browser.newPage({viewport:{width:390,height:844}});
   try{
    await other.route('**/*',route=>{
     const name=new URL(route.request().url()).pathname.slice(1);
     return baseline.has(name)?route.fulfill({body:baseline.get(name),contentType:name.endsWith('.css')?'text/css':'text/javascript'}):route.continue();
    });
    await page.setViewportSize({width:390,height:844});
    for(const p of [other,page]){
     await p.goto(url+'/profile');
     await p.getByRole('button',{name:/Sınaq istifadəçisi/}).first().click();
     await p.getByRole('button',{name:'Balansı idarə et',exact:true}).waitFor();
    }
    await compareShot(other,page,'profile-before-after-390.png');
    for(const p of [other,page]){
     await p.getByRole('button',{name:'Statistika',exact:true}).click();
     await p.locator('.uc-grid').first().waitFor();
    }
    await compareShot(other,page,'statistics-before-after-390.png');
   }finally{await other.close();}
  }
 }finally{await browser.close();await new Promise(r=>server.close(r));}
});
