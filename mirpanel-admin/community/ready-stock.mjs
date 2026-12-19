import {waitingCustomer} from '../team/order-info-state.mjs';
import {epinbyPlan} from '../../epinby-product.mjs';
import {bindRoomExpiry} from './netflix-room-expiry.mjs';
import {saveReadyDeliverySettings} from './ready-stock-availability.mjs';
import {soldStockHistory} from './sold-stock-history.mjs';
import {replacementSummary} from './problem-stock.mjs';
import {readyAccountList,manageReadyAccount,freeManagementClause} from './ready-stock-management.mjs';
import {noReplacementHold} from './replacement-stock-hold.mjs';
import {retryRenewalSheet} from './netflix-renewal-sheet.mjs';
import {sheetCustomerIdStates,retrySheetCustomerId,retrySheetRoom} from './netflix-sheet-customer-id.mjs';
import {updateRoomPassword} from './netflix-room-password.mjs';
import {netflixAccountRestock} from './netflix-account-restock.mjs';
import {assignedStock} from './assigned-stock.mjs';
import crypto from 'node:crypto';
import {signature} from '../employee-security.mjs';
import {planKey} from '../payment-profit.mjs';
import {adminPendingDeliveries,deliveryRecords,recordDelivery,paid,assertCustomerDelivery} from './order-delivery.mjs';
import {recordCompletedSellerSale} from '../team/seller-sale-hook.mjs';
import {sellerOrderCommitted} from '../team/seller-order-event.mjs';
import {sellerStockChanged} from './seller-stock-events.mjs';

import {readProductMessages} from './ready-stock-product-messages.mjs';
import {assignLegacyRoom} from './netflix-room-legacy.mjs';
import {roomSalesInstalled,independentNetflixSales,releaseNetflixReview} from './netflix-room-sale.mjs';
import {netflixRegistry} from './netflix-registry.mjs';
import {netflixSheetImport} from './netflix-sheet-import.mjs';
import {netflixRooms,restockNetflixRoom,saveNetflixRooms,saveNetflixRoomCards,deleteNetflixRoom,editNetflixRoom,netflixRoomPassword} from './netflix-room-stock.mjs';

