import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createAccountOrders} from '../mirpanel-admin/account-orders.mjs';
import {orderWarrantyEnd} from '../mirpanel-admin/order-warranty.mjs';
import {chromium,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';

const grant={warrantyMode:'guaranteed',warrantyDuration:27,warrantyUnit:'day',warrantyText:'Satıcı zəmanəti'};
const make=(productId,title,price,settings={})=>({productId,title,planName:'1 ay',quantity:1,unitCents:price,planIndex:0,...settings});
const items=[
 make('prime','Amazon Prime Video',149,{...grant,lineId:'prime-a',oldUnitCents:199}),
 make('capcut','CapCut Pro',499,{...grant,lineId:'capcut-b'}),
 make('spotify','Spotify Premium',549,{warrantyMode:'none',oldUnitCents:549}),
 make('zoom','Zoom Pro',998)
];
const id='12345678-1234-4234-8234-000000000001';
const order={
 id,order_code:'99027',status:'completed',payment_confirmed:true,amount:21.95,currency:'AZN',
 product_title:'Sınaq sifarişi',created_at:'2026-11-01T10:00:00Z',
 checkout_snapshot:{cartVersion:2,cartGroupId:id,items}
};
const records=items.map((_,line_index)=>({id:'masked-'+line_index,order_id:id,line_index,quantity:1,
 delivered_at:line_index===1?'2026-10-31T19:59:00Z':'2026-10-31T20:00:00Z'}));
const accounts=createAccountOrders({store:{},security:{},resolve:async()=>({
 userId:'masked',page:async()=>[order],deliveries:async()=>records,
 catalog:async()=>({products:items.map(x=>({id:x.productId,plans:[{price:99,regularPrice:120,warrantyMode:'none'}]}))}),
 deliveryDatabase:{query:async(sql)=>({rows:sql.includes('oldUnitCents')?
  [{order_id:id,product_id:'capcut',line_id:'capcut-b',plan_id:'0',unit_cents:'499',old_price:599},
   {order_id:id,product_id:'capcut',line_id:'other',plan_id:'0',unit_cents:'499',old_price:799}]:[]})}
})});
const data=await accounts.list({});
assert.equal(orderWarrantyEnd(grant,records[0].delivered_at),'2026-11-27');
assert.equal(orderWarrantyEnd({...grant,warrantyStartsOn:'2026-11-04'},records[0].delivered_at),'2026-11-30');
assert.equal(orderWarrantyEnd({label:'1 ay zəmanətli'},'2026-01-31T10:00:00Z'),'2026-02-27');
assert.equal(orderWarrantyEnd({label:'1 ay'},records[0].delivered_at),null);
assert.deepEqual(data.orders[0].items.map(x=>[x.unitCents,x.oldUnitCents,x.warranties[0]?.until]),[
 [149,199,'2026-11-27'],[499,599,'2026-11-26'],[549,549,undefined],[998,null,undefined]
]);
const html=`<!doctype html><html lang="az"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/browser-orders.css"><style>body{background:#0b0e11;color:#eee;font:14px system-ui;margin:12px}main{max-width:980px;margin:auto}</style><main class="account-panel"><h1>Sifarişlərim · Sınaq</h1><div id="browserOrders"></div><p id="browserOrdersError" hidden></p><button id="browserOrdersMore" hidden></button><dialog id="browserReceipt"><button id="browserReceiptClose">Bağla</button><div id="browserReceiptContent"></div></dialog></main><script src="/browser-orders.js"></script>`;
const credentials={email:'g•••@example.test',password:'••••••••',text:'Sınaq təlimatı\nprimevideo.com saytını açın.'};
const out=process.env.MIRPANEL_VISUAL_DIR;
if(out)await fs.mkdir(out,{recursive:true});
for(const [engine,width] of [[chromium,1440],[chromium,320],[webkit,390]]){
 const browser=await engine.launch(engine===chromium?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{});
 try{
  const page=await browser.newPage({viewport:{width,height:960},hasTouch:width!==1440,isMobile:width!==1440});
  await page.clock.install({time:new Date('2026-11-27T19:59:50Z')});
  await page.clock.pauseAt(new Date('2026-11-27T19:59:55Z'));
  await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{
   write:async values=>{window.copied=await (await values[0].getType('text/plain')).text();},
   writeText:async value=>{window.copied=value;}
  }}));
  await page.route('https://warranty.test/**',async route=>{
   assert.equal(route.request().method(),'GET');
   const pathname=new URL(route.request().url()).pathname;
   if(pathname==='/')return route.fulfill({contentType:'text/html',body:html});
   if(pathname==='/api/payments/my-orders')return route.fulfill({json:data});
   if(pathname.startsWith('/api/payments/my-orders/codes/'))return route.fulfill({json:credentials});
   if(/^\/(?:browser-orders\.(?:css|js)|order-card-presentation\.mjs)$/.test(pathname))
    return route.fulfill({contentType:pathname.endsWith('css')?'text/css':'text/javascript',body:await fs.readFile('.'+pathname)});
   return route.fulfill({status:404,body:''});
  });
  await page.goto('https://warranty.test/?order=99027');
  const card=page.locator('[data-order-code="99027"]');
  const line=i=>card.locator('[data-order-line="'+i+'"]');
  await card.waitFor();
  if(!await card.evaluate(el=>el.open))await card.locator('summary').click();
  const active='Zəmanət 27 noyabr 2026-dək qüvvədədir';
  const past='Zəmanət müddəti bitib · 26 noyabr 2026';
  await line(0).getByText(active,{exact:true}).waitFor({timeout:3000});
  await line(1).getByText(past,{exact:true}).waitFor();
  assert.deepEqual(await line(0).locator('.browser-order-line-meta').innerText().then(x=>x.split('\n')),['1 ay','1 × 1,49 ₼','1,99 ₼','0,50 ₼ qənaət']);
  assert.equal(await line(0).locator('del').evaluate(el=>getComputedStyle(el).textDecorationLine),'line-through');
  assert.equal(await line(2).locator('.browser-order-warranty, del, .browser-order-saving').count(),0);
  assert.equal(await line(3).locator('.browser-order-warranty, del, .browser-order-saving').count(),0);
  const wrapper=line(0).locator('.browser-order-accounts');
  const account=wrapper.locator('.browser-order-delivery');
  await account.getByText('Amazon Prime Video · 1 ay',{exact:true}).waitFor();
  await account.getByText(credentials.email,{exact:true}).waitFor();
  assert.equal(await wrapper.evaluate(el=>getComputedStyle(el).borderTopWidth),'0px');
  assert.equal(await wrapper.evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
  assert.equal(await account.evaluate(el=>getComputedStyle(el).borderTopWidth),'1px');
  assert.equal(await line(1).locator('[data-delivery="masked-1"]').count(),1);
  await account.getByRole('button',{name:'Kopyala',exact:true}).click();
  await account.getByText('Kopyalandı',{exact:false}).waitFor();
  assert.match(await page.evaluate(()=>window.copied),/primevideo\.com/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  if(out&&width!==320)await card.screenshot({path:out+'/'+engine.name()+'-'+width+'.png'});
  await page.clock.runFor(5001);
  await line(0).getByText('Zəmanət müddəti bitib · 27 noyabr 2026',{exact:true}).waitFor();
  assert.equal(await line(0).locator('.browser-order-warranty').getAttribute('data-expired'),'');
  assert.equal(await card.locator('[data-status="completed"]').innerText(),'Tamamlanıb');
  console.log(engine.name(),width,'saved prices, active/expired/absent warranty, Baku midnight, separate account cards and copy');
 }finally{await browser.close();}
}
