import {createHash,randomUUID} from 'node:crypto';
// GQ-1. A customer who came back from the bank page is finished with that
// attempt; the bank's own status is stored separately and keeps being checked.
export const CUSTOMER_CLOSED='customer_closed';
export const CONFIRMING_MESSAGE='Ödənişiniz təsdiqlənir, yenidən ödəməyin.';
const CONFIRMING_FOR=30*60000;
// The customer (or the bank) already approved this payment and only the result
// is missing. Such an attempt is never closed. A signal that the bank still
// answers "new" to half an hour later no longer holds the basket.
export function awaitingConfirmation(row){
 const at=Date.parse(row?.customer_confirmed_at||'');
 if(!at||row.abandoned_at||['success','failed','error','returned'].includes(row.result_status))return false;
 const checked=Date.parse(row.result_checked_at||'')||0;
 return !(row.result_status==='new'&&checked>at+CONFIRMING_FOR);
}
const S='mirpanel_community.';
import {freeManagementClause} from './community/ready-stock-management.mjs';
// Browser signal from the payment window (authorised) or the bank's success
// address. It proves no payment; it only stops this attempt from being closed.
export async function markCustomerConfirmed(pool,user,id){
 const row=(await pool.query(`update ${S}epoint_checkout_requests set customer_confirmed_at=coalesce(customer_confirmed_at,clock_timestamp()),
  next_check_at=least(next_check_at,clock_timestamp()) where id=$1 and user_id=$2 and abandoned_at is null and result_status='new' returning id`,[id,user])).rows[0];
 if(!row&&!(await pool.query(`select 1 from ${S}epoint_checkout_requests where id=$1 and user_id=$2`,[id,user])).rowCount)throw Object.assign(Error('Ödəniş tapılmadı.'),{status:404});
 return {ok:true,confirming:!!row};
}
// Any purchase paid after the attempt was closed: the late money then belongs on
// the balance. Runs under the settlement lock, which the wallet purchase shares.
export async function paidSinceClosed(c,p,request){
 return (await c.query(`select 1 from ${S}shop_checkouts g join public.payment_orders o on o.id=g.order_id
  left join ${S}epoint_purchases e on e.id=g.id
  where g.user_id=$1 and g.id<>$2 and g.state='submitted' and o.payment_confirmed is true
   and not (g.input ? 'giftRecipient' or g.input ? 'tokenCount') and (g.created_at>$3 or e.paid_at>$3) limit 1`,[p.user_id,p.id,request.abandoned_at])).rowCount>0;
}
export async function closedInFamily(c,p,request){
 return (await c.query(`select 1 from ${S}epoint_checkout_requests where user_id=$1 and coalesce(attempt_family,id)=$2 and abandon_reason=$3 limit 1`,[p.user_id,request.attempt_family||request.id,CUSTOMER_CLOSED])).rowCount>0;
}
// Closing released the stock. Take the same units again, or report that the
// order can no longer be delivered. Untracked and manual products need nothing.
export async function reserveClosedOrder(c,p,order){
 if(!p.reservation_released_at)return true;
 const lines=(await c.query(`select id,product_id,plan_id,reservation_id,snapshot from ${S}shop_lines where order_id=$1 order by position`,[order.id])).rows;
 const present=(await c.query(`select to_regclass('${S}ready_stock_plans') plans,to_regclass('${S}ready_stock_units') units,to_regclass('${S}netflix_room_sellable') rooms`)).rows[0];
 await c.query('savepoint closed_order_stock');
 const wanted=new Map();
 for(const line of lines){
  const x=line.snapshot||{};
  if(x.renewal||x.previousSubscriptionId)continue;
  if((await c.query('select public.inventory_is_tracked($1,$2) tracked',[line.product_id,line.plan_id])).rows[0].tracked){
   const taken=await c.query(`update public.employee_stock_units set state='RESERVED',inventory_reservation_id=$3,reserved_order_id=$4,version=version+1 where id=(
     select u.id from public.employee_stock_units u where u.product_id=$1 and u.state='AVAILABLE' and
      (case when exists(select 1 from public.product_inventory_policies s where s.product_id=$1 and s.scope='product') then u.plan_id is null
       else u.plan_id=(select e.id from public.employee_catalog_plans e where e.product_id=$1 and e.source_plan_key=$2) end)
     order by u.created_at,u.id for update skip locked limit 1) returning id`,[line.product_id,line.plan_id,line.reservation_id,order.id]);
   if(!taken.rowCount){await c.query('rollback to savepoint closed_order_stock');return false;}
  }
  const key=JSON.stringify([line.product_id,String(x.sourcePlanKey??line.plan_id),x.signature||'',x.roomStock===true]);
  wanted.set(key,(wanted.get(key)||0)+1);
 }
 for(const [key,quantity] of wanted){
  const [product,plan,signature,room]=JSON.parse(key);let free=null;
  if(room&&present.rooms)free=Number((await c.query(`select count(*) n from ${S}netflix_room_sellable`)).rows[0].n);
  else if(present.plans&&present.units&&(await c.query(`select 1 from ${S}ready_stock_plans where product_id=$1 and plan_key=$2 and plan_signature=$3 and auto_wallet`,[product,plan,signature])).rowCount)
   free=Number((await c.query(`select count(*) n from ${S}ready_stock_units u where product_id=$1 and plan_key=$2 and plan_signature=$3 and delivery_id is null${await freeManagementClause(c)}`,[product,plan,signature])).rows[0].n);
  if(free!==null&&free<quantity){await c.query('rollback to savepoint closed_order_stock');return false;}
 }
 await c.query('release savepoint closed_order_stock');
 await c.query(`update ${S}epoint_purchases set reservation_released_at=null where id=$1`,[p.id]);
 p.reservation_released_at=null;
 return true;
}

