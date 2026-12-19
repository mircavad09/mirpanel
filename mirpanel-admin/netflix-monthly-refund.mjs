import {postLedger} from './shop.mjs';
import {createHash} from 'node:crypto';
import {addCalendarMonthsMinusDay,bakuDate,safeCalendarDate,shiftCalendarDays} from './payment-order-lifecycle.mjs';
import {centsToMoney,decimalToCents} from './payment-order-report.mjs';
import {quoteNetflixMonthlyRefund} from './netflix-monthly-refund-quote.mjs';

const S='mirpanel_community.';
const manual=message=>Object.assign(Error(message),{code:'CONVERSION_REVIEW'});
const kind='netflix_monthly_conversion';
const label='1 aylıq';

function quoteLine(order,delivery,expected){
 const items=order.checkout_snapshot?.items;
 const mixed=Array.isArray(items)&&items.length>1;
 const index=Number(delivery.line_index);
 const item=items?.[index]??order.checkout_snapshot;
 const plan=item?.planName??order.plan_name;
 const months=Number(String(plan||'').match(/(?:^|[^\d])([36])\s*ay(?:lıq)?(?=$|[^\p{L}])/iu)?.[1]
    ??item?.durationMonths??order.duration_months);
 if((item?.productId??order.product_id)!=='netflix'||months!==expected.months||delivery.quantity!==1||
   Number(item?.quantity??order.quantity)!==1||!delivery.delivered_at||!delivery.room_id)
  throw manual('Netflix məhsul sətri, vahid və ya otaq əlaqəsi dəyişib.');
 const total=decimalToCents(order.amount);
 const cents=mixed?BigInt(item.unitCents):total;
 if(cents!==BigInt(expected.cents)||mixed&&items.reduce((n,i)=>n+BigInt(i.unitCents)*BigInt(i.quantity),0n)!==total)
  throw manual('Ödənilmiş məbləğ dəyişib və ya paketlər üzrə cəm uyğun deyil.');
 return {index,months,plan,total,cents,delivery,mixed,items};
}

