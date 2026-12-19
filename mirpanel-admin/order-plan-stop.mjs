import {bakuDate,addCalendarMonthsMinusDay,shiftCalendarDays,structuredDurationMonths} from './payment-order-lifecycle.mjs';
import {centsToMoney,decimalToCents} from './payment-order-report.mjs';
import {ensureSchema} from './community/schema-setup.mjs';

const fail=(status,message)=>Object.assign(new Error(message),{status});
const orders='public.payment_orders';
export function ensureOrderPlanStop(pool){
 return ensureSchema(pool,'order-plan-stop-v1',`
   alter table public.payment_orders
     add column if not exists plan_stopped_at timestamptz,
     add column if not exists plan_stopped_by text,
     add column if not exists recognized_amount numeric(14,2),
     add column if not exists voided_amount numeric(14,2),
     add column if not exists plan_stop_reason text,
     add column if not exists plan_stop_snapshot jsonb;
   notify pgrst, 'reload schema';`);
}

export function planStopAmounts({totalCents,months,start,today}){
 if(!Number.isInteger(months)||months<=1||months>120||totalCents<0n||
   !addCalendarMonthsMinusDay(start,months)||today<start)return null;
 let used=1;
 while(used<months&&today>addCalendarMonthsMinusDay(start,used))used++;
 const retained=(totalCents*BigInt(used)+BigInt(Math.floor(months/2)))/BigInt(months);
 return {months,used,remainingMonths:months-used,expiresOn:addCalendarMonthsMinusDay(start,used),
  retained:centsToMoney(retained),voided:centsToMoney(totalCents-retained)};
}

function eligiblePlan(order){
 if(!order?.completed_at||!['approved','completed'].includes(order.status)||
    order.currency!=='AZN'||order.fulfillment_cancellation)return null;
 const items=order.checkout_snapshot?.items;
 const line=Array.isArray(items)&&items.length===1?items[0]:null;
 if(Array.isArray(items)&&items.length!==1||line?.renewalKind==='existing')return null;
 const saved=line??order.checkout_snapshot;
 const label=line?.planName??order.plan_name;
 if(/\bgün(?:lük)?\b/iu.test(label||'')||Number(saved?.durationDays)>0)return null;
 return structuredDurationMonths({durationMonths:saved?.durationMonths??order.duration_months})||
   Number(String(label||'').match(/^([1-9]\d*)\s*ay(?:lıq)?(?=$|[^\p{L}])/iu)?.[1]||0);
}

export function publicPlanStop(order,now=new Date()){
 if(order?.plan_stopped_at&&order.plan_stop_snapshot){
  const {months,used,expiresOn}=order.plan_stop_snapshot;
  return {months,used,expiresOn,stopped:true,canUndo:bakuDate(order.plan_stopped_at)===bakuDate(now)};
 }
 return null;
}

export function canPreviewPlanStop(order,now=new Date()){
 return !order?.plan_stopped_at&&eligiblePlan(order)>1&&
  (!order.service_expires_on||order.service_expires_on>=bakuDate(now));
}

