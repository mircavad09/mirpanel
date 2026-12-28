import crypto from 'node:crypto';
import {withReadyAccountHistory} from './ready-stock-management.mjs';
import {bakuDate,safeCalendarDate,addCalendarMonthsMinusDay} from '../payment-order-lifecycle.mjs';
import {parseMoneyCents,planKey} from '../payment-profit.mjs';
import {readProductMessages} from './ready-stock-product-messages.mjs';
import {roomSalesInstalled} from './netflix-room-sale.mjs';
import {roomIdentityMatches} from './netflix-room-sheet-client.mjs';
import {replacementHeld} from './replacement-stock-hold.mjs';

const T='mirpanel_community.netflix_room_legacy';
export const legacyRoomSource='Əvvəlki satış · admin tərəfindən əlavə edilib';
const fail=(status,message)=>Object.assign(Error(message),{status});
const uuid=v=>typeof v==='string'&&/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(v);
// Numeric order number when the migration assigned one; the internal LEG id otherwise.
const codeSql=a=>`coalesce(to_jsonb(${a})->>'order_number','LEG'||replace(${a}.id::text,'-',''))`;
const planSql=a=>`(to_jsonb(${a})->>'plan_index')::int plan_index,to_jsonb(${a})->>'plan_name' stored_plan_name,(to_jsonb(${a})->>'duration_months')::int duration_months,(to_jsonb(${a})->>'amount')::numeric stored_amount`;
export async function legacyInstalled(pool){return !!(await pool.query('select to_regclass($1) present',[T])).rows[0].present;}
async function columnPresent(c,table,column){
 return (await c.query(`select exists(select 1 from information_schema.columns where table_schema='mirpanel_community' and table_name=$1 and column_name=$2) x`,[table,column])).rows[0].x;
}
const planMonths=plan=>{const n=Number(plan?.months??plan?.durationMonths);return Number.isInteger(n)&&n>0?n:null;};
const planCents=plan=>{try{return parseMoneyCents(plan?.price,{allowEmpty:false});}catch{return null;}};
const conversionSql=(alias,ended=false)=>`exists(select 1 from public.payment_audit_log a2 where a2.entity_id=${alias}.id::text and a2.action='order.netflix_legacy_monthly'${ended?" and a2.metadata->>'release'='true'":''})`;
const accessEndSql=alias=>`(select a2.created_at from public.payment_audit_log a2 where a2.entity_id=${alias}.id::text
 and a2.action='order.netflix_legacy_monthly' and a2.metadata->>'release'='true' limit 1)`;
const refundSql=alias=>`(select w.cents::int from public.payment_audit_log a2 join mirpanel_community.wallet_ledger w on
 w.id::text=a2.metadata->>'ledgerId' and w.request_id=${alias}.id and w.user_id=${alias}.user_id and w.kind='purchase_refund'
 where a2.entity_id=${alias}.id::text and a2.action='order.netflix_legacy_monthly' limit 1)`;
