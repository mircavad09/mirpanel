import {createHash} from 'node:crypto';
import {deliveryLines,deliveryRecords} from './order-delivery.mjs';
import {moneyCents} from '../admin-order-presentation.mjs';
import {postLedger} from '../shop.mjs';
import {appendSellerBalance} from '../team/seller-balance.mjs';
import {completedUnits,cancelledUnits,unitKey} from './completed-refund-units.mjs';
import {cancellationPresentationInput} from '../cancellation-presentation.mjs';
const fail=(message,status=409)=>Object.assign(Error(message),{status});
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const requestId=token=>token.slice(0,8)+'-'+token.slice(8,12)+'-4'+token.slice(13,16)+'-a'+token.slice(17,20)+'-'+token.slice(20,32);

// Pure integer allocation of the historical discounted paid total. No catalogue reads.
export function refundableLines(order,previous,total){
 const original=deliveryLines(order),lines=original.length===1?original.map(l=>({...l,unitCents:1})):original,weight=lines.reduce((n,l)=>n+l.unitCents*l.quantity,0);
 if(!Number.isSafeInteger(total)||total<=0||!Number.isSafeInteger(weight)||weight<=0||lines.some(l=>!Number.isSafeInteger(l.unitCents)||l.unitCents<0||!Number.isSafeInteger(l.quantity)||l.quantity<1))throw fail('Sifariş vaxtının məbləğ və miqdar nüsxəsi təsdiqlənmədi.');
 let prefix=0;return lines.map((l,index)=>{
  const end=prefix+l.unitCents*l.quantity,cents=Number(BigInt(end)*BigInt(total)/BigInt(weight)-BigInt(prefix)*BigInt(total)/BigInt(weight));prefix=end;
  const prior=previous?.lines?.find(x=>x.index===index),refundedQuantity=prior?.quantity||0,refundedCents=(prior?.cents||0)+(order.plan_stop_snapshot?.kind==='netflix_monthly_conversion'&&order.plan_stop_snapshot.index===index?order.plan_stop_snapshot.refundCents:0);
  if(!Number.isSafeInteger(refundedQuantity)||refundedQuantity<0||refundedQuantity>l.quantity||!Number.isSafeInteger(refundedCents)||refundedCents<0||refundedCents>cents)throw fail('Əvvəlki qaytarmanın məhsul üzrə bölgüsü yoxlanmalıdır.');
  return {index,title:l.title,plan:l.planName,quantity:l.quantity,remainingQuantity:l.quantity-refundedQuantity,paidCents:cents,refundedCents,remainingCents:cents-refundedCents};
 });
}
async function stockBindings(c,id,lock){
 const {rows:[relations]}=await c.query(`select to_regclass('mirpanel_community.netflix_room_units') rooms,
  to_regclass('mirpanel_community.ready_stock_units') stock,to_regclass('mirpanel_community.seller_balance_ledger') seller,
  to_regclass('mirpanel_community.subscription_renewals') renewals`);
 const rows={rooms:[],stock:[],relations};
 if(relations.rooms)rows.rooms=(await c.query(`select r.id,r.delivery_id,r.group_id,r.room_name,to_jsonb(r)->>'availability' availability
  from mirpanel_community.netflix_room_units r join mirpanel_community.customer_order_deliveries d on d.id=r.delivery_id
  where d.order_id=$1 order by r.id ${lock?'for update of r':''}`,[id])).rows;
 if(relations.stock)rows.stock=(await c.query(`select r.id,r.delivery_id,b.actor from mirpanel_community.ready_stock_units r
  join mirpanel_community.ready_stock_batches b on b.id=r.batch_id
  join mirpanel_community.customer_order_deliveries d on d.id=r.delivery_id where d.order_id=$1 order by r.id ${lock?'for update of r':''}`,[id])).rows;
 return rows;
}

