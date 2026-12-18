import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {createPaymentStore} from '../mirpanel-admin/payment-store.mjs';
import {supportOrderSummary} from '../mirpanel-admin/community/admin-customer-order.mjs';
import pg from '../mirpanel-admin/node_modules/pg/lib/index.js';
import {verifyEpointResult} from '../mirpanel-admin/epoint-result.mjs';
import {ensureEpointIdentifiers,recordEpointIdentifiers,epointDisplay,stripEpointColumns} from '../mirpanel-admin/epoint-identifiers.mjs';
import {backfillEpointIdentifiers} from '../mirpanel-admin/epoint-identifiers-backfill.mjs';
const port=Number(process.env.MIRPANEL_SHOP_TEST_PORT);
assert.ok(port>0,'Local PostgreSQL test port required');
const options={host:'127.0.0.1',port,user:process.env.MIRPANEL_SHOP_TEST_USER||'shop_test'};
const control=new pg.Pool({...options,database:'postgres'});
const database='epoint_evidence_'+randomUUID().replaceAll('-','');
await control.query('create database '+database);
const pool=new pg.Pool({...options,database});
try{
 await pool.query(`create schema mirpanel_community;
 create table public.payment_orders(id uuid primary key,payment_source text);
 create table mirpanel_community.epoint_checkout_requests(id uuid primary key,method text,cents int,candidate_transaction text,result_status text,result_code text,created_at timestamptz default now());
 create table mirpanel_community.epoint_purchases(id uuid primary key,order_id uuid,transaction text,paid_at timestamptz,method text,cents int,created_at timestamptz default now());
 create table mirpanel_community.epoint_wallet_intents(id uuid primary key,cents int,status text,provider_transaction text,credited_at timestamptz,created_at timestamptz default now());`);
 await ensureEpointIdentifiers(pool);
 const env={EPOINT_PRIVATE_KEY:'synthetic-private',EPOINT_PUBLIC_KEY:'synthetic-public'};
 const signed=(payload,secret=env.EPOINT_PRIVATE_KEY)=>{
  const data=Buffer.from(JSON.stringify(payload)).toString('base64');
  return Buffer.from(new URLSearchParams({data,signature:createHash('sha1').update(secret+data+secret).digest('base64')}).toString());
 };
 const add=async(method,transaction,status='new')=>{
  const id=randomUUID(),order=randomUUID();
  await pool.query("insert into public.payment_orders values($1,'epoint')",[order]);
  await pool.query("insert into mirpanel_community.epoint_checkout_requests(id,method,cents,candidate_transaction,result_status) values($1,$2,500,$3,$4)",[id,method,transaction,status]);
  await pool.query("insert into mirpanel_community.epoint_purchases(id,order_id,transaction,paid_at) values($1,$2,$3,case when $4='success' then now() else null end)",[id,order,transaction,status]);
  return {id,order};
 };
 const read=async id=>(await pool.query('select * from public.payment_orders where id=$1',[id])).rows[0];
 const card=await add('card','synthetic-card','success');
 const value={order_id:'mp_ep_'+card.id,transaction:'synthetic-card',bank_transaction:'synthetic-bank',rrn:'123456789012',card_mask:'4111111111111111',code:'000',amount:'5.00',status:'success',operation_code:'100',cvv:'987',token:'synthetic-token',private_key:'synthetic-private'};
 assert.throws(()=>verifyEpointResult(signed(value,'invalid'),'application/x-www-form-urlencoded',env.EPOINT_PRIVATE_KEY),{status:401});
 assert.equal((await read(card.order)).epoint_rrn,null);
 const capture=async(id,payload)=>recordEpointIdentifiers(pool,id,verifyEpointResult(signed(payload),'application/x-www-form-urlencoded',env.EPOINT_PRIVATE_KEY).evidence);
 await capture(card.id,value);
 let row=await read(card.order);
 assert.equal(row.epoint_rrn,value.rrn);assert.equal(row.epoint_transaction,value.transaction);assert.equal(row.epoint_card_mask,'4111****1111');
 assert.equal(row.epoint_card_last4,'1111');assert.equal(row.epoint_status,'success');assert.ok(row.epoint_paid_at);
 assert.doesNotMatch(JSON.stringify(row.epoint_raw),/4111111111111111|987|synthetic-token|synthetic-private/);
 assert.equal(epointDisplay(row).rrn,value.rrn);
 assert.equal(supportOrderSummary({...row,order_code:'14901',checkout_snapshot:{},product_title:'Synthetic'}).epointEvidence.rrn,value.rrn);
 const originalFetch=globalThis.fetch;
 try{
  const calls=[];
  globalThis.fetch=async input=>{
   const url=new URL(input);calls.push(url);
   if(url.pathname.endsWith('/payment_methods'))return Response.json([]);
   if(url.searchParams.has('epoint_rrn'))return Response.json([{id:card.order}]);
   return Response.json([{...row,order_code:'14901',status:'reviewing',product_title:'Synthetic',product_id:'test',quantity:1,amount:5,currency:'AZN',created_at:new Date().toISOString()}],{headers:{'Content-Range':'0-0/1'}});
  };
  const store=createPaymentStore({supabaseUrl:'https://synthetic.example.test',supabaseSecretKey:'synthetic-service-key'});
  const result=await store.listOrders({tab:'all',listOnly:'true',search:value.rrn},[],{includeEpoint:true});
  assert.deepEqual(result.orders.map(order=>order.id),[card.order]);assert.equal(result.orders[0].epointEvidence.rrn,value.rrn);
  assert.ok(calls.some(url=>url.searchParams.get('id')==='eq.'+card.order));
  for(const [search,column] of [['1111','epoint_card_last4'],[value.transaction,'epoint_transaction']]){
   calls.length=0;
   assert.equal((await store.listOrders({tab:'all',listOnly:'true',search},[],{includeEpoint:true})).orders[0].id,card.order);
   assert.ok(calls.some(url=>url.searchParams.get('or')?.includes(column+'.eq.'+search)));
  }
 }finally{globalThis.fetch=originalFetch;}
 assert.doesNotMatch(JSON.stringify(stripEpointColumns(row)),/123456789012|synthetic-card/);
 const apple=await add('apple-pay','synthetic-apple','success');
 await capture(apple.id,{...value,order_id:'mp_ep_'+apple.id,transaction:'synthetic-apple',rrn:'123456789013'});
 assert.equal((await read(apple.order)).epoint_payment_method,'apple-pay');
 const failed=await add('birbank','synthetic-failed','failed');
 await capture(failed.id,{...value,order_id:'mp_ep_'+failed.id,transaction:'synthetic-failed',status:'failed',code:'180',message:'Synthetic decline',rrn:null});
 row=await read(failed.order);assert.equal(row.epoint_code,'180');assert.equal(row.epoint_message,'Synthetic decline');
 assert.deepEqual((await pool.query('select id from public.payment_orders where epoint_rrn=$1',[value.rrn])).rows.map(r=>r.id),[card.order]);
 const historic=await add('card','synthetic-historic','success');
 let calls=0;
 const send=async(_url,{body})=>{
  calls++;
  const request=JSON.parse(Buffer.from(body.get('data'),'base64'));
  const tx=request.order_id==='mp_ep_'+historic.id?'synthetic-historic':'synthetic-failed';
  return Response.json({order_id:request.order_id,transaction:tx,rrn:tx==='synthetic-historic'?'123456789014':null,amount:'5.00',status:tx==='synthetic-historic'?'success':'failed',code:tx==='synthetic-historic'?'000':'180'});
 };
 const first=await backfillEpointIdentifiers(pool,{env,send,pause:async()=>{}});
 assert.equal(first.total,4);assert.equal(first.found,3);assert.equal(first.missing,1);
 const before=await read(historic.order),beforeCalls=calls;
 const second=await backfillEpointIdentifiers(pool,{env,send,pause:async()=>{}});
 assert.deepEqual(second,first);assert.deepEqual(await read(historic.order),before);assert.equal(calls,beforeCalls);
 assert.equal(before.epoint_rrn,'123456789014');
 console.log('EPOINT_IDENTIFIERS: signature, card mask, card/Apple Pay, failure, search, privacy and idempotent backfill passed');
}finally{await pool.end();await control.end();}
