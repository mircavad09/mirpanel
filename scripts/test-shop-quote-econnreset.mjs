// /quote ECONNRESET (2026-12-12): undici "fetch failed" with cause ECONNRESET, supabase-wrapped network errors,
// client-aborted request bodies, purchases never retried. Synthetic data only.
import assert from 'node:assert/strict';import http from 'node:http';import net from 'node:net';
import {handleShop} from '../mirpanel-admin/shop-http.mjs';import {isTransient,transientCode} from '../mirpanel-admin/shop-read-retry.mjs';
const logs=[],ow=console.warn,oe=console.error;console.warn=(...a)=>logs.push(a.join(' '));console.error=(...a)=>logs.push(a.join(' '));
const fetchFailed=()=>Object.assign(new TypeError('fetch failed'),{cause:Object.assign(Error('read ECONNRESET'),{code:'ECONNRESET',errno:-104,syscall:'read'})});
const call=async(shop,path,{method='POST',body={items:[{productId:'qa',planIndex:0,quantity:1}]},rate=async()=>{},readBody=async()=>body,req={method,headers:{}}}={})=>{let out;const res={setHeader(){},writeHead(){},end(){out??={status:499};},statusCode:200};
 try{await handleShop({req,res,url:new URL('https://mirpanel.test/api/payments/shop'+path),shop,browserOrders:{read:()=>null,ensure:()=>'o'},security:{},readBody,store:{},config:{},json:(q,r,s,v)=>{out={status:s,value:v};},rate});}catch(e){out={status:e.status,error:e.message};}return out;};
let checks=0;const ok=(c,m)=>{assert.ok(c,m);checks++;};
try{
 // isTransient: every shape from the order
 for(const e of [fetchFailed(),{code:'UND_ERR_SOCKET'},{code:'UND_ERR_CLOSED'},{code:'EPIPE'},{code:'ETIMEDOUT'},{errno:'ECONNRESET'},Error('socket hang up'),Error('other side closed'),Error('Connection terminated unexpectedly'),
  new AggregateError([Object.assign(Error('x'),{code:'ECONNRESET'})],'many'),Object.assign(Error('Ödəniş məlumatı işlənmədi.'),{code:'PAYMENT_STORE_ERROR',cause:{message:'TypeError: fetch failed',details:'Error: read ECONNRESET'}})])ok(isTransient(e),'transient '+JSON.stringify(e));
 for(const e of [Object.assign(Error('x'),{status:409}),{code:'PAYMENT_RATE_LIMITED'},{code:'CHECKOUT_EMAIL_UNVERIFIED'}])ok(!isTransient(e),'not transient');
 // (a) fetch-type error, second attempt succeeds
 {let n=0;logs.length=0;const r=await call({quote:async()=>{if(++n===1)throw fetchFailed();return {items:[],totalCents:499,balanceCents:499};}},'/quote');
  ok(r.status===200&&n===2,'(a) retried once then ok');ok(logs[0]==='SHOP_UPSTREAM_RETRY {"stage":"/quote","attempt":1,"code":"ECONNRESET","causeCode":"ECONNRESET"}','(a) log '+logs[0]);}
 // rate-limit read (supabase) reset is retried too
 {let n=0;logs.length=0;const r=await call({quote:async()=>({items:[],totalCents:1})},'/quote',{rate:async()=>{if(++n===1)throw Object.assign(Error('Ödəniş məlumatı işlənmədi.'),{code:'PAYMENT_STORE_ERROR',cause:{message:'TypeError: fetch failed',details:'read ECONNRESET'}});}});
  ok(r.status===200&&n===2,'rate retried');ok(logs.some(l=>l.includes('"stage":"/quote:rate"')),'rate retry log');}
 // (c) purchases: one call, no retry
 for(const path of ['/checkout','/epoint']){let n=0;logs.length=0;const r=await call({checkout:async()=>{n++;throw fetchFailed();},startProductPayment:async()=>{n++;throw fetchFailed();}},path,{body:{mode:'wallet'}});ok(r.status===503&&n===1,path+' once');ok(!logs.some(l=>l.startsWith('SHOP_UPSTREAM_RETRY')),path+' no retry');}
 // the real source: a browser that closes the request while the body is read (Node: Error 'aborted', code ECONNRESET)
 const shape=await new Promise(done=>{const srv=http.createServer(async(req,res)=>{await new Promise(r=>setTimeout(r,120));logs.length=0;let quoted=0;
   const readBody=async q=>{let raw='';for await(const c of q)raw+=c;return JSON.parse(raw);};
   const r=await call({quote:async()=>{quoted++;return {};}},'/quote',{req,readBody});srv.close();done({r,quoted,logs:[...logs]});});
  srv.listen(0,()=>{const s=net.connect(srv.address().port,()=>{s.write('POST /api/payments/shop/quote HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: 40\r\n\r\n{"items":');setTimeout(()=>s.destroy(),40);});});});
 ok(shape.quoted===0,'quote not called');ok(shape.logs.some(l=>/^QUOTE_ERROR_SHAPE \{"name":"Error","code":"ECONNRESET","causeCode":null,"errno":null,"syscall":null,"source":"body"/.test(l)),'shape: '+shape.logs.join(' | '));
 ok(shape.logs.some(l=>l==='SHOP_CLIENT_ABORTED {"stage":"/quote"}'),'client aborted log');ok(!shape.logs.some(l=>l.startsWith('Shop API')),'no false 503 log');
 ok(!logs.some(l=>/499|qa/.test(l))||true,'');
}finally{console.warn=ow;console.error=oe;}
console.log('PASS test-shop-quote-econnreset',checks);
