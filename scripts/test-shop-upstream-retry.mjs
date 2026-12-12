// /quote ECONNRESET: idempotent reads retry on a fresh connection (100/300/800 ms), purchases never do. Synthetic only.
import assert from 'node:assert/strict';
import {handleShop} from '../mirpanel-admin/shop-http.mjs';
const reset=()=>Object.assign(Error('read ECONNRESET'),{code:'ECONNRESET'});
const logs=[],origWarn=console.warn,origErr=console.error;
console.warn=(...a)=>logs.push(a.join(' '));console.error=(...a)=>logs.push(a.join(' '));
const call=async(shop,path,method='POST',body={items:[{productId:'qa',planIndex:0,quantity:1}]})=>{
 let out;const res={setHeader(){},writeHead(){},end(){}};
 try{await handleShop({req:{method,headers:{}},res,url:new URL('https://mirpanel.test/api/payments/shop'+path),shop,browserOrders:{read:()=>null,ensure:()=>'owner'},security:{},readBody:async()=>body,store:{},config:{},json:(q,r,s,v)=>{out={status:s,value:v};},rate:async()=>{}});}
 catch(e){out={status:e.status,error:e.message};}
 return out;
};
try{
 // (a) first socket reset, second attempt succeeds -> quote with balance (card active).
 {let n=0;logs.length=0;const r=await call({quote:async()=>{if(++n===1)throw reset();return {items:[],totalCents:549,balanceCents:600};}},'/quote');
  assert.equal(r.status,200);assert.equal(r.value.balanceCents,600);assert.equal(n,2);
  assert.deepEqual(logs,['SHOP_UPSTREAM_RETRY {"stage":"/quote","attempt":1,"code":"ECONNRESET","causeCode":null}']);}
 // (b) 4 consecutive resets -> 503, three retry logs, then the existing Shop API log.
 {let n=0;logs.length=0;const r=await call({quote:async()=>{n++;throw reset();}},'/quote');
  assert.equal(r.status,503);assert.equal(n,4);
  assert.equal(logs.filter(l=>l.startsWith('SHOP_UPSTREAM_RETRY')).length,3);assert.ok(logs.some(l=>l.startsWith('QUOTE_ERROR_SHAPE {"name":"Error","code":"ECONNRESET"')));
  assert.ok(logs.at(-1).startsWith('Shop API {"stage":"/quote","status":503,"code":"ECONNRESET"}'));
  assert.ok(!logs.some(l=>/549|600|qa/.test(l)),'no amount or ids in logs');}
 // (c) purchase reset is never retried (no idempotency key path).
 for(const path of ['/checkout','/epoint']){let n=0;logs.length=0;
  const r=await call({checkout:async()=>{n++;throw reset();},startProductPayment:async()=>{n++;throw reset();}},path,'POST',{mode:'wallet'});
  assert.equal(r.status,503);assert.equal(n,1,path+' called once');assert.ok(!logs.some(l=>l.startsWith('SHOP_UPSTREAM_RETRY')));}
 // non-transient errors are not retried
 {let n=0;const r=await call({quote:async()=>{n++;throw Object.assign(Error('x'),{status:409});}},'/quote');assert.equal(r.status,409);assert.equal(n,1);}
 // wallet summary read also retries
 {let n=0;const r=await call({wallet:async()=>{if(++n===1)throw Object.assign(Error('s'),{code:'EPIPE'});return {cents:600};}},'/wallet?summary=1','GET');assert.equal(r.status,200);assert.equal(n,2);}
}finally{console.warn=origWarn;console.error=origErr;}
console.log('PASS: reset->retry succeeds, 4 resets -> 503 + SHOP_UPSTREAM_RETRY x3, purchases not retried');
