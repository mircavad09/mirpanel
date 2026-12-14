import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {shopFixture} from './shop-test-fixture.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {signature} from '../mirpanel-admin/employee-security.mjs';
import {readyStockView,saveReadyStock} from '../mirpanel-admin/community/ready-stock.mjs';
import {ensureReadyStockManagement} from '../mirpanel-admin/community/ready-stock-management.mjs';
import {saveProductMessage} from '../mirpanel-admin/community/ready-stock-product-messages.mjs';
import {filterStaffStock,filterStock,teamRule} from '../mirpanel-admin/team/team-access.mjs';

process.env.MIRPANEL_CART_V2_TEST='1';
const endpoint='/api/admin/payment-ready-stock',email='numune@example.com';
const password=process.env.MIRPANEL_FIXTURE_PASSWORD,pin=process.env.MIRPANEL_FIXTURE_PIN;
assert(password&&/^\d{4}$/.test(pin||''),'Isolated fixture credentials are required');
const secret=crypto.randomBytes(32).toString('base64');
const security=createPaymentSecurity({encryptionKey:secret,tokenSecret:secret});
const fixture=await shopFixture(),{pool,db,catalog,id}=fixture;
const out='outputs/ready-stock-compact';
const errors=[];
let browser;
try{
 for(const file of ['ready-stock-migration.sql','ready-stock-product-messages-migration.sql','netflix-room-stock.sql','netflix-room-restock.sql','netflix-room-sheets.sql','subscriptions-migration.sql','netflix-room-renewal.sql','netflix-room-legacy.sql'])
  await db.exec(db.read('mirpanel-admin/community/'+file));
 await db.exec(db.read('supabase/migrations/202611090902_product_sale_overrides.sql'));
 for(const file of ['netflix-room-sale.sql','ready-stock-sales.sql','netflix-room-form.sql'])await db.exec(db.read('mirpanel-admin/community/'+file));
 await ensureReadyStockManagement(pool);
 catalog.products[0].title='Prime Video';
 catalog.products[1].title='Spotify Premium';
 catalog.products.push({id:'netflix',title:'Netflix Şəxsi',stockEnabled:true,plans:[{label:'1 ay',months:1,price:5}]});
 const save=body=>saveReadyStock(pool,security,secret,catalog,'synthetic-admin',body);
 const ordinary={productId:'ordinary',index:0,planSignature:signature(catalog.products[0].plans[0])};
 await saveProductMessage(pool,security,catalog,{productId:'ordinary',message:'Sınaq təlimatı'});
 await save({...ordinary,requestId:id(),accounts:[{email,password}]});
 await save({netflixRoomCards:[{requestId:id(),email,password,name:'Sınaq otağı',pin}]});
 const inventory=catalog.products.map(product=>({productId:product.id,plans:[{planKey:'0',available:5}],version:1}));
 const read=()=>readyStockView(pool,catalog,inventory,security);
 const snapshot=await read();
 assert.equal(snapshot.accounts.length,1);
 assert.equal(snapshot.netflixRooms.filter(x=>x.sellable).length,1);
 for(const [name,role,grants] of [['owner','owner',null],['staff','staff',null],['hammad','seller',['ordinary','netflix']],['sultan','seller',['finite','netflix']]]){
  if(role!=='owner')assert(teamRule(role,'GET',endpoint,{},grants).allow);
  const response=role==='owner'?snapshot:role==='staff'?filterStaffStock(snapshot):filterStock(snapshot,grants);
  if(role==='seller'){
   assert(response.products.every(row=>grants.includes(row.id)));
   assert(response.accounts.every(row=>grants.includes(row.productId)));
   assert(!('netflixRooms' in filterStock(snapshot,['finite'])));
  }
  const serialized=JSON.stringify(response);
  assert(!serialized.includes(password)&&!serialized.includes('"pin"'),'List contains a credential');
 }
 console.log('T5 PASS: seller scope and listing fields');
 await fs.mkdir(out,{recursive:true});
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 for(const [name,role,grants,productId] of [
  ['owner','owner',null,'ordinary'],['staff','staff',null,'ordinary'],['hammad','seller',['ordinary','netflix'],'ordinary'],['sultan','seller',['finite','netflix'],'finite']
 ]){
  const page=await browser.newPage({viewport:{width:375,height:920}});
  page.setDefaultTimeout(4000);
  page.on('pageerror',error=>errors.push(error.name));
  const writes=[];let failRead=name==='owner';
  await page.route('https://stock.test/**',async route=>{
   const request=route.request(),path=new URL(request.url()).pathname;
   if(path===endpoint){
    if(request.method()==='POST'){
     writes.push(request.postDataJSON());
     return route.fulfill({json:{added:1}});
    }
    if(failRead){failRead=false;return route.fulfill({status:503,json:{error:'The action failed.'}});}
    const data=await read();
    return route.fulfill({json:role==='owner'?data:role==='staff'?filterStaffStock(data):filterStock(data,grants)});
   }
   if(/^\/[\w-]+\.(js|css)$/.test(path)){
    const body=await fs.readFile('mirpanel-admin/public'+path,'utf8');
    return route.fulfill({body,contentType:path.endsWith('.js')?'text/javascript':'text/css'});
   }
   return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/admin.css"><link rel="stylesheet" href="/ready-stock-admin.css"><body style="background:#101214;color:#fff;padding:8px"><main id="stock"></main>
    <script>window.MirpanelTeam=${role==='owner'?'null':JSON.stringify({role})};if(window.MirpanelTeam)localStorage.setItem('mirpanel.team.lang','en');</script><script src="/team-i18n.js"></script>
    <script type="module">import {mountReadyStock} from '/ready-stock-admin.js';mountReadyStock(document.querySelector('#stock'),async(path,opts)=>{const r=await fetch(path,opts);const data=await r.json();if(!r.ok)throw Error(data.error);return data;});</script>`});
  });
  await page.goto('https://stock.test/');
  if(name==='owner'){
   await page.getByText('⚠ Stok siyahısı yüklənmədi. Son saxlanmış məlumat təhlükəsizdir.').waitFor();
   assert.equal(await page.getByText('The action failed.',{exact:true}).count(),0);
   await page.getByRole('button',{name:'↻ Yenidən yüklə'}).click();
  }
  const product=page.locator('select[name=product]');
  await page.waitForFunction(()=>document.querySelector('[name=product]').options.length>0);
  await product.selectOption(productId);
  const check=async(expected,file)=>{
   const tab=page.locator('[data-stock-tab=ready]');
   await tab.waitFor();
   assert.equal(await page.locator('[data-ready]').innerText(),String(expected));
   assert.match(await tab.innerText(),new RegExp(' · '+expected+'$'));
   assert.equal(await page.locator('[data-stock-record]:visible').count(),expected);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' stock layout overflows');
   assert.equal(await page.locator('[data-messages] input[name=password]').inputValue(),'');
   assert.equal(await page.locator('.readyStockMessage').getAttribute('open'),null);
   await page.locator('.readyStockLeft').screenshot({path:`${out}/${name}-${file}-375.png`});
  };
  await check(productId==='ordinary'?1:0,'ordinary');
  if(name==='owner'){
   assert.equal(await page.locator('[data-stock-error]').isVisible(),false);
   const rows=page.locator('[data-messages] .readyStockEntry');
   await page.locator('[data-add-unit]').click();assert.equal(await rows.count(),2);
   await rows.last().locator('.readyStockRemove button').click();assert.equal(await rows.count(),1);
   await page.locator('[data-paste-summary]').click();
   await page.locator('[name=netflixPaste]').fill(email+', '+password);
   await page.locator('[data-netflix-fill]').click();
   const field=rows.locator('[name=password]');
   assert(await field.evaluate(input=>input.value.length>0&&input.type==='password'));
   await rows.locator('[data-password-visibility]').click();assert.equal(await field.getAttribute('type'),'text');
   await rows.locator('[data-password-visibility]').click();assert.equal(await field.getAttribute('type'),'password');
   await page.locator('button[type=submit]').click();
   await page.waitForFunction(()=>!document.querySelector('[data-messages] [name=password]').value);
   const {requestId,...payload}=writes.at(-1);
   assert.match(requestId,/^[\da-f-]{36}$/);
   assert.deepEqual(Object.keys(payload).sort(),['accounts','index','planSignature','productId']);
   assert(payload.productId===ordinary.productId&&payload.index===ordinary.index&&payload.planSignature===ordinary.planSignature);
   assert(payload.accounts.length===1&&payload.accounts[0].email===email&&payload.accounts[0].password===password);
  }
  await product.selectOption('netflix');
  await check(1,'netflix');
  if(name==='owner'){
   if(!await page.locator('[name=netflixPaste]').isVisible())await page.locator('[data-paste-summary]').click();
   await page.locator('[name=netflixPaste]').fill([email,password,'Yeni otaq',pin].join(', '));
   await page.locator('[data-netflix-fill]').click();
   await page.locator('button[type=submit]').click();
   await page.waitForFunction(()=>!document.querySelector('[data-messages] [name=password]').value);
   const payload=writes.at(-1);
   assert.deepEqual(Object.keys(payload),['netflixRoomCards']);
   const row=payload.netflixRoomCards[0];
   assert(row.email===email&&row.password===password&&row.name==='Yeni otaq'&&row.pin===pin);
   assert.match(row.requestId,/^[\da-f-]{36}$/);
  }
  await page.close();
 }
 assert.deepEqual(errors,[]);
 console.log('T1–T4, T6 PASS: 375 px four roles, matching totals, retry and unchanged POST payloads');
}finally{
 await browser?.close();
 await fixture.close();
}
