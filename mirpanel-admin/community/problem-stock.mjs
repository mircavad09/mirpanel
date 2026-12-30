import {notifyOrderCustomers} from './chat-notices.mjs';
import {randomUUID} from 'node:crypto';
import {bakuDate} from '../payment-order-lifecycle.mjs';
import {deliveryLines,paid} from './order-delivery.mjs';
import {subscriptionReminderEntries} from './subscriptions.mjs';
import {freeManagementClause} from './ready-stock-management.mjs';
import {roomStates} from './netflix-room-state.mjs';
import {bindRoomExpiry} from './netflix-room-expiry.mjs';
import {installReplacementHold,holdReplacementUnit,releaseReplacementUnits,consumeReplacementUnit,replacementHeld} from './replacement-stock-hold.mjs';
import {signature} from '../employee-security.mjs';
import {planKey} from '../payment-profit.mjs';
import {retainedDeliverySQL} from './completed-refund-units.mjs';
import {liveDeliverySQL} from './delivery-credentials.mjs';
import {fold,ownAccountSale,roomKey,sameLogin,sameLoginMessage,stockLoginMessage,stockRoomMessage} from './replacement-login.mjs';

const S='mirpanel_community.';
const table=S+'problem_stock_deliveries';
const uuid=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const defaultReason='Əvvəlki hesabda texniki problem yarandı.';
const fail=(status,message)=>Object.assign(Error(message),{status});
const available=async db=>!!(await db.query('select to_regclass($1) as name',[table])).rows[0]?.name;
const stockAccount=(security,row)=>{try{return decoded(security,row.message_cipher,row.id).account;}catch{return null;}};

async function setup(db){
 await db.query(`create table if not exists ${table}(
  id uuid primary key,request_id uuid not null,delivery_id uuid not null references ${S}customer_order_deliveries(id),
  order_id uuid not null,user_id text not null,old_unit_id uuid not null,new_unit_id uuid,actor text not null,
  fingerprint text not null,cipher text not null,created_at timestamptz not null default clock_timestamp(),
  unique(request_id,delivery_id));
  revoke all on ${table} from public;
  create index if not exists problem_stock_delivery_latest on ${table}(delivery_id,created_at desc,id);
  create index if not exists problem_stock_customer_events on ${table}(user_id,created_at desc,id);`);
}

function decoded(security,cipher,id){
 const value=JSON.parse(security.decryptSecret(cipher));
 if(value.id!==id)throw fail(409,'Saxlanmış hesabın əlaqəsi təsdiqlənmədi.');
 return value;
}

async function access(db,actor,productId){
 if(!['owner','staff','seller'].includes(actor?.role))throw fail(403,'Bu əməliyyata icazəniz yoxdur.');
 if(actor.role==='owner')return;
 const member=(await db.query(`select role,blocked,session_version from ${S}team_accounts where id=$1 for share`,[actor.id])).rows[0];
 if(!member||member.role!==actor.role||member.blocked||member.session_version!==actor.version)
  throw fail(403,'Bu əməliyyata icazəniz yoxdur.');
 if(actor.role==='seller'&&!(await db.query(`select 1 from ${S}team_product_access where account_id=$1 and product_id=$2 for share`,[actor.id,productId])).rowCount)
  throw fail(403,'Bu məhsula icazəniz yoxdur.');
}

async function genericUnits(db,productId){
 const {rows}=await db.query(`select u.id,u.product_id,u.plan_key,u.plan_signature,u.message_cipher,u.delivery_id,b.actor stock_actor,m.deleted_at,m.assignment_id
  from ${S}ready_stock_units u join ${S}ready_stock_batches b on b.id=u.batch_id
  left join ${S}ready_stock_management m on m.unit_id=u.id where u.product_id=$1
  order by u.created_at,u.id`,[productId]);
 return rows;
}

const ownedBy=(row,actor)=>actor.role!=='seller'||['team-seller:'+actor.id,'seller:'+actor.id].includes(row.stock_actor);
const scopeKeys=['product_id','plan_key','plan_signature'];
const samePlan=(a,b)=>scopeKeys.every(key=>a[key]===b[key]);

async function currentReplacementSource(db,security,input){
 if(!await available(db))throw fail(409,'Əvəzləmə qeydi tapılmadı.');
 const event=(await db.query(`select id,delivery_id,order_id,user_id from ${table}
  where id=$1 and coalesce(new_unit_id,old_unit_id)=$2`,[input.eventId,input.id])).rows[0];
 if(!event)throw fail(409,'Əvəzləmə əlaqəsi təsdiqlənmədi.');
 const latest=await latestProblemDelivery(db,security,event.delivery_id,event.order_id,event.user_id);
 if(latest?.id!==event.id)throw fail(409,'Bu hesab artıq əvəzlənib. Cari hesabı seçin.');
 return latest;
}

