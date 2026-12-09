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
    if(request.action==='confirm'){
     assert.equal(request.password,'Synthetic-new');assert.deepEqual(request.rooms,{'room-1':{name:'Otaq 1',pin:'0007'}});
     return route.fulfill({json:{rooms:[{number:1,state:'ready'}],renewed:0,sellable:1}});
    }
    assert.equal(request.action,'preview');
    if(['incomplete@example.test','matched@example.test'].includes(request.email)){
     const incomplete=request.email.startsWith('incomplete');
     return route.fulfill({json:{found:true,accountId:request.email,password:'Synthetic-saved',completeNumbers:true,revision:'test',
      rooms:Array.from({length:5},(_,i)=>({id:'room-'+(i+1),number:i+1,name:incomplete&&!i?'':'Otaq '+(i+1),
       pin:incomplete&&i===1?'':'0012',state:incomplete?'blocked':'ready',roomIssue:incomplete&&!i?'Otaq adı tapılmadı.':incomplete&&i===1?'PIN 4 rəqəm olmalıdır.':null}))}});
    }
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
  const first=formCards.first(),formPassword=first.getByLabel('Hesabın şifrəsi');
  const email=first.getByLabel('Hesabın e-poçtu');
  const room=n=>first.locator('[data-room-number="'+n+'"]');
  const submit=page.getByRole('button',{name:'Hesabları və təhvil ayarını saxla',exact:true});
  await email.fill('incomplete@example.test');
  await room(1).getByText('Otaq adı tapılmadı.').waitFor();
  assert.equal(await formPassword.inputValue(),'Synthetic-saved');
  assert.equal(await formPassword.getAttribute('type'),'text');
  assert.equal(await first.locator('[data-room-number]').count(),5);
  assert.equal(await room(1).getByLabel('Otaq kodu (PIN)').inputValue(),'0012');
  assert.equal(await room(2).getByLabel('Otaq kodu (PIN)').inputValue(),'');
  await room(1).getByLabel('Otaq adı').fill('Əllə daxil edilən otaq');
  await submit.click();
  await first.getByText(/Saxlamazdan əvvəl/).waitFor();
  await email.fill('matched@example.test');
  await room(1).getByText('Satışda').waitFor();
  assert.equal(await room(1).getByLabel('Otaq adı').inputValue(),'Otaq 1');
  const pin=room(1).getByLabel('Otaq kodu (PIN)');
  await pin.fill('012');
  await first.getByLabel(/Yeni şifrənin Netflix-də/).check();
  await submit.click();await first.getByText(/dörd rəqəmli PIN/).waitFor();
  await pin.fill('0007');await formPassword.fill('Synthetic-new');
  await submit.click();await first.getByText('Yekun stok nəticəsi').waitFor();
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
