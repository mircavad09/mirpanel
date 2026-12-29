// DS-1 fixtures: synthetic customers, orders and admin-bound accounts. Never a real person or account.
import {randomUUID,randomBytes} from 'node:crypto';
import {ensureEpointCheckout} from '../../mirpanel-admin/epoint-checkout.mjs';
import {ensureEpointResults} from '../../mirpanel-admin/epoint-result.mjs';
import {ensureEpointIdentifiers} from '../../mirpanel-admin/epoint-identifiers.mjs';
import {ensureReadyStockManagement} from '../../mirpanel-admin/community/ready-stock-management.mjs';
import {supportCustomer} from '../../mirpanel-admin/community/private-support.mjs';

const S='mirpanel_community.';
export const day=n=>new Date(Date.now()+4*3600000+n*86400000).toISOString().slice(0,10);
export async function stockTables({db,pool}){
 await pool.query('alter table mirpanel_community.shop_checkouts add column if not exists order_id uuid;create table if not exists mirpanel_community.shop_drafts(id uuid primary key);create table if not exists mirpanel_community.shop_lines(checkout_id uuid,draft_id uuid,reservation_id uuid,product_id text,quantity integer,snapshot jsonb)');
 for(const name of ['ready-stock-migration.sql','ready-stock-product-messages-migration.sql','netflix-room-stock.sql','netflix-room-restock.sql','netflix-room-sheets.sql','subscriptions-migration.sql','netflix-room-renewal.sql','netflix-room-legacy.sql','netflix-room-sale.sql','customer-activity-migration.sql'])
  await db.exec(db.read('mirpanel-admin/community/'+name));
 await ensureReadyStockManagement(pool);
}
export function data(pool,security){
 // Seeded history does not go through checkout, so the stock triggers of a live sale stay out of it.
 async function seed(sql,values){const c=await pool.connect();try{await c.query('begin');await c.query('set local session_replication_role=replica');await c.query(sql,values);await c.query('commit');}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
 let number=17000;
 const box=value=>security?security.encryptSecret(JSON.stringify(value)):randomBytes(12).toString('hex');
 const plan={key:'one',signature:'ds1-signature'};
 async function person(id,first,last,{days=19,phone=null}={}){
  await pool.query(`insert into ${S}"user"(id,name,email,"emailVerified","createdAt") values($1,$2,$3,true,now()-make_interval(days=>$4)) on conflict(id) do nothing`,[id,first+' '+last,id+'@example.com',days]);
  await pool.query(`insert into ${S}community_profiles(user_id,display_name,first_name,last_name,phone) values($1,$2,$3,$4,$5)
   on conflict(user_id) do update set display_name=excluded.display_name,first_name=excluded.first_name,last_name=excluded.last_name,phone=excluded.phone`,[id,first+' '+last,first,last,phone]);
  return id;
 }
 async function say(user,body){
  const thread=(await supportCustomer(pool,{userId:user},'start')).thread.id;
  await supportCustomer(pool,{userId:user},'send',{threadId:thread,clientId:randomUUID(),body});
  return thread;
 }
 // Messages are moved back in time so a later event is really later.
 const age=(thread,minutes)=>pool.query(`update ${S}support_messages set created_at=now()-make_interval(mins=>$2) where thread_id=$1`,[thread,minutes]);
 async function order(user,{title='CapCut Pro',productId='capcut',plan='1 aylıq',cents=499,ago=120,expires=null,deliver=true,source='wallet',confirmed=true,status='reviewing',cancelled=null,rejection=null}={}){
  const id=randomUUID(),code=String(++number);
  await seed(`insert into public.payment_orders(id,order_code,product_id,product_title,plan_name,quantity,amount,currency,status,payment_source,payment_confirmed,checkout_snapshot,receipt_bucket,receipt_path,receipt_mime,receipt_size,receipt_sha256,plan_id,consent_accepted,created_at,approved_at,reservation_id,method_id)
   values($1,$2,$3,$4,$5,1,$6,'AZN',$7,$8,$9,$10,'synthetic',$11,'image/png',3,$12,'one',true,now()-make_interval(mins=>$13),now()-make_interval(mins=>$13),gen_random_uuid(),(select id from public.payment_methods limit 1))`,
   [id,code,productId,title,plan,cents/100,status,source,confirmed,{cartVersion:2,items:[{productId,title,planName:plan,image:'/assets/logo.png',quantity:1,unitCents:cents,durationMonths:1}]},id+'.png','a'.repeat(64),ago]);
  await pool.query(`insert into ${S}community_order_owners(order_id,user_id) values($1,$2)`,[id,user]);
  let delivery=null;
  if(deliver&&confirmed){
   delivery=randomUUID();
   await pool.query(`insert into ${S}customer_order_deliveries(id,order_id,line_index,quantity,message_cipher,actor,delivered_at) values($1,$2,0,1,$3,'synthetic',now()-make_interval(mins=>$4))`,
    [delivery,id,box({id:delivery,order:id,line:0,email:'hesab@example.com',password:'Test-Pass-123',message:'Sınaq təlimatı'}),Math.max(0,ago-1)]);
  }
  if(expires)await seed('update public.payment_orders set service_expires_on=$2 where id=$1',[id,expires]);
  if(rejection)await seed('update public.payment_orders set rejection_reason=$2 where id=$1',[id,rejection]);
  if(cancelled)await cancel(id,user,cancelled);
  return {id,code,delivery};
 }
 // The saved shape of a real cancellation: the order record plus its own ledger entry.
 async function cancel(id,user,{cents=0,ago=0,full=true}={}){
  const requestId=randomUUID(),at=new Date(Date.now()-ago*60000).toISOString();
  await seed(`update public.payment_orders set status=case when $4 then 'cancelled' else status end,updated_at=now(),
   fulfillment_cancellation=jsonb_build_object('at',$2::text,'full',$4::boolean,'source','admin','reasonOmitted',true,'refundStatus',$5::text,'refundCents',$6::int,'events',jsonb_build_array(jsonb_build_object('requestId',$3::text,'at',$2::text))) where id=$1`,
   [id,at,requestId,full,cents?'wallet_refunded':'none',cents]);
  if(cents)await ledger(user,cents,'purchase_refund','Ləğv edilmiş sifarişin geri ödənişi',{requestId,actor:user,ago});
  return requestId;
 }
 async function ledger(user,cents,kind,reason,{requestId=randomUUID(),actor='owner',ago=0}={}){
  await pool.query(`insert into ${S}wallet_accounts(user_id) values($1) on conflict do nothing`,[user]);
  const before=Number((await pool.query(`select cents from ${S}wallet_accounts where user_id=$1`,[user])).rows[0].cents);
  await pool.query(`update ${S}wallet_accounts set cents=cents+$2 where user_id=$1`,[user,cents]);
  await pool.query(`insert into ${S}wallet_ledger(actor_id,user_id,request_id,cents,before_cents,after_cents,reason,kind,created_at) values($1,$2,$3,$4,$5,$6,$7,$8,now()-make_interval(mins=>$9))`,
   [actor,user,requestId,cents,before,before+cents,reason,kind,ago]);
  return requestId;
 }
 // Admin bound a stock account to the customer: no payment order exists.
 async function account({title='Spotify Premium',productId='spotify',planName='3 aylıq',user=null,until=day(77),ago=5000,review=false,ends=day(400)}={}){
  const unit=randomUUID(),batch=randomUUID(),email='stok-'+unit.slice(0,6)+'@example.com';
  await pool.query(`insert into ${S}ready_stock_plans(product_id,plan_key,plan_signature) values($1,$2,$3) on conflict do nothing`,[productId,plan.key,plan.signature]);
  await pool.query(`insert into ${S}ready_stock_batches(id,fingerprint,actor,units) values($1,'ds1','owner',1)`,[batch]);
  const login={email,password:'Test-Pass-123'};
  await pool.query(`insert into ${S}ready_stock_units(id,product_id,plan_key,plan_signature,batch_id,message_cipher) values($1,$2,$3,$4,$5,$6)`,
   [unit,productId,plan.key,plan.signature,batch,box({id:unit,scope:[productId,plan.key,plan.signature],account:{...login,endsOn:ends},message:''})]);
  if(!user)return {unit,email};
  const id=randomUUID();
  await pool.query(`insert into ${S}ready_stock_management(unit_id,assignment_id,user_id,paid_until,plan_snapshot,message_cipher,actor_ref,assigned_at) values($1,$2,$3,$4,$5,$6,'owner',now()-make_interval(mins=>$7))`,
   [unit,id,user,until,{productId,title,planName,sourcePlanKey:plan.key,image:'/assets/logo.png',quantity:1,unitCents:null},box({id,order:id,line:0,message:'',...login}),ago]);
  return {unit,id,email,title};
 }
 async function room({user=null,until=day(29),name='Otaq '+(++number%100),ago=6000,numbered=true}={}){
  const group=randomUUID(),unit=randomUUID(),email='netflix-'+unit.slice(0,6)+'@example.com';
  await pool.query(`insert into ${S}netflix_room_groups(id,fingerprint,account_key,account_cipher,starts_on,ends_on,created_by) values($1::uuid,$2,$2,$3,$4,$5,'owner')`,[group,group,box({id:group,email,password:'Test-Pass-123'}),day(-30),day(400)]);
  await pool.query(`insert into ${S}netflix_room_units(id,group_id,account_key,room_name,room_key,pin_cipher,availability) values($1,$2,$3,$4,$5,$6,'available')`,[unit,group,group,name,name.toLowerCase(),box({id:unit,pin:'1234'})]);
  if(!user)return {unit,email,name};
  const id=randomUUID(),code=numbered?String(++number):null;
  await pool.query(`insert into ${S}netflix_room_legacy(id,room_id,user_id,paid_until,product_title,image,message_cipher,actor_id,order_number,plan_name,created_at) values($1,$2,$3,$4,'Netflix Şəxsi','/assets/logo.png',$5,'owner',$6,'1 aylıq',now()-make_interval(mins=>$7))`,[id,unit,user,until,box({id,order:id,line:0,message:''}),code,ago]);
  await pool.query(`update ${S}netflix_room_units set legacy_assignment_id=$2 where id=$1`,[unit,id]);
  return {unit,id,code,email,name};
 }
 // One card attempt of a balance top-up: paid, refused by the bank, left by the customer or still being checked.
 async function attempt(user,{cents=2000,method='card',ago=100,paid=false,result='new',code=null,message=null,left=false,transaction=null}={}){
  await ensureEpointCheckout(pool);await ensureEpointResults(pool);await ensureEpointIdentifiers(pool);
  const id=randomUUID();
  await seed(`insert into ${S}epoint_checkout_requests(id,user_id,cents,state,redirect_url,created_at,method,result_status,result_code,candidate_transaction,abandoned_at,abandon_reason)
   values($1,$2,$3,'ready','https://example.com/pay',now()-make_interval(mins=>$4),$5,$6,$7,$8,case when $9 then now() end,case when $9 then 'customer_returned' end)`,[id,user,cents,ago,method,paid?'success':result,code,transaction,left]);
  if(paid){
   await seed(`insert into ${S}epoint_wallet_intents(id,user_id,cents,provider_transaction,status,credited_at) values($1::uuid,$2,$3,($1::uuid)::text,'success',now()-make_interval(mins=>$4))`,[id,user,cents,ago]);
   await ledger(user,cents,'topup_credit','Balans artırma',{requestId:id,actor:user,ago});
  }
  if(message||paid)await seed(`insert into ${S}epoint_identifiers(id,evidence) values($1,$2)`,[id,paid?{rrn:'123456789012',transaction:'te-sinaq-1',status:'success'}:{message,code,status:'failed'}]);
  return id;
 }
 return {attempt,person,say,age,order,cancel,ledger,account,room};
}
