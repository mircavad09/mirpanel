import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import http from 'node:http';
import pg from '../mirpanel-admin/node_modules/pg/lib/index.js';
import {shopFixture} from './shop-test-fixture.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {retainedDeliverySQL} from '../mirpanel-admin/community/completed-refund-units.mjs';
import {adminUnifiedDelivery,deliveryRecords,ownerCodes} from '../mirpanel-admin/community/order-delivery.mjs';
import {scanUnreadableDeliveries} from '../mirpanel-admin/community/delivery-credential-recovery.mjs';
import {refundCompletedOrder} from '../mirpanel-admin/community/completed-order-refund.mjs';
import {createAccountOrders} from '../mirpanel-admin/account-orders.mjs';
import {createPaymentSystem} from '../mirpanel-admin/payment-api.mjs';

process.env.MIRPANEL_CART_V2_TEST='1';
const f=await shopFixture(),{pool,id,method}=f;
const independent=new pg.Pool({...f.connection,options:'-c search_path=mirpanel_community,public'});
const config={supabaseUrl:'https://synthetic.invalid',supabaseSecretKey:'synthetic',receiptsBucket:'synthetic',
 encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')};
const security=createPaymentSecurity(config);
const email='numune@example.com',password='Test-Pass-123',log={info(){}};
try{
 await pool.query(f.db.read('supabase/migrations/202611090911_fulfillment_cancellation.sql'));
 for(const file of ['subscriptions-migration.sql','netflix-room-stock.sql','netflix-room-renewal.sql','netflix-room-restock.sql'])
  await pool.query(f.db.read('mirpanel-admin/community/'+file));
 const nulls=(await pool.query(`select ${retainedDeliverySQL('o','d')} retained from (select null::jsonb fulfillment_cancellation) o cross join (select gen_random_uuid() id,1 quantity)d`)).rows;
 assert.equal(nulls[0].retained,true);
 async function seed(code,{product='netflix',quantity=1,status='approved',partial=false}={}){
  const order=id(),reservation=id();
  await pool.query(`insert into payment_reservations(id,method_id,product_id,plan_id,amount,idempotency_key,expires_at)
   values($1,$2,$3,'one',5.99,$4,now()+interval '10 minutes')`,[reservation,method,product,id()]);
  await pool.query(`insert into public.payment_orders(id,order_code,product_id,product_title,plan_name,quantity,amount,currency,status,payment_source,payment_confirmed,
   checkout_snapshot,receipt_bucket,receipt_path,receipt_mime,receipt_size,receipt_sha256,reservation_id,method_id,plan_id,consent_accepted,fulfillment_cancellation)
   values($1,$2,$3,'Synthetic product','1 ay',$4,5.99,'AZN',$5,'card',true,'{}','synthetic',$6,'image/png',3,$7,$8,$9,'one',true,$10)`,
   [order,code,product,quantity,status,'synthetic/'+order,'a'.repeat(64),reservation,method,partial?{mode:'completed_refund',full:false,units:[]}:null]);
  await pool.query("insert into community_order_owners values($1,'a')",[order]);
  return order;
 }
 async function delivered(order,fields){
  const delivery=id();
  const cipher=security.encryptSecret(JSON.stringify({id:delivery,order,line:0,message:'Sınaq',...fields}));
  await pool.query("insert into customer_order_deliveries(id,order_id,line_index,quantity,message_cipher,actor) values($1,$2,0,1,$3,'test')",[delivery,order,cipher]);return delivery;
 }
 const normal=await seed('25101'),partial=await seed('25102',{quantity:2,partial:true}),broken=await seed('25103');
 const credentials={email,password};
 const active=await delivered(normal,credentials),activePartial=await delivered(partial,credentials),removed=await delivered(partial,credentials),invalid=await delivered(broken,{});
 const group=id();
 await pool.query('update public.payment_orders set service_expires_on=current_date+28 where id=$1',[normal]);
 await pool.query(`insert into netflix_room_groups(id,fingerprint,account_key,account_cipher,starts_on,ends_on,created_by)
  values($1,'test','test',$2,current_date-1,current_date+29,'test')`,
 [group,security.encryptSecret(JSON.stringify({id:group,email,password}))]);
 await pool.query(`insert into netflix_room_units(id,group_id,account_key,room_name,room_key,pin_cipher,delivery_id)
  values($1,$2,'test','','1','',$3)`,[id(),group,active]);
 await pool.query("update public.payment_orders set fulfillment_cancellation=jsonb_set(fulfillment_cancellation,'{units}',$2) where id=$1",[partial,JSON.stringify([{index:0,ordinal:1,deliveryId:removed}])]);
 let reads=0;
 const api=createAccountOrders({security,store:{},resolve:async()=>({userId:'a',deliveryDatabase:pool,
  page:async()=>(await pool.query('select * from public.payment_orders where id=any($1::uuid[]) order by order_code',[[normal,partial,broken]])).rows,
  deliveries:ids=>deliveryRecords(pool,ids),codes:did=>{reads++;return ownerCodes(pool,'a',did);}})});
 assert.equal((await api.codes({},active)).email,email);
 assert.equal((await api.codes({},activePartial)).email,email);await assert.rejects(api.codes({},removed),{status:404});
 reads=0;
 const listed=await api.list({});
 assert.deepEqual(listed.orders[0].deliveries.map(d=>d.id),[active]);
 assert.equal(listed.deliveryDetails[active].password,password);
 assert.equal(reads,1);
 console.log('PASS: PIN-less Netflix list, bounded credential reads, JSON null and retained partial credentials');
 const pending=await seed('25104');
 const requestId=id();
 await assert.rejects(adminUnifiedDelivery(pool,security,'owner',pending,{requestId,line:0,quantity:1,mode:'credentials',message:'Instruction only'}),{code:'DELIVERY_CREDENTIAL_MISSING'});
 assert.deepEqual(await deliveryRecords(pool,[pending]),[]);
 assert.equal((await adminUnifiedDelivery(pool,security,'owner',pending,null)).status,'preparing');
 assert.equal((await pool.query('select count(*)::int n from customer_order_mail where delivery_id=$1',[requestId])).rows[0].n,0);
 console.log('PASS: invalid credentials roll back delivery and mail');
 const ready=await seed('25105',{product:'ordinary'});
 await pool.query(`update public.payment_orders set checkout_snapshot='{"readyStock":true}' where id=$1`,[ready]);
 const legacy=await delivered(ready,{message:email+'\n'+password});
 assert.equal((await api.codes({},legacy)).text,email+'\n'+password);
 const another=await seed('25106');
 const otherInvalid=await delivered(another,{});
 const state=async()=> (await pool.query(`select
  (select md5(string_agg(to_jsonb(o)::text,',' order by o.id)) from public.payment_orders o) orders,
  (select md5(string_agg(to_jsonb(d)::text,',' order by d.id)) from customer_order_deliveries d) deliveries`)).rows[0];
 const before=await state();
 assert.deepEqual(new Set(await scanUnreadableDeliveries(pool,security,log)),new Set(['25103','25106']));
 assert.deepEqual(new Set(await scanUnreadableDeliveries(independent,security,log)),new Set(['25103','25106']));
 assert.deepEqual(await state(),before);
 console.log('PASS: repeated read-only scan preserves row hashes and accepts legacy text without labels');
 const json=(r,status,body)=>{r.writeHead(status,{'content-type':'application/json'});r.end(JSON.stringify(body));};
 const system=createPaymentSystem({config,json,actorName:'test-owner',loadCatalog:async()=>({products:[]}),store:{},mailer:{},supplierPool:async()=>pool,
  requireAuth:()=>true,requireMutationAuth:(q,r)=>q.headers['x-csrf-token']==='test'||(json(r,403,{}),false),deliveryRecoveryOwner:q=>q.headers['x-role']==='owner',
  readBody:async q=>JSON.parse(await new Promise(resolve=>{let body='';q.on('data',part=>body+=part);q.on('end',()=>resolve(body));}))});
 const server=http.createServer(async(q,r)=>{if(q.headers['x-role']!=='owner')q.adminSession={team:{role:q.headers['x-role']}};if(!await system.handle(q,r))json(r,404,{});});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  const url='http://127.0.0.1:'+server.address().port+'/api/admin/payment-orders/delivery-recovery';
  const request=(role,method,body)=>fetch(url,{method,headers:{'x-role':role,'x-csrf-token':'test'},...(body?{body:JSON.stringify(body)}:{})});
  const input={orderCodes:['25103','25101'],apply:true};
  assert.equal((await fetch(url,{method:'POST',headers:{'x-role':'owner'},body:JSON.stringify(input)})).status,403);
  assert.equal((await request('owner','POST',{orderCodes:['25103']})).status,400);
  for(const role of ['staff','seller'])for(const method of ['GET','POST'])
   assert.equal((await request(role,method,method==='POST'?input:null)).status,403);
  const preview=await request('owner','GET');
  assert.equal(preview.status,200);
  assert.deepEqual(new Set((await preview.json()).orderCodes),new Set(['25103','25106']));
  const applied=await request('owner','POST',input);
  assert.equal(applied.status,200);assert.deepEqual(await applied.json(),{count:1,orderCodes:['25103']});
  assert.deepEqual(await (await request('owner','POST',input)).json(),{count:0,orderCodes:[]});
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
 assert.deepEqual((await deliveryRecords(pool,[another])).map(r=>r.id),[otherInvalid]);
 assert.equal((await pool.query("select status,completed_at from public.payment_orders where id=$1",[broken])).rows[0].status,'approved');
 assert.equal((await api.list({})).orders.find(o=>o.id===broken).status,'preparing');
 assert.equal((await pool.query("select count(*)::int n from public.payment_audit_log where action='order.delivery_credentials_recovered'")).rows[0].n,1);
 console.log('PASS: owner-only recovery, selected order only, one audit record, repeat no-op');
 assert.deepEqual(await deliveryRecords(pool,[broken]),[]);
 await assert.rejects(api.codes({},invalid),{status:404});
 assert.equal((await pool.query('select count(*)::int n from wallet_ledger')).rows[0].n,0);
 const quote=await refundCompletedOrder(pool,'fixture',broken,{quote:true,lines:[{index:0,quantity:1}]});
 const confirmation={previewToken:quote.previewToken,lines:quote.selected,reason:'Sınaq'};
 const refund=await refundCompletedOrder(pool,'fixture',broken,confirmation);
 assert.equal(refund.refundCents,599);
 await assert.rejects(refundCompletedOrder(pool,'fixture',broken,confirmation),{status:409});
 assert.deepEqual((await pool.query("select cents::int from wallet_ledger where kind='purchase_refund'")).rows,[{cents:599}]);
 console.log('PASS: existing refund 599, repeat 409');
}finally{await independent.end();await f.close();}
