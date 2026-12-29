import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import test from 'node:test';
import {customerStatus} from '../../mirpanel-admin/team/team-v2.mjs';
import {problemProducts,selectProblemProduct} from '../../mirpanel-admin/team/order-problem-product.mjs';

test('both order panels use the same customer-response status',()=>{
 assert.equal(customerStatus('waiting_customer','password').label,'Sizdən cavab gözlənilir');
 assert.equal(customerStatus('customer_updated','password').label,'Hazırlanır');
});

test('the problem picker preserves order-line identity and requires a choice',()=>{
 const order={id:'sample',checkout_snapshot:{items:[{title:'Netflix',quantity:1},{title:'Spotify',quantity:1}]}};
 const options=problemProducts(order);
 assert.deepEqual(options.map(option=>option.title),['Netflix','Spotify']);
 assert.throws(()=>selectProblemProduct(order,null),{status:400});
 assert.equal(selectProblemProduct(order,options[1].id).title,'Spotify');
});

test('customer credentials and admin instructions use separate display controls',()=>{
 const read=file=>readFileSync(file,'utf8');
 assert.match(read('browser-orders.js'),/Sizin göndərdiyiniz/);
 assert.match(read('mirpanel-admin/public/delivered-account-panel.js'),/Təlimat \(gizli\)/);
 assert.match(read('mirpanel-admin/public/team-v2.js'),/Müştəri oxudu/);
});

