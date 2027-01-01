import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium,webkit} from 'playwright';
import {translateName} from '../../mirpanel-admin/panel-labels.mjs';

test('Panel xidmət adları: birləşmələr ayrı sözlərdən əvvəl çevrilir',()=>{
 for(const [source,title] of Object.entries({
  Followers:'İzləyicilər',Likes:'Bəyənmələr',Views:'Baxışlar','Video Views':'Video baxışları',
  Comments:'Şərhlər',Shares:'Paylaşımlar',Saves:'Yadda saxlamalar',Subscribers:'Abunəçilər',
  'Live Stream':'Canlı yayım','Story Views':'Hekayə baxışları','Profile Visits':'Profil ziyarətləri',
  Recommended:'Tövsiyə olunan',Cheapest:'Ekonom','Fast Speed':'Sürətli','Instant Start':'Dərhal başlayır',
  'High Quality':'Yüksək keyfiyyət','30 Days Refill':'30 gün bərpa','No Refill':'Bərpasız',Global:'Dünya üzrə'
 })){
  assert.deepEqual(translateName('TikTok [NEW] '+source+' · '+source+' (UPDATE)','TikTok'),{title:'TikTok '+title,needsEdit:false});
 }
 assert.equal(translateName('Profile Visits [unrecognized condition]','TikTok').needsEdit,true);
});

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

