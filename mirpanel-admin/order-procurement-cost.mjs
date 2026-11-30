import {createHash} from 'node:crypto';
import {manualCostEvidence} from './community/manual-cost-evidence.mjs';
const fail=(status,message)=>Object.assign(Error(message),{status});
export const costRevision=x=>createHash('sha256').update(JSON.stringify(x??null)).digest('hex');
const uuid=x=>/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x||'');
export async function orderProcurementCost(pool,id,actor,input){
 const c=await pool.connect();try{
  await c.query(input?'begin':'begin read only');
  const o=(await c.query('select id,order_code,payment_confirmed,fulfillment_cancellation from public.payment_orders where id=$1'+(input?' for update':''),[id])).rows[0];if(!o)throw fail(404,'Sifariş tapılmadı.');
  const rows=async()=> (await c.query(`select d.id,d.line_index,d.quantity,d.delivered_at,d.cost_evidence from mirpanel_community.customer_order_deliveries d
   where d.order_id=$1 and exists(select 1 from public.payment_audit_log a where a.entity_id=$1::text and a.action='order.manual_delivery' and a.metadata->>'requestId'=d.id::text) order by d.delivered_at,d.id`,[id])).rows.map(d=>({...d,revision:costRevision(d.cost_evidence)}));
  if(!input){const result={orderCode:o.order_code,deliveries:await rows()};await c.query('commit');return result;}
  if(!uuid(input.requestId)||!uuid(input.deliveryId)||!/^[a-f0-9]{64}$/.test(input.expectedRevision||''))throw fail(400,'Maya təsdiqi düzgün deyil.');
  const reference=String(input.reference||'').trim();if(!reference||reference.length>160||/[\x00-\x1f]/.test(reference))throw fail(400,'Alışın əməliyyat/qəbz nömrəsi tələb olunur.');
  const fingerprint=costRevision(input),prior=(await c.query("select metadata from public.payment_audit_log where entity_id=$1 and action='order.procurement_cost_saved' and metadata->>'requestId'=$2",[id,input.requestId])).rows[0];
  if(prior){if(prior.metadata.fingerprint!==fingerprint)throw fail(409,'Eyni sorğu dəyişdirilib.');await c.query('commit');return {ok:true,replayed:true};}
  if(!o.payment_confirmed||o.fulfillment_cancellation)throw fail(409,'Ödəniş və ləğv vəziyyətini əvvəl yoxlayın.');
  const d=(await rows()).find(d=>d.id===input.deliveryId);if(!d)throw fail(409,'Uyğun əl ilə təhvil qeydi yoxdur.');
  if(d.revision!==input.expectedRevision)throw fail(409,'Maya başqa admin tərəfindən dəyişib. Pəncərəni yenidən açın.');
  const evidence=manualCostEvidence(input.cost,actor);if(!evidence)throw fail(400,'Faktiki maya təsdiqi tələb olunur.');
  await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))',['procurement:'+evidence.purchaseSource+':'+reference]);
  const duplicate=await c.query("select 1 from mirpanel_community.customer_order_deliveries where id<>$1 and cost_evidence->>'reference'=$2 and cost_evidence->>'purchaseSource'=$3",[d.id,reference,evidence.purchaseSource]);if(duplicate.rowCount)throw fail(409,'Bu alış başqa təhvilə artıq bağlanıb. Bölünmüş alış üçün ayrıca sübut tələb olunur.');
  evidence.reference=reference;
  await c.query('update mirpanel_community.customer_order_deliveries set cost_evidence=$2 where id=$1',[d.id,evidence]);
  await c.query("insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata) values('admin',$1,'order.procurement_cost_saved','order',$2,$3)",[actor,id,{requestId:input.requestId,fingerprint,deliveryId:d.id,lineIndex:d.line_index,quantity:d.quantity,before:d.cost_evidence,after:evidence}]);
  await c.query('commit');return {ok:true};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}
