import {createHmac} from 'node:crypto';
import {bakuDate,safeCalendarDate} from '../payment-order-lifecycle.mjs';
import {roomPaidPeriod} from './netflix-room-paid-period.mjs';
import {roomIdentityMatches,roomSheetClient} from './netflix-room-sheet-client.mjs';
import {roomDateCell} from './netflix-room-sheet-style.mjs';

const schema='mirpanel_community.';
const normalize=value=>String(value??'').trim().normalize('NFC').toLowerCase();
const validEmail=value=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const fail=(status,message)=>Object.assign(Error(message),{status});
const months='yanvar fevral mart aprel may iyun iyul avqust sentyabr oktyabr noyabr dekabr'.split(' ');
export function netflixSheetStockDate(value,today=bakuDate()){
 const serial=roomDateCell(value)?.userEnteredValue.numberValue;
 if(serial!=null)return new Date(Date.UTC(1899,11,30)+serial*86400000).toISOString().slice(0,10);
 const match=String(value??'').trim().toLocaleLowerCase('az').match(/^(\d{1,2})\s+(\p{L}+)(?:\s+(\d{4}))?$/u);
 if(!match)return null;
 const [,day,month,year]=match,index=months.indexOf(month);
 if(index<0)return null;
 const at=y=>safeCalendarDate(y+'-'+String(index+1).padStart(2,'0')+'-'+day.padStart(2,'0'));
 if(year)return at(year)||null;
 // A yearless, recently expired date must not silently become next year's
 // sellable stock. Use the nearest occurrence around the Baku calendar date.
 const base=Number(today.slice(0,4)),anchor=Date.parse(today);
 const candidates=[base-1,base,base+1].map(at).filter(Boolean)
  .sort((a,b)=>Math.abs(Date.parse(a)-anchor)-Math.abs(Date.parse(b)-anchor)||a.localeCompare(b));
 return candidates[0]??null;
}
let reader,cached,pending;

export async function restockSheetRows({fresh=false}={}){
 const target=process.env.NETFLIX_ROOM_SHEET_ID;
 if(!target)return [];
 if(!fresh&&cached?.until>Date.now())return cached.rows;
 if(!pending){
  pending=Promise.resolve().then(()=>{
   reader??=roomSheetClient(target,JSON.parse(process.env.NETFLIX_ROOM_SHEET_SERVICE_ACCOUNT||'{}'),process.env.NETFLIX_ROOM_SHEET_OWNER_EMAIL);
   return reader.restockRows();
  }).then(rows=>{cached={rows,until:Date.now()+30_000};return rows;}).catch(error=>{
   const reason=error.name==='TimeoutError'||error.name==='AbortError'?'Google Sheets vaxtında cavab vermədi':
    ['ROOM_SHEET_ACCESS','ROOM_SHEET_CONFIG'].includes(error.message)||['permission','auth'].includes(error.sheetReason)?'Stok cədvəlinin giriş ayarları təsdiqlənmədi':
    ['ROOM_SHEET_HEADERS','ROOM_SHEET_DESTINATION'].includes(error.message)||error.sheetReason==='destination'?'Stok cədvəli və ya sütunları uyğun deyil':
    error.sheetReason==='quota'?'Google Sheets sorğu həddi dolub':'Netflix stok cədvəli yoxlanılmadı';
   throw fail(503,reason+'. Hesabı yenidən yoxlayın.');
  }).finally(()=>{pending=null;});
 }
 return pending;
}

