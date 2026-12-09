import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import {createAccountOrders} from '../mirpanel-admin/account-orders.mjs';
import {orderPresentation} from '../order-card-presentation.mjs';
import {chromium,webkit} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';

const item={productId:'netflix',title:'Netflix Şəxsi',planName:'1 aylıq',quantity:1,unitCents:599};
const date='2026-11-07T12:29:00.000Z';
const make=(n,fields)=>({
 id:'12345678-1234-4234-8234-'+String(n).padStart(12,'0'),order_code:String(n),
 product_title:item.title,product_id:item.productId,plan_name:item.planName,quantity:1,
 created_at:date,amount:5.99,currency:'AZN',payment_confirmed:true,payment_source:'manual',
 checkout_snapshot:{cartVersion:2,items:[item]},...fields
});
const rows=[
 make(99001,{status:'approved',completed_at:date,payment_confirmed:false,service_expires_on:'2026-12-07'}),
 make(99002,{status:'completed',completed_at:date}),
 make(99003,{status:'approved',completed_at:date,service_expires_on:'2026-12-07'}),
 make(99004,{status:'cancelled',completed_at:date,fulfillment_cancellation:{full:true,lines:[{index:0,quantity:1}]}}),
 make(99005,{status:'completed',completed_at:date}),
 make(99006,{status:'approved',payment_confirmed:false}),
 make(99007,{status:'approved',payment_source:'epoint',payment_confirmed:false,completed_at:date}),
];
const delivery={id:'test-delivery',order_id:rows[4].id,line_index:0,quantity:1,delivered_at:date};
const accounts=createAccountOrders({store:{},security:{decryptSecret:()=>JSON.stringify({id:delivery.id,order:delivery.order_id,line:0,message:'Sintetik təhvil məlumatı'})},resolve:async()=>({
 userId:'test-owner',page:async()=>rows,
 byCode:async code=>rows.find(row=>row.order_code===code),
 deliveries:async ids=>ids.includes(delivery.order_id)?[delivery]:[],
 codes:async id=>id===delivery.id?[{...delivery,checkout_snapshot:rows[4].checkout_snapshot}]:[]
})});
const fixture=await accounts.list({},null,'99001');
const byCode=Object.fromEntries(fixture.orders.map(o=>[o.orderCode,o]));
assert.deepEqual(fixture.orders.map(o=>[o.orderCode,o.status,!!o.archivedCompletion,o.deliveries.length]),[
 ['99001','completed',true,0],['99002','completed',true,0],['99003','preparing',false,0],
 ['99004','cancelled',false,0],['99005','completed',false,1],['99006','preparing',false,0]
]);
assert.equal(byCode['99001'].items[0].deliveredQuantity,0,'never fabricate delivery');
assert.equal(byCode['99001'].items[0].remainingQuantity,0);
assert.equal(byCode['99003'].items[0].remainingQuantity,1);
assert.equal(orderPresentation({...byCode['99002'],fulfillmentStatus:'partial'},[]).state,'preparing');
assert.equal(orderPresentation({...byCode['99002'],paymentConfirmed:false},[]).state,'reviewing');

const out=process.env.MIRPANEL_VISUAL_DIR;
if(out)await fs.mkdir(out,{recursive:true});
const html='<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/browser-orders.css"><style>body{background:#0d1014;color:#f5f6f8;font:14px system-ui;margin:16px}main{max-width:980px;margin:auto}</style><main class="account-panel"><h1>Sifarişlərim · Sınaq məlumatları</h1><div id="browserOrders"></div><p id="browserOrdersError" hidden></p><button id="browserOrdersMore" hidden></button><dialog id="browserReceipt"><button id="browserReceiptClose">Bağla</button><div id="browserReceiptContent"></div></dialog></main><script src="/browser-orders.js"></script>';
let writes=0;
const server=http.createServer(async(req,res)=>{
 const s=new URL(req.url,'http://localhost').pathname;
 const send=(type,body)=>{res.setHeader('Content-Type',type);res.end(body);};
 if(req.method!=='GET'){writes++;res.statusCode=405;return res.end();}
 if(s==='/')return send('text/html; charset=utf-8',html);
 if(s==='/api/payments/my-orders')return send('application/json',JSON.stringify(fixture));
 if(s.endsWith('/codes/'+delivery.id))return send('application/json',JSON.stringify({text:'Sintetik təhvil məlumatı'}));
 if(!/^\/[\w-]+\.(?:css|js|mjs)$/.test(s)){res.statusCode=404;return res.end();}
 try{return send(s.endsWith('.css')?'text/css':'text/javascript',await fs.readFile('.'+s));}
 catch{res.statusCode=404;return res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
try{
for(const [engine,width] of [[chromium,1440],[webkit,390]]){
 const browser=await engine.launch(engine===chromium?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{});
 try{
  const page=await browser.newPage({viewport:{width,height:850},hasTouch:width===390,isMobile:width===390});
  page.on('pageerror',error=>console.error(error.message));
  const response=await page.goto(origin+'/?order=99001');
  assert.equal(response.status(),200,(await response.text()).slice(0,200));
  const card=code=>page.locator('[data-order-code="'+code+'"]');
  const completed=card('99001');
  await completed.waitFor({timeout:7000}).catch(async error=>{console.error((await page.content()).slice(0,1500));throw error;});
  if(!await completed.evaluate(n=>n.open))await completed.locator('summary.browser-order-header').click();
  await completed.getByText('Bu sifariş tamamlanıb. Təhvil məlumatı ayrıca saxlanmayıb.').waitFor({timeout:7000});
  assert.equal(await completed.locator('.browser-order-status').innerText(),'Tamamlanıb');
  assert.equal(await card('99002').locator('.browser-order-status').innerText(),'Tamamlanıb');
  assert.match(await card('99003').locator('.browser-order-status').innerText(),/Hazırlanır/);
  assert.match(await card('99004').locator('.browser-order-status').innerText(),/Ləğv edildi/);
  if(out)await completed.screenshot({path:path.join(out,'synthetic-'+engine.name()+'-'+width+'.png')});
  await card('99005').locator('summary.browser-order-header').click();
  await card('99005').getByText('Sintetik təhvil məlumatı',{exact:true}).waitFor();
  assert.equal(writes,0);
  console.log(engine.name(),width,'archived, completed, preparing, cancelled, delivered; no writes');
 }finally{await browser.close();}
}
}finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