const S='mirpanel_community.ready_stock_';
const fail=(status,message)=>Object.assign(Error(message),{status});
const key=(p,k,s)=>JSON.stringify([p,k,s]);
const validId=x=>typeof x==='string'&&/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(x);
async function enabled(c){
 if(!(await c.query("select to_regclass('mirpanel_community.ready_stock_release') as name")).rows[0]?.name)return false;
 return (await c.query('select enabled from '+S+'release where id for share')).rows[0]?.enabled===true;
}
export async function readyStockView(pool,catalog,inventory,security,{summary=false}={}){
 const c=await pool.connect();
 try{
  await c.query('begin isolation level repeatable read');
  if(!await enabled(c))throw fail(503,'Hazır hesab stoku hazırda bağlıdır.');
  const free=await freeManagementClause(c,'u');
  const settings=(await c.query('select p.product_id,p.plan_key,p.plan_signature,p.auto_wallet,coalesce((to_jsonb(p)->>\'allow_waiting\')::boolean,false) allow_waiting,count(u.id)::int as ready from '+S+'plans p left join '+S+'units u on (p.product_id,p.plan_key,p.plan_signature)=(u.product_id,u.plan_key,u.plan_signature) and u.delivery_id is null'+free+' group by p.product_id,p.plan_key,p.plan_signature,p.auto_wallet')).rows;
  const records=new Map(settings.map(x=>[key(x.product_id,x.plan_key,x.plan_signature),x]));
  const waiting=await readyStockWaitingScopes(c);
  const availability=new Map(inventory.map(x=>[x.productId,x]));
  const messages=security?await readProductMessages(c,security,catalog.products.map(p=>p.id)):new Map();
  const result={products:catalog.products.filter(p=>p.active!==false&&p.plans?.length).map(p=>{
   const stock=availability.get(p.id);
   const counted=new Set();let readyTotal=0;
   const plans=p.plans.map((plan,i)=>{
    const sig=signature(plan),sku=key(p.id,planKey(plan,i),sig),config=records.get(sku),inv=stock?.plans.find(x=>x.planKey===String(i));
    if(!counted.has(sku)){counted.add(sku);readyTotal+=config?.ready??0;}
    return {index:i,title:plan.label||plan.name||(plan.months?plan.months+' aylıq':'Paket '+(i+1)),signature:sig,sales:inv?.available??null,tracked:inv?.tracked??false,active:inv?.active??false,ready:config?.ready??0,readyManaged:!epinbyPlan(p,plan)&&p.supplier?.provider!=='epinby'&&plan.supplier?.provider!=='epinby',waiting:waiting.get(sku)??0,autoWallet:config?.auto_wallet??false,allowWaiting:config?.allow_waiting??false};
   });
   const unmatchedReady=settings.filter(row=>row.product_id===p.id&&!counted.has(key(row.product_id,row.plan_key,row.plan_signature))).reduce((n,row)=>n+row.ready,0);
   return {id:p.id,title:p.title,message:messages.get(p.id)??'',image:typeof p.image==='string'?p.image:'',readyTotal,unmatchedReady,scope:stock?.scope||'none',version:stock?.version??0,plans};
  })};
  const roomStockInstalled=(await c.query("select to_regclass('mirpanel_community.netflix_room_units') is not null present")).rows[0].present;
  if(summary){
   const netflix=result.products.find(p=>p.id==='netflix');
   if(netflix&&await roomSalesInstalled(c)){
    const {ready}=(await c.query('select count(*)::int ready from mirpanel_community.netflix_room_sellable')).rows[0];
    netflix.readyTotal=ready;
    for(const plan of netflix.plans)plan.ready=ready;
   }
   await c.query('commit');
   return {products:result.products.map(({id,readyTotal,unmatchedReady,plans})=>({id,readyTotal,unmatchedReady,plans}))};
  }
  result.netflixRooms=roomStockInstalled?(await netflixRooms(c,security)).rooms:null;
  if(roomStockInstalled){
   const {rooms:states,manual,entries}=await sheetCustomerIdStates(c);
   result.netflixSheetQueue=entries;
   result.netflixSheetManual=manual;
   for(const room of result.netflixRooms){
    const state=states.get(room.id);
    if(state&&(!state.deliveryId||state.deliveryId===room.deliveryId))room.sheetCustomerId=state;
   }
  }
  const netflix=result.products.find(p=>p.id==='netflix');
  if(netflix&&await roomSalesInstalled(c)){
   const ready=(await c.query('select count(*)::int ready from mirpanel_community.netflix_room_sellable')).rows[0].ready;
   netflix.readyTotal=ready;
   for(const plan of netflix.plans){plan.ready=ready;}
  }
  result.accounts=security?await readyAccountList(c,security,catalog):[];
  result.soldHistory=security?await soldStockHistory(c,security):[];
  const units=[...result.accounts,...(result.netflixRooms||[])];
  const replaced=await replacementSummary(c,units.map(unit=>unit.id));
  for(const unit of units)if(replaced.has(unit.id))unit.replacement=replaced.get(unit.id);
  await c.query('commit');return result;
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}
export async function saveReadyStock(pool,security,secret,catalog,actor,input,reviewActor=null){
 if(input?.netflixRegistry)return netflixRegistry(pool,security,secret,actor,input.netflixRegistry);
 if(input?.netflixSheetImport)return netflixSheetImport(pool,security,secret,typeof catalog==='function'?await catalog():catalog,actor,input.netflixSheetImport);
 if(input?.netflixAccountRestock)return netflixAccountRestock(pool,security,secret,actor,input.netflixAccountRestock);
 if(input?.assignedStock)return assignedStock(pool,security,catalog,actor,input.assignedStock);
 if(input?.readyDeliverySettings)return saveReadyDeliverySettings(pool,catalog,actor,input.readyDeliverySettings);
 if(input?.accountManage)return manageReadyAccount(pool,security,catalog,actor,input.accountManage,reviewActor);
 if(input?.netflixRoomCards)return saveNetflixRoomCards(pool,security,secret,actor,input.netflixRoomCards);
 if(input?.netflixRoomDelete)return deleteNetflixRoom(pool,actor,input.netflixRoomDelete.id);
 if(input?.netflixSheetIdRetry){
  const {deliveryId,roomId,renewalOrderId,renewalLine}=input.netflixSheetIdRetry;
  if(renewalOrderId){await retryRenewalSheet(pool,renewalOrderId,renewalLine);return {queued:true};}
  if(!deliveryId&&!roomId)throw fail(400,'Təkrar yoxlama üçün qeyd seçilməyib.');
  if(deliveryId)await retrySheetCustomerId(pool,deliveryId);
  if(roomId)await retrySheetRoom(pool,roomId);
  return {queued:true};
 }
 if(input?.netflixRoomsReady)return releaseNetflixReview(pool,actor,input.netflixRoomsReady);
 if(input?.netflixRoomAssign)return assignLegacyRoom(pool,security,catalog,input.netflixRoomAssign);
 if(input?.netflixAccountPassword)return updateRoomPassword(pool,security,actor,input.netflixAccountPassword);
 if(input?.restockNetflixRoom)return restockNetflixRoom(pool,{...input.restockNetflixRoom,actor});
 if(input?.netflixRooms||input?.netflixRoomEdit){
  if(!(await pool.query("select to_regclass('mirpanel_community.netflix_room_units') is not null present")).rows[0].present)throw fail(503,'Netflix otaq stoku üçün baza yeniləməsi lazımdır.');
  if(input.netflixRoomEdit?.action==='password')return netflixRoomPassword(pool,security,input.netflixRoomEdit.id);
  return input.netflixRoomEdit?editNetflixRoom(pool,security,input.netflixRoomEdit,actor):saveNetflixRooms(pool,security,secret,actor,input.netflixRooms);
 }
 const {productId,index,planSignature,requestId,messages=[],accounts,autoWallet}=input||{};
 const structured=accounts!==undefined;
 if(structured&&(!Array.isArray(accounts)||accounts.length>20||messages.length||accounts.some(a=>
  !a||typeof a.email!=='string'||a.email.length>254||!/^\S+@\S+\.\S+$/.test(a.email)||
  typeof a.password!=='string'||!a.password.trim()||a.password.length>512||/[\r\n\0]/.test(a.password)
 )))throw fail(400,'Hər hesab üçün etibarlı e-poçt və şifrə yazın.');
 if(!validId(requestId)||!Number.isSafeInteger(index)||index<0||typeof productId!=='string'||typeof planSignature!=='string'||(autoWallet!==undefined&&typeof autoWallet!=='boolean')||!Array.isArray(messages)||messages.length>20||(!(structured?accounts:messages).length&&autoWallet===undefined)||messages.some(m=>typeof m!=='string'||!m.trim()||m.length>8000))throw fail(400,'Paket, hazır mətnlər və ya təhvil seçimi düzgün deyil.');
 const digest=crypto.createHmac('sha256',secret).update(JSON.stringify([productId,index,planSignature,autoWallet,structured?accounts:messages])).digest('hex');
 const c=await pool.connect();
 try{
  await c.query('begin');
  if(!await enabled(c))throw fail(503,'Hazır hesab stoku hazırda bağlıdır.');
  await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))',['ready-stock:'+requestId]);
  const old=(await c.query('select fingerprint,units from '+S+'batches where id=$1',[requestId])).rows[0];
  if(old){
   if(old.fingerprint!==digest)throw fail(409,'Təkrar sorğunun məlumatı fərqlidir.');
   await c.query('commit');return {added:old.units,replayed:true,duplicates:old.duplicates??[]};
  }
  const p=catalog.products.find(p=>p.id===productId&&p.active!==false),plan=p?.plans?.[index];
  if(!plan||signature(plan)!==planSignature)throw Object.assign(fail(409,'Kataloq dəyişib. Paketi yenidən seçin.'),{code:'READY_STOCK_PLAN_CHANGED'});
  if(structured&&accounts.length&&!(await readProductMessages(c,security,[productId])).has(productId))throw fail(409,'Əvvəl məhsulun hazır mesajını saxlayın.');
  // Repeated e-mails are skipped row by row; the new accounts of the batch are still added.
  const duplicates=structured&&accounts.length&&productId!=='netflix'?await duplicateReadyEmailRows(c,security,productId,accounts):[];
  const skip=new Set(duplicates.map(d=>d.row));
  const units=(structured?accounts:messages).filter((_,i)=>!skip.has(i));
  const args=[productId,planKey(plan,index),planSignature];
  await c.query('insert into '+S+'plans(product_id,plan_key,plan_signature) values($1,$2,$3) on conflict do nothing',args);
  if(autoWallet!==undefined)await c.query('update '+S+'plans set auto_wallet=$4 where product_id=$1 and plan_key=$2 and plan_signature=$3',[...args,autoWallet]);
  await c.query('insert into '+S+'batches(id,fingerprint,actor,units) values($1,$2,$3,$4)',[requestId,digest,actor,units.length]);
  for(const unit of units){
   const id=crypto.randomUUID();
   await c.query('insert into '+S+'units(id,product_id,plan_key,plan_signature,batch_id,message_cipher) values($1,$2,$3,$4,$5,$6)',[id,...args,requestId,security.encryptSecret(JSON.stringify({id,scope:args,...(structured?{account:{email:unit.email,password:unit.password}}:{message:unit})}))]);
  }
  await c.query('commit');return {added:units.length,duplicates};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}