// Resolve the anchor from the order, not the report's saved stock reference.
async function deliverySource(db,security,input,catalog){
 const {orderId}=input.anchor;
 let {deliveryId}=input.anchor;
 if(!deliveryId&&typeof input.anchor.productLineId==='string'){
  const [id,line,unit,...extra]=input.anchor.productLineId.split(':');
  if(id===orderId&&/^\d{1,3}$/.test(line)&&/^\d{1,3}$/.test(unit)&&!extra.length){
   const {rows}=await db.query(`select id from (
    select d.id,d.quantity,sum(d.quantity) over(order by d.delivered_at,d.id) ending
    from ${S}customer_order_deliveries d where order_id=$1 and line_index=$2
   ) picked where $3::int>=ending-quantity and $3::int<ending`,[orderId,Number(line),Number(unit)]);
   deliveryId=rows[0]?.id;
  }
 }
 const order=(await db.query(`select o.id,o.order_code,o.status,o.payment_confirmed,o.product_id,o.product_title,o.plan_name,to_jsonb(o)->>'plan_id' plan_id,
  o.checkout_snapshot,o.quantity,o.duration_months,to_jsonb(o)->'fulfillment_cancellation' fulfillment_cancellation,own.user_id,u.name customer,
  d.id delivery_id,d.message_cipher,d.line_index,d.quantity delivery_quantity,
  case when d.id is null then false else (${retainedDeliverySQL('o','d')}) end retained
  from public.payment_orders o join ${S}community_order_owners own on own.order_id=o.id
  join ${S}"user" u on u.id=own.user_id
  left join ${S}customer_order_deliveries d on d.order_id=o.id and d.id=$2 and ${liveDeliverySQL('d')}
  where o.id=$1 for update of o`,[orderId,deliveryId??null])).rows[0];
 if(!order)throw fail(404,'Sifariş tapılmadı.');
 if(['cancelled','canceled','rejected','refunded','returned','failed'].includes(order.status)||order.fulfillment_cancellation?.full||order.delivery_id&&!order.retained)throw fail(409,'Sifariş ləğv edilib.');
 if(!order.delivery_id||!paid(order))throw fail(409,'Hələ təhvil verilməyib.');
 if(order.delivery_quantity!==1)throw fail(409,'Bu təhvil bir neçə hesabı ehtiva edir. Ayrı hesab seçin.');
 const line=deliveryLines(order)[order.line_index];
 if(!line||line.productId!==input.productId)throw fail(403,'Təhvil əlaqəsi təsdiqlənmədi.');
 if(line.productId==='netflix'){
  const room=(await db.query(`select id from ${S}netflix_room_units where delivery_id=$1`,[order.delivery_id])).rows[0];
  if(!room)throw fail(409,'Cari Netflix otağı tapılmadı.');
  const latest=await latestProblemDelivery(db,security,order.delivery_id,order.id,order.user_id);
  return {room:{id:room.id,...(latest?{eventId:latest.id}:{})},revision:latest?.id??null};
 }
 const term=(await subscriptionReminderEntries(db,[order.user_id],order.delivery_id,bakuDate(),true)).find(x=>x.id===order.delivery_id);
 if(order.status==='expired'||term&&(term.expiresAt?Date.parse(term.expiresAt)<=Date.now():term.expiresOn&&term.expiresOn<bakuDate()))throw fail(409,'Müddəti bitib.');
 const stored=decoded(security,order.message_cipher,order.delivery_id);
 if(stored.order!==order.id||stored.line!==order.line_index)throw fail(409,'Təhvil əlaqəsi təsdiqlənmədi.');
 const latest=await latestProblemDelivery(db,security,order.delivery_id,order.id,order.user_id),value=latest?.credentials||stored;
 if(!value.email)throw fail(409,'Cari hesabın e-poçtu tapılmadı.');
 const stock=(await db.query(`select id,product_id,plan_key,plan_signature from ${S}ready_stock_units where delivery_id=$1`,[order.delivery_id])).rows[0];
 const snap=order.checkout_snapshot?.items?.[order.line_index]||order.checkout_snapshot;
 const key=String(snap?.sourcePlanKey??stock?.plan_key??order.plan_id??'');
 const product=catalog?.products?.find(p=>p.id===line.productId);
 const plan=product?.plans?.find((p,i)=>String(planKey(p,i))===key);
 const months=Number(snap?.durationMonths??order.duration_months),days=Number(snap?.durationDays||0);
 const sameDuration=plan&&(days?Number(plan.durationDays)===days:months>0&&!plan.durationDays&&Number(plan.duration_months??plan.durationMonths??plan.months)===months);
 const currentSignature=sameDuration?signature(plan):null;
 const savedSignature=snap?.signature||snap?.planSignature;
 // A manually delivered account has no stock row. Use the existing delivery
 // reference in history; only stockUnit is eligible for stock writes.
 const scope={id:stock?.id??order.delivery_id,product_id:line.productId,plan_key:key,plan_signature:currentSignature||savedSignature||stock?.plan_signature};
 const active={order,unit:scope,stockUnit:stock,anchored:true,line,value,stored,
  term:{expiresOn:term?.expiresOn||null},replaced:!!latest,currentEvent:latest?.id};
 return {units:[],active:[active],email:fold(value.email),historyUnits:[],revision:latest?.id??null};
}

async function sources(db,security,actor,input){
 const isRoom=input.kind==='room';
 if(isRoom){
  const anchor=(await db.query(`select r.group_id,g.created_by stock_actor,g.account_cipher from ${S}netflix_room_units r
   join ${S}netflix_room_groups g on g.id=r.group_id where r.id=$1`,[input.id])).rows[0];
  if(!anchor||!ownedBy(anchor,actor))throw fail(403,'Bu stok hesabına icazəniz yoxdur.');
  let email=fold(decoded(security,anchor.account_cipher,anchor.group_id).email);
  if(input.eventId){
   const event=await currentReplacementSource(db,security,input);
   email=fold(event.credentials.email);
  }
  const {rows}=await db.query(`select id,account_cipher,created_by stock_actor from ${S}netflix_room_groups`);
  const groups=rows.filter(row=>ownedBy(row,actor)&&fold(decoded(security,row.account_cipher,row.id).email)===email);
  const groupIds=groups.map(row=>row.id);
  const matching=(await db.query(`select id from ${S}netflix_room_units where group_id=any($1::uuid[])`,[groupIds])).rows.map(row=>row.id);
  const roomIds=new Set(matching);
  if(await available(db)){
   const {rows:events}=await db.query(`select distinct on(p.delivery_id) p.id,p.delivery_id,p.cipher,r.id room_id,g.created_by stock_actor
    from ${table} p join ${S}netflix_room_units r on r.delivery_id=p.delivery_id
    join ${S}netflix_room_groups g on g.id=r.group_id order by p.delivery_id,p.created_at desc,p.id desc`);
   for(const event of events){
    if(!ownedBy(event,actor))continue;
    const value=decoded(security,event.cipher,event.id);
    if(fold(value.credentials?.email)===email||input.action==='bulk'&&fold(previousReplacementEmail(value))===email)roomIds.add(event.room_id);
   }
  }
  const units=roomIds.size?await roomStates(db,{roomIds:[...roomIds],lock:true}):[];
  const active=await deliveries(db,security,units,true,email);
  return {units:units.filter(unit=>groupIds.includes(unit.group_id)),active,email,historyUnits:input.bulk||input.action==='bulk'?[...roomIds]:[]};
 }
 const anchor=(await db.query(`select u.product_id,u.message_cipher,b.actor stock_actor from ${S}ready_stock_units u
  join ${S}ready_stock_batches b on b.id=u.batch_id where u.id=$1`,[input.id])).rows[0];
 if(!anchor||anchor.product_id!==input.productId||!ownedBy(anchor,actor))throw fail(403,'Bu stok hesabına icazəniz yoxdur.');
 let email=fold(decoded(security,anchor.message_cipher,input.id).account?.email);
 if(input.eventId)email=fold((await currentReplacementSource(db,security,input)).credentials.email);
 if(!email)throw fail(409,'Hesabın e-poçt ünvanı saxlanmayıb.');
 const all=(await genericUnits(db,input.productId)).filter(row=>ownedBy(row,actor));
 const matches=all.filter(row=>(!row.deleted_at||row.delivery_id)&&fold(stockAccount(security,row)?.email)===email);
 const linked=all.filter(row=>row.delivery_id);
 const relevant=new Set(matches.filter(row=>row.delivery_id).map(row=>row.delivery_id));
 if(linked.length&&await available(db)){
  const {rows}=await db.query(`select distinct on(delivery_id) id,delivery_id,cipher
   from ${table} where delivery_id=any($1::uuid[]) order by delivery_id,created_at desc,id desc`,[linked.map(row=>row.delivery_id)]);
  for(const row of rows){
   const current=decoded(security,row.cipher,row.id);
   if(current.deliveryId===row.delivery_id&&fold(current.credentials?.email)===email)relevant.add(row.delivery_id);
   else relevant.delete(row.delivery_id);
  }
 }
 const active=await deliveries(db,security,linked.filter(row=>relevant.has(row.delivery_id)),false,email);
 return {units:matches,active,email,historyUnits:input.action==='bulk'?all.map(row=>row.id):[]};
}

