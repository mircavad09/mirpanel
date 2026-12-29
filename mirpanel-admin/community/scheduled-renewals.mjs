import {termsInfo,acceptsTerms} from '../cart-drafts.mjs';
import {validateDetails} from './public/checkout-fields.js';
import fs from 'node:fs';
import {ensureSchema} from './schema-setup.mjs';
import crypto from 'node:crypto';
import {subscriptionReminderEntries,subscriptionPeriod} from './subscriptions.mjs';
import {planKey,parseMoneyCents} from '../payment-profit.mjs';
import {signature} from '../employee-security.mjs';
import {userPriceSignature} from './user-price-key.mjs';
import {postLedger} from '../shop.mjs';
import {allocateReadyStock,readyStockOrderItems} from './ready-stock.mjs';
import {renewalDueAt} from './renewal-contract.mjs';
import {safeCalendarDate,shiftCalendarDays} from '../payment-order-lifecycle.mjs';
import {readyDeliverySnapshot} from './ready-stock-availability.mjs';
import {inventoryAvailability} from '../../inventory-availability.mjs';
import {renewalProductAllowed} from './renewal-product.mjs';
import {renewalExpiryEvidence} from './renewal-expiry-evidence.mjs';
export {renewalProductAllowed} from './renewal-product.mjs';
const T='mirpanel_community.scheduled_renewals',BALANCE='635fc131-b9a4-4c93-9dc3-9fd25bfd25e0';
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const fail=(status,message)=>Object.assign(Error(message),{status});
export async function ensureScheduledRenewals(pool){
 await ensureSchema(pool,'scheduled-renewals-v1',fs.readFileSync(new URL('./scheduled-renewals.sql',import.meta.url),'utf8'),{adopt:`
 select to_regclass('mirpanel_community.scheduled_renewal_due') is not null
 and exists(select 1 from pg_attribute where attrelid=to_regclass('mirpanel_community.scheduled_renewals') and attname='source_order_id' and not attnotnull and not attisdropped)
 and exists(select 1 from pg_trigger where tgrelid=to_regclass('public.payment_orders') and tgname='scheduled_renewal_cancelled' and tgenabled<>'D')
 and exists(select 1 from pg_trigger where tgrelid=to_regclass('mirpanel_community.customer_order_deliveries') and tgname='scheduled_renewal_delivered' and tgenabled<>'D') installed`});
 await ensureSchema(pool,'scheduled-renewal-hold',fs.readFileSync(new URL('./renewal-hold.sql',import.meta.url),'utf8'));
}
async function transaction(pool,fn){const c=await pool.connect();try{await c.query('begin');await c.query('select pg_advisory_xact_lock(714025001)');const v=await fn(c);await c.query('commit');return v;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
export const renewalLabels={authorized:'Balansdan avtomatik yenilənməyə razılıq verilib',paid_waiting:'Ödənilib — yenilənmə tarixi gözlənilir',needs_funds:'Balans kifayət etmir',awaiting_delivery:'Ödənilib — hesab təhvili gözlənilir',delivered:'Yeniləndi',cancelled:'Ləğv edilib',blocked:'Operator yoxlaması tələb olunur'};
const defaultMethod=(p,plan)=>p.id==='netflix'||plan?.accountType==='ready_account'||plan?.deliveryType==='ready_account'?'new_account':'operator';
const planLabel=plan=>plan.label||plan.name||(subscriptionPeriod(plan)?.count+(subscriptionPeriod(plan)?.unit==='days'?' gün':' ay'));
async function planEnabled(c,p,index){
 const rows=(await c.query('select public.inventory_snapshot() inventory')).rows[0].inventory;
 const available=inventoryAvailability(p,rows.find(r=>r.productId===p.id));
 // Paid future work is allowed to wait for stock, not to bypass an admin pause.
 return !available.salesDisabled&&available.plans[index]?.active===true;
}
const publicRow=r=>({id:r.id,sourceId:r.source_id,sourceOrderCode:r.source_order_code,productId:r.product_id,title:r.snapshot.title,plan:r.snapshot.planName,cents:Number(r.cents),dueAt:r.due_at,expiresAt:r.expires_at,state:r.state,status:r.state==='delivered'&&r.method==='new_account'?r.snapshot.title+' üçün yeni '+r.period_count+(r.period_unit==='days'?' günlük':' aylıq')+' hesab təqdim edildi':renewalLabels[r.state],reason:r.reason,mode:r.mode,method:r.method,orderId:r.new_order_id,orderCode:r.new_order_code,deliveredAt:r.delivered_at});
const privateRenewalRow=r=>({productId:r.productId,title:r.title,plan:r.plan,sourceOrderCode:r.sourceOrderCode,
 orderCode:r.orderCode??null,dueAt:r.dueAt,expiresAt:r.expiresAt??null,state:r.state,status:r.status,
 periodUnit:r.periodUnit??null,periodCount:r.periodCount??null,method:r.method??null,paidAt:r.paidAt??null,
 image:r.image??null,stockAvailable:r.stockAvailable===true});
async function event(c,r,type,message){await c.query('insert into mirpanel_community.renewal_events(renewal_id,event,message) values($1,$2,$3) on conflict do nothing',[r.id,type,message]);}
export async function renewalMethod(c,p,plan,index){
 if(!renewalProductAllowed(p,plan))return 'disabled';
 const key=planKey(plan,index),rows=(await c.query("select method,plan_key from mirpanel_community.renewal_policies where product_id=$1 and plan_key in ($2,'*') order by (plan_key='*')",[p.id,key])).rows;
 if(rows[0]?.method)return rows[0].method;
 const relation=(await c.query("select to_regclass('mirpanel_community.ready_stock_plans') name")).rows[0]?.name;
 const stocked=relation&&(await c.query('select 1 from mirpanel_community.ready_stock_plans where product_id=$1 and plan_key=$2 and plan_signature=$3',[p.id,key,signature(plan)])).rowCount;
 return stocked?'new_account':defaultMethod(p,plan);
}
async function paidSourceEvidence(c,{user,id=null,code,product,line=1,unit=1,saved,sourceId}){
 const index=Number(line)-1;
 if(!Number.isSafeInteger(index)||index<0||index>99||!user||(!id&&!code)||(id&&!uuid(id)))return null;
 const row=(await c.query(`select o.id,o.service_expires_on::text saved,o.duration_months,o.plan_name,o.quantity,
  coalesce(o.checkout_snapshot->'items'->$4::int,o.checkout_snapshot) item,
  (select min(d.delivered_at) from mirpanel_community.customer_order_deliveries d
    where d.order_id=o.id and d.line_index=$4 and left(coalesce(d.actor,''),20)<>'credentials-invalid:') first_delivery,
  (select max(((r.expires_at at time zone 'Asia/Baku')-interval '1 microsecond')::date)::text from ${T} r
    where r.user_id=$1 and r.product_id=$5 and r.state='delivered' and
     (r.new_order_id=o.id or r.source_id=$6::uuid and r.source_line=$4+1 and r.source_unit=$7::int and r.method='extend_existing')) chain
  from public.payment_orders o join mirpanel_community.community_order_owners u on u.order_id=o.id
  where u.user_id=$1 and ($2::uuid is null or o.id=$2) and ($3::text is null or o.order_code::text=$3)
  and (o.payment_confirmed or o.status='completed') and o.status not in ('rejected','cancelled','expired')
  and jsonb_typeof(to_jsonb(o)->'fulfillment_cancellation') is distinct from 'object'
  and coalesce(o.checkout_snapshot->'items'->$4::int->>'productId',o.checkout_snapshot->>'productId',o.product_id)=$5
  limit 2`,[user,id,code||null,index,product,uuid(sourceId)?sourceId:null,Number(unit)||1])).rows;
 if(row.length!==1)return null;
 const o=row[0],item=o.item||{};
 // For multi-unit orders the first line delivery need not belong to this unit.
 const singleUnit=Number(item.quantity??o.quantity??1)===1&&Number(unit)===1;
 const stored=[saved,singleUnit?o.saved:null].map(safeCalendarDate).filter(Boolean).sort().at(-1);
 return {sourceOrder:o.id,...renewalExpiryEvidence({saved:stored,deliveries:singleUnit?[o.first_delivery]:[],chain:o.chain,
  period:subscriptionPeriod({durationMonths:item.durationMonths??o.duration_months,durationDays:item.durationDays,label:item.planName??o.plan_name})})};
}
export async function renewalExpiryDryRun(pool,{now=Date.now()}={}){
 const c=await pool.connect();
 try{
  await c.query('begin isolation level repeatable read read only');
  const {rows}=await c.query(`select o.order_code::text code,u.user_id,mb.member_number customer_number,
   coalesce(line.item->>'productId',r.product_id,o.product_id) product,
   coalesce(line.item->>'previousOrderCode',line.item->>'renewalOrderCode',r.source_order_code) source_code,
   coalesce(line.item->>'previousSubscriptionId',line.item->>'renewalSourceId',r.source_id::text) source_id,
   coalesce(line.item->>'renewalSourceLine',r.source_line::text,'1') source_line,
   coalesce(line.item->>'renewalSourceUnit',r.source_unit::text,'1') source_unit,
   coalesce(line.item->>'renewalBaseExpiresOn',r.base_expires_on::text) saved
   from public.payment_orders o join mirpanel_community.community_order_owners u on u.order_id=o.id
   left join mirpanel_community.community_member_numbers mb on mb.user_id=u.user_id
   left join ${T} r on r.new_order_id=o.id
   left join lateral jsonb_array_elements(case when jsonb_typeof(o.checkout_snapshot->'items')='array'
    then o.checkout_snapshot->'items' else '[]'::jsonb end) line(item) on true
   where o.payment_confirmed and o.status in ('approved','reviewing','new_receipt_requested')
   and jsonb_typeof(to_jsonb(o)->'fulfillment_cancellation') is distinct from 'object'
   and coalesce(o.checkout_snapshot#>>'{epointPayment,fulfillmentHold}','false')='false'
   and (r.state in ('paid_waiting','awaiting_delivery') or r.id is null and line.item->>'renewalKind' in ('existing','new-account','netflix-new'))
   and not exists(select 1 from mirpanel_community.customer_order_deliveries d where d.order_id=o.id)
   order by o.order_code`);
  const decisions=[];
  for(const r of rows){
   const evidence=await paidSourceEvidence(c,{user:r.user_id,product:r.product,code:r.source_code,
    line:r.source_line,unit:r.source_unit,saved:r.saved,sourceId:r.source_id});
   const dates=evidence?.dates||{saved:safeCalendarDate(r.saved)||null,delivery:null,chain:null};
   const lastPaidOn=Object.values(dates).filter(Boolean).sort().at(-1)||null;
   const decision=renewalExpiryEvidence({saved:lastPaidOn,now});
   decisions.push({code:r.code,product:r.product,customerNumber:r.customer_number,sourceCode:r.source_code,
    dates,releaseAt:decision.releaseAt,queue:decision.queue,conflict:evidence?.conflict===true});
  }
  await c.query('commit');return decisions;
 }catch(error){await c.query('rollback').catch(()=>{});throw error;}finally{c.release();}
}
export async function renewalQuote(c,user,catalog,input){
 if(!uuid(input.sourceId)||!Number.isInteger(input.planIndex))throw fail(400,'Abunəlik və paket seçin.');
 const source=(await subscriptionReminderEntries(c,[user],input.sourceId))[0];
 if(source?.planStopped)throw fail(409,'Plan dayandırılıb.');
 if(!source?.expiresOn||!source.orderId||source.days<0)throw fail(409,'Abunəlik artıq bitib və ya müddəti müəyyən edilməyib.');
 if(['reserved','pending','preparing','renewal_waiting'].includes(source.renewalStatus))throw fail(409,'Bu abunəlik üçün yeniləmə artıq davam edir.');
 const p=catalog.products.find(p=>p.id===source.productId&&p.active!==false),plan=p?.plans?.[input.planIndex];
 if(!plan||plan.active===false||!await planEnabled(c,p,input.planIndex))throw fail(409,'Paket hazırda aktiv deyil.');
 const period=subscriptionPeriod(plan),method=await renewalMethod(c,p,plan,input.planIndex);
 if(!period||method==='disabled')throw fail(409,'Bu paket üçün yenilənmə bağlıdır.');
 let cents=parseMoneyCents(plan.price,{allowEmpty:false});
 const special=(await c.query('select cents from mirpanel_community.user_special_prices where user_id=$1 and product_id=$2 and plan_key=$3 and plan_signature=$4 and exists(select 1 from mirpanel_community.user_controls_release where id and enabled) and exists(select 1 from mirpanel_community.user_seller_settings where user_id=$1 and enabled)',[user,p.id,planKey(plan,input.planIndex),userPriceSignature(plan)])).rows[0];
 if(special)cents=Number(special.cents);if(!Number.isSafeInteger(cents)||cents<=0)throw fail(409,'Yenilənmə qiyməti əlçatan deyil.');
 // Newly delivered scheduled services have exact timestamps. Legacy sources keep
 // their saved Baku calendar expiry; never rewrite historical entitlements.
 const previous=(await c.query(`select expires_at from ${T} where (new_order_id=$1 or source_id=$2 and method='extend_existing') and state='delivered' order by expires_at desc limit 1`,[source.orderId,source.id])).rows[0];
 const timing=await paidSourceEvidence(c,{user,id:source.orderId,product:source.productId,line:source.sourceLine,unit:source.sourceUnit,saved:source.expiresOn,sourceId:source.id});
 const dueAt=timing?.releaseAt||previous?.expires_at||source.expiresAt;
 if(!dueAt)throw fail(409,'Bitmə saatı dəqiqləşdirilməlidir.');
 return {source,p,plan,period,method,cents,dueAt,termsInfo:termsInfo(p,plan,input.planIndex),label:planLabel(plan),key:planKey(plan,input.planIndex),signature:signature(plan)};
}
async function charge(c,r){
 if(r.checkout_id)return;
 const checkout=crypto.randomUUID(),hash=crypto.createHash('sha256').update('scheduled:'+r.user_id).digest('hex');
 await c.query(`insert into mirpanel_community.shop_checkouts(id,owner_hash,user_id,request_id,mode,method_id,input,total_cents,state,expires_at,submitted_at,model_version) values($1,$2,$3,$4,'wallet',$5,$6,$7,'submitted',clock_timestamp()+interval '10 years',clock_timestamp(),2)`,[checkout,hash,r.user_id,r.id,BALANCE,{scheduledRenewalId:r.id},r.cents]);
 await postLedger(c,{actor:r.user_id,user:r.user_id,key:checkout,cents:-Number(r.cents),kind:'purchase_debit',reason:'Müddət bitəndə icra ediləcək yenilənmə üçün ödəniş'});
 await c.query(`update ${T} set checkout_id=$2,paid_at=clock_timestamp(),state='paid_waiting',reason=null where id=$1`,[r.id,checkout]);r.checkout_id=checkout;r.state='paid_waiting';
 await event(c,r,'paid',renewalLabels.paid_waiting);
}
export async function scheduleRenewal(pool,user,catalog,input,{security}={}){
 await ensureScheduledRenewals(pool);
 if(!uuid(input.requestId)||!['prepaid','auto_wallet'].includes(input.mode)||input.consent!==true)throw fail(400,'Yenilənmə üsulunu və razılığınızı təsdiqləyin.');
 return transaction(pool,async c=>{
  const old=(await c.query(`select * from ${T} where user_id=$1 and request_id=$2`,[user,input.requestId])).rows[0];
  if(old){if(old.source_id!==input.sourceId||old.plan_index!==input.planIndex||old.mode!==input.mode||Number(old.cents)!==input.expectedCents)throw fail(409,'Təkrar sorğunun məlumatları uyğun deyil.');if(old.snapshot.detailsTag&&(!security||old.snapshot.detailsTag!==security.hashToken('scheduled-details:'+JSON.stringify(validateDetails(old.snapshot.fields||[],input.values)))))throw fail(409,'Təkrar sorğunun məlumatları uyğun deyil.');return publicRow(old);}
  if(!(await c.query('select enabled from mirpanel_community.shop_release where id')).rows[0]?.enabled)throw fail(503,'Balans xidməti hazırda əlçatan deyil.');
  const q=await renewalQuote(c,user,catalog,input);
  if(q.cents!==input.expectedCents||String(input.expectedDueAt)!==new Date(q.dueAt).toISOString())throw fail(409,'Qiymət və ya başlanğıc tarixi dəyişib. Yenidən yoxlayın.');
  if((await c.query(`select 1 from ${T} where source_id=$1 and base_expires_on=$2 and state<>'cancelled'`,[input.sourceId,q.source.expiresOn])).rowCount)throw fail(409,'Bu müddət üçün yenilənmə artıq qeydə alınıb.');
  let values;try{values=validateDetails(q.termsInfo.fields,input.values);}catch(e){throw fail(400,e.message);}if((q.termsInfo.confirmationEnabled||q.termsInfo.fields.length)&&!acceptsTerms(q.termsInfo,input.termsVersion))throw fail(409,'Paketin şərtləri dəyişib. Yenidən təsdiqləyin.');if(Object.keys(values).length&&!security)throw fail(503,'Təhlükəsiz məlumat saxlama xidməti əlçatan deyil.');
  const snap={fields:q.termsInfo.fields,termsVersion:q.termsInfo.termsVersion,...(security?{detailsTag:security.hashToken('scheduled-details:'+JSON.stringify(values))}:{}),...(Object.keys(values).length?{detailsCipher:security.encryptSecret(JSON.stringify(values))}:{}),title:q.p.title,planName:q.label,image:q.p.image||'',unitCents:q.cents,sourcePlanKey:q.key,duration:q.period.unit==='months'?q.period.count:null,durationMonths:q.period.unit==='months'?q.period.count:null,...(q.period.unit==='days'?{durationDays:q.period.count}:{}),quantity:1,productId:q.p.id,planIndex:input.planIndex};
  // LEG/RGA assignments are proven entitlements but not payment_orders rows.
  // Keep their real source identity/code, without inventing an old sale.
  const savedSource=(await c.query("select id,to_jsonb(o)->>'plan_stopped_at' stopped from public.payment_orders o where id=$1 for share",[q.source.orderId])).rows[0];
  if(savedSource?.stopped)throw fail(409,'Plan dayandırılıb.');
  const sourceOrder=savedSource?.id||null;
  const r=(await c.query(`insert into ${T}(id,user_id,request_id,source_id,source_order_id,source_order_code,source_line,source_unit,base_expires_on,due_at,product_id,plan_key,plan_index,plan_signature,snapshot,period_unit,period_count,method,mode,cents,consent_at,state) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,clock_timestamp(),'authorized') returning *`,[crypto.randomUUID(),user,input.requestId,input.sourceId,sourceOrder,q.source.orderCode,q.source.sourceLine||1,q.source.sourceUnit||1,q.source.expiresOn,q.dueAt,q.p.id,q.key,input.planIndex,q.signature,snap,q.period.unit,q.period.count,q.method,input.mode,q.cents])).rows[0];
  await event(c,r,'authorized',input.mode==='auto_wallet'?'Müştəri yalnız bu yenilənmə üçün göstərilən məbləğin müddət bitəndə balansdan tutulmasına razılıq verdi.':'Müştəri əvvəlcədən ödənişi təsdiqlədi.');
  if(input.mode==='prepaid')await charge(c,r);
  return publicRow(r);
 });
}
export async function listScheduledRenewals(pool,user){await ensureScheduledRenewals(pool);return (await pool.query(`select r.*,o.order_code new_order_code from ${T} r left join public.payment_orders o on o.id=r.new_order_id where r.user_id=$1 order by r.created_at desc limit 200`,[user])).rows.map(publicRow);}
export async function cancelScheduledRenewal(pool,user,id){
 await ensureScheduledRenewals(pool);if(!uuid(id))throw fail(400,'Yenilənmə seçin.');
 return transaction(pool,async c=>{const r=(await c.query(`select * from ${T} where id=$1 and user_id=$2 for update`,[id,user])).rows[0];if(!r)throw fail(404,'Yenilənmə tapılmadı.');if(r.state==='cancelled')return publicRow(r);if(r.new_order_id)throw fail(409,'Sifariş artıq yaradılıb. Qalan təhvil üçün operatorun mövcud ləğv qaydasından istifadə edin.');
 if(r.checkout_id){await postLedger(c,{actor:user,user,key:r.id,cents:Number(r.cents),kind:'purchase_refund',reason:'Planlaşdırılmış yenilənmənin ləğvi'});await c.query("update mirpanel_community.shop_checkouts set state='cancelled' where id=$1",[r.checkout_id]);}
 await c.query(`update ${T} set state='cancelled',reason=null where id=$1`,[id]);await event(c,r,'cancelled','Yenilənmə ləğv edildi; tutulmuş məbləğ varsa balansa qaytarıldı.');r.state='cancelled';return publicRow(r);});
}
async function createOrder(c,r,{early=false}={}){
 const checkout=r.checkout_id,order=crypto.randomUUID(),key=crypto.randomUUID();
 const code=(await c.query('update public.payment_order_number_counter set last_number=last_number+1 where id=true returning last_number::text n')).rows[0]?.n;if(!code)throw Error('RENEWAL_ORDER_NUMBER_UNAVAILABLE');
 const parent=(await c.query("insert into public.payment_reservations(method_id,product_id,plan_id,amount,currency,idempotency_key,checkout_key,expires_at) values($1,'__cart__','cart',$2,'AZN',$3,$4,clock_timestamp()+interval '20 minutes') returning id,expires_at",[BALANCE,Number(r.cents)/100,crypto.randomUUID(),key])).rows[0];
 await c.query("update mirpanel_community.shop_checkouts set state='reserved',main_reservation_id=$2,main_checkout_key=$3,expires_at=$4 where id=$1",[checkout,parent.id,key,parent.expires_at]);
 await c.query("select set_config('mirpanel.inventory_required','',true)");
 const childKey=crypto.randomUUID(),child=(await c.query("insert into public.payment_reservations(method_id,product_id,plan_id,amount,currency,idempotency_key,checkout_key,expires_at,capacity_shadow,cart_parent_reservation_id) values($1,$2,$3,$4,'AZN',$5,$6,(select expires_at from public.payment_reservations where id=$7),true,$7) returning id",[BALANCE,r.product_id,String(r.plan_index),Number(r.cents)/100,crypto.randomUUID(),childKey,parent.id])).rows[0].id;
 const item={...r.snapshot,renewalScheduleId:r.id,previousOrderCode:r.source_order_code,...(r.method==='extend_existing'?{renewalOrderCode:r.source_order_code,renewalSourceLine:r.source_line,renewalSourceUnit:r.source_unit}:{})};
 // Manual/operator work must never be silently fulfilled from ready stock.
 if(early||r.method!=='new_account')delete item.sourcePlanKey;
 await c.query('insert into mirpanel_community.shop_lines(checkout_id,position,reservation_id,checkout_key,product_id,plan_id,title,plan_name,image,unit_cents,snapshot) values($1,0,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[checkout,child,childKey,r.product_id,String(r.plan_index),item.title,item.planName,item.image,r.cents,{...item,signature:r.plan_signature}]);
 await c.query("insert into public.payment_orders(id,order_code,reservation_id,method_id,product_id,product_title,plan_id,plan_name,amount,currency,consent_accepted,payment_source,payment_confirmed,quantity,checkout_snapshot) values($1,$2,$3,$4,'__cart__',$5,'cart',$6,$7,'AZN',true,'wallet',true,1,$8)",[order,code,parent.id,BALANCE,item.title,item.planName,Number(r.cents)/100,{cartVersion:2,cartGroupId:checkout,scheduledRenewalId:r.id,previousOrderCode:r.source_order_code,items:[item]}]);
 await c.query('insert into mirpanel_community.community_order_owners(order_id,user_id) values($1,$2)',[order,r.user_id]);
 const hash=(await c.query('select owner_hash from mirpanel_community.shop_checkouts where id=$1',[checkout])).rows[0].owner_hash;
 await c.query('insert into public.browser_order_owners(order_id,token_hash) values($1,$2)',[order,hash]);
 await c.query('update mirpanel_community.shop_lines set order_id=$2 where checkout_id=$1',[checkout,order]);
 await c.query("update public.payment_reservations set status='reviewing' where id=any($1::uuid[])",[[parent.id,child]]);
 await c.query("update mirpanel_community.shop_checkouts set state='submitted',order_id=$2 where id=$1",[checkout,order]);
 await c.query(`update ${T} set new_order_id=$2,state='awaiting_delivery',reason=null where id=$1`,[r.id,order]);
 if(r.method==='extend_existing')await c.query('insert into mirpanel_community.subscription_renewals(checkout_id,source_id,user_id,order_id,line_index,base_expires_on,period_unit,period_count) values($1,$2,$3,$4,0,$5,$6,$7)',[checkout,r.source_id,r.user_id,order,r.base_expires_on,r.period_unit,r.period_count]);
 await event(c,r,'order_created','Ödənilib — hesab təhvili gözlənilir. Yeni sifariş № '+code);
 await c.query("insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata) values('system','scheduled-renewal','renewal.order_created','order',$1,$2)",[order,{renewalId:r.id,previousOrderCode:r.source_order_code}]);
 return {order,item};
}

// A paid checkout already has an order and debit/provider settlement. Attach
// fulfillment to that order without creating a second one or moving any money.
export async function attachPaidCheckout(c,catalog,orderId,{allowHistorical=false,actor='scheduled-renewal'}={}){
 const order=(await c.query(`select o.*,u.user_id,g.id checkout,g.request_id
  from public.payment_orders o join mirpanel_community.community_order_owners u on u.order_id=o.id
  join mirpanel_community.shop_checkouts g on g.order_id=o.id and g.user_id=u.user_id and g.state='submitted'
  where o.id=$1 and o.payment_confirmed and o.status in ('approved','reviewing','new_receipt_requested')
  and jsonb_typeof(to_jsonb(o)->'fulfillment_cancellation') is distinct from 'object'
  and coalesce(o.checkout_snapshot#>>'{epointPayment,fulfillmentHold}','false')='false'
  and not exists(select 1 from ${T} r where r.new_order_id=o.id)
  and not exists(select 1 from mirpanel_community.customer_order_deliveries d where d.order_id=o.id)
  for update of o`,[orderId])).rows[0];
 const saved=order?.checkout_snapshot?.items?.[0];
 if(!saved||order.checkout_snapshot.items.length!==1||saved.quantity!==1||(!allowHistorical&&saved.paidRenewalSchedule!==true))return null;
 const fresh=saved.renewalKind==='netflix-new'&&saved.netflixPurchase===true;
 if(!fresh&&!['existing','new-account'].includes(saved.renewalKind))return null;
 const sourceId=fresh?saved.previousSubscriptionId:saved.renewalSourceId;
 const fromCode=fresh?saved.previousOrderCode:saved.renewalOrderCode;
 const base=safeCalendarDate(saved.renewalBaseExpiresOn);
 const contract=saved.renewalHoldContract;
 if(!uuid(sourceId)||!fromCode)return null;
 const timing=await paidSourceEvidence(c,{user:order.user_id,code:String(fromCode),product:saved.productId,line:saved.renewalSourceLine,
  unit:saved.renewalSourceUnit,saved:base,sourceId});
 const chosen=timing?.lastPaidOn||base;
 if(!chosen||(!timing?.releaseAt&&!contract&&/conflict|changed/.test(saved.renewalTimeSource||'')))return null;
 const due=timing?.releaseAt||(contract?shiftCalendarDays(chosen,1)+'T00:00:00+04:00':
  renewalDueAt(saved.renewalDueAt)||shiftCalendarDays(chosen,1)+'T00:00:00+04:00');
 const [item]=await readyStockOrderItems(c,order);
 if(!item?.signature||!item.sourcePlanKey)return null;
 const p=catalog?.products.find(p=>p.id===item.productId),index=contract?saved.planIndex:p?.plans?.findIndex((plan,i)=>planKey(plan,i)===item.sourcePlanKey&&signature(plan)===item.signature),plan=index>=0?p?.plans?.[index]:null;
 const period=contract?.period||subscriptionPeriod(plan);
 if(!period)return null;
 const policy=contract?.method||await renewalMethod(c,p,plan,index);
 if(policy==='disabled')return null;
 // Existing-account contracts retain their operator/extension semantics.
 const method=contract||fresh||saved.scheduledNewAccount===true?policy==='new_account'?'new_account':'operator':policy==='operator'?'operator':'extend_existing';
 const sourceOrder=timing?.sourceOrder||null;
 const active=contract&&(await c.query('select $1::timestamptz<=clock_timestamp() due',[due])).rows[0].due;
 const state=active?'awaiting_delivery':'paid_waiting';
 const r=(await c.query(`insert into ${T}(id,user_id,request_id,source_id,source_order_id,source_order_code,source_line,source_unit,base_expires_on,due_at,
  product_id,plan_key,plan_index,plan_signature,snapshot,period_unit,period_count,method,mode,cents,consent_at,checkout_id,new_order_id,paid_at,state)
  values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,'prepaid',$19,$20,$21,$22,clock_timestamp(),$23)
  on conflict do nothing returning *`,[crypto.randomUUID(),order.user_id,order.request_id,sourceId,sourceOrder,String(fromCode),saved.renewalSourceLine||1,saved.renewalSourceUnit||1,
  base||chosen,due,item.productId,item.sourcePlanKey,index,item.signature,saved,period.unit,period.count,method,Math.round(Number(order.amount)*100),order.created_at,order.checkout,order.id,state])).rows[0];
 if(!r)return null;
 await c.query(`update public.payment_orders set checkout_snapshot=jsonb_set(checkout_snapshot,'{items,0,renewalScheduleId}',to_jsonb($2::text))
  || jsonb_build_object('scheduledRenewalQueueState',$4::text,'scheduledRenewalDueAt',$3::text,'scheduledRenewalLastPaidOn',$5::text) where id=$1`,[order.id,r.id,new Date(due).toISOString(),state,chosen]);
 if(contract||Object.hasOwn(order,'fulfillment_hold'))await c.query("update public.payment_orders set fulfillment_hold=case when $2='paid_waiting' then 'renewal_scheduled' else null end,release_at=$3,renewal_of=$4 where id=$1",[order.id,state,due,sourceOrder||sourceId]);
 await event(c,r,'paid_checkout_linked','Ödənilmiş mövcud sifariş yenilənməyə bağlandı.');
 await c.query(`insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata)
  values($1,$2,'renewal.paid_checkout_linked','order',$3,$4)`,[allowHistorical?'admin':'system',actor,order.id,{renewalId:r.id,
   ...(timing?.conflict?{expiryEvidence:timing.dates,lastPaidOn:chosen,reason:'later-paid-day'}:{})}]);
 return r;
}
export async function releaseScheduledRenewal(pool,catalog,securityFactory,id,{early=false,actor,connection}={}){
  if(early&&!actor)throw fail(403,'Yalnız sahib üçün.');
  const release=async c=>{
   if(early&&!(await c.query('select 1 from mirpanel_community.owner_identity where id and user_id=$1 for share',[actor])).rowCount)throw fail(403,'Yalnız sahib üçün.');
   const r=(await c.query(`select *,due_at<=clock_timestamp() as due from ${T} where id=$1 for update`,[id])).rows[0];
   if(!r||!['authorized','paid_waiting','needs_funds'].includes(r.state))return;
   if(early&&r.snapshot.renewalHoldContract&&!r.due)throw fail(409,'Yeniləmənin icra vaxtı hələ çatmayıb.');
   if(r.snapshot.renewalHoldContract&&r.new_order_id){
    const ready=(await c.query("select 1 from public.payment_orders where id=$1 and fulfillment_hold='renewal_scheduled' and release_at<=clock_timestamp() for update",[r.new_order_id])).rowCount;
    if(!ready)return;
   }
   if(early&&(!r.checkout_id||r.state!=='paid_waiting'))throw fail(409,'Yalnız ödənilmiş yenilənməni vaxtından əvvəl köçürmək olar.');
   if(!early&&!r.due)return;
   const allowed=(await c.query('select u."emailVerified",coalesce(p.blocked,false) and (p.ban_until is null or p.ban_until>clock_timestamp()) blocked from mirpanel_community."user" u left join mirpanel_community.community_profiles p on p.user_id=u.id where u.id=$1',[r.user_id])).rows[0];
   if(!allowed?.emailVerified||allowed.blocked){
    if(early)throw fail(409,'Hesabın giriş icazəsi yoxlanmalıdır.');
    await c.query(`update ${T} set reason='Hesabın giriş icazəsi yoxlanmalıdır' where id=$1`,[id]);return;
   }
   const p=catalog.products.find(p=>p.id===r.product_id&&p.active!==false),index=p?.plans?.findIndex((plan,i)=>planKey(plan,i)===r.plan_key&&signature(plan)===r.plan_signature),plan=index>=0?p.plans[index]:null;
   const period=plan&&subscriptionPeriod(plan);
   const exactPlan=!!plan&&period?.unit===r.period_unit&&period?.count===r.period_count;
   const policyAllows=exactPlan&&await renewalMethod(c,p,plan,index)!=='disabled';
   if(!r.checkout_id&&(!policyAllows||!await planEnabled(c,p,index))){
    if(early)throw fail(409,'Məhsul/paket dəyişib və ya yenilənmə bağlıdır.');
    await c.query(`update ${T} set reason='Məhsul/paket dəyişib və ya yenilənmə bağlıdır' where id=$1`,[id]);await event(c,r,'configuration','Paket sazlaması dəyişib. Operator yoxlaması lazımdır; əlavə pul tutulmayıb.');return;
   }
   if(exactPlan)r.plan_index=index;
   if(!r.checkout_id){const balance=Number((await c.query('select cents from mirpanel_community.wallet_accounts where user_id=$1 for update',[r.user_id])).rows[0]?.cents||0);if(balance<Number(r.cents)){await c.query(`update ${T} set state='needs_funds',reason='Balans kifayət etmir' where id=$1`,[id]);await event(c,r,'needs_funds','Yenilənmə üçün balans kifayət etmir. Balansı artırın və ya yenilənməni ləğv edin.');return;}await charge(c,r);}
   let order,item;
   if(r.new_order_id){
    order=r.new_order_id;
    const changed=await c.query(`update ${T} r set state='awaiting_delivery',reason=null where r.id=$1 and r.state='paid_waiting'
     and exists(select 1 from public.payment_orders o where o.id=r.new_order_id and o.payment_confirmed
      and o.status in ('approved','reviewing','new_receipt_requested') and jsonb_typeof(to_jsonb(o)->'fulfillment_cancellation') is distinct from 'object'
      and coalesce(o.checkout_snapshot#>>'{epointPayment,fulfillmentHold}','false')='false')`,[id]);
    if(!changed.rowCount)return;
    await c.query(`update public.payment_orders set checkout_snapshot=checkout_snapshot||jsonb_build_object('scheduledRenewalQueueState','awaiting_delivery','scheduledRenewalDueAt',$2::text) where id=$1`,[order,new Date(r.due_at).toISOString()]);
    if(r.snapshot.renewalHoldContract||(await c.query("select 1 from public.payment_orders o where o.id=$1 and to_jsonb(o)->>'fulfillment_hold'='renewal_scheduled'",[order])).rowCount)
     await c.query("update public.payment_orders set fulfillment_hold=null where id=$1 and fulfillment_hold='renewal_scheduled'",[order]);
    item={...r.snapshot,renewalScheduleId:r.id};
    await event(c,r,'released','Ödənilmiş yenilənmə təhvil növbəsinə keçdi.');
   }else ({order,item}=await createOrder(c,r,{early}));
   if(r.method==='new_account'&&!early&&policyAllows&&securityFactory){
    await c.query('savepoint renewal_ready_stock');
    try{await allocateReadyStock(c,securityFactory,order,[{...item,signature:r.plan_signature}],'stock:auto');}
    catch(error){await c.query('rollback to savepoint renewal_ready_stock');console.warn('RENEWAL_STOCK_UNAVAILABLE',error.code||error.name);}
    finally{await c.query('release savepoint renewal_ready_stock');}
   }
   const delivered=(await c.query('select 1 from mirpanel_community.customer_order_deliveries where order_id=$1 limit 1',[order])).rowCount;
   if(!delivered){
    const reason=early?'owner_move':r.method==='new_account'?'stock_unavailable':'due';
    await c.query("update public.payment_orders set checkout_snapshot=jsonb_set(checkout_snapshot,'{renewalQueueReason}',to_jsonb($2::text)) where id=$1",[order,reason]);
    await c.query(`update ${T} set reason=$2 where id=$1`,[id,early?'Yeniləmə · sahib köçürdü':reason==='stock_unavailable'?'Yeniləmə · stok yoxdur':'Yeniləmə · vaxtı çatdı']);
   }
   if(early){
    await c.query("insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata) values('admin',$1,'renewal.move_early','order',$2,$3)",[actor,order,{renewalId:id}]);
   }
   return true;
  };
  return connection?release(connection):transaction(pool,release);
}

export async function renewalRepairReport(db,orderCodes=null){
 const {rows}=await db.query(`with orders as (
  select o.id,o.order_code::text code,o.product_title product,
   coalesce(o.checkout_snapshot#>>'{items,0,planName}',o.plan_name) plan,
   o.service_expires_on::text expiry,o.checkout_snapshot#>>'{items,0,renewalKind}' kind,
   o.checkout_snapshot#>>'{items,0,renewalBaseExpiresOn}' base,
   r.state,r.due_at,r.expires_at,
   exists(select 1 from mirpanel_community.customer_order_deliveries d where d.order_id=o.id
    and left(coalesce(d.actor,''),20)<>'credentials-invalid:') delivered,
   exists(select 1 from mirpanel_community.netflix_room_units u join mirpanel_community.customer_order_deliveries d
    on d.id=u.delivery_id where d.order_id=o.id) netflix_room
  from public.payment_orders o left join ${T} r on r.new_order_id=o.id
  where o.payment_confirmed and o.status in ('reviewing','approved','completed','new_receipt_requested')
   and jsonb_typeof(to_jsonb(o)->'fulfillment_cancellation') is distinct from 'object'
   and coalesce(o.checkout_snapshot#>>'{epointPayment,fulfillmentHold}','false')='false'
   and ($1::text[] is null or o.order_code::text=any($1))
 ), flagged as (
  select *,case
   when delivered and netflix_room and coalesce(expires_at<=clock_timestamp(),expiry < public.payment_baku_date()::text) then 'a'
   when not delivered and kind in ('netflix-new','existing','new-account') and (state is null or state in ('paid_waiting','awaiting_delivery'))
    and coalesce(due_at<=clock_timestamp(),base < public.payment_baku_date()::text) then 'b'
   when not delivered and kind in ('netflix-new','existing','new-account') and (state is null or state='awaiting_delivery')
    and coalesce(due_at>clock_timestamp(),base >= public.payment_baku_date()::text) then 'c'
   end issue from orders
 ) select id,code,product,plan,coalesce(expiry,base) date,issue from flagged where issue is not null order by code`,[orderCodes]);
 return rows;
}

export async function scanRenewalRepair(pool,log=console){
 const c=await pool.connect();
 try{
  await c.query('begin read only');
  const rows=await renewalRepairReport(c);
  await c.query('commit');
  log?.info('RENEWAL_REPAIR_SCAN',JSON.stringify({count:rows.length,orderCodes:rows.map(r=>r.code)}));
  return rows.map(({id,...publicRow})=>publicRow);
 }catch(error){await c.query('rollback').catch(()=>{});throw error;}finally{c.release();}
}

export async function repairSelectedRenewals(pool,catalog,securityFactory,actor,input){
 if(!actor)throw fail(403,'Yalnız sahib üçün.');
 if(input?.apply!==true||!Array.isArray(input.orderCodes)||!input.orderCodes.length||
    input.orderCodes.length>50||!input.orderCodes.every(x=>typeof x==='string'&&/^[A-Za-z0-9-]{1,40}$/.test(x)))throw fail(400,'Sifariş kodlarını seçin və təsdiqləyin.');
 return transaction(pool,async c=>{
  if(!(await c.query('select 1 from mirpanel_community.owner_identity where id and user_id=$1 for share',[actor])).rowCount)throw fail(403,'Yalnız sahib üçün.');
  const rows=await renewalRepairReport(c,[...new Set(input.orderCodes)]),results=[];
  for(const {id,code,issue} of rows){
   if(issue==='a'){results.push({code,state:'display_only'});continue;}
   let r=(await c.query(`select * from ${T} where new_order_id=$1 for update`,[id])).rows[0];
   r??=await attachPaidCheckout(c,catalog,id,{allowHistorical:true,actor});
   if(!r){results.push({code,state:'unverified'});continue;}
   if(issue==='b'&&r.state==='paid_waiting'){
    if(await releaseScheduledRenewal(pool,catalog,securityFactory,r.id,{connection:c}))
     await c.query(`insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata)
      values('admin',$1,'renewal.repair_release','order',$2,$3)`,[actor,id,{renewalId:r.id}]);
   }
   if(issue==='b'&&r.state==='awaiting_delivery'&&r.method==='new_account'){
    await c.query('savepoint renewal_repair_stock');
    try{await allocateReadyStock(c,securityFactory,id,[{...r.snapshot,renewalScheduleId:r.id,signature:r.plan_signature}],'stock:auto');}
    catch{await c.query('rollback to savepoint renewal_repair_stock');}
    finally{await c.query('release savepoint renewal_repair_stock');}
    const shortage=await c.query(`update ${T} set reason='Yeniləmə · stok yoxdur' where id=$1 and state='awaiting_delivery'
     and reason is distinct from 'Yeniləmə · stok yoxdur'`,[r.id]);
    if(shortage.rowCount){
     await c.query(`update public.payment_orders set checkout_snapshot=checkout_snapshot||'{"renewalQueueReason":"stock_unavailable"}'::jsonb where id=$1`,[id]);
     await event(c,r,'repair_stock_unavailable','Uyğun stok yoxdur; sifariş təhvil növbəsində saxlandı.');
     await c.query(`insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata)
      values('admin',$1,'renewal.repair_stock_unavailable','order',$2,$3)`,[actor,id,{renewalId:r.id}]);
    }
   }
   if(issue==='c'&&r.state==='awaiting_delivery'&&Date.parse(r.due_at)>Date.now()){
    const reset=await c.query(`update ${T} set state='paid_waiting',reason=null where id=$1 and state='awaiting_delivery'
     and due_at>clock_timestamp() and not exists(select 1 from mirpanel_community.customer_order_deliveries where order_id=$2)`,[r.id,id]);
    if(reset.rowCount){
     await c.query(`update public.payment_orders set checkout_snapshot=(checkout_snapshot-'renewalQueueReason')
      ||'{"scheduledRenewalQueueState":"paid_waiting"}'::jsonb where id=$1`,[id]);
     await event(c,r,'owner_restored_wait','Sahib yenilənməni vaxt gözləmə növbəsinə qaytardı.');
     await c.query(`insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata)
      values('admin',$1,'renewal.restore_wait','order',$2,$3)`,[actor,id,{renewalId:r.id}]);
    }
   }
   const state=(await c.query(`select state from ${T} where id=$1`,[r.id])).rows[0].state;
   if(issue==='b'&&r.state==='awaiting_delivery'&&state==='delivered')
    await c.query(`insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata)
     values('admin',$1,'renewal.repair_delivered','order',$2,$3)`,[actor,id,{renewalId:r.id}]);
   results.push({code,state});
  }
  return {results};
 });
}
export function createScheduledRenewalWorker(pool,loadCatalog,securityFactory,{onWork=()=>{},onError=()=>{},pollMs=5000}={}){
 let timer,running,stopped=false;
 async function run(){await ensureScheduledRenewals(pool);const catalog=await loadCatalog();
  // Upgrade already-linked, still waiting orders without inventing a new sale.
  const legacyHolds=`r.new_order_id=o.id and r.state='paid_waiting' and r.due_at>clock_timestamp()
   and o.fulfillment_hold is null and o.payment_confirmed and o.status in ('approved','reviewing','new_receipt_requested')
   and jsonb_typeof(to_jsonb(o)->'fulfillment_cancellation') is distinct from 'object'
   and coalesce(o.checkout_snapshot#>>'{epointPayment,fulfillmentHold}','false')='false'
   and coalesce(r.snapshot->>'renewalTimeSource','') !~ 'conflict|changed'
   and not exists(select 1 from mirpanel_community.customer_order_deliveries d where d.order_id=o.id)`;
  if((await pool.query(`select 1 from ${T} r join public.payment_orders o on o.id=r.new_order_id where ${legacyHolds} limit 1`)).rowCount)
  await transaction(pool,c=>c.query(`update public.payment_orders o set fulfillment_hold='renewal_scheduled',release_at=r.due_at,renewal_of=coalesce(r.source_order_id,r.source_id)
   from ${T} r where ${legacyHolds}`));
  const paid=(await pool.query(`select o.id from public.payment_orders o
   where o.payment_confirmed and o.status in ('approved','reviewing','new_receipt_requested')
   and o.checkout_snapshot @> '{"items":[{"paidRenewalSchedule":true}]}'
   and jsonb_typeof(to_jsonb(o)->'fulfillment_cancellation') is distinct from 'object'
   and not exists(select 1 from ${T} r where r.new_order_id=o.id)
   and not exists(select 1 from mirpanel_community.customer_order_deliveries d where d.order_id=o.id)
   order by o.created_at,o.id limit 50`)).rows;
  for(const {id} of paid){try{await transaction(pool,c=>attachPaidCheckout(c,catalog,id));}catch(e){onError(e);console.warn('PAID_RENEWAL_LINK_RETRY');}}
  const ids=(await pool.query(`select id from ${T} where state in ('authorized','paid_waiting','needs_funds') and due_at<=clock_timestamp() order by due_at,created_at limit 50`)).rows;
  let orders=0,errors=0;
  for(const {id} of ids){try{if(await releaseScheduledRenewal(pool,catalog,securityFactory,id))orders++;}catch(e){errors++;onError(e);console.warn('SCHEDULED_RENEWAL_RETRY');}}
  if(orders)void Promise.resolve(onWork()).catch(()=>{});return {orders,errors,checked:ids.length};
 }
 function wake(){if(stopped)return Promise.resolve();if(running)return running;return running=run().finally(()=>{running=null;});}
 return {wake,start(){if(timer)return;stopped=false;void wake().catch(()=>console.warn('SCHEDULED_RENEWAL_RETRY'));timer=setInterval(()=>void wake().catch(()=>console.warn('SCHEDULED_RENEWAL_RETRY')),pollMs);timer.unref?.();},async stop(){stopped=true;clearInterval(timer);timer=null;await running;}};
}
const PAID_WITH={'apple-pay':'Apple Pay','google-pay':'Google Pay',birbank:'Birbank',card:'Bank kartı',m10:'m10'};
export async function adminScheduledRenewals(pool,catalog,input={},actor,{products=null,privateRead=false}={}){
 await ensureScheduledRenewals(pool);
 if(privateRead&&input.action)throw fail(403,'Yalnız sahib üçün.');
 if(input.action==='move'){
  if(!actor||!uuid(input.id))throw fail(400,'Yenilənmə seçin.');
  return {moved:!!await releaseScheduledRenewal(pool,catalog,null,input.id,{early:true,actor})};
 }
 if(input.action==='policy'){
  const p=catalog.products.find(p=>p.id===input.productId),plan=input.planIndex==null?null:p?.plans?.[input.planIndex];
  if(!p||input.planIndex!=null&&!plan||!renewalProductAllowed(p,plan)||!['new_account','extend_existing','operator','disabled'].includes(input.method))throw fail(400,'Müddətli məhsul, paket və yenilənmə üsulunu seçin.');
  await pool.query('insert into mirpanel_community.renewal_policies(product_id,plan_key,method,updated_by) values($1,$2,$3,$4) on conflict(product_id,plan_key) do update set method=excluded.method,updated_by=excluded.updated_by,updated_at=clock_timestamp()',[p.id,plan?planKey(plan,input.planIndex):'*',input.method,actor]);
 }
 const page=Math.max(1,Math.min(100000,Number(input.page)||1)),filter=['waiting','renewed','unrenewed','delivery'].includes(input.filter)?input.filter:'waiting';
 const waiting="r.state='paid_waiting'";
 const date="((r.due_at at time zone 'Asia/Baku') - interval '1 microsecond')::date",today="(clock_timestamp() at time zone 'Asia/Baku')::date";
 const week=`${date} between ${today} and (date_trunc('week',${today})::date+6)`,tomorrow=`${date}=${today}+1`;
 const range=filter==='waiting'&&input.range==='week'?week:filter==='waiting'&&input.range==='tomorrow'?tomorrow:'true';
 const condition={waiting:`${waiting} and ${range}`,renewed:"r.state='delivered'",delivery:"r.state='awaiting_delivery'",unrenewed:"r.state='cancelled' and r.due_at<=clock_timestamp()"}[filter];
 const allowed='($1::text[] is null or r.product_id=any($1))';
 const counts=(await pool.query(`select count(*) filter(where ${waiting})::int as "all",
  count(*) filter(where r.state='paid_waiting')::int paid,count(*) filter(where ${waiting} and ${week})::int week,
  count(*) filter(where ${waiting} and ${tomorrow})::int tomorrow from ${T} r where ${allowed}`,[products])).rows[0];
 if(input.countOnly==='true')return {counts};
 const sourceRows=(await pool.query(`select r.*,o.order_code new_order_code${privateRead?'':",u.name customer,p.member_number,o.payment_source,to_jsonb(o)->>'method_name_snapshot' method_name_snapshot,to_jsonb(o)->>'epoint_rrn' epoint_rrn,to_jsonb(o)->>'epoint_transaction' epoint_transaction,to_jsonb(o)->>'epoint_payment_method' epoint_payment_method"}
  from ${T} r ${privateRead?'':'join mirpanel_community."user" u on u.id=r.user_id left join mirpanel_community.community_member_numbers p on p.user_id=r.user_id'}
  left join public.payment_orders o on o.id=r.new_order_id where ${condition} and ${allowed}
  order by r.due_at ${filter==='waiting'?'asc':'desc'},r.id limit 20 offset $2`,[products,(page-1)*20])).rows;
 const skuProducts=new Set(sourceRows.filter(r=>r.method==='new_account').map(r=>r.product_id));
 const stock=skuProducts.size?await readyDeliverySnapshot(pool,{products:catalog.products.filter(p=>skuProducts.has(p.id))}):new Map();
 let rows=sourceRows.map(r=>{
  const p=catalog.products.find(item=>item.id===r.product_id);
  const index=p?.plans?.findIndex((plan,i)=>planKey(plan,i)===r.plan_key&&signature(plan)===r.plan_signature);
  const metadata={method:r.method,paidAt:r.paid_at,image:p?.image||r.snapshot.image||null,
   stockAvailable:r.method==='new_account'&&index>=0&&Number(stock.get(r.product_id)?.[index]?.ready)>0};
  return privateRead?privateRenewalRow({productId:r.product_id,title:r.snapshot.title,plan:r.snapshot.planName,sourceOrderCode:r.source_order_code,orderCode:r.new_order_code,
   dueAt:r.due_at,expiresAt:r.expires_at,state:r.state,status:renewalLabels[r.state],periodUnit:r.period_unit,periodCount:r.period_count,...metadata}):
   {...publicRow(r),customer:r.customer,customerId:r.member_number,periodUnit:r.period_unit,periodCount:r.period_count,canMove:r.state==='paid_waiting'&&!!r.checkout_id&&!r.new_order_id,...metadata,
    ...(r.new_order_id?{payment:{method:r.payment_source==='wallet'?'MirPanel balansı':r.payment_source==='epoint'?PAID_WITH[r.epoint_payment_method]||'Bank kartı':r.method_name_snapshot||'Bank kartı',rrn:r.epoint_rrn||null,transaction:r.epoint_transaction||null}}:{})};
 });
 let total=Number((await pool.query(`select count(*) n from ${T} r where ${condition} and ${allowed}`,[products])).rows[0].n);
 if(filter==='unrenewed'){
  const history=[];let after='';
  do{const users=(await pool.query(`select u.id${privateRead?'':',u.name,n.member_number'} from mirpanel_community."user" u
   ${privateRead?'':'left join mirpanel_community.community_member_numbers n on n.user_id=u.id'}
   where u.id>$1 and exists(select 1 from mirpanel_community.community_order_owners o where o.user_id=u.id) order by u.id limit 100`,[after])).rows;if(!users.length)break;
   const pending=new Set((await pool.query(`select source_id from ${T} where user_id=any($1::text[]) and state<>'cancelled'`,[users.map(u=>u.id)])).rows.map(r=>r.source_id));
   const entries=await subscriptionReminderEntries(pool,users.map(u=>u.id));const identities=privateRead?null:new Map(users.map(u=>[u.id,u]));
   for(const x of entries)if((!products||products.includes(x.productId))&&x.days!==null&&x.days<0&&!pending.has(x.id)&&!['pending','preparing','renewal_waiting','reserved'].includes(x.renewalStatus)){
    const p=catalog.products.find(p=>p.id===x.productId);
    if(p&&!p.plans?.some(plan=>renewalProductAllowed(p,plan)))continue;
    const dueAt=x.expiresAt||new Date(Date.parse(x.expiresOn+'T00:00:00+04:00')+86400000).toISOString();
    const record={sourceOrderCode:x.orderCode,productId:x.productId,title:x.title,plan:x.plan,dueAt,state:'unrenewed',status:'Bitdi'};
    const period=subscriptionPeriod({label:x.plan});
    history.push({id:x.id,row:privateRead?privateRenewalRow({...record,expiresAt:dueAt,periodUnit:period?.unit,periodCount:period?.count}):
     {id:x.id,...record,sourceId:x.id,customer:identities.get(x.userId).name,customerId:identities.get(x.userId).member_number}});
   }
   if(users.length<100)break;after=users.at(-1).id;
  }while(true);
  history.sort((a,b)=>Date.parse(b.row.dueAt)-Date.parse(a.row.dueAt)||a.id.localeCompare(b.id));total=history.length;rows=history.slice((page-1)*20,page*20).map(x=>x.row);
 }
 if(privateRead)return {rows,page,total,pages:Math.max(1,Math.ceil(total/20)),filter,policies:[],counts,pollSeconds:30,transitionPollSeconds:5};
 const configured=new Map((await pool.query('select product_id,plan_key,method from mirpanel_community.renewal_policies')).rows.map(r=>[JSON.stringify([r.product_id,r.plan_key]),r.method]));
 const policies=[];for(const p of catalog.products.filter(p=>p.active!==false))for(const [i,plan]of(p.plans||[]).entries())if(subscriptionPeriod(plan)&&renewalProductAllowed(p,plan))policies.push({productId:p.id,title:p.title,planIndex:i,plan:planLabel(plan),method:configured.get(JSON.stringify([p.id,planKey(plan,i)]))||configured.get(JSON.stringify([p.id,'*']))||defaultMethod(p,plan)});
 return {rows,page,total,pages:Math.max(1,Math.ceil(total/20)),filter,policies,counts,pollSeconds:30,transitionPollSeconds:5};
}