// Row indexes (not addresses) of accounts already in free stock or repeated earlier in the same batch.
export async function duplicateReadyEmailRows(c,security,productId,accounts){
 const normalize=email=>String(email??'').trim().toLowerCase();
 const seen=new Map(),result=[];
 accounts.forEach((a,row)=>{const e=normalize(a.email);if(seen.has(e))result.push({row,reason:'batch'});else seen.set(e,row);});
 await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))',['ready-stock-email:'+productId]);
 const free=await freeManagementClause(c,'u',undefined,{includeReplacementHold:true});
 let cursor=null;
 for(;;){
  const {rows}=await c.query('select u.id,u.message_cipher from '+S+'units u where u.product_id=$1 and u.delivery_id is null and ($2::uuid is null or u.id>$2)'+free+' order by u.id limit 250',[productId,cursor]);
  for(const r of rows){
   const saved=JSON.parse(security.decryptSecret(r.message_cipher)),e=normalize(saved.account?.email);
   if(saved.id===r.id&&seen.has(e)){result.push({row:seen.get(e),reason:'stock'});seen.delete(e);}
  }
  if(rows.length<250)break;
  cursor=rows.at(-1).id;
 }
 return result.sort((a,b)=>a.row-b.row);
}
export async function assertUniqueReadyEmails(c,security,productId,accounts){
 const normalize=email=>String(email??'').trim().toLowerCase();
 const incoming=new Set(accounts.map(a=>normalize(a.email)));
 const duplicate=()=>Object.assign(fail(409,'Bu məhsul üçün həmin e-poçt artıq stokdadır.'),{code:'STOCK_DUPLICATE'});
 if(incoming.size!==accounts.length)throw duplicate();
 await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))',['ready-stock-email:'+productId]);
 const free=await freeManagementClause(c,'u',undefined,{includeReplacementHold:true});
 let cursor=null;
 for(;;){
  const {rows}=await c.query('select u.id,u.message_cipher from '+S+'units u where u.product_id=$1 and u.delivery_id is null and ($2::uuid is null or u.id>$2)'+free+' order by u.id limit 250',[productId,cursor]);
  for(const row of rows){
   const saved=JSON.parse(security.decryptSecret(row.message_cipher));
   if(saved.id===row.id&&incoming.has(normalize(saved.account?.email)))throw duplicate();
  }
  if(rows.length<250)return;
  cursor=rows.at(-1).id;
 }
}

