import {deliveryLines,ownerCodes,customerStatus,orderCodeValid} from './order-delivery.mjs';
import {invalidDeliveryPrefix,liveDeliverySQL,readUsableDelivery} from './delivery-credentials.mjs';
import {latestProblemDelivery} from './problem-stock.mjs';

// Do not reopen expired subscriptions, terminal/partially refunded purchases,
// or units managed by an external fulfillment/replacement workflow.
async function recover(pool,security,{codes=null,actor=null}={}){
 const changed=[];
 const apply=codes!==null,c=await pool.connect();
 try{
  await c.query(apply?'begin':'begin isolation level repeatable read read only');
  const candidates=(await c.query(`select o.*,l.user_id from public.payment_orders o
   join mirpanel_community.community_order_owners l on l.order_id=o.id
   where o.status in ('approved','completed') and o.payment_confirmed
    and jsonb_typeof(to_jsonb(o)->'fulfillment_cancellation') is distinct from 'object'
    and coalesce(o.service_expires_on, (o.created_at at time zone 'Asia/Baku')::date+30)>= (now() at time zone 'Asia/Baku')::date
    and o.checkout_snapshot->>'tokenPurchaseCount' is null
    and (o.product_id='netflix' or o.checkout_snapshot @> '{"readyStock":true}' or o.checkout_snapshot @> '{"deliveryType":"ready_account"}'
     or o.checkout_snapshot->'items' @> '[{"productId":"netflix"}]' or o.checkout_snapshot->'items' @> '[{"readyStock":true}]'
     or o.checkout_snapshot->'items' @> '[{"deliveryType":"ready_account"}]')
    and coalesce(o.checkout_snapshot->'epointPayment'->>'fulfillmentHold','false')='false'
    and ($1::text[] is null or o.order_code::text=any($1))
    and coalesce(o.checkout_snapshot->>'deliveryCredentialRecovery','false')<>'true'
   order by o.id${apply?' for update of o nowait':''}`,[codes])).rows;
  const relations=(await c.query(`select to_regclass('mirpanel_community.netflix_room_units') rooms,
   to_regclass('mirpanel_community.seller_balance_ledger') seller,to_regclass('mirpanel_community.api_dispatches') supplier,
   to_regclass('mirpanel_community.subscription_renewals') renewals`)).rows[0];
  for(const order of candidates){
   const lines=deliveryLines(order);
   if(order.checkout_snapshot?.items?.some(x=>x.renewalKind==='existing')||
    relations.seller&&(await c.query("select 1 from mirpanel_community.seller_balance_ledger where order_id=$1 and kind in ('netflix','order') limit 1",[order.id])).rowCount||
    relations.supplier&&(await c.query('select 1 from mirpanel_community.api_dispatches where order_id=$1 limit 1',[order.id])).rowCount)continue;
   const records=(await c.query(`select id,line_index,quantity from mirpanel_community.customer_order_deliveries d
    where order_id=$1 and ${liveDeliverySQL('d')} order by delivered_at,id${apply?' for update nowait':''}`,[order.id])).rows;
   if(customerStatus(order,records)!=='completed'&&order.status!=='completed')continue;
   const invalid=[];
   for(const d of records){
    const line=lines[d.line_index],snap=order.checkout_snapshot?.items?.[d.line_index]??order.checkout_snapshot;
    const requiresAccount=line?.productId==='netflix'||snap?.readyStock||snap?.roomStock||snap?.deliveryType==='ready_account';
    if(!requiresAccount)continue; // Historical services/codes may have been fulfilled outside the cabinet.
    const [row]=await ownerCodes(c,order.user_id,d.id);
    const replacement=row&&!row.room_access_ended?await latestProblemDelivery(c,security,d.id,order.id,order.user_id):null;
    if(!readUsableDelivery(security,row,{room:line?.productId==='netflix',requiresAccount:true,legacyMessage:true},replacement))invalid.push(d.id);
   }
   if(!invalid.length&&(records.length||order.status!=='completed'||!lines.every(x=>x.productId==='netflix')))continue;
   if(relations.renewals&&invalid.length&&(await c.query(`select 1 from mirpanel_community.subscription_renewals r join public.payment_orders o on o.id=r.order_id
    where r.source_id=any($1::uuid[]) and o.payment_confirmed and o.status not in ('rejected','cancelled','expired') limit 1`,[invalid])).rowCount)continue;
   changed.push(String(order.order_code));
   if(!apply)continue;
   // Existing delivery IDs remain available for audit/FKs, but cannot
   // count as completed or be returned by the customer credential API.
   if(invalid.length)await c.query(`update mirpanel_community.customer_order_deliveries d set actor=$2||coalesce(actor,'')
    where id=any($1::uuid[]) and ${liveDeliverySQL('d')}`,[invalid,invalidDeliveryPrefix]);
   if(relations.rooms&&invalid.length)await c.query("update mirpanel_community.netflix_room_units set availability='review' where delivery_id=any($1::uuid[])",[invalid]);
   await c.query(`update public.payment_orders set status='approved',completed_at=null,
    checkout_snapshot=coalesce(checkout_snapshot,'{}'::jsonb)||'{"deliveryCredentialRecovery":true}'::jsonb,updated_at=clock_timestamp() where id=$1`,[order.id]);
   await c.query(`insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata)
    values('admin',$1,'order.delivery_credentials_recovered','order',$2,$3)`,[actor,order.id,{orderCode:String(order.order_code),invalidDeliveries:invalid.length}]);
  }
  await c.query('commit');
  return changed;
 }catch(error){await c.query('rollback').catch(()=>{});throw error;}
 finally{c.release();}
}

export async function scanUnreadableDeliveries(pool,security,log=console){
 const orderCodes=await recover(pool,security);
 log?.info('DELIVERY_CREDENTIAL_SCAN',JSON.stringify({count:orderCodes.length,orderCodes}));
 return orderCodes;
}

export async function applyDeliveryRecovery(pool,security,input,actor){
 if(input?.apply!==true||!Array.isArray(input.orderCodes)||input.orderCodes.length<1||
  input.orderCodes.length>50||!input.orderCodes.every(orderCodeValid))
  throw Object.assign(Error('Bərpa üçün sifariş kodlarını və təsdiqi göndərin.'),{status:400});
 return recover(pool,security,{codes:[...new Set(input.orderCodes)],actor});
}
