import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {createAccountOrders} from '../mirpanel-admin/account-orders.mjs';
import {customerOrderInputs} from '../mirpanel-admin/customer-order-inputs.mjs';
import {onRequest as proxy} from '../functions/api/payments/[[path]].js';
const security=createPaymentSecurity({encryptionKey:crypto.randomBytes(32).toString('base64'),tokenSecret:crypto.randomBytes(32).toString('base64')});
const id='12345678-1234-4234-8234-000000000001';
const catalog={products:[{id:'spotify',title:'Spotify',formFields:[{key:'old_email',label:'Hesabın e-poçtu',type:'email'},{key:'legacy_pass',label:'Hesabın şifrəsi',type:'password'}]},{id:'future',title:'Gələcək məhsul',formFields:[{key:'identifier',label:'Müştərinin aktivləşdirmə məlumatı',type:'text'}]}]};
const values={old_email:'product-email@example.test',legacy_pass:'synthetic-product-only'};
const item={productId:'spotify',title:'Spotify',planName:'1 ay',quantity:1,unitCents:549,fields:catalog.products[0].formFields,detailsCipher:security.encryptSecret(JSON.stringify(values))};
const order={id,user_id:'owner',order_code:'TEST-1',status:'cancelled',payment_confirmed:true,email:'registration-not-the-product@example.test',product_id:'spotify',product_title:'Spotify',plan_name:'1 ay',checkout_snapshot:{cartVersion:2,items:[item]},fulfillment_cancellation:{full:true,lines:[{index:0,quantity:1}],refundStatus:'wallet_refunded',refundCents:549,reason:'Sınaq'}};
let reads=0;
const api=createAccountOrders({security,store:{},resolve:async req=>req.user?{userId:req.user,catalog:async()=>catalog,owned:async key=>{reads++;return req.user==='owner'&&key===id?order:null;},page:async()=>req.user==='owner'?[order]:[],deliveries:async()=>[]}:null});
await assert.rejects(()=>api.inputs({},id),e=>e.status===401);
await assert.rejects(()=>api.inputs({user:'other'},id),e=>e.status===404);
const data=await api.inputs({user:'owner'},id);
assert.equal(data.lines[0].fields[0].value,values.old_email);
assert.equal(data.lines[0].fields[0].label,'Hesabın e-poçtu');
assert.equal(data.lines[0].fields[1].sensitive,true);
assert.equal(data.lines[0].fields[1].value,undefined);
const reveal={line:0,key:'legacy_pass'};
assert.equal((await api.inputs({user:'owner'},id,reveal)).lines[0].fields[0].value,values.legacy_pass);
await assert.rejects(()=>api.inputs({user:'other'},id,reveal),{status:404});
await assert.rejects(()=>api.inputs({},id,reveal),{status:401});
assert(!JSON.stringify(data).includes(values.legacy_pass));
assert(!JSON.stringify(data).includes(order.email));
const list=await api.list({user:'owner'});
assert.equal(list.orders[0].cancellation.full,true);
assert(!JSON.stringify(list).includes(values.old_email));assert(!JSON.stringify(list).includes(values.legacy_pass));
assert.equal(customerOrderInputs({...order,checkout_snapshot:{}},security)[0].fields.length,0);
const future={productId:'future',detailsCipher:security.encryptSecret(JSON.stringify({identifier:'000408'}))};
assert.equal(customerOrderInputs({...order,checkout_snapshot:future},security)[0].fields.length,0);
const saved={...item,fields:[{key:'old_email',label:'Sifarişdəki e-poçt',type:'email'},{key:'legacy_pass',label:'Məhsul şifrəsi',type:'password'}]};
assert.equal(customerOrderInputs({...order,checkout_snapshot:saved},security)[0].fields[0].label,'Sifarişdəki e-poçt');
assert.equal(customerOrderInputs({...order,checkout_snapshot:{fields:item.fields,detailsCipher:'broken'}},security)[0].unavailable,true);
const mix={...order,checkout_snapshot:{cartVersion:2,items:[item,{productId:'netflix'},{
 productId:'netflix',renewalKind:'existing',fields:[{key:'roomName',label:'Otağın adı'},{key:'roomCode',label:'Otaq kodu',digits:4}],
 detailsCipher:security.encryptSecret(JSON.stringify({roomName:'Otaq 2',roomCode:'9475',unknown:'skip-me'}))
}]}};
const lines=customerOrderInputs(mix,security);
assert.deepEqual(lines.map(l=>l.fields.map(f=>f.value)),[[values.old_email,undefined],[],['Otaq 2',undefined]]);
assert(!JSON.stringify(lines).includes('9475'));
assert.equal(customerOrderInputs(mix,security,{line:2,key:'roomCode'})[2].fields[0].value,'9475');
assert.equal(customerOrderInputs(mix,security,{line:0,key:'old_email'})[0].fields.length,0);
Object.assign(order,{status:'reviewing',payment_confirmed:true,fulfillment_cancellation:null});
assert.deepEqual((await api.inputs({user:'owner'},id)).lines,data.lines);
const fetchBefore=globalThis.fetch;let calls=0;
try{
 globalThis.fetch=async(_url,options)=>{calls++;assert(!options.headers.has('Authorization'));return Response.json(data,{headers:{'Cache-Control':'private, no-store'}});};
 const req=new Request('https://mirpanel.com/api/payments/my-orders/'+id+'/inputs',{headers:{Cookie:'__Secure-mirpanel_owner.session_token=synthetic',Origin:'https://mirpanel.com'}});
 const result=await proxy({request:req});assert.equal(result.status,200);assert(result.headers.get('Cache-Control').includes('no-store'));
 assert.equal((await result.json()).orderId,id);
 const cross=await proxy({request:new Request(req.url,{headers:{'Sec-Fetch-Site':'cross-site'}})});assert.equal(cross.status,403);
 const denied=await proxy({request:new Request(req.url,{method:'POST'})});assert.equal(denied.status,404);assert.equal(calls,1);
}finally{globalThis.fetch=fetchBefore;}
console.log(JSON.stringify({ownerScope:true,otherUser404:true,anonymous401:true,noProfileFallback:true,encryptedSnapshot:true,legacyAndFutureFields:true,listContainsNoInputs:true,privateProxy:true,mutations:0,reads}));