export async function changeOrderPlan(pool,id,{action='preview',actor,reason='',expected}={},now=new Date()){
 if(!actor)throw fail(403,'Əməliyyat yalnız sahibə açıqdır.');
 if(!['preview','stop','undo'].includes(action)||typeof reason!=='string'||reason.length>500)throw fail(400,'Əməliyyat və səbəb düzgün deyil.');
 const db=await pool.connect();
 try{
  await db.query('begin');
  const order=(await db.query(`select id,status,amount,currency,completed_at,duration_months,plan_name,checkout_snapshot,
    fulfillment_cancellation,service_expires_on::text,expiry_notification_on::text,plan_stopped_at,plan_stop_snapshot
    from ${orders} where id=$1 for update`,[id])).rows[0];
  if(!order)throw fail(404,'Sifariş tapılmadı.');
  const stopped=publicPlanStop(order,now);
  let result;
  if(action==='undo'){
   if(!stopped?.canUndo)throw fail(409,'Dayandırmanı yalnız həmin gün ləğv etmək mümkündür.');
   const snapshot=order.plan_stop_snapshot;
   const write=await db.query(`update ${orders} set service_expires_on=$2,expiry_notification_on=$3,plan_stopped_at=null,
     plan_stopped_by=null,recognized_amount=null,voided_amount=null,plan_stop_reason=null,plan_stop_snapshot=null
     where id=$1 and service_expires_on=$4 and jsonb_typeof(fulfillment_cancellation) is distinct from 'object'`,
   [id,snapshot.originalExpiry,snapshot.originalReminder,snapshot.expiresOn]);
   if(!write.rowCount)throw fail(409,'Sifarişin vəziyyəti dəyişib.');
   await audit(db,id,actor,'order.plan_stop_undone',snapshot);
   result={stopped:false};
  }else if(stopped){
   result={...stopped,replayed:action==='stop'};
  }else{
   const months=eligiblePlan(order);
   if(!(months>1))throw fail(409,'Bu sifariş aktiv çoxaylıq plan deyil.');
   const deliveries=(await db.query(`select id,(delivered_at at time zone 'Asia/Baku')::date::text on_date
     from mirpanel_community.customer_order_deliveries where order_id=$1`,[id])).rows;
   if(new Set(deliveries.map(row=>row.on_date)).size>1)throw fail(409,'Fərqli günlərdə təhvil verilən hesablar üçün vahid plan tarixi yoxdur.');
   const start=deliveries[0]?.on_date??bakuDate(order.completed_at),today=bakuDate(now);
   const originalExpiry=order.service_expires_on||addCalendarMonthsMinusDay(start,months);
   const amounts=planStopAmounts({totalCents:decimalToCents(order.amount),months,start,today});
   if(!amounts||originalExpiry<today)throw fail(409,'Bu sifariş aktiv çoxaylıq plan deyil.');
   // A day already paid for can stay available, but stopping must never extend the original term.
   if(amounts.expiresOn>originalExpiry)amounts.expiresOn=originalExpiry;
   result={...amounts,stopped:false};
   if(action==='stop'){
    if(expected?.expiresOn!==amounts.expiresOn||expected?.retained!==amounts.retained||expected?.voided!==amounts.voided)
     throw fail(409,'Hesablama dəyişib. Sifarişi yenidən yoxlayın.');
    const sources=deliveries.map(row=>row.id).concat(id);
    const renewal=(await db.query(`select 1 from mirpanel_community.subscription_renewals
      where order_id=$1 or source_id=any($2::uuid[]) limit 1`,[id,sources])).rowCount;
    const scheduled=(await db.query(`select 1 from mirpanel_community.scheduled_renewals
      where (source_order_id=$2 or source_id=any($1::uuid[])) and state not in ('cancelled','expired') limit 1`,[sources,id])).rowCount;
    if(renewal||scheduled)throw fail(409,'Bu sifarişə ayrıca yeniləmə bağlıdır.');
    const snapshot={...amounts,originalExpiry:order.service_expires_on,originalReminder:order.expiry_notification_on,
      cutoffAt:shiftCalendarDays(amounts.expiresOn,1)+'T00:00:00+04:00'};
    await db.query(`update ${orders} set service_expires_on=$2,expiry_notification_on=null,plan_stopped_at=$3,
      plan_stopped_by=$4,recognized_amount=$5,voided_amount=$6,plan_stop_reason=$7,plan_stop_snapshot=$8
      where id=$1`,[id,amounts.expiresOn,now,actor,amounts.retained,amounts.voided,reason.trim()||null,JSON.stringify(snapshot)]);
    await audit(db,id,actor,'order.plan_stopped',{...snapshot,reason:reason.trim()||null});
    result={...result,stopped:true,canUndo:true};
   }
  }
  await db.query('commit');
  return result;
 }catch(error){await db.query('rollback');throw error;}finally{db.release();}
}

async function audit(db,id,actor,action,metadata){
 await db.query(`insert into public.payment_audit_log (actor_type,actor_ref,action,entity_type,entity_id,metadata)
  values ('admin',$1,$2,'order',$3,$4)`,[actor,action,id,JSON.stringify(metadata)]);
}