async function reverseSellerDeliveryCredits(c,order,selected,bindings,operation){
 if(!bindings.relations.seller)return;
 const credits=(await c.query(`select id,seller_id,ref_key,unit_cents,product_id,plan_id from mirpanel_community.seller_balance_ledger
  where order_id=$1 and kind='order' and amount_cents>0 and starts_with(ref_key,'seller-delivery-credit:') order by seller_id,id`,[order.id])).rows;
 for(const credit of credits){
  const deliveryId=credit.ref_key.slice('seller-delivery-credit:'.length);
  const quantity=selected.filter(unit=>unit.deliveryId===deliveryId).length;
  if(!quantity)continue;
  await appendSellerBalance(c,{sellerId:credit.seller_id,kind:'adjust',orderId:order.id,refKey:'seller-delivery-reversal:'+credit.id+':'+operation,
   cents:String(-BigInt(credit.unit_cents)*BigInt(quantity)),quantity,unitCents:credit.unit_cents,productId:credit.product_id,planId:credit.plan_id,
   description:'№ '+order.order_code+' · ləğv olunan təhvil'});
 }
}
async function reverseSellerDebits(c,order,selected,bindings,operation){
 if(!bindings.relations.seller)return;
 const {rows}=await c.query(`select * from mirpanel_community.seller_balance_ledger
  where order_id=$1 and kind in ('order','netflix') and amount_cents<0`,[order.id]);
 const actorByDelivery=new Map((await c.query('select id,actor from mirpanel_community.customer_order_deliveries where order_id=$1',[order.id])).rows.map(r=>[r.id,r.actor]));
 const grouped=new Map();
 for(const unit of selected){
  const room=bindings.rooms.find(r=>r.delivery_id===unit.deliveryId);
  const snap=order.checkout_snapshot?.items?.[unit.index]||order.checkout_snapshot;
  const ref=room?'netflix:'+order.id+':'+room.group_id:'order:'+order.id+':'+(snap?.lineId??unit.index);
  const debit=rows.find(row=>row.ref_key===ref);
  if(!debit)continue;
  const stock=bindings.stock.find(row=>row.delivery_id===unit.deliveryId);
  const seller=String(stock?.actor||actorByDelivery.get(unit.deliveryId)||'').match(/^(?:team-seller|seller):([a-f0-9-]{36})$/i)?.[1];
  if(!room&&seller!==debit.seller_id)continue;
  const group=grouped.get(ref)||{debit,quantity:0};group.quantity++;grouped.set(ref,group);
 }
 for(const {debit,quantity} of [...grouped.values()].sort((a,b)=>a.debit.seller_id.localeCompare(b.debit.seller_id))){
  const prefix='order-cancellation:'+debit.id+':';
  const credited=BigInt((await c.query(`select coalesce(sum(amount_cents),0) cents from mirpanel_community.seller_balance_ledger
   where order_id=$1 and starts_with(ref_key,$2)`,[order.id,prefix])).rows[0].cents);
  const cents=BigInt(debit.unit_cents||0)*BigInt(quantity);
  if(cents<=0n||credited+cents>-BigInt(debit.amount_cents))throw fail('Satıcı balansında ləğv olunan ədədin tutulması təsdiqlənmədi.');
  await appendSellerBalance(c,{sellerId:debit.seller_id,kind:'adjust',orderId:order.id,refKey:prefix+operation,
   cents:String(cents),quantity,unitCents:debit.unit_cents,productId:debit.product_id,planId:debit.plan_id,
   description:'№ '+order.order_code+' · ləğv olunan ədəd üzrə qaytarma'});
 }
}

async function releaseCancelledStock(c,records,removed,bindings,orderCode){
 const cancelled=new Map();
 for(const unit of removed)if(unit.deliveryId)cancelled.set(unit.deliveryId,(cancelled.get(unit.deliveryId)||0)+1);
 const deliveryIds=records.filter(r=>cancelled.get(r.id)===r.quantity).map(r=>r.id);
 if(!deliveryIds.length)return;
 if(bindings.rooms.some(r=>deliveryIds.includes(r.delivery_id))){
  if(bindings.relations.renewals&&(await c.query(`select 1 from mirpanel_community.subscription_renewals r
   join public.payment_orders o on o.id=r.order_id where r.source_id=any($1::uuid[]) and o.payment_confirmed
   and o.status not in ('cancelled','rejected','expired') limit 1`,[deliveryIds])).rowCount)
   throw fail('Otağın ödənilmiş yeniləməsi var. Əvvəl yeniləməni yoxlayın.');
  // Use the usual stock review state. An operator confirms the room is empty before resale.
  await c.query(`update mirpanel_community.netflix_room_units set delivery_id=null,availability='review'
   where delivery_id=any($1::uuid[])`,[deliveryIds]);
 }
 if(bindings.stock.some(r=>deliveryIds.includes(r.delivery_id)))await c.query(
  `update mirpanel_community.ready_stock_units set delivery_id=null,review_reason=$2,review_original_cipher=message_cipher
   where delivery_id=any($1::uuid[])`,[deliveryIds,'Satışdan çıxarılıb: №'+orderCode+' qismən ləğv, şifrəni dəyişib yenidən hazır edin']);
}

