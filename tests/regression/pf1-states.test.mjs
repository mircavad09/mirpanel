// PF-1: every order state of the old page is still there in the new card, at 390 and 1280 px.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openWindows} from './sx1-windows.mjs';

const uid=n=>'12345678-1234-4234-8234-'+String(n).padStart(12,'0');
const base=(n,extra)=>({id:uid(n),orderCode:String(8000+n),product:'Sınaq',amount:9.3,status:'completed',paymentConfirmed:true,createdAt:'2026-12-'+String(10+n)+'T09:00:00Z',documentAvailable:true,deliveries:[],items:[],...extra});
const line=(title,extra={})=>({productId:'ordinary',title,planName:'1 ay',quantity:1,unitCents:310,...extra});
const drop=(n,extra={})=>({id:uid(500+n),line:0,quantity:1,...extra});
const orders=[
 base(1,{amount:3.1,items:[line('Əvəzlənmiş məhsul',{expiresOn:'2099-01-19',warranties:[{until:'2099-02-01',quantity:1}]})],deliveries:[drop(1,{replacedAt:'2026-12-20T10:00:00Z'})],payment:{confirmedAtBaku:'20 dekabr · 13:01'}}),
 base(2,{items:[line('Qismən ləğv',{quantity:3})],deliveries:[drop(2),drop(3)],refund:{state:'wallet_refunded',destination:'mirpanel',cents:310},cancellation:{mode:'completed_refund',full:false,at:'2026-12-21T10:00:00Z',shortReason:'Stokda qalmadı',refundStatus:'wallet_refunded',refundCents:310,lines:[{index:0,quantity:1,cents:310}],units:[{index:0,ordinal:0,deliveryId:uid(502)},{index:0,ordinal:1,deliveryId:uid(503)},{index:0,ordinal:2,cancelled:true,cents:310}]}}),
 base(3,{amount:3.1,items:[line('Netflix Şəxsi',{productId:'netflix'})],netflixTermEnd:'2026-12-20',subscriptionEnded:true,netflixRefundCents:120,deliveries:[drop(4)]}),
 base(4,{amount:3.1,items:[line('Dayandırılmış plan')],planStoppedExpiresOn:'2026-12-22',deliveries:[drop(5)]}),
 base(5,{amount:3.1,status:'renewal_waiting',items:[line('Yeniləmə gözləyən')]}),
 base(6,{amount:3.1,status:'preparing',items:[line('PUBG Mobile UC',{productId:'pubg_mobile_uc_topup',planName:'60 UC',player:{id:'5123456789',name:'SINAQ',verified:true}})]}),
 base(7,{amount:3.1,status:'preparing',items:[line('Öz hesabınıza',{ownAccount:true})]}),
 base(8,{amount:6.2,items:[line('Voucher',{quantity:2})],deliveries:[drop(6,{quantity:2})]}),
 base(9,{amount:6.2,status:'preparing',items:[line('Qismən təhvil',{quantity:2,fulfillmentStatus:'partial'})],deliveries:[drop(7)]})];
const rules='1. Tətbiqi açın\n2. Hesabın şifrəsini dəyişməyin';
const details={[uid(501)]:{email:'yeni@example.com',password:'Numune-Yeni',text:rules,replacement:{at:'2026-12-20T10:00:00Z',reason:'Hesab işləmədi.',oldEmail:'kohne2@example.com',history:[{oldEmail:'kohne2@example.com'},{oldEmail:'kohne1@example.com'}]}},[uid(506)]:{kind:'voucher',codes:['AAAA-1111','BBBB-2222'],text:''}};
const mount=page=>page.evaluate(({orders,details,rules})=>{window.mountBrowserOrders({profile:true,api:async path=>{
 if(/^my-orders(\?|$)/.test(path))return {accountId:'owner',orders,nextCursor:null,counts:{all:9,completed:5,cancelled:0}};
 const id=path.split('/').at(-1);if(path.startsWith('my-orders/codes/'))return details[id]||{email:'hesab'+id.slice(-3)+'@example.com',password:'Numune-1',text:rules};
 if(path.endsWith('/inputs')){const order=path.split('/')[1];return {accountId:'owner',orderId:order,lines:order.endsWith('007')?[{index:0,ownAccount:true,fields:[{key:'email',label:'E-poçt',value:'menim@example.com'},{key:'password',label:'Şifrə',masked:true}]}]:[]};}
 throw Error(path);}});},{orders,details,rules});
const wanted={
 8001:['Əvəzləmə','YENİ','yeni@example.com','Köhnə hesab','kohne2@example.com','kohne1@example.com','Zəmanət 1 fevral','20 dekabr · 13:01','tarixində bitir'],
 8002:['Qismən ləğv edilib','2 aktiv','1 ləğv edildi','3,10 ₼ balansınıza qaytarıldı','Səbəb: Stokda qalmadı','6,20 ₼','hesab502@example.com','hesab503@example.com'],
 8003:['Müddəti bitib · 20 dekabr','Balansa qaytarılıb: 1,20 ₼'],
 8004:['Plan dayandırılıb — bitmə: 22 dekabr'],
 8005:['Yeniləmə ödənişi qəbul edilib'],
 8006:['Yüklənir','5123456789','SINAQ'],
 8007:['Hazırlanır','menim@example.com'],
 8008:['Alınmış','AAAA-1111','BBBB-2222'],
 8009:['Qismən təhvil verildi · 1/2','1 ədəd hazırlanır','hesab507@example.com']};
test('no order state is lost in the new card',{timeout:80000},async()=>{
 const w=await openWindows(),shots=process.env.MIRPANEL_PF1_SHOTS;
 try{for(const width of [390,1280]){
  const page=await w.browser.newPage({viewport:{width,height:900}}),errors=[];page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(e.message));
  await page.goto(w.base+'/w/orders');await mount(page);
  for(const [code,parts] of Object.entries(wanted)){
   const card=page.locator('[data-order-code="'+code+'"]');await card.waitFor();if(!await card.evaluate(n=>n.open))await card.locator('summary').first().click();
   await page.waitForFunction(({code,parts})=>{const text=document.querySelector('[data-order-code="'+code+'"]').innerText.replace(/\s+/g,' ');return parts.every(x=>text.includes(x));},{code,parts},{timeout:6000}).catch(async()=>{const text=(await card.innerText()).replace(/\s+/g,' ');assert.deepEqual(parts.filter(x=>!text.includes(x)),[],width+' '+code+' :: '+text);});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,width+' '+code+' overflow');
   if(code==='8001'){assert.equal(await card.locator('s').count(),2,'the whole history is struck through');const [fresh,old]=await Promise.all([card.getByText('yeni@example.com').boundingBox(),card.getByText('kohne2@example.com').boundingBox()]);assert(fresh.y<old.y,'the new account is above');}
   if(shots)await card.screenshot({path:shots+'/state-'+code+'-'+width+'.png'});
  }
  assert(!/Yenidən al|Problem bildir|undefined|null/.test(await page.locator('#browserOrders').innerText()));assert.deepEqual(errors,[]);await page.close();
 }}finally{await w.close();}
});