export function sheetRooms(rows,email,today=bakuDate()){
 const matches=rows.filter(row=>normalize(row[2])===email);
 if(matches.length&&matches.length!==5)throw fail(409,'Cədvəldə bu hesabın beş otağı bir qrup kimi müəyyən edilmədi.');
 const rooms=matches.map((row,i)=>{
  const raw=String(row[1]??'').trim();
  const fields=raw.match(/^(.*?)(?:\s*[·•|:–—-]\s*|\s+)(\d{4})$/u);
  const customer=String(row[0]??'').trim();
  const name=(fields?.[1]??raw.replace(/\s*[·•|:–—-]\s*.*$/u,'')).trim();
  const issue=!name||name.length>50||/[\x00-\x1f\x7f]/.test(name)?'Otaq adı tapılmadı.':
   !fields?'PIN 4 rəqəm olmalıdır.':customer&&!/^\d{1,12}$/.test(customer)?'Müştəri ID-si dəqiqləşdirilməlidir.':null;
  const status=String(row[5]??'').trim(),blank=(!customer||customer==='0')&&(!status||/^(?:✕\s*)?Satılmayıb$/iu.test(status));
  return {number:Number(/^(?:(?:otaq|profil)\s+)?([1-5])$/iu.exec(name)?.[1])||i+1,row:[customer,fields?name+' · '+fields[2]:raw,row[2]],memberNumber:/^[1-9]\d{0,11}$/.test(customer)?customer:null,
   name:name.length<=50?name:'',pin:fields?.[2]??'',issue,blank,stockEnd:netflixSheetStockDate(row[4],today),stockDateCell:row[4]??'',
   sheetPassword:typeof row[3]==='string'&&row[3].trim()&&row[3].length<=512&&!/[\r\n\0]/.test(row[3])?row[3]:null,roomId:row[6],groupId:row[7]};
 });
 for(const room of rooms)if(room.name&&rooms.some(other=>other!==room&&normalize(other.name)===normalize(room.name)))room.issue='Cədvəldə eyni adlı otaq təkrarlanır.';
 return rooms;
}

function stableId(secret,...value){
 const hex=createHmac('sha256',secret).update(JSON.stringify(value)).digest('hex');
 return [hex.slice(0,8),hex.slice(8,12),'4'+hex.slice(13,16),'8'+hex.slice(17,20),hex.slice(20,32)].join('-');
}

export const historicalRoomId=(secret,email,name)=>stableId(secret,'netflix-sheet-room',email,normalize(name));
const readCipher=(security,cipher)=>{try{return JSON.parse(security.decryptSecret(cipher));}catch{return null;}};
function savedIdentity(value){
 const pick=pattern=>{
  const hits=String(value?.message??'').split(/\r?\n/).flatMap(line=>{
   const matched=line.trim().match(pattern);return matched?[matched[1].trim()]:[];
  });
  return new Set(hits).size===1?hits[0]:'';
 };
 return {email:value?.email||pick(/^(?:netflix\s+)?(?:e[- ]?poçt|e[- ]?mail|gmail)\s*[:：=]\s*([^\s]+)$/iu),
  roomName:value?.roomName||value?.name||pick(/^(?:(?:otağın|otaq|profil)\s+ad[ıi]|otaq|profil)\s*[:：=]\s*(.+)$/iu),
  roomCode:value?.roomCode||value?.code_4||pick(/^(?:otaq\s+(?:kodu|pin)|pin)\s*[:：=]\s*(\d{4})$/iu)};
}

