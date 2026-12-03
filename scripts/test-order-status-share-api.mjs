import assert from 'node:assert/strict';import fs from 'node:fs';
import {receiptFixture} from './receipt-gate-fixture.mjs';import {createPaymentSystem} from '../mirpanel-admin/payment-api.mjs';
const id='00000000-0000-4000-8000-000000000001';let row={id,amount:'24.99',currency:'AZN',status:'completed',payment_confirmed:true,payment_source:'epoint',product_id:'free-fire',product_title:'Free Fire',plan_name:'6160 Almaz',quantity:1,customer_email:'PRIVATE',cost_price_snapshot:'21.78',checkout_snapshot:{image:'https://mirpanel.com/assets/logo.png',detailsCipher:'PRIVATE_SECRET'}};let delivered=true;
const f=await receiptFixture({createSystem:options=>createPaymentSystem({...options,store:{...options.store,getOrder:async()=>row},requireAuth:(req,res)=>{if(req.headers['x-test-role'])return true;options.json(res,401,{error:'Sign in'});return false;},readyStockAllowed:req=>req.headers['x-test-role']==='admin',deliveryCompletions:async()=>delivered?[{id}]:[]})});
const original=globalThis.fetch,bytes=fs.readFileSync('assets/logo.png');let imageReads=0;
globalThis.fetch=async(url,options)=>{if(String(url).startsWith('https://mirpanel.com/')){imageReads++;return new Response(bytes,{headers:{'content-type':'image/png'}});}return original(url,options);};
try{
 const path=f.origin+'/api/admin/payment-orders/'+id;
 assert.equal((await fetch(path+'/status-share')).status,401);assert.equal((await fetch(path+'/status-share',{headers:{'x-test-role':'employee'}})).status,403);
 const read=async()=>{const r=await fetch(path+'/status-share',{headers:{'x-test-role':'admin'}});assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);return r.json();};
 let data=await read();assert.equal(data.title,'Uğurla təhvil verildi!');assert.doesNotMatch(JSON.stringify(data),/PRIVATE|cost|email|orderCode|detailsCipher/);
 delivered=false;assert.equal((await read()).title,'Yeni sifariş!');row={...row,status:'reviewing',payment_confirmed:false};assert.equal((await read()).title,'Ödəniş gözlənilir');
 const img=await fetch(path+'/share-image?item=logo',{headers:{'x-test-role':'admin'}});assert.equal(img.status,200);assert.equal(Buffer.compare(Buffer.from(await img.arrayBuffer()),bytes),0);
 row.checkout_snapshot.image='https://mirpanel.com/uploads/products/example.png?v=1796243281982';assert.equal((await fetch(path+'/share-image?item=0',{headers:{'x-test-role':'admin'}})).status,200);
 row.checkout_snapshot.image='https://private.example/secret';assert.equal((await fetch(path+'/share-image?item=0',{headers:{'x-test-role':'admin'}})).status,404);assert.equal(imageReads,2);
 assert.equal(f.state.orderCalls,0);assert.equal(f.state.reservationCalls,0);console.log(JSON.stringify({passed:13,authenticated:true,allowlist:true,noPayments:true}));
}finally{globalThis.fetch=original;await new Promise(r=>f.server.close(r));}