async function deliveries(db,security,units,isRoom,email=null){
 const ids=units.flatMap(unit=>unit.delivery_id?[unit.delivery_id]:[]);
 if(!ids.length)return [];
 const {rows}=await db.query(`select d.id delivery_id,d.message_cipher,d.line_index,d.quantity delivery_quantity,o.*,
  owner.user_id,u.name customer from ${S}customer_order_deliveries d
  join public.payment_orders o on o.id=d.order_id join ${S}community_order_owners owner on owner.order_id=o.id
  join ${S}"user" u on u.id=owner.user_id where d.id=any($1::uuid[]) for update of d,o`,[ids]);
 const active=[];
 for(const order of rows){
  if(!paid(order)||['canceled','refunded','returned','failed'].includes(order.status)||order.fulfillment_cancellation||order.delivery_quantity!==1)continue;
  const unit=units.find(row=>row.delivery_id===order.delivery_id);
  const latest=await latestProblemDelivery(db,security,order.delivery_id,order.id,order.user_id);
  if(email&&fold(latest?.credentials?.email||(isRoom?decoded(security,unit.account_cipher,unit.group_id).email:decoded(security,order.message_cipher,order.delivery_id).email))!==email)continue;
  const term=isRoom?unit.period:(await subscriptionReminderEntries(db,[order.user_id],order.delivery_id,bakuDate(),true)).find(x=>x.id===order.delivery_id);
  const exact=term?.expiresAt||unit.paidUntilAt;
  if(!term?.expiresOn||(exact?Date.parse(exact)<=Date.now():term.expiresOn<bakuDate()))continue;
  const line=deliveryLines(order)[order.line_index];
  if(!line)continue;
  const stored=decoded(security,order.message_cipher,order.delivery_id);
  if(stored.order!==order.id||stored.line!==order.line_index)throw fail(409,'Təhvil əlaqəsi təsdiqlənmədi.');
  const value=latest?.credentials||(isRoom?{
   email:decoded(security,unit.account_cipher,unit.group_id).email,password:decoded(security,unit.account_cipher,unit.group_id).password,
   roomName:unit.room_name,roomCode:decoded(security,unit.pin_cipher,unit.id).pin
  }:stored);
  if(!value.email||!value.password)continue;
  active.push({order,unit,line,value,stored,term,replaced:!!latest,currentEvent:latest?.id});
 }
 return active.sort((a,b)=>String(a.order.order_code).localeCompare(String(b.order.order_code),undefined,{numeric:true}));
}

function credentialInput(input,needsRoom){
 const email=typeof input.email==='string'?input.email.trim():'';
 const password=typeof input.password==='string'?input.password:'';
 const roomName=typeof input.roomName==='string'?input.roomName.trim():'';
 const roomCode=typeof input.roomCode==='string'?input.roomCode.trim():'';
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||!password.trim()||password.length>512||/[\r\n\0]/.test(password)||
    (needsRoom||roomName||roomCode)&&(!roomName||roomName.length>400||!/^\d{4}$/.test(roomCode)))
  throw fail(400,'Yeni e-poçt, şifrə və tələb olunan otaq məlumatlarını yoxlayın.');
 return {email,password,...(roomName?{roomName,roomCode}:{})};
}