test('admin radio picker and customer problem card at 390 and 1280 pixels',{timeout:60000},async()=>{
 const pw=process.env.MIRPANEL_PLAYWRIGHT;
 const {chromium}=await import(pw?pathToFileURL(pw).href:'playwright');
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 const output=process.env.MIRPANEL_O_SHOTS;
 const id='00000000-0000-4000-8000-000000000121';
 const requestId='00000000-0000-4000-8000-000000000122';
 const products=[{id:id+':0:0',title:'Netflix Şəxsi',plan:'1 aylıq',index:0,unit:0,image:'uploads/products/test-logo.svg?v=1'},{id:id+':1:0',title:'Spotify Premium (Öz hesabınız) · 1 Ay (Öz hesabınızda aktiv edilir)',index:1,unit:0,image:'uploads/products/test-logo.svg?v=1'},{id:id+':2:0',title:'CapCut',plan:'1 aylıq',index:2,unit:0,image:'uploads/products/test-logo.svg?v=1'}];
 const at='2026-12-18T10:21:00Z';
 const req={id:requestId,orderId:id,product:products[1].title,reason:'password',reasonLabel:'Şifrə yanlışdır',status:'waiting_customer',customerStatus:'needs_info',statusLabel:'Sizdən cavab gözlənilir',productLineId:products[1].id,parts:[{text:'Daxil etdiyiniz şifrə yanlışdır. '},{text:'accounts.spotify.com/password-reset',href:'https://accounts.spotify.com/password-reset'}]};
 const markup=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{background:#101317;color:#eee;font:14px system-ui;margin:12px}main{max-width:720px;margin:auto}#browserOrders{min-width:0}</style>`;
 try{
  if(output)await mkdir(output,{recursive:true});
  for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:820}});
   page.setDefaultTimeout(8000);
   let selected,posted,seen;
   await page.route('https://mirpanel.com/uploads/products/test-logo.svg*',route=>route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28"><circle cx="14" cy="14" r="14" fill="green"/></svg>'}));
   await page.route('https://orders-o.test/**',async route=>{
    const path=new URL(route.request().url()),json=data=>route.fulfill({json:data});
    if(path.pathname==='/admin')return route.fulfill({contentType:'text/html; charset=utf-8',body:markup+
     `<link rel="stylesheet" href="/admin.css"><link rel="stylesheet" href="/team-v2.css"><link rel="stylesheet" href="/team-seller-finance.css"><link rel="stylesheet" href="/admin-mobile-v2.css"><main><article class="paymentOrderAdminCard moCard" data-payment-order-id="${id}"><div class="paymentOrderCardMeta"><span class="statusPill status-preparing">Hazırlanır</span></div><small data-order-by></small><div data-order-request></div><ol class="moSteps" data-order-steps></ol><div class="paymentOrderActions"><button data-order-delivery>Təhvil et</button></div></article></main><script src="/team-v2.js"></script>`});
    if(path.pathname==='/customer')return route.fulfill({contentType:'text/html; charset=utf-8',body:markup+
     `<link rel="stylesheet" href="/account-design.css"><link rel="stylesheet" href="/browser-orders.css"><main class="account-panel"><section id="browserOrders"></section><p id="browserOrdersError"></p><button id="browserOrdersMore"></button><dialog id="browserReceipt"><button id="browserReceiptClose">Bağla</button><div id="browserReceiptContent"></div></dialog></main><script src="/browser-orders.js"></script>`});
    if(path.pathname.endsWith('/info-requests')&&path.pathname.includes('/team/'))return json({requests:posted?{[id]:{createdAt:at,readAt:'2026-12-18T10:22:00Z',reason:'password'}}:{}});
    if(path.pathname.endsWith('/problem')){
     if(route.request().method()==='POST'){posted=route.request().postDataJSON().productLineId;return json({createdAt:at});}
     selected=path.searchParams.get('productLineId');return json({products,note:'Sınaq qeydi'});
    }
    if(path.pathname.endsWith('/notifications/read')){seen=route.request().postDataJSON().messageId;return json({ok:true});}
    if(path.pathname.endsWith('/my-orders/info-requests'))return json({requests:[req]});
    if(path.pathname.endsWith('/inputs')){
     const field=path.searchParams.get('field');
     const fields=field?[{key:'password',label:'Şifrə',value:'Test-Pass-123'}]:[{key:'email',label:'Gmail',value:'numune@example.com'},{key:'password',label:'Şifrə',masked:true}];
     return json({orderId:id,accountId:'example',lines:[{index:0,ownAccount:true,fields}]});
    }
    if(path.pathname.endsWith('/my-orders'))return json({accountId:'example',orders:[{id,orderCode:'TEST-121',createdAt:at,product:products[1].title,status:'preparing',amount:5.49,items:[{title:products[1].title,planName:'1 ay',quantity:1}]}]});
    if(path.pathname.startsWith('/api/'))return json({csrfToken:'fixture'});
    const file=path.pathname.slice(1);
    if(path.pathname==='/assets/test-logo.svg')return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28"><circle cx="14" cy="14" r="14" fill="green"/></svg>'});
    const files={'admin.css':'mirpanel-admin/public/admin.css','admin-mobile-v2.css':'mirpanel-admin/public/admin-mobile-v2.css','team-seller-finance.css':'mirpanel-admin/public/team-seller-finance.css','team-v2.js':'mirpanel-admin/public/team-v2.js','team-v2.css':'mirpanel-admin/public/team-v2.css','browser-orders.js':'browser-orders.js','browser-orders.css':'browser-orders.css','order-info-request.js':'order-info-request.js','order-info-request.css':'order-info-request.css','order-card-presentation.mjs':'order-card-presentation.mjs','account-kit.mjs':'account-kit.mjs','account-design.css':'account-design.css','delivery-message.mjs':'delivery-message.mjs'};
    return files[file]?route.fulfill({body:readFileSync(files[file]),contentType:file.endsWith('.css')?'text/css':'text/javascript'}):route.fulfill({status:404,body:''});
   });
   await page.goto('https://orders-o.test/admin');
   await page.getByRole('button',{name:'Problem bildir'}).click();
   const send=page.getByRole('button',{name:'Bildir',exact:true});
   await page.getByRole('radio',{name:/Netflix/}).waitFor();
   assert(await send.isDisabled());
   await page.getByRole('radio',{name:/Spotify/}).check();
   await page.waitForFunction(()=>!document.querySelector('.teamProblemForm [type=submit]').disabled);
   assert.equal(selected,products[1].id);
   if(output)await page.screenshot({path:output+'/admin-'+width+'.png'});
   const dimensions=await page.locator('.teamDialog').evaluate(d=>({height:[...d.querySelectorAll('.teamProblemProducts label')].map(e=>Math.round(e.getBoundingClientRect().height)),overflow:d.scrollWidth-d.clientWidth,radio:[...d.querySelectorAll('[type=radio]')].map(e=>Math.round(e.getBoundingClientRect().width)),images:[...d.querySelectorAll('.teamProblemProducts img')].map(e=>e.naturalWidth)}));
   console.log('O2_PICKER',width,dimensions);
   assert(dimensions.height.every(h=>h>=44&&h<=64));assert(dimensions.overflow<=0);assert(dimensions.radio.every(w=>w>=16&&w<=20));assert(dimensions.images.length===3&&dimensions.images.every(w=>w>0));
   await send.click();
   await page.locator('[data-order-request]').getByText('18 dekabr, 14:22',{exact:true}).waitFor();
   assert.deepEqual(await page.locator('[data-order-request] dt').allTextContents(),['Səbəb','Göndərilib','Müştəri oxuyub'],'an unknown sender is not invented');
   assert.equal(posted,products[1].id);
   await page.getByRole('button',{name:'Yenidən problem bildir',exact:false}).click();
   await page.getByRole('radio',{name:/Spotify/}).waitFor();
   await page.goto('https://orders-o.test/customer?order=TEST-121');
   await page.locator('[data-order-id]').waitFor().catch(async error=>{throw Error(await page.locator('body').innerText(),{cause:error});});
   const card=page.locator('.browser-order-has-problem');
   await card.getByText('Sizdən cavab gözlənilir',{exact:true}).waitFor();
   assert.equal(await card.locator('summary time').textContent(),'18 dekabr · 14:21');
   await card.getByText('Sizin göndərdiyiniz',{exact:true}).waitFor();
   assert.equal(await card.getByText('Test-Pass-123',{exact:true}).count(),0);
   await card.getByRole('button',{name:'Göstər',exact:true}).click();
   await card.locator('dd').filter({hasText:'Test-Pass-123'}).waitFor();
   await card.getByRole('button',{name:'Gizlət',exact:true}).click();
   assert.equal(seen,'info:'+requestId);
   if(output)await card.screenshot({path:output+'/customer-'+width+'.png'});
   await page.close();
  }
 }finally{await browser.close();}
});
