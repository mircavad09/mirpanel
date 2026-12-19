import crypto from 'node:crypto';
import {checkoutFields} from './public/checkout-fields.js';
import {bakuDate,safeCalendarDate} from '../payment-order-lifecycle.mjs';

export function renewedSubscriptionTerm(entry,renewal,today=bakuDate()){
 const completed=renewal?.state==='delivered';
 const end=completed&&renewal.expires_at&&Number.isFinite(Date.parse(renewal.expires_at))?bakuDate(renewal.expires_at):null;
 const expiresOn=safeCalendarDate(end||(completed?entry.expiresOn:renewal?.base_expires_on||entry.expiresOn));
 if(!expiresOn)return {expiresOn:null,days:null,progress:null};
 const days=Math.max(0,Math.round((Date.parse(expiresOn)-Date.parse(today))/86400000));
 const start=completed&&renewal.delivered_at?bakuDate(renewal.delivered_at):entry.startsOn;
 const length=start?(Date.parse(expiresOn)-Date.parse(start))/86400000:0;
 return {expiresOn,days,progress:days===0?0:length>0?Math.min(100,days*100/length):null};
}

// Only the renewal flow uses this schema. New purchases keep their own contract.
export function renewalTerms(product,plan,standard){
 let fields=standard.fields;
 if(product.id==='spotify')fields=checkoutFields(product,{formFields:[
  {key:'email',label:'Spotify e-poçtu',type:'email',required:true},
  {key:'password',label:'Cari Spotify şifrəsi',type:'password',required:true}
 ]});
 if(product.id==='netflix')fields=checkoutFields({...product,id:'netflix-renewal'},{formFields:[
  {key:'roomName',label:'Otağın adı',required:true,maxLength:400},
  {key:'roomCode',label:'Otaq kodu',digits:4,required:true}
 ]});
 const hash=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
 const version=hash(['extend-existing-v1',standard.termsVersion,fields]);
 return {...standard,fields,schemaHash:hash(fields),termsVersion:version,legacyTermsVersion:version};
}
// A calendar date is not an execution instant. Never manufacture midnight.
export function renewalDueAt(value){
 return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)&&Number.isFinite(Date.parse(value))?new Date(value).toISOString():null;
}
export const RENEWAL_WAITING_MESSAGE='Yeniləmə ödənişi qəbul edilib. Mövcud abunəliyiniz bitəndə icraya yönləndiriləcək';
export function missingRenewalSource(snapshot,line){
 return !!line&&snapshot?.scheduledRenewalQueueState!=='paid_waiting'&&!line.renewalScheduleId&&
  ![line.renewalSourceId,line.previousSubscriptionId,line.renewalOrderCode,line.previousOrderCode,
    line.renewalBaseExpiresOn,line.renewalExpiresOn,line.renewalDueAt,snapshot?.scheduledRenewalDueAt].some(Boolean);
}
export function renewalPresentations(snapshot,now=Date.now()){
 const lines=(Array.isArray(snapshot?.items)?snapshot.items:[]).flatMap((line,index)=>{const fresh=line.renewalKind==='netflix-new'&&line.netflixPurchase===true;if(!fresh&&!['existing','new-account'].includes(line.renewalKind))return [];const dueAt=renewalDueAt(snapshot.scheduledRenewalDueAt)||((fresh||line.renewalTimingVersion===1)?renewalDueAt(line.renewalDueAt):null),time=Date.parse(dueAt),known=Number.isFinite(time);const sourceMissing=!known&&missingRenewalSource(snapshot,line);return [{line:index,sourceMissing,title:line.title,planName:line.planName,sourceId:fresh?line.previousSubscriptionId:line.renewalSourceId,sourceOrderCode:fresh?line.previousOrderCode:line.renewalOrderCode,expiresOn:line.renewalBaseExpiresOn,dueAt,needsReview:!known&&!sourceMissing,due:sourceMissing||snapshot.scheduledRenewalQueueState!=='paid_waiting'&&known&&time<=now,timeSource:line.renewalTimeSource||null}];});
 if(lines.length)return lines;const r=snapshot?.recoveredRenewal;if(r?.version!==1||!r.sourceId)return [];const dueAt=r.timingVersion===1?renewalDueAt(r.dueAt):null,time=Date.parse(dueAt);return [{line:0,sourceId:r.sourceId,sourceOrderCode:r.sourceOrderCode,expiresOn:r.expiresOn,dueAt,needsReview:!dueAt||r.historicalDelivery===true,due:!!dueAt&&time<=now&&r.historicalDelivery!==true,historicalDelivery:r.historicalDelivery===true}];
}
export const renewalPresentation=(snapshot,now)=>renewalPresentations(snapshot,now)[0]||null;
export async function paidRenewalLinks(pool,user,codes){
 if(!pool||!codes.length)return new Map();
 const rows=(await pool.query(`select o.order_code,i.v->>'renewalOrderCode' source_code,i.v->>'renewalSourceLine' source_line
 from mirpanel_community.subscription_renewals r join public.payment_orders o on o.id=r.order_id
 join mirpanel_community.community_order_owners u on u.order_id=o.id and u.user_id=r.user_id
 cross join lateral (select o.checkout_snapshot->'items'->r.line_index v) i
 where r.user_id=$1 and r.expires_on is null and o.payment_confirmed and o.status not in('cancelled','rejected','expired')
 and o.fulfillment_cancellation is null and i.v->>'renewalKind'='existing' and i.v->>'renewalOrderCode'=any($2::text[])
 order by o.created_at desc`,[user,codes.map(String)])).rows;
 const map=new Map();for(const r of rows){const key=r.source_code+':'+(r.source_line||'1');if(!map.has(key))map.set(key,r.order_code);}return map;
}
export async function renewalProgress(pool,ids){
 if(!ids.length)return [];
 const scheduled=(await pool.query("select to_regclass('mirpanel_community.scheduled_renewals') as present")).rows[0]?.present;
 return (await pool.query(`select order_id as id,line_index as line,expires_on::text as "expiresOn",null::timestamptz as "expiresAt",base_expires_on::text as "baseExpiresOn"
  from mirpanel_community.subscription_renewals where order_id=any($1::uuid[])
  ${scheduled?`union all select new_order_id,0,(expires_at at time zone 'Asia/Baku')::date::text,expires_at,base_expires_on::text
   from mirpanel_community.scheduled_renewals where new_order_id=any($1::uuid[]) and state in ('awaiting_delivery','delivered')`:''}`,[ids])).rows;
}