export function legacyPlan(row,product){
 const plans=product?.plans||[];
 const matches=plans.flatMap((p,i)=>row.stored_plan_name&&(p.label||p.name)===row.stored_plan_name&&
  (!row.duration_months||planMonths(p)===row.duration_months)?[i]:[]);
 const index=row.stored_plan_name?(matches.includes(row.plan_index)?row.plan_index:matches.length===1?matches[0]:null):null;
 const plan=index==null?null:plans[index];
 const cents=row.stored_amount!=null?Math.round(Number(row.stored_amount)*100):null;
 const months=row.duration_months||null;
 return {index,plan,key:plan?planKey(plan,index):null,label:row.stored_plan_name||'',cents,months};
}
export function legacyCustomerOrder(row,product){
 const p=legacyPlan(row,product),image=row.image||product?.image||'';
 return {...row,plan_name:p.label,amount:p.cents==null?null:p.cents/100,service_expires_on:row.legacy_conversion||!p.label?row.paid_until:null,
  checkout_snapshot:{cartVersion:2,productId:'netflix',image,quantity:1,items:[{productId:'netflix',title:row.product_title,planName:p.label,quantity:1,unitCents:p.cents,image,
   ...(p.index!=null?{planIndex:p.index,sourcePlanKey:p.key}:{}),durationMonths:p.months}]}};
}
export async function assignLegacyRoom(pool,security,catalog,input){
 if(!await legacyInstalled(pool))throw fail(503,'Otaqları müştəriyə bağlamaq üçün baza yeniləməsi lazımdır.');
 const {action,id,userId}=input||{};let {paidUntil}=input||{};
 if(action==='search'){
  const q=String(input.q??'').trim().slice(0,160);
  if(!q)return {users:[]};
  const pattern='%'+q.replace(/[\\%_]/g,'\\$&')+'%';
  const {rows}=await pool.query(`select u.id,u.name,u.email,n.member_number as "memberNumber"
   from mirpanel_community."user" u left join mirpanel_community.community_member_numbers n on n.user_id=u.id
   where n.member_number is not null and (u.name ilike $1 or u.email ilike $1 or n.member_number::text=$2)
   order by u.name,u.id limit 20`,[pattern,q.replace(/^#/,'')]);
  return {users:rows};
 }
 if(!uuid(id)||!['open','confirm'].includes(action))throw fail(400,'Otaq sorğusu düzgün deyil.');
 const c=await pool.connect();
 try{
  await c.query('begin');
  if(action==='confirm')await c.query('select pg_advisory_xact_lock(714025001)');
  const room=(await c.query(`select r.*,g.account_cipher,g.id group_id from mirpanel_community.netflix_room_units r
   join mirpanel_community.netflix_room_groups g on g.id=r.group_id where r.id=$1 and to_jsonb(r)->>'deleted_at' is null for update of r`,[id])).rows[0];
  if(!room)throw fail(404,'Otaq tapılmadı.');
  if(action==='confirm'&&(replacementHeld(room)||await roomSalesInstalled(c)&&(await c.query('select held from mirpanel_community.netflix_room_sale_state where id=$1',[id])).rows[0]?.held))
   throw fail(409,'Otaq aktiv sifariş üçün rezerv edilib.');
  const account=JSON.parse(security.decryptSecret(room.account_cipher)),pin=JSON.parse(security.decryptSecret(room.pin_cipher));
  if(account.id!==room.group_id||pin.id!==room.id||!/^\d{4}$/.test(pin.pin))throw Error('ROOM_REFERENCE_MISMATCH');
  if(action==='open'){await c.query('commit');return {email:account.email,room:room.room_name,pin:pin.pin};}
  const product=catalog.products.find(p=>p.id==='netflix');
  const planIndex=input.planIndex==null||input.planIndex===''?null:Number(input.planIndex);
  const plan=planIndex==null?null:product?.plans?.[planIndex];
  if(planIndex!=null&&(!Number.isInteger(planIndex)||!plan))throw fail(400,'Paket tapılmadı.');
  let cents=null;
  if(input.price!=null&&input.price!==''){try{cents=parseMoneyCents(String(input.price),{allowEmpty:false});}catch{throw fail(400,'Qiyməti düzgün yazın.');}}
  else cents=planCents(plan);
  // A typed date wins; otherwise the package term from today, as for a normal delivery.
  if(paidUntil==null||paidUntil===''){const months=planMonths(plan);if(months)paidUntil=addCalendarMonthsMinusDay(bakuDate(),months);}
  if(typeof userId!=='string'||!userId||userId.length>200||typeof paidUntil!=='string'||!safeCalendarDate(paidUntil))throw fail(400,'Müştərini, paketi və ya ödənilmiş müddətin son tarixini seçin.');
  const customer=(await c.query('select user_id from mirpanel_community.community_member_numbers where user_id=$1 for key share',[userId])).rows[0];
  if(!customer)throw fail(404,'Müştəri tapılmadı.');
  const old=(await c.query(`select a.id,a.user_id,a.paid_until::text,${codeSql('a')} order_code from ${T} a join mirpanel_community.netflix_room_units r on r.legacy_assignment_id=a.id where r.id=$1`,[id])).rows[0];
  if(old){
   if(old.user_id!==userId||old.paid_until!==paidUntil)throw fail(409,'Otaq artıq bağlanıb. Mövcud əlaqə dəyişdirilmədi.');
   await c.query('commit');return {assigned:true,replayed:true,orderCode:old.order_code};
  }
  if(paidUntil<bakuDate())throw fail(400,'Ödənilmiş müddətin son tarixi keçib.');
  if(room.delivery_id){
   const existing=(await c.query(`select l.user_id,o.order_code,d.order_id,o.service_expires_on::text,
    (d.quantity=1 and d.line_index=0 and coalesce(o.quantity,1)=1 and
     case when jsonb_typeof(o.checkout_snapshot->'items')='array' then jsonb_array_length(o.checkout_snapshot->'items')=1 else true end) single_item
    from mirpanel_community.customer_order_deliveries d join mirpanel_community.community_order_owners l on l.order_id=d.order_id
    join public.payment_orders o on o.id=d.order_id where d.id=$1 and (o.payment_confirmed or o.status in ('approved','completed'))
     and o.status not in ('cancelled','canceled','rejected','expired','failed','refunded','returned')
     and to_jsonb(o)->>'fulfillment_cancellation' is null for update of o`,[room.delivery_id])).rows[0];
   if(existing?.user_id!==userId)throw fail(409,'Otaq artıq başqa sifarişə ayrılıb və ya ödəniş təsdiqlənməyib.');
   if(existing.single_item&&!safeCalendarDate(existing.service_expires_on)){
    await c.query('update public.payment_orders set service_expires_on=$2 where id=$1',[existing.order_id,paidUntil]);
    const owner=(await c.query('select user_id from mirpanel_community.owner_identity where id=true')).rows[0];
    if(!owner)throw fail(403,'Sahib-admin təsdiqi tələb olunur.');
    await c.query(`insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata)
     values('admin',$1,'netflix.confirm_existing_expiry','payment_order',$2,$3)`,[owner.user_id,existing.order_id,{roomId:id,deliveryId:room.delivery_id,paidUntil}]);
   }
   await c.query('commit');return {assigned:true,reused:true,orderCode:String(existing.order_code)};
  }
  const owner=(await c.query('select user_id from mirpanel_community.owner_identity where id=true')).rows[0];
  if(!owner)throw fail(403,'Sahib-admin təsdiqi tələb olunur.');
  // Reuse only an independently verified, already delivered Netflix order.
  // A historical sale cannot guess which of several customer orders to use.
  const originals=(await c.query(`select d.id,d.order_id,d.line_index,d.message_cipher,o.order_code,o.service_expires_on::text,
    exists(select 1 from mirpanel_community.netflix_room_units r where r.delivery_id=d.id) bound
    from mirpanel_community.customer_order_deliveries d join public.payment_orders o on o.id=d.order_id
    join mirpanel_community.community_order_owners l on l.order_id=o.id
    where l.user_id=$1 and d.line_index=0 and d.quantity=1 and coalesce(o.quantity,1)=1
     and case when jsonb_typeof(o.checkout_snapshot->'items')='array' then jsonb_array_length(o.checkout_snapshot->'items')=1 else true end
     and coalesce(o.checkout_snapshot->'items'->0->>'productId',o.product_id)='netflix'
     and coalesce(o.checkout_snapshot->'items'->0->>'renewalKind','')<>'existing'
     and (o.payment_confirmed or o.status in ('approved','completed'))
     and o.status not in ('cancelled','canceled','rejected','expired','failed','refunded','returned')
     and to_jsonb(o)->>'fulfillment_cancellation' is null for update of o,d`,[userId])).rows.filter(d=>{
     try{
      const saved=JSON.parse(security.decryptSecret(d.message_cipher));
      return saved.id===d.id&&saved.order===d.order_id&&saved.line===d.line_index&&
       roomIdentityMatches(['',room.room_name+' · '+pin.pin,account.email],saved);
     }catch{return false;}
    });
  if(originals.length>1||originals.some(r=>r.bound))throw fail(409,'Mövcud Netflix sifarişi və otaq əlaqəsi dəqiqləşdirilməlidir.');
  if(originals.length){
   const d=originals[0],saved=safeCalendarDate(d.service_expires_on);
   if(saved&&saved!==paidUntil)throw fail(409,'Seçilmiş tarix sifarişdə saxlanmış ödənilmiş son tarixlə uyğun gəlmir.');
   if(!saved)await c.query('update public.payment_orders set service_expires_on=$2 where id=$1',[d.order_id,paidUntil]);
   await c.query('update mirpanel_community.netflix_room_units set delivery_id=$2 where id=$1',[id,d.id]);
   await c.query(`insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata)
    values('admin',$1,'netflix.link_existing_order','payment_order',$2,$3)`,[owner.user_id,d.order_id,{roomId:id,deliveryId:d.id,paidUntil}]);
   await c.query('commit');return {assigned:true,reused:true,orderCode:String(d.order_code)};
  }
  // No provider call, wallet movement or payment order is created here.
  if(!product)throw fail(409,'Netflix Şəxsi kataloqda tapılmadı.');
  const assignment=crypto.randomUUID(),message=(await readProductMessages(c,security,['netflix'])).get('netflix')??'';
  await c.query(`insert into ${T}(id,room_id,user_id,paid_until,product_title,image,message_cipher,actor_id)
   values($1,$2,$3,$4,$5,$6,$7,$8)`,[assignment,id,userId,paidUntil,product.title,product.image||'',
    security.encryptSecret(JSON.stringify({id:assignment,order:assignment,line:0,message})),owner.user_id]);
  let orderCode='LEG'+assignment.replaceAll('-','');
  if(await columnPresent(c,'netflix_room_legacy','order_number')){
   // Same counter as ordinary orders, so the number never collides with one.
   const number=(await c.query('update public.payment_order_number_counter set last_number=last_number+1 where id=true returning last_number::text n')).rows[0]?.n;
   if(!number)throw fail(503,'Sifariş nömrəsi yaradıla bilmədi.');
   await c.query(`update ${T} set order_number=$2,plan_index=$3,plan_key=$4,plan_name=$5,duration_months=$6,amount=$7 where id=$1`,
    [assignment,number,planIndex,plan?planKey(plan,planIndex):null,plan?(plan.label||plan.name||null):null,planMonths(plan),cents==null?null:cents/100]);
   orderCode=number;
  }
  await c.query('update mirpanel_community.netflix_room_units set legacy_assignment_id=$2 where id=$1 and delivery_id is null',[id,assignment]);
  await c.query(`insert into mirpanel_community.community_audit(actor_id,action,target_id,reason,details)
   values($1,'netflix-room-legacy-bind',$2,$3,$4)`,[owner.user_id,userId,legacyRoomSource,JSON.stringify({roomId:id,assignmentId:assignment,paidUntil,planIndex})]);
  // The same "order ready" email as a normal delivery, sent by the order mailer.
  if(await columnPresent(c,'customer_order_mail','legacy_id'))
   await c.query(`insert into mirpanel_community.customer_order_mail(event_key,legacy_id,created_at) values($1,$2,now()) on conflict(event_key) do nothing`,['legacy-delivery:'+assignment,assignment]);
  await c.query('commit');return {assigned:true,orderCode};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}

// A historical entitlement is NOT a payment_order. Merge it only into the
// owner's protected history readers, never into revenue/payment/statistics.
export async function legacyOrders(pool,user,{before=null,id=null,ids=null,code=null,limit=21}={}){
 if(!await legacyInstalled(pool))return [];
 return (await pool.query(`select a.id,${codeSql('a')} order_code,a.product_title,
  $6::text||' · Ödənilib: '||to_char(a.paid_until,'DD.MM.YYYY')||'-dək' plan_name,
  'netflix' product_id,1 quantity,(to_jsonb(a)->>'amount')::numeric amount,'AZN' currency,a.created_at,'completed' status,true payment_confirmed,
  a.paid_until::text service_expires_on,a.paid_until::text paid_until,a.image,${planSql('a')},jsonb_build_object('productId','netflix','image',a.image,'quantity',1) checkout_snapshot,
  ${conversionSql('a',true)} access_ended,${conversionSql('a')} legacy_conversion,${refundSql('a')} legacy_refund_cents,
  true legacy from ${T} a where a.user_id=$1 and ($2::timestamptz is null or (a.created_at,a.id)<($2,$3::uuid))
  and ($4::uuid[] is null or a.id=any($4)) and ($5::text is null or ${codeSql('a')}=$5)
  order by a.created_at desc,a.id desc limit $7`,[user,before,id,ids,code,legacyRoomSource,limit])).rows;
}
// The customer sees an admin-bound sale as an ordinary completed order:
// numeric number, package and price, delivered 1/1, no admin wording.
export function withLegacyHistory(pool,user,scope){
 let product;
 const netflix=async()=>product??=(await Promise.resolve().then(()=>scope.catalog?.()).catch(()=>null))?.products?.find(p=>p.id==='netflix')||null;
 const load=async filter=>{const rows=await legacyOrders(pool,user,filter);if(!rows.length)return rows;const p=await netflix();return rows.map(r=>legacyCustomerOrder(r,p));};
 const sort=(a,b)=>new Date(b.created_at)-new Date(a.created_at)||b.id.localeCompare(a.id);
 return withReadyAccountHistory(pool,user,{...scope,
  page:async(before,id,limit=21)=>{
   const [orders,legacy]=await Promise.all([scope.page(before,id,limit),load({before,id,limit})]);
   return [...orders,...legacy].sort(sort).slice(0,limit);
  },
  owned:async id=>await scope.owned(id)||(await load({ids:[id]}))[0]||null,
  byCode:async code=>await scope.byCode(code)||(await load({code}))[0]||null,
  deliveries:async ids=>[...await scope.deliveries(ids),...(await load({ids})).map(o=>({id:o.id,order_id:o.id,line_index:0,quantity:1,automatic:false,room_access_ended:o.access_ended||o.paid_until<bakuDate()}))],
  codes:async id=>{
   const old=await scope.codes(id);
   if(!await legacyInstalled(pool))return old;
   const rows=(await pool.query(`select a.id,a.id order_id,0 line_index,1 quantity,null::timestamptz delivered_at,
    null::timestamptz created_at,${codeSql('a')} order_code,'netflix' product_id,a.product_title,
    coalesce(to_jsonb(a)->>'plan_name','') plan_name,1 order_quantity,
    jsonb_build_object('productId','netflix','image',a.image,'quantity',1) checkout_snapshot,
    ${id?'a.message_cipher,r.id room_id,r.room_name,r.pin_cipher,g.id group_id,g.account_cipher,(a.paid_until<public.payment_baku_date()) room_access_ended,':''}true legacy
    from ${T} a join mirpanel_community.netflix_room_units r on r.legacy_assignment_id=a.id
    join mirpanel_community.netflix_room_groups g on g.id=r.group_id
    where a.user_id=$1 ${id?'and a.id=$2::uuid':''} order by a.created_at desc,a.id desc`,id?[user,id]:[user])).rows;
   return [...old,...rows];
  }
 });
}

export async function legacySubscriptions(pool,users,source){
 if(!await legacyInstalled(pool))return [];
 return (await pool.query(`select a.id,a.user_id as "userId",a.id as "orderId",${codeSql('a')} as "orderCode",1 as "sourceLine",1 as "sourceUnit",
  'netflix' as "productId",a.product_title title,coalesce(to_jsonb(a)->>'plan_name','') plan,a.image,to_jsonb(a)->>'plan_key' as "planKey",null::int as "lastPurchaseCents",
  a.paid_until::text as "expiresOn",false estimated,(a.created_at at time zone 'Asia/Baku')::date::text as "startsOn",true legacy,
  a.created_at,a.paid_until::text paid_until,${conversionSql('a',true)} "accessEnded",${accessEndSql('a')} "netflixDueAt",
  ${conversionSql('a')} "legacyTerm",${refundSql('a')} "refundCents",${planSql('a')} from ${T} a where a.user_id=any($1::text[]) and ($2::uuid is null or a.id=$2)`,[users,source])).rows
  .map(row=>({...row,netflixDueAt:row.netflixDueAt?new Date(row.netflixDueAt).toISOString():null}));
}
// Package label, renewal key and last price for an admin-bound subscription.
export function presentLegacySubscription(entry,product){
 const p=legacyPlan(entry,product);
 if(!p.label)entry.legacyTerm=true;
 entry.plan=p.label||entry.plan;entry.planKey=p.key??entry.planKey;entry.lastPurchaseCents=p.cents;
 for(const k of ['legacy','created_at','paid_until','plan_index','stored_plan_name','duration_months','stored_amount'])delete entry[k];
 return entry;
}