export async function historicalRestock(c,security,secret,email,key,rows,{lock=true}={}){
 const sheet=sheetRooms(rows,email);
 if(!sheet.length)return null;
 const accountId=stableId(secret,'netflix-sheet-account',email);
 const members=sheet.map(r=>r.memberNumber).filter(Boolean);
 // Match the owner's saved delivery. Sheets contributes a candidate and a display
 // position. It contributes neither payment confirmation nor an expiry date.
 const {rows:deliveries}=members.length?await c.query(`select d.id delivery_id,d.message_cipher,d.order_id,d.line_index,d.delivered_at,
  o.order_code::text,o.checkout_snapshot,o.product_id,o.duration_months,o.plan_name,n.member_number::text,u.user_id,
  case when coalesce(o.quantity,1)=1 and (jsonb_typeof(o.checkout_snapshot->'items') is distinct from 'array' or jsonb_array_length(o.checkout_snapshot->'items')=1)
   then o.service_expires_on::text end saved_paid_until,
  person.name customer_name,true purchase_paid,
  exists(select 1 from ${schema}netflix_room_units r where r.delivery_id=d.id) already_linked,
  exists(select 1 from ${schema}netflix_room_assignment_history h where h.delivery_id=d.id) previously_released,
  coalesce((select jsonb_agg(ro.checkout_snapshot->'items'->v.line_index->>'detailsCipher')
    from ${schema}subscription_renewals v join public.payment_orders ro on ro.id=v.order_id
    join ${schema}community_order_owners rw on rw.order_id=ro.id and rw.user_id=v.user_id
    where v.source_id=d.id and v.user_id=u.user_id and ro.payment_confirmed and to_jsonb(ro)->>'fulfillment_cancellation' is null
    and ro.status not in ('cancelled','rejected','expired','refunded','returned')
    and ro.checkout_snapshot->'items'->v.line_index->>'productId'='netflix'
    and ro.checkout_snapshot->'items'->v.line_index->>'renewalKind'='existing'
    and ro.checkout_snapshot->'items'->v.line_index->>'renewalSourceId'=d.id::text
    and ro.checkout_snapshot->'items'->v.line_index->>'renewalOrderCode'=o.order_code::text),'[]'::jsonb) matching_renewals,
  (select max(v.expires_on)::text from ${schema}subscription_renewals v join public.payment_orders ro on ro.id=v.order_id
    join ${schema}community_order_owners rw on rw.order_id=ro.id and rw.user_id=v.user_id
    where v.source_id=d.id and v.user_id=u.user_id and ro.payment_confirmed and to_jsonb(ro)->>'fulfillment_cancellation' is null
    and ro.status not in ('cancelled','rejected','expired','refunded','returned')) renewed_until
  from ${schema}community_member_numbers n join ${schema}community_order_owners u on u.user_id=n.user_id
  join ${schema}"user" person on person.id=u.user_id join public.payment_orders o on o.id=u.order_id
  join ${schema}customer_order_deliveries d on d.order_id=o.id and d.quantity=1
  where n.member_number::text=any($1::text[]) and (o.payment_confirmed or o.status in ('approved','completed'))
  and o.status not in ('cancelled','rejected','expired','refunded','returned') and to_jsonb(o)->>'fulfillment_cancellation' is null
  and coalesce(o.checkout_snapshot->'items'->d.line_index->>'productId',o.product_id)='netflix'
  order by d.id ${lock?'for share of o,d':''}`,[members]):{rows:[]};
 const credentials=deliveries.flatMap(d=>{
  let saved;
  try{saved=JSON.parse(security.decryptSecret(d.message_cipher));}catch{return [];}
  const identity=savedIdentity(saved);
  if(saved.id!==d.delivery_id||saved.order!==d.order_id||saved.line!==d.line_index||normalize(identity.email)!==email||!validEmail(email))
   return [];
  const renewedRooms=d.matching_renewals.flatMap(cipher=>{
   if(!cipher)return [];
   try{
    const next=JSON.parse(security.decryptSecret(cipher));
    return [{email,roomName:next.roomName,roomCode:next.roomCode}];
   }catch{return [];}
  });
  return [{...d,saved:{...saved,...identity},renewedRooms}];
 });
 // Older subscriptions use the completed original order ID itself as their
 // source when there is no separate delivery. Require the persisted owner,
 // source, order number, expiry and exact room identity, not a recent purchase.
 const legacy=members.length?(await c.query(`select old.id source_order_id,old.order_code::text,old.checkout_snapshot,
   v.base_expires_on::text paid_until,n.member_number::text,n.user_id,person.name customer_name,
   line.item->>'detailsCipher' renewal_cipher,renewal.id renewal_id,renewal.order_code::text renewal_code
  from ${schema}community_member_numbers n
  join ${schema}"user" person on person.id=n.user_id
  join ${schema}subscription_renewals v on v.user_id=n.user_id
  join public.payment_orders old on old.id=v.source_id
  join ${schema}community_order_owners ow on ow.user_id=n.user_id and ow.order_id=old.id
  join public.payment_orders renewal on renewal.id=v.order_id
  join ${schema}community_order_owners rw on rw.user_id=n.user_id and rw.order_id=renewal.id
  cross join lateral (select renewal.checkout_snapshot->'items'->v.line_index item) line
  where n.member_number::text=any($1::text[]) and (old.status='completed' or
   old.status='approved' and old.completed_at is not null and old.checkout_snapshot->'epointPayment' is null)
   and old.service_expires_on=v.base_expires_on and coalesce(old.quantity,1)=1
   and to_jsonb(old)->>'fulfillment_cancellation' is null
   and coalesce(old.checkout_snapshot->'items'->0->>'productId',old.product_id)='netflix'
   and (jsonb_typeof(old.checkout_snapshot->'items') is distinct from 'array' or jsonb_array_length(old.checkout_snapshot->'items')=1)
   and not exists(select 1 from ${schema}customer_order_deliveries d where d.order_id=old.id)
   and v.expires_on is null and renewal.payment_confirmed and renewal.status not in ('cancelled','canceled','rejected','expired','refunded','returned','failed')
   and to_jsonb(renewal)->>'fulfillment_cancellation' is null
   and line.item->>'productId'='netflix' and line.item->>'renewalKind'='existing'
   and line.item->>'renewalSourceId'=old.id::text and line.item->>'renewalOrderCode'=old.order_code::text
   and coalesce(line.item->>'renewalSourceLine','1')='1' and coalesce(line.item->>'renewalSourceUnit','1')='1'
  order by old.id,renewal.id ${lock?'for share of old':''}`,[members])).rows:[];
 const today=bakuDate();
 const states=sheet.map(row=>{
  const matches=row.issue?[]:credentials.filter(d=>d.member_number===row.memberNumber&&[d.saved,...d.renewedRooms].some(identity=>roomIdentityMatches(row.row,identity)));
  const prior=matches.length||row.issue||!row.memberNumber?[]:legacy.filter(candidate=>{
   if(candidate.member_number!==row.memberNumber)return false;
   const past=candidate.checkout_snapshot?.items?.[0]??candidate.checkout_snapshot;
   const original=savedIdentity(readCipher(security,past?.detailsCipher));
   if(original.email&&normalize(original.email)!==email)return false;
   if(original.email&&original.roomName&&original.roomCode&&!roomIdentityMatches(row.row,original))return false;
   const renewal=savedIdentity(readCipher(security,candidate.renewal_cipher));
   const identity={email,roomName:renewal.roomName,roomCode:renewal.roomCode};
   if(!roomIdentityMatches(row.row,identity))return false;
   return (original.email&&roomIdentityMatches(row.row,original))||
    rows.filter(raw=>String(raw[0]??'').trim()===row.memberNumber&&roomIdentityMatches(raw,{...identity,email:raw[2]})).length===1;
  });
  const found=matches.length===1?matches[0]:prior.length===1?prior[0]:null;
  const savedEnd=found?.paid_until||found?.saved_paid_until;
  const period=found&&(/^\d{4}-\d{2}-\d{2}$/.test(savedEnd||'')?{expiresOn:savedEnd}:roomPaidPeriod(found));
  if(period&&found.renewed_until>period.expiresOn)period.expiresOn=found.renewed_until;
  const reason=row.issue||(row.blank&&(row.roomId||row.groupId)?'Cədvəldəki stok identifikatoru sistemdəki hesaba uyğun gəlmir.':
   row.blank?null:matches.length>1||prior.length>1?'Otaq və müştəriyə bir neçə əvvəlki sifariş və ya yeniləmə uyğundur.':
   !found?'Bu otaq üçün sifariş, müştəri və otaq əlaqəsi təsdiqlənmədi.':
   found?.already_linked||found?.previously_released?'Əvvəlki təhvil artıq başqa stok əməliyyatına bağlıdır.':
   found&&!period?'Əvvəlki ödənilmiş müddət təsdiqlənmədi.':null);
  return {...found,id:historicalRoomId(secret,email,row.issue?'#review:'+row.number:row.blank?'#slot:'+row.number:row.name),group_id:accountId,
   account_key:key,room_name:row.name,room_key:normalize(row.name),sheetPin:row.pin,sheetNumber:row.number,
   member_number:row.memberNumber,today,period,active:!!period&&today<=period.expiresOn,
   blockedHistory:reason,roomIssue:row.issue,availability:'review',sheetBlank:row.blank,stock_end:row.stockEnd};
 });
 const source=r=>r.delivery_id||r.source_order_id;
 const repeated=new Set(states.filter((r,i)=>source(r)&&states.some((other,j)=>i!==j&&source(r)===source(other))).map(source));
 for(const room of states)if(repeated.has(source(room)))room.blockedHistory='Eyni sifariş bir neçə otağa uyğun gəlir.';
 return {accountId,states,sheet};
}
