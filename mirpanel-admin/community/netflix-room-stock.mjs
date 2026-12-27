import {roomStates,roomStateLabels} from './netflix-room-state.mjs';
import {bindRoomExpiry} from './netflix-room-expiry.mjs';
import {roomSalesInstalled} from './netflix-room-sale.mjs';
import crypto from 'node:crypto';
import {bakuDate,shiftCalendarDays} from '../payment-order-lifecycle.mjs';
import {renewRegistryFromStock} from './netflix-registry.mjs';
const G='mirpanel_community.netflix_room_groups', U='mirpanel_community.netflix_room_units';
const fail=(status,message)=>Object.assign(Error(message),{status});
const digest=(secret,value)=>crypto.createHmac('sha256',secret).update(JSON.stringify(value)).digest('hex');
const isoDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&value.slice(0,4)!=='0000'&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const roomId=value=>typeof value==='string'&&/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value);
function parseRoom(room){
 const name=typeof room?.name==='string'?room.name.trim().normalize('NFC'):'',pin=room?.pin;
 if(!name||name.length>50||/[\x00-\x1f\x7f]/.test(name)||typeof pin!=='string'||!/^\d{4}$/.test(pin))throw fail(400,'Otaq adı və dörd rəqəmli PIN yazın.');
 return {name,key:name.toLowerCase(),pin};
}
export async function netflixRoomPassword(pool,security,id){
 if(!roomId(id))throw fail(400,'Otaq sorğusu düzgün deyil.');
 const {rows:[group]}=await pool.query(`select g.id,g.account_cipher from ${U} r join ${G} g on g.id=r.group_id where r.id=$1 and to_jsonb(r)->>'deleted_at' is null`,[id]);
 if(!group)throw fail(404,'Otaq tapılmadı.');
 const value=JSON.parse(security.decryptSecret(group.account_cipher));
 if(value.id!==group.id||typeof value.password!=='string')throw fail(409,'Netflix şifrəsi oxunmadı.');
 return {password:value.password};
}
export async function editNetflixRoom(pool,security,input,actor='admin'){
 const {id,action}=input;
 if(!roomId(id)||!['open','save','expiry'].includes(action))throw fail(400,'Otaq sorğusu düzgün deyil.');
 if(action==='expiry'){
  if(!isoDate(input.endsOn)||input.endsOn<=bakuDate())throw fail(400,'Hesabın gələcək bitmə tarixini seçin.');
  const c=await pool.connect();
  try{
   await c.query('begin');await c.query('select pg_advisory_xact_lock(714025001)');
   const result=await c.query(`update ${U} set stock_ends_on=$2 where group_id=(select group_id from ${U} where id=$1) returning group_id`,[id,input.endsOn]);
   if(!result.rowCount)throw fail(404,'Otaq tapılmadı.');
   await c.query(`insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata)
    values('admin',$1,'netflix.account_expiry_updated','netflix_account',$2,$3)`,[actor,result.rows[0].group_id,{endsOn:input.endsOn}]);
   await c.query('commit');return {endsOn:input.endsOn};
  }catch(e){await c.query('rollback');throw e;}finally{c.release();}
 }
 if(action==='open'){
  const {rows:[room]}=await pool.query(`select id,room_name,pin_cipher,delivery_id,to_jsonb(r)->>'legacy_assignment_id' legacy_assignment_id from ${U} r where id=$1 and to_jsonb(r)->>'deleted_at' is null`,[id]);
  if(!room)throw fail(404,'Otaq tapılmadı.');
  const value=JSON.parse(security.decryptSecret(room.pin_cipher));
  if(value.id!==room.id||typeof value.pin!=='string'||!/^\d{4}$/.test(value.pin))throw fail(409,'Otağın PIN-i oxunmadı.');
  return {id:room.id,name:room.room_name,pin:value.pin,editable:!room.delivery_id&&!room.legacy_assignment_id};
 }
 const room=parseRoom(input);
 try{
  const {rowCount}=await pool.query(`update ${U} r set room_name=$2,room_key=$3,pin_cipher=$4 where id=$1 and delivery_id is null and to_jsonb(r)->>'legacy_assignment_id' is null and to_jsonb(r)->>'deleted_at' is null`,
   [id,room.name,room.key,security.encryptSecret(JSON.stringify({id:id.toLowerCase(),pin:room.pin}))]);
  if(!rowCount)throw fail(409,'Otaq tapılmadı və ya artıq sifarişə ayrılıb.');
  return {id,name:room.name};
 }catch(e){if(e.code==='23505')throw fail(409,'Bu hesabda eyni adlı otaq artıq stokdadır.');throw e;}
}
export function parseRoomBatch(b,{undated=false}={}){
 const {requestId,email,password,startsOn,endsOn,rooms,saleMode}=b||{};
 if(saleMode!==undefined&&!['ready','bind'].includes(saleMode))throw fail(400,'Otağın satış vəziyyətini seçin.');
 if(typeof requestId!=='string'||!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(requestId))throw fail(400,'Saxlama sorğusu düzgün deyil.');
 if(typeof email!=='string'||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())||typeof password!=='string'||!password.trim()||password.length>512||/[\r\n\0]/.test(password))throw fail(400,'Etibarlı hesab e-poçtu və şifrəsi yazın.');
 if(!undated&&(!isoDate(endsOn)||startsOn!==undefined&&(!isoDate(startsOn)||startsOn>=endsOn)))throw fail(400,'Bitmə tarixi düzgün deyil.');
 if(!Array.isArray(rooms)||rooms.length<1||rooms.length>20)throw fail(400,'1–20 otaq əlavə edin.');
 const seen=new Set();
 return {requestId,email:email.trim(),password,startsOn,endsOn:undated?'infinity':endsOn,...(saleMode?{saleMode}:{}),rooms:rooms.map(room=>{
  const {name,key,pin}=parseRoom(room);
  if(seen.has(key))throw fail(400,'Eyni otaq adı təkrarlana bilməz.');
  seen.add(key);return {name,key,pin};
 })};
}
// Table view (owner only): room PINs and account passwords, decrypted server-side.
export async function netflixTableSecrets(pool,security){
 const rows=(await pool.query(`select r.id,r.pin_cipher,g.id group_id,g.account_cipher from ${U} r join ${G} g on g.id=r.group_id where to_jsonb(r)->>'deleted_at' is null`)).rows,pins={},passwords={};
 for(const r of rows){
  try{const v=JSON.parse(security.decryptSecret(r.pin_cipher));if(String(v.id).toLowerCase()===String(r.id).toLowerCase()&&/^\d{4}$/.test(v.pin))pins[r.id]=v.pin;}catch{}
  if(!(r.group_id in passwords)){try{passwords[r.group_id]=String(JSON.parse(security.decryptSecret(r.account_cipher)).password||'');}catch{passwords[r.group_id]='';}}
 }
 return {pins,passwords};
}
// "+1 ay": the Gmail account's renewal date moves one month forward (rooms with their own date too).
export async function netflixExtendMonth(pool,groupId,actor){
 if(typeof groupId!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(groupId))throw fail(400,'Hesab seçilməyib.');
 const c=await pool.connect();
 try{
  await c.query('begin');await c.query("set local lock_timeout='5s'");
  const g=(await c.query(`update ${G} set ends_on=(ends_on+interval '1 month')::date where id=$1 and ends_on<>'infinity'::date returning ends_on::text ends_on`,[groupId])).rows[0];
  if(!g)throw fail(404,'Hesab tapılmadı və ya müddətsizdir.');
  if((await c.query("select 1 from information_schema.columns where table_schema='mirpanel_community' and table_name='netflix_room_units' and column_name='stock_ends_on'")).rowCount)
  await c.query(`update ${U} set stock_ends_on=(stock_ends_on+interval '1 month')::date where group_id=$1 and stock_ends_on is not null and stock_ends_on<>'infinity'::date`,[groupId]);
  if(actor&&(await c.query("select to_regclass('mirpanel_community.team_audit_log') t")).rows[0].t)
   await c.query('insert into mirpanel_community.team_audit_log(actor_id,actor_login,actor_role,action,target,detail) values($1,$2,$3,$4,$5,$6)',[actor.id||null,actor.login,actor.role,'stock.netflix-extend',groupId,JSON.stringify({endsOn:g.ends_on})]);
  await c.query('commit');return {groupId,endsOn:g.ends_on};
 }catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}
}
export async function netflixRooms(pool,security){
 if((await pool.query("select to_regclass('mirpanel_community.netflix_room_password_events') installed")).rows[0].installed){
  const rows=await roomStates(pool);
  return {rooms:rows.map(r=>({id:r.id,groupId:r.group_id,createdAt:r.stock_created_at??null,...(security?{accountEmail:JSON.parse(security.decryptSecret(r.account_cipher)).email}:{}),name:r.room_name,orderCode:r.order_code||null,planName:r.plan_name||null,endsOn:isoDate(r.stock_end??r.group_end)?r.stock_end??r.group_end:null,
   startsOn:r.period?.startsOn??null,deliveryId:r.delivery_id,legacyAssignmentId:r.legacy_assignment_id,status:r.state,statusLabel:roomStateLabels[r.state],
   paidUntil:r.legacy_paid_until??r.period?.expiresOn??null,assignedAt:r.bound_at??r.delivered_at??null,
   customer:r.customer_name!=null?{id:r.user_id,name:r.customer_name,memberNumber:r.member_number}:null,active:r.active,canDelete:!r.delivery_id&&!r.legacy_assignment_id&&!r.held,sellable:r.sellable??r.state==='free',
   canMarkReady:r.state==='review'&&r.unexpired===true&&!r.held&&!r.synthetic&&!r.assigned}))};
 }
 const {rows}=await pool.query(`select r.id,r.group_id as "groupId",g.created_at as "createdAt",r.room_name as name,g.starts_on::text as "startsOn",r.delivery_id as "deliveryId",to_jsonb(r)->>'legacy_assignment_id' as "legacyAssignmentId",
  coalesce(to_jsonb(r)->>'stock_ends_on',g.ends_on::text) as "endsOn",
  case when coalesce((to_jsonb(r)->>'stock_ends_on')::date,g.ends_on)<=public.payment_baku_date() then 'expired'
   when r.delivery_id is not null or to_jsonb(r)->>'legacy_assignment_id' is not null then 'sold' else 'free' end status
  from ${U} r join ${G} g on g.id=r.group_id order by g.created_at desc,r.room_name,r.id`);
 return {rooms:rows.map(r=>({...r,sellable:r.status==='free'}))};
}
export async function restockNetflixRoom(pool,input){
 const {id,deliveryId=null,endsOn,actor='admin',confirmedEmpty}=input||{};
 if(!roomId(id)||deliveryId!==null&&!roomId(deliveryId)||!isoDate(endsOn)||endsOn<=bakuDate())throw fail(400,'Otağı və gələcək bitmə tarixini seçin.');
 const c=await pool.connect();
 try{
  await c.query('begin');await c.query('select pg_advisory_xact_lock(714025001)');
  const installed=(await c.query("select to_regclass('mirpanel_community.netflix_room_password_events') installed")).rows[0].installed;
  if(!installed)throw fail(503,'Otaq təhlükəsizliyi üçün baza yeniləməsi lazımdır.');
  const [room]=await roomStates(c,{roomId:id,lock:true});
  if(!room)throw fail(404,'Otaq tapılmadı.');
  if(room.legacy_assignment_id)throw fail(409,'Əvvəlki satışa bağlanmış otaq bu əməliyyatla satışa qaytarıla bilməz.');
  if(await roomSalesInstalled(c)&&(!room.delivery_id||room.state!=='expired'||room.held))
   throw fail(409,'Yalnız əvvəl ayrılmış və müddəti bitmiş otağı boşaldıb satışa qaytarmaq olar.');
  if(room.active)throw fail(409,'Ödənilmiş müddəti davam edən otağı satışa qaytarmaq olmaz.');
  if(room.delivery_id&&room.state==='review')throw fail(409,'Otağın sifariş əlaqəsi yoxlanmalıdır. Satışa qaytarılmadı.');
  if(room.delivery_id!==deliveryId)throw fail(409,'Otağın vəziyyəti dəyişib. Siyahını yeniləyin.');
  if(confirmedEmpty!==true)throw fail(400,'Otağı Netflix-də boşaltdığınızı təsdiqləyin.');
  if(!room.delivery_id&&room.availability==='available'){await c.query('commit');return {restocked:true,replayed:true};}
  await c.query(`insert into mirpanel_community.netflix_room_assignment_history(id,room_id,delivery_id,actor,ends_on) values($1,$2,$3,$4,$5)`,
   [crypto.randomUUID(),id,room.delivery_id,actor,room.period?.expiresOn??null]);
  await c.query(`update ${U} set delivery_id=null,stock_ends_on=$2,availability='available' where id=$1`,[id,endsOn]);
  await c.query(`insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata)
   values('admin',$1,'netflix.room_restocked','netflix_room',$2,$3)`,[actor,id,{previousDeliveryId:room.delivery_id,accountId:room.group_id}]);
  await c.query('commit');return {restocked:true};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}

async function insertRoomBatch(c,security,secret,actor,b){
 const accountKey=digest(secret,['netflix-room-account',b.email.toLowerCase()]);
 const fingerprint=digest(secret,['netflix-room-batch',b]);
 await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))',['netflix-room:'+accountKey]);
 await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))',['netflix-room-request:'+b.requestId.toLowerCase()]);
 const {rows:[existing]}=await c.query(`select fingerprint from ${G} where id=$1`,[b.requestId]);
 if(existing){
  if(existing.fingerprint!==fingerprint)throw fail(409,'Bu sorğu fərqli məlumatla artıq istifadə olunub.');
  return {added:b.rooms.length,replayed:true};
 }
 const startsOn=b.startsOn??bakuDate();
 if(b.endsOn!=='infinity'&&startsOn>=b.endsOn)throw fail(400,'Bitmə tarixi Bakı vaxtı ilə bu gündən sonra olmalıdır.');
 const inserted=await c.query(`insert into ${G}(id,fingerprint,account_key,account_cipher,starts_on,ends_on,created_by)
  values($1,$2,$3,$4,$5,$6,$7) on conflict(id) do nothing returning id`,[b.requestId,fingerprint,accountKey,
  security.encryptSecret(JSON.stringify({id:b.requestId,email:b.email,password:b.password})),startsOn,b.endsOn,actor]);
 if(!inserted.rowCount){
  const {rows:[old]}=await c.query(`select fingerprint from ${G} where id=$1`,[b.requestId]);
  if(old?.fingerprint!==fingerprint)throw fail(409,'Bu sorğu fərqli məlumatla artıq istifadə olunub.');
 }else for(const room of b.rooms){
  const id=crypto.randomUUID();
  await c.query(`insert into ${U}(id,group_id,account_key,room_name,room_key,pin_cipher) values($1,$2,$3,$4,$5,$6)`,
   [id,b.requestId,accountKey,room.name,room.key,security.encryptSecret(JSON.stringify({id,pin:room.pin}))]);
  if(b.saleMode)await c.query(`update ${U} set availability=$2 where id=$1`,[id,b.saleMode==='ready'&&!actor.startsWith('synthetic:')?'available':'review']);
 }
 return {added:b.rooms.length,replayed:!inserted.rowCount};
}