async function stockTargets(db,security,actor,source,isRoom,unavailable,targetId=null,hold=null,first=false,enumerate=false,typed=null){
 const targets=[],eligible=row=>hold?replacementHeld(row)&&Object.keys(hold).every(key=>row.replacement_hold[key]===hold[key]):!replacementHeld(row);
 if(isRoom){
  const rows=(await db.query(`select r.id,g.created_by stock_actor from ${S}netflix_room_sellable r
   join ${S}netflix_room_units u on u.id=r.id join ${S}netflix_room_groups g on g.id=u.group_id
   where ($1::uuid is null or r.id=$1) order by g.created_at,r.id`,[targetId])).rows;
  for(const row of rows){
   if(!ownedBy(row,actor)||unavailable.has(row.id))continue;
   const [target]=await roomStates(db,{roomId:row.id,lock:true,allowReplacementHold:!!hold});
   const end=target?.stock_end||target?.group_end;
   if(!target?.sellable||!eligible(target)||!end||end<source.term.expiresOn)continue;
   const account=decoded(security,target.account_cipher,target.group_id);
   // An automatic offer is always another e-mail; a typed room is only the exact room the operator named.
   if(typed?fold(account.email)!==fold(typed.email)||roomKey(target.room_name)!==roomKey(typed.roomName):fold(account.email)===fold(source.value.email))continue;
   targets.push({id:target.id,...credentialInput({...account,roomName:target.room_name,roomCode:decoded(security,target.pin_cipher,target.id).pin},true)});
   if(first)break;
  }
  if(enumerate)return {targets,capacity:targets.length};
 }else{
  const unit=source.unit;
  const reserved=(await db.query(`select count(*)::int as n from ${S}shop_lines l join public.payment_reservations p on p.id=l.reservation_id
   where l.product_id=$1 and l.snapshot->>'sourcePlanKey'=$2 and l.snapshot->>'signature'=$3
   and p.status in ('reserved','reviewing') and p.expires_at>clock_timestamp()`,scopeKeys.map(key=>unit[key]))).rows[0].n;
  const free=await freeManagementClause(db,'u',undefined,{includeReplacementHold:!!hold});
  const {rows}=await db.query(`select u.id,u.product_id,u.plan_key,u.plan_signature,u.message_cipher,to_jsonb(u)->'replacement_hold' replacement_hold,b.actor stock_actor from ${S}ready_stock_units u join ${S}ready_stock_batches b on b.id=u.batch_id
   where u.product_id=$1 and u.plan_key=$2 and u.plan_signature=$3 and u.delivery_id is null
   and ($4::uuid is null or u.id=$4) ${free} order by u.created_at,u.id for update of u`,[...scopeKeys.map(key=>unit[key]),hold?targetId:null]);
  const capacity=hold?1:Math.max(0,rows.filter(row=>!unavailable.has(row.id)).length-reserved);
  if(!capacity)return enumerate?{targets,capacity}:targets;
  for(const candidate of rows){
   if(targetId&&candidate.id!==targetId)continue;
   if(!ownedBy(candidate,actor)||unavailable.has(candidate.id)||!samePlan(unit,candidate)||!eligible(candidate))continue;
   let data;try{data=decoded(security,candidate.message_cipher,candidate.id);}catch{continue;}
   const account=data.account;
   const endsOn=account?.endsOn||data.endsOn;
   if(!account?.email||!account.password||fold(account.email)===fold(source.value.email)||
    endsOn&&(!/^\d{4}-\d{2}-\d{2}$/.test(endsOn)||source.term.expiresOn&&endsOn<source.term.expiresOn))continue;
   try{targets.push({id:candidate.id,...credentialInput(account,false)});}catch{continue;}
   if(first||!enumerate&&targets.length>=capacity)break;
  }
  if(enumerate)return {targets,capacity};
 }
 return targets;
}

// A room typed by hand is sold once: a free one leaves the stock with this order, a taken one is refused.
async function typedRoom(db,security,actor,source,input){
 const [free]=await stockTargets(db,security,actor,source,true,new Set([source.unit.id]),null,null,true,false,input);
 if(free){
  if(free.password!==input.password||free.roomCode!==String(input.roomCode??'').trim())throw fail(409,'Stokdakı otağın şifrəsi və ya PIN-i uyğun gəlmir. Stokdan seçin.');
  return free;
 }
 const {rows}=await db.query(`select r.id,r.group_id,g.account_cipher from ${S}netflix_room_units r join ${S}netflix_room_groups g on g.id=r.group_id
  where to_jsonb(r)->>'room_key'=$1 and to_jsonb(r)->>'deleted_at' is null and r.id<>$2
   and (r.delivery_id is not null or to_jsonb(r)->>'legacy_assignment_id' is not null or r.availability<>'review')`,[roomKey(input.roomName),source.unit.id]);
 if(rows.some(row=>fold(decoded(security,row.account_cipher,row.group_id).email)===fold(input.email)))throw fail(409,stockRoomMessage);
 return null;
}

// The same candidate query and transaction locks are used for preview and send.
async function bulkTargets(db,security,actor,chosen,isRoom,unavailable){
 const ordered=[...chosen].sort((a,b)=>b.source.term.expiresOn.localeCompare(a.source.term.expiresOn));
 if(!ordered.length)return new Map();
 const candidateSets=new Map(),slots=[];
 for(const {inputRow,source} of ordered){
  const scope=isRoom?'room':JSON.stringify(scopeKeys.map(key=>source.unit[key]));
  const key=JSON.stringify([scope,source.term.expiresOn]);
  if(!candidateSets.has(key))candidateSets.set(key,await stockTargets(db,security,actor,source,isRoom,unavailable,null,null,false,true));
  slots.push({deliveryId:inputRow.deliveryId,scope,...candidateSets.get(key)});
 }
 function assign(email){
  const used=new Set(),allocated=new Map(),result=new Map();
  for(const {deliveryId,scope,targets,capacity} of slots){
   const count=allocated.get(scope)||0;
   const target=(isRoom||count<capacity)&&targets.find(row=>!used.has(row.id)&&(!email||fold(row.email)===email));
   if(target){used.add(target.id);allocated.set(scope,count+1);result.set(deliveryId,target);}
   else if(email)return null;
  }
  return result;
 }
 for(const email of new Set(slots[0].targets.map(target=>fold(target.email)))){
  const result=assign(email);
  if(result)return result;
 }
 return assign(null);
}

const maskEmail=email=>{
 const [name,domain]=email.split('@');
 return domain?name.slice(0,4)+'…@'+domain:null;
};

