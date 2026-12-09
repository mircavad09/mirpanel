import fs from 'node:fs';
import http from 'node:http';
import assert from 'node:assert/strict';
const {chromium}=await import('file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs');
const files=Object.fromEntries(['ready-stock-admin.js','ready-stock-browser.js','netflix-account-restock.js','ready-stock-admin.css','admin.css'].map(name=>['/'+name,'mirpanel-admin/public/'+name]));
const server=http.createServer((req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 if(files[pathname]){res.setHeader('Content-Type',pathname.endsWith('.js')?'text/javascript':'text/css');res.end(fs.readFileSync(files[pathname]));return;}
 res.setHeader('Content-Type','text/html; charset=utf-8');res.end(`<meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/admin.css"><link rel="stylesheet" href="/ready-stock-admin.css"><main style="margin:12px"><div id="stock"></div></main><script type="module">import {mountReadyStock} from '/ready-stock-admin.js';mountReadyStock(document.querySelector('#stock'),async(url,options)=>{const r=await fetch(url,options);if(!r.ok)throw Error('Synthetic error');return r.json();});</script>`);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 for(const width of [390,1360]){
  const page=await browser.newPage({viewport:{width,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/admin/payment-ready-stock',async route=>{
   const input=route.request().method()==='POST'?route.request().postDataJSON():null;
   if(input?.netflixAccountRestock){
    const request=input.netflixAccountRestock;
    assert.equal(request.action,'preview');
    if(request.email==='incomplete@example.test')return route.fulfill({json:{found:true,reviewRequired:true,
     issues:['Otaq sətri 1 · Otaq adı tapılmadı.','Otaq sətri 2 · PIN 4 rəqəm olmalıdır.'],
     rooms:[{number:1,name:'',pin:'0012'},{number:2,name:'Sınaq otağı',pin:''}]}});
    if(request.email==='matched@example.test')return route.fulfill({json:{found:true,accountId:'matched',completeNumbers:true,revision:'test',
     rooms:[{id:'room-1',number:1,name:'Təsdiqlənmiş otaq',pin:'0012',state:'ready'}]}});
    return route.fulfill({json:{found:false}});
   }
   if(input?.netflixRoomCards){
    assert.equal(input.netflixRoomCards.length,2);
    for(const [index,card] of input.netflixRoomCards.entries()){
     assert.equal(card.name,'Synthetic '+(index+1));assert.equal(card.pin,'0012');assert.equal(card.password,'Example.password!#');
     assert.deepEqual(Object.keys(card).sort(),['email','name','password','pin','requestId']);
    }
    return route.fulfill({json:{added:2}});
   }
   return route.fulfill({json:{products:[{id:'netflix',title:'Netflix Şəxsi',message:'',plans:[{index:0,title:'1 ay',signature:'test',sales:10,ready:0}]}],netflixRooms:[]}});
  });
  await page.goto('http://127.0.0.1:'+server.address().port);
  const formCards=page.locator('[data-messages] .readyStockAccount');
  const first=formCards.first(),formPassword=first.getByLabel('Hesabın şifrəsi'),formPin=first.getByLabel('Otaq kodu (PIN)');
  await formPassword.fill('Example.password!#');
  await first.getByLabel('Hesabın e-poçtu').fill('incomplete@example.test');
  await first.getByText(/Otaq adı tapılmadı/).waitFor();
  assert.equal(await formPassword.inputValue(),'Example.password!#');
  assert.equal(await formPassword.getAttribute('type'),'text');
  await first.getByLabel('Hesabdakı otaq').selectOption('1');
  assert.equal(await formPin.inputValue(),'0012');
  assert.equal(await formPin.getAttribute('type'),'text');
  await first.getByLabel('Otaq adı').fill('Əllə daxil edilən otaq');
  await first.getByRole('button',{name:'Hesabı yenidən yoxla'}).click();
  await first.getByText(/Otaq adı tapılmadı/).waitFor();
  assert.equal(await first.getByLabel('Otaq adı').inputValue(),'Əllə daxil edilən otaq');
  await page.getByRole('button',{name:'Hesabları və təhvil ayarını saxla',exact:true}).click();
  await page.getByText(/Yalnız yeni hesabları bu düymə ilə saxlamaq olar/).waitFor();
  if(process.env.MIRPANEL_VISUAL_DIR){
   fs.mkdirSync(process.env.MIRPANEL_VISUAL_DIR,{recursive:true});
   await first.screenshot({path:process.env.MIRPANEL_VISUAL_DIR+'/netflix-'+width+'.png',mask:[formPassword,formPin],maskColor:'#343a40'});
  }
  await first.getByLabel('Otaq adı').fill('');
  await formPin.fill('');
  await first.getByLabel('Hesabın e-poçtu').fill('matched@example.test');
  await first.getByText(/Mövcud hesab tapıldı/).waitFor();
  assert.equal(await first.getByLabel('Otaq adı').inputValue(),'Təsdiqlənmiş otaq');
  assert.equal(await formPin.inputValue(),'0012');
  await formPin.fill('012');
  await first.getByText('PIN 4 rəqəm olmalıdır.',{exact:true}).waitFor();
  assert.equal(await first.getByRole('button',{name:'Saxla',exact:true}).isDisabled(),true);
  await page.getByRole('button',{name:'+ Yeni hesab əlavə et',exact:true}).click();
  assert.deepEqual(await formCards.locator('header h4').allTextContents(),['Hesab 1','Hesab 2']);
  for(const [index,card] of (await formCards.all()).entries()){
   await card.getByLabel('Hesabın e-poçtu').fill('form@example.test');
   assert.equal(await card.locator('input').count(),4);
   await card.getByLabel('Hesabın şifrəsi').fill('Example.password!#');
   await card.getByLabel('Otaq adı').fill('Synthetic '+(index+1));
   await card.getByLabel('Otaq kodu (PIN)').fill('0012');
   await card.getByText(/Yeni Netflix hesabı/).waitFor();
  }
  await page.getByRole('button',{name:'Hesabları və təhvil ayarını saxla',exact:true}).click();
  await page.getByText('2 hazır hesab saxlanıldı.',{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  console.log('PASS '+width+'px — missing Sheet fields, preserved drafts, blocked existing room, and new stock');await page.close();
 }
}finally{await browser.close();server.close();}