async function saveRoomBatches(pool,security,secret,actor,batches){
 const c=await pool.connect();
 try{
  await c.query('begin');
  await c.query('select pg_advisory_xact_lock(714025001)');
  let added=0,replayed=true;
  for(const batch of batches){
   const result=await insertRoomBatch(c,security,secret,actor,batch);
   added+=result.added;replayed&&=result.replayed;
  }
  const groupIds=batches.map(b=>b.requestId);
  let summary;
  if(await roomSalesInstalled(c))summary=(await c.query(`select count(*)::int total,
   count(*) filter(where s.assigned)::int delivered,count(*) filter(where s.held and not s.assigned)::int reserved,
   count(*) filter(where v.id is not null)::int sellable,
   count(*) filter(where not s.assigned and not s.held and v.id is null)::int review
   from mirpanel_community.netflix_room_units r join mirpanel_community.netflix_room_sale_state s on s.id=r.id
   left join mirpanel_community.netflix_room_sellable v on v.id=r.id where r.group_id=any($1::uuid[])`,[groupIds])).rows[0];
  await c.query('commit');return {added,replayed,...(summary?{netflixBatch:{groupIds,...summary}}:{})};
 }catch(e){
  await c.query('rollback');
  if(e.code==='23505')throw fail(409,'Bu hesabda eyni adlı otaq artıq stokdadır.');
  throw e;
 }finally{c.release();}
}
export async function saveNetflixRooms(pool,security,secret,actor,input){
 return saveRoomBatches(pool,security,secret,actor,[parseRoomBatch(input)]);
}
const roomMonthsAz=['yanvar','fevral','mart','aprel','may','iyun','iyul','avqust','sentyabr','oktyabr','noyabr','dekabr'];
const roomMonthsEn=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
export function netflixRoomBlock(room,actor){
 const seller=/^(?:team-seller|seller):/.test(actor);
 const date=room.period?.expiresOn;
 const match=/^\d{4}-(\d{2})-(\d{2})$/.exec(date||'');
 const month=Number(match?.[1])-1,day=Number(match?.[2]);
 if(seller)return {reason:roomMonthsEn[month]?`This room is still in use until ${day} ${roomMonthsEn[month]}.`:'This room is still in use.'};
 const candidate=room.order_code||room.legacy_order_number;
 const orderCode=/^[A-Z0-9-]{1,40}$/.test(candidate||'')?candidate:null;
 const item=room.checkout_snapshot?.items?.[room.line_index];
 const months=Number(item?.durationMonths??room.legacy_months??room.period?.months??room.duration_months);
 const plan=months>0?`${months} ay`:room.legacy_plan_name||item?.planName;
 const name=room.room_name==='2'?'2-ci otaq':`Otaq ${room.room_name}`;
 const reason=[orderCode?`${name} №${orderCode} sifarişindədir`:`${name} müştəriyə ayrılıb`,plan,
  roomMonthsAz[month]?`${day} ${roomMonthsAz[month]}${month===3?'ə':'a'} qədər`:null].filter(Boolean).join(' · ');
 return {reason,...(orderCode?{orderCode,...(!room.order_code?{legacyOrder:true}:{})}:{})};
}
async function checkDirectRelease(c,id,actor){
 const [r]=await roomStates(c,{roomId:id,lock:true});
 if(!r||r.synthetic)return {reason:'Otaq satışa uyğun stokda deyil.'};
 if(r.held)return {reason:'Otaq aktiv sifariş üçün rezervdədir.'};
 if(r.active)return netflixRoomBlock(r,actor);
 const assigned=r.delivery_id||r.legacy_assignment_id;
 if(assigned&&!r.period?.expiresOn)return {reason:'Otağın əvvəlki sifarişi və ödənilmiş son tarixi təsdiqlənməyib.'};
 let past=null;
 if(!assigned){
  const released=(await c.query(`select a.id,a.user_id from public.payment_audit_log l
   join mirpanel_community.netflix_room_legacy a on a.id::text=l.entity_id
   join mirpanel_community.netflix_room_assignment_history h on h.id::text=l.metadata->>'historyId' and h.room_id=$1
   where a.room_id=$1 and l.action='order.netflix_legacy_monthly' and l.metadata->>'release'='true'
   and h.id=(select latest.id from mirpanel_community.netflix_room_assignment_history latest where latest.room_id=$1 order by latest.created_at desc,latest.id limit 1)
   and rtrim(l.metadata->>'roomId')=$1::text and $2='review' limit 1`,[id,r.availability])).rows[0];
  if(released){
   const {hasOpenRoomPayment}=await import('./netflix-room-sheet-sync.mjs');
   const locked=(await c.query('select pg_try_advisory_xact_lock(hashtextextended($1,0)) locked',['renew-existing:'+released.user_id+':'+released.id])).rows[0].locked;
   if(!locked||await hasOpenRoomPayment(c,{id,legacy_assignment_id:released.id,user_id:released.user_id},true))return {reason:'Otaq üzrə açıq yeniləmə və ya ödəniş var.'};
   return {room:{...r,requireNewPin:true}};
  }
  ({rows:[past]}=await c.query(`select h.delivery_id,h.ends_on::text,l.user_id
   from mirpanel_community.netflix_room_assignment_history h
   left join mirpanel_community.customer_order_deliveries d on d.id=h.delivery_id
   left join mirpanel_community.community_order_owners l on l.order_id=d.order_id
   where h.room_id=$1 order by h.created_at desc,h.id limit 1`,[id]));
  if(past&&(!past.delivery_id||!past.user_id||!past.ends_on||past.ends_on>=r.today))
   return {reason:'Otağın əvvəlki təyinatı və bitmə tarixi dəqiqləşdirilməlidir.'};
  if(!past&&r.unexpired)return {reason:'Otağın boş və satışa uyğun olduğu təsdiqlənməyib.'};
 }
 const source=assigned?r:{...r,delivery_id:past?.delivery_id,user_id:past?.user_id};
 // Renewal start and checkout must not race an expired-room release. Do not
 // wait for the renewal lock while holding checkout's shared stock lock.
 for(const ref of new Set([source.delivery_id,source.historical_source_id,source.legacy_assignment_id].filter(Boolean))){
  if(!source.user_id||!(await c.query('select pg_try_advisory_xact_lock(hashtextextended($1,0)) locked',
   ['renew-existing:'+source.user_id+':'+ref])).rows[0].locked)return {reason:'Otağın yeniləmə və ya ödəniş qeydi yoxlanılır.'};
 }
 const {hasOpenRoomPayment}=await import('./netflix-room-sheet-sync.mjs');
 const scheduled=(await c.query("select to_regclass('mirpanel_community.scheduled_renewals') present")).rows[0].present;
 if(await hasOpenRoomPayment(c,source,scheduled))return {reason:'Otaq üzrə açıq yeniləmə və ya ödəniş var.'};
 return {room:r};
}
async function upsertDirectRooms(c,security,secret,actor,b){
 const key=digest(secret,['netflix-room-account',b.email.toLowerCase()]);
 const fingerprint=digest(secret,['netflix-direct-stock',b]);
 const action='netflix.direct_stock_saved';
 const {rows:[previous]}=await c.query("select actor_ref,metadata from public.payment_audit_log where action=$1 and entity_id=$2 order by created_at desc limit 1",[action,b.requestId]);
 if(previous){
  if(previous.metadata.fingerprint!==fingerprint||/^(?:team-seller|seller):/.test(actor)&&previous.actor_ref!==actor)throw fail(409,'Bu sorğu fərqli məlumatla artıq istifadə olunub.');
  return {...previous.metadata.result,replayed:true};
 }
 const {rows:[oldRequest]}=await c.query(`select fingerprint from ${G} where id=$1`,[b.requestId]);
 if(oldRequest){
  if(oldRequest.fingerprint!==digest(secret,['netflix-room-batch',{...b,existingAccountGuard:true}]))throw fail(409,'Bu sorğu fərqli məlumatla artıq istifadə olunub.');
  const {rows}=await c.query(`select id from ${U} where group_id=$1 and room_key=any($2::text[])`,[b.requestId,b.rooms.map(r=>r.key)]);
  return {added:b.rooms.length,updated:0,unchanged:0,groupIds:[b.requestId],roomIds:rows.map(r=>r.id),replayed:true};
 }
 const {rows:groups}=await c.query(`select id,account_cipher,created_by from ${G} where account_key=$1 order by created_at,id for update`,[key]);
 const result={added:0,updated:0,unchanged:0,released:0,blocked:[],roomOutcomes:[],groupIds:[],roomIds:[],replayed:false};
 if(!groups.length){
  await insertRoomBatch(c,security,secret,actor,{...b,endsOn:shiftCalendarDays(bakuDate(),30)});
  await renewRegistryFromStock(c,key,actor,b.requestId);
  const {rows}=await c.query(`select id from ${U} where group_id=$1`,[b.requestId]);
  result.added=rows.length;result.groupIds.push(b.requestId);result.roomIds.push(...rows.map(r=>r.id));
  result.roomOutcomes.push(...b.rooms.map(r=>({name:r.name,kind:'new'})));
 }else{
  const stockEnd=shiftCalendarDays(bakuDate(),30);
  const candidates=groups.filter(g=>!g.created_by.startsWith('synthetic:'));
  const {rows:current}=await c.query(`select r.id,r.group_id,r.room_key,r.pin_cipher,
   (not s.synthetic and not s.held and not s.assigned and s.availability='available' and (s.unexpired or r.sale_reservation_id is null)) as sellable
   from ${U} r join mirpanel_community.netflix_room_sale_state s on s.id=r.id
   where r.account_key=$1 and to_jsonb(r)->>'deleted_at' is null for update of r`,[key]);
  const accounts=new Map(candidates.map(g=>{
   const account=JSON.parse(security.decryptSecret(g.account_cipher));
   if(account.id!==g.id)throw Error('ROOM_ACCOUNT_REFERENCE_MISMATCH');
   return [g.id,account];
  }));
  const targetGroups=new Set();
  for(const room of b.rooms){
   const block=detail=>result.blocked.push({roomIndex:b.rooms.indexOf(room),...(typeof detail==='string'?{reason:detail}:detail)});
   const saved=current.find(r=>r.room_key===room.key);
   let released=null;
   if(saved&&!saved.sellable){
    const state=await checkDirectRelease(c,saved.id,actor);
    if(!state.room){block(state);continue;}
    released=state.room;
   }
   const groupId=saved?.group_id??candidates.find(g=>accounts.get(g.id).password===b.password)?.id??(candidates.length===1?candidates[0].id:null);
   if(!groupId||!accounts.has(groupId)){block('Bu e-poçt üçün stok qrupu dəqiqləşdirilməlidir.');continue;}
   const account=accounts.get(groupId);
   if(saved){
    const credentials=JSON.parse(security.decryptSecret(saved.pin_cipher));
    if(credentials.id!==saved.id)throw Error('ROOM_REFERENCE_MISMATCH');
    if(released){
     if(released.requireNewPin&&(credentials.pin===room.pin||account.password===b.password)){block('Bu otaq üçün yeni şifrə və PIN yazın.');continue;}
     if(released.delivery_id||released.legacy_assignment_id)await c.query(`insert into mirpanel_community.netflix_room_assignment_history(id,room_id,delivery_id,actor,ends_on) values($1,$2,$3,$4,$5)`,
      [crypto.randomUUID(),saved.id,released.delivery_id,actor,released.period.expiresOn]);
     await c.query(`update ${U} set delivery_id=null,legacy_assignment_id=null,sale_reservation_id=null,availability='available',stock_ends_on=$2,pin_cipher=$3 where id=$1`,
      [saved.id,stockEnd,security.encryptSecret(JSON.stringify({id:saved.id,pin:room.pin}))]);
     result.released++;
     result.roomOutcomes.push({name:room.name,kind:'released'});
    }else if(credentials.pin===room.pin&&account.password===b.password)result.unchanged++;
    else{
     if(credentials.pin!==room.pin)await c.query(`update ${U} set pin_cipher=$2 where id=$1`,[saved.id,security.encryptSecret(JSON.stringify({id:saved.id,pin:room.pin}))]);
     result.updated++;
    }
    result.roomIds.push(saved.id);
   }else{
    const id=crypto.randomUUID();
    await c.query(`insert into ${U}(id,group_id,account_key,room_name,room_key,pin_cipher,stock_ends_on,availability)
     values($1,$2,$3,$4,$5,$6,$7,'available')`,[id,groupId,key,room.name,room.key,security.encryptSecret(JSON.stringify({id,pin:room.pin})),stockEnd]);
    result.roomIds.push(id);result.added++;
    result.roomOutcomes.push({name:room.name,kind:'new'});
   }
   targetGroups.add(groupId);
  }
  for(const groupId of targetGroups){
   const account=accounts.get(groupId);
   if(account.password!==b.password)await c.query(`update ${G} set account_cipher=$2 where id=$1`,[groupId,security.encryptSecret(JSON.stringify({...account,password:b.password}))]);
   result.groupIds.push(groupId);
  }
  if(result.roomIds.length)await renewRegistryFromStock(c,key,actor,b.requestId);
 }
 await c.query(`insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata)
  values('admin',$1,$2,'netflix_stock_request',$3,$4)`,[actor,action,b.requestId,{fingerprint,result}]);
 return result;
}
export async function saveNetflixRoomCards(pool,security,secret,actor,cards){
 if(!Array.isArray(cards)||!cards.length||cards.length>20)throw fail(400,'1–20 otaq əlavə edin.');
 const requestIds=new Set(),byEmail=new Map();
 const batches=cards.map(card=>{
  const batch=parseRoomBatch({requestId:card?.requestId,email:card?.email,password:card?.password,
   endsOn:card?.endsOn,saleMode:'ready',rooms:[{name:card?.name,pin:card?.pin}]},{undated:card?.endsOn==null});
  if(card.confirmedEmpty===true)batch.rooms[0].confirmedEmpty=true;
  if(requestIds.has(batch.requestId.toLowerCase()))throw fail(400,'Təkrar hesab kartı göndərilib.');
  requestIds.add(batch.requestId.toLowerCase());
  const key=batch.email.toLowerCase(),existing=byEmail.get(key);
  if(existing){
   if(existing.endsOn!==batch.endsOn||existing.password!==batch.password||existing.rooms.some(r=>r.key===batch.rooms[0].key))throw fail(409,'Eyni Netflix hesabı üçün stok tarixi, şifrə və ya otaq qeydləri ziddiyyətlidir.');
   existing.rooms.push(...batch.rooms);return null;
  }
  byEmail.set(key,batch);return batch;
 });
 const c=await pool.connect();
 try{
  await c.query('begin');await c.query('select pg_advisory_xact_lock(714025001)');
  if(!await roomSalesInstalled(c))throw fail(503,'Otaq stoku hazırda yenilənir.');
 const totals={added:0,updated:0,unchanged:0,released:0,blocked:[],roomOutcomes:[],replayed:true},groupIds=new Set(),roomIds=[];
  for(const batch of batches.filter(Boolean)){
   if(batch.endsOn!=='infinity'&&batch.endsOn<=bakuDate())throw fail(400,'Bitmə tarixi Bakı vaxtı ilə bu gündən sonra olmalıdır.');
   // Checkout, delivery and these updates share the same database lock.
   const result=await upsertDirectRooms(c,security,secret,actor,batch);
   for(const key of ['added','updated','unchanged','released'])totals[key]+=result[key]??0;
   totals.roomOutcomes.push(...(result.roomOutcomes||[]));
   totals.blocked.push(...(result.blocked??[]).map(({roomIndex,...block})=>({
    ...block,email:batch.email.toLowerCase(),roomKey:batch.rooms[roomIndex].key,name:batch.rooms[roomIndex].name
   })));
   totals.replayed&&=result.replayed;result.groupIds.forEach(id=>groupIds.add(id));roomIds.push(...result.roomIds);
  }
  const {rows:[summary]}=await c.query(`select count(*)::int total,
   count(*) filter(where s.assigned)::int delivered,count(*) filter(where s.held and not s.assigned)::int reserved,
   count(*) filter(where v.id is not null)::int sellable,
   count(*) filter(where not s.assigned and not s.held and v.id is null)::int review
   from mirpanel_community.netflix_room_sale_state s left join mirpanel_community.netflix_room_sellable v on v.id=s.id
   where s.id=any($1::uuid[])`,[roomIds]);
  await c.query('commit');return {...totals,netflixBatch:{groupIds:[...groupIds],roomIds,...summary}};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}
export async function deleteNetflixRoom(pool,actor,id){
 if(!roomId(id))throw fail(400,'Otaq sorğusu düzgün deyil.');
 const c=await pool.connect();
 try{
  await c.query('begin');await c.query('select pg_advisory_xact_lock(714025001)');
  const {rows:[room]}=await c.query(`select r.id,r.group_id,r.delivery_id,r.legacy_assignment_id,r.deleted_at,s.held
   from ${U} r left join mirpanel_community.netflix_room_sale_state s on s.id=r.id
   where r.id=$1 for update of r`,[id]);
  if(!room)throw fail(404,'Otaq tapılmadı.');
  if(room.deleted_at){await c.query('commit');return {deleted:true};}
  if(room.delivery_id||room.legacy_assignment_id)throw fail(409,'Müştəriyə təhvil verilmiş otağı silmək olmaz.');
  if(room.held!==false)throw fail(409,'Aktiv rezervdə olan otağı silmək olmaz.');
  await c.query(`update ${U} set deleted_at=clock_timestamp(),sale_reservation_id=null where id=$1`,[id]);
  await c.query(`insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata)
   values('admin',$1,'netflix.room_deleted','netflix_room',$2,$3)`,[actor,id,{accountId:room.group_id}]);
  await c.query('commit');return {deleted:true};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}

// Only the exact account, room and PIN from an ordinary delivery can claim stock.
export async function bindNetflixRoom(c,security,secret,deliveryId,{email,password,roomName,roomCode},capabilities){
 if(!secret||!email||!roomName||!roomCode)return;
 const installed=capabilities?.installed??(await c.query("select to_regclass('mirpanel_community.netflix_room_units') as present")).rows[0].present;
 if(!installed)return;
 const sales=capabilities?.sales??await roomSalesInstalled(c);
 const accountKey=digest(secret,['netflix-room-account',email.trim().toLowerCase()]);
 const {rows:[room]}=await c.query(`select r.id,r.pin_cipher,r.delivery_id,to_jsonb(r)->>'legacy_assignment_id' legacy_assignment_id,coalesce(to_jsonb(r)->>'availability','available') availability,g.id group_id,g.account_cipher,
   (${sales?'coalesce(s.held,false)':'false'} or coalesce((to_jsonb(r)->'replacement_hold'->>'expiresAt')::timestamptz>statement_timestamp(),false)) as held,
   coalesce((to_jsonb(r)->>'stock_ends_on')::date,g.ends_on)<=public.payment_baku_date() as expired
   from ${U} r join ${G} g on g.id=r.group_id ${sales?'left join mirpanel_community.netflix_room_sale_state s on s.id=r.id':''}
   where r.account_key=$1 and r.room_key=$2 and to_jsonb(r)->>'deleted_at' is null for update of r`,
  [accountKey,roomName.trim().normalize('NFC').toLowerCase()]);
 if(!room)return;
 const pin=JSON.parse(security.decryptSecret(room.pin_cipher));
 const account=JSON.parse(security.decryptSecret(room.account_cipher));
 if(pin.id!==room.id||account.id!==room.group_id||pin.pin!==roomCode||(password&&password!==account.password))
  throw fail(409,'Təhvil məlumatları stokdakı otağa uyğun gəlmir.');
 if(room.availability==='review')throw fail(409,'Otağın stok vəziyyəti yoxlanmalıdır.');
 if(room.held)
  throw fail(409,'Otaq aktiv sifariş üçün rezerv edilib.');
 if(room.delivery_id||room.legacy_assignment_id)throw fail(409,'Bu stok otağı artıq təhvil verilib.');
 if(room.expired)throw fail(409,'Bu stok otağının müddəti bitib.');
 await c.query(`update ${U} set delivery_id=$2 where id=$1`,[room.id,deliveryId]);await bindRoomExpiry(c,deliveryId);
}