// Runs on the caller's transaction after confirmed payment.
export async function allocateReadyStock(c,securityFactory,orderId,items,actor='wallet:auto',options={}){
 // A bad delivery must not roll back the confirmed payment which called us.
 await c.query('savepoint ready_delivery_credentials');
 try{
  return await allocateReadyStockInternal(c,securityFactory,orderId,items,actor,options);
 }catch(e){
  await c.query('rollback to savepoint ready_delivery_credentials');
  if(e.code!=='DELIVERY_CREDENTIAL_MISSING')throw e;
  return [];
 }finally{await c.query('release savepoint ready_delivery_credentials');}
}
async function allocateReadyStockInternal(c,securityFactory,orderId,items,actor,{backlog=true,scope}={}){
 if(!await enabled(c)){
  if(items.some(item=>item.roomStock))throw fail(503,'Netflix otaqlarının avtomatik təhvili hazırda əlçatan deyil.');
  return;
 }
 // The same lock is used by checkout, card approval and manual delivery.
 // Lock the order as well: cancellation uses that row lock.
 await c.query('select pg_advisory_xact_lock(714025001)');
 const order=(await c.query('select * from public.payment_orders where id=$1 for update',[orderId])).rows[0];
 if(!order||!paid(order)||order.fulfillment_cancellation||order.checkout_snapshot?.epointPayment?.fulfillmentHold)return;
 if(order.fulfillment_hold==='renewal_scheduled')return;
 if(await waitingCustomer(c,orderId))return;
 if((await c.query("select to_regclass('mirpanel_community.fulfillment_holds') present")).rows[0].present&&(await c.query('select 1 from mirpanel_community.fulfillment_holds where order_id=$1 and released_at is null',[orderId])).rowCount)return;
 if(backlog)await drainReadyStock(c,securityFactory,{before:order});
 const done=await deliveryRecords(c,[orderId]);
 const dispatches=(await c.query("select to_regclass('mirpanel_community.api_dispatches') as name")).rows[0]?.name;
 let security;const newlyDelivered=[];
 for(const [line,item] of items.entries()){
  if(!item.sourcePlanKey||!item.signature||scope&&!matchesReadyScope(item,scope))continue;
  const saved=order.checkout_snapshot?.items?.[line];
  const scheduled=item.renewalScheduleId&&line===0&&(await c.query(`select 1 from mirpanel_community.scheduled_renewals
   where id=$1 and new_order_id=$2 and method='new_account' and state='awaiting_delivery' and due_at<=clock_timestamp()
   and product_id=$3 and plan_key=$4 and plan_signature=$5`,[item.renewalScheduleId,orderId,item.productId,item.sourcePlanKey,item.signature])).rowCount;
  if((item.renewalScheduleId||saved?.paidRenewalSchedule||item.renewal||item.previousSubscriptionId||saved?.previousSubscriptionId||saved?.renewalKind==='existing')&&!scheduled)continue;
  const quantity=item.quantity-done.filter(d=>d.line_index===line).reduce((n,d)=>n+d.quantity,0);
  if(quantity<=0)continue;
  if((await c.query("select to_regclass('mirpanel_community.seller_tasks') present")).rows[0].present&&(await c.query("select 1 from mirpanel_community.seller_tasks where order_id=$1 and line_index=$2 and state in('open','claimed','needs_review')",[orderId,line])).rowCount)continue;
  if(dispatches&&(await c.query("select 1 from mirpanel_community.api_dispatches where order_id=$1 and line_index=$2 and (state in ('checking','succeeded') or state='queued' and settings->>'provider'='epinby')",[orderId,line])).rowCount)continue;
  if(item.productId==='netflix'&&(await c.query("select to_regclass('mirpanel_community.netflix_room_units') present")).rows[0].present){
   if(![1,3,6].includes(item.durationMonths??item.duration)||item.durationDays)continue;
   const managed=await roomSalesInstalled(c);
   const held=item.roomStock?(await c.query(`select r.id,r.room_name,r.pin_cipher,g.id group_id,g.account_cipher
    from mirpanel_community.shop_lines l join mirpanel_community.netflix_room_units r on r.sale_reservation_id=l.reservation_id
    join mirpanel_community.netflix_room_groups g on g.id=r.group_id
    join mirpanel_community.netflix_room_sale_state s on s.id=r.id
    where l.order_id=$1 and coalesce(l.snapshot->>'lineId',l.product_id||':'||l.plan_id)=$2
     and not s.assigned and not s.synthetic and s.unexpired and s.availability='available'
     ${noReplacementHold('r')}
    order by l.position for update of r`,[orderId,item.lineId])).rows:[];
   const free=held.length<quantity?(await c.query(`select r.id,r.room_name,r.pin_cipher,g.id group_id,g.account_cipher
    from mirpanel_community.netflix_room_units r join mirpanel_community.netflix_room_groups g on g.id=r.group_id
    where r.delivery_id is null and to_jsonb(r)->>'legacy_assignment_id' is null and to_jsonb(r)->>'deleted_at' is null
     and to_jsonb(r)->>'sale_reservation_id' is null and coalesce(to_jsonb(r)->>'availability','available')='available' and coalesce(r.stock_ends_on,g.ends_on)>public.payment_baku_date()
     and g.created_by not like 'synthetic:%'
     ${noReplacementHold('r')}
     ${managed?'and exists(select 1 from mirpanel_community.netflix_room_sellable s where s.id=r.id)':''}
    order by g.created_at,r.room_key,r.id limit $1 for update of r skip locked`,[quantity-held.length])).rows:[];
   const rooms=[...held,...free];
   if(item.roomStock&&rooms.length!==quantity&&!await independentNetflixSales(c))
    throw fail(409,'Rezerv edilmiş Netflix otağı təhvilə hazır deyil. Ödəniş təsdiqi saxlanmadı.');
   security??=securityFactory();
   const message=(await readProductMessages(c,security,[item.productId])).get(item.productId)??'';
   for(const room of rooms){
    const account=JSON.parse(security.decryptSecret(room.account_cipher));
    const pin=JSON.parse(security.decryptSecret(room.pin_cipher));
    if(account.id!==room.group_id||pin.id!==room.id||!/^\d{4}$/.test(pin.pin))throw Error('ROOM_STOCK_REFERENCE_MISMATCH');
    const id=crypto.randomUUID();
    newlyDelivered.push(await recordDelivery(c,security,actor,orderId,id,line,1,message,
     {email:account.email,password:account.password,roomName:room.room_name,roomCode:pin.pin}));
    await c.query('update mirpanel_community.netflix_room_units set delivery_id=$2'+(managed?',sale_reservation_id=null':'')+' where id=$1',[room.id,id]);await bindRoomExpiry(c,id);
    await assertCustomerDelivery(c,security,order,{id},{room:true});
   }
   continue;
  }
  const args=[item.productId,item.sourcePlanKey,item.signature];
  const setting=(await c.query('select auto_wallet from '+S+'plans where product_id=$1 and plan_key=$2 and plan_signature=$3 for share',args)).rows[0];
  if(!setting?.auto_wallet&&!scheduled)continue;
  const free=await freeManagementClause(c);
  const units=(await c.query('select u.id,u.message_cipher from '+S+'units u where product_id=$1 and plan_key=$2 and plan_signature=$3 and delivery_id is null'+free+' order by created_at,id limit $4 for update',[...args,quantity])).rows;
  let productMessage;
  for(const unit of units){
   security??=securityFactory();
   const value=JSON.parse(security.decryptSecret(unit.message_cipher));
   if(value.id!==unit.id||JSON.stringify(value.scope)!==JSON.stringify(args)||(typeof value.message!=='string'&&(!value.account?.email||!value.account?.password)))throw Error('READY_STOCK_REFERENCE_MISMATCH');
   if(value.account&&productMessage===undefined)productMessage=(await readProductMessages(c,security,[item.productId])).get(item.productId)??null;
   if(value.account&&productMessage===null&&!scheduled)break;
   const id=crypto.randomUUID();
   newlyDelivered.push(await recordDelivery(c,security,actor,orderId,id,line,1,value.account?[productMessage,value.message].filter(Boolean).join('\n\n'):value.message,value.account));
   await c.query('update '+S+'units set delivery_id=$2 where id=$1',[unit.id,id]);
   await assertCustomerDelivery(c,security,order,{id},{requiresAccount:!!value.account});
  }
 }
 if(newlyDelivered.length){
  await recordCompletedSellerSale(c,order,[...done,...newlyDelivered]);
  sellerStockChanged();
 }
}

