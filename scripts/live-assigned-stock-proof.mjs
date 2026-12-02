import fs from 'node:fs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {existingAdminCredentials} from './support-authorized-access.mjs';
const host='https://mirpanel-frankfurt.onrender.com',out='../../outputs/assigned-stock-20261202';fs.mkdirSync(out,{recursive:true});
const baseline=process.argv.includes('--baseline'),proof={at:new Date().toISOString(),readOnlyBusiness:true,swapWrites:0,credentialWrites:0,screens:[]};
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}),ctx=await browser.newContext({baseURL:host});
try{
 assert.equal((await ctx.request.post('/api/login',{data:await existingAdminCredentials()})).status(),200);
 const session=await(await ctx.request.get('/api/session')).json();
 const response=await ctx.request.get('/api/admin/payment-ready-stock');assert.equal(response.status(),200);
 const data=await response.json();proof.stockCounts={rooms:data.netflixRooms.length,accounts:data.accounts.length,assignedRooms:data.netflixRooms.filter(r=>r.deliveryId||r.legacyAssignmentId).length};
 const room=data.netflixRooms.find(r=>r.active&&r.deliveryId&&r.customer?.id);assert(room,'An existing active order room is required for readonly proof');
 const fingerprint=createHash('sha256').update(JSON.stringify([room.id,room.deliveryId,room.customer.id,room.paidUntil])).digest('hex');
 if(baseline){fs.writeFileSync(out+'/baseline.json',JSON.stringify({...proof,fingerprint}));console.log(JSON.stringify(proof));}
 else{
  const expected=execFileSync('git',['-c','safe.directory='+process.cwd().replaceAll('\\','/'),'rev-parse','HEAD'],{encoding:'utf8'}).trim();const health=await(await ctx.request.get('/__deployment/health')).json();assert.equal(health.commit,expected);assert(health.ready);proof.commit=expected;
  const headers={'x-csrf-token':session.csrfToken},read=async action=>{const r=await ctx.request.post('/api/admin/payment-ready-stock',{headers,data:{assignedStock:{kind:'room',id:room.id,action}}});assert.equal(r.status(),200);return r.json();};
  const current=await read('open');proof.prefilled=!!current.name&&!!current.pin&&!!current.password;assert(proof.prefilled);const targets=await read('targets');proof.eligibleTargetCount=targets.targets.filter(r=>r.compatible).length;
  const guest=await browser.newContext();proof.anonymousHttp=(await guest.request.post(host+'/api/admin/payment-ready-stock',{data:{assignedStock:{kind:'room',id:room.id,action:'open'}}})).status();assert.equal(proof.anonymousHttp,401);await guest.close();
  const grantResponse=await ctx.request.post('/api/admin/community/customer-view',{headers,data:{userId:room.customer.id}});assert.equal(grantResponse.status(),200);const grant=await grantResponse.json();
  const proxy=grant.url.replace('/admin/','/api/admin/');const customer=await ctx.request.get(proxy+'?'+new URLSearchParams({path:'/api/payments/my-orders/codes/'+room.deliveryId}));assert.equal(customer.status(),200);const value=await customer.json();assert.equal(value.netflixRoom.name,current.name);assert.equal(value.netflixRoom.code,current.pin);assert.equal(value.password,current.password);proof.customerCurrentMatchesAdmin=true;
  for(const width of [390,1440]){
   const page=await ctx.newPage();await page.setViewportSize({width,height:1000});
   await page.route('**/*',route=>{const req=route.request();if(['GET','HEAD','OPTIONS'].includes(req.method()))return route.continue();const path=new URL(req.url()).pathname;const body=path==='/api/admin/payment-ready-stock'?req.postDataJSON():null;if(body?.assignedStock&&['open','targets'].includes(body.assignedStock.action))return route.continue();return route.abort();});
   await page.goto('/admin.html#readyStock',{waitUntil:'domcontentloaded'});await page.locator('#readyStockHost [name=product]').waitFor({timeout:60000});await page.locator('#readyStockHost [name=product]').selectOption('netflix');
   await page.locator('.readyStockArchive > summary').click();
   // Select the exact already-assigned stock unit, without modifying it.
   let record=page.locator('[data-stock-record="room:'+room.id+'"]');
   if(!await record.count()){
    // Narrow locally through the authorized stock search endpoint.
    await page.unroute('**/*');
    await page.route('**/*',route=>{const q=route.request(),p=new URL(q.url()).pathname;if(['GET','HEAD','OPTIONS'].includes(q.method()))return route.continue();if(p==='/api/admin/payment-ready-stock/search')return route.continue();if(p==='/api/admin/payment-ready-stock'&&['open','targets'].includes(q.postDataJSON()?.assignedStock?.action))return route.continue();return route.abort();});
    await page.locator('.readyStockBrowser input[type=search]').fill(room.orderCode);
    record=page.locator('[data-stock-record="room:'+room.id+'"]');
   }
   await record.waitFor();await record.getByText('İdarə et',{exact:true}).click();await record.getByRole('button',{name:'Məlumatları düzəlt',exact:true}).click();let dialog=page.locator('.readyAssignedDialog[open]');await dialog.locator('[name=pin]').waitFor();
   assert.equal(await dialog.locator('[name=pin]').inputValue(),current.pin);assert.equal(await dialog.locator('[name=password]').inputValue(),current.password);
   const file=out+'/live-admin-edit-masked-'+width+'.png';await dialog.screenshot({path:file,mask:[dialog.locator('input,textarea')]});proof.screens.push(file);await dialog.getByRole('button',{name:'Bağla',exact:true}).click();
   await record.getByRole('button',{name:'Otağı / hesabı dəyiş',exact:true}).click();dialog=page.locator('.readyAssignedDialog[open]');await dialog.locator('[name=targetId]').waitFor();const swap=out+'/live-admin-swap-masked-'+width+'.png';await dialog.screenshot({path:swap,mask:[dialog.locator('select,input')]});proof.screens.push(swap);await page.keyboard.press('Escape');
   await page.goto(grant.url+'?tab=orders&order='+encodeURIComponent(room.orderCode),{waitUntil:'domcontentloaded'});const card=page.locator('[data-order-id]').filter({hasText:'№ '+room.orderCode}).first();await card.waitFor({timeout:60000});if(!await card.evaluate(n=>n.open))await card.locator('summary').click();
   await card.getByText('Otaq adı',{exact:true}).waitFor();const customerFile=out+'/live-customer-masked-'+width+'.png';
   // Mask the complete credential area before pixels are written to disk.
   await card.locator('.browser-order-instructions').evaluateAll(nodes=>{for(const n of nodes){for(const x of n.querySelectorAll('strong,pre,input')){if(x instanceof HTMLInputElement)x.value='••••••';else x.textContent='••••••';}}});
   await card.screenshot({path:customerFile,mask:[card.locator('.browser-delivery-credentials strong,.browser-order-delivery pre')]});proof.screens.push(customerFile);await page.close();
  }
  const after=await(await ctx.request.get('/api/admin/payment-ready-stock')).json();const same=after.netflixRooms.find(r=>r.id===room.id);assert.equal(createHash('sha256').update(JSON.stringify([same.id,same.deliveryId,same.customer.id,same.paidUntil])).digest('hex'),fingerprint);proof.assignmentAndPeriodUnchanged=true;
  fs.writeFileSync(out+'/live-proof.json',JSON.stringify(proof,null,2));console.log(JSON.stringify(proof));
 }
}finally{await ctx.request.post('/api/logout',{data:{}}).catch(()=>{});await browser.close();}
