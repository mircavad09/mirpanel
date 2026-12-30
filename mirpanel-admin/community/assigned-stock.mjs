import {optionalReason} from '../optional-reason.mjs';
import fs from 'node:fs/promises';
import {bindRoomExpiry} from './netflix-room-expiry.mjs';
import {netflixAccountKey} from './netflix-registry.mjs';
import crypto from 'node:crypto';
import {roomStates} from './netflix-room-state.mjs';
import {safeCalendarDate,bakuDate} from '../payment-order-lifecycle.mjs';
import {paid} from './order-delivery.mjs';
import {readyAccountPackage,freeStockReviewClause} from './ready-stock-management.mjs';
import {replacementHeld} from './replacement-stock-hold.mjs';
import {subscriptionReminderEntries} from './subscriptions.mjs';
import {ensureChatNotices,publishSwapCard} from './chat-notices.mjs';
import {closeSwappedProblems} from './support-problem-form.mjs';
import {fold,ownAccountSale,roomKey,sameLogin,sameLoginMessage,stockLoginMessage,stockRoomMessage} from './replacement-login.mjs';
const S='mirpanel_community.',fail=(status,message)=>Object.assign(Error(message),{status});
const uuid=x=>typeof x==='string'&&/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(x);
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
export async function ensureAssignedStock(pool){
 if(!(await pool.query("select to_regclass('mirpanel_community.assigned_stock_events') present")).rows[0].present||(await pool.query("select 1 from pg_constraint where conrelid=to_regclass('mirpanel_community.netflix_room_legacy') and conname='netflix_room_legacy_room_id_key'")).rowCount)
  await pool.query(await fs.readFile(new URL('./assigned-stock.sql',import.meta.url),'utf8'));
}
function decrypt(security,cipher,id){const v=JSON.parse(security.decryptSecret(cipher));if(v.id!==id)throw Error('ASSIGNED_STOCK_REFERENCE_MISMATCH');return v;}
async function load(c,security,kind,id,catalog){
 if(kind==='room'){
  const [r]=await roomStates(c,{roomId:id,lock:true});if(!r)throw fail(404,'Otaq tapılmadı.');
  const account=decrypt(security,r.account_cipher,r.group_id),pin=decrypt(security,r.pin_cipher,r.id);
  const a=r.delivery_id? (await c.query(`select d.*,o.status,o.payment_confirmed,o.checkout_snapshot,o.order_code::text,l.user_id from ${S}customer_order_deliveries d join public.payment_orders o on o.id=d.order_id join ${S}community_order_owners l on l.order_id=o.id where d.id=$1 for update of d,o`,[r.delivery_id])).rows[0]:r.legacy_assignment_id?(await c.query(`select id,id order_id,user_id,message_cipher,'LEG'||replace(id::text,'-','') order_code,paid_until::text from ${S}netflix_room_legacy where id=$1 for update`,[r.legacy_assignment_id])).rows[0]:null;
  return {r,account,pin,a,until:r.period?.expiresOn,active:r.active,revision:hash([r.account_cipher,r.pin_cipher,r.room_name,r.delivery_id,r.legacy_assignment_id,r.period,r.stock_end,r.group_end]),email:account.email,password:account.password,name:r.room_name,code:pin.pin};
 }
 const r=(await c.query(`select u.*,m.revision,m.assignment_id,m.user_id,m.paid_until::text,m.message_cipher assigned_cipher,m.plan_snapshot,m.assigned_at,m.deleted_at from ${S}ready_stock_units u left join ${S}ready_stock_management m on m.unit_id=u.id where u.id=$1 for update of u`,[id])).rows[0];
 if(!r||r.deleted_at)throw fail(404,'Hesab tapılmadı.');
 const value=decrypt(security,r.message_cipher,id);
 const a=r.delivery_id?(await c.query(`select d.*,o.status,o.payment_confirmed,o.checkout_snapshot,o.order_code::text,l.user_id from ${S}customer_order_deliveries d join public.payment_orders o on o.id=d.order_id join ${S}community_order_owners l on l.order_id=o.id where d.id=$1 for update of d,o`,[r.delivery_id])).rows[0]:r.assignment_id?{id:r.assignment_id,order_id:r.assignment_id,user_id:r.user_id,message_cipher:r.assigned_cipher,order_code:'RGA'+r.assignment_id.replaceAll('-','')}:null;
 const until=r.paid_until||(a&&r.delivery_id?(await subscriptionReminderEntries(c,[a.user_id],a.id)).find(x=>x.id===a.id)?.expiresOn:null);
 return {r,value,a,until,active:!!a&&(!r.delivery_id||paid(a)),revision:hash([r.message_cipher,r.revision,r.assignment_id,r.delivery_id,a?.message_cipher]),email:value.account?.email||'',password:value.account?.password||'',message:value.message||'',...readyAccountPackage(catalog,r)};
}
async function held(c,r){return (await c.query(`select 1 from ${S}shop_lines l join public.payment_reservations p on p.id=l.reservation_id where l.product_id=$1 and l.snapshot->>'sourcePlanKey'=$2 and l.snapshot->>'signature'=$3 and ((p.status='reserved' and p.expires_at>clock_timestamp()) or p.status='reviewing') limit 1`,[r.product_id,r.plan_key,r.plan_signature])).rowCount>0;}
function typedLogin(input){
 const {kind,assignmentId,id,action,requestId,revision,password,reason}=input,email=typeof input.email==='string'?input.email.trim():'';
 const bad=value=>typeof value!=='string'||!value.trim()||/[\x00-\x1f\x7f]/.test(value);
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||bad(password)||password.length>512||
  kind==='room'&&(bad(input.name)||input.name.trim().length>50||typeof input.pin!=='string'||!/^\d{4}$/.test(input.pin.trim())))
  throw fail(400,'Yeni e-poçt, şifrə və tələb olunan otaq məlumatlarını yoxlayın.');
 return {kind,...(assignmentId?{assignmentId}:{id}),action,requestId,revision,email,password,...(kind==='room'?{name:input.name.trim(),pin:input.pin.trim()}:{}),...(reason?{reason}:{})};
}
function targetExpiry(x){return x.value?.account?.endsOn||x.value?.endsOn||null;}
async function record(c,security,actor,input,source,target,previous,fingerprint,recipients=[]){
 const a=source.a,order=source.r.delivery_id?a.order_id:null;
 await c.query(`insert into ${S}assigned_stock_events(id,fingerprint,kind,old_unit_id,new_unit_id,assignment_id,user_id,order_id,order_code,actor_ref,reason,disposition,previous_cipher) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,[input.requestId,fingerprint,input.kind,source.r.id,target.r.id,a.id,a.user_id,order,a.order_code,actor,(input.reason||'').trim(),input.disposition||null,security.encryptSecret(JSON.stringify(previous))]);
 const users=new Map([[a.user_id,a.order_code],...recipients]);
 for(const [user,code] of users)await c.query(`insert into ${S}assigned_stock_notices(event_id,user_id,order_code) values($1,$2,$3) on conflict do nothing`,[input.requestId,user,code]);
 await c.query(`insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata) values('admin',$1,$2,'assigned_stock',$3,$4)`,[actor,'ready.assigned_'+input.action,input.requestId,{kind:input.kind,oldUnitId:source.r.id,newUnitId:target.r.id,assignmentId:a.id,disposition:input.disposition||null}]);
}
// Typed by hand: a new row that is bound to this customer in the same transaction, so it is never free stock.
// Nobody else's row, group password or PIN is touched.
async function typedAccount(c,security,actor,input,s){
 const {email,password}=input,taken=(await c.query(`select u.id,u.message_cipher from ${S}ready_stock_units u left join ${S}ready_stock_management m on m.unit_id=u.id
  where u.product_id=$1 and u.plan_key=$2 and u.id<>$3 and m.deleted_at is null`,[s.r.product_id,s.r.plan_key,s.r.id])).rows;
 for(const row of taken){
  let account;try{account=decrypt(security,row.message_cipher,row.id).account;}catch{continue;}
  if(fold(account?.email)===fold(email))throw fail(409,stockLoginMessage);
 }
 const id=crypto.randomUUID(),batch=crypto.randomUUID(),d=decrypt(security,s.a.message_cipher,s.a.id);
 const clean=value=>{let v=String(value||'');if(s.password)v=v.replaceAll(s.password,'••••••••');return s.email?v.replaceAll(s.email,email):v;};
 await c.query(`insert into ${S}ready_stock_batches(id,fingerprint,actor,units) values($1,$2,$3,1)`,[batch,security.hashToken('assigned-replace:'+input.requestId),actor]);
 await c.query(`insert into ${S}ready_stock_units(id,product_id,plan_key,plan_signature,batch_id,message_cipher) values($1,$2,$3,$4,$5,$6)`,[id,s.r.product_id,s.r.plan_key,s.r.plan_signature,batch,
  security.encryptSecret(JSON.stringify({id,scope:[s.r.product_id,s.r.plan_key,s.r.plan_signature],account:{email,password,endsOn:s.until},message:clean(s.value.message)}))]);
 await c.query(`update ${S}ready_stock_management set assignment_id=null,user_id=null,paid_until=null,plan_snapshot=null,message_cipher=null,assigned_at=null,deleted_at=clock_timestamp(),revision=revision+1 where unit_id=$1`,[s.r.id]);
 await c.query(`insert into ${S}ready_stock_management(unit_id,assignment_id,user_id,paid_until,plan_snapshot,message_cipher,actor_ref,assigned_at) values($1,$2,$3,$4,$5,$6,$7,$8)`,
  [id,s.r.assignment_id,s.r.user_id,s.r.paid_until,s.r.plan_snapshot,security.encryptSecret(JSON.stringify({...d,email,password,message:clean(d.message)})),actor,s.r.assigned_at]);
 return id;
}
async function typedRoom(c,security,secret,actor,input,s){
 const {email,password,pin}=input,name=input.name.trim().normalize('NFC'),nameKey=roomKey(name);
 const sameAccount=fold(email)===fold(s.email);
 const key=sameAccount?s.r.account_key:netflixAccountKey(secret,email),sameRoom=sameAccount&&nameKey===s.r.room_key;
 await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))',['netflix-room:'+key]);
 const [other]=sameRoom?[]:(await c.query(`select id,delivery_id,legacy_assignment_id,availability,to_jsonb(r)->'replacement_hold' replacement_hold from ${S}netflix_room_units r
  where account_key=$1 and room_key=$2 and to_jsonb(r)->>'deleted_at' is null for update`,[key,nameKey])).rows;
 // Only a room that is out of the sale and has no customer may be taken again.
 if(other&&(other.delivery_id||other.legacy_assignment_id||other.availability!=='review'||replacementHeld(other)))throw fail(409,stockRoomMessage);
 let group=s.r.group_id;
 const alone=sameRoom&&(await c.query(`select 1 from ${S}netflix_room_units r where group_id=$1 and id<>$2 and to_jsonb(r)->>'deleted_at' is null limit 1`,[group,s.r.id])).rowCount===0;
 if(alone)await c.query(`update ${S}netflix_room_groups set account_cipher=$2 where id=$1`,[group,security.encryptSecret(JSON.stringify({...s.account,email,password}))]);
 else if(!sameAccount||password!==s.password){
  // The password of the other customers' group stays. The end date of a known account is kept as it is.
  group=crypto.randomUUID();
  const {rows:[known]}=await c.query(`select max(ends_on)::text ends_on from ${S}netflix_room_groups where account_key=$1 and created_by not like 'synthetic:%'`,[key]);
  await c.query(`insert into ${S}netflix_room_groups(id,fingerprint,account_key,account_cipher,starts_on,ends_on,created_by)
   values($1,$2,$3,$4,least(public.payment_baku_date(),$5::date-1),$5::date,$6)`,[group,security.hashToken('assigned-replace:'+input.requestId),key,
   security.encryptSecret(JSON.stringify({id:group,email,password})),known?.ends_on||s.until,actor]);
 }
 const id=sameRoom?s.r.id:other?.id||crypto.randomUUID(),cipher=security.encryptSecret(JSON.stringify({id,pin}));
 if(!sameRoom){
  await c.query(`insert into ${S}netflix_room_assignment_history(id,room_id,delivery_id,actor,ends_on) values($1,$2,null,$3,$4)`,[input.requestId,s.r.id,actor,s.until]);
  await c.query(`update ${S}netflix_room_units set legacy_assignment_id=null,sale_reservation_id=null,availability='review' where id=$1`,[s.r.id]);
 }
 if(sameRoom||other)await c.query(`update ${S}netflix_room_units set group_id=$2,room_name=$3,room_key=$4,pin_cipher=$5,legacy_assignment_id=$6,sale_reservation_id=null where id=$1`,[id,group,name,nameKey,cipher,s.a.id]);
 else await c.query(`insert into ${S}netflix_room_units(id,group_id,account_key,room_name,room_key,pin_cipher,stock_ends_on,availability,legacy_assignment_id)
  values($1,$2,$3,$4,$5,$6,$7,'review',$8)`,[id,group,key,name,nameKey,cipher,s.until,s.a.id]);
 const d=decrypt(security,s.a.message_cipher,s.a.id);
 await c.query(`update ${S}netflix_room_legacy set room_id=$2,message_cipher=$3 where id=$1`,[s.a.id,id,security.encryptSecret(JSON.stringify({...d,message:'Cari hesab və otaq məlumatları yuxarıda göstərilir.'}))]);
 return id;
}
// Owner-admin ready-stock route only. Staff endpoints deliberately do NOT call
// this function, and their existing policy/credential permissions stay intact.
export async function assignedStock(pool,security,catalog,actor,input,secret=null){
 const {kind,action}=input||{};let {id}=input||{};
 // A problem report knows the binding, not the unit: the unit changes with every swap.
 const byAssignment=!id&&uuid(input?.assignmentId);
 if(!['room','account'].includes(kind)||!uuid(id)&&!byAssignment||!['open','targets','save','swap','replace'].includes(action))throw fail(400,'Hesab əməliyyatı düzgün deyil.');
 const write=['save','swap','replace'].includes(action);
 if(write&&!uuid(input.requestId))throw fail(400,'Əməliyyat açarı düzgün deyil.');
 const reason=write?optionalReason(input.reason,500,'Səbəb ən çox 500 simvol olmalıdır. Məxfi məlumat daxil etməyin.'):'';
 // A missing, empty and blank reason are one and the same repeated request.
 if(write&&!reason){input={...input};delete input.reason;}
 if(action==='replace')input=typedLogin(input);
 if(['swap','replace'].includes(action))await ensureChatNotices(pool);
 const fingerprint=action==='replace'?security.hashToken('assigned-replace:'+JSON.stringify(input)):hash(input),c=await pool.connect();
 try{
  await c.query('begin');await c.query('select pg_advisory_xact_lock(714025001)');
  if(write){const old=(await c.query(`select fingerprint from ${S}assigned_stock_events where id=$1`,[input.requestId])).rows[0];if(old){if(old.fingerprint!==fingerprint)throw fail(409,'Təkrar sorğunun məlumatı fərqlidir.');await c.query('commit');return {saved:true,replayed:true};}}
  if(byAssignment)id=(await c.query(kind==='room'?`select id from ${S}netflix_room_units where legacy_assignment_id=$1`:`select unit_id id from ${S}ready_stock_management where assignment_id=$1`,[input.assignmentId])).rows[0]?.id;
  if(!id)throw fail(404,'Bağlanmış hesab tapılmadı.');
  const s=await load(c,security,kind,id,catalog);
  if(!s.a||(kind==='room'?!s.r.period:!s.active))throw fail(409,'Ödənilmiş hesab əlaqəsi tapılmadı.');
  if(['targets','swap','replace'].includes(action)&&(!s.until||s.until<bakuDate()))throw fail(409,'Cari ödənilmiş xidmət müddəti yoxdur. Əvvəl müddəti dəqiqləşdirin.');
  if(action==='open'){const result={revision:s.revision,email:s.email,password:s.password,name:s.name,pin:s.code,message:s.message,paidUntil:s.until||null,
    assignmentId:s.r.legacy_assignment_id||s.r.assignment_id||null,at:s.r.bound_at||s.r.assigned_at||null,
    replacements:(await c.query(`select created_at at from ${S}assigned_stock_events where assignment_id=$1 and disposition is not null order by created_at desc`,[s.a.id])).rows};await c.query('commit');return result;}
  if(action==='targets'){
   let rows;
   if(kind==='room'){
    rows=(await c.query(`select r.id,r.room_name name,g.account_cipher,g.id group_id,coalesce(r.stock_ends_on,g.ends_on)::text ends_on from ${S}netflix_room_sellable v join ${S}netflix_room_units r on r.id=v.id join ${S}netflix_room_groups g on g.id=r.group_id where r.id<>$1 order by g.created_at,r.room_key,r.id`,[id])).rows.map(r=>({id:r.id,name:r.name,email:decrypt(security,r.account_cipher,r.group_id).email,endsOn:r.ends_on}));
   }else{
    rows=[];const list=(await c.query(`select u.id from ${S}ready_stock_units u left join ${S}ready_stock_management m on m.unit_id=u.id where u.id<>$1 and u.product_id=$2 and u.plan_key=$3 and u.plan_signature=$4 and u.delivery_id is null and m.assignment_id is null and m.deleted_at is null${freeStockReviewClause('u')} order by u.created_at,u.id`,[id,s.r.product_id,s.r.plan_key,s.r.plan_signature])).rows;
    if(!await held(c,s.r))for(const r of list){const t=await load(c,security,kind,r.id,catalog);rows.push({id:r.id,email:t.email,name:t.planName,endsOn:targetExpiry(t)});}
   }
   await c.query('commit');return {targets:rows.map(r=>({...r,available:true,compatible:!!s.until&&!!r.endsOn&&r.endsOn>=s.until})),paidUntil:s.until||null};
  }
  if(input.revision!==s.revision)throw fail(409,'Hesab məlumatları dəyişib. Pəncərəni yenidən açın.');
  // Every replacement closes the report and tells the customer once.
  const swapped=async()=>{
   await closeSwappedProblems(c,{orderId:s.a.order_id,deliveryId:s.r.delivery_id||null,userId:s.a.user_id,actor});
   const bought=s.a.checkout_snapshot;
   await publishSwapCard(c,{id:input.requestId,user:s.a.user_id,orderCode:/^(?:LEG|RGA)/.test(s.a.order_code)?null:s.a.order_code,
    product:kind==='room'?bought?.items?.[s.a.line_index]?.title||'Netflix Şəxsi':bought?.items?.[s.a.line_index]?.title||s.r.plan_snapshot?.title||s.productName||'Hesab'});
  };
  const previous={stock:s.r.message_cipher,delivery:s.a.message_cipher,account:s.r.account_cipher,pin:s.r.pin_cipher,name:s.r.room_name,until:s.until};
  if(action==='save'){
   const recipients=[];
   if(kind==='room'){
    const {name,pin,password}=input;
    if(typeof name!=='string'||!name.trim()||name.trim().length>50||/[\x00-\x1f\x7f]/.test(name)||typeof pin!=='string'||!/^\d{4}$/.test(pin)||typeof password!=='string'||!password.trim()||password.length>512||/[\r\n\0]/.test(password))throw fail(400,'Otaq adını, dörd rəqəmli PIN-i və hesab şifrəsini yoxlayın.');
    await c.query(`update ${S}netflix_room_units set room_name=$2,room_key=$3,pin_cipher=$4 where id=$1`,[id,name.trim(),name.trim().normalize('NFC').toLowerCase(),security.encryptSecret(JSON.stringify({id,pin}))]);
    if(s.r.delivery_id)await c.query(`insert into ${S}netflix_room_delivery_credentials(delivery_id,suppress_message) values($1,true) on conflict(delivery_id) do update set suppress_message=true`,[s.r.delivery_id]);
    if(s.r.legacy_assignment_id){const d=decrypt(security,s.a.message_cipher,s.a.id);await c.query(`update ${S}netflix_room_legacy set message_cipher=$2 where id=$1`,[s.a.id,security.encryptSecret(JSON.stringify({...d,message:'Cari hesab və otaq məlumatları yuxarıda göstərilir.'}))]);}
    if(password!==s.password){
     await c.query(`update ${S}netflix_room_groups set account_cipher=$2 where id=$1`,[s.r.group_id,security.encryptSecret(JSON.stringify({...s.account,password}))]);
     for(const r of await roomStates(c,{groupId:s.r.group_id,lock:true}))if(r.active){
      recipients.push([r.user_id,r.order_code||'LEG'+r.legacy_assignment_id?.replaceAll('-','')]);
      if(r.delivery_id)await c.query(`insert into ${S}netflix_room_delivery_credentials(delivery_id,suppress_message) values($1,true) on conflict(delivery_id) do update set suppress_message=true`,[r.delivery_id]);
     }
    }
   }else{
    const {email,password,message}=input;
    if(typeof email!=='string'||!/^\S+@\S+\.\S+$/.test(email)||email.length>254||typeof password!=='string'||!password.trim()||password.length>512||/[\r\n\0]/.test(password)||typeof message!=='string'||message.length>8000)throw fail(400,'Hesab məlumatlarını yoxlayın.');
    const value={...s.value,account:{...s.value.account,email,password},message};
    await c.query(`update ${S}ready_stock_units set message_cipher=$2 where id=$1`,[id,security.encryptSecret(JSON.stringify(value))]);
    const d=decrypt(security,s.a.message_cipher,s.a.id),cipher=security.encryptSecret(JSON.stringify({...d,email,password,message}));
    if(s.r.delivery_id)await c.query(`update ${S}customer_order_deliveries set message_cipher=$2 where id=$1`,[s.a.id,cipher]);
    else await c.query(`update ${S}ready_stock_management set message_cipher=$2,revision=revision+1 where unit_id=$1`,[id,cipher]);
   }
   await record(c,security,actor,input,s,s,previous,fingerprint,recipients);
  }else if(action==='replace'){
   if(s.r.delivery_id)throw fail(400,'Bu sifarişin hesabını sifariş üzrə əvəzləyin.');
   if([s.password,input.password].some(x=>x&&reason.includes(x)))throw fail(400,'Səbəb sahəsinə şifrə yazmayın.');
   const typed={email:input.email,password:input.password,...(kind==='room'?{roomName:input.name,roomCode:input.pin}:{})};
   const product=kind==='account'?(typeof catalog==='function'?await catalog():catalog)?.products?.find(p=>p.id===s.r.product_id):null;
   if(sameLogin(typed,{email:s.email,password:s.password,...(kind==='room'?{roomName:s.name,roomCode:s.code}:{})})&&
    !(kind==='account'&&ownAccountSale({...s.r.plan_snapshot,sourcePlanKey:s.r.plan_key},product)))throw fail(400,sameLoginMessage);
   const next=kind==='room'?await typedRoom(c,security,secret,actor,input,s):await typedAccount(c,security,actor,input,s);
   await record(c,security,actor,{...input,disposition:'review'},s,{r:{id:next}},previous,fingerprint);
   await swapped();
  }else{
   if(!uuid(input.targetId)||input.targetId===id||!['return','review'].includes(input.disposition))throw fail(400,'Yeni hesabı və köhnə hesabın vəziyyətini seçin.');
   if(input.disposition==='return'&&input.accessSecured!==true)throw fail(409,'Əvvəlki müştərinin girişinin ləğvini və PIN/şifrə təhlükəsizliyini təsdiqləyin.');
   const t=await load(c,security,kind,input.targetId,catalog);
   if(t.a||replacementHeld(t.r))throw fail(409,'Yeni hesab artıq başqa müştəriyə bağlıdır və ya rezervdədir.');
   if(!s.until||!safeCalendarDate(s.until))throw fail(409,'Ödənilmiş müddət məlum deyil. Əvvəl xidmət müddətini dəqiqləşdirin.');
   let end=kind==='room'?(t.r.stock_end||t.r.group_end):targetExpiry(t);
   if(!end&&kind==='account'&&input.targetExpiryConfirmed===true&&safeCalendarDate(input.targetEndsOn)){end=input.targetEndsOn;previous.targetExpiryEvidence={endsOn:end,source:'owner_confirmation'};}
   if(!end||end<s.until||end<bakuDate())throw fail(409,'Yeni hesabın təsdiqlənmiş bitmə tarixi ödənilmiş müddəti qarşılamır.');
   if(kind==='room'){
    if(!t.r.sellable)throw fail(409,'Yeni otaq satışa yararlı deyil və ya rezervdədir.');
    await c.query(`insert into ${S}netflix_room_assignment_history(id,room_id,delivery_id,actor,ends_on) values($1,$2,$3,$4,$5)`,[input.requestId,id,s.r.delivery_id,actor,s.until]);
    await c.query(`update ${S}netflix_room_units set delivery_id=null,legacy_assignment_id=null,sale_reservation_id=null,availability=$2 where id=$1`,[id,input.disposition==='return'?'available':'review']);
    await c.query(`update ${S}netflix_room_units set delivery_id=$2,legacy_assignment_id=$3,sale_reservation_id=null where id=$1`,[t.r.id,s.r.delivery_id,s.r.legacy_assignment_id]);if(!s.r.legacy_assignment_id)await bindRoomExpiry(c,s.r.delivery_id);
    if(s.r.legacy_assignment_id)await c.query(`update ${S}netflix_room_legacy set room_id=$2 where id=$1`,[s.r.legacy_assignment_id,t.r.id]);
    if(s.r.delivery_id)await c.query(`insert into ${S}netflix_room_delivery_credentials(delivery_id,suppress_message) values($1,true) on conflict(delivery_id) do update set suppress_message=true`,[s.r.delivery_id]);
   }else{
    if([t.r.product_id,t.r.plan_key,t.r.plan_signature].join('|')!==[s.r.product_id,s.r.plan_key,s.r.plan_signature].join('|')||await held(c,t.r))throw fail(409,'Yeni hesabın paketi uyğun deyil və ya rezervdədir.');
    if(t.r.review_reason)throw fail(409,'Bu hesab stok yoxlamasındadır.');
    if(!t.value.account?.email||!t.value.account?.password)throw fail(409,'Yeni hesabın giriş məlumatları tam deyil.');
    if(input.disposition==='return'&&input.oldCredentialsRotated!==true)throw fail(409,'Köhnə hesabın şifrəsini yeniləyib sonra satışa qaytarın.');
    const d=decrypt(security,s.a.message_cipher,s.a.id),cipher=security.encryptSecret(JSON.stringify({...d,...t.value.account,message:t.value.message||''}));
    await c.query(`update ${S}ready_stock_units set delivery_id=null where id=$1`,[id]);
    if(s.r.assignment_id){
     const fields=['assignment_id','user_id','paid_until','plan_snapshot','message_cipher','actor_ref','assigned_at'];
     await c.query(`update ${S}ready_stock_management set assignment_id=null,user_id=null,paid_until=null,plan_snapshot=null,message_cipher=null,assigned_at=null,deleted_at=$2,revision=revision+1 where unit_id=$1`,[id,input.disposition==='review'?new Date():null]);
     await c.query(`insert into ${S}ready_stock_management(unit_id,${fields.join(',')}) values($1,$2,$3,$4,$5,$6,$7,$8) on conflict(unit_id) do update set ${fields.map(f=>f+'=excluded.'+f).join(',')},revision=ready_stock_management.revision+1`,[t.r.id,s.r.assignment_id,s.r.user_id,s.r.paid_until,s.r.plan_snapshot,cipher,actor,s.r.assigned_at]);
    }else{
     await c.query(`insert into ${S}ready_stock_management(unit_id,deleted_at,actor_ref) values($1,$2,$3) on conflict(unit_id) do update set deleted_at=excluded.deleted_at,revision=ready_stock_management.revision+1`,[id,input.disposition==='review'?new Date():null,actor]);
     await c.query(`update ${S}ready_stock_units set delivery_id=$2 where id=$1`,[t.r.id,s.r.delivery_id]);
     await c.query(`update ${S}customer_order_deliveries set message_cipher=$2 where id=$1`,[s.a.id,cipher]);
    }
   }
   await record(c,security,actor,input,s,t,previous,fingerprint);
   await swapped();
  }
  await c.query('commit');return {saved:true};
 }catch(e){await c.query('rollback');if(e.code==='23505')throw fail(409,'Bu otaq adı və ya hesab artıq istifadə olunur.');throw e;}finally{c.release();}
}