for(const [engine,width] of [[chromium,1280],[chromium,390],[webkit,390]])test(engine.name()+' owner picker '+width,async()=>{
 const browser=await engine.launch(engine===chromium&&process.platform==='win32'?{channel:'chrome'}:{});
 try{
  const page=await browser.newPage({viewport:{width,height:900}}),writes=[],errors=[];
  page.setDefaultTimeout(5000);page.on('pageerror',e=>errors.push(e.name));
  let configured=true,active=false;
  const item={...sample,category:'Instagram Analysis NEW',customerCategory:'Təhlil',reviewed:true,review_note:'Test',available:true,rate:'1',currency:'USD',costCents:170,rate_unit:1000,fx:'1.7',sale_cents:145,provider:{name:'Instagram Profile Review [Fast]',category:'Instagram Analysis NEW',metadata:{Description:'Visible only to owner',Speed:'Fast'},min:100,max:5000}};
  await page.route('**/*',route=>{
   const req=route.request(),p=new URL(req.url()).pathname,json=data=>route.fulfill({json:data});
   if(p==='/api/session')return json({ok:true,csrfToken:'test'});
   if(p==='/api/admin/panel-services'){
    if(req.method()==='POST'){
     const input=req.postDataJSON();
     if(input.action==='lookup')return json({...item,serviceName:item.provider.name,active});
     if(input.action==='browse'){
      assert.equal(input.platform,'Instagram');assert.equal(input.category,'Instagram Analysis NEW');
      return json({services:input.term==='olmayan'?[]:[{...item,serviceName:item.provider.name,active}],total:1});
     }
     writes.push(input);
     if(input.action==='save'){item.title=input.title;item.sale_cents=input.saleCents;}
     if(input.action==='toggle')active=input.active;
     return json({saved:true,confirmed:true,balance:'25.50',currency:'AZN'});
    }
    return json({groups:[],configured,pricing:{usd:'1.7',unit:1000},categories:[{platform:'Instagram',category:'Instagram Analysis NEW',count:1},{platform:'TikTok',category:'TikTok Followers [Fast] ᴺᴱᵂ',count:3000}],
     jobs:[{order_code:'100',title:sample.title,state:'delivered'}],totals:{active:0,orders:2,delivered:1,sales:145,profit:45}});
   }
   return route.fulfill({path:'mirpanel-admin/'+(p.endsWith('.css')?'community/public/':'public/')+p.split('/').pop()});
  });
  await page.goto('https://example.test/panel-services-admin.html');
  await page.locator('#balance').getByText(/25,50/).waitFor();
  assert.equal(await page.locator('#test,#sync').count(),0);
  assert.equal(await page.locator('#totals article').count(),6);
  assert.match(await page.locator('#profit').innerText(),/0,45/);
  assert.equal(await page.locator('#platforms svg').count(),13);
  if(width===1280)assert.equal(await page.locator('#platforms').evaluate(n=>getComputedStyle(n).gridTemplateColumns.split(' ').length),4);
  await page.click('#refresh');await page.waitForSelector('#refresh.success');
  assert.deepEqual(writes.splice(0).map(w=>w.action),['test','sync','statuses']);
  await page.click('#chooseCategory');
  assert.deepEqual(await page.locator('#categories .category-label').allTextContents(),['Instagram Analysis NEW','TikTok Followers [Fast] ᴺᴱᵂ']);
  assert.equal(await page.locator('#categories .mark').count(),2);
  await page.locator('#platforms button').filter({hasText:'Instagram'}).click();
  assert.equal(await page.locator('#categories .category-label').count(),1);
  await page.click('#chooseCategory');
  assert.ok(await page.isDisabled('#chooseService'));
  await page.click('#chooseCategory');
  assert.doesNotMatch(await page.innerText('#categories'),/TikTok/);
  await page.fill('#categorySearch','analysis');
  assert.equal(await page.locator('#categories button .logo svg').count(),1);
  assert.equal(await page.innerText('#categories .mark'),'NEW');
  await page.click('#categories button');
  assert.equal(await page.locator('#chooseCategory svg').count(),1);
  await page.waitForSelector('#list .variant');
  await page.click('#chooseService');assert.equal(await page.isVisible('#serviceMenu'),false);
  await page.click('#chooseService');await page.waitForSelector('#list .variant');
  assert.equal(await page.locator('#list .variant').count(),1);
  assert.match(await page.innerText('#list'),/Instagram Profile Review \[Fast\]/);
  assert.match(await page.innerText('#list'),/1000/);
  await page.fill('#search','olmayan');await page.waitForSelector('#list .variant',{state:'detached'});
  await page.fill('#search','71');await page.click('#list .select-service');
  assert.match(await page.innerText('#detail'),/0,25/);
  assert.ok(await page.isVisible('#detail .loss'));
  assert.match(await page.innerText('#detail'),/Visible only to owner/);
  await page.reload();await page.waitForSelector('#detail .edit');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.click('#orders summary');assert.match(await page.innerText('#jobs'),/№ 100/);
  await page.click('#manage');
  await page.fill('#group [name=platform]','Test');await page.fill('#group [name=category]','Audit');
  await page.click('#group button');await page.getByText('Saxlanıldı.').waitFor();
  assert.equal(writes.find(x=>x.action==='group').category,'Audit');
  await page.click('#detail .edit');
  assert.equal(await page.locator('#editor [readonly]').count(),3);
  await page.fill('#editor [name=title]','Yoxlama');await page.fill('#editor [name=sale]','3,99');
  assert.match(await page.innerText('#editor output'),/2,29/);
  await page.click('#editor summary');await page.fill('#editor [name=sortOrder]','2');
  await page.click('#editor button.primary');await page.waitForSelector('#editor form',{state:'detached'});
  const saved=writes.find(w=>w.action==='save');
  assert.equal(saved.recommended,true);assert.equal(saved.sortOrder,'2');assert.equal(saved.title,'Yoxlama');assert.equal(saved.saleCents,399);
  await page.click('#detail [role=switch]');await page.waitForFunction(()=>!document.querySelector('main').inert);
  assert.deepEqual(writes.at(-1),{action:'toggle',id:'71',active:true});
  await page.locator('#platforms .platform').filter({hasText:'Instagram'}).locator('[role=switch]').click();
  await page.waitForFunction(()=>!document.querySelector('main').inert);
  assert.deepEqual(writes.at(-1),{action:'group',platform:'Instagram',category:'',enabled:false});
  configured=false;
  await page.reload();await page.waitForSelector('#connection.loss');
  assert.equal(await page.innerText('#connection'),'API bağlantısı qurulmayıb');
  assert.doesNotMatch(await page.innerText('body'),/SMMXSERVER_API_KEY/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