// One message in the customer's own chat per credited payment. A failed message
// never undoes the money.
const noticeId=id=>{const h=createHash('md5').update('late-epoint-notice:'+id).digest('hex');return h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-8'+h.slice(17,20)+'-'+h.slice(20,32);};
export async function notifyLateCredit(c,{user,id,cents,topup=false}){
 await c.query('savepoint late_credit_notice');
 try{
  if((await c.query(`select to_regclass('${S}support_messages') present`)).rows[0].present){
   await c.query('select pg_advisory_xact_lock(hashtextextended($1,927001))',[user]);
   let thread=(await c.query(`select id from ${S}support_threads where user_id=$1 and status<>'closed' order by updated_at desc limit 1`,[user])).rows[0];
   thread??=(await c.query(`insert into ${S}support_threads(id,user_id,status,mode) values($1,$2,'new','bot') returning id`,[randomUUID(),user])).rows[0];
   const key=noticeId(id),amount=(Number(cents)/100).toFixed(2).replace('.',',');
   const added=await c.query(`insert into ${S}support_messages(id,thread_id,client_id,sender,body,request_hash) values($1,$2,$1,'system',$3,'late-payment-credit') on conflict do nothing`,
    [key,thread.id,'Ödəniş balansınıza yazıldı · '+amount+' ₼\nLəğv etdiyiniz əvvəlki ödəniş bankda sonradan təsdiqləndi. Məbləğ MirPanel balansınızdadır'+(topup?'.':', ikinci sifariş yaradılmayıb.')]);
   if(added.rowCount){
    await c.query(`update ${S}support_threads set updated_at=clock_timestamp() where id=$1`,[thread.id]);
    await c.query("select pg_notify('mirpanel_support_live',$1)",[JSON.stringify({thread:thread.id})]);
   }
  }
 }catch(error){await c.query('rollback to savepoint late_credit_notice');console.error('Late credit notice',error.code||'NOTICE_FAILED');}
 await c.query('release savepoint late_credit_notice');
}
