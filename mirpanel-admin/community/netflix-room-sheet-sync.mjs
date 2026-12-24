import {renewedRoomStatus,soldRoomStatus} from './netflix-room-sheet-style.mjs';
import {sheetReason,retryableSheetReason} from './netflix-sheet-errors.mjs';
import {safeCalendarDate} from '../payment-order-lifecycle.mjs';
import {roomPaidPeriod,shortRoomDate} from './netflix-room-paid-period.mjs';
import {createHash} from 'node:crypto';
import {sheetTransaction,withSheetLease} from './netflix-sheet-lease.mjs';
import {legacyInstalled} from './netflix-room-legacy.mjs';
import {roomSalesInstalled} from './netflix-room-sale.mjs';
import {roomStates} from './netflix-room-state.mjs';

import {paidRoomRenewalExists} from './netflix-renewal-sheet.mjs';

const sync='mirpanel_community.netflix_room_sheet_sync';
// These concern the whole spreadsheet or the connection, so no other room can be written either.
const sheetWide=new Set(['headers','access','extraAccess','ownerAccess','writerAccess','permission','auth','config','destination','quota','timeout','connection']);
const LOG_EVERY_MS=86400000;
// Old checkouts can outlive a missing subscription_renewals row. Match saved
// identifiers, not customer/product similarity or the Sheet's sold marker.
export async function hasOpenRoomPayment(c,room,hasScheduled){
 const sources=[...new Set([room.delivery_id,room.historical_source_id,room.legacy_assignment_id,
  ...(room.source_order_id?[room.source_order_id]:[])].filter(Boolean))];
 const terminal="('cancelled','canceled','rejected','failed','expired','refunded','returned')";
 return (await c.query(`select 1 from mirpanel_community.subscription_renewals v
   left join public.payment_orders o on o.id=v.order_id
   left join mirpanel_community.shop_checkouts g on g.id=v.checkout_id
   where v.source_id=any($1::uuid[]) and v.expires_on is null and
    (o.id is not null and o.status not in ${terminal} or o.id is null and
      (v.order_id is not null or g.state='submitted' or g.state='reserved' and g.expires_at>clock_timestamp()))
   union all
   select 1 from mirpanel_community.shop_lines l join mirpanel_community.shop_checkouts g on g.id=l.checkout_id
   left join public.payment_reservations p on p.id=l.reservation_id
   left join public.payment_orders o on o.id=g.order_id
   where (l.snapshot->'renewal'->>'id'=any($1::text[]) or l.snapshot->'renewal'->>'roomId'=$2::text
    or l.snapshot->>'previousSubscriptionId'=any($1::text[]))
    and (g.state='reserved' and (p.status='reviewing' or coalesce(p.expires_at,g.expires_at)>clock_timestamp())
     or g.state='submitted' and (o.id is null or not coalesce(o.payment_confirmed,false) and o.status not in ${terminal}))
   union all
   select 1 from public.payment_orders o
   cross join lateral jsonb_array_elements(case when jsonb_typeof(o.checkout_snapshot->'items')='array'
    then o.checkout_snapshot->'items' else jsonb_build_array(o.checkout_snapshot) end) with ordinality line(item,pos)
   where (line.item->>'renewalSourceId'=any($1::text[]) or (line.item->>'previousSubscriptionId'=any($1::text[])
     and not coalesce(o.payment_confirmed,false) and o.status not in ('approved','completed'))
    or line.item->>'renewalRoomId'=$2::text or o.checkout_snapshot->'recoveredRenewal'->>'sourceId'=any($1::text[]))
   and o.status not in ${terminal}
   and not exists(select 1 from mirpanel_community.subscription_renewals v
    join mirpanel_community.customer_order_deliveries d on d.order_id=v.order_id and d.line_index=v.line_index
    join mirpanel_community.community_order_owners ow on ow.order_id=v.order_id and ow.user_id=v.user_id
    where v.order_id=o.id and v.line_index=line.pos-1 and v.source_id=any($1::uuid[])
     and v.user_id=$3 and o.payment_confirmed and v.expires_on is not null and v.expires_on<public.payment_baku_date())
   ${hasScheduled?"union all select 1 from mirpanel_community.scheduled_renewals where source_id=any($1::uuid[]) and state not in ('cancelled','delivered')":''}
   limit 1`,[sources,room.id,room.user_id])).rowCount>0;
}
// Remove only verified expired assignments. The room stays in review until
// an administrator closes the old Netflix access and releases it for sale.
export async function detachExpiredNetflixRooms(pool){
 if(!await roomSalesInstalled(pool))return 0;
 const hasScheduled=(await pool.query("select to_regclass('mirpanel_community.scheduled_renewals') present")).rows[0].present;
 const candidates=(await pool.query(`select r.id,r.delivery_id from mirpanel_community.netflix_room_units r
    join mirpanel_community.customer_order_deliveries d on d.id=r.delivery_id
    where to_jsonb(r)->>'deleted_at' is null and d.delivered_at<clock_timestamp()-interval '25 days'
     and not exists(select 1 from public.payment_orders o where o.id=d.order_id
      and (o.status in ('cancelled','canceled','rejected','failed','expired','refunded','returned')
       or to_jsonb(o)->>'fulfillment_cancellation' is not null
       or o.service_expires_on>=public.payment_baku_date()))
    order by d.delivered_at,r.id`)).rows;
 let changed=0;
 for(const {id,delivery_id} of candidates){
  const c=await pool.connect();
  try{
   await c.query('begin');
   if(!(await c.query('select pg_try_advisory_xact_lock(714025001) locked')).rows[0].locked){await c.query('rollback');break;}
   const [room]=await roomStates(c,{roomId:id,lock:true});
   if(!room?.period?.expiresOn||room.active||room.held||room.synthetic||room.legacy_assignment_id||!room.user_id||!room.member_number||room.delivery_id!==delivery_id||
    (await c.query(`select 1 from public.payment_orders o join mirpanel_community.customer_order_deliveries d on d.order_id=o.id where d.id=$1 and
     (o.status in ('cancelled','canceled','rejected','expired','refunded','returned','failed')
      or to_jsonb(o)->>'fulfillment_cancellation' is not null or o.service_expires_on>=public.payment_baku_date())`,[delivery_id])).rowCount){await c.query('rollback');continue;}
   // Checkout takes this same lock before validating and using a renewal
   // source. If it is in progress, leave the room untouched until the next run.
   const sources=new Set([room.delivery_id,room.historical_source_id].filter(Boolean));
   let locked=true;
   for(const source of sources){
    if(!(await c.query('select pg_try_advisory_xact_lock(hashtextextended($1,0)) locked',
      ['renew-existing:'+room.user_id+':'+source])).rows[0].locked){locked=false;break;}
   }
   if(!locked||await hasOpenRoomPayment(c,room,hasScheduled)){await c.query('rollback');continue;}
   await c.query(`insert into mirpanel_community.netflix_room_assignment_history(id,room_id,delivery_id,actor,ends_on)
    values(gen_random_uuid(),$1,$2,'system:expired-netflix',$3)`,[id,room.delivery_id,room.period.expiresOn]);
   await c.query(`update mirpanel_community.netflix_room_units set delivery_id=null,sale_reservation_id=null,availability='review' where id=$1`,[id]);
   await c.query('commit');
   if(++changed>=15)break;
  }catch(error){await c.query('rollback');throw error;}finally{c.release();}
 }
 return changed;
}
export function roomSheetState(room){
 const historicalEnd=safeCalendarDate(room.historical_paid_until);
 const renewed=!!historicalEnd||!!room.restock_previous_cipher||(room.renewals||[]).some(event=>event.confirmed&&event.orderId);
 const linked=!!room.legacy_assignment_id||!!room.legacy_paid_until;
 const delivered=!!room.delivery_id&&room.purchase_paid===true;
 const end=safeCalendarDate(room.stock_end)||safeCalendarDate(room.group_end)||null;
 let status=linked||delivered?(renewed?renewedRoomStatus:soldRoomStatus):
  room.synthetic?'Sınaq — satışdan kənar':room.held?'Rezerv edilib':
  !room.delivery_id&&(room.sale_managed?room.sellable:room.availability==='available')?'✕ Satılmayıb':'Yoxlama tələb olunur';
 if(room.release_id&&!linked&&!delivered&&room.availability==='review')status='';
 const period=linked||historicalEnd?{expiresOn:historicalEnd||safeCalendarDate(room.legacy_paid_until)}:delivered?roomPaidPeriod(room):null;
 if(period?.expiresOn)status+='\nÖdənilmiş müddətin sonu: '+shortRoomDate(period.expiresOn,{year:true});
 if(!end)status+='\nHesabın bitmə tarixi yoxlanılır';
 return [linked||delivered?room.member_number??'':'',end,status];
}

