import {subscriptionReminderEntries,subscriptionPeriod} from './subscriptions.mjs';
import {renewalProductAllowed} from './renewal-product.mjs';
import {renewalDueAt} from './renewal-contract.mjs';
const uuid=v=>typeof v==='string'&&/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(v);
const fail=message=>Object.assign(Error(message),{status:409});
export function assessRenewal(row,sources){
 const hints=[row.saved,row.shop_renewal,row.draft_renewal].filter(Boolean),ids=[...new Set(hints.flatMap(h=>[h.id,h.sourceId,h.previousSubscriptionId]).filter(Boolean))];
 if(row.saved?.kind==='existing'||row.saved?.kind==='netflix-new'||row.shop_renewal?.kind==='netflix-new'||row.draft_renewal?.kind==='netflix-new')return {decision:'already_linked'};
 if(ids.length!==1||!uuid(ids[0]))return {decision:'review',reason:ids.length?'Abunəlik istinadları ziddiyyətlidir.':'Yenilə keçidinə aid abunəlik istinadı saxlanmayıb; adi yeni alış da ola bilər.'};
 const source=sources.find(s=>s.id===ids[0]&&s.userId===row.user_id&&s.productId===row.product_id);
 if(!source)return {decision:'review',reason:'Əvvəlki abunəliyin sahibi və məhsul əlaqəsi təsdiqlənmədi.'};
 const codes=hints.flatMap(h=>[h.orderCode,h.previousOrderCode]).filter(Boolean);
 if(codes.some(c=>String(c)!==String(source.orderCode))||source.orderId===row.order_id||hints.some(h=>h.sourceLine&&Number(h.sourceLine)!==source.sourceLine||h.sourceUnit&&Number(h.sourceUnit)!==source.sourceUnit))return {decision:'review',reason:'Əvvəlki sifariş istinadı abunəliklə uyğun deyil.'};
 const periods=subscriptionPeriod({label:row.plan,durationMonths:row.duration_months,durationDays:row.duration_days});
 if(!source.expiresOn||!periods||row.quantity!==1||row.order_lines!==1||!row.checkout_id||!row.payment_confirmed||row.fulfillment_cancelled||['cancelled','rejected','expired'].includes(row.status))return {decision:'review',reason:'Tarixi müddət, tək abunəlik və ya ödəniş əlaqəsi əlavə yoxlanmalıdır.'};
 const expired=hints.map(h=>h.expiresOn).filter(Boolean);if(expired.some(x=>x!==source.expiresOn))return {decision:'review',reason:'Saxlanmış bitmə tarixi əvvəlki abunəliklə uyğun deyil.'};
 return {decision:'confirmed',source:{id:source.id,orderCode:source.orderCode,sourceLine:source.sourceLine||1,sourceUnit:source.sourceUnit||1,expiresOn:source.expiresOn,expiresAt:source.expiresAt||null,expiryTimeSource:source.expiryTimeSource||'date-only-expiry'},period:periods,alreadyDelivered:row.delivered_quantity>0,evidence:'saved-subscription-id+owned-source+matching-product-and-order'};
}
export async function renewalRecoveryReport(db,catalog){
 const products=(catalog.products||catalog).filter(p=>(p.plans||[]).some(plan=>renewalProductAllowed(p,plan)&&subscriptionPeriod(plan))).map(p=>p.id);
 const rows=(await db.query(`select o.id order_id,o.order_code,o.status,o.payment_confirmed,to_jsonb(o)->>'fulfillment_cancellation' is not null fulfillment_cancelled,u.user_id,n.member_number customer_id,
 i.ordinality::int-1 line_index,jsonb_array_length(case when jsonb_typeof(o.checkout_snapshot->'items')='array' then o.checkout_snapshot->'items' else '[{}]'::jsonb end) order_lines,
 coalesce(i.v->>'productId',o.product_id) product_id,coalesce(i.v->>'title',o.product_title) title,coalesce(i.v->>'planName',o.plan_name) plan,
 coalesce((i.v->>'quantity')::int,o.quantity,1) quantity,coalesce(i.v->>'durationMonths',o.duration_months::text) duration_months,i.v->>'durationDays' duration_days,
 (select coalesce(sum(d.quantity),0)::int from mirpanel_community.customer_order_deliveries d where d.order_id=o.id and d.line_index=i.ordinality-1) delivered_quantity,
 jsonb_strip_nulls(jsonb_build_object('kind',case when i.v->>'netflixPurchase'='true' then 'netflix-new' else i.v->>'renewalKind' end,'sourceId',i.v->>'renewalSourceId','previousSubscriptionId',i.v->>'previousSubscriptionId','orderCode',i.v->>'renewalOrderCode','previousOrderCode',i.v->>'previousOrderCode','expiresOn',i.v->>'renewalBaseExpiresOn')) saved,
 s.checkout_id,s.snapshot->'renewal' shop_renewal,d.renewal draft_renewal,o.checkout_snapshot->'recoveredRenewal' recovered
 from public.payment_orders o join mirpanel_community.community_order_owners u on u.order_id=o.id
 left join mirpanel_community.community_member_numbers n on n.user_id=u.user_id
 cross join lateral jsonb_array_elements(case when jsonb_typeof(o.checkout_snapshot->'items')='array' then o.checkout_snapshot->'items' else jsonb_build_array(coalesce(o.checkout_snapshot,'{}'::jsonb)) end) with ordinality i(v,ordinality)
 left join mirpanel_community.shop_lines s on s.order_id=o.id and s.position=i.ordinality-1
 left join mirpanel_community.shop_drafts d on d.id::text=s.snapshot->>'lineId' and d.user_id=u.user_id
 where coalesce(i.v->>'productId',o.product_id)=any($1::text[]) order by o.created_at desc,o.id,i.ordinality`,[products])).rows;
 const pending=r=>r.payment_confirmed&&!r.fulfillment_cancelled&&!['cancelled','rejected','expired'].includes(r.status)&&r.delivered_quantity<r.quantity;
 const hinted=r=>!!(r.saved?.previousSubscriptionId||r.saved?.sourceId||r.shop_renewal?.id||r.shop_renewal?.previousSubscriptionId||r.draft_renewal?.id);
 const candidates=rows.filter(r=>pending(r)||hinted(r)),sources=[],users=[...new Set(candidates.filter(hinted).map(r=>r.user_id))];
 for(let i=0;i<users.length;i+=50)sources.push(...await subscriptionReminderEntries(db,users.slice(i,i+50),null,undefined,true));
 const assessed=candidates.map(row=>({...row,...assessRenewal(row,sources)}));
const summary=products.map(productId=>({productId,checked:new Set(rows.filter(r=>r.product_id===productId).map(r=>r.order_id)).size,confirmed:new Set(assessed.filter(r=>r.product_id===productId&&['confirmed','already_linked'].includes(r.decision)).map(r=>r.order_id)).size,review:new Set(assessed.filter(r=>r.product_id===productId&&(r.decision==='review'||r.alreadyDelivered)).map(r=>r.order_id)).size,previousNewDelivery:new Set(assessed.filter(r=>r.product_id===productId&&r.decision==='confirmed'&&r.alreadyDelivered).map(r=>r.order_id)).size})).filter(x=>x.checked);
 return {rows:assessed,summary};
}
// Classification/link repair only. It never inserts deliveries, money or stock.
export async function applyRenewalRecovery(pool,catalog,actor,{expectedOrders}={}){
 const c=await pool.connect();try{await c.query('begin');await c.query('select pg_advisory_xact_lock(714025001)');
 const report=await renewalRecoveryReport(c,catalog),confirmed=report.rows.filter(r=>r.decision==='confirmed');
 if(expectedOrders&&JSON.stringify(confirmed.map(r=>r.order_code).sort())!==JSON.stringify([...expectedOrders].sort()))throw fail('Oxuma hesabatından sonra təsdiqlənmiş qeydlər dəyişib.');
 const changed=[];
 for(const r of confirmed){const old=(await c.query('select checkout_snapshot from public.payment_orders where id=$1 for update',[r.order_id])).rows[0];
  const link={version:1,sourceId:r.source.id,sourceOrderCode:r.source.orderCode,sourceLine:r.source.sourceLine,sourceUnit:r.source.sourceUnit,expiresOn:r.source.expiresOn,dueAt:renewalDueAt(r.source.expiresAt),timingVersion:1,timeSource:r.source.expiryTimeSource||'date-only-expiry',historicalDelivery:r.alreadyDelivered,evidence:r.evidence};
  if(Object.entries(link).every(([k,v])=>old.checkout_snapshot?.recoveredRenewal?.[k]===v))continue;
  if(!r.alreadyDelivered){
   if((await c.query("select 1 from mirpanel_community.subscription_renewals r join public.payment_orders o on o.id=r.order_id where r.source_id=$1 and r.base_expires_on=$2 and r.order_id<>$3 and o.status not in('cancelled','rejected','expired')",[r.source.id,r.source.expiresOn,r.order_id])).rowCount)throw fail('Bu abunəliyin həmin müddəti üzrə başqa yeniləmə mövcuddur.');
   // Re-read under the same allocation lock. A parallel delivery must not be reinterpreted.
   if((await c.query('select 1 from mirpanel_community.customer_order_deliveries where order_id=$1',[r.order_id])).rowCount)throw fail('Təhvil vəziyyəti dəyişib. Hesabatı yenidən yoxlayın.');
   const room=r.product_id==='netflix'?(await c.query('select id from mirpanel_community.netflix_room_units where '+(/^LEG/.test(r.source.orderCode)?'legacy_assignment_id':'delivery_id')+'=$1',[r.source.id])).rows[0]:null;
   const item={...old.checkout_snapshot.items[0],renewalKind:'existing',renewalSourceId:r.source.id,renewalOrderCode:r.source.orderCode,renewalSourceLine:r.source.sourceLine,renewalSourceUnit:r.source.sourceUnit,renewalBaseExpiresOn:r.source.expiresOn,renewalDueAt:link.dueAt,renewalTimingVersion:1,renewalTimeSource:link.timeSource,...(room?{renewalRoomId:room.id}:{})};
   await c.query("update public.payment_orders set checkout_snapshot=jsonb_set(checkout_snapshot,'{items,0}',$2::jsonb) where id=$1",[r.order_id,item]);
   await c.query(`insert into mirpanel_community.subscription_renewals(checkout_id,source_id,user_id,order_id,line_index,base_expires_on,period_unit,period_count) values($1,$2,$3,$4,0,$5,$6,$7) on conflict(order_id,line_index) do nothing`,[r.checkout_id,r.source.id,r.user_id,r.order_id,r.source.expiresOn,r.period.unit,r.period.count]);
   if(!(await c.query('select 1 from mirpanel_community.subscription_renewals where order_id=$1 and line_index=0 and source_id=$2 and checkout_id=$3 and user_id=$4',[r.order_id,r.source.id,r.checkout_id,r.user_id])).rowCount)throw fail('Mövcud yeniləmə əlaqəsi fərqlidir.');
  }
  await c.query("update public.payment_orders set checkout_snapshot=jsonb_set(checkout_snapshot,'{recoveredRenewal}',$2::jsonb) where id=$1",[r.order_id,link]);
  await c.query("insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata) values('admin',$1,'subscription.renewal_link_recovered','order',$2,$3)",[actor,r.order_id,link]);changed.push(r.order_code);
 }
 await c.query('commit');return {changed,summary:report.summary};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}
export function publicRecoveryReport(report){return {summary:report.summary,rows:report.rows.filter(r=>r.decision==='review'||r.alreadyDelivered).map(r=>({orderCode:r.order_code,product:r.title,productId:r.product_id,plan:r.plan,customerId:r.customer_id,decision:r.decision,reason:r.reason||(r.alreadyDelivered?'Yenilə əlaqəsi təsdiqlənib, lakin əvvəllər yeni təhvil yaradılıb. Tarixçə dəyişdirilməyib; hesab əlaqəsi yoxlanmalıdır.':''),sourceOrderCode:r.source?.orderCode,expiresOn:r.source?.expiresOn,alreadyDelivered:r.alreadyDelivered===true}))};}

// Explicit owner evidence, never a same-customer/product heuristic. Classification
// only; the payment, delivery, historical duration and money rows are untouched.
export async function linkOwnerConfirmedRenewal(pool,{orderCode,sourceOrderCode,memberNumber,actor,evidence}){
 if(!actor||typeof evidence!=='string'||!evidence.trim())throw fail('Sahib təsdiqinin mənbəyi tələb olunur.');
 const c=await pool.connect();try{await c.query('begin');await c.query('select pg_advisory_xact_lock(714025001)');
 const rows=(await c.query(`select o.*,u.user_id,n.member_number from public.payment_orders o
  join mirpanel_community.community_order_owners u on u.order_id=o.id
  join mirpanel_community.community_member_numbers n on n.user_id=u.user_id
  where o.order_code=any($1::text[]) order by o.id for update of o`,[[String(orderCode),String(sourceOrderCode)]])).rows;
 const o=rows.find(r=>String(r.order_code)===String(orderCode)),old=rows.find(r=>String(r.order_code)===String(sourceOrderCode));
 if(!o||!old||o.id===old.id||o.user_id!==old.user_id||Number(o.member_number)!==Number(memberNumber)||!o.payment_confirmed||o.fulfillment_cancellation||['cancelled','rejected','expired'].includes(o.status))throw fail('Müştəri və təsdiqlənmiş ödəniş əlaqəsi uyğun deyil.');
 const items=o.checkout_snapshot?.items;
 if(items?.length!==1||Number(items[0].quantity)!==1)throw fail('Tək paketli yeniləmə əlavə yoxlanmalıdır.');
 const source=(await subscriptionReminderEntries(c,[o.user_id],null,undefined,true)).find(s=>String(s.orderCode)===String(sourceOrderCode)&&s.productId===items[0].productId);
 const period=subscriptionPeriod(items[0]);
 if(!source?.expiresOn||!period||!o.checkout_snapshot.cartGroupId)throw fail('Tarixi abunəlik və müddət təsdiqlənmədi.');
 if(items[0].netflixPurchase===true)throw fail('Bu sifariş yeni Netflix hesabının təhvili üçündür.');
 if(items[0].renewalKind==='existing'){
  if(items[0].renewalSourceId!==source.id)throw fail('Mövcud yeniləmə başqa abunəliyə bağlıdır.');
  await c.query('commit');return {changed:false,orderCode,sourceOrderCode};
 }
 if((await c.query('select 1 from mirpanel_community.customer_order_deliveries where order_id=$1',[o.id])).rowCount)throw fail('Sifariş artıq təhvil verilib; tarixçə dəyişdirilmədi.');
 if((await c.query(`select 1 from mirpanel_community.subscription_renewals r join public.payment_orders p on p.id=r.order_id where r.source_id=$1 and r.base_expires_on=$2 and r.order_id<>$3 and p.status not in('cancelled','rejected','expired')`,[source.id,source.expiresOn,o.id])).rowCount)throw fail('Bu müddət üçün başqa yeniləmə mövcuddur.');
 const link={kind:'existing',id:source.id,expiresOn:source.expiresOn,orderCode:source.orderCode,sourceLine:source.sourceLine,sourceUnit:source.sourceUnit,dueAt:source.expiresAt||null,timingVersion:1,timeSource:source.expiryTimeSource||'date-only-expiry'};
 const item={...items[0],renewalKind:'existing',renewalSourceId:source.id,renewalOrderCode:source.orderCode,renewalSourceLine:source.sourceLine,renewalSourceUnit:source.sourceUnit,renewalBaseExpiresOn:source.expiresOn,renewalDueAt:link.dueAt,renewalTimingVersion:1,renewalTimeSource:link.timeSource};
 await c.query("update public.payment_orders set checkout_snapshot=jsonb_set(checkout_snapshot,'{items,0}',$2::jsonb) where id=$1",[o.id,item]);
 await c.query("update mirpanel_community.shop_lines set snapshot=jsonb_set(snapshot,'{renewal}',$2::jsonb) where order_id=$1 and position=0",[o.id,link]);
 await c.query(`insert into mirpanel_community.subscription_renewals(checkout_id,source_id,user_id,order_id,line_index,base_expires_on,period_unit,period_count) values($1,$2,$3,$4,0,$5,$6,$7)`,[o.checkout_snapshot.cartGroupId,source.id,o.user_id,o.id,source.expiresOn,period.unit,period.count]);
 await c.query("insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata) values('admin',$1,'subscription.owner_confirmed_renewal_link','order',$2,$3)",[actor,o.id,{sourceId:source.id,sourceOrderCode,memberNumber,expiresOn:source.expiresOn,dueAt:link.dueAt,timeSource:link.timeSource,evidence}]);
 await c.query('commit');return {changed:true,orderCode,sourceOrderCode,expiresOn:source.expiresOn,dueAt:link.dueAt,timeSource:link.timeSource};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}