async function bulkPreview(db,security,actor,found,isRoom,selections){
 const {units,active,email,historyUnits}=found;
 const ids=[...new Set(historyUnits)];
 const reportIds=active.map(({order})=>order.delivery_id);
 const relations=(await db.query(`select to_regclass($1) reports,to_regclass($2) profiles,
  to_regclass($3) owner_profile`,[S+'support_problem_reports',S+'team_profiles',S+'owner_support_profile'])).rows[0];
 const reports=new Set(relations.reports?(await db.query(`select distinct delivery_id from ${S}support_problem_reports
  where delivery_id=any($1::uuid[]) and resolved_at is null`,[reportIds])).rows.map(row=>row.delivery_id):[]);
 const picked=new Set(selections.map(row=>row.deliveryId));
 const planning=picked.size?active.filter(row=>picked.has(row.order.delivery_id)):active;
 const preview=await bulkTargets(db,security,actor,planning.map(source=>({source,inputRow:{deliveryId:source.order.delivery_id}})),
  isRoom,new Set([...units,...active.map(row=>row.unit)].map(row=>row.id)));
 const rows=active.map(({order,line,term})=>({deliveryId:order.delivery_id,orderId:order.id,code:String(order.order_code),
  customer:actor.role==='seller'?null:order.customer,plan:line.planName,expiresOn:term.expiresOn,
  reported:reports.has(order.delivery_id),nextUnitId:preview.get(order.delivery_id)?.id??null,
  nextEmail:preview.has(order.delivery_id)?actor.role==='owner'?preview.get(order.delivery_id).email:maskEmail(preview.get(order.delivery_id).email):null}));
 let brokenAt=null;
 if(ids.length&&await available(db)){
  const history=(await db.query(`select p.id,p.delivery_id,p.cipher,p.created_at,o.order_code
   ${actor.role==='seller'?',null customer':',u.name customer'}
   ,case when split_part(p.actor,':',1)='owner' then ${relations.owner_profile?"coalesce((select nullif(trim(concat_ws(' ',first_name,last_name)),'') from "+S+"owner_support_profile limit 1),'MirPanel')":"'MirPanel'"}
    else coalesce(${relations.profiles?"nullif(concat_ws(' ',tp.first_name,tp.last_name),''),":""}a.login,'MirPanel') end actor_name
   from ${table} p join public.payment_orders o on o.id=p.order_id
   join ${S}community_order_owners own on own.order_id=p.order_id and own.user_id=p.user_id
   ${actor.role==='seller'?'':`join ${S}"user" u on u.id=p.user_id`}
   left join ${S}team_accounts a on a.id::text=split_part(p.actor,':',2)
   ${relations.profiles?`left join ${S}team_profiles tp on tp.account_id=a.id`:''}
   where p.old_unit_id=any($1::uuid[]) order by p.created_at desc,p.id desc`,[ids])).rows;
  const seen=new Set(reportIds);
  for(const event of history){
   const change=decoded(security,event.cipher,event.id);
   // The same e-mail with a new login is a working account again, not a broken one.
   if(fold(previousReplacementEmail(change))!==email||fold(change.credentials?.email)===email)continue;
   brokenAt??=event.created_at;
   if(seen.has(event.delivery_id))continue;
   seen.add(event.delivery_id);
   rows.push({deliveryId:event.delivery_id,code:String(event.order_code),customer:event.customer,
    replacement:{at:event.created_at,actor:event.actor_name}});
  }
 }
 return {rows,brokenAt,email:actor.role==='seller'?maskEmail(email):email,maskedEmail:maskEmail(email)};
}

async function quarantine(db,rows,actor){
 for(const unit of rows)await db.query(`insert into ${S}ready_stock_management(unit_id,deleted_at,actor_ref)
  values($1,clock_timestamp(),$2) on conflict(unit_id) do update set deleted_at=excluded.deleted_at,actor_ref=excluded.actor_ref,
  revision=ready_stock_management.revision+1`,[unit.id,'problem-stock:'+actor]);
}

async function markProblemUnits(db,{units,active,isRoom,actorRef,completed=new Set(),bulk=false}){
  if(isRoom){
   const roomIds=[...new Set([...active.map(row=>row.unit.id),...units.filter(unit=>!unit.delivery_id&&!unit.legacy_assignment_id).map(unit=>unit.id)])];
   if(roomIds.length)await db.query(`update ${S}netflix_room_units set availability='review' where id=any($1::uuid[])`,[roomIds]);
   const handled=completed;
   for(const row of active)if(!handled.has(row.order.delivery_id)){
    await db.query(`insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata)
     select 'admin',$1,'order.stock_problem_pending','order',$2,$3::jsonb
     where not exists(select 1 from public.payment_audit_log a where a.entity_id=$2 and a.action='order.stock_problem_pending' and a.metadata=$3::jsonb)`,[actorRef,row.order.id,
     {roomId:row.unit.id,deliveryId:row.order.delivery_id,currentEvent:row.currentEvent||null}]);
   }
  }
  else{
   // Quarantine only the current active sales; stale and cancelled orders
   // remain historical. Unsold copies stay visible in the review bucket.
   const selected=completed;
   for(const row of active){
    const marker=!selected.has(row.order.delivery_id)&&row.currentEvent?actorRef+':current:'+row.currentEvent:actorRef;
    const unit=row.anchored?row.stockUnit:row.unit;
    if(unit)await quarantine(db,[unit],marker);
   }
   const unsold=units.filter(unit=>!unit.delivery_id&&!unit.assignment_id&&!unit.deleted_at);
   if(unsold.length)await db.query(`update ${S}ready_stock_units set review_reason=$2,review_original_cipher=coalesce(review_original_cipher,message_cipher)
    where id=any($1::uuid[]) and delivery_id is null`,[unsold.map(unit=>unit.id),bulk?'Problemli hesab · əvəzlənib':'Problemli hesab']);
  }
}

