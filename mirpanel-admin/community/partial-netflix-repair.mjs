import {ensureSchema} from './schema-setup.mjs';
import {deliveryLines} from './order-delivery.mjs';
import {completedUnits,cancelledUnits,unitKey} from './completed-refund-units.mjs';

const candidate=`fulfillment_cancellation->>'mode'='completed_refund'
 and fulfillment_cancellation->>'full'='false'
 and (fulfillment_cancellation->'units' is null or fulfillment_cancellation->'units'='null'::jsonb)
 and (product_id='netflix' or checkout_snapshot->'items' @> '[{"productId":"netflix"}]')`;

async function repair(c,id,log){
 const order=(await c.query(`select * from public.payment_orders where id=$1 and ${candidate} for update`,[id])).rows[0];
 if(!order)return {ok:true,repaired:false};
 const skip=()=>{log.warn('PARTIAL_REFUND_REPAIR_SKIPPED '+id);return {ok:true,repaired:false,reviewRequired:true};};
 const lines=deliveryLines(order),old=order.fulfillment_cancellation;
 const records=(await c.query('select id,line_index,quantity from mirpanel_community.customer_order_deliveries where order_id=$1 order by delivered_at,id',[id])).rows;
 const units=completedUnits(lines,records);
 if(!Array.isArray(old.lines)||new Set(old.lines.map(x=>x.index)).size!==old.lines.length||
  old.lines.some(x=>!Number.isSafeInteger(x.quantity)||x.quantity<1||x.quantity>lines[x.index]?.quantity||lines[x.index]?.productId!=='netflix'))return skip();
 const removed=cancelledUnits(old,units),keys=new Set(removed.map(unitKey)),netflix=units.filter(x=>lines[x.index].productId==='netflix');
 if(!removed.length||removed.length>=units.length||!netflix.length||netflix.some(x=>!x.deliveryId)||new Set(netflix.map(x=>x.deliveryId)).size!==netflix.length)return skip();
 const ids=netflix.map(x=>x.deliveryId);
 const rooms=(await c.query(`select id,delivery_id,availability,to_jsonb(r)->>'deleted_at' deleted,
  to_jsonb(r)->>'legacy_assignment_id' legacy,to_jsonb(r)->>'sale_reservation_id' reservation
  from mirpanel_community.netflix_room_units r where delivery_id=any($1::uuid[]) order by id for update`,[ids])).rows;
 if(rooms.length!==ids.length||new Set(rooms.map(x=>x.delivery_id)).size!==ids.length||
  rooms.some(x=>x.deleted||x.legacy||x.reservation||!['review','available'].includes(x.availability)))return skip();
 const removedIds=removed.map(x=>x.deliveryId);
 if((await c.query("select to_regclass('mirpanel_community.subscription_renewals') present")).rows[0].present&&
  (await c.query(`select 1 from mirpanel_community.subscription_renewals r join public.payment_orders o on o.id=r.order_id
   where r.source_id=any($1::uuid[]) and o.payment_confirmed and o.status not in ('cancelled','rejected','expired') limit 1`,[removedIds])).rowCount)return skip();
 await c.query("update mirpanel_community.netflix_room_units set delivery_id=null,availability='review' where delivery_id=any($1::uuid[])",[removedIds]);
 await c.query("update mirpanel_community.netflix_room_units set availability='available' where delivery_id=any($1::uuid[]) and availability='review'",[ids.filter(x=>!removedIds.includes(x))]);
 await c.query('update public.payment_orders set fulfillment_cancellation=$2 where id=$1',[id,{...old,units:removed,retainDeliveredCost:false}]);
 return {ok:true,repaired:true,orderCode:order.order_code};
}

export async function repairPartialNetflixOrder(pool,id,log=console){
 const c=await pool.connect();
 try{await c.query('begin');await c.query("set local lock_timeout='2s'");const result=await repair(c,id,log);await c.query('commit');return result;}
 catch(e){await c.query('rollback');throw e;}finally{c.release();}
}

export async function partialNetflixRepairPreview(pool,id){
 const {rows:[o]}=await pool.query(`select * from public.payment_orders where id=$1 and ${candidate}`,[id]);
 if(!o)return null;
 return {repairAvailable:true,orderCode:o.order_code,paidCents:Math.round(Number(o.amount)*100),
  previousRefundCents:o.fulfillment_cancellation.refundCents||0,
  lines:deliveryLines(o).map(({title,planName})=>({title,plan:planName}))};
}

export async function ensurePartialNetflixRepair(pool,log=console){
 const {rows:[r]}=await pool.query(`select to_regclass('mirpanel_community.netflix_room_units') rooms,
  exists(select 1 from pg_attribute where attrelid=to_regclass('public.payment_orders') and attname='fulfillment_cancellation' and not attisdropped) cancellation`);
 if(!r.rooms||!r.cancellation)return;
 const repaired=[];
 await ensureSchema(pool,'partial-netflix-repair','select 1 -- legacy completed-refund room repair',{seed:async c=>{
  for(const {id} of (await c.query(`select id from public.payment_orders where ${candidate} order by id`)).rows){
   const result=await repair(c,id,log);if(result.repaired)repaired.push(result.orderCode);
  }
 }});
 if(repaired.length)log.info('PARTIAL_REFUND_REPAIR_APPLIED',JSON.stringify({count:repaired.length,orderCodes:repaired}));
 return repaired;
}
