import {walletMethodAllowedForUserAgent,WALLET_DEVICE_ERROR} from './community/public/wallet-device-detect.js';
import {renewalTerms,renewalAccountEmail} from './community/renewal-contract.mjs';
import {sellerOrderCommitted} from './team/seller-order-event.mjs';
import {requireCheckoutAccount} from './checkout-account.mjs';
import {FEE_SOURCE} from './payment-fees.mjs';
import {checkoutConsentVersion,checkoutConsentStatement} from './community/public/checkout-consent.js';
import {abandonPurchaseAttempt} from './epoint-attempt-switch.mjs';
import {orderPaymentView} from './order-payment-view.mjs';
import {captureOrderConsent,currentDocumentPolicy} from './order-document.mjs';
import {ensureBalanceNumbers} from './balance-operation-numbers.mjs';
import {topupConfirmation} from './topup-confirmation.mjs';
import {adminTopupReport} from './admin-topup-report.mjs';
import {publishTopupNotice,notifyTopupDecision} from './community/balance-chat.mjs';
import {ensureEpointPurchases,recordPurchaseStatus,checkReturnedPurchase} from './epoint-purchase.mjs';
// A new payment is requested: ask Epoint about every open bank attempt in this
// checkout scope. A final answer frees the basket; anything else keeps it open.
async function checkOpenCartAttempts(pool,user,separateFrom,send){
 if(!(await pool.query("select to_regclass('mirpanel_community.epoint_purchases') p,to_regclass('mirpanel_community.epoint_checkout_requests') q")).rows[0].q)return;
 const open=(await pool.query(`select q.id from mirpanel_community.epoint_checkout_requests q join mirpanel_community.epoint_purchases p on p.id=q.id
  join mirpanel_community.shop_checkouts g on g.id=q.id where q.user_id=$1 and q.purpose='purchase' and p.paid_at is null
  and q.result_status not in ('success','failed','error','returned') and not q.recovery_hold and not (q.state='declined' and q.candidate_transaction is null)
  and q.abandon_reason is distinct from 'customer_closed'
  and (g.input->>'separateFrom') is not distinct from $2::text and q.created_at>now()-interval '2 days' order by q.created_at desc limit 4`,[user,separateFrom??null])).rows;
 await Promise.all(open.map(({id})=>checkReturnedPurchase(pool,user,id,{timeoutMs:3000,...(send?{send}:{})}).catch(e=>console.error('Payment attempt check',e.code||'CHECK_FAILED'))));
 return new Set(open.map(x=>x.id));
}
import {epointPurchaseMethods,startEpointCheckout,readEpointCheckout,readEpointPayment,requireResolvedEpoint,ensureEpointCheckout,verifyAttemptsForWallet} from './epoint-checkout.mjs';
import {birbankQRRedirect} from './epoint-opening.mjs';
import {bankAttempts,bankAttemptTerminal,finishedAttempt,lateCreditedCents,previousPaymentPending,walletWinner,recentWalletWinner} from './payment-return-family.mjs';
import {reconcileEpoint} from './epoint-reconcile.mjs';
const externalMethod={
 card:{id:'c5e9d728-4b31-4784-9914-2773016a0005',name:'Bank kartı — Visa / Mastercard'},
 'apple-pay':{id:'c5e9d728-4b31-4784-9914-2773016a0001',name:'Apple Pay'},
 'google-pay':{id:'c5e9d728-4b31-4784-9914-2773016a0002',name:'Google Pay'},
 birbank:{id:'c5e9d728-4b31-4784-9914-2773016a0003',name:'Birbank'},
 m10:{id:'c5e9d728-4b31-4784-9914-2773016a0004',name:'m10'}
};
import {ensureInfluencers,influencerRecipient} from './community/influencers.mjs';
import {giftPlanAllowed,giftPlanLabel,giftTermsInfo} from './community/gift-policy.mjs';
import {TOKEN_NOTICE,TOKEN_TERMS_VERSION} from './community/public/token-terms.js';
import {TOKEN_PRODUCT,ensureTokens,tokenCount as validateTokenCount,recordTokenPurchase} from './community/tokens.mjs';
import {sealOrderPlayer} from './order-player.mjs';
import {customerPrices} from './community/customer-pricing.mjs';
import {createEpinbyOrders} from './epinby-orders.mjs';
import {epinbyPlan} from '../epinby-product.mjs';
import crypto from 'node:crypto';
import {createDrafts,termsInfo,draftUuid,acceptsTerms} from './cart-drafts.mjs';
import {validateDetails,maskedDetails} from './community/public/checkout-fields.js';
import {inventoryAvailability} from '../inventory-availability.mjs';
import {parseMoneyCents,planKey} from './payment-profit.mjs';
import {money as displayMoneyCents} from './public/product-plan-utils.mjs';
import {signature} from './employee-security.mjs';
import {userPriceSignature} from './community/user-price-key.mjs';
import {amountCents,walletHistory,walletBalance} from './community/wallet.mjs';
import {parseTopupCents} from './community/public/topup-amount.js';
import {availableTopupCards,topupCardLock,topupUnavailable} from './topup-cards.mjs';
import {ensureManualTopupReservations,requireOpenTopup,topupTransferCard,closedTopup} from './manual-topup-reservation.mjs';
import {isOwner} from './community/owner-auth.mjs';
import {createPaymentSecurity} from './payment-security.mjs';
import {allocateReadyStock,drainReadyStock} from './community/ready-stock.mjs';
import {roomSalesInstalled,independentNetflixSales,reserveNetflixRoom} from './community/netflix-room-sale.mjs';
import {customerStatus,deliveryRecords,queueReceiptReview} from './community/order-delivery.mjs';
import {assertNetflixRenewalRoom,customerSubscriptions,subscriptionSources,verifyRenewal,verifySubscriptionPurchase,verifyNetflixPurchase,subscriptionPeriod,reserveRenewals,linkRenewals} from './community/subscriptions.mjs';
import {ensureScheduledRenewals,renewalMethod,listScheduledRenewals,cancelScheduledRenewal,attachPaidCheckout} from './community/scheduled-renewals.mjs';
import {renewalProductAllowed} from './community/renewal-product.mjs';
const stockConflict=(title,available=0)=>Object.assign(Error(available>0?title+' — stokda '+available+' ədəd var.':title+' stokda yoxdur.'),{status:409,code:'CART_STOCK_CHANGED'});
const fail=(status,message)=>Object.assign(Error(message),{status}),uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v),BALANCE_METHOD='635fc131-b9a4-4c93-9dc3-9fd25bfd25e0';
// Balance for checkout display: the same read as the header balance (walletBalance, used by
// /api/community/me and /wallet?summary=1). Failures are logged, never swallowed. Display only:
// the debit is still checked atomically by postLedger at payment time.
export async function displayBalance(pool,user,{read=walletBalance,log=console.error}={}){
 for(let attempt=0;attempt<2;attempt++){
  try{return await read(pool,user);}
  catch(error){log('CHECKOUT_BALANCE_FAILED',JSON.stringify({userId:user,attempt:attempt+1,code:error?.code||error?.status||null,message:String(error?.message||error).slice(0,160)}));}
 }
 return null;
}
export function cartInput(items){if(!Array.isArray(items)||!items.length||items.length>20)throw fail(400,'Səbətdə 1–20 məhsul olmalıdır.');const seen=new Set();let count=0;return items.map(x=>{if(!x||typeof x.productId!=='string'||x.productId.length>100||!Number.isInteger(x.planIndex)||x.planIndex<0||!Number.isInteger(x.quantity)||x.quantity<1||x.quantity>20||x.draftId&&!draftUuid(x.draftId)||x.lineId&&!draftUuid(x.lineId))throw fail(400,'Səbət məlumatı düzgün deyil.');const k=x.lineId||x.draftId||x.productId+':'+x.planIndex;if(seen.has(k))throw fail(400,'Təkrar məhsul sətri.');seen.add(k);count+=x.quantity;if(count>40)throw fail(400,'Bir sifarişdə ən çox 40 ədəd seçilə bilər.');return{productId:x.productId,planIndex:x.planIndex,quantity:x.quantity,...(x.draftId?{draftId:x.draftId,lineId:x.lineId||x.draftId}:{}),...(x.details?{details:x.details}:{}),...(/^[a-f0-9]{64}$/.test(x.termsVersion||'')?{termsVersion:x.termsVersion}:{})};}).sort((a,b)=>a.productId.localeCompare(b.productId)||a.planIndex-b.planIndex||String(a.lineId||'').localeCompare(String(b.lineId||'')));}
async function tx(pool,fn){const c=await pool.connect();try{await c.query('begin');const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
export async function postLedger(c,{actor,user,key,cents,kind,reason}){if(cents===0)return;await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))',[actor+key]);const old=(await c.query('select * from mirpanel_community.wallet_ledger where actor_id=$1 and request_id=$2',[actor,key])).rows[0];if(old){if(old.user_id!==user||Number(old.cents)!==cents||old.kind!==kind)throw fail(409,'Təkrar balans sorğusu uyğun deyil.');return old;}
 await c.query('insert into mirpanel_community.wallet_accounts(user_id) values($1) on conflict do nothing',[user]);const before=Number((await c.query('select cents from mirpanel_community.wallet_accounts where user_id=$1 for update',[user])).rows[0].cents);if(!Number.isSafeInteger(cents)||before+cents<0||!Number.isSafeInteger(before+cents))throw fail(409,'Balans kifayət etmir.');await c.query('update mirpanel_community.wallet_accounts set cents=cents+$2 where user_id=$1',[user,cents]);return(await c.query('insert into mirpanel_community.wallet_ledger(actor_id,user_id,request_id,cents,before_cents,after_cents,reason,kind) values($1,$2,$3,$4,$5,$6,$7,$8) returning id::text',[actor,user,key,cents,before,before+cents,reason,kind])).rows[0];}