export async function renewalAccountEmail(pool,security,source,user){
 const old=(await pool.query('select o.checkout_snapshot from public.payment_orders o join mirpanel_community.community_order_owners u on u.order_id=o.id where o.order_code=$1 and u.user_id=$2',[source.orderCode,user])).rows[0];
 const item=old?.checkout_snapshot?.items?.[(source.sourceLine||1)-1]||old?.checkout_snapshot;
 if(item?.detailsCipher)try{const v=JSON.parse(security.decryptSecret(item.detailsCipher));if(typeof v.email==='string'&&v.email)return v.email;}catch{}
 const d=(await pool.query('select d.message_cipher from mirpanel_community.customer_order_deliveries d join public.payment_orders o on o.id=d.order_id join mirpanel_community.community_order_owners u on u.order_id=o.id where o.order_code=$1 and u.user_id=$2 and d.line_index=$3 order by d.delivered_at desc limit 1',[source.orderCode,user,(source.sourceLine||1)-1])).rows[0];
 if(d)try{const v=JSON.parse(security.decryptSecret(d.message_cipher));if(typeof v.email==='string'&&v.email)return v.email;}catch{}
 if(/^RGA[a-f0-9]{32}$/i.test(source.orderCode)){const managed=(await pool.query('select message_cipher from mirpanel_community.ready_stock_management where assignment_id=$1 and user_id=$2 and deleted_at is null',[source.id,user])).rows[0];if(managed)try{const v=JSON.parse(security.decryptSecret(managed.message_cipher));if(typeof v.email==='string'&&v.email)return v.email;}catch{}}
 return null;
}

// Run only inside the existing authorized completion transaction, after its
// extension trigger. A stale/reassigned source aborts the whole transaction.
export async function finalizeExistingRenewal(db,order,line,actor){
 const item=order.checkout_snapshot?.items?.[line];if(item?.renewalKind!=='existing'||missingRenewalSource(order.checkout_snapshot,item))return;
 const fail=()=>Object.assign(Error('Mövcud hesab / otaq əlaqəsi və ya müddəti dəyişib. Admin yoxlaması tələb olunur.'),{status:409});
 const r=(await db.query('select source_id,user_id,base_expires_on::text,expires_on::text from mirpanel_community.subscription_renewals where order_id=$1 and line_index=$2 for update',[order.id,line])).rows[0];if(!r?.expires_on||r.source_id!==item.renewalSourceId)throw fail();
 if(item.renewalRoomId){
  const legacy=/^LEG[a-f0-9]{32}$/i.test(item.renewalOrderCode);
  const bound=await db.query(`select 1 from mirpanel_community.netflix_room_units u
   where u.id=$1 and to_jsonb(u)->>'deleted_at' is null and (${legacy?'u.legacy_assignment_id=$2':`u.delivery_id=$2 or exists(
    select 1 from mirpanel_community.customer_order_deliveries hd join public.payment_orders ho on ho.id=hd.order_id
    join mirpanel_community.community_order_owners owner on owner.order_id=ho.id and owner.user_id=$3
    where hd.id=u.delivery_id and ho.payment_confirmed and to_jsonb(ho)->>'fulfillment_cancellation' is null
     and ho.checkout_snapshot->'items'->hd.line_index->>'restockHistoricalSourceId'=($2::uuid)::text)`}) for update of u`,legacy?[item.renewalRoomId,r.source_id]:[item.renewalRoomId,r.source_id,r.user_id]);
  if(!bound.rowCount)throw fail();
 }
 if(/^LEG[a-f0-9]{32}$/i.test(item.renewalOrderCode)){
  if(!(await db.query('update mirpanel_community.netflix_room_legacy set paid_until=$4 where id=$1 and user_id=$2 and paid_until=$3 returning id',[r.source_id,r.user_id,r.base_expires_on,r.expires_on])).rowCount)throw fail();
 }
 if(/^RGA[a-f0-9]{32}$/i.test(item.renewalOrderCode)){
  if(!(await db.query('update mirpanel_community.ready_stock_management set paid_until=$4 where assignment_id=$1 and user_id=$2 and paid_until=$3 and deleted_at is null returning unit_id',[r.source_id,r.user_id,r.base_expires_on,r.expires_on])).rowCount)throw fail();
 }
 await db.query("insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata) values('admin',$1,'subscription.renewed','order',$2,$3)",[actor,order.id,{sourceId:r.source_id,line,previousExpiry:r.base_expires_on,expiresOn:r.expires_on}]);
}