// Reconstruct package identity from the immutable checkout, never from today's
// catalog position/name. Missing or ambiguous evidence is not a package match.
export async function readyStockOrderItems(c,order,saved){
 saved??=(await c.query('select product_id,snapshot from mirpanel_community.shop_lines where order_id=$1 order by position',[order.id])).rows;
 const snap=order.checkout_snapshot||{};
 if(snap.influencerGift===true||snap.tokenPurchaseCount)return [];
 if(snap.cartVersion===2&&Array.isArray(snap.items))return snap.items.map(line=>{
  const matches=saved.filter(x=>x.product_id===line.productId&&
   (x.snapshot.lineId||x.product_id+':'+x.snapshot.planIndex)===(line.lineId||line.productId+':'+line.planIndex));
  const source=matches[0]?.snapshot;
  const exact=matches.length===Number(line.quantity||1)&&matches.every(x=>
   x.snapshot.signature===source.signature&&x.snapshot.sourcePlanKey===line.sourcePlanKey);
  return {...line,signature:exact?source?.signature:null,renewal:!!line.renewalOrderCode&&!line.renewalScheduleId};
 });
 if(saved.length===1)return [{...saved[0].snapshot,productId:saved[0].product_id,quantity:Number(order.quantity||1),renewal:!!saved[0].snapshot.renewal}];
 if(order.canonical_plan_id){
  const plan=(await c.query('select source_plan_key,signature from public.employee_catalog_plans where id=$1 and product_id=$2',[order.canonical_plan_id,order.product_id])).rows[0];
  if(plan)return [{productId:order.product_id,sourcePlanKey:plan.source_plan_key,signature:plan.signature,
   quantity:Number(order.quantity||snap.quantity||1),durationMonths:order.duration_months,
   renewal:!!(snap.renewal||snap.renewalOrderCode)}];
 }
 return [];
}

