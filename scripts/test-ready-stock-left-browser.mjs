import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
const {chromium}=await import(process.env.MIRPANEL_PLAYWRIGHT||'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs');
const shots=process.env.MIRPANEL_STOCK_SHOTS||'outputs/ready-stock-left-shots';
await fs.mkdir(shots,{recursive:true});
const server=http.createServer(async(req,res)=>{
 const file=new URL(req.url,'http://localhost').pathname;
 if(file==='/community-assets/visible-poll.js'){res.setHeader('content-type','text/javascript');return res.end(await fs.readFile('mirpanel-admin/community/public/visible-poll.js'));}
 if(file==='/'){res.setHeader('content-type','text/html; charset=utf-8');return res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/admin.css"><link rel="stylesheet" href="/ready-stock-admin.css"><style>main{max-width:1220px;margin:auto;padding:12px}</style><main><div id="stock"></div></main><script src="/team-i18n.js"></script><script type="module">import {mountReadyStock} from '/ready-stock-admin.js';mountReadyStock(document.querySelector('#stock'),async(url,options)=>{const response=await fetch(url,options);const value=await response.json();if(!response.ok)throw Object.assign(Error(value.error),{status:response.status});return value;});</script>`);}
 if(!/^\/[a-z\d-]+\.(js|css)$/.test(file)){res.writeHead(404);return res.end();}
 try{const data=await fs.readFile('mirpanel-admin/public'+file);res.setHeader('content-type',file.endsWith('.css')?'text/css':'text/javascript');res.end(data);}catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const email='numune@example.com',password='Test-Pass-123';
const product=(id,title)=>({id,title,image:'/synthetic-stock-logo.svg',message:'Sınaq təlimatı',readyTotal:0,version:1,plans:[{index:0,title:'1 aylıq',signature:id+'-1',ready:0,sales:20,waiting:0,autoWallet:false,allowWaiting:id==='netflix',readyManaged:true}]});
const old=['Hazır hesab bitdikdə də sifariş qəbul et','Təhvil seçimini saxla','ödənilmiş sifariş təhvil gözləyir','Seçilmiş paketə aiddir. Mövcud satış limitini','Satış stoku məhsul üzrə ortaqdır','Mövcud hesabı aç'];
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.MIRPANEL_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 for(const [role,width] of [['owner',1366],['owner',390],['seller',1366],['seller',390],['staff',390]]){
  const page=await browser.newPage({viewport:{width,height:960}});page.setDefaultTimeout(2500);
  if(role!=='owner')await page.addInitScript(teamRole=>{window.MirpanelTeam={role:teamRole,lang:'az'};},role);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const data={products:[product('prime','Prime Video'),product('netflix','Netflix Şəxsi')],accounts:[],netflixRooms:[],netflixSheetManual:[]};
  const prime=data.products[0];
  prime.readyTotal=6;prime.plans[0].ready=1;
  prime.plans.push({...prime.plans[0],index:1,title:'6 aylıq',signature:'prime-6',ready:5,sales:12});
  if(role!=='owner')data.products[1].plans[0].autoWallet=true;
  const writes=[];let fail=false,failStockWrite=false,blockRoom=false;
  await page.route('https://mirpanel.com/synthetic-stock-logo.svg',route=>route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36"><rect width="36" height="36" rx="8" fill="#242b35"/><circle cx="18" cy="18" r="8" fill="#ffd84d"/></svg>'}));
  await page.route('**/api/admin/payment-ready-stock**',async route=>{
   const req=route.request();
   if(req.method()==='GET')return route.fulfill({json:role==='seller'?{products:data.products}:data});
   const input=req.postDataJSON();writes.push(input);
   if(req.url().endsWith('/sales')){
    const item=data.products.find(x=>x.id===input.productId).plans.find(x=>x.index===input.index);
    assert.equal(input.planSignature,item.signature);assert.equal(input.expectedVersion,1);
    item.sales=input.available;
    return route.fulfill({json:{saved:true}});
   }
   if(input.readyDeliverySettings){
    assert.equal(role,'owner','A read-only role sent a settings request');
    if(fail){fail=false;return route.fulfill({status:503,json:{error:'Sınaq: ayar saxlanılmadı.'}});}
    data.products.find(p=>p.id===input.readyDeliverySettings.productId).plans[0].autoWallet=input.readyDeliverySettings.autoWallet;
    return route.fulfill({json:{saved:true}});
   }
   if(input.accountManage){
    const cmd=input.accountManage,record=data.accounts.find(x=>x.id===cmd.id);
    if(cmd.action==='open')return route.fulfill({json:{...record,password,message:'Sınaq təlimatı',editable:true}});
    assert.equal(cmd.action,'edit');record.revision++;
    return route.fulfill({json:{ok:true}});
   }
   if(input.netflixRoomCards){
    if(failStockWrite){failStockWrite=false;return route.fulfill({status:503,json:{error:'Synthetic network failure'}});}
    const blocked=blockRoom?input.netflixRoomCards.at(-1):null;
    const submitted=blocked?input.netflixRoomCards.slice(0,-1):input.netflixRoomCards;
    const rows=submitted.map(x=>({id:crypto.randomUUID(),groupId:'stock-group',accountEmail:x.email,name:x.name,sellable:true,planName:'1 aylıq',status:'ready'}));
    data.netflixRooms.push(...rows);const p=data.products[1];p.readyTotal=p.plans[0].ready=data.netflixRooms.length;
    return route.fulfill({json:{added:rows.length,netflixBatch:{roomIds:rows.map(x=>x.id)},blocked:blocked?[{email:blocked.email,roomKey:blocked.name,reason:'Otaq yoxlaması tələb olunur.'}]:[]}});
   }
   if(input.accounts){
    for(const x of input.accounts)data.accounts.push({id:crypto.randomUUID(),email:x.email,productId:'prime',planName:'1 aylıq',planIndex:0,planSignature:'prime-1',revision:0,editable:true,structured:true,status:'ready'});
    const p=data.products[0];p.readyTotal=p.plans[0].ready=data.accounts.length;
    return route.fulfill({json:{added:input.accounts.length}});
   }
   throw Error('Unexpected request');
  });
  await page.goto(origin);
  const productSelect=page.locator('[name=product]'),auto=page.getByRole('switch');
  const choose=async id=>{await productSelect.selectOption(id);await page.locator('[data-product-logo] img').waitFor();};
  await choose('prime');
  const tab=name=>page.locator('[data-hs-tab='+name+']').click();
  const selectedStock=page.locator('[data-product="prime"]');
  assert.equal(await selectedStock.locator('[data-product-ready]').innerText(),'6 hazır');
  assert.equal(await page.locator('[data-ready-badge]').innerText(),'1 hazır hesab var');
  assert.match(await selectedStock.locator('[data-product-total]').innerText(),/^Cəmi: 6 \(1 ay 1 · 6 ay 5\)$/);
  const plan=page.locator('select[name=plan][aria-label=Paket]');
  await plan.selectOption('1');
  assert.equal(await selectedStock.locator('[data-product-ready]').innerText(),'6 hazır');
  assert.equal(await page.locator('[data-ready-badge]').innerText(),'5 hazır hesab var');
  assert.equal(await page.locator('[data-ready]').innerText(),'5');
  assert.equal(await page.locator('[data-sales]').innerText(),'12');
  await plan.selectOption('0');
  console.log('T1 PASS '+role+' '+width);
  if(process.argv.includes('--package-counts')){
   await page.screenshot({path:path.join(shots,`package-counts-${role}-${width}.png`),fullPage:true});
   await page.close();
   continue;
  }
  for(const id of ['prime','netflix']){
   await choose(id);await tab('add');
   assert.equal(await page.locator('[data-hs-panel]').count(),4);
   assert.equal(await page.locator('[data-hs-panel]:visible').count(),1);
   assert.equal(await page.locator('.readyStockLeft').evaluate((n,labels)=>labels.some(s=>n.textContent.includes(s)),old),false);
   assert.equal(await page.locator('[data-messages] [name=pin]').count(),id==='netflix'?1:0);
   assert.equal(await page.locator('[data-messages] [name=name]').count(),id==='netflix'?1:0);
   await tab('settings');
   assert.equal(await auto.isDisabled(),role!=='owner');
   assert.equal(await page.getByText('Yalnız admin dəyişir',{exact:true}).isVisible(),role!=='owner');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.screenshot({path:path.join(shots,`${role}-${width}-${id}.png`),fullPage:true,mask:[page.locator('input,textarea,.readyStockRecordMain')]});
  }
  if(role==='owner'&&width===1366){
   await tab('sales');
   const writesBeforeSales=writes.length;
   await page.locator('[name=sales]').fill('12');
   await page.locator('[data-sales-change="1"]').click();
   assert.equal(await page.locator('[name=sales]').inputValue(),'13');
   assert.equal(writes.length,writesBeforeSales);
   await page.locator('[data-save-sales]').evaluate(button=>{button.click();button.click();});
   await page.getByText('Satış stoku saxlanıldı.',{exact:true}).waitFor();
   for(const [value,expected,badge] of [['',null,'Limitsiz satılır'],['0',0,'Satış dayandırılıb']]){
    await page.locator('[data-sale-value="'+value+'"]').click();
    await page.locator('[data-sales-badge]').getByText(badge,{exact:true}).waitFor();
    assert.equal(writes.at(-1).available,expected);
   }
   assert.deepEqual(writes.slice(writesBeforeSales).map(x=>x.available),[13,null,0]);
   assert.equal(await page.locator('.readyStockHSDone').count(),0);
   await tab('settings');
   fail=true;
   await auto.click();await page.locator('[data-delivery-progress][data-error=true]').waitFor();assert.equal(await auto.isChecked(),false);
   await auto.check();await page.getByText('✓ saxlandı',{exact:true}).waitFor();await page.reload();await choose('netflix');await tab('settings');assert.equal(await auto.isChecked(),true);
   assert.ok(writes.filter(x=>x.readyDeliverySettings).every(x=>x.readyDeliverySettings.allowWaiting===true));assert.ok(data.products[1].plans[0].allowWaiting);
   const submit=page.locator('[data-hs-panel=add] [type=submit]');
   const row=n=>page.locator('[data-messages]>div').nth(n);
   const paste=async text=>{if(!await page.locator('[data-netflix-paste]').evaluate(n=>n.open))await page.locator('[data-paste-toggle]').click();await page.locator('[name=netflixPaste]').fill(text);await page.getByRole('button',{name:'Cədvələ doldur',exact:true}).click();};
   await tab('add');await paste(`${email}, ${password}, 1, 0001\n${email}, ${password}, 2, 0002`);
   assert.equal(await row(1).locator('[name=pin]').inputValue(),'0002');
   await submit.click();await page.locator('.readyStockHSDone').waitFor();await page.keyboard.press('Escape');await tab('view');await page.getByRole('button',{name:'Hazır · 2',exact:true}).waitFor();
   const netflixWrite=writes.find(x=>x.netflixRoomCards);assert.deepEqual(Object.keys(netflixWrite),['netflixRoomCards']);
   assert.deepEqual(netflixWrite.netflixRoomCards.map(({requestId,...row})=>{assert.match(requestId,/^[\da-f-]{36}$/);return row;}),[{email,password,name:'1',pin:'0001'},{email,password,name:'2',pin:'0002'}]);
   await choose('prime');await tab('add');await paste(`${email}, ${password}\n${email}, ${password}`);
   assert.equal(await row(1).locator('[name=email]').inputValue(),email);assert.equal(await row(1).locator('[name=password]').inputValue(),password);
   await submit.click();await page.locator('.readyStockHSDone').waitFor();await page.keyboard.press('Escape');await tab('view');await page.getByRole('button',{name:'Hazır · 2',exact:true}).waitFor();
   const {requestId,...primeWrite}=writes.find(x=>x.accounts);assert.match(requestId,/^[\da-f-]{36}$/);
   assert.deepEqual(primeWrite,{productId:'prime',index:0,planSignature:'prime-1',accounts:[{email,password},{email,password}]});
   await page.getByRole('button',{name:'Dəyiş',exact:true}).first().click();
   const dialog=page.locator('.readyAccountDialog');await dialog.waitFor();
   await dialog.locator('[name=accountPlan]').selectOption('0');await dialog.locator('[name=message]').fill('Sınaq təlimatı · yeniləndi');
   await dialog.getByRole('button',{name:'Yadda saxla'}).click();await dialog.waitFor({state:'hidden'});
   assert.equal(writes.at(-1).accountManage.action,'edit');assert.equal(writes.at(-1).accountManage.message,'Sınaq təlimatı · yeniləndi');
   await choose('netflix');await tab('add');
   blockRoom=true;failStockWrite=true;
   await paste(`${email}, ${password}, 3, 0003\n${email}, ${password}, 4, 0004`);
   await submit.click();await page.locator('[data-submit-status][data-error=true]').waitFor();
   assert.equal(await page.locator('.readyStockHSDone').count(),0);
   const firstTry=writes.at(-1);
   assert.equal(await row(1).locator('[name=pin]').inputValue(),'0004');
   await submit.click();
   const confirmation=page.locator('.readyStockHSDone');
   await confirmation.waitFor();assert.equal(await confirmation.locator('span').innerText(),'1 hesab · Netflix Şəxsi, 1 aylıq');
   assert.deepEqual(writes.at(-1),firstTry);
   await page.keyboard.press('Escape');
   await row(0).getByText('Otaq yoxlaması tələb olunur.').waitFor();
   assert.equal(await row(0).locator('[name=pin]').inputValue(),'0004');
   assert.equal(await page.locator('[data-messages]>div').count(),1);
   console.log('T2–T5 PASS: settings rollback and persisted value, unchanged allowWaiting, matching payloads, paste and edit');
  }
  if(role!=='owner'){
   const unexpected=page.waitForRequest(r=>r.method()==='POST'&&r.url().includes('/api/admin/payment-ready-stock'),{timeout:300}).catch(e=>{if(e.name!=='TimeoutError')throw e;return null;});
   await tab('settings');await auto.click({force:true});
   await auto.dispatchEvent('change');
   assert.equal(await auto.isChecked(),true);
   assert.equal(await unexpected,null);
   assert.deepEqual(writes,[]);
   console.log(`${role}: settings read-only, no requests`);
  }
  assert.deepEqual(errors,[]);await page.close();console.log(`T1 PASS: ${role}, ${width}px, Prime/Netflix`);
 }
}finally{await browser?.close();await new Promise(r=>server.close(r));}
