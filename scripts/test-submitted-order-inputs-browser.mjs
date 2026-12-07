import fs from 'node:fs';
import assert from 'node:assert/strict';
import {chromium,firefox,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const out='outputs/product-credentials';fs.mkdirSync(out,{recursive:true});
const mk=(id,status,names)=>({id,orderCode:id,product:names.join(' + '),status,paymentConfirmed:true,createdAt:'2026-12-07T00:00:00Z',amount:6.49,currency:'AZN',items:names.map(title=>({title,planName:'1 ay',quantity:1,unitCents:649})),deliveries:[]});
const orders=[mk('TEST-1','preparing',['Claude AI Pro','Netflix','Canva']),mk('TEST-2','renewal_waiting',['Netflix']),mk('TEST-3','completed',['Netflix']),...['Spotify','CapCut','Spotify','CapCut','Netflix'].map((name,i)=>({...mk('DEL-'+i,'completed',[name]),deliveries:[{id:'delivery-'+i,line:0,quantity:1}]}))];
const field=(label,value)=>({label,value,sensitive:false}),secret=(label,key,kind)=>({label,key,kind,sensitive:true,value:kind==='pin'?'0012':'synthetic-password'});
const lines={'TEST-1':[{index:0,fields:[field('E-poçt','demo@example.test'),field('WhatsApp','+994 00 000 00 42'),secret('Xidmət şifrəsi','password','password')]},{index:1,fields:[]},{index:2,fields:[field('E-poçt','canva@example.test')]}],
 'TEST-2':[{index:0,fields:[field('Otaq adı','Otaq 2'),secret('Otaq kodu','roomCode','pin')]}],'TEST-3':[{index:0,fields:[]}]};
for(const [name,engine] of [['Chrome',chromium],['WebKit',webkit]]){
 const b=await engine.launch({headless:true,...(name==='Chrome'?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{})});
 try{for(const width of [390,1440]){
  const p=await b.newPage({viewport:{width,height:960}}),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route('http://orders.test/**',r=>{const path=new URL(r.request().url()).pathname;
   if(['/browser-orders.js','/browser-orders.css'].includes(path))return r.fulfill({contentType:path.endsWith('js')?'text/javascript':'text/css',body:fs.readFileSync('.'+path)});
   if(path!=='/profil')return r.fulfill({status:404,body:''});
   return r.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/browser-orders.css"><body style="background:#101214;color:white;font-family:system-ui"><main class="account-panel"><h1>Sifarişlərim</h1><div id="browserOrders"></div></main><p id="browserOrdersError"></p><button id="browserOrdersMore" hidden></button><dialog id="browserReceipt"><button id="browserReceiptClose"></button><div id="browserReceiptContent"></div></dialog><script>window.mirpanelAccountMounting=true;</script><script src="/browser-orders.js"></script><script>const orders=${JSON.stringify(orders)},lines=${JSON.stringify(lines)};Object.defineProperty(navigator,'clipboard',{value:{write:async v=>window.testCopy=await (await v[0].getType('text/plain')).text(),writeText:async t=>window.testCopy=t}});mountBrowserOrders({profile:true,api:async(path)=>{if(path.startsWith('my-orders/codes/')){const i=Number(path.split('-').at(-1));return i<2?{text:'E-poçt: demo@example.test\\nŞifrə: Sınaq-köhnə'}:{text:'Sınaq təlimatı',email:'demo@example.test',password:'Sınaq-yeni',...(i===4?{netflixRoom:{name:'Sınaq otağı',code:'0012'}}:{})};}const parts=path.split('/'),u=new URL(path,'http://orders.test');if(u.searchParams.has('field')){const key=u.searchParams.get('field'),result=lines[parts[1]][0].fields.find(f=>f.key===key);return {accountId:'fixture',orderId:parts[1],lines:[{index:0,fields:[{...result,value:key==='roomCode'?'0012':'synthetic-password'}]}]};}return parts.at(-1)==='inputs'?{accountId:'fixture',orderId:parts[1],lines:lines[parts[1]]}:{accountId:'fixture',orders};}});</script>`});
  });
  await p.goto('http://orders.test/profil');const order=id=>p.locator('[data-order-code='+id+']');
  await order('TEST-1').locator('summary').click();
  const blocks=order('TEST-1').locator('[data-customer-inputs]:visible');await blocks.first().waitFor();
  assert.equal(await blocks.count(),2);assert(!(await blocks.first().innerText()).includes('••'));assert((await blocks.first().innerText()).includes('demo@example.test'));await blocks.first().getByText('synthetic-password',{exact:true}).waitFor();assert.equal(await blocks.first().getByRole('button',{name:/Şifrəni göstər/}).count(),0);assert((await blocks.last().innerText()).includes('canva@example.test'));
  assert.equal(await order('TEST-1').locator('[data-order-line="1"] [data-customer-inputs]:visible').count(),0);
  assert.equal(await order('TEST-1').locator('[data-customer-inputs] input').count(),0);
  assert.match(await order('TEST-1').locator('.browser-order-status').innerText(),/Hazırlanır/);
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(name==='Chrome')await p.screenshot({path:out+'/submitted-inputs-'+width+'.png'});
  await order('TEST-2').locator('summary').click();const renewal=order('TEST-2').locator('[data-customer-inputs]:visible');await renewal.waitFor();
  assert((await renewal.innerText()).includes('Otaq 2'));assert.equal(await renewal.getByRole('button',{name:'PIN-i göstər'}).count(),0);await renewal.getByText('0012',{exact:true}).waitFor();if(name==='Chrome')await p.screenshot({path:out+'/shown-pin-'+width+'.png'});assert.equal(await order('TEST-2').locator('.browser-order-status').innerText(),'Yenilənəcək');
  await order('TEST-3').locator('summary').click();assert.equal(await order('TEST-3').locator('[data-customer-inputs]:visible').count(),0);for(let i=0;i<5;i++){
   const card=order('DEL-'+i);await card.locator('summary').click();
   const box=card.locator('[data-delivery]');
   await box.getByText(i<2?/Sınaq-köhnə/:/Sınaq-yeni/).waitFor();
   assert.equal(await box.getByRole('button',{name:/Şifrəni göstər|PIN-i göstər/}).count(),0);
   if(i===4){await box.getByText('0012',{exact:true}).waitFor();await box.getByRole('button',{name:'PIN-i kopyala'}).click();await p.waitForFunction(()=>window.testCopy==='0012');}
   else if(i>=2){await box.getByRole('button',{name:'Şifrə kopyala'}).click();await p.waitForFunction(()=>window.testCopy==='Sınaq-yeni');}
   if(name==='Chrome'&&(i===2||i===3||i===4))await card.screenshot({path:out+'/delivery-'+i+'-'+width+'.png'});
   await card.locator('summary').click();await p.waitForFunction(id=>!document.querySelector('[data-order-code="'+id+'"] [data-delivery] strong'), 'DEL-'+i);
  }assert.deepEqual(errors,[]);
  console.log(name+' '+width+' PASS normal, mixed, renewal, empty, direct display and layout');await p.close();
 }}finally{await b.close();}
}
