import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {randomUUID,randomBytes} from 'node:crypto';
import pg from '../mirpanel-admin/node_modules/pg/lib/index.js';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {adminScheduledRenewals,createScheduledRenewalWorker,releaseScheduledRenewal,repairSelectedRenewals,scanRenewalRepair} from '../mirpanel-admin/community/scheduled-renewals.mjs';
import {adminPendingDeliveries,ownerCodes} from '../mirpanel-admin/community/order-delivery.mjs';
import {subscriptionExpired} from '../mirpanel-admin/community/subscription-expiry.mjs';
import {orderPresentation} from '../order-card-presentation.mjs';
import {signature} from '../mirpanel-admin/employee-security.mjs';
import {planKey} from '../mirpanel-admin/payment-profit.mjs';
import {sellerFinanceSchema} from '../mirpanel-admin/team/seller-finance.mjs';
import {createTeamHttp} from '../mirpanel-admin/team/team-http.mjs';
import {queueSubscriptionReminders,resolveSubscriptionReminder} from '../mirpanel-admin/community/subscription-reminders.mjs';
import {sendNetflixReminders} from '../mirpanel-admin/community/netflix-registry.mjs';
import {drainReadyStock} from '../mirpanel-admin/community/ready-stock.mjs';
const port=Number(process.env.MIRPANEL_SHOP_TEST_PORT);
assert(Number.isInteger(port)&&port>1024&&port<65536,'Set the isolated PostgreSQL test port');
const cfg={host:'127.0.0.1',port,user:process.env.MIRPANEL_SHOP_TEST_USER||'shop_test',options:'-c search_path=mirpanel_community,public -c statement_timeout=4000',connectionTimeoutMillis:2000};
const database='mirpanel_renewal_transition_'+randomBytes(6).toString('hex');
const control=new pg.Client({...cfg,database:'postgres'});
await control.connect();
try{await control.query('create database '+database);}finally{await control.end();}
const pool=new pg.Pool({...cfg,database});
const S='mirpanel_community.';
const security=createPaymentSecurity({encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')});
const plan={label:'7 gün',price:2,durationDays:7};
const catalog={products:[{id:'capcut',title:'CapCut',plans:[plan]},{id:'spotify',title:'Spotify',plans:[plan]},
 {id:'prime',title:'Synthetic Prime',plans:[plan]}]};
const sig=signature(plan),key=planKey(plan,0);
try{
 await pool.query(`
  create schema mirpanel_community;
  create table "user"(id text primary key,"emailVerified" boolean,name text,email text);
  create table community_member_numbers(user_id text primary key,member_number int);
  create table owner_identity(id boolean primary key,user_id text);
  create table community_profiles(user_id text,blocked boolean,ban_until timestamptz);
  create table community_order_owners(order_id uuid primary key,user_id text);
  create table wallet_ledger(cents bigint);
  create table shop_checkouts(id uuid primary key,owner_hash text,state text,main_reservation_id uuid,main_checkout_key uuid,expires_at timestamptz,order_id uuid,user_id text,request_id uuid,mode text,input jsonb,created_at timestamptz default clock_timestamp());
  create table subscription_renewals(checkout_id uuid,user_id text,source_id uuid,base_expires_on date,expires_on date,order_id uuid,line_index int);
  create table shop_lines(checkout_id uuid,position int,reservation_id uuid,checkout_key uuid,product_id text,plan_id text,title text,plan_name text,image text,unit_cents bigint,snapshot jsonb,order_id uuid);
  create table public.payment_orders(id uuid primary key,order_code text,reservation_id uuid,method_id uuid,product_id text,product_title text,plan_id text,plan_name text,amount numeric,currency text,consent_accepted boolean,payment_source text,payment_confirmed boolean,quantity int,checkout_snapshot jsonb,status text default 'reviewing', created_at timestamptz default clock_timestamp(),completed_at timestamptz,service_expires_on date,duration_months int);
  create table public.payment_reservations(id uuid default gen_random_uuid() primary key,method_id uuid,product_id text,plan_id text,amount numeric,currency text,idempotency_key uuid,checkout_key uuid,expires_at timestamptz,capacity_shadow boolean,cart_parent_reservation_id uuid,status text);
  create table public.payment_order_number_counter(id boolean primary key,last_number int);
  create table public.browser_order_owners(order_id uuid primary key,token_hash text);
  create table public.payment_audit_log(actor_type text,actor_ref text,action text,entity_type text,entity_id text,metadata jsonb);
  create table customer_order_deliveries(id uuid primary key,order_id uuid,line_index int,quantity int,message_cipher text,actor text,delivered_at timestamptz default clock_timestamp());
  create table customer_order_mail(event_key text primary key,order_id uuid,delivery_id uuid);
  create table ready_stock_release(id boolean primary key,enabled boolean);
  create table ready_stock_plans(product_id text,plan_key text,plan_signature text,auto_wallet boolean);
  create table ready_stock_units(id uuid primary key,product_id text,plan_key text,plan_signature text,message_cipher text,delivery_id uuid,batch_id uuid,created_at timestamptz default clock_timestamp());
  create table ready_stock_batches(id uuid primary key,actor text);
  create table team_accounts(id uuid primary key,role text);
  create table seller_balance_ledger(id bigint generated always as identity primary key,
   seller_id uuid,kind text,amount_cents bigint,balance_after_cents bigint,ref_key text unique,order_id uuid,product_id text,
   plan_id text,quantity int,unit_cents bigint,note text,receipt_path text,actor_id uuid,description text,request_hash text);
  create table ready_stock_product_messages(product_id text primary key,message_cipher text);
  create function public.inventory_snapshot() returns jsonb language sql as $$select '[]'::jsonb$$;
  create function public.payment_baku_date() returns date language sql as $$select (now() at time zone 'Asia/Baku')::date$$;
  insert into "user" values('fixture',true,'Synthetic Customer Sentinel','numune@example.com');
  insert into community_member_numbers values('fixture',99991);
  insert into owner_identity values(true,'fixture-owner');
  insert into public.payment_order_number_counter values(true,1000);
  insert into ready_stock_release values(true,true);
  insert into wallet_ledger values(-200),(-200),(-200),(-200);
 `);
 await pool.query(sellerFinanceSchema);
 const sql=(await readFile('mirpanel-admin/community/scheduled-renewals.sql','utf8')).split(/\r?\n/).filter(l=>!/^\s*(alter|drop|revoke)\b/i.test(l)).join('\n');
 assert(!/\b(?:alter|drop)\b/i.test(sql));
 await pool.query(sql);
 const fund=async (productId,method,delay)=>{
  const id=randomUUID(),checkout=randomUUID(),source=randomUUID();
  const item={title:productId,planName:plan.label,image:'',productId,unitCents:200,quantity:1,planIndex:0,sourcePlanKey:key,durationDays:7};
  await pool.query("insert into shop_checkouts(id,owner_hash,state) values($1,'fixture','submitted')",[checkout]);
  await pool.query(`insert into scheduled_renewals(id,user_id,request_id,source_id,source_order_code,source_line,source_unit,base_expires_on,due_at,product_id,plan_key,plan_index,plan_signature,snapshot,period_unit,period_count,method,mode,cents,consent_at,checkout_id,state)
   values($1,'fixture',$2,$3,'999',1,1,current_date,clock_timestamp()+($4*interval '1 second'),$5,$6,0,$7,$8,'days',7,$9,'prepaid',200,clock_timestamp(),$10,'paid_waiting')`,[id,randomUUID(),source,delay,productId,key,sig,item,method,checkout]);
  return id;
 };
 const release=(id,options)=>releaseScheduledRenewal(pool,catalog,()=>security,id,options);
 const row=async id=>(await pool.query('select r.*,o.checkout_snapshot from scheduled_renewals r left join public.payment_orders o on o.id=r.new_order_id where r.id=$1',[id])).rows[0];
 const unit=randomUUID(),seller=randomUUID(),batch=randomUUID();
 await pool.query("insert into team_accounts values($1,'seller')",[seller]);
 await pool.query('insert into ready_stock_batches values($1,$2)',[batch,'team-seller:'+seller]);
 await pool.query("insert into seller_plan_prices(account_id,product_id,plan_signature,sell_usd,cost_usd) values($1,'capcut',$2,3,2)",[seller,sig]);
 await pool.query("insert into seller_balance_ledger(seller_id,kind,amount_cents,balance_after_cents,ref_key) values($1,'topup',1000,1000,'seed')",[seller]);
 await pool.query("insert into ready_stock_plans values('capcut',$1,$2,false)",[key,sig]);
 await pool.query("insert into ready_stock_product_messages values('capcut',$1)",[security.encryptSecret(JSON.stringify({productId:'capcut',message:'Sample instructions'}))]);
 await pool.query("insert into ready_stock_units(id,product_id,plan_key,plan_signature,message_cipher,batch_id) values($1,'capcut',$2,$3,$4,$5)",[unit,key,sig,security.encryptSecret(JSON.stringify({id:unit,scope:['capcut',key,sig],account:{email:'numune@example.com',password:'Test-Pass-123'}})),batch]);
 const stocked=await fund('capcut','new_account',60); assert.equal(await release(stocked),undefined);
 await pool.query("update scheduled_renewals set due_at=clock_timestamp() where id=$1",[stocked]);
 assert.equal((await Promise.all([release(stocked),release(stocked)])).filter(Boolean).length,1);
 const completed=await row(stocked);
 assert.equal(completed.state,'delivered');
 assert.equal((await pool.query('select count(*)::int n from customer_order_deliveries where order_id=$1',[completed.new_order_id])).rows[0].n,1);
 assert.equal((await pool.query('select count(*)::int n from customer_order_mail where order_id=$1',[completed.new_order_id])).rows[0].n,1);
 assert.deepEqual((await pool.query('select amount_cents,balance_after_cents from seller_balance_ledger where order_id=$1',[completed.new_order_id])).rows,[{amount_cents:'-300',balance_after_cents:'700'}]);
 console.log('T1 PostgreSQL PASS');
 const shortage=await fund('capcut','new_account',0);await release(shortage);
 assert.equal((await row(shortage)).checkout_snapshot.renewalQueueReason,'stock_unavailable');console.log('T2 PostgreSQL PASS');
 const own=await fund('spotify','operator',0);await release(own);
 assert.equal((await row(own)).checkout_snapshot.renewalQueueReason,'due');console.log('T3 PostgreSQL PASS');
 const early=await fund('capcut','new_account',60);
 await assert.rejects(release(early,{early:true}),{status:403});
 await assert.rejects(release(early,{early:true,actor:'fixture'}),{status:403});
 assert.equal(await release(early,{early:true,actor:'fixture-owner'}),true);
 assert.equal(await release(early),undefined);
 assert.equal((await row(early)).state,'awaiting_delivery');
 assert.equal((await row(early)).checkout_snapshot.items[0].sourcePlanKey,undefined);
 assert.equal((await pool.query('select count(*)::int n from public.payment_orders')).rows[0].n,4);
 assert.equal((await pool.query('select count(*)::int n from wallet_ledger')).rows[0].n,4);
 console.log('T4 PostgreSQL PASS');
 // Synthetic paid cart order: the worker must reuse the original order and
 // exact plan. This also exercises server-side allowed-product filtering.
 const checkout=randomUUID(),order=randomUUID(),source=randomUUID(),primeUnit=randomUUID();
 const due=new Date(Date.now()+60000).toISOString(),base=due.slice(0,10);
 const savedItem={productId:'prime',title:'Synthetic Prime',planName:plan.label,quantity:1,unitCents:200,planIndex:0,sourcePlanKey:key,durationDays:7,
  renewalKind:'new-account',scheduledNewAccount:true,renewalSourceId:source,renewalOrderCode:'999',renewalDueAt:due,renewalBaseExpiresOn:base,renewalTimingVersion:1,paidRenewalSchedule:true};
 await pool.query("insert into ready_stock_plans values('prime',$1,$2,false)",[key,sig]);
 await pool.query("insert into ready_stock_units(id,product_id,plan_key,plan_signature,message_cipher,batch_id) values($1,'prime',$2,$3,$4,$5)",
 [primeUnit,key,sig,security.encryptSecret(JSON.stringify({id:primeUnit,scope:['prime',key,sig],account:{email:'numune@example.com',password:'Test-Pass-123'}})),batch]);
 await pool.query(`insert into public.payment_orders(id,order_code,product_id,product_title,plan_name,amount,payment_confirmed,quantity,checkout_snapshot)
  values($1,'25001','__cart__','Synthetic Prime','7 gün',2,true,1,$2)`,[order,{cartVersion:2,items:[savedItem]}]);
 await pool.query("insert into community_order_owners values($1,'fixture')",[order]);
 await pool.query("insert into shop_checkouts(id,owner_hash,state,order_id,user_id,request_id) values($1,'fixture','submitted',$2,'fixture',$3)",[checkout,order,randomUUID()]);
 await pool.query("insert into shop_lines(checkout_id,position,product_id,plan_id,snapshot,order_id) values($1,0,'prime','0',$2,$3)",[checkout,{...savedItem,signature:sig},order]);
 assert.deepEqual(await adminPendingDeliveries(pool,[order]),[]);
 const worker=()=>createScheduledRenewalWorker(pool,async()=>catalog,()=>security);
 await worker().wake();
 const linked=(await pool.query('select id,state,new_order_id from scheduled_renewals where new_order_id=$1',[order])).rows;
 assert.equal(linked.length,1);assert.equal(linked[0].state,'paid_waiting');
 const ownerRows=await adminScheduledRenewals(pool,catalog,{filter:'waiting'},null,{privateRead:true,products:['prime']});
 assert.equal(ownerRows.rows.length,1);assert.equal(ownerRows.rows[0].orderCode,'25001');
 assert.equal(ownerRows.rows[0].stockAvailable,true);
 assert(!Object.keys(ownerRows.rows[0]).some(k=>/customer|email|phone|profit|cents/i.test(k)));
 assert.equal((await adminScheduledRenewals(pool,catalog,{filter:'waiting'},null,{privateRead:true,products:['spotify']})).total,0);
 await pool.query('update scheduled_renewals set due_at=clock_timestamp() where id=$1',[linked[0].id]);
 await Promise.all([worker().wake(),worker().wake()]);
 assert.equal((await row(linked[0].id)).state,'delivered');
 assert.equal((await row(linked[0].id)).new_order_id,order);
 const delivered=(await pool.query('select id from customer_order_deliveries where order_id=$1',[order])).rows;
 assert.equal(delivered.length,1);
 const [ownerDelivery]=await ownerCodes(pool,'fixture',delivered[0].id);
 assert.equal(JSON.parse(security.decryptSecret(ownerDelivery.message_cipher)).email,'numune@example.com');
 assert.equal((await pool.query('select count(*)::int n from public.payment_orders')).rows[0].n,5);
 assert.equal((await pool.query('select count(*)::int n from wallet_ledger')).rows[0].n,4);
 assert.equal(subscriptionExpired({expiresOn:'2026-12-17'},Date.parse('2026-12-17T19:59:59Z')),false);
 assert.equal(subscriptionExpired({expiresOn:'2026-12-17'},Date.parse('2026-12-17T20:00:00Z')),true);
 assert.equal(orderPresentation({paymentConfirmed:true,status:'completed',subscriptionEnded:true},[]).label,'Bitdi');
 console.log('PASS: paid cart reuse, private product scope, no duplicate order/debit, read-only scan and Baku expiry');

 await fund('spotify','operator',120);
 await fund('prime','new_account',120);
 const renewedSpotify=await fund('spotify','operator',-120);
 await pool.query("update scheduled_renewals set state='delivered',expires_at=clock_timestamp()+interval '7 days' where id=$1",[renewedSpotify]);
 for(const [product,code] of [['spotify','25002'],['prime','25003']]){
  const expiredOrder=randomUUID();
  await pool.query(`insert into public.payment_orders(id,order_code,product_id,product_title,plan_name,amount,currency,payment_confirmed,quantity,checkout_snapshot,status,completed_at,service_expires_on)
   values($1,$2,$3,$4,'7 gün',2,'AZN',true,1,'{"durationDays":7}','completed',clock_timestamp()-interval '10 days',current_date-3)`,
  [expiredOrder,code,product,'Synthetic '+product]);
  await pool.query("insert into community_order_owners values($1,'fixture')",[expiredOrder]);
 }
 // Verify the default-deny team route, not just the database projection.
 const privateReads=[];
 const scopedPool={connect:()=>pool.connect(),query:(sql,params)=>{privateReads.push(sql);return pool.query(sql,params);}};
 const fields=['dueAt','expiresAt','image','method','orderCode','paidAt','periodCount','periodUnit','plan','productId','sourceOrderCode','state','status','stockAvailable','title'].sort();
 for(const role of ['staff','seller']){
  const profile={id:randomUUID(),role,version:1,login:'synthetic-'+role,products:role==='seller'?['spotify']:[]};
  const routes=createTeamHttp({
   secret:'synthetic-renewal-session-secret',store:{authenticate:async()=>profile,resolve:async()=>profile},
   renewalRead:(input,products)=>adminScheduledRenewals(scopedPool,catalog,input,null,{privateRead:true,products}),
   readRawBody:async()=>Buffer.from('{}'),sameOrigin:()=>true,
   json:(res,status,body,headers)=>{res.status=status;res.body=body;Object.assign(res.headers,headers);}
  });
  const res={headers:{},setHeader(key,value){this.headers[key]=value;}};
  await routes.handle({method:'POST',url:'/api/team/login',headers:{}},res,'/api/team/login');
  assert.equal(res.status,200);
  const cookie=res.headers['Set-Cookie'].split(';')[0],endpoint='/api/team/order-renewals';
  const repairPath='/api/admin/community/renewals/repair';
  for(const method of ['GET','POST']){
   const denied=await routes.gate({method,url:repairPath,headers:{cookie}},res,repairPath);
   assert.equal(denied.handled,true);
   assert.equal(res.status,403,role+' '+method+' repair deny');
  }
  for(const filter of ['waiting','renewed','unrenewed','delivery']){
   await routes.handle({method:'GET',url:endpoint+'?filter='+filter,headers:{cookie}},res,endpoint);
   assert.equal(res.status,200,role+' '+filter);
   const json=JSON.stringify(res.body);
   assert(!/customer|customerId|member_number|cents|@|Synthetic Customer Sentinel|userId|sourceId|phone|email/i.test(json),role+' '+filter+' leaked a private field');
   assert(res.body.rows.some(r=>r.productId==='spotify'),role+' '+filter+' did not exercise a Spotify row');
   if(role==='staff')assert(res.body.rows.some(r=>r.productId!=='spotify'),filter+' lacks a different product in the fixture');
   else assert(res.body.rows.every(r=>r.productId==='spotify'),filter+' escaped the seller grant');
   for(const entry of res.body.rows)assert.deepEqual(Object.keys(entry).sort(),fields,role+' '+filter+' response shape');
   if(filter==='waiting')assert(res.body.rows.every(r=>r.stockAvailable===false));
  }
 }
 assert(!privateReads.some(sql=>/\bu\.name\b|\bn\.member_number\b/i.test(sql)));
 const ownerHistory=await adminScheduledRenewals(pool,catalog,{filter:'unrenewed'});
 assert(ownerHistory.rows.some(row=>row.sourceOrderCode==='25002'&&row.customer==='Synthetic Customer Sentinel'&&row.customerId===99991));
 console.log('PASS: staff/seller privacy on all four team renewal filters; owner history unchanged');
 const laterUnit=randomUUID();
 await pool.query("insert into ready_stock_units(id,product_id,plan_key,plan_signature,message_cipher) values($1,'capcut',$2,$3,$4)",
 [laterUnit,key,sig,security.encryptSecret(JSON.stringify({id:laterUnit,scope:['capcut',key,sig],message:'Synthetic delivery instructions'}))]);
 const queueConnection=await pool.connect();
 try{
  await queueConnection.query('begin');
  await drainReadyStock(queueConnection,()=>security,{scope:{productId:'capcut',planKey:key,signature:sig}});
  await queueConnection.query('commit');
 }catch(e){await queueConnection.query('rollback');throw e;}finally{queueConnection.release();}
 assert.equal((await row(shortage)).state,'delivered','awaiting renewal leaves the queue when the exact stock SKU arrives');
 assert.equal((await row(own)).state,'awaiting_delivery','operator instruction remains manual');
 const before=JSON.stringify(await row(linked[0].id));
 await pool.query('create table netflix_room_units(delivery_id uuid)');
 await scanRenewalRepair(pool,null);
 assert.equal(JSON.stringify(await row(linked[0].id)),before);
 await assert.rejects(repairSelectedRenewals(pool,catalog,()=>security,'fixture',{apply:true,orderCodes:['25001']}),{status:403});
 assert.deepEqual(await repairSelectedRenewals(pool,catalog,()=>security,'fixture-owner',{apply:true,orderCodes:['25001']}),{results:[]});
 // Real PostgreSQL fixture for the four rows consumed by the owner UI.
 const legacy=async(code,product,days)=>{
  const legacyId=randomUUID(),checkout=randomUUID(),sourceId=randomUUID();
  const timing=(await pool.query(`select clock_timestamp()+$1*interval '1 day' due,
   ((clock_timestamp() at time zone 'Asia/Baku')::date+$1::int)::text expiry`,[days])).rows[0];
  const item={productId:product,title:'Synthetic '+product,planName:plan.label,quantity:1,unitCents:200,planIndex:0,
   sourcePlanKey:key,durationDays:7,renewalKind:'new-account',scheduledNewAccount:true,renewalSourceId:sourceId,
   renewalOrderCode:'999',renewalDueAt:timing.due.toISOString(),renewalBaseExpiresOn:timing.expiry,renewalTimingVersion:1};
  await pool.query(`insert into public.payment_orders(id,order_code,product_id,product_title,plan_name,amount,payment_confirmed,quantity,checkout_snapshot)
   values($1,$2,'__cart__',$3,$4,2,true,1,$5)`,[legacyId,code,item.title,item.planName,{cartVersion:2,items:[item]}]);
  await pool.query("insert into community_order_owners values($1,'fixture')",[legacyId]);
  await pool.query("insert into shop_checkouts(id,owner_hash,state,order_id,user_id,request_id) values($1,'fixture','submitted',$2,'fixture',$3)",[checkout,legacyId,randomUUID()]);
  await pool.query('insert into shop_lines(checkout_id,position,product_id,plan_id,snapshot,order_id) values($1,0,$2,\'0\',$3,$4)',
   [checkout,product,{...item,signature:sig},legacyId]);
  return legacyId;
 };
 const expired=randomUUID(),expiredDelivery=randomUUID();
 await pool.query(`insert into public.payment_orders(id,order_code,product_id,product_title,plan_name,amount,payment_confirmed,quantity,status,service_expires_on)
  values($1,'27001','netflix','Synthetic Netflix','1 ay',2,true,1,'completed',current_date-3)`,[expired]);
 await pool.query("insert into community_order_owners values($1,'fixture')",[expired]);
 await pool.query("insert into customer_order_deliveries(id,order_id,line_index,quantity,message_cipher,actor) values($1,$2,0,1,'fixture','test')",[expiredDelivery,expired]);
 await pool.query('insert into netflix_room_units values($1)',[expiredDelivery]);
 const hasStock=await legacy('27002','prime',-2),noStock=await legacy('27003','capcut',-2),future=await legacy('27004','prime',2);
 const repairUnit=randomUUID();
 await pool.query("insert into ready_stock_units(id,product_id,plan_key,plan_signature,message_cipher) values($1,'prime',$2,$3,$4)",
  [repairUnit,key,sig,security.encryptSecret(JSON.stringify({id:repairUnit,scope:['prime',key,sig],message:'Synthetic delivery instructions'}))]);
 // Run the existing response/body contract over loopback without a production session.
 const ownerServer=createServer(async(req,res)=>{
  try{
   let result;
   if(req.method==='GET')result={rows:await scanRenewalRepair(pool,null)};
   else{
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    result=await repairSelectedRenewals(pool,catalog,()=>security,'fixture-owner',JSON.parse(Buffer.concat(chunks)));
   }
   res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(result));
  }catch(error){res.writeHead(error.status||500);res.end();}
 });
 await new Promise(resolve=>ownerServer.listen(0,'127.0.0.1',resolve));
 try{
 const repairUrl='http://127.0.0.1:'+ownerServer.address().port+'/api/admin/community/renewals/repair';
 const read=await fetch(repairUrl);assert.equal(read.status,200);const {rows:report}=await read.json();
 assert.deepEqual(report.map(({code,issue})=>[code,issue]),[['27001','a'],['27002','b'],['27003','b'],['27004','c']]);
 assert(report.every(r=>Object.keys(r).sort().join(',')==='code,date,issue,plan,product'));
 const apply={apply:true,orderCodes:report.map(r=>r.code)};
 const post=async()=>{const reply=await fetch(repairUrl,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(apply)});assert.equal(reply.status,200);return reply.json();};
 const result=await post();
 assert.deepEqual(result.results,[
  {code:'27001',state:'display_only'},{code:'27002',state:'delivered'},
  {code:'27003',state:'awaiting_delivery'},{code:'27004',state:'paid_waiting'}
 ]);
 const summary=(await pool.query(`select
  (select count(*)::int from scheduled_renewals where new_order_id=any($1::uuid[])) renewals,
  (select count(*)::int from customer_order_deliveries where order_id=$2) deliveries,
  (select count(*)::int from customer_order_mail where order_id=$2) mail_jobs,
  (select count(*)::int from ready_stock_units u join customer_order_deliveries d on d.id=u.delivery_id where d.order_id=$2) stock_units`,
  [[hasStock,noStock,future],hasStock])).rows[0];
 assert.deepEqual(summary,{renewals:3,deliveries:1,mail_jobs:1,stock_units:1});
 const hashes=async()=>Promise.all(['scheduled_renewals','customer_order_deliveries','ready_stock_units','customer_order_mail','renewal_events','public.payment_audit_log','public.payment_orders'].map(async table=>
  (await pool.query(`select md5(coalesce(string_agg(to_jsonb(x)::text,',' order by to_jsonb(x)::text),'')) as hash from ${table} x`)).rows[0].hash));
 const initialHashes=await hashes();
 assert.deepEqual((await post()).results,
  [{code:'27001',state:'display_only'},{code:'27003',state:'awaiting_delivery'}]);
 assert.deepEqual(await hashes(),initialHashes);
 }finally{ownerServer.closeAllConnections();await new Promise(resolve=>ownerServer.close(resolve));}
 console.log('PASS: four repair cases, staff/seller 403, repeat preserves order, stock, email and audit records');

 await pool.query(`create table netflix_reminder_log(stage text,delivery_id uuid,order_id uuid,expires_on date,sent_at timestamptz,primary key(stage,delivery_id))`);
 const reminderSeeds=[];
 for(const [product,days] of [['spotify',5],['spotify',3],['spotify',2],['spotify',1],['netflix',1],['netflix',3],['spotify',1]]){
  const oid=randomUUID(),did=randomUUID(),expiry='2036-12-'+(17+days);
  await pool.query(`insert into public.payment_orders(id,order_code,product_id,product_title,plan_name,amount,currency,payment_confirmed,quantity,status,service_expires_on)
   values($1,$2,$3,'Synthetic plan','7 gün',2,'AZN',true,1,'completed',$4)`,[oid,'2600'+reminderSeeds.length,product,expiry]);
  await pool.query("insert into community_order_owners values($1,'fixture')",[oid]);
  await pool.query("insert into customer_order_deliveries(id,order_id,line_index,quantity,message_cipher,actor,delivered_at) values($1,$2,0,1,'synthetic','test','2026-12-10T12:00:00+04:00')",[did,oid]);
  reminderSeeds.push({oid,did,expiry,product});
 }
 await queueSubscriptionReminders(pool,'2036-12-17');
 const jobs=(await pool.query("select event_key,order_id from customer_order_mail where event_key like 'subscription-reminder:%'")).rows;
 assert.equal(jobs.length,2,'positive control: only the two that end tomorrow are queued while unpaid');
 assert(jobs.every(job=>job.event_key.endsWith(':2036-12-18:1')));
 // SS-1: what an older version queued for 5, 3 or 2 days is never sent.
 for(const [i,days] of [[0,5],[1,3],[2,2]])assert.equal(await resolveSubscriptionReminder(pool,{event_key:'subscription-reminder:'+reminderSeeds[i].did+':'+reminderSeeds[i].expiry+':'+days,order_id:reminderSeeds[i].oid},'2036-12-17'),null);
 for(const job of jobs)assert(await resolveSubscriptionReminder(pool,job,'2036-12-17'));
 for(const [i,r] of reminderSeeds.entries())await pool.query(`insert into scheduled_renewals(id,user_id,request_id,source_id,source_order_id,source_order_code,source_line,source_unit,
  base_expires_on,due_at,product_id,plan_key,plan_index,plan_signature,snapshot,period_unit,period_count,method,mode,cents,consent_at,state)
  values(gen_random_uuid(),'fixture',gen_random_uuid(),$1,$2,$3,1,1,$4::date,$4::date+1,$5,$6,0,$7,'{}','days',7,'operator','prepaid',200,now(),$8)`,
 [r.did,r.oid,'2600'+i,r.expiry,r.product,key,sig,['paid_waiting','awaiting_delivery','delivered'][i%3]]);
 for(const job of jobs)assert.equal(await resolveSubscriptionReminder(pool,job,'2036-12-17'),null);
 await queueSubscriptionReminders(pool,'2036-12-17');
 assert.equal((await pool.query("select count(*)::int n from customer_order_mail where event_key like 'subscription-reminder:%'")).rows[0].n,2);
 let netflixAttempts=0;
 assert.equal((await sendNetflixReminders(pool,async()=>{netflixAttempts++;},'2036-12-17')).sent,0);
 assert.equal(netflixAttempts,0);
 console.log('PASS: paid renewals suppress queued and direct reminder emails');
 for(const [product,paid,expected] of [
  ['spotify','2026-12-15T12:00:00+04:00','2027-01-19T00:00:00+04:00'],
  ['capcut','2026-12-05T12:00:00+04:00','2027-01-11T00:00:00+04:00'],
 ]){
  const id=await fund(product,'operator',0);
  await release(id);
  const {new_order_id:orderId}=await row(id);
  await pool.query("update scheduled_renewals set period_unit='months',period_count=1,due_at='2026-12-11T00:00:00+04:00',paid_at=$2 where id=$1",[id,paid]);
  await pool.query("insert into customer_order_deliveries(id,order_id,line_index,quantity,message_cipher,actor,delivered_at) values($1,$2,0,1,'synthetic','test','2026-12-19T14:35:00+04:00')",[randomUUID(),orderId]);
  assert.equal(new Date((await row(id)).expires_at).toISOString(),new Date(expected).toISOString());
  assert.equal((await pool.query("select service_expires_on::text expiry from payment_orders where id=$1",[orderId])).rows[0].expiry,
   new Date(expected).toISOString().slice(0,10));
 }
 console.log('PASS: early and late monthly terms use Baku midnight');
}finally{await pool.end();}
