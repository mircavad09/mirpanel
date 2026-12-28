import {randomUUID} from 'node:crypto';
import {replacementHeld} from './replacement-stock-hold.mjs';

export const refundedProblemReason='Problemli hesab · ödəniş qaytarılıb';

// Caller owns the fulfillment advisory lock and the order row lock.
// A unit cancelled from the problem window may be faulty: it leaves the customer
// but waits in the existing review state until an admin checks it.
export async function releaseCancelledStock(c,{orderId,actor,deliveryIds,bindings,legacyRooms=false,order,removed=[],problem=false}){
 const targets=new Set(deliveryIds);
 const roomIds=bindings.rooms.filter(r=>targets.has(r.delivery_id)).map(r=>r.id);
 const stockIds=bindings.stock.filter(r=>targets.has(r.delivery_id)).map(r=>r.id);
 const result={returned:0,skipped:[]},restored=new Set();
 if(!roomIds.length&&!stockIds.length)return result;
 const skip=(kind,id,reason)=>result.skipped.push({kind,id,reason});
 const {rows:[tables]}=await c.query(`select to_regclass('mirpanel_community.problem_stock_deliveries') replacements,
  to_regclass('mirpanel_community.ready_stock_management') management,
  to_regclass('mirpanel_community.netflix_room_assignment_history') room_history,
  exists(select 1 from pg_attribute where attrelid=to_regclass('mirpanel_community.ready_stock_units') and attname='review_reason' and not attisdropped) review`);
 const replaced=tables.replacements?new Set((await c.query(`select old_unit_id from mirpanel_community.problem_stock_deliveries
  where old_unit_id=any($1::uuid[])`,[[...roomIds,...stockIds]])).rows.map(x=>x.old_unit_id)):new Set();
 if(roomIds.length){
  const {rows}=await c.query(`select r.id,r.delivery_id,r.availability,g.ends_on::text,
   to_jsonb(r)->>'deleted_at' deleted,to_jsonb(r)->>'legacy_assignment_id' assigned,
   to_jsonb(r)->>'sale_reservation_id' reserved,to_jsonb(r)->'replacement_hold' replacement_hold,
   coalesce((to_jsonb(r)->>'stock_ends_on')::date,g.ends_on)<=public.payment_baku_date() expired,
   g.created_by like 'synthetic:%' synthetic,
   exists(select 1 from public.payment_audit_log a where a.entity_id::text=$2::text
    and a.action='order.stock_problem_pending' and a.metadata->>'roomId'=r.id::text) marked
   from mirpanel_community.netflix_room_units r join mirpanel_community.netflix_room_groups g on g.id=r.group_id
   where r.id=any($1::uuid[]) order by r.id for update of r`,[roomIds,orderId]);
  const renewals=bindings.relations.renewals?new Set((await c.query(`select distinct v.source_id
   from mirpanel_community.subscription_renewals v join public.payment_orders o on o.id=v.order_id
   where v.source_id=any($1::uuid[]) and o.payment_confirmed and o.status not in ('cancelled','rejected','expired','returned','refunded')`,[deliveryIds])).rows.map(x=>x.source_id)):new Set();
  for(const r of rows){
   const reason=!targets.has(r.delivery_id)?'reassigned':r.deleted?'deleted':replaced.has(r.id)?'replaced':
    r.marked||r.availability!=='available'&&!(legacyRooms&&r.availability==='review')?'review':
    r.expired?'expired':r.synthetic?'synthetic':renewals.has(r.delivery_id)?'paid_renewal':
    r.assigned||r.reserved||replacementHeld(r)?'reserved':null;
   if(problem&&!['reassigned','deleted'].includes(reason)){
    const bound=['replaced','paid_renewal','reserved'].includes(reason);
    if((await c.query(`update mirpanel_community.netflix_room_units set availability='review'${bound?'':',delivery_id=null'}
     where id=$1 and delivery_id=$2`,[r.id,r.delivery_id])).rowCount!==1)throw Error('CANCEL_STOCK_BINDING_CHANGED');
    if(!bound&&tables.room_history)await c.query(`insert into mirpanel_community.netflix_room_assignment_history
     (id,room_id,delivery_id,actor,ends_on) values($1,$2,$3,$4,$5)`,[randomUUID(),r.id,r.delivery_id,'problem-refund:'+actor,r.ends_on]);
    skip('room',r.id,'review');continue;
   }
   if(reason){skip('room',r.id,reason);continue;}
   if((await c.query(`update mirpanel_community.netflix_room_units set delivery_id=null,availability='available'
    where id=$1 and delivery_id=$2`,[r.id,r.delivery_id])).rowCount!==1)throw Error('CANCEL_STOCK_BINDING_CHANGED');
   if(tables.room_history)await c.query(`insert into mirpanel_community.netflix_room_assignment_history
    (id,room_id,delivery_id,actor,ends_on) values($1,$2,$3,$4,$5)`,[randomUUID(),r.id,r.delivery_id,'cancelled:'+actor,r.ends_on]);
   result.returned++;
   restored.add(r.delivery_id);
  }
 }
 if(stockIds.length){
  const {rows}=await c.query(`select u.id,u.delivery_id,to_jsonb(u)->>'review_reason' review,
   to_jsonb(u)->'replacement_hold' replacement_hold,
   ${tables.management?'m.deleted_at,m.assignment_id':'null deleted_at,null assignment_id'}
   from mirpanel_community.ready_stock_units u
   ${tables.management?'left join mirpanel_community.ready_stock_management m on m.unit_id=u.id':''}
   where u.id=any($1::uuid[]) order by u.id for update of u`,[stockIds]);
  for(const u of rows){
   const reason=!targets.has(u.delivery_id)?'reassigned':u.deleted_at?'deleted':replaced.has(u.id)?'replaced':
    u.review!=null?'review':u.assignment_id||replacementHeld(u)?'reserved':null;
   if(problem&&!['reassigned','deleted'].includes(reason)){
    // Without the review columns the unit simply stays bound, so it cannot be sold.
    if(tables.review)await c.query(`update mirpanel_community.ready_stock_units set review_reason=coalesce(review_reason,$3),
     review_original_cipher=coalesce(review_original_cipher,message_cipher)${['replaced','reserved'].includes(reason)?'':',delivery_id=null'}
     where id=$1 and delivery_id=$2`,[u.id,u.delivery_id,refundedProblemReason]);
    skip('account',u.id,'review');continue;
   }
   if(reason){skip('account',u.id,reason);continue;}
   if((await c.query('update mirpanel_community.ready_stock_units set delivery_id=null where id=$1 and delivery_id=$2',
    [u.id,u.delivery_id])).rowCount!==1)throw Error('CANCEL_STOCK_BINDING_CHANGED');
   result.returned++;
   restored.add(u.delivery_id);
  }
 }
 // Reopen only the sales limit slots of units actually returned, not credentials.
 if(order?.checkout_snapshot?.cartVersion===2&&restored.size){
  const selected=removed.filter(u=>restored.has(u.deliveryId)).map(u=>({
   key:order.checkout_snapshot.items[u.index]?.lineId,ordinal:u.ordinal
  })).filter(u=>u.key);
  if(selected.length)await c.query(`with slots as (
   select l.reservation_id,l.product_id,coalesce(l.snapshot->>'lineId',l.product_id||':'||l.plan_id) key,
    row_number() over(partition by coalesce(l.snapshot->>'lineId',l.product_id||':'||l.plan_id) order by l.position)-1 ordinal
   from mirpanel_community.shop_lines l where l.order_id=$1
  )
  update public.employee_stock_units s set state='AVAILABLE',inventory_reservation_id=null,reserved_order_id=null,
   delivered_order_id=null,admin_approved_at=null,employee_id=null,version=version+1
  from slots l join jsonb_to_recordset($2::jsonb) x(key text,ordinal bigint) using(key,ordinal)
  where s.inventory_reservation_id=l.reservation_id and s.product_id=l.product_id
   and s.reserved_order_id=$1 and s.unit_kind='quantity'
   and ((s.state='DELIVERED' and s.delivered_order_id=$1)
     or (s.state in ('RESERVED','DELIVERY_PENDING') and s.delivered_order_id is null))`,
  [orderId,JSON.stringify(selected)]);
 }
 await c.query(`insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata)
  values('admin',$1,'order.cancelled_stock_returned','order',$2,$3)`,[actor,orderId,problem?{...result,cause:refundedProblemReason}:result]);
 return {returned:result.returned,skipped:result.skipped.map(({reason})=>reason)};
}
