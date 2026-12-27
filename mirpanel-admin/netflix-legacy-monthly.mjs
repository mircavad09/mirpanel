import {randomUUID} from 'node:crypto';
import {postLedger} from './shop.mjs';
import {safeCalendarDate,addCalendarMonthsMinusDay} from './payment-order-lifecycle.mjs';
import {hasOpenRoomPayment} from './community/netflix-room-sheet-sync.mjs';

export const LEGACY_CONVERSION='order.netflix_legacy_monthly';
const S='mirpanel_community.';
const review=message=>Object.assign(Error(message),{code:'LEGACY_REVIEW'});

export function validateLegacyBatch(rows){
 if(!Array.isArray(rows)||rows.length!==12||rows.some(r=>!r||!/^\d+$/.test(r.code)||!/^\d+$/.test(r.member)||
  !safeCalendarDate(r.oldExpiry)||!safeCalendarDate(r.expiresOn)||r.expiresOn>r.oldExpiry||
  ![0,550,1100,1500].includes(r.cents)||typeof r.release!=='boolean'||
  (r.cents===0)!==(r.expiresOn===r.oldExpiry)||r.release&&r.cents!==1100)||
  new Set(rows.map(r=>r.code)).size!==12||new Set(rows.map(r=>r.member)).size!==12||
  rows.filter(r=>r.cents).length!==10||rows.reduce((n,r)=>n+r.cents,0)!==10550||rows.filter(r=>r.release).length!==1)
  throw review('Təsdiqlənmiş 12 sətir və 105,50 ₼ şərti ödənilmədi.');
}