export async function problemStock(pool,security,actor,input,catalog){
 const anchored=!!input?.anchor;
 if(anchored&&(actor?.role!=='owner'||!uuid.test(input.anchor.orderId)||input.anchor.deliveryId!=null&&!uuid.test(input.anchor.deliveryId)||!['context','bulk','send'].includes(input.action)))throw fail(403,'Bu əməliyyata icazəniz yoxdur.');
 if((!anchored&&!uuid.test(input?.id))||input.eventId!=null&&!uuid.test(input.eventId)||!['account','room'].includes(input.kind)||typeof input.productId!=='string'||input.productId.length>120||
    (input.kind==='room')!==(input.productId==='netflix')||!['context','open','bulk','stock','count','reserve','release','mark','send'].includes(input.action)||!anchored&&input.action==='context'||
    (['reserve','release'].includes(input.action)||input.draftId!=null)&&!uuid.test(input.draftId))
  throw fail(400,'Əvəzləmə sorğusu düzgün deyil.');
 const write=input.action==='send',isRoom=input.kind==='room';
 const selections=input.rows??[];
 if(!Array.isArray(selections)||selections.length>100||selections.some(row=>!uuid.test(row?.deliveryId)||row.targetId&&!uuid.test(row.targetId))||
    new Set(selections.map(row=>row.deliveryId)).size!==selections.length||write&&(!selections.length||!uuid.test(input.requestId))||
    input.bulk===true&&(!write||input.draftId||selections.some(row=>Object.keys(row).some(key=>key!=='deliveryId'&&!(key==='targetId'&&row.targetId))))||
    input.reason!=null&&(typeof input.reason!=='string'||input.reason.length>500))throw fail(400,'Əvəzləmə sətirlərini yoxlayın.');
 const db=await pool.connect();
 try{
  await db.query('begin');
  await db.query('select pg_advisory_xact_lock(714025001)');
  await access(db,actor,input.productId);
  const actorRef=actor.role+':'+(actor.id||actor.login||'owner');
  const fingerprint=write?security.hashToken('problem-stock:'+JSON.stringify([actorRef,input])):null;
  if(write){
   if(!await available(db))await setup(db);
   const prior=(await db.query(`select fingerprint from ${table} where request_id=$1`,[input.requestId])).rows;
   if(prior.length){
    if(prior.some(row=>row.fingerprint!==fingerprint))throw fail(409,'Əməliyyat açarı artıq istifadə olunub.');
    await db.query('commit');return {sent:prior.length,replayed:true};
   }
  }
  if(input.action==='release'){
   await releaseReplacementUnits(db,input.kind,input.draftId,actorRef,input.id);
   await db.query('commit');return {released:true};
  }
  const context=anchored?await deliverySource(db,security,input,catalog):null;
  if(input.action==='context'){
   const {room,active,revision}=context;
   const row=active?.[0],anchor=row?{deliveryId:row.order.delivery_id,orderId:row.order.id,code:String(row.order.order_code),customer:row.order.customer,plan:row.line.planName,expiresOn:row.term.expiresOn}:null;
   await db.query('commit');return {anchor,revision,...(room?{source:{...room,kind:input.kind,productId:input.productId}}:{})};
  }
  if(anchored&&write&&input.revision!==context.revision)throw fail(409,'Bu hesab artıq əvəzlənib. Cari hesabı seçin.');
  const found=context?.room?await sources(db,security,actor,{...input,...context.room}):context||await sources(db,security,actor,input);
  if(anchored&&context.room&&!found.active.length)throw fail(409,'Müddəti bitib və ya otaq artıq aktiv deyil.');
  if(context?.active?.[0]?.stockUnit){
   const anchor=context.active[0],previous=anchor.currentEvent;
   const group=await sources(db,security,actor,{...input,id:anchor.stockUnit.id,eventId:previous});
   found.units=group.units;found.historyUnits=group.historyUnits;
   found.active=[anchor,...group.active.filter(row=>row.order.delivery_id!==anchor.order.delivery_id)];
  }else if(context?.active?.length){
   found.units=(await genericUnits(db,input.productId)).filter(row=>!row.deleted_at&&!row.delivery_id&&
    fold(stockAccount(security,row)?.email)===found.email);
  }
  const {units,active}=found;
  if(input.action==='bulk'){
   const result=await bulkPreview(db,security,actor,found,isRoom,selections);
   await db.query('commit');return result;
  }
  const replacements=await replacementSummary(db,[...units,...active.map(row=>row.unit)].map(unit=>unit.id));
  if(input.action==='open'){
   await db.query('commit');
   return {rows:active.map(({order,line,value,term})=>({deliveryId:order.delivery_id,orderId:order.id,code:String(order.order_code),
    customer:actor.role==='seller'?null:order.customer,plan:line.planName,roomName:value.roomName||'',roomCode:value.roomCode||'',expiresOn:term.expiresOn})),
    repeatRequired:replacements.size>0||active.some(row=>row.replaced)};
  }
  if(input.action==='mark'){
   if(!active.length)throw fail(409,'Bu hesab üçün aktiv sifariş tapılmadı.');
   if(!await available(db))await setup(db);
   await markProblemUnits(db,{units,active,isRoom,actorRef});
   await db.query('commit');return {marked:active.length};
  }
  const chosen=selections.map(inputRow=>{
   const source=active.find(row=>row.order.delivery_id===inputRow.deliveryId);
   if(!source)throw fail(409,'Seçilmiş sifarişin aktiv hesabı dəyişib. Siyahını yeniləyin.');
   if(input.bulk!==true&&(source.replaced||replacements.size>0)&&input.confirmRepeat!==true)throw fail(409,'Bu hesab artıq əvəzlənib. Təkrarı təsdiqləyin.');
   return {inputRow,source};
  });
  const unavailable=new Set([...units,...active.map(row=>row.unit)].map(row=>row.id));
  if(['stock','count','reserve'].includes(input.action)){
   const rows=[];
   if(input.action==='reserve'){
    await installReplacementHold(db,input.kind);
    await releaseReplacementUnits(db,input.kind,input.draftId,actorRef,input.id);
   }
   for(const {inputRow,source} of chosen){
    const targets=await stockTargets(db,security,actor,source,isRoom,unavailable,null,null,input.action!=='count');
    if(input.action==='count'){rows.push({deliveryId:inputRow.deliveryId,count:targets.length});continue;}
    const [target]=targets;
    if(!target)continue;
    const held=input.action==='reserve'?await holdReplacementUnit(db,input.kind,target.id,{
     draft:input.draftId,actor:actorRef,source:input.id,delivery:inputRow.deliveryId
    }):{};
    if(held){unavailable.add(target.id);rows.push({deliveryId:inputRow.deliveryId,...target,...held});}
   }
   await db.query('commit');return {rows};
  }
  const pinned=input.bulk===true&&chosen.some(({inputRow})=>inputRow.targetId);
  if(pinned&&chosen.some(({inputRow})=>!inputRow.targetId))throw fail(400,'Hər sifariş üçün stok hesabını seçin.');
  const automatic=input.bulk===true&&!pinned?await bulkTargets(db,security,actor,chosen,isRoom,unavailable):null;
  if(automatic&&automatic.size!==chosen.length)throw fail(409,'Stokda uyğun hesab yoxdur.');
  const kept=new Set(),taken=new Set();let changedPassword=false;
  for(const {inputRow,source} of chosen){
   const {order,value,unit}=source;
   const hold=input.draftId?{draft:input.draftId,actor:actorRef,source:input.id,delivery:inputRow.deliveryId}:null;
   let target=automatic?automatic.get(inputRow.deliveryId):inputRow.targetId?(await stockTargets(db,security,actor,source,isRoom,unavailable,inputRow.targetId,hold,true))[0]:null;
   if(inputRow.targetId&&!target)throw fail(409,'Hesab artıq satılıb, yenidən seçin.');
   if(anchored&&!isRoom&&!target&&inputRow.email){
    const matching=(await stockTargets(db,security,actor,source,false,unavailable,null,null,false,true)).targets.filter(item=>fold(item.email)===fold(inputRow.email));
    if(matching.length>1)throw fail(409,'Bu e-poçt bir neçə stok sətrindədir. Stokdan seçin.');
    if(matching.length&&matching[0].password!==inputRow.password)throw fail(409,'Stokdakı hesabla şifrə uyğun gəlmir. Stokdan seçin.');
    target=matching[0]||null;
    if(!target&&(await genericUnits(db,input.productId)).some(row=>row.plan_key===unit.plan_key&&!row.deleted_at&&row.delivery_id!==order.delivery_id&&fold(stockAccount(security,row)?.email)===fold(inputRow.email)))
     throw fail(409,stockLoginMessage);
   }
   if(isRoom&&!target&&typeof inputRow.email==='string'&&roomKey(inputRow.roomName))target=await typedRoom(db,security,actor,source,inputRow);
   const credentials=credentialInput(target||inputRow,isRoom||!!value.roomName);
   const sold=order.checkout_snapshot?.items?.[order.line_index]||order.checkout_snapshot;
   if(sameLogin(credentials,value)&&!ownAccountSale(sold,catalog?.products?.find(p=>p.id===source.line.productId)))throw fail(400,sameLoginMessage);
   if(fold(credentials.email)===fold(value.email)){kept.add(order.delivery_id);changedPassword||=credentials.password!==value.password;}
   const id=randomUUID(),reason=input.reason?.trim()||defaultReason;
   if([value.password,credentials.password].some(secret=>secret&&reason.includes(secret)))
    throw fail(400,'Səbəb sahəsinə şifrə yazmayın.');
   const fields=Object.fromEntries(['email','password','roomName','roomCode'].filter(key=>value[key]!=null).map(key=>[key,{previous:value[key]}]));
   let message=source.stored.message||'';
   if(value.password)message=message.replaceAll(value.password,'••••••••');
   if(value.email)message=message.replaceAll(value.email,credentials.email);
   const cipher=security.encryptSecret(JSON.stringify({id,orderId:order.id,deliveryId:order.delivery_id,userId:order.user_id,credentials,reason,
    oldEmail:value.email,message,credentialAudit:{actor:actorRef,fields}}));
   await db.query(`insert into ${table}(id,request_id,delivery_id,order_id,user_id,old_unit_id,new_unit_id,actor,fingerprint,cipher)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,[id,input.requestId,order.delivery_id,order.id,order.user_id,unit.id,target?.id||null,actorRef,fingerprint,cipher]);
   if(target){
    unavailable.add(target.id);taken.add(target.id);
    if(isRoom){
     await db.query(`insert into ${S}netflix_room_assignment_history(id,room_id,delivery_id,actor,ends_on) values($1,$2,$3,$4,$5)`,
      [id,unit.id,order.delivery_id,actorRef,source.term.expiresOn]);
     await db.query(`update ${S}netflix_room_units set delivery_id=null where id=$1`,[unit.id]);
     if(!hold)await db.query(`update ${S}netflix_room_units set delivery_id=$2,sale_reservation_id=null where id=$1`,[target.id,order.delivery_id]);
     else if(!await consumeReplacementUnit(db,input.kind,target.id,order.delivery_id,hold))throw fail(409,'Stok rezervinin vaxtı bitib.');
     await bindRoomExpiry(db,order.delivery_id);
    }else{
     const prior=source.anchored?source.stockUnit:unit;
     if(prior){await db.query(`update ${S}ready_stock_units set delivery_id=null where id=$1 and delivery_id=$2`,[prior.id,order.delivery_id]);
      if(source.anchored)await quarantine(db,[prior],actorRef);}
     if(!hold){if((await db.query(`update ${S}ready_stock_units set delivery_id=$2 where id=$1 and delivery_id is null`,[target.id,order.delivery_id])).rowCount!==1)throw fail(409,'Hesab artıq satılıb, yenidən seçin.');}
     else if(!await consumeReplacementUnit(db,input.kind,target.id,order.delivery_id,hold))throw fail(409,'Stok rezervinin vaxtı bitib.');
    }
    if(hold||automatic||pinned||anchored)await db.query(`insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata)
     values('admin',$1,'order.stock_replacement','order',$2,$3)`,[actorRef,order.id,
     {replacementId:id,deliveryId:order.delivery_id,oldUnitId:unit.id,stockUnitId:target.id}]);
   }
   await db.query(`insert into ${S}customer_order_mail(event_key,order_id,delivery_id) values($1,$2,$3)`,
    ['replacement:problem:'+id,order.id,order.delivery_id]);
  }
  // The account that stays with its customer is working again. Only free copies with the old password need a check.
  const broken=kept.size<chosen.length;
  await markProblemUnits(db,{units:broken||changedPassword?units.filter(row=>!taken.has(row.id)):[],
   active:broken?active.filter(row=>!kept.has(row.order.delivery_id)):[],isRoom,actorRef,completed:new Set(chosen.map(({source})=>source.order.delivery_id)),bulk:input.bulk===true});
  if(input.draftId)await releaseReplacementUnits(db,input.kind,input.draftId,actorRef,input.id);
  await db.query('commit');
  await notifyOrderCustomers(db,[...new Set(chosen.map(({source})=>source.order.id))]);
  return {sent:chosen.length};
 }catch(error){await db.query('rollback');throw error;}finally{db.release();}
}

export async function replacementSummary(db,ids){
 if(!ids.length||!await available(db))return new Map();
 const {rows}=await db.query(`with matching as (
  select e.request_id,e.created_at,e.id,u.unit_id
  from ${table} e cross join lateral (values(e.old_unit_id),(e.new_unit_id)) u(unit_id)
  where e.old_unit_id=any($1::uuid[]) or e.new_unit_id=any($1::uuid[])
 ), latest as (
  select distinct on(unit_id) unit_id,request_id,created_at from matching
  where unit_id=any($1::uuid[]) order by unit_id,created_at desc,id desc
 )
 select l.unit_id,l.created_at,(select count(distinct order_id)::int from ${table} where request_id=l.request_id) orders
 from latest l`,[ids]);
 return new Map(rows.map(row=>[row.unit_id,{at:row.created_at,orders:row.orders}]));
}

export const previousReplacementEmail=value=>[value.oldEmail,value.credentialAudit?.fields?.email?.previous]
 .find(email=>typeof email==='string'&&email.trim())?.trim()||null;

export async function latestProblemDelivery(db,security,deliveryId,orderId,userId,id=null){
 if(!db||!await available(db))return null;
 const {rows}=await db.query(`select r.id,r.cipher,r.created_at,to_jsonb(r)->>'old_unit_id' old_unit_id from ${table} r where delivery_id=$1 and order_id=$2 and user_id=$3
  and ($4::uuid is null or id=$4) order by created_at desc,id desc`,[deliveryId,orderId,userId,id]);
 const row=rows[0];
 if(!row)return null;
 const value=decoded(security,row.cipher,row.id);
 if(value.orderId!==orderId||value.deliveryId!==deliveryId||value.userId!==userId)throw fail(409,'Əvəzləmə əlaqəsi təsdiqlənmədi.');
 const history=rows.flatMap(entry=>{
  try{
   const v=decoded(security,entry.cipher,entry.id);
   if(v.orderId!==orderId||v.deliveryId!==deliveryId||v.userId!==userId)return [];
   return [{at:entry.created_at,oldEmail:previousReplacementEmail(v),newEmail:v.credentials?.email||null}];
  }catch{return [];}
 });
 return {id:row.id,credentials:value.credentials,reason:value.reason,oldEmail:previousReplacementEmail(value),history,message:value.message,at:row.created_at,oldUnitId:row.old_unit_id};
}

export async function problemStockChatCards(db,user,{page=0,noticeId=null}={}){
 if(!await available(db))return [];
 const {rows}=await db.query(`with notices as (
  select (array_agg(p.id order by p.created_at,p.id))[1] id,p.order_id,min(p.created_at) created_at,
   array_agg(distinct d.line_index order by d.line_index) filter(where d.line_index is not null) line_indexes
  from ${table} p
  join ${S}community_order_owners own on own.order_id=p.order_id and own.user_id=p.user_id
  left join ${S}customer_order_deliveries d on d.id=p.delivery_id and d.order_id=p.order_id
  where p.user_id=$1 group by p.order_id,p.request_id
  having ($3::uuid is null or (array_agg(p.id order by p.created_at,p.id))[1]=$3)
  order by min(p.created_at) desc,(array_agg(p.id order by p.created_at,p.id))[1] limit 25 offset $2
 )
 select n.id,n.order_id,n.created_at,n.line_indexes,o.order_code,o.product_title,o.plan_name,o.checkout_snapshot from notices n
 join public.payment_orders o on o.id=n.order_id order by n.created_at desc,n.id`,[user,page*25,noticeId]);
 return rows.map(row=>{
  const items=deliveryLines(row);
  const lines=(row.line_indexes||[]).flatMap(itemIndex=>{
   const item=items[itemIndex];
   return item?[{itemIndex,title:item.title,plan:item.planName,quantity:1}]:[];
  });
  return {id:row.id+':replacement',orderId:row.order_id,kind:'replacement',orderCode:String(row.order_code),
   at:row.created_at,lines:lines.length?lines:[{title:row.product_title,plan:row.plan_name,quantity:1}]};
 });
}

const escape=value=>String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]);
export async function problemStockMail(db,security,order,job,origin){
 const id=job.event_key.slice('replacement:problem:'.length);
 const replacement=await latestProblemDelivery(db,security,job.delivery_id,job.order_id,order.owner_user_id,id);
 if(!replacement)throw fail(409,'Əvəzləmə qeydi tapılmadı.');
 const title=deliveryLines(order)[order.line_index]?.title||order.product_title;
 const subject='🔁 Əvəzləmə — Sifariş №'+order.order_code;
 const same=fold(replacement.oldEmail)===fold(replacement.credentials.email);
 const body=title+(same?' hesabınızın giriş məlumatları yeniləndi. Müddətiniz dəyişmir.':' hesabınızda texniki problem yarandığı üçün sizə yeni hesab verildi. Müddətiniz dəyişmir.');
 const href=origin+'/profil?tab=sifarislerim&order='+encodeURIComponent(order.order_code);
 const {email,password}=replacement.credentials;
 const retired=same?null:replacement.oldEmail;
 return {user:{email:order.email},subject,textBody:`${body}\n\nYENİ · E-poçt: ${email}\nŞifrə: ${password}${retired?'\nKöhnə hesab (artıq işləmir): '+retired:''}\n\nSifarişə bax → ${href}`,
  htmlBody:`<div lang="az" style="font:16px Arial,sans-serif"><p>${escape(body)}</p><div style="background:#edf7ff;border:1px solid #1f5a80;padding:12px;border-radius:8px"><p><strong>YENİ</strong> · E-poçt: <strong>${escape(email)}</strong></p><p>Şifrə: <strong>${escape(password)}</strong></p></div>${retired?`<p>Köhnə hesab (artıq işləmir): <s>${escape(retired)}</s></p>`:''}<p><a style="display:inline-block;padding:10px;background:#f5c400;color:#111;border-radius:8px" href="${escape(href)}">Sifarişə bax →</a></p></div>`};
}
