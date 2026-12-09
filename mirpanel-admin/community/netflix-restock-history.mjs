import {createHmac} from 'node:crypto';
import {bakuDate} from '../payment-order-lifecycle.mjs';
import {roomPaidPeriod} from './netflix-room-paid-period.mjs';
import {roomIdentityMatches,roomSheetClient} from './netflix-room-sheet-client.mjs';

const schema='mirpanel_community.';
const normalize=value=>String(value??'').trim().normalize('NFC').toLowerCase();
const validEmail=value=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const fail=(status,message)=>Object.assign(Error(message),{status});
let reader,cached,pending;

export async function restockSheetRows({fresh=false}={}){
 const target=process.env.NETFLIX_ROOM_SHEET_ID;
 if(!target)return [];
 if(!fresh&&cached?.until>Date.now())return cached.rows;
 if(!pending){
  pending=Promise.resolve().then(()=>{
   reader??=roomSheetClient(target,JSON.parse(process.env.NETFLIX_ROOM_SHEET_SERVICE_ACCOUNT||'{}'),process.env.NETFLIX_ROOM_SHEET_OWNER_EMAIL);
   return reader.restockRows();
  }).then(rows=>{cached={rows,until:Date.now()+30_000};return rows;}).catch(()=>{
   throw fail(503,'Netflix stok cədvəli yoxlanılmadı. Hesabı yenidən yoxlayın.');
  }).finally(()=>{pending=null;});
 }
 return pending;
}

export function inspectSheetRooms(rows,email){
 const matches=rows.filter(row=>normalize(row[2])===email);
 const issues=[];
 if(matches.length&&matches.length!==5)issues.push('Cədvəldə bu hesabın beş otağı bir qrup kimi müəyyən edilmədi.');
 const rooms=matches.map((row,i)=>{
  const raw=String(row[1]??'').trim();
  const fields=raw.match(/^(.*?)\s*[·•|:–—-]\s*([^·•|:–—-]*)$/u);
  const customer=String(row[0]??'').trim();
  const name=(fields?.[1]??raw).trim(),pin=fields?.[2]?.trim()??'';
  const validName=name.length>0&&name.length<=400&&!/[\x00-\x1f\x7f]/.test(name);
  const validPin=/^\d{4}$/.test(pin);
  const prefix='Otaq sətri '+(i+1)+' · ';
  if(!validName)issues.push(prefix+'Otaq adı tapılmadı.');
  if(!validPin)issues.push(prefix+'PIN 4 rəqəm olmalıdır.');
  if(!/^\d{1,12}$/.test(customer))issues.push(prefix+'Mövcud müştəri–otaq əlaqəsi təsdiqlənmədi.');
  return {number:i+1,row:[customer,row[1],row[2]],memberNumber:customer==='0'?null:customer,name:validName?name:'',pin:validPin?pin:''};
 });
 if(new Set(rooms.map(room=>normalize(room.name))).size!==rooms.length)
  issues.push('Cədvəldə eyni adlı otaq təkrarlanır.');
 return {rooms,issues};
}

export function sheetRooms(rows,email){
 const {rooms,issues}=inspectSheetRooms(rows,email);
 if(issues.length)throw fail(409,issues.join(' '));
 return rooms;
}

function stableId(secret,...value){
 const hex=createHmac('sha256',secret).update(JSON.stringify(value)).digest('hex');
 return [hex.slice(0,8),hex.slice(8,12),'4'+hex.slice(13,16),'8'+hex.slice(17,20),hex.slice(20,32)].join('-');
}

export const historicalRoomId=(secret,email,name)=>stableId(secret,'netflix-sheet-room',email,normalize(name));

export async function historicalRestock(c,security,secret,email,key,rows){
 const sheet=sheetRooms(rows,email);
 if(!sheet.length)return null;
 const accountId=stableId(secret,'netflix-sheet-account',email);
 const members=sheet.map(r=>r.memberNumber).filter(Boolean);
 // Match the owner's saved delivery. Sheets contributes a candidate and a display
 // position. It contributes neither payment confirmation nor an expiry date.
 const {rows:deliveries}=await c.query(`select d.id delivery_id,d.message_cipher,d.order_id,d.line_index,d.delivered_at,
  o.order_code::text,o.checkout_snapshot,o.product_id,o.duration_months,o.plan_name,n.member_number::text,u.user_id,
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
  order by d.id for share of o,d`,[members]);
 const credentials=deliveries.flatMap(d=>{
  let saved;
  try{saved=JSON.parse(security.decryptSecret(d.message_cipher));}catch{return [];}
  if(saved.id!==d.delivery_id||saved.order!==d.order_id||saved.line!==d.line_index||normalize(saved.email)!==email||!validEmail(email))
   return [];
  const renewedRooms=d.matching_renewals.flatMap(cipher=>{
   if(!cipher)return [];
   try{
    const next=JSON.parse(security.decryptSecret(cipher));
    return [{email,roomName:next.roomName,roomCode:next.roomCode}];
   }catch{return [];}
  });
  return [{...d,saved,renewedRooms}];
 });
 const today=bakuDate();
 const states=sheet.map(row=>{
  const matches=credentials.filter(d=>d.member_number===row.memberNumber&&[d.saved,...d.renewedRooms].some(identity=>roomIdentityMatches(row.row,identity)));
  const found=matches.length===1?matches[0]:null;
  const period=found&&roomPaidPeriod(found);
  if(period&&found.renewed_until>period.expiresOn)period.expiresOn=found.renewed_until;
  const reason=matches.length>1?'Otaq və müştəriyə bir neçə təhvil qeydi uyğundur.':
   !found?'Hesab, otaq və müştəri üzrə saxlanmış təhvil tapılmadı.':
   found?.already_linked||found?.previously_released?'Əvvəlki təhvil artıq başqa stok əməliyyatına bağlıdır.':
   found&&!period?'Əvvəlki ödənilmiş müddət təsdiqlənmədi.':null;
  return {...found,id:historicalRoomId(secret,email,row.name),group_id:accountId,
   account_key:key,room_name:row.name,room_key:normalize(row.name),sheetPin:row.pin,sheetNumber:row.number,
   member_number:row.memberNumber,today,period,active:!!period&&today<=period.expiresOn,
   blockedHistory:reason,availability:'review'};
 });
 const repeated=new Set(states.filter((r,i)=>r.delivery_id&&states.some((other,j)=>i!==j&&r.delivery_id===other.delivery_id)).map(r=>r.delivery_id));
 for(const room of states)if(repeated.has(room.delivery_id))room.blockedHistory='Eyni təhvil bir neçə otağa uyğun gəlir.';
 return {accountId,states};
}