export const matchesReadyScope=(item,scope)=>item.productId===scope.productId&&item.sourcePlanKey===scope.planKey&&item.signature===scope.signature;
export async function readyStockWaitingScopes(c){
 const counts=new Map(),ids=await adminPendingDeliveries(c);
 if(!ids.length)return counts;
 const orders=(await c.query('select * from public.payment_orders where id=any($1::uuid[])',[ids])).rows;
 const allDone=await deliveryRecords(c,ids),saved=new Map();
 for(const row of (await c.query('select order_id,product_id,snapshot from mirpanel_community.shop_lines where order_id=any($1::uuid[]) order by order_id,position',[ids])).rows){
  if(!saved.has(row.order_id))saved.set(row.order_id,[]);saved.get(row.order_id).push(row);
 }
 for(const order of orders){
  if(!paid(order)||order.fulfillment_cancellation)continue;
  const items=await readyStockOrderItems(c,order,saved.get(order.id)||[]),done=allDone.filter(d=>d.order_id===order.id),scopes=new Set();
  items.forEach((item,line)=>{
   if(!item.renewal&&item.sourcePlanKey&&item.signature&&Number(item.quantity)>done.filter(d=>d.line_index===line).reduce((n,d)=>n+d.quantity,0))scopes.add(key(item.productId,item.sourcePlanKey,item.signature));
  });
  for(const sku of scopes)counts.set(sku,(counts.get(sku)||0)+1);
 }
 return counts;
}
export async function readyStockWaiting(c,scope){return (await readyStockWaitingScopes(c)).get(key(scope.productId,scope.planKey,scope.signature))||0;}
export async function drainReadyStock(c,securityFactory,{before,scope}={}){
 const result={orders:0,units:0,completed:0,errors:0};
 if(!await enabled(c))return result;
 await c.query('select pg_advisory_xact_lock(714025001)');
 const free=await freeManagementClause(c);
 const scheduled=(await c.query("select to_regclass('mirpanel_community.scheduled_renewals') present")).rows[0].present;
 const renewalReady=scheduled?" or exists(select 1 from mirpanel_community.scheduled_renewals r where r.product_id=u.product_id and r.plan_key=u.plan_key and r.plan_signature=u.plan_signature and r.method='new_account' and r.state='awaiting_delivery')":'';
 const ready=(await c.query('select distinct product_id,plan_key,plan_signature from '+S+'units u join '+S+'plans p using(product_id,plan_key,plan_signature) where u.delivery_id is null and (p.auto_wallet'+renewalReady+')'+free)).rows;
 const skus=new Set(ready.filter(x=>!scope||key(x.product_id,x.plan_key,x.plan_signature)===key(scope.productId,scope.planKey,scope.signature)).map(x=>key(x.product_id,x.plan_key,x.plan_signature)));
 const rooms=(await c.query("select to_regclass('mirpanel_community.netflix_room_sellable') present")).rows[0].present;
 const roomReady=(!scope||scope.productId==='netflix')&&rooms&&(await c.query('select 1 from mirpanel_community.netflix_room_sellable limit 1')).rowCount>0;
 if(!ready.length&&!roomReady)return result;
 const pending=await adminPendingDeliveries(c);
 if(!pending.length)return result;
 for(let offset=0;offset<pending.length;offset+=50){
 const candidates=(await c.query(`select o.id,o.product_id,to_jsonb(o)->>'canonical_plan_id' canonical_plan_id,o.quantity,o.duration_months,
   jsonb_build_object('cartVersion',o.checkout_snapshot->'cartVersion','influencerGift',o.checkout_snapshot->'influencerGift',
    'tokenPurchaseCount',o.checkout_snapshot->'tokenPurchaseCount','quantity',o.checkout_snapshot->'quantity',
    'renewal',o.checkout_snapshot->'renewal','renewalOrderCode',o.checkout_snapshot->'renewalOrderCode',
    'items',(select jsonb_agg(jsonb_build_object('productId',x->'productId','lineId',x->'lineId','planIndex',x->'planIndex',
     'quantity',x->'quantity','sourcePlanKey',x->'sourcePlanKey','renewalOrderCode',x->'renewalOrderCode',
     'renewalScheduleId',x->'renewalScheduleId') order by n)
     from jsonb_array_elements(case when jsonb_typeof(o.checkout_snapshot->'items')='array'
      then o.checkout_snapshot->'items' else '[]'::jsonb end) with ordinality a(x,n))) checkout_snapshot
  from public.payment_orders o where o.id=any($1::uuid[])
  and ($2::timestamptz is null or (o.created_at,o.id)<($2::timestamptz,$3::uuid))
  order by o.created_at,o.id limit 50`,[pending.slice(offset,offset+50),before?.created_at||null,before?.id||null])).rows;
 const saved=new Map();
 for(const row of (await c.query(`select order_id,product_id,jsonb_build_object('lineId',snapshot->'lineId','planIndex',snapshot->'planIndex',
  'signature',snapshot->'signature','sourcePlanKey',snapshot->'sourcePlanKey','renewal',snapshot->'renewal') snapshot
  from mirpanel_community.shop_lines where order_id=any($1::uuid[]) order by order_id,position`,[candidates.map(x=>x.id)])).rows){
  if(!saved.has(row.order_id))saved.set(row.order_id,[]);
  saved.get(row.order_id).push(row);
 }
 for(const candidate of candidates){
  await c.query('savepoint ready_stock_order');
  try{
   const items=await readyStockOrderItems(c,candidate,saved.get(candidate.id)||[]);
   if(!items.some(item=>!item.renewal&&item.sourcePlanKey&&item.signature&&
    (skus.has(key(item.productId,item.sourcePlanKey,item.signature))||roomReady&&item.productId==='netflix'))){
    await c.query('release savepoint ready_stock_order');continue;
   }
   const order=(await c.query(`select o.id,o.status,o.payment_confirmed,to_jsonb(o)->'fulfillment_cancellation' as fulfillment_cancellation,
    o.product_id,to_jsonb(o)->>'canonical_plan_id' canonical_plan_id,o.quantity,o.duration_months,o.checkout_snapshot
    from public.payment_orders o where o.id=$1 for update`,[candidate.id])).rows[0];
   if(!order||!paid(order)||order.fulfillment_cancellation){await c.query('release savepoint ready_stock_order');continue;}
   const prior=await deliveryRecords(c,[order.id]);
   const fullItems=await readyStockOrderItems(c,order);
   if(fullItems.length)await allocateReadyStock(c,securityFactory,order.id,fullItems,'stock:auto',{backlog:false,scope});
   const after=await deliveryRecords(c,[order.id]);
   const added=after.length-prior.length;
   if(added){result.orders++;result.units+=added;if(!await adminPendingDeliveries(c,[order.id]).then(x=>x.length))result.completed++;}
   await c.query('release savepoint ready_stock_order');
  }catch{
   await c.query('rollback to savepoint ready_stock_order');await c.query('release savepoint ready_stock_order');
   result.errors++;
   console.warn('READY_STOCK_QUEUE_ORDER_RETRY',candidate.id);
  }
 }
 }
 return result;
}