// No HTTP entry point. Every row is locked and applied separately.
export async function convertLegacyMonthly(pool,input,{apply=false,quote}={}){
 const db=await pool.connect();
 try{
  await db.query(apply?'begin':'begin read only');
  await db.query("set local lock_timeout='4s'; set local statement_timeout='12s'");
  if(apply)await db.query('select pg_advisory_xact_lock(714025001)');
  const o=(await db.query(`select a.id,a.user_id,m.member_number::text member,a.room_id,a.paid_until::text expiry,
   (a.created_at at time zone 'Asia/Baku')::date::text starts,a.plan_name,a.duration_months,a.plan_index,a.plan_key,a.amount::text,
   public.payment_baku_date()::text today from ${S}netflix_room_legacy a
   join ${S}community_member_numbers m on m.user_id=a.user_id where a.order_number::text=$1
   ${apply?'for update of a,m':''}`,[input.code])).rows[0];
  if(!o||o.member!==input.member)throw review('Sifariş və müştəri uyğun deyil.');
  const previous=(await db.query(`select metadata from public.payment_audit_log where action=$1 and entity_id=$2`,[LEGACY_CONVERSION,o.id])).rows;
  const credits=(await db.query(`select id::text,cents,before_cents,after_cents,kind,user_id from ${S}wallet_ledger
    where request_id=$1 or (user_id=$2 and kind='purchase_refund' and reason ~ $3)`,
    [o.id,o.user_id,'(^|[^0-9])'+input.code+'([^0-9]|$)'])).rows;
  if(previous.length){
   const p=previous[0].metadata;
   if(previous.length!==1||p.cents!==input.cents||p.expiresOn!==input.expiresOn||p.oldExpiry!==input.oldExpiry||
    o.expiry!==p.expiresOn||o.plan_name!=='1 aylıq'||o.duration_months!==1||
    (input.cents?credits.length!==1||credits[0].id!==p.ledgerId||Number(credits[0].cents)!==input.cents||
      credits[0].user_id!==o.user_id||credits[0].kind!=='purchase_refund'||Number(credits[0].after_cents)-Number(credits[0].before_cents)!==input.cents:credits.length))
    throw review('Əvvəlki audit və balans qeydi uyğun gəlmir.');
   await db.query('rollback');return {...p,replayed:true};
  }
  if(credits.length||o.expiry!==input.oldExpiry)throw review('Bitmə tarixi dəyişib və ya əvvəlki qaytarma var.');
  const room=(await db.query(`select id,legacy_assignment_id,delivery_id,deleted_at,room_key,sale_reservation_id,
    to_jsonb(r)->'replacement_hold' replacement_hold from ${S}netflix_room_units r where id=$1 ${apply?'for update':''}`,[o.room_id])).rows[0];
  if(!room||room.legacy_assignment_id!==o.id||room.delivery_id||room.deleted_at||room.sale_reservation_id||
    Date.parse(room.replacement_hold?.expiresAt)>Date.now())throw review('Otağın cari təyinatı uyğun gəlmir.');
  if(input.release&&(room.room_key!=='2'||addCalendarMonthsMinusDay(o.starts,1)>o.today))throw review('2-ci otağın birinci ayı bitməyib və ya otaq uyğun deyil.');
  if(apply&&!(await db.query('select pg_try_advisory_xact_lock(hashtextextended($1,0)) locked',
    ['renew-existing:'+o.user_id+':'+o.id])).rows[0].locked)throw review('Yeniləmə yoxlaması davam edir.');
  if(await hasOpenRoomPayment(db,{id:room.id,legacy_assignment_id:o.id,user_id:o.user_id},true)||
   (await db.query(`select 1 from ${S}subscription_renewals where source_id=$1
    union all select 1 from ${S}scheduled_renewals where (source_id=$1 or source_order_id=$1) and state not in ('cancelled','expired') limit 1`,[o.id])).rowCount)
   throw review('Bağlı yeniləmə və ya açıq ödəniş var.');
  const result={...input,assignmentId:o.id,roomId:room.id,
   oldPlan:o.plan_name,oldMonths:o.duration_months,oldPlanIndex:o.plan_index,oldPlanKey:o.plan_key,oldAmount:o.amount};
  if(!apply){await db.query('rollback');return result;}
  if(!quote||Object.keys(result).some(k=>result[k]!==quote[k]))throw review('Dry-run nəticəsi dəyişib.');
  const owner=(await db.query(`select user_id from ${S}owner_identity where id is true`)).rows[0]?.user_id;
  if(!owner)throw review('Sahib kimliyi təsdiqlənmədi.');
  await db.query(`select id from ${S}"user" where id=$1 for update`,[o.user_id]);
  if(input.cents){
   const ledger=await postLedger(db,{actor:o.user_id,user:o.user_id,key:o.id,cents:input.cents,kind:'purchase_refund',
    reason:`Netflix №${input.code} · istifadə olunmayan aylar üçün qaytarma`});
   result.ledgerId=ledger.id;
   const v=(await db.query(`select before_cents,after_cents from ${S}wallet_ledger where id=$1`,[ledger.id])).rows[0];
   result.before=Number(v.before_cents);result.after=Number(v.after_cents);
   if(result.after-result.before!==input.cents)throw Error('LEGACY_CREDIT_UNVERIFIED');
  }
  await db.query(`update ${S}netflix_room_legacy set paid_until=$2,plan_name='1 aylıq',duration_months=1,plan_index=null,plan_key=null where id=$1`,[o.id,input.expiresOn]);
  if(input.release){
   result.historyId=randomUUID();
   await db.query(`insert into ${S}netflix_room_assignment_history(id,room_id,actor,ends_on) values($1,$2,$3,$4)`,
    [result.historyId,room.id,owner,input.expiresOn]);
   if((await db.query(`update ${S}netflix_room_units set legacy_assignment_id=null,availability='review' where id=$1 and legacy_assignment_id=$2`,[room.id,o.id])).rowCount!==1)
    throw Error('LEGACY_ROOM_RELEASE_UNVERIFIED');
  }
  await db.query(`insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata) values('admin',$1,$2,'netflix_room_legacy',$3,$4)`,
   [owner,LEGACY_CONVERSION,o.id,{...result,approvedByOwner:true}]);
  await db.query('commit');return result;
 }catch(e){await db.query('rollback');throw e;}finally{db.release();}
}
