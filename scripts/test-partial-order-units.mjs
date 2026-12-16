import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {registerHooks} from 'node:module';
import {createPaymentSecurity} from '../mirpanel-admin/payment-security.mjs';
import {reportOrderFinance} from '../mirpanel-admin/payment-order-report.mjs';
import {teamRule} from '../mirpanel-admin/team/team-access.mjs';

registerHooks({load(url,context,next){
 const entry=next(url,context);
 if(!url.endsWith('/community/owner-auth.mjs'))return entry;
 return {...entry,source:String(entry.source).replace(/export const OWNER_EMAIL='[^']+';/,"export const OWNER_EMAIL='numune@example.com';")};
}});
const {shopFixture}=await import('./shop-test-fixture.mjs');
const {deliveryRecords,ownerCodes}=await import('../mirpanel-admin/community/order-delivery.mjs');
const {refundCompletedOrder}=await import('../mirpanel-admin/community/completed-order-refund.mjs');
const {createTeamStore}=await import('../mirpanel-admin/team/team-store.mjs');
const {ensureSellerBalance,appendSellerBalance}=await import('../mirpanel-admin/team/seller-balance.mjs');

const f=await shopFixture(),{pool,id,method}=f;
const security=createPaymentSecurity({encryptionKey:randomBytes(32).toString('base64'),tokenSecret:randomBytes(32).toString('base64')});
const raw=async orderId=>(await pool.query('select * from public.payment_orders where id=$1',[orderId])).rows[0];
const quote=(orderId,ordinals)=>refundCompletedOrder(pool,'fixture',orderId,{quote:true,lines:[{index:0,quantity:ordinals.length,ordinals}]});
const apply=(orderId,q)=>refundCompletedOrder(pool,'fixture',orderId,{previewToken:q.previewToken,lines:q.selected,reason:'Sınaq'});
const wallet=async()=>Number((await pool.query("select cents from wallet_accounts where user_id='a'")).rows[0].cents);
try{
 await pool.query(f.db.read('supabase/migrations/202611090911_fulfillment_cancellation.sql'));
 await pool.query("insert into wallet_accounts(user_id,cents) values('a',50000)");

 let orderCode=20000;
 async function buy(){
  const orderId=id(),reservation=id();
  await pool.query(`insert into payment_reservations(id,method_id,product_id,plan_id,amount,idempotency_key,expires_at)
   values($1,$2,'ordinary','one',11.98,$3,now()+interval '10 minutes')`,[reservation,method,id()]);
  const snapshot={productId:'ordinary',quantity:2,unitPrice:5.99};
  await pool.query(`insert into public.payment_orders(id,order_code,product_id,product_title,plan_name,quantity,amount,currency,status,payment_source,payment_confirmed,
   checkout_snapshot,receipt_bucket,receipt_path,receipt_mime,receipt_size,receipt_sha256,reservation_id,method_id,plan_id,consent_accepted)
   values($1,$2,'ordinary','Sınaq məhsulu','1 ay',2,11.98,'AZN','approved','card',true,$3,'synthetic',$4,'image/png',3,$5,$6,$7,'one',true)`,
   [orderId,String(++orderCode),snapshot,orderId+'.png','a'.repeat(64),reservation,method]);
  await pool.query("insert into community_order_owners values($1,'a')",[orderId]);
  for(let n=0;n<2;n++){
   const delivery=id(),cipher=security.encryptSecret(JSON.stringify({id:delivery,order:orderId,line:0,email:'numune@example.com',password:'Test-Pass-123'}));
   await pool.query("insert into customer_order_deliveries(id,order_id,line_index,quantity,message_cipher,actor,delivered_at) values($1,$2,0,1,$3,'synthetic',now()+$4*interval '1 second')",[delivery,orderId,cipher,n]);
  }
  return {orderId,records:await deliveryRecords(pool,[orderId])};
 }
 const fresh=await buy(),legacy=await buy(),full=await buy(),reassigned=await buy();
 const store=createTeamStore(async()=>pool);
 const {id:seller}=await store.create({role:'owner',login:'owner'},{login:'test-seller',role:'seller',password:'Test-Pass-123',products:['ordinary']});
 await ensureSellerBalance(pool);
 await pool.query(`create table if not exists mirpanel_community.netflix_room_units(
  id uuid primary key,delivery_id uuid unique,group_id uuid,room_name text,availability text)`);
 const group=id();
 for(const [scenario,label] of [[fresh,'available'],[legacy,'review'],[reassigned,'review']]){
  await pool.query("update public.payment_orders set product_id='netflix',checkout_snapshot=jsonb_set(checkout_snapshot,'{productId}','\"netflix\"') where id=$1",[scenario.orderId]);
  for(const [ordinal,record] of scenario.records.entries())if(scenario!==reassigned||ordinal===0){
   await pool.query('insert into mirpanel_community.netflix_room_units values($1,$2,$3,$4,$5)',[id(),record.id,group,'Sınaq otağı '+(ordinal+1),label]);
  }
 }
 const db=await pool.connect();
 try{await db.query('begin');await appendSellerBalance(db,{sellerId:seller,kind:'netflix',cents:'-600',unitCents:'300',quantity:2,orderId:fresh.orderId,refKey:'netflix:'+fresh.orderId+':'+group});await db.query('commit');}finally{db.release();}
 const before=await wallet(),one=await quote(fresh.orderId,[1]);assert.equal(one.refundCents,599);
 assert.equal(one.units[1].room,'Sınaq otağı 2');
 await apply(fresh.orderId,one);
 const cancelled=await raw(fresh.orderId);assert.equal(await wallet(),before+599);
 assert.equal(cancelled.fulfillment_cancellation.units[0].deliveryId,fresh.records[1].id);
 assert.deepEqual((await ownerCodes(pool,'a')).filter(d=>d.order_id===fresh.orderId).map(d=>d.id),[fresh.records[0].id]);
 assert.deepEqual((await pool.query('select delivery_id,availability from mirpanel_community.netflix_room_units where room_name=$1 and (delivery_id=$2 or delivery_id is null)',['Sınaq otağı 2',fresh.records[1].id])).rows,[{delivery_id:null,availability:'review'}]);
 const report=reportOrderFinance({...cancelled,cost_price_snapshot:'6.18',sale_price_snapshot:'11.98'},599);
 assert.equal(report.cost_price_snapshot,'3.09');assert.equal(report.profit_snapshot,'2.90');
 await assert.rejects(apply(fresh.orderId,one),{status:409,message:'Bu hissə artıq ləğv edilib'});
 await assert.rejects(quote(fresh.orderId,[1]),{status:409});
 assert.equal(await wallet(),before+599);
 const ledger=(await pool.query('select amount_cents from seller_balance_ledger where order_id=$1 order by id',[fresh.orderId])).rows;
 assert.deepEqual(ledger.map(r=>Number(r.amount_cents)),[-600,300]);
 const all=await quote(full.orderId,[0,1]);await apply(full.orderId,all);
 assert.equal((await raw(full.orderId)).status,'cancelled');assert.equal(await wallet(),before+1797);
 const historical={mode:'completed_refund',full:false,retainDeliveredCost:true,lines:[{index:0,quantity:1,cents:599}],refundCents:599};
 for(const scenario of [legacy,reassigned])await pool.query('update public.payment_orders set fulfillment_cancellation=$2 where id=$1',[scenario.orderId,historical]);
 const unchanged=await wallet();
 assert.equal((await refundCompletedOrder(pool,'fixture',legacy.orderId,{repair:true})).repaired,true);
 assert.equal((await refundCompletedOrder(pool,'fixture',legacy.orderId,{repair:true})).repaired,false);
 assert.deepEqual((await ownerCodes(pool,'a')).filter(d=>d.order_id===legacy.orderId).map(d=>d.id),[legacy.records[0].id]);
 assert.equal((await refundCompletedOrder(pool,'fixture',reassigned.orderId,{repair:true})).reviewRequired,true);
 assert.equal(await wallet(),unchanged);
 const route='/api/admin/payment-orders/'+fresh.orderId+'/completed-refund';
 assert.equal(teamRule('staff','POST',route,{}).allow,true);
 assert.equal(teamRule('seller','POST',route,{},['netflix']).allow,false);
 console.log('PASS selected unit, active room, stock review, profit, duplicate 409, full cancellation, seller credit and idempotent repair');
}finally{await f.close();}
