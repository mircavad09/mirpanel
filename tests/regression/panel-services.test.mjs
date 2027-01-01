import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium,webkit} from 'playwright';

const sample={id:'71',title:'Məzmun təhlili',type:'Default',platform:'Instagram',category:'Təhlil',
 min:100,max:5000,rateUnit:100,saleRateCents:45,refill:true,cancel:true,recommended:true,
 description:'Yalnız açıq səhifələr üçün.',startTime:'1 saat',refillTime:'7 gün'};
const services=['Instagram','TikTok','YouTube','Telegram','Facebook','X (Twitter)','Kick'].map((platform,i)=>({...sample,id:String(71+i),platform}));
for(const [engine,width] of [[chromium,1440],[chromium,390],[webkit,390]])test(engine.name()+' panel '+width,async()=>{
 const browser=await engine.launch(engine===chromium&&process.platform==='win32'?{channel:'chrome'}:{});
 try{
  const page=await browser.newPage({viewport:{width,height:width<600?844:740},isMobile:width<600});
  page.setDefaultTimeout(4500);
  const errors=[],payments=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{readText:async()=>'https://example.test/page'}}));
  await page.route('**/*',route=>{
   const req=route.request(),p=new URL(req.url()).pathname,json=x=>route.fulfill({json:x});
   if(p==='/panel-xidmetleri')return route.fulfill({contentType:'text/html',body:readFileSync('panel-services.html','utf8').replace(/<script[^>]+site-header[^>]*><\/script>/,'')});
   if(p.startsWith('/community-assets/'))return route.fulfill({path:'mirpanel-admin/community/public/'+p.split('/').pop()});
   if(p.endsWith('/panel/catalog'))return json({services});
   if(p.endsWith('/panel/orders'))return json({orders:[]});
   if(p.endsWith('/epoint/status'))return json({purchaseMethods:{card:true}});
   if(p.endsWith('/shop/quote'))return json({items:[{unitCents:450,termsVersion:'a'.repeat(64)}],totalCents:450,documentPolicyVersion:'test'});
   if(p.endsWith('/shop/checkout')){payments.push(req.postDataJSON());return json({state:'submitted',paymentConfirmed:true,orderId:'test',orderCode:'100'});}
   if(p.endsWith('/shop/epoint')){payments.push(req.postDataJSON());return json({preview:true});}
   return route.fulfill({body:'',contentType:'text/css'});
  });
  await page.goto('https://example.test/panel-xidmetleri');
  await page.locator('.panel-platforms button').first().waitFor();
  assert.equal(await page.locator('.panel-platforms button').count(),7);
  await page.locator('[data-platform="Kick"]').click();
  await page.waitForFunction(()=>scrollY>0);
  await page.locator('[data-service-id="77"]').click();
  await page.locator('[data-platform="Instagram"]').click();
  await page.locator('.panel-variant button').first().click();
  await page.getByText('Yapışdır',{exact:true}).click();
  assert.equal(await page.locator('input[type=url]').inputValue(),'https://example.test/page');
  await page.locator('input[type=range]').fill('1000');
  assert.equal(await page.locator('input[type=number]').inputValue(),'1000');
  assert.match(await page.locator('.price').innerText(),/4,50/);
  assert.match(await page.locator('.panel-variant').innerText(),/Tövsiyə/);
  await page.getByRole('checkbox').check();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(process.env.PANEL_SHOTS)await page.screenshot({path:process.env.PANEL_SHOTS+'/'+engine.name()+width+'.png',fullPage:true});
  await page.locator('.panel-entry .primary').evaluate(b=>{b.click();b.click()});
  await page.getByText(/Sifariş qəbul edildi/).first().waitFor();
  assert.equal(payments.length,1);assert.equal(payments[0].expectedTotalCents,450);
  assert.equal(payments[0].mode,'wallet');assert.equal(payments[0].consentAccepted,true);
  assert.equal(new URL(page.url()).pathname,'/panel-xidmetleri');assert.deepEqual(errors,[]);
  await page.click('[data-platform="YouTube"]');
  await page.click('[data-service-id="73"]');
  await page.fill('input[type=url]','https://example.test/channel');
  await page.fill('input[type=number]','1000');
  await page.selectOption('.panel-entry select','card');
  await page.getByRole('checkbox').check();
  await page.click('.panel-entry .primary');
  await page.getByText(/Sınaq rejimi/).waitFor();
  assert.equal(payments[1].mode,'epoint');assert.equal(payments[1].epointMethod,'card');
  assert.equal(payments[1].items[0].productId,'panel_73');assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});

test('owner management: platform and category, review, recommendation, job and totals',async()=>{
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 try{
  const page=await browser.newPage({viewport:{width:390,height:900}}),writes=[];
  page.setDefaultTimeout(5000);
  await page.route('**/*',route=>{
   const req=route.request(),p=new URL(req.url()).pathname;
   if(p==='/api/session')return route.fulfill({json:{ok:true,csrfToken:'test'}});
   if(p==='/api/admin/panel-services'){
    if(req.method()==='POST'){writes.push(req.postDataJSON());return route.fulfill({json:{saved:true}});}
    return route.fulfill({json:{groups:[],configured:true,services:[{...sample,reviewed:true,active:true,rate:1,rate_unit:100,fx:1,sale_cents:145,currency:'AZN'}],
     jobs:[{order_code:'100',title:sample.title,state:'delivered'}],totals:{delivered:1,sales:145,profit:45}}});
   }
   return route.fulfill({path:'mirpanel-admin/'+(p.endsWith('.css')?'community/public/':'public/')+p.split('/').pop()});
  });
  await page.goto('https://example.test/panel-services-admin.html');
  await page.locator('#list button').first().waitFor();
  assert.match(await page.locator('#totals').innerText(),/Qazanc: 0,45/);
  await page.locator('summary').click();
  assert.match(await page.locator('#jobs').innerText(),/№ 100/);
  await page.fill('#group [name=platform]','Test');
  await page.fill('#group [name=category]','Audit');
  await page.click('#group button');
  await page.getByText('Saxlanıldı.').waitFor();
  assert.equal(writes[0].category,'Audit');
  await page.click('#list button');
  await page.fill('#editor [name=title]','Yoxlama');
  await page.fill('#editor [name=sortOrder]','2');
  await page.click('#editor button');
  await page.waitForSelector('#editor form',{state:'detached'});
  assert.equal(writes[1].recommended,true);assert.equal(writes[1].sortOrder,'2');
  assert.equal(writes[1].title,'Yoxlama');
 }finally{await browser.close();}
});