export async function approveCardWithReadyStock(pool,security,orderId,duration,actor,employeeEnabled){
 const c=await pool.connect();
 let deliveryPending, result;
 try{
  await c.query('begin');
  await c.query('select pg_advisory_xact_lock(714025001)');
  // Call the same approval RPC as before. It owns the existing card/stock locks
  // and rechecks receipt/approval constraints before anything is allocated.
  const rpc=employeeEnabled?'employee_approve_direct':'approve_payment_order_v7';
  result=(await c.query('select public.'+rpc+'($1,$2,$3) value',[orderId,duration,actor])).rows[0].value;
  if(!result.idempotent&&result.status==='approved'){
   const order=(await c.query(`select o.checkout_snapshot,o.quantity from public.payment_orders o
     where o.id=$1 and o.payment_source='card'
       and exists(select 1 from mirpanel_community.community_order_owners u where u.order_id=o.id)`,[orderId])).rows[0];
   // Approval timestamps are also used by historical card orders. Mark new
   // account-bound payments explicitly so manual delivery remains in the queue.
   if(order)await c.query('update public.payment_orders set payment_confirmed=true where id=$1 and payment_confirmed is not true',[orderId]);
   if(order){
    const snap=order.checkout_snapshot||{};
    const saved=(await c.query('select product_id,snapshot from mirpanel_community.shop_lines where order_id=$1 order by position',[orderId])).rows;
    const items=snap.cartVersion===2&&Array.isArray(snap.items)?snap.items.map(line=>{
     const source=saved.find(x=>x.product_id===line.productId&&(x.snapshot.lineId||x.product_id+':'+x.snapshot.planIndex)===(line.lineId||line.productId+':'+line.planIndex))?.snapshot;
     return {...line,signature:source?.signature,renewal:!!line.renewalOrderCode};
    }):saved.length===1?[{...saved[0].snapshot,productId:saved[0].product_id,quantity:order.quantity,renewal:!!saved[0].snapshot.renewal}]:[];
    await allocateReadyStock(c,()=>security,orderId,items,'card:auto');
   }
  }
  deliveryPending=result.status==='approved'&&(await adminPendingDeliveries(c,[orderId])).length>0;
  await c.query('commit');
 }catch(error){await c.query('rollback');throw error;}finally{c.release();}
 if(deliveryPending&&!result.idempotent)void sellerOrderCommitted(pool,{orderId});
 return {...result,deliveryPending};
}
