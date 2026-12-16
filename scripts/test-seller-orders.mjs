import assert from 'node:assert/strict';
import pg from '../mirpanel-admin/node_modules/pg/lib/index.js';
import {readSellerOrders} from '../mirpanel-admin/team/seller-orders.mjs';
import {sellerFinanceSchema} from '../mirpanel-admin/team/seller-finance.mjs';
import {createTeamHttp} from '../mirpanel-admin/team/team-http.mjs';
import {signature} from '../mirpanel-admin/employee-security.mjs';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';

const port=Number(process.env.MIRPANEL_SHOP_TEST_PORT);
assert.ok(Number.isInteger(port)&&port>=1024&&port<=65535,'Use isolated loopback PostgreSQL');
const db={host:'127.0.0.1',port,user:'shop_test',statement_timeout:5000};
const control=new pg.Client({...db,database:'postgres'});
await control.connect();
const database='seller_orders_'+Date.now();
await control.query('create database '+database);
const c=new pg.Client({...db,database});await c.connect();
const account='00000000-0000-4000-8000-000000000001';
const line=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0');
try{
 await c.query(`
 create schema mirpanel_community;
 create table if not exists mirpanel_community.community_order_owners(order_id uuid,user_id text);
 create table if not exists mirpanel_community."user"(id text,name text);
 create table if not exists mirpanel_community.community_member_numbers(user_id text,member_number bigint);
 create table if not exists mirpanel_community.team_audit_log(id int,target text,action text,actor_login text,actor_role text,actor_id uuid,created_at timestamptz);
 create table if not exists mirpanel_community.order_info_requests(order_id uuid,status text,reason text,updated_at timestamptz,update_cipher text);
 create table if not exists mirpanel_community.team_chat_lang_choice(account_id uuid,lang text);
 create table if not exists public.payment_methods(id uuid,display_name text);
 create table if not exists public.payment_orders(id uuid,order_code text,status text,completed_at timestamptz,created_at timestamptz,product_id text,product_title text,plan_name text,quantity int,payment_confirmed boolean,checkout_snapshot jsonb,method_id uuid,fulfillment_cancellation jsonb);
 `+sellerFinanceSchema);
 const plan={label:'1 ay',months:1};const sig=signature(plan),catalog={products:[{id:'one',title:'Sınaq məhsulu',plans:[plan]},{id:'other',title:'Qadağan məhsul',plans:[plan]}]};
 await c.query("insert into mirpanel_community.seller_plan_prices(account_id,product_id,plan_signature,sell_usd,cost_usd) values($1,'one',$2,9,7)",[account,sig]);
 const add=async(i,status,created,completed=null,product='one',cancellation=null)=>{
  const snapshot={signature:sig,cost_price_snapshot:81234,profit_snapshot:491256,privateField:'synthetic-secret-marker'};
  await c.query('insert into public.payment_orders values($1,$2,$3,$4,$5,$6,$7,$8,2,true,$9,null,$10)',[line(i),String(i),status,completed,created,product,'Sınaq məhsulu','1 ay',snapshot,cancellation]);
 };
 await add(11,'approved','2026-12-13T21:00:00Z');
 await add(12,'approved','2026-12-13T22:00:00Z');
 await add(13,'completed','2026-12-13T19:00:00Z','2026-12-13T20:01:00Z');
 await add(14,'completed','2026-12-13T17:00:00Z','2026-12-13T19:59:00Z');
 await add(15,'completed','2026-11-18T19:00:00Z','2026-11-18T20:01:00Z');
 for(const i of [13,14,15])await c.query(`insert into mirpanel_community.seller_sales
  (id,account_id,product_id,plan_signature,source,ref_id,target_id,sell_usd,cost_usd,rate_inr,rate_pkr)
  values($1,$2,'one',$3,'order',$4,$1,9,7,80,280)`,[line(i),account,sig,'completed-order:'+line(i)]);
 for(const [i,source] of [[16,'admin'],[17,'customer'],[18,'system']])await add(i,'cancelled','2026-12-13T20:10:00Z',null,'one',{full:true,source,reason:'Sınaq səbəbi',at:'2026-12-13T21:00:00Z',refundStatus:'wallet_refunded',refundCents:125});
 await add(19,'approved','2026-12-13T23:00:00Z',null,'other');
 await add(20,'completed','2026-12-13T21:00:00Z','2026-12-13T23:00:00Z');
 await add(21,'completed','2026-12-13T21:00:00Z','2026-12-13T23:01:00Z');
 await add(22,'cancelled','2026-12-13T21:00:00Z');
 await add(23,'approved','2026-12-13T20:00:00Z');
 await c.query(`insert into mirpanel_community.team_audit_log(id,target,action,actor_login,actor_role,actor_id,created_at)
  select n,$2||lpad(n::text,12,'0'),case when n in (16,17,18,22) then 'order.problem' else 'order.delivery' end,
   'Synthetic operator',case when n=20 then 'owner' when n=21 then 'staff' else 'seller' end,
   case when n in (21,22) then $3::uuid when n=20 then null else $1::uuid end,now()
  from unnest(array[13,14,15,16,17,18,20,21,22]) as n`,[account,'00000000-0000-4000-8000-',line(2)]);
 // An owner delivery from seller stock can still create a sale. That is not a seller completion.
 await c.query(`insert into mirpanel_community.seller_sales (id,account_id,product_id,plan_signature,source,ref_id,target_id,sell_usd,cost_usd)
  values($1,$2,'one',$3,'order',$4,$1,9,7)`,[line(20),account,sig,'completed-order:'+line(20)]);
 await c.query("insert into mirpanel_community.order_info_requests(order_id,status) values($1,'waiting_customer')",[line(12)]);
 await c.query("insert into mirpanel_community.team_audit_log values(1,$1,'order.problem','Sınaq əməkdaşı','seller',null,now())",[line(12)]);
 await c.query("insert into mirpanel_community.team_chat_lang_choice values($1,'hi')",[account]);
 const args={account,grants:['one'],catalog,exchange:{INR:80,PKR:280},today:'2026-12-14',filters:{}};
 const read=(tab,filters={})=>readSellerOrders(c,{...args,tab,filters});
 for(const [tab,n] of Object.entries({pending:3,today:1,all:3,cancelled:3})){
  const result=await read(tab);assert.equal(result.counts[tab],n);assert.equal(result.items.length,n);
  assert.ok(result.items.every(x=>x.id!==line(19)));assert.doesNotMatch(JSON.stringify(result),/81234|491256|synthetic-secret-marker|cost_price_snapshot|profit_snapshot/i);
  assert.doesNotMatch(JSON.stringify(result),/"(?:returnedCents|refundCents|amount|price)"\s*:/i);
 }
 assert.equal((await read('pending',{search:'12'})).items[0].state,'info');
 const original=(await read('pending')).items.map(o=>o.id);
 await c.query("insert into mirpanel_community.order_info_requests(order_id,status,reason,updated_at) values($1,'customer_updated','password',now())",[line(23)]);
 assert.deepEqual((await read('pending')).items.map(o=>o.id),original);
 await c.query("update mirpanel_community.order_info_requests set status='waiting_customer' where order_id=$1",[line(23)]);
 assert.deepEqual((await read('pending')).items.map(o=>o.id),original);
 assert.equal((await read('pending')).items[0].reportedBy,'Sınaq əməkdaşı');
 for(let i=100;i<148;i++)await add(i,'approved','2026-12-13T19:00:00Z');
 const first=await read('pending'),next=await read('pending',{page:2});
 assert.equal(first.items.length,50);
 assert.deepEqual(next.pagination,{page:2,pageSize:50,total:51,totalPages:2});
 assert.equal(new Set([...first.items,...next.items].map(o=>o.id)).size,51);
 assert.equal((await read('pending',{page:2,search:line(100)})).items[0].id,line(100));
 await c.query("delete from public.payment_orders where order_code::int between 100 and 147");
 console.log('T1 PASS seller-orders: same scoped lists and counts, 50 rows per page, ID filter');
 const today=(await read('today')).report;assert.equal(today.count,1);
 assert.deepEqual(today.USD,[9,7,2]);assert.deepEqual(today.INR,[720,560,160]);assert.deepEqual(today.PKR,[2520,1960,560]);
 const monthly=(await read('all')).report;assert.equal(monthly.count,2);assert.equal(monthly.archive[0].count,1);
 assert.equal(monthly.archive[0].month,'2026-11');assert.equal(monthly.breakdown[0].count,2);
 console.log('T2 PASS seller-orders: Baku rollover and exact USD/INR/PKR totals');
 console.log('T3 PASS seller-orders: owner-only fields absent');
 assert.deepEqual(new Set((await read('cancelled')).items.map(o=>o.cancellation.actor)),new Set(['admin','customer','system']));

 const profile={id:account,role:'seller',version:1,login:'synthetic-seller',products:['one']};
 const res={status:0,headers:{},setHeader(k,v){this.headers[k]=v;}};
 const http=createTeamHttp({secret:'synthetic-local-session-secret',store:{authenticate:async()=>profile,resolve:async()=>profile},
  finance:{orders:(actor,tab)=>readSellerOrders(c,{...args,account:actor.id,tab})},
  readRawBody:async()=>Buffer.from('{}'),sameOrigin:()=>true,json:(_req,status,body,headers)=>{_req.status=status;_req.body=body;Object.assign(_req.headers,headers);}});
 await http.handle({method:'POST',url:'/api/team/login',headers:{}},res,'/api/team/login');
 assert.equal(res.status,200);
 const cookie=res.headers['Set-Cookie'].split(';')[0], endpoint='/api/team/seller-orders';
 for(const [tab,expected] of [['all',[13,14,15]],['today',[13]],['cancelled',[18,17,16]]]){
  await http.handle({method:'GET',url:endpoint+'?tab='+tab+'&accountId='+line(2),headers:{cookie}},res,endpoint);
  assert.equal(res.status,200);assert.deepEqual(new Set(res.body.items.map(o=>o.id)),new Set(expected.map(line)));
  assert.equal(res.body.summary.count,expected.length);
 }
 const path='/api/admin/payment-orders/'+line(16)+'/cancel-fulfillment';
 const result=await http.gate({method:'POST',url:path,headers:{cookie:res.headers['Set-Cookie'].split(';')[0]}},res,path);
 assert.equal(result.handled,true);assert.equal(res.status,403);
 console.log('T4 PASS seller-orders: cancellation attribution and server denial');
 const security=createPaymentSecurity({encryptionKey:Buffer.alloc(32,1).toString('base64'),tokenSecret:Buffer.alloc(32,2).toString('base64')});
 const cipher=security.encryptSecret(JSON.stringify({gmail:'numune@example.com',password:'Test-Pass-123'}));
 await c.query("update public.payment_orders set checkout_snapshot=checkout_snapshot||jsonb_build_object('detailsCipher',$2::text) where id=$1",[line(13),cipher]);
 const owned=await readSellerOrders(c,{...args,tab:'all',security});
 assert.deepEqual(owned.items.find(order=>order.id===line(13)).lines[0].account,{email:'numune@example.com',password:'Test-Pass-123'});
 const foreign=await readSellerOrders(c,{...args,account:line(2),tab:'all',security});
 assert(!foreign.items.some(order=>order.id===line(13)));
 console.log('T2 PASS: completed credentials scoped to attributed seller, even with overlapping grants');
}finally{await c.end();await control.end();}