export async function refundCompletedOrder(pool,actor,id,input=null){
 const c=await pool.connect();try{
  await c.query('begin');await c.query("set local lock_timeout='5s'");
  if(input)await c.query('select pg_advisory_xact_lock(714025001)');
  const o=(await c.query(`select o.*,l.user_id from public.payment_orders o join mirpanel_community.community_order_owners l on l.order_id=o.id where o.id=$1 for update of o`,[id])).rows[0];
  if(!o)throw fail('Sifariş tapılmadı.',404);
  const old=o.fulfillment_cancellation,events=old?.events||[];
  const replay=events.find(e=>e.previewToken===input?.previewToken);
  if(replay){if(replay.units||o.checkout_snapshot?.deliveryCredentialRecovery===true)throw fail('Bu hissə artıq ləğv edilib');await c.query('commit');return {ok:true,idempotent:true,refundCents:replay.refundCents,ledgerId:replay.ledgerId};}
  if(old?.full||o.status==='cancelled')throw fail('Sifariş artıq tam ləğv edilib. Yenidən qaytarma açılmır.');
  if(old&&old.mode!=='completed_refund')throw fail('Bu sifarişdə əvvəlki təhvil ləğvi var. Faktiki xərc və məhsul bölgüsü ayrıca uzlaşdırılmalıdır.');
  if(!o.payment_confirmed&&!['approved','completed'].includes(o.status)||['rejected','expired'].includes(o.status)||o.currency!=='AZN'||o.checkout_snapshot?.tokenPurchaseCount)throw fail('Yalnız ödənişi təsdiqlənmiş məhsul sifarişi qaytarıla bilər.');
  const total=moneyCents(o.amount),records=await deliveryRecords(c,[id]),items=deliveryLines(o);
  const complete=items.every((l,i)=>records.filter(r=>r.line_index===i).reduce((n,r)=>n+r.quantity,0)+(old?.mode==='completed_refund'?0:old?.lines?.find(x=>x.index===i)?.quantity||0)>=l.quantity);
  const recovered=o.checkout_snapshot?.deliveryCredentialRecovery===true&&!old&&!records.length;
  if(!complete&&!recovered&&!(['approved','completed'].includes(o.status)&&o.completed_at&&!records.length))throw fail('Sifarişin tam təhvil verilməsi təsdiqlənmədi. Təhvili qalan sifariş üçün mövcud ləğv əməliyyatını istifadə edin.');
  const units=completedUnits(items,records),previousUnits=cancelledUnits(old,units);
  const cancelledKeys=new Set(previousUnits.map(unitKey)),bindings=await stockBindings(c,id,input!=null&&input.quote!==true);
  if(input?.repair===true){
   if(old?.mode!=='completed_refund'||old.full||old.units){await c.query('commit');return {ok:true,repaired:false};}
   const netflix=units.filter(unit=>items[unit.index].productId==='netflix');
   if(!previousUnits.length||!netflix.length||netflix.some(unit=>!unit.deliveryId||!bindings.rooms.some(room=>room.delivery_id===unit.deliveryId&&room.availability==='review'))){
    console.warn('PARTIAL_REFUND_REPAIR_SKIPPED',id);await c.query('commit');return {ok:true,repaired:false,reviewRequired:true};
   }
   await c.query('update public.payment_orders set fulfillment_cancellation=$2 where id=$1',[id,{...old,units:previousUnits,retainDeliveredCost:false}]);
   await c.query('commit');return {ok:true,repaired:true};
  }
  if(input&&old&&!old.units&&items.some(line=>line.productId==='netflix'))throw fail('Əvvəl qalan otağın təyinatını yoxlayın və bərpa edin.');
  let bankRefund=0;
  const tables=(await c.query("select to_regclass('mirpanel_community.topup_finance_facts') facts,to_regclass('mirpanel_community.api_dispatches') dispatches,to_regclass('mirpanel_community.epinby_order_units') units,to_regclass('mirpanel_community.netflix_room_units') rooms")).rows[0];
  if(o.payment_source==='epoint'){
   const p=(await c.query(`select p.*,q.result_status,q.candidate_transaction,q.purpose,q.cents request_cents,q.user_id request_user,q.method request_method from mirpanel_community.epoint_purchases p join mirpanel_community.epoint_checkout_requests q on q.id=p.id where p.order_id=$1 for update of p,q`,[id])).rows[0];
   if(tables.facts&&p)bankRefund=Number((await c.query("select coalesce(sum(cents),0)::text cents from mirpanel_community.topup_finance_facts where source='epoint' and operation_id in($1,$2) and kind='refund'",[p.id,id])).rows[0].cents);
   if(!p||!o.payment_confirmed||!p.paid_at||!p.transaction||p.user_id!==o.user_id||p.request_user!==o.user_id||p.purpose!=='purchase'||p.request_method!==p.method||Number(p.cents)!==total||Number(p.request_cents)!==total||p.candidate_transaction!==p.transaction||!(p.result_status==='success'||p.result_status==='returned'&&bankRefund>0))throw fail('Provayderdə faktiki uğurlu ödəniş və sifariş əlaqəsi təsdiqlənmədi.');
   if((p.result_status==='returned'||o.checkout_snapshot?.epointPayment?.providerStatus==='returned')&&!bankRefund)throw fail('Bank qaytarmasının dəqiq məbləği təsdiqlənməyib. İkiqat qaytarmanın qarşısı üçün əvvəl uzlaşdırın.');
  }else if(o.payment_source==='wallet'){
   const debit=(await c.query(`select w.cents,s.total_cents,(select sum(l.unit_cents) from mirpanel_community.shop_lines l where l.checkout_id=s.id and l.order_id=$1) order_cents from mirpanel_community.shop_checkouts s join mirpanel_community.wallet_ledger w on w.request_id=s.id and w.user_id=s.user_id and w.actor_id=s.user_id and w.kind='purchase_debit' where s.id::text=$2 and s.user_id=$3 and s.mode='wallet' and s.state='submitted'`,[id,o.checkout_snapshot?.cartGroupId||'',o.user_id])).rows[0];
   if(!debit||-Number(debit.cents)!==Number(debit.total_cents)||Number(debit.order_cents)!==total)throw fail('Sifariş üzrə faktiki balans silinməsi təsdiqlənmədi.');
  }else if(o.payment_source!=='card'||!(o.approved_at||o.payment_confirmed)&&!o.completed_at)throw fail('Ödənişin təsdiq qeydi tapılmadı.');
  const converted=o.plan_stop_snapshot?.kind==='netflix_monthly_conversion'?o.plan_stop_snapshot:null;
  const credits=(await c.query(`select id::text,request_id,cents from mirpanel_community.wallet_ledger where user_id=$1 and kind='purchase_refund' and (request_id=$2 or request_id=any($3::uuid[]))`,[o.user_id,id,events.map(e=>e.requestId).concat(converted?.ledgerId?[converted.ledgerKey]:[])])).rows;
  const previousWallet=credits.reduce((n,r)=>n+Number(r.cents),0),recorded=Number((await c.query('select cents from mirpanel_community.community_refunds where order_id=$1',[id])).rows[0]?.cents||0);
  if(previousWallet!==recorded||previousWallet!==(old?.refundStatus==='wallet_refunded'?old.refundCents:converted?.refundCents??0))throw fail('Əvvəlki qaytarma ilə balans jurnalı uyğun deyil. Əvvəl uzlaşdırın.');
  if(!Number.isSafeInteger(bankRefund)||bankRefund<0||previousWallet+bankRefund>=total)throw fail('Sifarişin ödənilmiş məbləği artıq qaytarılıb.');
  if(bankRefund&&items.length>1)throw fail('Əvvəlki bank qaytarmasının məhsullar üzrə bölgüsü yoxdur. Əvvəl bölgünü təsdiqləyin.');
  const lines=refundableLines(o,old,total);if(bankRefund){lines[0].refundedCents+=bankRefund;lines[0].remainingCents-=bankRefund;}
  if(tables.dispatches){const jobs=(await c.query('select state,external_id from mirpanel_community.api_dispatches where order_id=$1 for update nowait',[id])).rows;if(jobs.some(j=>!['completed','delivered','failed','skipped'].includes(j.state)))throw fail('Təchizatçı işi hələ icradadır və ya nəticəsi qeyri-müəyyəndir. Əvvəl nəticəni yoxlayın.');}
  if(tables.units&&(await c.query("select 1 from mirpanel_community.epinby_order_units u join mirpanel_community.api_dispatches d on d.id=u.dispatch_id where d.order_id=$1 and u.state not in('delivered','failed','skipped')",[id])).rowCount)throw fail('Epinby nəticəsi qeyri-müəyyəndir. Avtomatik qaytarma aparılmadı.');
  const preview={orderCode:o.order_code,paidCents:total,previousRefundCents:previousWallet+bankRefund,previousWalletCents:previousWallet,bankRefundCents:bankRefund,availableCents:total-previousWallet-bankRefund,repairAvailable:old?.mode==='completed_refund'&&!old.full&&!old.units&&items.some(line=>line.productId==='netflix'),lines,units:units.map(unit=>({index:unit.index,ordinal:unit.ordinal,room:bindings.rooms.find(r=>r.delivery_id===unit.deliveryId)?.room_name||null,cancelled:cancelledKeys.has(unitKey(unit))}))};
  if(!input){await c.query('commit');return {...preview,...(recovered?{recoveryFullOnly:true}:{})};}
  const reason=typeof input.reason==='string'?input.reason:'';
  const presentation=cancellationPresentationInput({reason},o);
  if(input.quote!==true&&(!reason.trim()||reason.length>1000))throw fail('Ləğv səbəbini yazın (ən çox 1000 simvol).',400);
  if(!Array.isArray(input.lines)||!input.lines.length||input.lines.length>lines.length)throw fail('Məhsul və miqdarı seçin.',400);
  const seen=new Set(),chosenUnits=[];
  const selected=input.lines.map(s=>{
   const line=lines[s.index];
   if(!Number.isSafeInteger(s.index)||!line||seen.has(s.index)||!Number.isSafeInteger(s.quantity)||s.quantity<1)throw fail('Seçilmiş məhsul və miqdar düzgün deyil.',400);
   seen.add(s.index);
   const candidates=units.filter(unit=>unit.index===s.index);
   const explicit=Array.isArray(s.ordinals);
   const requested=explicit?candidates.filter(unit=>s.ordinals.includes(unit.ordinal)):candidates.filter(unit=>!cancelledKeys.has(unitKey(unit))).slice(-s.quantity);
   if(requested.some(unit=>cancelledKeys.has(unitKey(unit)))||s.quantity>line.remainingQuantity)throw fail('Bu hissə artıq ləğv edilib');
   if(requested.length!==s.quantity||explicit&&requested.length!==s.ordinals.length)throw fail('Seçilmiş ədədləri yoxlayın.',400);
   chosenUnits.push(...requested);
   const ordinals=requested.map(unit=>unit.ordinal);
   const unitCents=ordinal=>BigInt(line.paidCents)*BigInt(ordinal)/BigInt(line.quantity);
   const cents=s.quantity===line.remainingQuantity||bankRefund||old?.events?.some(event=>!event.units)?Number(BigInt(line.remainingCents)*BigInt(s.quantity)/BigInt(line.remainingQuantity)):
    Number(ordinals.reduce((sum,ordinal)=>sum+unitCents(ordinal+1)-unitCents(ordinal),0n));
   return {index:s.index,quantity:s.quantity,ordinals,cents};
  }).sort((a,b)=>a.index-b.index);
  const refundCents=selected.reduce((n,l)=>n+l.cents,0);
  if(recovered&&chosenUnits.length!==units.length)throw fail('Təhvili bərpa edilən sifariş yalnız tam ləğv edilə bilər.');
  if(!Number.isSafeInteger(refundCents)||refundCents<=0||refundCents>preview.availableCents)throw fail('Qaytarılacaq məbləğ düzgün deyil.');
  const previewToken=hash({id,total,previousWallet,bankRefund,old:old||null,selected});
  // Quote a selected subset without writing. The final POST must echo its token.
  if(input.quote===true){await c.query('commit');return {...preview,selected,refundCents,previewToken};}
  if(input.previewToken!==previewToken)throw fail('Sifariş və ya qaytarma məbləği dəyişib. Yenidən yoxlayıb təsdiqləyin.');
  // The first credit uses the existing order refund key. The legacy wallet
  // status trigger therefore observes this credit instead of issuing another.
  // Further explicit partial refunds have independent, durable operation keys.
  const key=events.length||converted?requestId(previewToken):id,ledger=await postLedger(c,{actor:o.user_id,user:o.user_id,key,cents:refundCents,kind:'purchase_refund',reason:'Sifariş №'+o.order_code+' — admin ləğvi, MirPanel balansına qaytarma'});
  const merged=lines.map(l=>{const s=selected.find(x=>x.index===l.index),prior=old?.lines?.find(x=>x.index===l.index);return {index:l.index,quantity:(prior?.quantity||0)+(s?.quantity||0),cents:(prior?.cents||0)+(s?.cents||0)};}).filter(l=>l.quantity);
  const full=merged.every((l)=>l.quantity===items[l.index].quantity)&&merged.length===items.length;
  const at=new Date().toISOString(),event={previewToken,...(!full||old?{units:chosenUnits}:{}),requestId:key,ledgerId:ledger.id,refundCents,reason,lines:selected,actor,at,full,previousStatus:o.status,newStatus:full?'cancelled':o.status};
  const cancellation={...old,...presentation,mode:'completed_refund',retainDeliveredCost:full&&!old,units:[...previousUnits,...chosenUnits],full,source:'admin',reasonCode:'completed_order_refunded',reason,at,refundStatus:'wallet_refunded',refundCents:previousWallet+refundCents,lines:merged,events:[...events,{...event,...presentation}]};
  await c.query('insert into mirpanel_community.community_refunds(order_id,cents) values($1,$2) on conflict(order_id) do update set cents=excluded.cents',[id,previousWallet+refundCents]);
  await c.query("update public.payment_orders set fulfillment_cancellation=$2,status=case when $3 then 'cancelled' else status end,updated_at=clock_timestamp() where id=$1",[id,cancellation,full]);
  await reverseSellerDeliveryCredits(c,o,chosenUnits,bindings,key);
  if(!full||old)await reverseSellerDebits(c,o,chosenUnits,bindings,key);
  if(!full||old)await releaseCancelledStock(c,records,[...previousUnits,...chosenUnits],bindings,o.order_code);
  else if(bindings.rooms.some(r=>r.availability!==null))await c.query("update mirpanel_community.netflix_room_units set availability='review' where delivery_id in(select id from mirpanel_community.customer_order_deliveries where order_id=$1)",[id]);
  await c.query("insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata) values('admin',$1,'order.completed_refunded','order',$2,$3)",[actor,id,{...event,destination:'mirpanel_wallet',bankRefund:false}]);
  await c.query("insert into mirpanel_community.customer_order_mail(event_key,order_id) values($1,$2) on conflict do nothing",['cancellation:'+id+':'+previewToken,id]);
  await c.query('commit');return {ok:true,refundCents,ledgerId:ledger.id,full};
 }catch(e){await c.query('rollback');if(e.code==='55P03')throw fail('Sifariş hazırda başqa əməliyyatda yoxlanılır. Yenidən cəhd edin.');throw e;}finally{c.release();}
}