export async function syncRoomSheetBatch(pool,security,target,client,cursor=null,{leased=false}={}){
 if(leased)return withSheetLease(pool,cursor,renew=>syncBatch(pool,security,target,client,cursor,renew));
 return syncBatch(pool,security,target,client,cursor);
}
async function syncBatch(pool,security,target,client,cursor,renew){
 // Permissions, metadata, headers and the first grid read do not need a DB
 // connection. Changes still require the original advisory and room locks.
 let preview,previewError;
 if(client.previewRooms&&(await pool.query(`select 1 from mirpanel_community.netflix_room_units r
  left join ${sync} s on s.room_id=r.id
  where to_jsonb(r)->>'deleted_at' is null and (s.target is distinct from $1 or s.retry_at<=clock_timestamp())
  limit 1`,[target])).rowCount){
  try{preview=await client.previewRooms();}catch(error){previewError=error;}
 }
 const c=sheetTransaction(pool,renew);
 try{
  await c.start();
  const locked=(await c.query('select pg_try_advisory_xact_lock(926110213) locked')).rows[0].locked;
  if(!locked){await c.rollback();return cursor;}
  const legacy=await legacyInstalled(c);
  const managed=await roomSalesInstalled(c);
  const history=!!(await c.query("select to_regclass('mirpanel_community.netflix_room_assignment_history') installed")).rows[0].installed;
  const {rows}=await c.query(`select r.*,r.stock_ends_on::text stock_end,g.account_cipher,g.ends_on::text group_end,
    ${legacy?'coalesce(a.user_id,l.user_id)':'l.user_id'} user_id,(o.status not in ('cancelled','canceled','rejected','expired','refunded','returned','failed') and to_jsonb(o)->>'fulfillment_cancellation' is null and (o.payment_confirmed or o.status in ('approved','completed'))) purchase_paid,
    ${legacy?'a.paid_until::text legacy_paid_until,':''}
    ${managed?'true sale_managed,rs.synthetic,rs.held,rs.unexpired,(sv.id is not null) sellable,':''}
    n.member_number::text,d.line_index,d.delivered_at,d.quantity delivery_quantity,o.product_id,o.checkout_snapshot,o.duration_months,o.plan_name,
    o.quantity order_quantity,o.service_expires_on::text,to_jsonb(o)->'plan_stop_snapshot' plan_stop_snapshot,public.payment_baku_date()::text today,
    (select max(v.expires_on)::text from mirpanel_community.subscription_renewals v
      join public.payment_orders p on p.id=v.order_id
      join mirpanel_community.community_order_owners ow on ow.order_id=p.id and ow.user_id=v.user_id
      where (v.source_id::text=o.checkout_snapshot->'items'->d.line_index->>'restockHistoricalSourceId'
        or v.source_id=${legacy?'coalesce(r.delivery_id,a.id)':'r.delivery_id'}
        or (p.id=d.order_id and v.line_index=d.line_index and p.checkout_snapshot->'items'->v.line_index->>'renewalRoomId'=r.id::text))
       and v.user_id=${legacy?'coalesce(a.user_id,l.user_id)':'l.user_id'} and p.payment_confirmed and p.status not in ('cancelled','canceled','expired','returned','refunded','failed','rejected')
       and to_jsonb(p)->>'fulfillment_cancellation' is null) historical_paid_until,
    case when s.target=$1 then s.sent end sent,
    case when s.target=$1 then coalesce(s.failures,0) else 0 end failures,
    case when s.target=$1 then s.retry_at>clock_timestamp() else false end deferred,
    coalesce(s.retry_at='-infinity',false) requested,
    ${history?'released.id release_id,released.actor release_actor,released.previous_member,released.previous_cipher,released.delivery_id previous_delivery_id,':''}
    ${paidRoomRenewalExists(legacy?'coalesce(r.delivery_id,a.id)':'r.delivery_id',legacy?'coalesce(a.user_id,l.user_id)':'l.user_id')} preserve_renewal,
    coalesce(renewals.events,'[]') renewals,restocked.previous_cipher restock_previous_cipher,
    (select a.metadata->'sheetPrevious'->>r.id::text from public.payment_audit_log a
      where a.action='netflix.account_restock_confirmed' and a.metadata->'sheetPrevious' ? r.id::text order by a.id desc limit 1) edited_previous_cipher
   from mirpanel_community.netflix_room_units r
   join mirpanel_community.netflix_room_groups g on g.id=r.group_id
   left join ${sync} s on s.room_id=r.id
   left join mirpanel_community.customer_order_deliveries d on d.id=r.delivery_id
   left join public.payment_orders o on o.id=d.order_id
   left join mirpanel_community.community_order_owners l on l.order_id=o.id
   ${legacy?'left join mirpanel_community.netflix_room_legacy a on a.id=r.legacy_assignment_id':''}
   left join mirpanel_community.community_member_numbers n on n.user_id=${legacy?'coalesce(a.user_id,l.user_id)':'l.user_id'}
   ${managed?'join mirpanel_community.netflix_room_sale_state rs on rs.id=r.id left join mirpanel_community.netflix_room_sellable sv on sv.id=r.id':''}
   ${history?`left join lateral (
    select h.id,h.actor,h.delivery_id,prev.member_number::text previous_member,old_delivery.message_cipher previous_cipher
    from mirpanel_community.netflix_room_assignment_history h
    join mirpanel_community.customer_order_deliveries old_delivery on old_delivery.id=h.delivery_id
    join mirpanel_community.community_order_owners old_owner on old_owner.order_id=old_delivery.order_id
    join mirpanel_community.community_member_numbers prev on prev.user_id=old_owner.user_id
    where h.room_id=r.id and r.delivery_id is null and h.actor not like 'supplier:%'
    order by h.created_at desc,h.id desc limit 1
   ) released on true`:''}
   left join lateral (
    select jsonb_agg(jsonb_build_object('base',v.base_expires_on,'orderId',v.order_id,'expiresOn',v.expires_on,
      'paidOn',(case when exists(select 1 from jsonb_array_elements(coalesce(ro.checkout_snapshot->'items','[]'::jsonb)) item where item->>'renewalKind'='existing') then (select max(rd.delivered_at) from mirpanel_community.customer_order_deliveries rd where rd.order_id=ro.id) else coalesce(ro.completed_at,ro.created_at) end at time zone 'Asia/Baku')::date,
      'months',case when v.period_unit='months' then v.period_count end,'confirmed',true)
      order by v.base_expires_on,v.order_id) events
    from mirpanel_community.subscription_renewals v join public.payment_orders ro on ro.id=v.order_id
    where (not exists(select 1 from jsonb_array_elements(coalesce(ro.checkout_snapshot->'items','[]'::jsonb)) item where item->>'renewalKind'='existing') or v.expires_on is not null) and v.source_id=${legacy?'coalesce(r.delivery_id,a.id)':'r.delivery_id'} and v.user_id=${legacy?'coalesce(a.user_id,l.user_id)':'l.user_id'}
     and ro.status not in ('cancelled','canceled','rejected','expired','refunded','returned','failed') and to_jsonb(ro)->>'fulfillment_cancellation' is null
     and (ro.payment_confirmed or ro.status in ('approved','completed'))
   ) renewals on true
   left join lateral (
    select item->>'restockPreviousRoomCipher' previous_cipher
    from mirpanel_community.subscription_renewals v
    join public.payment_orders p on p.id=v.order_id
    cross join lateral (select p.checkout_snapshot->'items'->v.line_index item) payload
    where v.user_id=l.user_id and v.expires_on is not null and p.payment_confirmed
     and v.source_id=coalesce(nullif(o.checkout_snapshot->'items'->d.line_index->>'restockHistoricalSourceId','')::uuid,r.delivery_id)
     and p.status not in ('cancelled','canceled','rejected','expired','returned','refunded','failed')
     and to_jsonb(p)->>'fulfillment_cancellation' is null and item->>'renewalRoomId'=r.id::text
     and item->>'restockPreviousRoomCipher' is not null
    order by v.expires_on desc,p.created_at desc limit 1
   ) restocked on true
   where to_jsonb(r)->>'deleted_at' is null and (s.room_id is null or s.retry_at='-infinity' or $2::uuid is null or (r.group_id,r.room_key,r.id)>($2,$3,$4::uuid))
   order by (s.room_id is not null),(s.retry_at='-infinity') desc,r.group_id,r.room_key,r.id limit 25 for share of r,g`,[target,...(cursor??[null,null,null])]);
  // A room asked for in the admin panel is taken out of turn and does not move the page.
  const position=room=>room.requested?cursor:[room.group_id,room.room_key,room.id];
  let sheet;
  for(const room of rows){
   const state=roomSheetState(room);
   const revision=createHash('sha256').update(JSON.stringify([room.room_name,room.account_cipher,room.pin_cipher])).digest('hex');
   const checkpoint={state,revision,groupId:room.group_id,...(!state[1]?{warning:'ROOM_SHEET_DATE_MISSING'}:{})};
   // A failed room waits, unless its own data has changed since that attempt.
   const seen=createHash('sha256').update(JSON.stringify([state,revision,room.group_id])).digest('hex');
   if(room.deferred&&room.failures>0&&(!room.sent?.seen||room.sent.seen===seen))continue;
   if(room.deferred&&room.sent?.revision===revision&&room.sent?.groupId===room.group_id&&JSON.stringify(room.sent?.state)===JSON.stringify(state))continue;
   let remote=true;
   try{
    if(previewError)throw previewError;
    sheet??=await c.remote(()=>client.open(preview));
    remote=false;
    const account=JSON.parse(security.decryptSecret(room.account_cipher));
    const pin=JSON.parse(security.decryptSecret(room.pin_cipher));
    if(pin.id!==room.id||account.id!==room.group_id||!/^\d{4}$/.test(pin.pin))throw Error('ROOM_SHEET_DATA');
    const [member,end,status]=state;
    if((room.delivery_id||room.legacy_paid_until)&&(!/^\d+$/.test(member)||room.purchase_paid===false))throw Error('ROOM_SHEET_DATA');
    let previousRoom;
    if(room.previous_cipher){
     const previous=JSON.parse(security.decryptSecret(room.previous_cipher));
     if(previous.id===room.previous_delivery_id)previousRoom={email:previous.email,roomName:previous.roomName,roomCode:previous.roomCode};
    }
    const previousIdentity=room.restock_previous_cipher?{...JSON.parse(security.decryptSecret(room.restock_previous_cipher)),memberNumber:member}:
     room.edited_previous_cipher?JSON.parse(security.decryptSecret(room.edited_previous_cipher)):null;
    remote=true;
    const writeResult=await c.remote(()=>sheet.upsert([member,room.room_name+' · '+pin.pin,account.email,account.password,end,status,room.id,room.group_id],
     {preserveRenewal:!previousIdentity&&room.preserve_renewal===true,previousIdentity,preservePassword:room.sent?.revision===revision,release:room.release_id?{roomId:room.id,eventId:room.release_id,previousMember:room.previous_member,previousRoom,
      expiryCleanup:room.release_actor==='system:expired-netflix'&&room.availability==='review'}:null}));
    if(renew&&!(await c.query(`select 1 from mirpanel_community.netflix_room_units r join mirpanel_community.netflix_room_groups g on g.id=r.group_id
      where r.id=$1 and r.group_id=$2 and r.delivery_id is not distinct from $3::uuid and r.pin_cipher=$4 and g.account_cipher=$5 and (to_jsonb(r)->>'availability') is not distinct from $6::text for share of r,g`,
     [room.id,room.group_id,room.delivery_id,room.pin_cipher,room.account_cipher,room.availability])).rowCount)continue;
    if(writeResult?.dateKnown)delete checkpoint.warning;
    await c.query(`insert into ${sync}(room_id,target,sent,retry_at) values($1,$2,$3,clock_timestamp()+interval '15 minutes')
     on conflict(room_id) do update set target=excluded.target,sent=excluded.sent,retry_at=excluded.retry_at,failures=0`,
    [room.id,target,JSON.stringify(checkpoint)]);
   }catch(error){
    const reason=/^ROOM_SHEET_(?:DUPLICATE(?:_ID)?|MISSING|OWNER_CONFLICT|IDENTITY_CONFLICT|HEADERS|DATA|DATE_INVALID|DATE_MISSING)$/.test(error.message)?error.message:sheetReason(error);
    const code=sheetReason(reason),wide=remote&&sheetWide.has(code),failures=room.failures+1;
    // Errors that need a person wait up to 6 hours; the rest, and errors of the whole sheet, up to 1 hour.
    const delay=retryableSheetReason(code)||sheetWide.has(code)?Math.min(3600,30*2**Math.min(room.failures,7)):Math.min(21600,30*2**Math.min(room.failures,10));
    // One line per reason a day: for the room, or for the sheet when the error is not about a room.
    let loggedAt=room.failures>0&&room.sent?.error===reason?room.sent.loggedAt:undefined;
    const last=sheetWide.has(code)?(await c.query(`select max(sent->>'loggedAt') at from ${sync} where target=$1 and failures>0 and sent->>'error'=$2`,[target,reason])).rows[0].at:loggedAt;
    if(!last||Date.now()-Date.parse(last)>=LOG_EVERY_MS){
     loggedAt=new Date().toISOString();
     console.warn('NETFLIX_ROOM_SHEET_RETRY',code,failures);
    }
    await c.query(`insert into ${sync} as previous(room_id,target,retry_at,failures,sent)
     values($1,$2,clock_timestamp()+make_interval(secs=>$3),1,$5::jsonb)
     on conflict(room_id) do update set sent=excluded.sent,
      target=excluded.target,retry_at=excluded.retry_at,failures=$4`,[room.id,target,delay,failures,JSON.stringify({error:reason,seen,loggedAt})]);
    if(wide){
     await c.commit();
     // After an ambiguous append failure, re-read hidden column G before retrying.
     return position(room);
    }
   }
  }
  // Never sort/rewrite the entire sheet in a background sync. Human sorting is
  // resolved by identity on every write; a whole-grid rewrite can erase edits.
  await c.commit();
  return rows.length===25?position(rows.at(-1)):null;
 }catch(error){await c.rollback();throw error;}
}