const supportMetadata=plan=>Object.fromEntries(['warrantyMode','warrantyDuration','warrantyUnit','warrantyText','warrantyStartsOn','accountType'].filter(k=>plan?.[k]!==undefined).map(k=>[k,plan[k]]));
export function productCardPaymentUnavailable(){
 return Object.assign(Error('Məhsul sifarişləri üçün kartdan karta ödəniş hazırda əlçatan deyil. Balansla ödəyə bilərsiniz.'),{status:409,code:'PRODUCT_CARD_PAYMENT_UNAVAILABLE'});
}
export function createShop({context,catalog,draftCatalog=catalog,checkoutCatalog=catalog,snapshot,store,config,adminTopupNotifications=false,epinbyTransport,epointTransport,panelServices}){
 let epinby;const epinbyService=()=>epinby??=createEpinbyOrders({security:createPaymentSecurity(config),loadCatalog:catalog,transport:epinbyTransport});
 let drafts;const draftService=()=>drafts??=createDrafts({catalog:draftCatalog,security:createPaymentSecurity(config)});
 async function account(req,{verified=true}={}){const value=await context(req);if(verified)await requireCheckoutAccount(value.pool,value.user);if(value.user){const u=(await value.pool.query('select u."emailVerified",p.blocked,p.ban_until from mirpanel_community."user" u left join mirpanel_community.community_profiles p on p.user_id=u.id where u.id=$1',[value.user])).rows[0];if(!u)throw fail(401,'Hesabınıza daxil olun.');if(u.blocked&&(!u.ban_until||Date.parse(u.ban_until)>Date.now()))throw fail(403,'Hesabınıza giriş bağlanıb.');}return value;}
 async function ready(pool){if(!(await pool.query('select enabled from mirpanel_community.shop_release where id')).rows[0]?.enabled)throw fail(503,'Səbət və balans xidməti hazırda əlçatan deyil.');}
 // External reads finish before a connection or a payment lock is acquired.
 // Only newly created orders need them: existing idempotent results still work offline.
 async function prepareQuote(items){
  try{return await Promise.all([checkoutCatalog(),snapshot({items})]);}
  catch(error){return {error};}
 }
 async function topupReady(pool){await ready(pool);await ensureManualTopupReservations(pool);}
 async function closeTopup(pool,id,actor,user=null){if(!uuid(id))throw fail(400,'Müraciət düzgün deyil.');await topupReady(pool);return tx(pool,async c=>{await c.query(topupCardLock);const t=(await c.query('select * from mirpanel_community.wallet_topups where id=$1 and ($2::text is null or user_id=$2) for update',[id,user])).rows[0];if(!t)throw fail(404,'Müraciət tapılmadı.');if(t.reservation_closed_at)return{id,status:'cancelled',idempotent:true};if(t.status!=='draft')throw fail(409,'Göndərilmiş müraciətin kart seçimi bu əməliyyatla bağlanmır.');const reason=user?'Müştəri kart seçimini ləğv etdi':'Admin kart seçimini bağladı';await c.query('update mirpanel_community.wallet_topups set reservation_closed_at=clock_timestamp(),reservation_closed_by=$2,reservation_close_reason=$3,card_snapshot=null where id=$1',[id,actor,reason]);await c.query('insert into mirpanel_community.community_audit(actor_id,action,target_id,reason,details) values($1,$2,$3,$4,$5)',[actor,'topup.reservation_closed',t.user_id,reason,{topup:id}]);return{id,status:'cancelled'};});}
 async function unitPrice(c,user,p,plan,index){
  const standard=parseMoneyCents(plan.price,{allowEmpty:false});if(standard<=0)throw fail(409,'Məhsulun qiyməti əlçatan deyil.');let price=standard;if(user){const special=(await c.query('select p.cents from mirpanel_community.user_special_prices p where user_id=$1 and product_id=$2 and plan_key=$3 and plan_signature=$4 and exists(select 1 from mirpanel_community.user_controls_release where id and enabled) and exists(select 1 from mirpanel_community.user_seller_settings where user_id=$1 and enabled)',[user,p.id,planKey(plan,index),userPriceSignature(plan)])).rows[0];if(special)price=Number(special.cents);}
  return {price,standard};
 }
 async function quote(c,items,user,final=false,owner=null,giftRecipient=null,tokenQuantity=null,previousPayment=null,prepared=null){const checkedItems=cartInput(items);if(checkedItems.some(x=>x.productId===TOKEN_PRODUCT))throw fail(409,'Bu məhsul artıq satılmır.');const [data,rows]=prepared??await Promise.all([final?checkoutCatalog():catalog(),snapshot({items:checkedItems})]);const result=[],renewing=new Set(),requestedStock=new Map();for(const x of checkedItems){const p=data.products.find(p=>p.id===x.productId&&p.active!==false),plan=p?.plans?.[x.planIndex];if(!p||!plan)throw fail(409,'Məhsul və ya plan artıq aktiv deyil.');const available=inventoryAvailability(p,rows.find(r=>r.productId===p.id)),ip=available.plans.find(p=>p.planKey===String(x.planIndex));if(!ip?.active&&final)throw stockConflict(p.title);if(final&&available.salesDisabled)throw stockConflict(p.title);if(giftRecipient&&!giftPlanAllowed(p,plan))throw fail(409,'ChatGPT üçün yalnız şəxsi hesab hədiyyəsi seçilə bilər.');const draftMarker=x.draftId?(await c.query("select to_jsonb(d)->'renewal' as renewal from mirpanel_community.shop_drafts d where id=$1 and owner_hash=$2 and user_id=$3 and removed_at is null and expires_at>clock_timestamp()",[x.draftId,owner,user])).rows[0]?.renewal:null;const supplier=epinbyPlan(p,plan),standardTerms=draftMarker?.kind==='existing'?renewalTerms(p,plan,termsInfo(p,plan,x.planIndex)):termsInfo(p,plan,x.planIndex),termsState=p.id===TOKEN_PRODUCT?{...standardTerms,terms:TOKEN_NOTICE,termsVersion:TOKEN_TERMS_VERSION,legacyTermsVersion:standardTerms.termsVersion}:giftRecipient?giftTermsInfo(p,plan,x.planIndex):standardTerms,{terms,note,termsVersion,fields}=termsState;
 let detailsMissing=false,values={},draftRenewal=null,accepted=x.draftId?null:x.termsVersion;
 try{
  const draft=x.draftId?await draftService().resolve(c,user,owner,x,termsState):{values:x.details||{}};
  draftRenewal=draft.renewal;if(draftRenewal?.detailsPending){if(final)throw fail(400,'Yeniləmə məlumatlarını təsdiqləyin.');detailsMissing=true;}accepted=draft.termsVersion??accepted;
  const raw=p.id==='netflix'&&!fields.length?{}:draft.values;
  const mapped=Object.fromEntries(Object.entries(raw).map(([k,v])=>[fields.find(f=>f.key===k||f.label===k)?.key||k,v]));
  values=giftRecipient?{}:validateDetails(fields,mapped);
 }catch(e){if(final)throw Object.assign(e,{status:e.status||400});detailsMissing=true;}
 const termsMissing=!acceptsTerms(termsState,accepted);
 if(final&&draftRenewal?.kind!=='existing'&&draftRenewal?.kind!=='repurchase'&&draftRenewal?.kind!=='netflix-new'&&draftRenewal&&config.allowLegacyRenewalCheckout!==true)throw fail(409,'Yenilənmə sistemi yenilənib. Səhifəni yenidən açın və “Yenilə” düyməsindən istifadə edin.');
 if(final&&termsMissing)throw fail(409,p.title+' paketinin şərtlərini yenidən təsdiqləyin.');
 const remaining=available.salesDisabled||!ip?.active?0:draftRenewal?.kind!=='repurchase'&&draftRenewal?null:ip.available??null;
 if(final&&remaining!==null){
  const stockKey=JSON.stringify([p.id,available.scope==='product'?null:x.planIndex]);
  const quantity=(requestedStock.get(stockKey)||0)+x.quantity;
  if(quantity>remaining)throw stockConflict(p.title,remaining);
  requestedStock.set(stockKey,quantity);
 }
 let panelService;if(p.id.startsWith('panel_')){if(!panelServices)throw fail(503,'Panel xidməti hazır deyil.');if(final||values.link&&values.quantity)panelService=await panelServices.selection(p.id.slice(6),values);if(final&&x.quantity!==1)throw fail(400,'Panel xidmətində səbət sayı 1 olmalıdır.');}
 const calculated=await unitPrice(c,user,p,plan,x.planIndex);const price=p.id===TOKEN_PRODUCT?validateTokenCount(tokenQuantity)*2:calculated.price,standard=p.id===TOKEN_PRODUCT?price:calculated.standard;
 let renewal,purchaseSource,netflixPurchase;
 if(draftRenewal?.kind==='netflix-new'){
  const period=subscriptionPeriod(plan);
  if(p.id!=='netflix'||giftRecipient||x.quantity!==1||renewing.has(draftRenewal.id)||period?.unit!=='months'||![1,3,6].includes(period.count))
   throw fail(409,'Bu Netflix paketi abunəlik üzrə alışa uyğun deyil.');
  renewing.add(draftRenewal.id);
  netflixPurchase=final?await verifyNetflixPurchase(c,user,draftRenewal.id,draftRenewal.expiresOn,{previousPayment}):draftRenewal;
  if(netflixPurchase.dueAt&&await renewalMethod(c,p,plan,x.planIndex)==='disabled')throw fail(409,'Bu paket üçün yeniləmə bağlıdır.');
 }
 if(draftRenewal?.kind==='repurchase'){if(final&&config.allowLegacyRenewalCheckout!==true)throw fail(409,'Yeniləmə axını yenilənib. Abunəliklərim bölməsini yenidən açın.');if(x.quantity!==1)throw fail(400,'Abunəlik alışı üçün say 1 olmalıdır.');purchaseSource=await verifySubscriptionPurchase(c,user,draftRenewal.id,p.id,draftRenewal.expiresOn,{lock:final,allowPending:!final,previousPayment});}
 else if(draftRenewal&&draftRenewal.kind!=='netflix-new'){
  if(final&&(x.quantity!==1||renewing.has(draftRenewal.id)))throw fail(409,'Hər abunəlik bir dəfə yenilənə bilər. Səbətdə sayı 1 seçin.');
  renewing.add(draftRenewal.id);
  const period=subscriptionPeriod(plan);if(!period)throw fail(409,'Bu paketin yeniləmə müddəti müəyyən edilməyib.');
  if(final){
   if(p.id==='netflix'&&draftRenewal.flow==='cart'&&draftRenewal.kind==='existing')throw fail(409,'Netflix paketini Abunəliklərim bölməsindən yenidən seçin.');
   renewal={...await verifyRenewal(c,user,draftRenewal.id,p.id,draftRenewal.expiresOn,{existing:draftRenewal.kind==='existing',lock:true}),period};
  }
  if(final&&renewal.kind==='existing'){
   const method=await renewalMethod(c,p,plan,x.planIndex);
   if(!renewalProductAllowed(p,plan)||method==='disabled')throw fail(409,'Bu paket yenilənmə üçün uyğun deyil.');
   if(method==='new_account'&&renewal.expiresOn&&checkedItems.length===1)renewal.newAccount=true;
   if(p.id==='spotify'){const email=await renewalAccountEmail(c,createPaymentSecurity(config),renewal,user);if(email&&String(values.email||'').trim().toLowerCase()!==email.trim().toLowerCase())throw fail(409,'Mövcud Spotify hesabının e-poçtunu təsdiqləyin.');}
  }
 }
 const period=subscriptionPeriod(plan);
 let playerIdentityCipher;
 if(final&&!giftRecipient&&(plan.supplier||supplier||/^epinby_\d+$/.test(p.id))){const check=await epinbyService().preflight(c,p,plan,x.quantity,values,x.planIndex);playerIdentityCipher=sealOrderPlayer(createPaymentSecurity(config),{productId:p.id,sourcePlanKey:planKey(plan,x.planIndex),lineId:x.lineId,values},check);}
const {details,termsVersion:acceptedVersion,...line}=x;result.push({...line,...(netflixPurchase?{netflixPurchase,previousSubscriptionId:netflixPurchase.id,previousOrderCode:netflixPurchase.orderCode,...(netflixPurchase.dueAt?{renewalKind:'netflix-new',renewalExpiresOn:netflixPurchase.expiresOn}:{})}:{}),...(draftRenewal&&!netflixPurchase&&draftRenewal.kind!=='repurchase'?{renewalOnly:true,...(draftRenewal.kind==='existing'?{renewalKind:'existing',renewalSourceId:draftRenewal.id,renewalExpiresOn:draftRenewal.expiresOn}:{})}:{}),...(purchaseSource?{previousSubscriptionId:purchaseSource.id,previousOrderCode:purchaseSource.orderCode}:{}),...(renewal?{renewal}:{}),detailsMissing,termsVersion,termsMissing,note,fields,confirmationEnabled:termsState.confirmationEnabled===true,...(playerIdentityCipher?{playerIdentityCipher}:{}),accountCheck:!giftRecipient&&!!supplier?.fields.length,maskedDetails:maskedDetails(fields,values),...(final&&Object.keys(values).length?{detailsCipher:createPaymentSecurity(config).encryptSecret(JSON.stringify(values))}:{}),terms,...(termsState.gameTerms?{gameTerms:termsState.gameTerms}:{}),...supportMetadata(plan),...((!plan.warrantyMode||plan.warrantyMode==='inherit')&&['guaranteed','none'].includes(p.warrantyMode)?supportMetadata({...p,accountType:plan.accountType}):{}),title:p.title,planName:p.id===TOKEN_PRODUCT?tokenQuantity+' token':giftRecipient?giftPlanLabel(plan):(plan.label||plan.name||(plan.months?plan.months+' aylıq':'Plan')),image:p.image||'',unitCents:panelService?.cents??price,standardCents:panelService?.cents??standard,...(panelService?{panelService}:{}),oldUnitCents:displayMoneyCents(plan.regularPrice),available:remaining,...(ip?.supplierStock?{supplierStock:ip.supplierStock}:{}),salesDisabled:available.salesDisabled,tracked:ip?.tracked===true,signature:signature(plan),sourcePlanKey:planKey(plan,x.planIndex),duration:period?.unit==='months'?period.count:null,...(period?.unit==='days'?{durationDays:period.count}:{})});}return{items:result,totalCents:result.reduce((s,x)=>s+x.unitCents*x.quantity,0)};}
 async function owned(c,id,owner,user,lock=false){if(!uuid(id))throw fail(400,'Sifariş identifikatoru düzgün deyil.');const g=(await c.query('select * from mirpanel_community.shop_checkouts where id=$1 and owner_hash=$2'+(lock?' for update':''),[id,owner])).rows[0];if(!g||g.user_id&&g.user_id!==user)throw fail(404,'Sifariş tapılmadı.');return g;}
 async function group(c,g,sendWhatsApp=false){
 let rows=(await c.query('select l.id,l.product_id,l.plan_id,l.title,l.plan_name,l.image,l.unit_cents::text,l.snapshot,o.id as order_id,o.order_code,o.status,o.payment_confirmed from mirpanel_community.shop_lines l left join public.payment_orders o on o.id=l.order_id where l.checkout_id=$1 order by position',[g.id])).rows;
 let orderCode=rows[0]?.order_code||null,deliveryStatus=null,paymentOrder=null,deliverySummary=null,paidCents=null;
 if(g.model_version===2&&g.order_id){const o=(await c.query('select order_code,status,payment_confirmed,checkout_snapshot from public.payment_orders where id=$1',[g.order_id])).rows[0];orderCode=o?.order_code;paymentOrder=o;rows=(o?.checkout_snapshot?.items||[]).map(x=>({id:x.lineId,lineId:x.lineId,product_id:x.productId,plan_id:String(x.planIndex),title:x.title,plan_name:x.planName,image:x.image,unit_cents:x.unitCents,quantity:x.quantity,order_id:g.order_id,order_code:orderCode,status:g.mode==='epoint'&&!o.payment_confirmed?customerStatus(o,[]):o.status,payment_confirmed:o.payment_confirmed,snapshot:x}));}
 let whatsappUrl;if(g.state==='submitted'&&g.mode==='card'){
  whatsappUrl='/api/payments/shop/whatsapp?id='+encodeURIComponent(g.id);
  if(sendWhatsApp){
   const bank=(await c.query('select provider_name,display_name,last4 from public.payment_methods where id=$1',[g.method_id])).rows[0];
   const payment=[bank?.provider_name||bank?.display_name,bank?.last4?'•••• '+bank.last4:''].filter(Boolean).join(' ');
   const message=['Salam, ödəniş etmişəm.','','Sifariş nömrəsi: '+orderCode,'Ödəniş üsulu: '+payment,''];
   for(const [index,x]of rows.entries()){
    message.push((index+1)+'. '+x.title,'   Plan: '+x.plan_name,'   Say: '+(x.quantity||1)+' ədəd','   Məbləğ: '+(Number(x.unit_cents)*(x.quantity||1)/100).toFixed(2)+' AZN');
    const snapshot=x.snapshot||{},values=snapshot.detailsCipher?JSON.parse(createPaymentSecurity(config).decryptSecret(snapshot.detailsCipher)):{};
    for(const field of snapshot.fields||[])if(Object.hasOwn(values,field.key))message.push('   '+field.label+': '+values[field.key]);
    message.push('');
   }
   message.push('Cəmi: '+(Number(g.total_cents)/100).toFixed(2)+' AZN','Çek MirPanel-ə yüklənib. Ödənişi yoxlayın.');
   const phone=/^\d{8,15}$/.test(String(config.whatsappPhone||'').replace(/\D/g,''))?String(config.whatsappPhone).replace(/\D/g,''):'994515243545';
   whatsappUrl='https://wa.me/'+phone+'?text='+encodeURIComponent(message.join('\n'));
  }
 }
 if(g.state==='submitted'&&rows.length){
  const ids=[...new Set(rows.map(x=>x.order_id).filter(Boolean))];
  const orders=(await c.query('select id,amount::text,currency,status,payment_confirmed from public.payment_orders where id=any($1::uuid[])',[ids])).rows;
  const confirmed=orders.length===ids.length&&orders.every(o=>!['rejected','cancelled','expired'].includes(o.status)&&(o.payment_confirmed===true||['approved','completed'].includes(o.status)));
  if(confirmed&&orders.every(o=>o.currency==='AZN'))paidCents=orders.reduce((n,o)=>n+parseMoneyCents(o.amount,{allowEmpty:false}),0);
  if((await c.query("select to_regclass('mirpanel_community.customer_order_deliveries') as name")).rows[0]?.name){
   const records=await deliveryRecords(c,ids),total=rows.reduce((n,x)=>n+Number(x.quantity||1),0);
   const delivered=rows.reduce((n,x,i)=>n+Math.min(Number(x.quantity||1),records.filter(d=>d.order_id===x.order_id&&d.line_index===(g.model_version===2?i:0)).reduce((sum,d)=>sum+d.quantity,0)),0);
   deliverySummary={total,delivered,ready:confirmed&&total>0&&delivered===total,deliveryIds:confirmed?records.map(d=>d.id):[]};
   deliveryStatus=deliverySummary.ready?'completed':confirmed?(delivered?'partial':'preparing'):null;
  }
 }
 const purchasedSource=rows.find(r=>r.snapshot?.previousSubscriptionId)?.snapshot;
 return{id:g.id,...(paymentOrder?.checkout_snapshot?.scheduledRenewalQueueState==='paid_waiting'?{scheduledRenewal:true,releaseAt:paymentOrder.checkout_snapshot.scheduledRenewalDueAt}:{}),separateFrom:g.input?.separateFrom??null,...(purchasedSource?{subscriptionPurchase:{id:purchasedSource.previousSubscriptionId,draftId:g.input?.items?.[0]?.draftId}}:{}),...(paymentOrder&&g.mode==='epoint'?{payment:orderPaymentView(paymentOrder,deliveryStatus||paymentOrder.status)}:{}),...(g.input?.tokenCount?{tokenCount:g.input.tokenCount}:{}),orderId:g.order_id||rows[0]?.order_id||null,orderCode,methodId:g.method_id,mode:g.mode,state:g.state==='reserved'&&Date.parse(g.expires_at)<=Date.now()?'expired':g.state,totalCents:Number(g.total_cents),paidCents,deliverySummary,expiresAt:g.expires_at,receiptUploaded:!!g.receipt,items:rows.map(({snapshot,payment_confirmed,...x})=>x),paymentConfirmed:g.state==='submitted'&&rows.length>0&&rows.every(o=>!['rejected','cancelled','expired'].includes(o.status)&&(o.payment_confirmed===true||['approved','completed'].includes(o.status))),...(g.input?.tokenCount&&g.state==='submitted'?{deliveryStatus:'completed'}:deliveryStatus?{deliveryStatus}:{}),...(whatsappUrl?{whatsappUrl}:{})};
 }
 async function checkSavedNetflixRenewals(c,g){
  const {rows}=await c.query(`select distinct snapshot->'renewal'->>'id' source
   from mirpanel_community.shop_lines where checkout_id=$1 and product_id='netflix'
   and snapshot->'renewal'->>'kind'='existing'`,[g.id]);
  for(const {source} of rows)await assertNetflixRenewalRoom(c,g.user_id,source);
 }
 async function finishCart(c,g,receipt,preparedCatalog){
  if(g.state==='submitted')return group(c,g,true);if(g.state!=='reserved'||Date.parse(g.expires_at)<=Date.now())throw fail(409,'Rezervin vaxtı bitib. Səbətdən yenidən başlayın.');if(g.mode==='card'&&!receipt)throw fail(409,'Əvvəlcə çek yükləyin.');
  if(g.mode==='card')await checkSavedNetflixRenewals(c,g);
  const lines=(await c.query('select * from mirpanel_community.shop_lines where checkout_id=$1 order by position',[g.id])).rows,items=new Map(),signatures=new Map();for(const l of lines){const key=l.snapshot.lineId||l.product_id+':'+l.plan_id;let x=items.get(key);if(!x){x={lineId:key,productId:l.product_id,planIndex:Number(l.plan_id),sourcePlanKey:l.snapshot.sourcePlanKey,...(l.snapshot.netflixPurchase?{netflixPurchase:true,renewalKind:'netflix-new',renewalDueAt:l.snapshot.netflixPurchase.dueAt,renewalBaseExpiresOn:l.snapshot.netflixPurchase.expiresOn}:{}),...(l.snapshot.panelService?{panelService:l.snapshot.panelService}:{}),...(l.snapshot.previousSubscriptionId?{previousSubscriptionId:l.snapshot.previousSubscriptionId,previousOrderCode:l.snapshot.previousOrderCode}:{}),...supportMetadata(l.snapshot),durationMonths:l.snapshot.duration,...(l.snapshot.durationDays?{durationDays:l.snapshot.durationDays}:{}),title:l.title,planName:l.plan_name,image:l.image,...(l.snapshot.roomStock?{roomStock:true}:{}),unitCents:Number(l.unit_cents),oldUnitCents:l.snapshot.oldUnitCents??null,quantity:0,...(l.snapshot.renewal?.kind==='existing'?{renewalKind:'existing',renewalSourceId:l.snapshot.renewal.id,renewalBaseExpiresOn:l.snapshot.renewal.expiresOn,...(l.snapshot.renewal.roomSheet?{renewalRoomSheet:true}:{}),...(l.snapshot.renewal.roomId?{renewalRoomId:l.snapshot.renewal.roomId}:{}),renewalDueAt:l.snapshot.renewal.dueAt,renewalTimingVersion:l.snapshot.renewal.timingVersion,renewalTimeSource:l.snapshot.renewal.timeSource}:{}),...(l.snapshot.renewal?{renewalOrderCode:l.snapshot.renewal.orderCode,renewalSourceLine:l.snapshot.renewal.sourceLine,renewalSourceUnit:l.snapshot.renewal.sourceUnit}:{}),fields:l.snapshot.fields||[],...(l.snapshot.playerIdentityCipher?{playerIdentityCipher:l.snapshot.playerIdentityCipher}:{}),...(l.snapshot.detailsCipher?{detailsCipher:l.snapshot.detailsCipher}:{})};items.set(key,x);signatures.set(key,l.snapshot.signature);}x.quantity++;}
  // Only attach a verified subscription source; a matching product alone is
  // not permission to schedule or delay an ordinary purchase.
  if(items.size===1&&lines.length===1){
   const item=items.values().next().value,source=lines[0].snapshot.netflixPurchase||lines[0].snapshot.renewal;
   if(source?.expiresOn&&['netflix-new','existing'].includes(item.renewalKind)){
    item.paidRenewalSchedule=true;
    const product=(preparedCatalog??await checkoutCatalog()).products.find(p=>p.id===item.productId),plan=product?.plans?.[item.planIndex];
    const period=subscriptionPeriod(plan),method=plan&&await renewalMethod(c,product,plan,item.planIndex);
    if(!period||!method||method==='disabled')throw fail(409,'Bu paket üçün yenilənmə bağlıdır.');
    item.renewalHoldContract={period,method:method==='new_account'?'new_account':'operator'};
    // A new paid renewal is a new fulfillment, not an extension delivering the old credentials.
    if(item.renewalKind==='existing'){item.scheduledNewAccount=true;item.renewalKind='new-account';}
    item.renewalDueAt=new Date(source.expiresOn+'T20:00:00Z').toISOString();
    item.renewalTimingVersion=1;
   }
  }
  const tokenQuantity=g.input?.tokenCount||null,giftRecipient=g.input?.giftRecipient||null;if(giftRecipient||tokenQuantity){for(const item of items.values()){delete item.sourcePlanKey;item.fields=[];}}const order=crypto.randomUUID(),code=(await c.query('update public.payment_order_number_counter set last_number=last_number+1 where id=true returning last_number::text n')).rows[0]?.n;if(!code)throw fail(503,'Sifariş nömrəsi yaradıla bilmədi.');
  await c.query("insert into public.payment_orders(id,order_code,reservation_id,method_id,product_id,product_title,plan_id,plan_name,amount,currency,consent_accepted,payment_source,payment_confirmed,quantity,checkout_snapshot,receipt_bucket,receipt_path,receipt_mime,receipt_size,receipt_sha256) values($1,$2,$3,$4,'__cart__',$5,'cart',$6,$7,'AZN',true,$8,$9,$10,$11,$12,$13,$14,$15,$16)",[order,code,g.main_reservation_id,g.method_id,[...items.values()].map(x=>x.title).join(' + ').slice(0,500),items.size+' məhsul',Number(g.total_cents)/100,g.mode,g.mode==='wallet',lines.length,{cartVersion:2,cartGroupId:g.id,...(giftRecipient?{influencerGift:true}:{}),...(tokenQuantity?{tokenPurchaseCount:tokenQuantity}:{}),items:[...items.values()]},g.mode==='card'?config.receiptsBucket:null,receipt?.path||null,receipt?.mimeType||null,receipt?.size||null,receipt?.sha256||null]);
  if(g.input.orderConsent)await c.query("update public.payment_orders set checkout_snapshot=checkout_snapshot||jsonb_build_object('orderConsent',$2::jsonb) where id=$1",[order,JSON.stringify(g.input.orderConsent)]);
  await c.query('update mirpanel_community.shop_lines set order_id=$2 where checkout_id=$1',[g.id,order]);await c.query("update public.payment_reservations set status='reviewing',updated_at=clock_timestamp() where (id=$1 or cart_parent_reservation_id=$1) and status='reserved'",[g.main_reservation_id]);
  if(g.mode==='epoint'){
   const method=g.input.epointMethod;
   await c.query("update public.payment_orders set checkout_snapshot=checkout_snapshot||jsonb_build_object('epointPayment',jsonb_build_object('id',$2::text,'method',$3::text,'state','awaiting_payment')) where id=$1",[order,g.id,method]);
   await c.query('insert into mirpanel_community.epoint_purchases(id,order_id,user_id,method,cents,fee_basis_points,fee_source) values($1,$2,$3,$4,$5,$6,$7)',[g.id,order,g.user_id,method,g.total_cents,300,method==='m10'?'Sahibin 27.11.2026 təsdiqlədiyi m10 3% provayder xərci; müştəriyə əlavə haqq deyil':FEE_SOURCE]);
  }
  if(tokenQuantity)await recordTokenPurchase(c,order,g.user_id,tokenQuantity);
  else if(giftRecipient)await c.query('insert into mirpanel_community.influencer_gifts(order_id,donor_id,recipient_id) values($1,$2,$3)',[order,g.user_id,giftRecipient]);
  else {await c.query('insert into public.browser_order_owners(order_id,token_hash) values($1,$2)',[order,g.owner_hash]);if(g.user_id)await c.query('insert into mirpanel_community.community_order_owners(order_id,user_id) values($1,$2)',[order,g.user_id]);}
  if([...items.values()].some(x=>x.renewalOrderCode&&!x.scheduledNewAccount))await linkRenewals(c,g.id,order);
  await c.query("update mirpanel_community.shop_checkouts set state='submitted',order_id=$2,submitted_at=clock_timestamp() where id=$1",[g.id,order]);
  if(g.mode==='wallet'){
   await postLedger(c,{actor:g.user_id,user:g.user_id,key:g.id,cents:-Number(g.total_cents),kind:'purchase_debit',reason:'Səbət sifarişinin balansla ödənişi'});
   const renewal=[...items.values()].find(x=>x.renewalHoldContract);
   if(renewal){
    const r=await attachPaidCheckout(c,null,order);
    if(!r)throw fail(409,'Bu abunə üçün yeniləmə artıq ödənilib.');
    renewal.renewalScheduleId=r.id;
   }
   if(!giftRecipient&&!tokenQuantity)await allocateReadyStock(c,()=>createPaymentSecurity(config),order,[...items].map(([key,item])=>({...item,signature:signatures.get(key),renewal:!!item.renewalOrderCode})));
  }
  await c.query("insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata) values('customer',$1,'cart.submitted','order',$2,$3)",[g.user_id||'guest-cart',order,{checkoutId:g.id,orderCode:code,amountCents:Number(g.total_cents),lineCount:items.size,paymentSource:g.mode}]);
  await c.query("update mirpanel_community.shop_checkouts set state='submitted',order_id=$2,submitted_at=clock_timestamp() where id=$1",[g.id,order]);g.state='submitted';g.order_id=order;return group(c,g,true);
 }
 async function finish(c,g,receipt,preparedCatalog){if(g.model_version===2)return finishCart(c,g,receipt,preparedCatalog);if(g.state==='submitted')return group(c,g,true);if(g.state!=='reserved'||Date.parse(g.expires_at)<=Date.now())throw fail(409,'Rezervin vaxtı bitib. Səbətdən yenidən başlayın.');const lines=(await c.query('select * from mirpanel_community.shop_lines where checkout_id=$1 order by position',[g.id])).rows;
 for(const l of lines){let order;if(g.mode==='card'){const r=receipt;if(!r)throw fail(409,'Əvvəlcə çek yükləyin.');const f=g.user_id?'public.submit_payment_order_account_v1':'public.submit_payment_order_browser',args=[l.reservation_id,l.checkout_key,l.product_id,l.plan_id,l.title,l.plan_name,config.receiptsBucket,r.path,r.mimeType,r.size,r.sha256,l.snapshot.duration,g.owner_hash,...(g.user_id?[g.user_id]:[])];order=(await c.query('select '+f+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') value',args)).rows[0].value.id;
 }else{const n=(await c.query('update public.payment_order_number_counter set last_number=last_number+1 where id=true returning last_number::text n')).rows[0]?.n;if(!n)throw fail(503,'Sifariş nömrəsi yaradıla bilmədi.');order=crypto.randomUUID();await c.query("insert into public.payment_orders(id,order_code,reservation_id,method_id,product_id,product_title,plan_id,plan_name,amount,currency,consent_accepted,duration_months,payment_source,payment_confirmed) values($1,$2,$3,$4,$5,$6,$7,$8,$9,'AZN',true,$10,'wallet',true)",[order,n,l.reservation_id,g.method_id,l.product_id,l.title,l.plan_id,l.plan_name,Number(l.unit_cents)/100,l.snapshot.duration]);await c.query("update public.payment_reservations set status='reviewing',updated_at=clock_timestamp() where id=$1",[l.reservation_id]);await c.query('insert into mirpanel_community.community_order_owners(order_id,user_id) values($1,$2)',[order,g.user_id]);await c.query('insert into public.browser_order_owners(order_id,token_hash) values($1,$2)',[order,g.owner_hash]);}
 if(g.mode==='wallet')await c.query("insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata) values('customer',$1,'order.wallet_paid','order',$2,$3)",[g.user_id,order,{checkoutId:g.id,amountCents:Number(l.unit_cents),paymentConfirmed:true,delivered:false}]);
 const plan=(await c.query('select public.employee_plan_resolve($1,$2,$3,$4) id',[l.product_id,l.snapshot.sourcePlanKey,l.snapshot.signature,l.plan_name])).rows[0].id;
 await c.query('update public.payment_orders set quantity=1,canonical_plan_id=$2,checkout_snapshot=$3 where id=$1',[order,plan,{productId:l.product_id,planId:plan,sourcePlanKey:l.snapshot.sourcePlanKey,...(l.snapshot.panelService?{panelService:l.snapshot.panelService}:{}),...(l.snapshot.previousSubscriptionId?{previousSubscriptionId:l.snapshot.previousSubscriptionId,previousOrderCode:l.snapshot.previousOrderCode}:{}),...supportMetadata(l.snapshot),productName:l.title,planName:l.plan_name,unitPrice:Number(l.unit_cents)/100,oldUnitCents:l.snapshot.oldUnitCents??null,quantity:1,amount:Number(l.unit_cents)/100,cartGroupId:g.id,fields:l.snapshot.fields||[],...(l.snapshot.lineId?{lineId:l.snapshot.lineId}:{}),...(l.snapshot.playerIdentityCipher?{playerIdentityCipher:l.snapshot.playerIdentityCipher}:{}),...(l.snapshot.durationDays?{durationDays:l.snapshot.durationDays}:{}),...(l.snapshot.detailsCipher?{detailsCipher:l.snapshot.detailsCipher}:{})}]);await c.query('update mirpanel_community.shop_lines set order_id=$2 where id=$1',[l.id,order]);}
 if(g.mode==='wallet')await postLedger(c,{actor:g.user_id,user:g.user_id,key:g.id,cents:-Number(g.total_cents),kind:'purchase_debit',reason:'Səbət sifarişinin balansla ödənişi'});
 await c.query("update mirpanel_community.shop_checkouts set state='submitted',submitted_at=clock_timestamp() where id=$1",[g.id]);g.state='submitted';return group(c,g,true);}
 // A separate purchase is an explicit customer choice tied to an owned
 // checkout. The source reference makes the new purchase stable across tabs.
 async function separateOrderSource(pool,user,owner,id,managedCustomer){
  if(id==null)return null;
  if(!uuid(id))throw fail(400,'Ayrıca sifariş istinadı düzgün deyil.');
  const source=(await pool.query(
   "select g.id from mirpanel_community.shop_checkouts g where g.id=$1 and g.user_id=$2 and g.mode='epoint' and (not $3 or g.owner_hash=$4) and not exists (select 1 from mirpanel_community.shop_lines l where l.checkout_id=g.id and (l.snapshot->'renewal' is not null or l.snapshot->'netflixPurchase' is not null or l.snapshot->>'previousSubscriptionId' is not null))",
   [id,user,Boolean(managedCustomer),owner])).rows[0];
  if(!source)throw fail(404,'Ayrıca sifariş üçün əvvəlki alış tapılmadı.');
  return source.id;
 }
 return{
 async startProductPayment(req,owner,b,{onTiming}={}){
  if(!(config.epointProductPaymentsEnabled??(process.env.EPOINT_PRODUCT_PURCHASES_ENABLED==='true')))throw fail(503,'Məhsul üçün elektron ödəniş yoxlamadadır.');
  const method=b?.epointMethod;if(!walletMethodAllowedForUserAgent(method,req?.headers?.['user-agent']))throw fail(400,WALLET_DEVICE_ERROR);
  if(uuid(b?.requestId))console.info('PRODUCT_PAYMENT_OPENING',JSON.stringify({requestId:b.requestId,requestedMethod:externalMethod[method]?method:'invalid',phase:'requested'}));
  if(b?.consentAccepted!==true||!uuid(b?.requestId))throw fail(400,'Ödəniş qaydalarını qəbul edin.');if(b.checkoutConsentVersion!==undefined&&(b.checkoutConsentVersion!==checkoutConsentVersion||b.documentPolicyVersion!==currentDocumentPolicy().version))throw fail(409,'Razılıq mətni dəyişib. Şərtləri yenidən qəbul edin.');
  if(!Number.isSafeInteger(b?.expectedTotalCents))throw fail(400,'Sifarişin yekun məbləğini təsdiqləyin.');
  if(!externalMethod[method]||!epointPurchaseMethods(process.env)[method])throw fail(503,'Bu ödəniş üsulu aktiv deyil.');
  const {pool,user,managedCustomer,delegation}=await account(req);await ensureEpointPurchases(pool);
  if(!user)throw fail(401,'Hesabınıza daxil olun.');
  const recoveryMethod=method=>Object.hasOwn(externalMethod,method);
  const openCheckout=async(id,selected,previous=null)=>{
   try{return await startEpointCheckout(pool,user,{requestId:id,method:selected,...(previous?{previousPayment:previous}:{})},{purchaseId:id,onTiming,...(epointTransport?{send:epointTransport}:{})});}
   catch(error){if(recoveryMethod(selected)&&error.status===503)throw Object.assign(error,{paymentRef:id,code:'PAYMENT_OPENING_UNKNOWN'});throw error;}
  };
  const validateOpening=(id,result)=>{
   if(result.state==='declined')throw Object.assign(fail(409,'Ödəniş səhifəsi açıla bilmədi.'),{code:'PAYMENT_OPENING_DECLINED',paymentRef:id});
   if(result.state!=='credited'&&(result.state!=='ready'||!(result.redirect||result.widget)))throw Object.assign(fail(503,'Ödəniş səhifəsi açıla bilmədi. Bankın nəticəsi yoxlanılır.'),{code:'PAYMENT_OPENING_UNKNOWN',paymentRef:id});
  };
  const paymentTarget=async(id,effective,{paid=false,opening=null}={})=>{
   const paymentUrl='/odenis/epoint/'+(paid?'ugurlu':'odeme')+'?ref='+id;
   if(paid||effective!=='birbank')return {paymentUrl};
   const ready=opening||await readEpointPayment(pool,user,id);
   if(ready.status==='success')return {paymentUrl:'/odenis/epoint/ugurlu?ref='+id};
   if(ready.status==='failed'||ready.attemptAbandoned)throw previousPaymentPending(id);
   const providerRedirect=birbankQRRedirect(ready.redirect);
   return {paymentUrl,...(providerRedirect?{providerRedirect}:{})};
  };
  const attemptItems=xs=>JSON.stringify(xs.map(x=>[x.productId,x.planIndex,x.quantity,x.detailsTag||(x.details?crypto.createHmac('sha256',config.tokenSecret).update(JSON.stringify(x.details)).digest('hex'):null),x.termsVersion||null,x.draftId||null,x.lineId||null]));
  const separateFrom=await separateOrderSource(pool,user,owner,b.separateFrom,managedCustomer);
  b={...b,separateFrom};
  const askedBank=await checkOpenCartAttempts(pool,user,separateFrom,epointTransport);
  // Coming back, in any way, ends the earlier attempt. Only a payment the
  // customer already approved stays open and stops a second one.
  const closeAttempt=async old=>{
   const result=await abandonPurchaseAttempt(pool,user,old,{checked:askedBank?.has(old)===true,...(epointTransport?{send:epointTransport}:{})});
   if(result.confirming)throw previousPaymentPending(old);
   return result;
  };
  if(b.previousPayment){
   if(!uuid(b.previousPayment))throw fail(400,'Əvvəlki ödəniş istinadı düzgün deyil.');
   const prior=(await pool.query("select input from mirpanel_community.shop_checkouts where id=$1 and user_id=$2 and mode='epoint' and (not $3 or owner_hash=$4)",[b.previousPayment,user,Boolean(managedCustomer),owner])).rows[0];
   if((!prior||(prior.input.separateFrom??null)!==separateFrom||attemptItems(prior.input.items)!==attemptItems(cartInput(b.items)))&&await finishedAttempt(pool,user,b.previousPayment))delete b.previousPayment;
   else if(!prior||(prior.input.separateFrom??null)!==separateFrom)throw fail(409,'Əvvəlki ödəniş bu sifarişə aid deyil.');
  }
  // A deliberate new method on the same immutable basket is a return/switch,
  // including browser Back which may not have executed a client-side handler.
  if(!b.previousPayment){
   const key=attemptItems;
   const rows=(await pool.query("select g.id,g.input,g.total_cents,p.method,q.abandoned_at,q.id bank_request_id,q.state bank_state,q.result_status,q.candidate_transaction,q.abandon_reason from mirpanel_community.shop_checkouts g join mirpanel_community.epoint_purchases p on p.id=g.id left join mirpanel_community.epoint_checkout_requests q on q.id=g.id where g.user_id=$1 and (g.input->>'separateFrom') is not distinct from $2::text and p.paid_at is null and not exists(select 1 from mirpanel_community.epoint_purchases paid join mirpanel_community.epoint_checkout_requests pq on pq.id=paid.id where paid.paid_at is not null and coalesce(pq.attempt_family,pq.id)=coalesce(q.attempt_family,q.id)) and g.created_at>now()-interval '1 day' order by g.created_at desc limit 30",[user,separateFrom])).rows;
   let old=rows.find(x=>Number(x.total_cents)===b.expectedTotalCents&&key(x.input.items)===key(cartInput(b.items)));
   // That purchase was already completed from the balance: this is a new one.
   if(old&&await walletWinner(pool,user,old.id))old=null;
   if(old&&(old.abandoned_at||old.method!==method)){
    const result=await closeAttempt(old.id);if(result.status==='success')return {id:old.id,method:old.method,reused:true,paymentUrl:'/odenis/epoint/ugurlu?ref='+old.id};b.previousPayment=old.id;}
  }
  if(b.previousPayment){
   for(let step=0;step<20;step++){
    const next=(await pool.query(`select id,method,abandoned_at,state bank_state,result_status,candidate_transaction,abandon_reason
     from mirpanel_community.epoint_checkout_requests where previous_attempt=$1 and user_id=$2`,[b.previousPayment,user])).rows[0];
    if(!next)break;
    // Another tab can still point to Birbank after its replacement card has
    // itself closed. Advance past that card instead of reusing its dead link.
    if(bankAttemptTerminal(next)){b.previousPayment=next.id;continue;}
    if(next.method===method&&!next.abandoned_at)break;
    const result=await closeAttempt(next.id);
    if(result.status==='success')return {id:next.id,method:next.method,reused:true,paymentUrl:'/odenis/epoint/ugurlu?ref='+next.id};
    b.previousPayment=next.id;
   }
  }
  if(b.previousPayment){const prior=(await pool.query("select input from mirpanel_community.shop_checkouts where id=$1 and user_id=$2 and mode='epoint'",[b.previousPayment,user])).rows[0];if(!prior||attemptItems(prior.input.items)!==attemptItems(cartInput(b.items)))throw fail(409,'Əvvəlki cəhd bu səbətlə uyğun deyil. Səbəti yenidən yoxlayın.');}
  if(b.previousPayment){
   const wallet=await walletWinner(pool,user,b.previousPayment);if(wallet)return {id:wallet.id,settled:true,paymentUrl:'/odenis?completed='+wallet.id};
   try{await requireResolvedEpoint(pool,user,b.previousPayment,{...(epointTransport?{send:epointTransport}:{}),purpose:'purchase'});}
   catch(error){if(error.code==='PAYMENT_PREVIOUS_PENDING'||error.code==='PAYMENT_ALREADY_PAID')error.paymentRef=b.previousPayment;throw error;}
  }
  await ensureBalanceNumbers(pool);
  const prepared=await prepareQuote(cartInput(b.items));
  const lock='product-payment:'+user,checked=new Set();
  let guard;
  const release=async(commit=false)=>{
   if(!guard)return;
   const client=guard;guard=null;
   try{await client.query(commit?'commit':'rollback');}catch(error){client.release(error);throw error;}
   client.release();
  };
  retryOpening: for(;;){
  guard=await pool.connect();
  try{
   await guard.query('begin');
   const acquired=(await guard.query('select pg_try_advisory_xact_lock(hashtextextended($1,0)) acquired',[lock])).rows[0].acquired;
   if(!acquired)throw fail(409,'Ödəniş keçidi artıq hazırlanır. Eyni ödənişlə yenidən davam edin.');
   if(b.previousPayment){
    const next=(await guard.query("select id,method from mirpanel_community.epoint_checkout_requests where previous_attempt=$1 and user_id=$2",[b.previousPayment,user])).rows[0];
    if(next){const s=await readEpointCheckout(guard,user,next.id);if(s.status!=='success'&&(next.method!==method||method==='card'&&(s.status!=='pending'||!s.canResume)))throw previousPaymentPending(next.id);await release(true);const target=await paymentTarget(next.id,next.method,{paid:s.status==='success'});return {id:next.id,method:next.method,reused:true,...target};}
   }
   const comparable=items=>JSON.stringify(items.map(x=>[x.productId,x.planIndex,x.quantity,x.detailsTag||null,x.termsVersion||null,x.draftId||null,x.lineId||null]));
   const requested=cartInput(b.items).map(({details,...x})=>({...x,...(details?{detailsTag:crypto.createHmac('sha256',config.tokenSecret).update(JSON.stringify(details)).digest('hex')}:{})}));
   const recentWallet=await recentWalletWinner(guard,user,requested,separateFrom);
   if(recentWallet){await release(true);return {id:recentWallet.id,settled:true,paymentUrl:'/odenis?completed='+recentWallet.id};}
   const recent=(await guard.query(`select g.*,p.order_id,p.method,p.paid_at,q.state request_state,q.result_status,q.result_code,q.abandoned_at,q.abandon_reason,q.candidate_transaction from mirpanel_community.shop_checkouts g join mirpanel_community.epoint_purchases p on p.id=g.id left join mirpanel_community.epoint_checkout_requests q on q.id=g.id where g.user_id=$1 and g.mode='epoint' and g.state='submitted' and (g.input->>'separateFrom') is not distinct from $2::text and ($2 is not null or g.created_at>now()-interval '1 day') order by g.created_at desc limit 30`,[user,separateFrom])).rows;
   for(const old of recent){
    if(comparable(old.input.items)!==comparable(requested)||Number(old.total_cents)!==b.expectedTotalCents)continue;
    const wallet=await walletWinner(guard,user,old.id);
    if(wallet&&old.abandoned_at&&!b.previousPayment&&old.request_id!==b.requestId&&Date.now()-Date.parse(wallet.created_at)>10000)continue;
    if(wallet){await release(true);return {id:wallet.id,settled:true,paymentUrl:'/odenis?completed='+wallet.id};}
    const same=old.request_id===b.requestId;
    if(!separateFrom&&old.paid_at&&!same&&Date.now()-Date.parse(old.created_at)>10000)continue;
    // A retry of the exact same request can use its already-issued link; a
    // second round trip to Epoint is not needed to return that same attempt.
    const readyRetry=same&&old.method===method&&old.request_state==='ready'&&old.result_status==='new'&&!old.abandoned_at;
    if(!checked.has(old.id)&&!readyRetry&&!old.paid_at&&old.abandon_reason!=='customer_closed'&&!['failed','error','returned'].includes(old.result_status)&&!(old.request_state==='declined'&&!old.candidate_transaction)){await release();checked.add(old.id);if(!askedBank?.has(old.id))await reconcileEpoint(pool,old.id,{user,force:true,timeoutMs:3000,...(epointTransport?{send:epointTransport}:{})}).catch(()=>{});continue retryOpening;}
    const status=old.request_state?await readEpointCheckout(guard,user,old.id):null;
    // A fresh attempt needs the old one closed. Refresh always keeps its original request key.
    const cancelled=status?.status==='failed';
    if(cancelled&&same&&status.openingExpired&&method!=='card')throw Object.assign(fail(409,'Ödəniş səhifəsi açıla bilmədi: əvvəlki keçidin müddəti bitib. Seçilmiş üsulla yenidən davam edin.'),{code:'PAYMENT_LINK_EXPIRED'});
    if(cancelled&&!same){if(method==='card'&&!b.previousPayment)b.previousPayment=old.id;continue;}
    if(cancelled&&same&&method==='card')throw Object.assign(fail(409,'Ödəniş səhifəsi açıla bilmədi.'),{code:'PAYMENT_OPENING_DECLINED',paymentRef:old.id});
    if(status?.confirming)throw previousPaymentPending(old.id);
    // Closed, and its replacement is already paid: a new purchase of the same basket.
    if(!same&&!old.paid_at&&old.abandoned_at&&status?.status==='success')continue;
    // Another open attempt for this basket that cannot be reused is closed too.
    if(!same&&!old.paid_at&&status?.status==='pending'&&(old.abandoned_at||old.method!==method||!status.canResume)){
     await release();const result=await closeAttempt(old.id);
     if(result.status==='success')return {id:old.id,method:old.method,reused:true,paymentUrl:'/odenis/epoint/ugurlu?ref='+old.id};
     b.previousPayment??=old.id;continue retryOpening;
    }
    if(old.abandoned_at&&!old.paid_at&&!cancelled)throw previousPaymentPending(old.id);
    if(old.method!==method&&!old.paid_at){console.info('PRODUCT_PAYMENT_OPENING',JSON.stringify({requestId:b.requestId,checkoutId:old.id,requestedMethod:method,effectiveMethod:old.method,phase:'blocked_method_mismatch'}));throw Object.assign(fail(409,'Əvvəlki '+({card:'bank kartı','apple-pay':'Apple Pay','google-pay':'Google Pay',birbank:'Birbank',m10:'m10'}[old.method]||'elektron')+' əməliyyatının nəticəsi yoxlanılır. Seçdiyiniz üsulla yeni ödəniş başlanmadı.'),{code:'PAYMENT_METHOD_PENDING',paymentRef:old.id});}
    let opening=null;
    if(!old.request_state){await checkSavedNetflixRenewals(guard,old);}
    else if(recoveryMethod(method)&&status.status==='pending'&&!status.canResume)throw previousPaymentPending(old.id);
    await guard.query("insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata) values('customer',$1,'payment.opening_reused','order',$2,$3)",[user,old.order_id,{requestedMethod:method,effectiveMethod:old.method,checkoutId:old.id,providerState:status?.status||'pending'}]);
    await release(true);
    if(!old.request_state){opening=await openCheckout(old.id,old.method);if(recoveryMethod(method))validateOpening(old.id,opening);}
    const target=await paymentTarget(old.id,old.method,{paid:status?.status==='success'||opening?.state==='credited',opening});

    return {id:old.id,method:old.method,reused:true,...target};
   }
   const scopedAttempts=await bankAttempts(guard,user,requested,b.previousPayment,separateFrom);
   const paidScope=separateFrom&&scopedAttempts.find(a=>a.paid_at);
   if(paidScope){await release(true);return {id:paidScope.id,method:paidScope.input.epointMethod,reused:true,paymentUrl:'/odenis/epoint/ugurlu?ref='+paidScope.id};}
   const unresolved=scopedAttempts.find(a=>!a.paid_at&&!bankAttemptTerminal(a));
   if(unresolved)throw previousPaymentPending(unresolved.id);
   const g=await this.checkout(req,owner,{...b,mode:'epoint',methodId:BALANCE_METHOD},{client:guard,prepared,account:{pool,user,managedCustomer,delegation}});
   await release(true);
   const opening=await openCheckout(g.id,method,b.previousPayment);
   if(recoveryMethod(method))validateOpening(g.id,opening);
   await pool.query("insert into public.payment_audit_log(actor_type,actor_ref,action,entity_type,entity_id,metadata) values('customer',$1,'payment.opening_ready','order',$2,$3)",[user,g.orderId,{requestedMethod:method,effectiveMethod:method,checkoutId:g.id}]);
   const target=await paymentTarget(g.id,method,{paid:opening.state==='credited',opening});

   return {id:g.id,method,...target};
  }finally{await release();}
  }
 },
 async playerName(req,{productId,planIndex,values,termsVersion}){
  if(typeof productId!=='string'||!Number.isSafeInteger(planIndex)||planIndex<0)throw fail(400,'Paket məlumatı düzgün deyil.');
  const {pool}=await account(req,{verified:false});
  const [data,stock]=await Promise.all([catalog(),snapshot()]);
  const product=data.products.find(p=>p.id===productId&&p.active!==false),plan=product?.plans?.[planIndex];
  if(!plan)throw fail(404,'Paket tapılmadı.');
  const supplier=epinbyPlan(product,plan),inventory=inventoryAvailability(product,stock.find(p=>p.productId===productId));
  if(supplier?.type!=='TOPUP'||!inventory.plans[planIndex]?.canOrder||!acceptsTerms(termsInfo(product,plan,planIndex),termsVersion))throw fail(409,'Bu paket üçün hesab adı yoxlanılmır.');
  let details;
  try{details=validateDetails(supplier.fields,values);}catch(e){throw fail(400,e.message);}
  return createEpinbyOrders({security:createPaymentSecurity(config),transport:epinbyTransport}).playerName(pool,supplier,details);
 },
 async subscriptions(req){
  const {pool,user}=await account(req,{verified:false});if(!user)throw fail(401,'Hesabınıza daxil olun.');await ensureScheduledRenewals(pool);
  const sources=await subscriptionSources(catalog,snapshot);
  const [initial,renewals]=await Promise.all([customerSubscriptions(pool,user,catalog,snapshot,sources),listScheduledRenewals(pool,user)]);
  const pending=[...new Set(initial.subscriptions.map(row=>row.expiredRenewalPaymentId).filter(Boolean))].slice(0,3);
  let result=initial;
  if(pending.length){
   // The shared reconciliation lease applies across profile tabs and the background worker.
   await Promise.allSettled(pending.map(id=>reconcileEpoint(pool,id,{user,...(epointTransport?{send:epointTransport}:{})})));
   result=await customerSubscriptions(pool,user,catalog,snapshot,sources);
  }
  const data=sources.data;
  const methods=new Map();
  for(const row of result.subscriptions){const p=data?.products?.find(p=>p.id===row.productId);for(const o of row.options)if(p?.plans?.[o.index]){const key=JSON.stringify([p.id,o.index]);if(!methods.has(key))methods.set(key,await renewalMethod(pool,p,p.plans[o.index],o.index));if(methods.get(key)==='disabled')o.canRenew=false;}
   if(!row.options.some(o=>o.canRenew)){row.renewUrl=null;row.renewalUnavailable||=data&&sources.stock?'Məhsulun satışı və ya yenilənməsi hazırda bağlıdır.':'Satış məlumatı hazırda alınmır. Yenidən yoxlayın.';}
   const renewal=renewals.find(r=>r.sourceId===row.id&&r.state!=='cancelled');if(renewal){row.renewalMessage=renewal.status;row.renewalBlocked=true;}
  }return {...result,renewals};
 },
 async renewal(req,b,owner=null){const {pool,user,managedCustomer}=await account(req);if(!user)throw fail(401,'Hesabınıza daxil olun.');await ensureScheduledRenewals(pool);if(b.action==='options'){let result=await this.subscriptions(req),source=result.subscriptions.find(x=>x.id===b.sourceId);if(!source)throw fail(404,'Abunəlik tapılmadı.');
   // Opening the packages again is a return from an unpaid renewal attempt.
   if(source.openRenewal?.unpaidAttempt&&!managedCustomer){
    const left=await abandonPurchaseAttempt(pool,user,source.openRenewal.id,{...(epointTransport?{send:epointTransport}:{})}).catch(()=>null);
    if(left&&!left.confirming){result=await this.subscriptions(req);source=result.subscriptions.find(x=>x.id===b.sourceId)??source;}
    else if(left?.confirming)source.openRenewal.confirming=true;
   }source.options=(source.options||[]).map(o=>({...o,instant:false}));if(source.productId==='netflix'){
   const p=(await checkoutCatalog()).products.find(p=>p.id==='netflix');
   if(p)source.options=source.options.map(o=>{
    const plan=p.plans[o.index],terms=plan&&termsInfo(p,plan,o.index);
    return terms?.confirmationEnabled&&terms.terms?{...o,terms:terms.terms,termsVersion:terms.termsVersion}:o;
   });
  }return source;}if(b.action==='cart-select'&&b.productId==='netflix'){
  if(!owner)throw fail(400,'Səbət istinadı yoxdur.');
  const p=(await checkoutCatalog()).products.find(p=>p.id==='netflix'&&p.active!==false),plan=p?.plans?.[b.planIndex],period=subscriptionPeriod(plan);
  if(!plan||plan.active===false||period?.unit!=='months'||![1,3,6].includes(period.count))throw fail(409,'Paket hazırda əlçatan deyil.');
  const availability=inventoryAvailability(p,(await snapshot()).find(r=>r.productId===p.id));
  if(availability.salesDisabled||!availability.plans[b.planIndex]?.active)throw fail(409,'Paket hazırda satışda deyil.');
  const terms=termsInfo(p,plan,b.planIndex);
  if(terms.fields.length)throw fail(409,'Netflix paketinin alış forması yoxlanmalıdır.');
  if(terms.confirmationEnabled&&terms.terms&&!acceptsTerms(terms,b.termsVersion))
   throw fail(409,'Paketin şərtlərini yenidən təsdiqləyin.');
  return tx(pool,async c=>{
   const source=await verifyNetflixPurchase(c,user,b.sourceId,b.expiresOn);
   if(source.dueAt&&await renewalMethod(c,p,plan,b.planIndex)==='disabled')throw fail(409,'Bu paket üçün yeniləmə bağlıdır.');
   const old=(await c.query("select id from mirpanel_community.shop_drafts where owner_hash=$1 and user_id=$2 and renewal->>'id'=$3 and renewal->>'kind'='netflix-new' and removed_at is null and expires_at>clock_timestamp() order by created_at limit 1",[owner,user,source.id])).rows[0];
   const saved=await draftService().save({pool:c,user},owner,{id:old?.id||crypto.randomUUID(),productId:p.id,planIndex:b.planIndex,values:{},termsVersion:terms.termsVersion},source);
   return {...saved,productId:p.id,planIndex:b.planIndex,quantity:1,...(source.dueAt?{renewalSourceId:source.id,renewalExpiresOn:source.expiresOn}:{})};
  });
 }if(b.action==='cart-select'){if(!owner)throw fail(400,'Səbət istinadı yoxdur.');const q=await this.renewal(req,{...b,action:'existing-quote'});return tx(pool,async c=>{const source=await verifyRenewal(c,user,b.sourceId,b.productId,b.expiresOn,{existing:true,lock:true});await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))',['renewal-draft:'+owner+':'+source.id]);const old=(await c.query("select id,plan_index,renewal from mirpanel_community.shop_drafts where owner_hash=$1 and user_id=$2 and renewal->>'id'=$3 and renewal->>'expiresOn'=$4 and removed_at is null and expires_at>clock_timestamp() order by created_at limit 1",[owner,user,source.id,source.expiresOn])).rows[0];if(old?.plan_index===b.planIndex&&old.renewal?.flow==='cart'){const saved=(await draftService().list({pool:c,user},owner)).items.find(x=>x.draftId===old.id);if(saved)return saved;}const saved=await draftService().save({pool:c,user},owner,{id:old?.id||crypto.randomUUID(),productId:b.productId,planIndex:b.planIndex,values:q.values,termsVersion:q.termsVersion},{...source,flow:'cart',detailsPending:true},{partial:true});return {...saved,productId:b.productId,planIndex:b.planIndex,quantity:1,renewalSourceId:source.id,renewalExpiresOn:source.expiresOn};});}if(b.action==='cancel')return cancelScheduledRenewal(pool,user,b.id);const data=await checkoutCatalog();if(b.action==='existing-quote'){
 const p=data.products.find(p=>p.id===b.productId&&p.active!==false),plan=p?.plans?.[b.planIndex];if(!p||!plan||!renewalProductAllowed(p,plan)||!subscriptionPeriod(plan))throw fail(409,'Bu paket yenilənmə üçün uyğun deyil.');
 if(await renewalMethod(pool,p,plan,b.planIndex)==='disabled')throw fail(409,'Bu paket üçün yenilənmə bağlıdır.');
 const source=await verifyRenewal(pool,user,b.sourceId,p.id,b.expiresOn,{existing:true});
 const availability=inventoryAvailability(p,(await snapshot()).find(r=>r.productId===p.id));if(availability.salesDisabled||!availability.plans[b.planIndex]?.active)throw fail(409,'Paket hazırda satışda deyil.');
 const t=renewalTerms(p,plan,termsInfo(p,plan,b.planIndex)),price=await unitPrice(pool,user,p,plan,b.planIndex);let values={};
 if(p.id==='spotify'){const email=await renewalAccountEmail(pool,createPaymentSecurity(config),source,user);if(email)values.email=email;}
 return {documentPolicyVersion:currentDocumentPolicy().version,checkoutConsentVersion,cents:price.price,source,fields:t.fields,terms:t.terms,termsVersion:t.termsVersion,confirmationEnabled:true,values,plan:plan.label||plan.name,...(p.id==='netflix'?{period:subscriptionPeriod(plan)}:{})};
 }throw fail(409,'Yeniləmə axını yenilənib. Abunəliklərim bölməsini yenidən açın.');},
 async saveDraft(req,owner,b){
  if(b?.productId===TOKEN_PRODUCT)throw fail(409,'Bu məhsul artıq satılmır.');
  const scope=await account(req,{verified:false});
  if(Object.hasOwn(b,'subscriptionSourceId')&&config.allowLegacyRenewalCheckout!==true)throw fail(409,'Yeniləmə axını yenilənib. Abunəliklərim bölməsini yenidən açın.');
  if(Object.hasOwn(b,'subscriptionSourceId'))return tx(scope.pool,async c=>{const source=await verifySubscriptionPurchase(c,scope.user,b.subscriptionSourceId,b.productId,b.subscriptionExpiresOn);await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))',['subscription-draft:'+owner+':'+source.id]);const old=(await c.query("select id from mirpanel_community.shop_drafts where owner_hash=$1 and user_id=$2 and renewal->>'id'=$3 and renewal->>'kind'='repurchase' and removed_at is null and expires_at>now() order by created_at limit 1",[owner,scope.user,source.id])).rows[0];return draftService().save({...scope,pool:c},owner,{...b,id:old?.id||b.id},source);});
  if(!Object.hasOwn(b,'renewalId'))return draftService().save(scope,owner,b);
  if(b.renewalKind!=='existing'&&config.allowLegacyRenewalCheckout!==true)throw fail(409,'Yenilənmə sistemi yenilənib. Səhifəni yenidən açın və “Yenilə” düyməsindən istifadə edin.');
  return tx(scope.pool,async c=>{
   if(typeof b.renewalExpiresOn!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(b.renewalExpiresOn))throw fail(400,'Abunəliyin müddəti düzgün deyil.');
   if(b.renewalKind==='existing'){const p=(await checkoutCatalog()).products.find(p=>p.id===b.productId);if(!renewalProductAllowed(p,p?.plans?.[b.planIndex])||!subscriptionPeriod(p?.plans?.[b.planIndex]))throw fail(409,'Məhsul yenilənmə üçün uyğun deyil.');}
   const renewal=await verifyRenewal(c,scope.user,b.renewalId,b.productId,b.renewalExpiresOn,{existing:b.renewalKind==='existing',lock:true});
   if(renewal.kind==='existing'&&b.productId==='spotify'){const email=await renewalAccountEmail(c,createPaymentSecurity(config),renewal,scope.user);if(email&&String(b.values?.email||'').trim().toLowerCase()!==email.trim().toLowerCase())throw fail(409,'Mövcud Spotify hesabının e-poçtunu təsdiqləyin.');}
   await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))',['renewal-draft:'+owner+':'+renewal.id]);
   const old=(await c.query("select id,renewal from mirpanel_community.shop_drafts where owner_hash=$1 and user_id=$2 and renewal->>'id'=$3 and renewal->>'expiresOn'=$4 and removed_at is null and expires_at>clock_timestamp() order by created_at limit 1",[owner,scope.user,renewal.id,renewal.expiresOn])).rows[0];if(old?.renewal?.flow==='cart')renewal.flow='cart';
   return draftService().save({...scope,pool:c},owner,{...b,id:old?.id||b.id},renewal);
  });
 },
 async getDraft(req,owner,id){return draftService().get(await account(req,{verified:false}),owner,id);},
 async draftReceipt(req,owner,id){return draftService().receipt(await account(req,{verified:false}),owner,id);},
 async listDrafts(req,owner){return draftService().list(await account(req,{verified:false}),owner);},
 async removeDrafts(req,owner,ids){return draftService().remove(await account(req,{verified:false}),owner,ids);},
 async prices(req){const {pool,user}=await account(req,{verified:false});return customerPrices(pool,user,await catalog());},
 async checkEpinbyAccount(req,b){
  const {pool,user}=await account(req,{verified:false});
  await ready(pool);
  if(typeof b?.productId!=='string'||!Number.isSafeInteger(b.planIndex)||b.planIndex<0)throw fail(400,'Məhsul və paket seçin.');
  const [data,stock]=await Promise.all([catalog(),snapshot()]);
  const p=data.products.find(x=>x.id===b.productId&&x.active!==false),plan=p?.plans?.[b.planIndex];
  if(!plan||!inventoryAvailability(p,stock.find(item=>item.productId===p.id)).plans[b.planIndex]?.canOrder)throw fail(409,'Bu paket hazırda satışda deyil.');
  if(b.termsVersion!==termsInfo(p,plan,b.planIndex).termsVersion)throw fail(409,'Paketin məlumatı dəyişib. Pəncərəni yenidən açın.');
  const result=await epinbyService().check(pool,p,plan,b.values);
  if(!result.allowCheckout)return result;
  const {price}=await unitPrice(pool,user,p,plan,b.planIndex);
  return {...result,unitCents:price};
 },
 async quote(req,items,owner=null,giftRecipient=null,tokenQuantity=null){const {pool,user}=await account(req,{verified:false});await ready(pool);const tokenItem=cartInput(items).some(x=>x.productId===TOKEN_PRODUCT);if(tokenItem){validateTokenCount(tokenQuantity);if(giftRecipient||items.length!==1||items[0].quantity!==1||items[0].draftId||items[0].details)throw fail(400,'Token alışı ayrıca aparılmalıdır.');}else if(tokenQuantity!==null)throw fail(400,'Token məhsulunu seçin.');if(giftRecipient){await ensureInfluencers(pool);await influencerRecipient(pool,giftRecipient,{donor:user});if(cartInput(items).length!==1||items[0].quantity!==1||items[0].draftId||items[0].details)throw fail(400,'Bir hədiyyə paketi seçin.');}const [result,balanceCents]=await Promise.all([quote(pool,items,user,false,owner,giftRecipient,tokenQuantity),user?displayBalance(pool,user):null]);return{...result,items:result.items.map(({panelService,...item})=>item),documentPolicyVersion:currentDocumentPolicy().version,checkoutConsentVersion,...(tokenQuantity?{tokenCount:tokenQuantity}:{}),balanceCents,...(user&&balanceCents===null?{balanceUnavailable:true}:{}),...(giftRecipient||tokenQuantity?{buyerKey:user?crypto.createHmac('sha256',config.tokenSecret).update('gift-buyer:'+user).digest('hex'):null}:{})};},
 async checkout(req,owner,b,internal){if(b?.mode==='epoint'&&!walletMethodAllowedForUserAgent(b.epointMethod,req?.headers?.['user-agent']))throw fail(400,WALLET_DEVICE_ERROR);const {pool,user,managedCustomer,delegation}=internal?.account??await account(req);if(b.mode==='epoint'&&(!(config.epointProductPaymentsEnabled??(process.env.EPOINT_PRODUCT_PURCHASES_ENABLED==='true'))||!epointPurchaseMethods(process.env)[b.epointMethod]))throw fail(503,'Bu elektron alış üsulu aktiv deyil.');if(b.mode==='epoint'&&!internal)await ensureEpointPurchases(pool);if(config.productCardPaymentsPaused&&b.mode==='card')throw productCardPaymentUnavailable();if(b.previousPayment&&!uuid(b.previousPayment))throw fail(400,'Əvvəlki ödəniş istinadı düzgün deyil.');await ready(internal?.client??pool);if(b.consentAccepted!==true)throw fail(400,'Sifariş şərtlərini qəbul edin.');if(b.checkoutConsentVersion!==undefined&&(b.checkoutConsentVersion!==checkoutConsentVersion||b.documentPolicyVersion!==currentDocumentPolicy().version))throw fail(409,'Razılıq mətni dəyişib. Səhifəni yeniləyib şərtləri yenidən qəbul edin.');if(!uuid(b.requestId)||!['card','wallet','epoint'].includes(b.mode)||b.mode==='card'&&!uuid(b.methodId))throw fail(400,'Ödəniş seçimi düzgün deyil.');if(b.mode==='wallet'&&!user)throw fail(401,'Balansla ödəniş üçün daxil olun.');const giftRecipient=b.giftRecipient??null;if(giftRecipient){await ensureInfluencers(pool);if(b.mode!=='wallet'||!Number.isSafeInteger(b.expectedTotalCents))throw fail(400,'Hədiyyənin məbləğini təsdiqləyin.');owner=crypto.createHmac('sha256',config.tokenSecret).update('influencer-gift:'+user).digest('hex');}const separateFrom=await separateOrderSource(internal?.client??pool,user,owner,b.separateFrom,managedCustomer);const requested=cartInput(b.items),tokenQuantity=requested.some(x=>x.productId===TOKEN_PRODUCT)?validateTokenCount(b.tokenCount):null;if(tokenQuantity){if(giftRecipient||requested.length!==1||requested[0].quantity!==1||requested[0].draftId||requested[0].details||b.mode!=='wallet'||!Number.isSafeInteger(b.expectedTotalCents))throw fail(400,'Token alışını və məbləğini təsdiqləyin.');await ensureTokens(pool);owner=crypto.createHmac('sha256',config.tokenSecret).update('token-purchase:'+user).digest('hex');}else if(b.tokenCount!=null)throw fail(400,'Token məhsulunu seçin.');if(giftRecipient&&(requested.length!==1||requested[0].quantity!==1||requested[0].draftId||requested[0].details))throw fail(400,'Bir hədiyyə paketi seçin.');if(separateFrom&&(giftRecipient||tokenQuantity||b.mode==='card'))throw fail(400,'Bu sifariş ayrıca alış üçün uyğun deyil.');const input={...(separateFrom?{separateFrom}:{}),...(b.previousPayment?{previousPayment:b.previousPayment}:{}),items:requested.map(({details,...x})=>({...x,...(details?{detailsTag:crypto.createHmac('sha256',config.tokenSecret).update(JSON.stringify(details)).digest('hex')}:{} )})),mode:b.mode,methodId:b.mode==='epoint'?externalMethod[b.epointMethod].id:b.mode==='wallet'?BALANCE_METHOD:b.methodId,...(b.mode==='epoint'?{epointMethod:b.epointMethod}:{}),...(giftRecipient?{giftRecipient}:{}),...(tokenQuantity?{tokenCount:tokenQuantity}:{})};
 if(b.mode==='wallet'&&!giftRecipient&&!tokenQuantity){
  const attempts=await bankAttempts(pool,user,input.items,b.previousPayment,separateFrom);
  for(const attempt of attempts)if(!attempt.paid_at&&!attempt.bank_request_id){
   // The provider call can start only after its request row is claimed.
   await abandonPurchaseAttempt(pool,user,attempt.id,{onlyUnissued:true});
  }
  // Issued, unresolved attempts: live Epoint status first (no lock held over the network).
  const open=attempts.filter(a=>!a.paid_at&&a.bank_request_id&&!bankAttemptTerminal(a)).map(a=>a.id);
  await verifyAttemptsForWallet(pool,user,open,epointTransport?{send:epointTransport}:{});
 }
 const prepared=internal?.prepared??await prepareQuote(requested);
 const result=await (internal?run=>run(internal.client):run=>tx(pool,run))(async c=>{if(b.mode==='wallet'&&!giftRecipient&&!tokenQuantity)await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))',['product-payment:'+user]);await requireCheckoutAccount(c,user,{lock:true});await c.query('select pg_advisory_xact_lock(714025001)');await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))',[owner+b.requestId]);const old=(await c.query('select * from mirpanel_community.shop_checkouts where owner_hash=$1 and request_id=$2',[owner,b.requestId])).rows[0];if(old){if(JSON.stringify(old.input)!==JSON.stringify(input)){// jsonb key order is not a request identity
 const comparable=o=>[o.items.map(x=>[x.productId,x.planIndex,x.quantity,x.detailsTag||null,x.termsVersion||null,x.draftId||null,x.lineId||null]),o.mode,o.methodId,o.giftRecipient||null,o.tokenCount||null,o.epointMethod||null,o.separateFrom||null];if(JSON.stringify(comparable(old.input))!==JSON.stringify(comparable(input)))throw fail(409,'Təkrar sorğu əvvəlki səbətlə uyğun deyil.');}if(old.user_id&&old.user_id!==user)throw fail(403,'Sifariş hesabı uyğun deyil.');return group(c,old);}
  if(b.previousPayment&&b.mode!=='wallet'){const next=(await c.query("select * from mirpanel_community.shop_checkouts where user_id=$1 and input->>'previousPayment'=$2 order by created_at limit 1",[user,b.previousPayment])).rows[0];if(next){if(next.mode!==b.mode||next.input.epointMethod!==b.epointMethod)throw previousPaymentPending(next.id);return group(c,next);}}
 if(b.mode==='wallet'&&!giftRecipient&&!tokenQuantity){
  const attempts=await bankAttempts(c,user,input.items,b.previousPayment,separateFrom);
  if(b.previousPayment&&!attempts.some(a=>a.id===b.previousPayment)){
   if(!await finishedAttempt(c,user,b.previousPayment))throw fail(409,'Əvvəlki ödəniş bu səbətə aid deyil.');
   b={...b,previousPayment:undefined};delete input.previousPayment;
  }
  for(const a of attempts){const winner=await walletWinner(c,user,a.id);if(winner)return group(c,winner);}
  const paid=attempts.find(a=>a.paid_at);if(paid)return group(c,paid);
  const recent=await recentWalletWinner(c,user,input.items,separateFrom);if(recent&&(separateFrom||b.expectedTotalCents===undefined||Number(recent.total_cents)===b.expectedTotalCents))return group(c,recent);
  const unresolved=attempts.find(a=>!bankAttemptTerminal(a));if(unresolved)throw previousPaymentPending(unresolved.id);
  const previous=attempts.find(attempt=>attempt.matches_items);if(previous)b={...b,previousPayment:previous.id};
  if(b.previousPayment)input.previousPayment=b.previousPayment;
 }
 if(prepared.error)throw prepared.error;
 if(giftRecipient)await influencerRecipient(c,giftRecipient,{lock:true,donor:user});const q=await quote(c,requested,user,true,owner,giftRecipient,tokenQuantity,b.previousPayment||null,prepared),id=crypto.randomUUID();if(separateFrom&&q.items.some(x=>x.renewal||x.netflixPurchase||x.previousSubscriptionId))throw fail(409,'Abunəlik alışını öz sifarişindən davam etdirin.');if(b.expectedTotalCents!==undefined&&b.expectedTotalCents!==q.totalCents)throw fail(409,'Qiymət dəyişdi. Yeni məbləği yoxlayıb yenidən təsdiqləyin.');if(b.mode==='epoint'&&(q.totalCents<100||q.totalCents>50000||q.items.some(x=>x.renewal&&x.renewal.kind!=='existing')))throw fail(400,'Bu alış elektron ödəniş üçün uyğun deyil. Məbləğ 1–500 ₼ olmalıdır; yenilənmə üçün balansla ödəniş seçin.');if(b.mode==='epoint')await c.query("insert into public.payment_methods(id,stable_code,display_name,method_type,provider_name,holder_name,last4,color,icon,active,archived,sort_order,daily_limit,limit_mode,admin_note) values($1,$2,$3,'wallet',$3,'','0000','#151515','wallet',false,true,998,10000,'unlimited','Elektron məhsul ödənişi; balans mədaxili deyil') on conflict(id) do nothing",[input.methodId,'epoint-product-'+b.epointMethod,externalMethod[b.epointMethod].name]);if(b.mode==='wallet')await c.query("insert into public.payment_methods(id,stable_code,display_name,method_type,provider_name,holder_name,last4,color,icon,active,archived,sort_order,daily_limit,limit_mode,admin_note) values($1,'internal-account-balance','Hesab balansı','wallet','MirPanel balansı','','0000','#151515','wallet',false,true,999,10000,'unlimited','Daxili balans uçotu; bank kartı deyil') on conflict(id) do nothing",[BALANCE_METHOD]);
 if(!(await c.query('select enabled from mirpanel_community.cart_v2_release where id')).rows[0]?.enabled)throw fail(503,'Alış xidməti yenilənir. Səbətiniz qorunur.');
 {const policy=b.documentPolicyVersion?currentDocumentPolicy():{version:null,sections:[]};if(b.documentPolicyVersion&&b.documentPolicyVersion!==policy.version)throw fail(409,'Sayt qaydaları dəyişib. Səhifəni yeniləyib qaydaları yenidən təsdiqləyin.');const customer=(await c.query('select name,email from mirpanel_community."user" where id=$1',[user])).rows[0];const at=(await c.query('select clock_timestamp() at')).rows[0].at;input.orderConsent=captureOrderConsent(customer||{},q.items,at,policy);if(b.checkoutConsentVersion===checkoutConsentVersion)Object.assign(input.orderConsent,{statement:checkoutConsentStatement,statementVersion:checkoutConsentVersion,immediateExecutionConsent:true});if(managedCustomer&&delegation)input.orderConsent.acceptedBy={type:'admin-delegate',actorId:delegation.actorId,customerId:user,grantId:delegation.grantId};input.orderConsent.paymentMethod=b.mode==='wallet'?'MirPanel balansı':b.mode==='epoint'?externalMethod[b.epointMethod].name:(await c.query('select display_name from public.payment_methods where id=$1',[input.methodId])).rows[0]?.display_name||null;}
 const g=(await c.query("insert into mirpanel_community.shop_checkouts(id,owner_hash,user_id,request_id,mode,method_id,input,total_cents,expires_at,model_version) values($1,$2,$3,$4,$5,$6,$7,$8,clock_timestamp()+interval '10 minutes',2) returning *",[id,owner,user,b.requestId,b.mode,input.methodId,input,q.totalCents])).rows[0];let position=0;
 if(q.items.some(x=>x.renewal))await reserveRenewals(c,user,id,q.items);
 const mainKey=crypto.randomUUID(),mainIdem=crypto.randomUUID();let parent;
 if(b.mode==='card')parent=(await c.query("select public.inventory_reserve_payment($1,'__cart__','cart',$2,'AZN',$3,$4,null,10,false) value",[b.methodId,q.totalCents/100,mainIdem,mainKey])).rows[0].value.id;
 else parent=(await c.query("insert into public.payment_reservations(method_id,product_id,plan_id,amount,currency,idempotency_key,checkout_key,expires_at) values($1,'__cart__','cart',$2,'AZN',$3,$4,$5) returning id",[g.method_id,q.totalCents/100,mainIdem,mainKey,g.expires_at])).rows[0].id;
 const parentExpiry=(await c.query('select expires_at from public.payment_reservations where id=$1',[parent])).rows[0].expires_at;
 await c.query('update mirpanel_community.shop_checkouts set main_reservation_id=$2,main_checkout_key=$3,expires_at=$4 where id=$1',[id,parent,mainKey,parentExpiry]);g.main_reservation_id=parent;g.main_checkout_key=mainKey;g.expires_at=parentExpiry;
 const netflixRooms=q.items.some(x=>x.productId==='netflix')&&await roomSalesInstalled(c);
 const netflixSales=netflixRooms&&await independentNetflixSales(c);
 if(netflixSales)await drainReadyStock(c,()=>createPaymentSecurity(config));
 if(netflixRooms)await c.query("select set_config('mirpanel.netflix_room_checkout','true',true)");
 if(netflixRooms&&q.items.some(x=>x.productId==='netflix'&&!x.renewal&&(![1,3,6].includes(x.duration)||x.durationDays)))
  throw fail(409,'Bu Netflix paketi hazır otaqla təhvil üçün əlçatan deyil.');
 for(const x of q.items)for(let n=0;n<x.quantity;n++){const roomStock=netflixRooms&&x.productId==='netflix'&&!x.renewal&&!x.netflixPurchase;const ck=crypto.randomUUID(),ik=crypto.randomUUID();await c.query("select set_config('mirpanel.inventory_required',$1,true)",[x.tracked&&!x.renewal&&!x.netflixPurchase&&(!netflixRooms||x.productId!=='netflix'||netflixSales&&!x.renewal)?x.productId:'']);let rid;try{rid=(await c.query("insert into public.payment_reservations(method_id,product_id,plan_id,amount,currency,idempotency_key,checkout_key,expires_at,capacity_shadow,cart_parent_reservation_id) values($1,$2,$3,$4,'AZN',$5,$6,(select expires_at from public.payment_reservations where id=$7),true,$7) returning id",[g.method_id,x.productId,String(x.planIndex),x.unitCents/100,ik,ck,parent])).rows[0].id;
 if(roomStock)await reserveNetflixRoom(c,rid,{allowWaiting:netflixSales});
 }catch(e){if(String(e.message).includes('INVENTORY_EMPTY')||roomStock&&e.status===409)throw stockConflict(x.title);throw e;}
 await c.query('insert into mirpanel_community.shop_lines(checkout_id,position,reservation_id,checkout_key,product_id,plan_id,title,plan_name,image,unit_cents,snapshot) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',[id,position++,rid,ck,x.productId,String(x.planIndex),x.title,x.planName,x.image,x.unitCents,netflixRooms&&x.productId==='netflix'?{...x,tracked:netflixSales&&!x.renewal&&!x.netflixPurchase&&x.tracked,...(roomStock?{roomStock:true}:{})}:x]);}
 return b.mode!=='card'?{...await finish(c,g,null,prepared[0]),orderCreated:true}:group(c,g);}).catch(async error=>{
  if(b.mode==='wallet'&&error.status===409&&error.message==='Balans kifayət etmir.'){
   error.code='CHECKOUT_BALANCE_INSUFFICIENT';
   if(Number.isSafeInteger(b.expectedTotalCents)){
    const balance=await displayBalance(pool,user).catch(()=>null);
    if(Number.isSafeInteger(balance))error.shortfallCents=Math.max(0,b.expectedTotalCents-balance);
   }
  }
  throw error;
 });
 if(b.mode==='wallet'&&result.orderCreated&&result.orderId)void sellerOrderCommitted(pool,{orderId:result.orderId});
 return result;
 },
 async tokenStatus(req,requestId){const {pool,user}=await account(req,{verified:false});if(!user)throw fail(401,'Hesabınıza daxil olun.');if(!uuid(requestId))throw fail(400,'Alış identifikatoru düzgün deyil.');const owner=crypto.createHmac('sha256',config.tokenSecret).update('token-purchase:'+user).digest('hex'),g=(await pool.query('select * from mirpanel_community.shop_checkouts where owner_hash=$1 and request_id=$2 and user_id=$3 and input ? \'tokenCount\'',[owner,requestId,user])).rows[0];return g?group(pool,g):{paymentConfirmed:false};},
 async giftStatus(req,requestId){const {pool,user}=await account(req,{verified:false});if(!user)throw fail(401,'Hesabınıza daxil olun.');if(!uuid(requestId))throw fail(400,'Hədiyyə identifikatoru düzgün deyil.');const owner=crypto.createHmac('sha256',config.tokenSecret).update('influencer-gift:'+user).digest('hex'),g=(await pool.query('select * from mirpanel_community.shop_checkouts where owner_hash=$1 and request_id=$2 and user_id=$3 and input ? \'giftRecipient\'',[owner,requestId,user])).rows[0];return g?group(pool,g):{paymentConfirmed:false};},
 // For the 409 log only: which payment blocked the purchase. No customer data.
 async paymentBlocker(req,id){
  const {pool,user}=await account(req,{verified:false});if(!user||!uuid(id))return null;
  const row=(await pool.query('select state,result_status status,extract(epoch from clock_timestamp()-created_at)::int age from mirpanel_community.epoint_checkout_requests where id=$1 and user_id=$2',[id,user])).rows[0];
  return row?{ref:id,state:row.state,status:row.status,ageSeconds:row.age}:null;
 },
 async abandonPayment(req,owner,id){const {pool,user,managedCustomer}=await account(req,{verified:false});if(!user)throw fail(401,'Hesabınıza daxil olun.');if(!uuid(id))throw fail(400,'Ödəniş istinadı düzgün deyil.');if(managedCustomer)await owned(pool,id,owner,user);return abandonPurchaseAttempt(pool,user,id,{...(epointTransport?{send:epointTransport}:{})});},
 async paymentSelection(req,owner,id,{force=false,automatic=false,observe=false}={}){
  const {pool,user,managedCustomer}=await account(req,{verified:false});if(!user)throw fail(401,'Hesabınıza daxil olun.');await ready(pool);
  if(!uuid(id))throw fail(400,'Ödəniş istinadı düzgün deyil.');
  let g=(await pool.query("select * from mirpanel_community.shop_checkouts where id=$1 and user_id=$2 and mode='epoint'",[id,user])).rows[0];
  if(!g||managedCustomer&&g.owner_hash!==owner)throw fail(404,'Elektron ödəniş tapılmadı.');
  if(!(await pool.query('select to_regclass($1) present',['mirpanel_community.epoint_checkout_requests'])).rows[0].present||
     !(await pool.query('select 1 from mirpanel_community.epoint_checkout_requests where id=$1',[id])).rowCount){
   await abandonPurchaseAttempt(pool,user,id,{onlyUnissued:true});
  }
  const items=cartInput(g.input.items).map(({details,...x})=>x);
  const wallet=await walletWinner(pool,user,id);if(wallet)return {id:wallet.id,status:'success',separateFrom:g.input.separateFrom??null,items};
  // A bookmarked return may refer to a terminal ancestor. Check the newest
  // attempt in that same checkout family instead of reviving the prior block.
  const newest=(await pool.query(`select s.* from mirpanel_community.epoint_checkout_requests current
   join mirpanel_community.epoint_checkout_requests n on coalesce(n.attempt_family,n.id)=coalesce(current.attempt_family,current.id)
   join mirpanel_community.shop_checkouts s on s.id=n.id
   where current.id=$1 and current.user_id=$2 and n.user_id=$2 and s.user_id=$2 and s.mode='epoint'
   and s.input->'items'=$3::jsonb and (s.input->>'separateFrom') is not distinct from $6::text and (not $4 or s.owner_hash=$5)
   order by n.created_at desc,n.id desc limit 1`,[id,user,JSON.stringify(g.input.items),Boolean(managedCustomer),owner,g.input.separateFrom??null])).rows[0];
  if(newest){g=newest;id=g.id;}
  // Legacy carts can have multiple independently issued links. While another
  // matching link is payable, observe the same blocker that checkout enforces.
  const matching=await bankAttempts(pool,user,g.input.items,id,g.input.separateFrom??null);
  const blocking=matching.find(attempt=>attempt.bank_request_id&&!attempt.paid_at&&
   !bankAttemptTerminal(attempt)&&(!managedCustomer||attempt.owner_hash===owner));
  if(blocking&&!matching.some(attempt=>attempt.id===id&&attempt.paid_at)){g=blocking;id=g.id;}
  // Give older abandoned attempts the same one-time fast recovery as new
  // returns. Reloads and other tabs must not restart the window.
  if(force||automatic){
   await ensureEpointCheckout(pool);
   await pool.query(`update mirpanel_community.epoint_checkout_requests set
    customer_left_at=coalesce(customer_left_at,clock_timestamp()),
    cart_return_check_until=clock_timestamp()+interval '90 seconds',
    next_check_at=least(next_check_at,clock_timestamp())
    where id=$1 and user_id=$2 and purpose='purchase' and result_status='new'
      and (cart_return_check_until is null or $3 and cart_return_check_until<clock_timestamp()-interval '15 seconds') and not recovery_hold`,[id,user,force]);
  }
  const checkFailed=!observe&&await reconcileEpoint(pool,id,{user,interactive:force||automatic,automatic:force||automatic,...(epointTransport?{send:epointTransport}:{})}).then(()=>false,()=>true);
  let payment=await readEpointCheckout(pool,user,id);
  if(payment.status==='failed'&&payment.openingFailed&&Object.hasOwn(externalMethod,g.input.epointMethod)){
   await abandonPurchaseAttempt(pool,user,id,{onlyUnissued:true,allowDeclined:true});
  }else if(payment.status==='failed'&&payment.attemptClosed){
   // A status observer can see the verified terminal row just before its
   // callback projects it and releases stock. Complete that step before
   // quoting again so the old reservation cannot block the replacement.
   const terminal=(await pool.query(`select q.result_status,q.result_code from mirpanel_community.epoint_checkout_requests q
    join mirpanel_community.epoint_purchases p on p.id=q.id and p.user_id=q.user_id
    where q.id=$1 and q.user_id=$2 and p.paid_at is null and p.reservation_released_at is null
    and q.result_status in ('failed','error','returned')`,[id,user])).rows[0];
   if(terminal){await recordPurchaseStatus(pool,id,terminal.result_status,terminal.result_code);payment=await readEpointCheckout(pool,user,id);}
  }
  const renewalLine=(await pool.query("select snapshot->'renewal' as renewal from mirpanel_community.shop_lines where checkout_id=$1 and snapshot->'renewal'->>'kind'='existing' and snapshot->'renewal'->>'flow' is distinct from 'cart' and not (product_id='netflix' and $2::text='apple-pay' and snapshot->'renewal'->>'roomSheet' is not distinct from 'true') order by position limit 1",[g.id,g.input.epointMethod||''])).rows[0]?.renewal;
  const renewalContext=renewalLine?{sourceId:renewalLine.id}:null;
  const canStartSeparate=payment.status==='pending'&&!!await separateOrderSource(pool,user,g.owner_hash,id,false).catch(error=>{if(error.status===404)return null;throw error;});
  if(payment.status==='success')return {id:payment.walletCheckoutId||payment.settledCheckoutId||id,status:'success',separateFrom:g.input.separateFrom??null,items,...(renewalContext?{renewalContext}:{})};
  if(renewalContext)return {id,status:payment.status,items,renewalContext};
  // Only opaque draft references leave the server. Account credentials remain
  // encrypted in the existing owner-scoped drafts, never in URLs/localStorage.
  // Pending attempts cannot submit with any method. Report the bank result
  // without waiting for a second session check, stock quote or display balance.
  const q=payment.confirming?null:await this.quote(req,items,g.owner_hash).catch(error=>{
   if(error.status===400||error.status===409||error.status>=500||!error.status)return null;
   throw error;
  });
  const creditedCents=payment.status==='failed'?await lateCreditedCents(pool,user,id):null;
  const unchanged=q&&q.totalCents===Number(g.total_cents)&&q.items.every(x=>!x.termsMissing&&!x.detailsMissing);
  const recovery=payment.status==='pending'?(await pool.query(`select case
   when coalesce(to_jsonb(r)->>'recovery_hold','false')='true' then 'review'
   when coalesce((to_jsonb(r)->>'cart_return_check_until')::timestamptz>clock_timestamp(),false) then 'checking'
   else 'bank_pending' end as state
   from mirpanel_community.epoint_checkout_requests r where id=$1 and user_id=$2`,[id,user])).rows[0]?.state:null;
  return {id,status:payment.status,...(creditedCents!==null?{creditedCents}:{}),recovery,canStartSeparate,separateFrom:g.input.separateFrom??null,canResume:payment.canResume===true,attemptAbandoned:payment.attemptAbandoned===true,attemptClosed:payment.attemptClosed===true,closedByCustomer:payment.closedByCustomer===true,confirming:payment.confirming===true,canSwitch:payment.status==='failed',cancelled:payment.cancelled===true,openingExpired:payment.openingExpired===true,verificationUnavailable:payment.status==='pending'&&(checkFailed||payment.verificationUnavailable),method:g.input.epointMethod,orderCode:payment.orderCode,openingFailed:payment.openingFailed===true,items,quote:q,checkoutConsentVersion:g.input.orderConsent?.statementVersion||null,consentAccepted:unchanged&&(!q.documentPolicyVersion||g.input.orderConsent?.policy?.version===q.documentPolicyVersion)};
 },
 async get(req,owner,id){
  const {pool,user,managedCustomer}=await account(req,{verified:false});
  try{return await group(pool,await owned(pool,id,owner,user));}
  catch(e){
   if(!user||!uuid(id)||e.status!==404)throw e;
   const prior=!managedCustomer&&(await pool.query("select * from mirpanel_community.shop_checkouts where id=$1 and user_id=$2 and state='submitted' and (mode='epoint' or mode='wallet' and input ? 'previousPayment')",[id,user])).rows[0];
   if(prior)return group(pool,prior);
   const hash=crypto.createHmac('sha256',config.tokenSecret).update('token-purchase:'+user).digest('hex');
   const saved=(await pool.query("select * from mirpanel_community.shop_checkouts where id=$1 and owner_hash=$2 and user_id=$3 and input ? 'tokenCount'",[id,hash,user])).rows[0];
   if(!saved)throw e;
   return group(pool,saved);
  }
 },
 async whatsapp(req,owner,id){const {pool,user}=await account(req,{verified:false}),g=await owned(pool,id,owner,user);if(g.state!=='submitted'||g.mode!=='card')throw fail(409,'Əvvəlcə sifarişi tamamlayın.');return(await group(pool,g,true)).whatsappUrl;},
 async cancel(req,owner,id){const {pool,user}=await account(req,{verified:false});return tx(pool,async c=>{await c.query('select pg_advisory_xact_lock(714025001)');const g=await owned(c,id,owner,user,true);if(g.state==='submitted')throw fail(409,'Sifariş artıq göndərilib; rezerv ləğvi edilə bilməz.');await c.query("update public.payment_reservations set status='cancelled',updated_at=clock_timestamp() where (id in (select reservation_id from mirpanel_community.shop_lines where checkout_id=$1) or id=$2) and status='reserved'",[id,g.main_reservation_id]);await c.query("update mirpanel_community.shop_checkouts set state='cancelled' where id=$1",[id]);return{cancelled:true,cancellationApplied:g.state==='reserved'&&Date.parse(g.expires_at)>Date.now()};});},
 async submit(req,owner,id){const {pool,user}=await account(req,{verified:false});await ready(pool);const g=await owned(pool,id,owner,user);if(g.mode!=='card'||config.productCardPaymentsPaused&&g.state==='submitted')return group(pool,g);if(g.state==='submitted')return group(pool,g);await requireCheckoutAccount(pool,user);if(config.productCardPaymentsPaused)throw productCardPaymentUnavailable();if(!g.receipt)throw fail(409,'Əvvəlcə çek yükləyin.');await store.verifyUploadedReceipt(g.receipt.path,g.receipt.size);return tx(pool,async c=>{await c.query('select pg_advisory_xact_lock(714025001)');const current=await owned(c,id,owner,user,true);if(current.state!=='submitted'){await requireCheckoutAccount(c,user,{lock:true});if(!user)throw Object.assign(fail(401,'Sifarişi tamamlamaq üçün hesabınıza daxil olun.'),{code:'CHECKOUT_LOGIN_REQUIRED'});if(!current.user_id){await c.query('update mirpanel_community.shop_checkouts set user_id=$2 where id=$1',[id,user]);current.user_id=user;}}const orderCreated=current.state!=='submitted';const result=await finish(c,current,g.receipt);if(orderCreated&&result.orderId)await queueReceiptReview(c,result.orderId);return {...result,orderCreated};});},
 async topupRateIdentity(req){
  const {user}=await account(req);
  if(!user)throw fail(401,'Əvvəlcə daxil olun.');
  return user;
 },
 async receiptTarget(req,owner,kind,id){const {pool,user}=await account(req);await ready(pool);if(kind==='cart'){if(config.productCardPaymentsPaused)throw productCardPaymentUnavailable();const g=await owned(pool,id,owner,user);if(g.state!=='reserved'||Date.parse(g.expires_at)<=Date.now())throw fail(409,'Rezerv artıq aktiv deyil.');return{prefix:'cart/'+g.id,pool,user};}if(!user)throw fail(401,'Əvvəlcə daxil olun.');await topupReady(pool);const r=(await pool.query('select * from mirpanel_community.wallet_topups where id=$1 and user_id=$2',[id,user])).rows[0];if(!r||r.status!=='draft')throw fail(409,'Müraciət yükləmə üçün açıq deyil.');requireOpenTopup(r);return{prefix:'topup/'+r.id,pool,user,receipt:r.receipt_deleted_at?null:r.receipt};},
 async savedReceipt(req,owner,kind,id,r){if(config.productCardPaymentsPaused&&kind==='cart')throw productCardPaymentUnavailable();r={...r,uploadedAt:new Date().toISOString()};const {pool,user}=await account(req);if(kind==='topup')await topupReady(pool);const result=kind==='cart'?await pool.query("update mirpanel_community.shop_checkouts set receipt=$3 where id=$1 and owner_hash=$2 and state='reserved' and expires_at>clock_timestamp() and (user_id is null or user_id=$4)",[id,owner,r,user]):await pool.query("update mirpanel_community.wallet_topups set receipt=$3,receipt_deleted_at=null where id=$1 and user_id=$2 and status='draft' and reservation_closed_at is null",[id,user,r]);if(!result.rowCount)throw fail(409,'Yükləmə zamanı sifariş vəziyyəti dəyişdi.');return{receiptUploaded:true,contentChecked:false,paymentConfirmed:false};},
 async wallet(req,options={}){// The balance summary is a read of the session owner's own balance: no verified e-mail needed.
  // Paying with the balance still requires it (checkout -> account(req) -> requireCheckoutAccount).
  const {pool,user}=await account(req,{verified:options.summary!=='1'});if(!user)throw fail(401,'Əvvəlcə daxil olun.');await ready(pool);if(options.summary==='1'){const [cents,verified]=await Promise.all([walletBalance(pool,user),pool.query('select "emailVerified" v from mirpanel_community."user" where id=$1',[user]).then(r=>r.rows[0]?.v===true)]);return{accountId:user,cents,emailVerified:verified};}const history=await walletHistory(pool,user,options),topups=(await pool.query('select id,requested_cents::text,approved_cents::text,status,created_at from mirpanel_community.wallet_topups where user_id=$1 order by created_at desc limit 30',[user])).rows;return{...history,topups};},
 async topupMethods(req){const {pool,user}=await account(req);if(!user)throw fail(401,'Əvvəlcə daxil olun.');await topupReady(pool);
 const listed=await store.publicMethods(),cards=await availableTopupCards(pool);
 return{methods:cards.map(c=>{const m=listed.find(x=>x.id===c.id);return{id:c.id,providerName:c.provider_name,displayName:c.display_name,last4:c.last4,type:c.method_type,theme:m?.theme,backgroundUrl:m?.backgroundUrl};})};},
 async topup(req,b){const {pool,user}=await account(req);if(!user)throw fail(401,'Əvvəlcə daxil olun.');await topupReady(pool);const cents=parseTopupCents(b.amount);if(!uuid(b.requestId)||!uuid(b.methodId))throw fail(400,'Ödəniş seçimi düzgün deyil.');
 return tx(pool,async c=>{
  await c.query(topupCardLock);
  const old=(await c.query('select id,requested_cents,method_id,preferred_method_id,status,reservation_closed_at from mirpanel_community.wallet_topups where user_id=$1 and request_id=$2',[user,b.requestId])).rows[0];
  if(old){if(Number(old.requested_cents)!==cents||(old.preferred_method_id||old.method_id)!==b.methodId)throw fail(409,'Təkrar müraciət uyğun deyil.');return{id:old.id,status:old.reservation_closed_at?'cancelled':old.status,methodId:old.method_id};}
  const cards=await availableTopupCards(c),card=cards.find(m=>m.id===b.methodId)||(b.allowFallback===true?cards[0]:null);
  if(!card)throw topupUnavailable();
  const id=crypto.randomUUID(),bank=card.provider_name?.trim()||card.display_name?.trim()||null;
  await c.query("insert into mirpanel_community.wallet_topups(id,user_id,request_id,requested_cents,method_id,preferred_method_id,card_bank,card_last4,card_snapshot,reserved_until) values($1,$2,$3,$4,$5,$6,$7,$8,$9,null)",
   [id,user,b.requestId,cents,card.id,b.methodId,bank,card.last4,{...card}]);
  return{id,status:'draft',methodId:card.id};
 });},
 async topupMethod(req,id,topupId){
  const {pool,user}=await account(req);if(!user||!uuid(topupId))throw fail(401,'Əvvəlcə daxil olun.');
  await topupReady(pool);const t=(await pool.query('select * from mirpanel_community.wallet_topups where id=$1 and user_id=$2',[topupId,user])).rows[0];
  if(!t||t.method_id!==id||t.status!=='draft')throw fail(404,'Bu müraciətin ödəniş kartı tapılmadı.');
  requireOpenTopup(t);return topupTransferCard(pool,t);
 },
 async topupState(req,id){const {pool,user}=await account(req);if(!user)throw fail(401,'Əvvəlcə daxil olun.');if(!uuid(id))throw fail(400,'Müraciət düzgün deyil.');await topupReady(pool);await ensureBalanceNumbers(pool);const r=(await pool.query('select * from mirpanel_community.wallet_topups where id=$1 and user_id=$2',[id,user])).rows[0];if(!r)throw fail(404,'Müraciət tapılmadı.');const operationNumber=(await pool.query('select number::text from mirpanel_community.balance_operation_numbers where operation_id=$1 and source=$2',[id,'card-to-card'])).rows[0]?.number;return{id:r.id,number:operationNumber||null,methodId:r.method_id,cents:Number(r.requested_cents),status:r.reservation_closed_at?'cancelled':r.status,receiptUploaded:!!r.receipt&&!r.receipt_deleted_at,receiptRequestId:r.receipt?.requestId||null,reservationExpiresAt:null};},
 async topupReceipt(req,id){const {pool,user}=await account(req);if(!user)throw fail(401,'Əvvəlcə daxil olun.');if(!uuid(id))throw fail(400,'Müraciət düzgün deyil.');await ready(pool);const t=(await pool.query("select receipt,receipt_deleted_at from mirpanel_community.wallet_topups where id=$1 and user_id=$2 and status<>'draft'",[id,user])).rows[0];if(!t)return topupConfirmation(pool,id,{userId:user});if(!t.receipt?.path||t.receipt_deleted_at)throw fail(410,'Qəbz artıq mövcud deyil.');return{url:await store.signedReceipt(t.receipt.path,60,'account-owner',id),mime:t.receipt.mimeType};},
 async removeTopupReceipt(req,id){const {pool,user}=await account(req);if(!user)throw fail(401,'Əvvəlcə daxil olun.');if(!uuid(id))throw fail(400,'Müraciət düzgün deyil.');await topupReady(pool);const r=await pool.query("update mirpanel_community.wallet_topups set receipt=null where id=$1 and user_id=$2 and status='draft' and reservation_closed_at is null",[id,user]);if(!r.rowCount)throw fail(409,'Müraciət artıq dəyişib. Səhifəni yeniləyin.');return{receiptUploaded:false};},
 async cancelTopup(req,id){const {pool,user}=await account(req);if(!user)throw fail(401,'Əvvəlcə daxil olun.');return closeTopup(pool,id,user,user);},
 async submitTopup(req,id){const {pool,user}=await account(req);if(!user||!uuid(id))throw fail(401,'Əvvəlcə daxil olun.');await topupReady(pool);await ensureBalanceNumbers(pool);return tx(pool,async c=>{await c.query(topupCardLock);const r=(await c.query('select * from mirpanel_community.wallet_topups where id=$1 and user_id=$2 for update',[id,user])).rows[0];if(!r)throw fail(404,'Müraciət tapılmadı.');if(r.status!=='draft')return{id,status:r.status};requireOpenTopup(r);if(r.receipt_deleted_at||!r.receipt)throw fail(409,'Əvvəlcə çek yükləyin.');await store.verifyUploadedReceipt(r.receipt.path,r.receipt.size);const changed=await c.query("update mirpanel_community.wallet_topups set status='reviewing',submitted_at=clock_timestamp(),card_snapshot=null where id=$1 and user_id=$2 and status='draft' and receipt is not null and receipt_deleted_at is null and reservation_closed_at is null",[id,user]);if(!changed.rowCount)throw closedTopup();
  if(adminTopupNotifications)await c.query(`insert into mirpanel_community.customer_order_mail(event_key,topup_id,topup_snapshot)
   select 'topup-admin:'||t.id,t.id,jsonb_build_object('cents',t.requested_cents::text,'member',n.member_number::text,
    'bank',t.card_bank,'last4',t.card_last4,'submittedAt',t.submitted_at)
   from mirpanel_community.wallet_topups t left join mirpanel_community.community_member_numbers n on n.user_id=t.user_id
   where t.id=$1 on conflict do nothing`,[id]);
  await publishTopupNotice(c,r);
  return{id,status:'reviewing'};});},
 async method(id,access={}){const m=await store.rawMethod(id);let held=false;
 if(access.checkoutId){if(config.productCardPaymentsPaused)throw productCardPaymentUnavailable();const {pool,user}=await account(access.req),g=await owned(pool,access.checkoutId,access.owner,user);
 if(g.method_id!==id)throw Object.assign(fail(403,'Kart bu sifarişə aid deyil.'),{code:'CHECKOUT_METHOD_MISMATCH'});
 if(g.state!=='reserved'||Date.parse(g.expires_at)<=Date.now())throw Object.assign(fail(409,'Rezervin vaxtı bitib. Səbətiniz qorunub; kartı yenidən seçin.'),{code:'CART_RESERVATION_EXPIRED'});
 held=!!(await pool.query("select 1 from public.payment_reservations where id=coalesce($1,(select reservation_id from mirpanel_community.shop_lines where checkout_id=$2 order by position limit 1)) and method_id=$3 and status='reserved' and expires_at>clock_timestamp()",[g.main_reservation_id,g.id,id])).rowCount;
 if(!held)throw Object.assign(fail(409,'Rezerv artıq aktiv deyil. Səbətiniz qorunub; kartı yenidən seçin.'),{code:'CART_RESERVATION_EXPIRED'});}
 if(!m||m.manual_disabled||m.archived||m.deleted_at||!m.active&&!held)throw Object.assign(fail(409,'Seçilmiş ödəniş kartı artıq əlçatan deyil. Başqa kart seçin.'),{code:'PAYMENT_METHOD_UNAVAILABLE'});return m;},
 async cleanup(){const {pool}=await context({headers:{}});if(!(await pool.query('select enabled from mirpanel_community.shop_release where id')).rows[0]?.enabled)return;await ensureManualTopupReservations(pool).catch(e=>console.error('Payment receipt cleanup',e.code||'MIGRATION_SKIPPED'));const settings=await store.getSettings(),days=settings.receiptRetentionDays;const old=(await pool.query("select id,receipt from mirpanel_community.wallet_topups where receipt is not null and receipt_deleted_at is null and ((status in ('approved','rejected') and decided_at<clock_timestamp()-($1||' days')::interval) or (status='draft' and reservation_closed_at<clock_timestamp()-($1||' days')::interval)) limit 50",[String(days)])).rows;for(const t of old){await store.removeReceipt(t.receipt.path);await pool.query('update mirpanel_community.wallet_topups set receipt_deleted_at=clock_timestamp() where id=(select id from mirpanel_community.wallet_topups where id=$1 for update skip locked)',[t.id]);}const abandoned=(await pool.query("select id,receipt from mirpanel_community.shop_checkouts where state in ('reserved','cancelled','expired') and expires_at<clock_timestamp()-interval '2 hours' and receipt is not null limit 50")).rows;for(const g of abandoned){await store.removeReceipt(g.receipt.path);await pool.query("update mirpanel_community.shop_checkouts set state=case when state='reserved' then 'expired' else state end,receipt=null where id=(select id from mirpanel_community.shop_checkouts where id=$1 and state<>'submitted' for update skip locked)",[g.id]);}for(const file of await store.shopReceiptFiles?.()||[]){const ref=(await pool.query(file.kind==='cart'?'select receipt from mirpanel_community.shop_checkouts where id=$1':'select receipt from mirpanel_community.wallet_topups where id=$1',[file.id])).rows[0];if(ref?.receipt?.path!==file.path)await store.removeReceipt(file.path);}},
 async admin(pool,actor,b){if(!await isOwner(pool,(await pool.query('select * from mirpanel_community."user" where id=$1',[actor.id])).rows[0]))throw fail(403,'Yalnız sahib-admin üçün.');await ready(pool);if(b.action==='topup-count'){
  const {rows}=await pool.query("select id,submitted_at from mirpanel_community.wallet_topups where status='reviewing' order by submitted_at,id");
  return {pending:rows.length,ids:rows.map(row=>row.id),recentIds:rows.filter(row=>Date.now()-Date.parse(row.submitted_at)<300000).map(row=>row.id)};
 }if(b.action==='close-topup-reservation')return closeTopup(pool,b.id,actor.id);
 if(b.action==='topup-drafts'){await topupReady(pool);return{drafts:(await pool.query("select t.id,t.requested_cents::text,t.card_bank,t.card_last4,t.created_at,(t.receipt is not null and t.receipt_deleted_at is null) receipt_uploaded from mirpanel_community.wallet_topups t where status='draft' and reservation_closed_at is null order by created_at desc,id limit 200")).rows};}
 if(b.action==='topups')return adminTopupReport(pool,b);if(['list'].includes(b.action)){if(b.id&&!uuid(b.id))throw fail(400,'Müraciət düzgün deyil.');const topups=(await pool.query("select t.id,t.card_bank,t.card_last4,t.requested_cents::text,t.approved_cents::text,t.status,t.created_at,t.submitted_at,t.decided_at,to_jsonb(t)->>'history_number' as history_number,to_jsonb(t)->>'rejection_reason' as rejection_reason,t.user_id,p.avatar_path,(t.receipt is not null and t.receipt_deleted_at is null) as receipt_available,u.name,n.member_number::text from mirpanel_community.wallet_topups t join mirpanel_community.\"user\" u on u.id=t.user_id left join mirpanel_community.community_profiles p on p.user_id=t.user_id left join mirpanel_community.community_member_numbers n on n.user_id=t.user_id where t.status<>'draft' and ($1::uuid is null or t.id=$1) order by (t.status='reviewing') desc,t.submitted_at desc nulls last,t.created_at desc,t.id limit (100+(select count(*) from mirpanel_community.wallet_topups where status='reviewing'))",[b.id||null])).rows;if(b.action==='topups')return{topups};const groups=(await pool.query("select * from mirpanel_community.shop_checkouts where state='submitted' order by created_at desc limit 50")).rows;return{topups,checkouts:await Promise.all(groups.map(g=>group(pool,g)))};}
 if(b.action==='receipt'){if(!uuid(b.id))throw fail(400,'Müraciət düzgün deyil.');const t=(await pool.query("select receipt,receipt_deleted_at from mirpanel_community.wallet_topups where id=$1 and status<>'draft'",[b.id])).rows[0];if(!t)return topupConfirmation(pool,b.id,{admin:true});if(!t.receipt||t.receipt_deleted_at)throw fail(410,'Çek artıq mövcud deyil.');return{url:await store.signedReceipt(t.receipt.path,60,'admin-topup',b.id),mime:t.receipt.mimeType};}
 if(!['approve','reject'].includes(b.action)||!uuid(b.id))throw fail(400,'Əməliyyat düzgün deyil.');const cents=b.action==='approve'?amountCents(b.amount):null;
 const reason=b.action==='reject'&&typeof b.reason==='string'?b.reason.trim():null;
 if(b.action==='reject'&&(!reason||reason.length>1000||reason.includes('\0')))throw fail(400,'Ləğv səbəbini yazın (maksimum 1000 simvol).');
 return tx(pool,async c=>{
  const t=(await c.query('select * from mirpanel_community.wallet_topups where id=$1 for update',[b.id])).rows[0];
  if(!t)throw fail(409,'Bu avtomatik və ya mövcud olmayan əməliyyatdır; əl ilə balans mədaxili edilmir.');
  const status=b.action==='approve'?'approved':'rejected';
  if(t.status===status){
   if(status==='approved'&&Number(t.approved_cents)!==cents)throw fail(409,'Təsdiqlənmiş məbləğ fərqlidir.');
   if(status==='rejected'&&t.rejection_reason!==reason)throw fail(409,'Müraciət artıq başqa səbəblə rədd edilib.');
   return{ok:true,idempotent:true};
  }
  if(t.status!=='reviewing')throw fail(409,'Müraciət artıq qərarlaşdırılıb.');
  if(status==='approved')await postLedger(c,{actor:actor.id,user:t.user_id,key:t.id,cents,kind:'topup_credit',reason:'Admin tərəfindən balans artırma müraciəti təsdiqləndi'});
  const args=[t.id,status,cents,actor.id];
  await c.query('update mirpanel_community.wallet_topups set status=$2,approved_cents=$3,decided_by=$4,decided_at=clock_timestamp()'+(reason?',rejection_reason=$5':'')+' where id=$1',reason?[...args,reason]:args);
  await c.query('insert into mirpanel_community.community_audit(actor_id,action,target_id,reason,details) values($1,$2,$3,$4,$5)',[actor.id,'topup.'+status,t.user_id,reason||'Admin tərəfindən balans müraciəti yoxlanıldı',{topup:t.id,requestedCents:Number(t.requested_cents),approvedCents:cents}]);
  await notifyTopupDecision(c,t.id);
  return{ok:true};
 });},
 };
}
