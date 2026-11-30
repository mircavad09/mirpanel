import {createHash} from 'node:crypto';
import {orderLines} from './order-lines.mjs';
import {readEpinbyOrderCosts,exactMoney,exactDecimal} from './epinby-finance.mjs';
import {manualCostEvidence} from './community/manual-cost-evidence.mjs';
const fail=(status,message)=>Object.assign(Error(message),{status});
export const costRevision=x=>createHash('sha256').update(JSON.stringify(x??null)).digest('hex');
const uuid=x=>/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x||'');
export async function orderProcurementCost(pool,id,actor,input){
 const c=await pool.connect();try{
  await c.query(input?'begin':'begin read only');
  const o=(await c.query('select * from public.payment_orders where id=$1'+(input?' for update':''),[id])).rows[0];if(!o)throw fail(404,'Sifariş tapılmadı.');
  const rows=async()=>{
   const all=(await c.query(`select d.id,d.line_index,d.quantity,d.delivered_at,d.cost_evidence from mirpanel_community.customer_order_deliveries d where d.order_id=$1 order by d.delivered_at,d.id`,[id])).rows;
   const costs=(await readEpinbyOrderCosts(c,[id])).get(id),lines=orderLines(o.checkout_snapshot);
   // A manual delivery can supersede a dispatch before any execution unit is
   // created. Retain the order/line supplier identity without inventing a cost.
   const hasDispatches=(await c.query("select to_regclass('mirpanel_community.api_dispatches') present")).rows[0].present;
   const epinbyLines=hasDispatches?new Set((await c.query("select line_index from mirpanel_community.api_dispatches where order_id=$1 and supplier_id='e91bb000-0000-4000-8000-000000000001' and settings->>'provider'='epinby'",[id])).rows.map(x=>Number(x.line_index))):new Set();
   return all.map(d=>{const line=lines[d.line_index],saved=o.cost_lines_snapshot?.[d.line_index],units=costs?.get(d.line_index)||[],unit=units.find(u=>u.unit_id===d.id),supplier=unit?.supplier_charge||unit?.execution_quote;
    const snapshot=saved?.unitCost!=null?String(saved.unitCost):lines.length<=1&&o.cost_price_snapshot!=null?exactDecimal(exactMoney(o.cost_price_snapshot)/BigInt(line?.quantity||o.quantity||1)):null;
    const currentCost=d.cost_evidence||supplier||(snapshot!=null?{amount:snapshot,currency:'AZN',exchangeRate:'1',azn:snapshot,source:saved?.source||o.cost_source||'order_snapshot'}:null);
    const epinby=epinbyLines.has(Number(d.line_index))||units.some(u=>u.supplier_product_id)||['epinby_manual','epinby_auto'].includes(d.cost_evidence?.purchaseSource)||o.checkout_snapshot?.items?.[d.line_index]?.supplier?.provider==='epinby';
    return {...d,title:line?.title||o.product_title,plan:line?.planName||o.plan_name,epinby:!!epinby,currentCost,revision:costRevision({record:d.cost_evidence,currentCost})};});
  };
  if(!input){const result={orderCode:o.order_code,deliveries:await rows()};await c.query('commit');return result;}
  if(!uuid(input.requestId)||!uuid(input.deliveryId)||!/^[a-f0-9]{64}$/.test(input.expectedRevision||''))throw fail(400,'Maya təsdiqi düzgün deyil.');
  const reference=String(input.reference||'').trim();if(reference.length>160||/[\x00-\x1f]/.test(reference))throw fail(400,'Alış istinadı düzgün deyil.');
  const fingerprint=costRevision(input),prior=(await c.query("select metadata from public.payment_audit_log where entity_id=$1 and action='order.procurement_cost_saved' and metadata->>'requestId'=$2",[id,input.requestId])).rows[0];
  if(prior){if(prior.metadata.fingerprint!==fingerprint)throw fail(409,'Eyni sorğu dəyişdirilib.');await c.query('commit');return {ok:true,replayed:true};}
  if(!o.payment_confirmed||o.fulfillment_cancellation)throw fail(409,'Ödəniş və ləğv vəziyyətini əvvəl yoxlayın.');
  const d=(await rows()).find(d=>d.id===input.deliveryId);if(!d)throw fail(409,'Uyğun əl ilə təhvil qeydi yoxdur.');
  if(d.revision!==input.expectedRevision)throw fail(409,'Maya başqa admin tərəfindən dəyişib. Pəncərəni yenidən açın.');
  const note=String(input.cost?.note||'').trim();if(!note)throw fail(400,'Maya düzəlişinin səbəbini yazın.');
  if(['epinby_manual','epinby_auto'].includes(input.cost?.purchaseSource)&&!d.epinby)throw fail(400,'Bu məhsul Epinby alışına bağlı deyil.');
  if(input.cost?.purchaseSource==='epinby_auto'&&d.currentCost?.source!=='supplier_charge'&&d.currentCost?.purchaseSource!=='epinby_auto')throw fail(400,'Avtomatik alış sübutu yoxdur.');
  const ownAzn=input.cost?.currency==='AZN';
  const evidence=manualCostEvidence({...input.cost,purchaseSource:input.cost?.purchaseSource==='epinby_auto'?'epinby_manual':input.cost?.purchaseSource,...(ownAzn?{exchangeRate:'1',purchasedAt:input.cost?.purchasedAt||new Date().toISOString()}:{}),note},actor);
  if(evidence&&input.cost?.purchaseSource==='epinby_auto')evidence.purchaseSource='epinby_auto';
  if(evidence&&ownAzn&&!input.cost?.purchasedAt)evidence.purchasedAt=d.currentCost?.purchasedAt||null;if(!evidence)throw fail(400,'Faktiki maya təsdiqi tələb olunur.');
  await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))',['procurement:'+evidence.purchaseSource+':'+reference]);
  const duplicate=reference?await c.query("select 1 from mirpanel_community.customer_order_deliveries where id<>$1 and cost_evidence->>'reference'=$2 and cost_evidence->>'purchaseSource'=$3",[d.id,reference,evidence.purchaseSource]):{rowCount:0};if(duplicate.rowCount)throw fail(409,'Bu alış başqa təhvilə artıq bağlanıb. Bölünmüş alış üçün ayrıca sübut tələb olunur.');
  if(reference)evidence.reference=reference;
  await c.query('update mirpanel_community.customer_order_deliveries set cost_evidence=$2 where id=$1',[d.id,evidence]);
  await c.query("insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata) values('admin',$1,'order.procurement_cost_saved','order',$2,$3)",[actor,id,{requestId:input.requestId,fingerprint,deliveryId:d.id,lineIndex:d.line_index,quantity:d.quantity,before:d.cost_evidence,previousEffectiveCost:d.currentCost,reason:note,at:new Date().toISOString(),after:evidence}]);
  await c.query('commit');return {ok:true};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}