// The operator passes the authorized order list explicitly. One locked transaction
// owns the order, account credit, financial facts and audit event.
export async function convertNetflixMonthly(pool,expected,{apply=false}={}){
 const db=await pool.connect();
 try{
  await db.query('begin');
  await db.query("set local lock_timeout='5s';set local statement_timeout='15s'");
  await db.query('select pg_advisory_xact_lock(714025001)');
  const order=(await db.query(`select o.id,o.order_code::text,ow.user_id,o.status,o.currency,o.quantity,o.amount::text,o.payment_confirmed,
   o.product_id,o.plan_name,o.duration_months,o.checkout_snapshot,o.fulfillment_cancellation,o.fulfillment_hold,
   o.service_expires_on::text,o.expiry_notification_on::text,o.plan_stop_snapshot,
   public.payment_baku_date()::text today
   from public.payment_orders o join ${S}community_order_owners ow on ow.order_id=o.id
   join ${S}community_member_numbers m on m.user_id=ow.user_id
   where o.order_code::text=$1 and m.member_number::text=$2 for update of o`,[expected.code,expected.member])).rows[0];
  if(!order)throw manual('Sifariş və müştəri əlaqəsi təsdiqlənmədi.');
  if(order.plan_stop_snapshot?.kind===kind){
   const snapshot=order.plan_stop_snapshot;
   const posted=snapshot.ledgerId?await verifyCredit(db,order,snapshot):null;
   if(snapshot.ledgerId&&!posted)throw manual('Əvvəlki balans yazılışı təsdiqlənmədi.');
   await db.query('commit');
   return {...snapshot,replayed:true,status:'Uğurlu'};
  }
  if(order.plan_stop_snapshot||order.currency!=='AZN'||!order.payment_confirmed||!['completed','approved','reviewing'].includes(order.status)||
     order.fulfillment_hold||order.fulfillment_cancellation?.full)
   throw manual('Sifariş artıq dəyişib və ya ödənilmiş aktiv plan deyil.');
  const deliveries=(await db.query(`select d.id,d.line_index,d.quantity,d.delivered_at,r.id room_id
   from ${S}customer_order_deliveries d left join ${S}netflix_room_units r on r.delivery_id=d.id
   where d.order_id=$1`,[order.id])).rows;
  const matches=deliveries.filter(d=>(order.checkout_snapshot?.items?.[d.line_index]?.productId??order.product_id)==='netflix');
  if(matches.length!==1)throw manual('Sifarişdə bir Netflix təhvili dəqiq təsdiqlənmədi.');
  const line=quoteLine(order,matches[0],expected);
  const start=bakuDate(line.delivery.delivered_at);
  const oldExpiry=(!line.mixed&&safeCalendarDate(order.service_expires_on))||addCalendarMonthsMinusDay(start,line.months);
  if(oldExpiry<order.today||expected.oldExpiry!==oldExpiry)throw manual('Köhnə bitmə tarixi dəyişib və ya müddət bitib.');
  const pending=(await db.query(`select 1 from ${S}scheduled_renewals
    where (source_order_id=$1 or new_order_id=$1 or source_id=any($2::uuid[])) and state not in ('cancelled','expired')
    union all select 1 from ${S}subscription_renewals where order_id=$1 or source_id=any($2::uuid[]) limit 1`,
    [order.id,[order.id,line.delivery.id]])).rowCount;
  if(pending)throw manual('Bağlı yeniləmə var. Əl ilə baxılmalıdır.');
  const previous=(await db.query(`select cents from ${S}community_refunds where order_id=$1`,[order.id])).rows[0];
  const priorLines=order.fulfillment_cancellation?.lines??[];
  const prior=priorLines.find(l=>l.index===line.index);
  if(prior?.quantity||BigInt(previous?.cents??0)!==priorLines.reduce((n,l)=>n+BigInt(l.cents||0),0n))
   throw manual('Əvvəlki qaytarmanın Netflix sətri üzrə bölgüsü təsdiqlənmədi.');
  const q=quoteNetflixMonthlyRefund({cents:line.cents,months:line.months,deliveredOn:start,today:order.today,alreadyRefundedCents:BigInt(prior?.cents??0)});
  if(!q.canApply||q.roundedCents>=line.cents)throw manual('Geri ödəmə yuvarlaqlaşdırma həddinə uyğun gəlmir.');
  const posted=Number(q.differenceCents);
  const owner=(await db.query(`select user_id from ${S}owner_identity where id is true`)).rows[0]?.user_id;
  if(!owner)throw manual('Sahib kimliyi təsdiqlənmədi.');
  const reason=`Netflix ${line.months} aylıq → 1 aylıq, ${q.refundMonths} ay geri qaytarıldı`;
  const key=previous?.cents?conversionKey(order.id):order.id;
  const snapshot={kind,index:line.index,months:line.months,oldPlan:line.plan,oldExpiry,expiresOn:q.expiresOn,cutoffAt:q.cutoff,
    paidCents:Number(line.cents),refundCents:posted,targetCents:Number(q.roundedCents),recognizedCents:Number(line.cents-q.roundedCents),
    originalOrderExpiry:order.service_expires_on,oldReminder:order.expiry_notification_on,ledgerKey:key,roomId:line.delivery.room_id,
    deliveryId:line.delivery.id};
  if(!apply){await db.query('rollback');return {...snapshot,status:'Dry-run'};}
  if(!expected.quote||['index','months','paidCents','refundCents','oldExpiry','cutoffAt','deliveryId','roomId'].some(k=>expected.quote[k]!==snapshot[k]))
   throw manual('Canlı məlumat dry-run nəticəsindən fərqlənir.');
  if((await db.query(`select 1 from ${S}wallet_ledger where request_id=$1 and kind='purchase_refund'`,[key])).rowCount)
   throw manual('Əvvəlki balans krediti var, çevrilmə qeydi uzlaşdırılmalıdır.');
  if(posted){
   const ledger=await postLedger(db,{actor:order.user_id,user:order.user_id,key,cents:posted,kind:'purchase_refund',reason});
   snapshot.ledgerId=ledger.id;
   const proof=await verifyCredit(db,order,snapshot);
   if(!proof)throw Error('BALANCE_CREDIT_UNVERIFIED');
   snapshot.balanceBefore=Number(proof.before_cents);
   snapshot.balanceAfter=Number(proof.after_cents);
  }else{
   const balance=(await db.query(`select cents from ${S}wallet_accounts where user_id=$1 for update`,[order.user_id])).rows[0]?.cents;
   snapshot.balanceBefore=snapshot.balanceAfter=Number(balance??0);
  }
  const recorded=BigInt(previous?.cents??0)+q.differenceCents;
  await db.query(`insert into ${S}community_refunds(order_id,cents) values($1,$2)
    on conflict(order_id) do update set cents=excluded.cents`,[order.id,recorded.toString()]);
  const project=item=>({...item,planName:label,durationMonths:1,durationDays:null,serviceExpiresAt:q.cutoff});
  const checkout=Array.isArray(line.items)?{...order.checkout_snapshot,items:line.items.map((item,i)=>i===line.index?project(item):item)}:
    project(order.checkout_snapshot??{});
  await db.query(`update public.payment_orders set checkout_snapshot=$2,plan_name=case when $3 then plan_name else $4 end,
    duration_months=case when $3 then duration_months else 1 end,
    service_expires_on=case when $3 then service_expires_on else $5::date end,
    expiry_notification_on=case when $3 then expiry_notification_on else $6::date end,
    recognized_amount=$7,voided_amount=$8,plan_stop_reason=$9,plan_stop_snapshot=$10,updated_at=clock_timestamp()
    where id=$1`,[order.id,checkout,line.mixed,label,q.expiresOn,shiftCalendarDays(q.expiresOn,-1),
    centsToMoney(line.total-recorded),centsToMoney(q.roundedCents),reason,snapshot]);
  await db.query(`insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata)
    values('admin',$1,'order.netflix_monthly_conversion','order',$2,$3)`,[owner,order.id,snapshot]);
  await db.query('commit');
  return {...snapshot,status:'Uğurlu'};
 }catch(error){await db.query('rollback');throw error;}finally{db.release();}
}

function conversionKey(id){const h=createHash('sha256').update(kind+':'+id).digest('hex');return h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-a'+h.slice(17,20)+'-'+h.slice(20,32);}

async function verifyCredit(db,order,snapshot){
 const entry=(await db.query(`select id::text,cents,before_cents,after_cents from ${S}wallet_ledger
   where request_id=$1 and user_id=$2 and actor_id=$2 and kind='purchase_refund'`,[snapshot.ledgerKey,order.user_id])).rows[0];
 return entry?.id===snapshot.ledgerId&&Number(entry.cents)===snapshot.refundCents&&
   BigInt(entry.after_cents)-BigInt(entry.before_cents)===BigInt(snapshot.refundCents)?entry:null;
}
