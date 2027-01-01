import {createOrderPush,ensureOrderPush} from './order-push.mjs';
import {ensureProfileSettings} from './profile-settings.mjs';
import {accountOverview} from './account-overview.mjs';
import {createAccountOrders} from '../account-orders.mjs';
import {inventoryAvailability} from '../../inventory-availability.mjs';
import {problemStock} from './problem-stock.mjs';
import {renewalProgress} from './renewal-contract.mjs';
import {customerViewGrants} from './customer-view-grants.mjs';
import {requireCheckoutAccount} from '../checkout-account.mjs';
import {customerOrderConfirmedSql,customerOrderSummary} from '../customer-order-eligibility.mjs';
import {createCodeDelivery} from './code-delivery.mjs';
import {readOrderRefundEvidence} from '../order-refund-view.mjs';
import {cancellationEvidence} from '../order-cancellation-info.mjs';
import {SupportEvents} from './support-events.mjs';
import {databasePool,closeDatabasePool,workerDatabasePool} from '../database-pool.mjs';
import {ensureSchema} from './schema-setup.mjs';
import {ensureCompletedCheckpoint} from './completed-checkpoint.mjs';
import {mailMonitor,retryMail} from './mail-monitor.mjs';
import {supportFaq} from './support-faq.mjs';
import {supportAISettings,supportAIStats} from './support-ai-reply.mjs';
import {supportLinkDirectory,legacySupportTranscript,SUPPORT_CHAT_VERSION} from './support-links.mjs';
import {ensureChatNotices} from './chat-notices.mjs';
import {ensureInfoChat} from './order-info-chat.mjs';
import {ensurePrivateSupport,supportCustomer as privateCustomer,supportStaff as privateStaff,supportAssist,supportIdentity,newSupportGuest,adoptSupportGuest,supportOrderDetail,supportListAvatar} from './private-support.mjs';
import {backfillReviewingTopups} from './balance-chat.mjs';
import {createSupportPush,ensureSupportPush} from './support-push.mjs';
import {ensureSellerRouting,createSellerRouting} from './seller-routing.mjs';
import {sellerPage} from './seller-page.mjs';
import {withModuleRecovery} from '../../module-recovery.mjs';
import {scheduleResendMail} from './resend-mail-scheduler.mjs';
import {handleMarketingUnsubscribe,marketingNotice} from './marketing-mail.mjs';
import {createNewYearMail} from './new-year-mail.mjs';
import {marketingEligibility,setMarketingPreference} from './marketing-preferences.mjs';
import {ensureInfluencers,setInfluencer,influencerRecipient,giftAdmin} from './influencers.mjs';
import {workspaceAccess,workspaceRead,inviteSupport,acceptSupport} from './support-workspace.mjs';
import {staffRole,staffPermissions,ensureStaffReaders,setStaffRole,staffRead} from './staff-readonly.mjs';
import {supportCustomer,supportMutation,replacementPolicies} from './staff-support.mjs';
import {ensureTokens,tokenAdmin} from './tokens.mjs';
import {influencerPreview} from './influencer-preview.mjs';
import {ensureReadyDeliverySettings,readyDeliverySnapshot} from './ready-stock-availability.mjs';
import {epinbyProgress} from './epinby-progress.mjs';
import {createRequire} from 'node:module';
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';import {toNodeHandler,fromNodeHeaders} from 'better-auth/node';import {Repository,displayName} from './repository.mjs';import {GroupControl} from './group-control.mjs';import {makeOwnerAuth,isOwner} from './owner-auth.mjs';
const dir=path.dirname(fileURLToPath(import.meta.url));
const resolveDependency=createRequire(import.meta.url).resolve;
import {saveProfile} from './profile-details.mjs';
import {uploadProfileMedia,saveProfileSticker} from './profile-media.mjs';
import {Repository as OwnerRepository} from './owner-repository.mjs';
import {makePublicAuth} from './public-auth.mjs';import {createAuthMailer} from './auth-mail.mjs';import {handlePublicCommunity} from './public-service.mjs';
import {requireAllowed} from './group-control.mjs';
import {adminCustomerOrder} from './admin-customer-order.mjs';
import {adminDirectory} from './admin-directory.mjs';
import {adminDashboard,notificationConsents} from './admin-dashboard.mjs';
import {CommunityLive} from './live.mjs';
import {counts} from './public-service.mjs';
import {adminWalletHistory} from './admin-wallet-history.mjs';
import {creditWallet,debitWallet} from './wallet.mjs';
import {userStatistics} from './user-statistics.mjs';
import {userControls,saveUserControls} from './user-controls.mjs';
import {generateCustomerPassword} from './admin-customer-password.mjs';
import {createWelcomeDelivery} from './welcome-delivery.mjs';
import {adminUnifiedDelivery as adminDelivery,adminDeliveryCompletions,adminOrderCustomers,adminPendingDeliveries,createCustomerOrderMailer,deliveryRecords,ownerCodes} from './order-delivery.mjs';
import {ensureDeliverySales} from './product-sales-delivery.mjs';
import {ensureReadyStockManagement} from './ready-stock-management.mjs';
import {ensureAssignedStock} from './assigned-stock.mjs';
import {withLegacyHistory} from './netflix-room-legacy.mjs';
import {ensureNetflixLegacyOrders} from './netflix-room-legacy-migration.mjs';
import {ensurePartialNetflixRepair} from './partial-netflix-repair.mjs';
import {createOrderMailTransport} from './order-mail-transport.mjs';
import {createSupportReplyMail} from './support-reply-mail.mjs';
import {receiveServiceMail} from '../service-payments.mjs';
import {readOrderMailWebhook} from './order-mail-webhook.mjs';
import {approveCardWithReadyStock,readyStockView,saveReadyStock} from './ready-stock.mjs';
import {saveProductMessage} from './ready-stock-product-messages.mjs';
import {ensureReadyStockSales,saveNetflixSales} from './ready-stock-sales.mjs';
import {createReadyStockQueue} from './ready-stock-queue.mjs';
import {registryAccounts,startNetflixReminders} from './netflix-registry.mjs';
import {createSellerNotifications,readSellerStockSnapshot} from '../team/seller-notifications.mjs';
import {subscribeSellerOrders,subscribeSpotifyChanges} from '../team/seller-order-event.mjs';
import {rememberSpotifyOpening} from '../team/spotify-two-sellers.mjs';
import {sellerStockChanged} from './seller-stock-events.mjs';
import {createPaymentSecurity} from '../payment-security.mjs';
import {scanUnreadableDeliveries} from './delivery-credential-recovery.mjs';
import {cancelFulfillment} from './fulfillment-cancellation.mjs';
import {readCustomerView} from './customer-view-data.mjs';
import {searchReadyStock} from './ready-stock-search.mjs';
import {netflixTableSecrets,netflixExtendMonth} from './netflix-room-stock.mjs';
import {registryTable} from './netflix-registry.mjs';
import {ensurePublicGroup,setPublicGroup} from './public-group.mjs';
import {ensureOrderPlanStop} from '../order-plan-stop.mjs';
import {ensureScheduledRenewals,createScheduledRenewalWorker,adminScheduledRenewals,scanRenewalRepair,repairSelectedRenewals} from './scheduled-renewals.mjs';
import {renewalRecoveryReport,publicRecoveryReport} from './renewal-recovery.mjs';
import {ensureRenewalTiming,createExactRenewalWorker} from './renewal-timing.mjs';
export const ownerErrorStatus=e=>Number.isInteger(e?.status)&&e.status>=400&&e.status<=599?e.status:503;
export function createOwnerCommunity(env=process.env,options={}){
 const publicEnabled=env.COMMUNITY_PUBLIC_ENABLED==='true';
 const enabled=env.COMMUNITY_OWNER_ENABLED==='true',origin=env.COMMUNITY_ORIGIN||'https://mirpanel.com';let runtime,initializing,deliveryPending;const sellerRequests=new Map(),supportLimits=new Map(),delegatedRequests=new WeakMap();
 const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','Vary':'Cookie, Origin','X-Robots-Tag':'noindex,nofollow'});res.end(JSON.stringify(value));};
 // Support file as an image URL (?raw=1): bytes with the sniffed image type; same auth as the JSON file action.
 const supportReply=(res,d)=>{
  res.setHeader('X-MirPanel-Chat-Version',SUPPORT_CHAT_VERSION);
  if(d?.notModified){res.writeHead(304,{'ETag':d.tag,'Cache-Control':'private, no-cache','Vary':'Cookie'});res.end();return true;}
  if(d?.rawBytes){res.writeHead(200,{'Content-Type':d.mime,'Content-Length':d.rawBytes.length,'ETag':d.tag,'Cache-Control':'private, no-cache','Vary':'Cookie','X-Content-Type-Options':'nosniff','Content-Disposition':'inline','Content-Security-Policy':"default-src 'none'"});res.end(d.rawBytes);return true;}
  return json(res,200,{...d,supportChatVersion:SUPPORT_CHAT_VERSION});
 };
 const html=(res,text)=>{res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Vary':'Cookie','X-Robots-Tag':'noindex,nofollow','X-Content-Type-Options':'nosniff'});res.end(text.replace(/(src=")\/community-assets\/(owner-entry|community)\.js(?:\?[^" ]*)?"/g,(_,prefix,name)=>prefix+'/community-assets/'+name+'.js?v='+(name==='community'?'ms-1':publicEnabled?'account-trim-20261106':'account-history-20261031')+'"').replace(/(src=")\/site-header\.js(?:\?[^" ]*)?"/g,'$1/site-header.js?v=kl-1&support=chat-human-1"'));};
 const entry=(signup=false,login=false)=>`<!doctype html><html lang="az"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MirPanel · Qrup</title><link rel="stylesheet" href="/community-assets/community.css"><body class="community-page"><main class="community-shell"><section class="community-panel"><h1>${signup?'Qeydiyyat tezliklə açılacaq':login?'Sahib girişi':'Qrup tezliklə istifadəyə veriləcək'}</h1><p>İctimai qeydiyyat və qrupa giriş hazırda bağlıdır.</p>${login?`<button id="ownerGoogle" ${enabled?'':'disabled'}>Google ilə davam edin</button><p id="entryError" role="alert">${enabled?'Giriş yalnız icazəli sahib hesabına açıqdır.':'Sahib girişi hazırlanır.'}</p><script type="module" src="/community-assets/owner-entry.js"></script>`:'<a href="/owner-login">Giriş</a>'}<p><a href="/">Ana səhifəyə qayıt</a></p></section></main></body></html>`;
 async function initializeRuntime(){if(runtime)return runtime;if(!enabled)throw Object.assign(Error('Qrup tezliklə açılacaq.'),{status:503});for(const key of ['COMMUNITY_DATABASE_URL','COMMUNITY_AUTH_SECRET','COMMUNITY_GOOGLE_CLIENT_ID','COMMUNITY_GOOGLE_CLIENT_SECRET'])if(!env[key])throw Object.assign(Error('Sahib girişi hazırlanır.'),{status:503});if(env.COMMUNITY_AUTH_SECRET.length<32)throw Error('OWNER_AUTH_SECRET_TOO_SHORT');if(!['https://mirpanel.com','http://127.0.0.1:55464'].includes(origin))throw Error('INVALID_OWNER_ORIGIN');const pool=databasePool(env),workerPool=workerDatabasePool(env)||pool;const repo=publicEnabled?new Repository(pool):new OwnerRepository(pool),group=new GroupControl(repo),authConfig={origin,secret:env.COMMUNITY_AUTH_SECRET,clientId:env.COMMUNITY_GOOGLE_CLIENT_ID,clientSecret:env.COMMUNITY_GOOGLE_CLIENT_SECRET};
  if(publicEnabled){await ensureInfluencers(pool);await ensureTokens(pool);await ensureDeliverySales(pool);await ensureReadyStockSales(pool);await ensureReadyStockManagement(pool);await ensureAssignedStock(pool);await ensureReadyDeliverySettings(pool);await ensureStaffReaders(pool);}
  if(publicEnabled){await ensureCompletedCheckpoint(pool);await ensureSchema(pool,'manual-cost-evidence-v1',fs.readFileSync(path.join(dir,'manual-cost-evidence.sql'),'utf8'));}
  const send=publicEnabled&&(options.sendAuthEmail||createAuthMailer(env)),welcome=publicEnabled&&createWelcomeDelivery(pool,send);
  const orderSend=options.sendAuthEmail||(env.ORDER_MAIL_PROVIDER==='resend'?scheduleResendMail(pool,createOrderMailTransport(env,send)):createOrderMailTransport(env,send));
  const orderMailer=publicEnabled&&createCustomerOrderMailer(workerPool,orderSend,origin,{passwordSecurity:createPaymentSecurity({encryptionKey:env.PAYMENT_ENCRYPTION_KEY_B64,tokenSecret:env.PAYMENT_TOKEN_SECRET_B64}),replacementSend:options.sendAuthEmail||scheduleResendMail(pool,createOrderMailTransport({...env,ORDER_MAIL_PROVIDER:"resend",ORDER_MAIL_FROM:"support@mirpanel.com"},null)),loadCatalog:options.loadCatalog,adminOrigin:options.adminOrigin,topupPreview:options.topupPreview,subscriptionReminders:true,historicalReview:env.ORDER_MAIL_HISTORICAL_REVIEW==='true',requireDeliveryNotice:env.ORDER_MAIL_PROVIDER==='resend'});
  const sellerNotifications=publicEnabled&&env.ORDER_MAIL_PROVIDER==='resend'&&options.loadCatalog&&createSellerNotifications({
   pool,send:options.sendAuthEmail||scheduleResendMail(pool,createOrderMailTransport({...env,ORDER_MAIL_FROM:'support@mirpanel.com',ORDER_MAIL_REPLY_TO:'',GMAIL_SENDER_EMAIL:''},null)),
   loadCatalog:options.loadCatalog,stockCheckMs:env.SELLER_STOCK_CHECK_MS,
   readStock:(db,relations,catalog)=>readSellerStockSnapshot(db,relations,catalog,{supplierStock:options.sellerSupplierStock?.()}),
   readRegistry:(day,db)=>registryAccounts(db,createPaymentSecurity({encryptionKey:env.PAYMENT_ENCRYPTION_KEY_B64,tokenSecret:env.PAYMENT_TOKEN_SECRET_B64}),{today:day})
  });
  if(sellerNotifications){
   subscribeSellerOrders(pool,sellerNotifications.enqueueNewOrder);
   subscribeSpotifyChanges(pool,sellerNotifications.spotifyChanged);
  }else if(publicEnabled)subscribeSellerOrders(pool,reference=>rememberSpotifyOpening(pool,reference));
  // Goes only when an operator presses the button in the chat.
  const replyMail=publicEnabled&&(options.sendAuthEmail||env.ORDER_MAIL_PROVIDER==='resend')&&createSupportReplyMail({pool,origin,
   security:createPaymentSecurity({encryptionKey:env.PAYMENT_ENCRYPTION_KEY_B64,tokenSecret:env.PAYMENT_TOKEN_SECRET_B64}),
   send:options.sendAuthEmail||createOrderMailTransport({...env,ORDER_MAIL_FROM:'support@mirpanel.com',ORDER_MAIL_REPLY_TO:'',GMAIL_SENDER_EMAIL:''},null)});
  // Never sends on its own: waits for a one-use command that is written by hand.
  const newYearMail=publicEnabled&&env.ORDER_MAIL_PROVIDER==='resend'&&createNewYearMail({pool:workerPool,origin,
   security:createPaymentSecurity({encryptionKey:env.PAYMENT_ENCRYPTION_KEY_B64,tokenSecret:env.PAYMENT_TOKEN_SECRET_B64}),
   transport:options.sendAuthEmail||createOrderMailTransport({...env,ORDER_MAIL_FROM:'support@mirpanel.com',ORDER_MAIL_REPLY_TO:'',GMAIL_SENDER_EMAIL:''},null)});
  // Hourly Netflix room reminders (5 days, 3 days, 1 day after), Baku calendar.
  const readyQueue=publicEnabled&&createReadyStockQueue(workerPool,()=>createPaymentSecurity({encryptionKey:env.PAYMENT_ENCRYPTION_KEY_B64,tokenSecret:env.PAYMENT_TOKEN_SECRET_B64}),{onDelivered:()=>{sellerStockChanged();return orderMailer?.wake();}});
  if(publicEnabled)await ensurePublicGroup(pool);
  if(publicEnabled){await ensureScheduledRenewals(pool);await ensureOrderPlanStop(pool);}
  if(publicEnabled)void scanRenewalRepair(workerPool).catch(()=>console.warn('RENEWAL_REPAIR_SCAN_FAILED'));
  if(publicEnabled)await ensureRenewalTiming(pool);
  const renewalQueue=publicEnabled&&options.loadCatalog&&createScheduledRenewalWorker(pool,options.loadCheckoutCatalog||options.loadCatalog,()=>createPaymentSecurity({encryptionKey:env.PAYMENT_ENCRYPTION_KEY_B64,tokenSecret:env.PAYMENT_TOKEN_SECRET_B64}),{onWork:()=>{void readyQueue?.wake();void orderMailer?.wake();}});

  if(publicEnabled){await ensureSellerRouting(pool);await ensurePrivateSupport(pool);await ensureChatNotices(pool);void backfillReviewingTopups(workerPool).catch(()=>console.warn('TOPUP_CHAT_BACKFILL_FAILED'));await ensureSupportPush(pool);await ensureOrderPush(pool);await ensureInfoChat(pool);await ensureProfileSettings(pool);await ensureSchema(pool,'mail-queue-telemetry',fs.readFileSync(path.join(dir,'mail-queue-telemetry.sql'),'utf8'));await ensureNetflixLegacyOrders(pool);await ensurePartialNetflixRepair(pool);
   void scanUnreadableDeliveries(pool,createPaymentSecurity({encryptionKey:env.PAYMENT_ENCRYPTION_KEY_B64,tokenSecret:env.PAYMENT_TOKEN_SECRET_B64}))
    .catch(()=>console.warn('DELIVERY_CREDENTIAL_SCAN_FAILED'));}
  const sellers=publicEnabled&&createSellerRouting({pool,security:createPaymentSecurity({encryptionKey:env.PAYMENT_ENCRYPTION_KEY_B64,tokenSecret:env.PAYMENT_TOKEN_SECRET_B64}),loadCatalog:options.loadCatalog,send:orderSend,origin,mailProvider:env.ORDER_MAIL_PROVIDER||'gmail',idempotentMail:env.ORDER_MAIL_PROVIDER==='resend'||!!options.sendAuthEmail,roomStockSecret:env.PAYMENT_TOKEN_SECRET_B64,onStockAdded:()=>readyQueue?.wake(),onDelivered:()=>{sellerStockChanged();return orderMailer?.wake();}});

  const supportPush=publicEnabled?createSupportPush({pool,security:createPaymentSecurity({encryptionKey:env.PAYMENT_ENCRYPTION_KEY_B64,tokenSecret:env.PAYMENT_TOKEN_SECRET_B64})}):null;
  const orderPush=supportPush&&createOrderPush({pool,keys:supportPush.keys,security:createPaymentSecurity({encryptionKey:env.PAYMENT_ENCRYPTION_KEY_B64,tokenSecret:env.PAYMENT_TOKEN_SECRET_B64}),...(options.sendCustomerPush?{send:options.sendCustomerPush}:{})});
  const exactRenewalQueue=publicEnabled&&createExactRenewalWorker(pool,{autoStart:false});
  const codeDelivery=publicEnabled&&createCodeDelivery(pool,authConfig.secret,send);if(codeDelivery){authConfig.codeDelivery=codeDelivery;authConfig.backgroundCode=true;}
  const auth=publicEnabled?makePublicAuth(pool,authConfig,send,welcome):makeOwnerAuth(pool,authConfig);runtime={supportEvents:new SupportEvents(pool),pool,workerPool,repo,group,auth,welcome,codeDelivery,orderMailer,readyQueue,renewalQueue,exactRenewalQueue,sellers,supportPush,orderPush,sellerNotifications,orderSend,newYearMail,replyMail};return runtime;}
 // One customer's protected order readers, shared by the order list and the overview.
 function orderScope(pool,user){
  const fields="to_jsonb(o)->>'rejection_reason' as rejection_reason,to_jsonb(o)->>'rejected_at' as rejected_at,to_jsonb(o)->>'product_id' as product_id,to_jsonb(o)->>'plan_id' as plan_id,(to_jsonb(o)->>'duration_months')::integer as duration_months,to_jsonb(o)->>'service_expires_on' as service_expires_on,to_jsonb(o)->'plan_stop_snapshot' as plan_stop_snapshot,o.id,o.checkout_snapshot,o.order_code,o.product_title,o.plan_name,o.amount,o.currency,o.created_at,o.completed_at,o.status,to_jsonb(o)->'fulfillment_cancellation' as fulfillment_cancellation,(to_jsonb(o)->>'payment_confirmed')::boolean as payment_confirmed,(to_jsonb(o)->>'quantity')::integer as quantity,o.receipt_path,o.receipt_mime,o.receipt_deleted_at";
  const base=`select ${fields},to_jsonb(o)->>'payment_source' as payment_source,(select display_name from public.payment_methods where id=(to_jsonb(o)->>'method_id')::uuid) as document_payment_method from community_order_owners l join public.payment_orders o on o.id=l.order_id where l.user_id=$1 and coalesce(to_jsonb(o)->>'fulfillment_hold','')<>'renewal_scheduled'`;
  const scope={userId:user.id,cancellationEvidence:ids=>cancellationEvidence(pool,ids),refundEvidence:ids=>readOrderRefundEvidence(pool,user.id,ids),catalog:options.loadCatalog,page:async(before,id,limit=21)=>(await pool.query((limit>21?base.replace('o.checkout_snapshot,',"o.checkout_snapshot#-'{orderConsent,policy}' as checkout_snapshot,"):base)+' and '+customerOrderConfirmedSql()+' and ($2::timestamptz is null or (o.created_at,o.id)<($2::timestamptz,$3::uuid)) order by o.created_at desc,o.id desc limit '+Math.trunc(limit),[user.id,before,id])).rows,owned:async id=>(await pool.query(base+' and o.id=$2::uuid',[user.id,id])).rows[0]||null,byCode:async code=>(await pool.query(base+' and o.order_code::text=$2',[user.id,code])).rows[0]||null,...(publicEnabled?{supplierProgress:ids=>epinbyProgress(pool,ids),deliveries:ids=>deliveryRecords(pool,ids),codes:id=>ownerCodes(pool,user.id,id)}:{})};
  const inputBase=`select ${fields},to_jsonb(o)->>'fulfillment_hold' as fulfillment_hold,to_jsonb(o)->>'payment_source' as payment_source
   from community_order_owners l join public.payment_orders o on o.id=l.order_id where l.user_id=$1`;
  scope.ownedInputs=async id=>(await pool.query(inputBase+' and o.id=$2::uuid',[user.id,id])).rows[0]||null;
  const regularByCode=scope.byCode;
  scope.byCode=async code=>await regularByCode(code)||(await pool.query(inputBase+
   " and o.order_code::text=$2 and o.fulfillment_hold='renewal_scheduled'",[user.id,code])).rows[0]||null;
  scope.latestSubmittedAccount=async id=>{
   if(!(await pool.query("select to_regclass('mirpanel_community.order_info_requests') present")).rows[0]?.present)return null;
   return (await pool.query(`select update_cipher from mirpanel_community.order_info_requests
    where order_id=$1 and user_id=$2 and reason='password' and update_cipher is not null
    and status in ('customer_updated','resolved') order by customer_responded_at desc nulls last,id desc limit 1`,[id,user.id])).rows[0]?.update_cipher;
  };
  scope.completedRenewalSource=async id=>{
   if(!(await pool.query("select to_regclass('mirpanel_community.scheduled_renewals') present")).rows[0]?.present)return null;
   return (await pool.query(`select source_order_code as "renewalOrderCode",source_line as "renewalSourceLine",source_unit as "renewalSourceUnit"
    from mirpanel_community.scheduled_renewals where new_order_id=$1 and user_id=$2 and state='delivered' and method='operator'`,[id,user.id])).rows[0]||null;
  };
  scope.documentCustomer=async id=>(await pool.query('select name,email from mirpanel_community.customer_order_contacts where order_id=$1',[id])).rows[0]||null;
  scope.deliveryDatabase=pool;
  return publicEnabled?withLegacyHistory(pool,user.id,scope):scope;
 }
 let setupFailure,retrySetupAt=0;
 function init(){if(runtime)return Promise.resolve(runtime);if(Date.now()<retrySetupAt)return Promise.reject(setupFailure);if(!initializing)initializing=initializeRuntime().catch(error=>{setupFailure=error;retrySetupAt=Date.now()+30000;throw error;}).finally(()=>{initializing=null;});return initializing;}
 async function body(req){let n=0,parts=[];for await(const b of req){n+=b.length;if(n>(/\/support\/(?:staff\/)?(?:upload|assist)(?:\?|$)/.test(req.url)?7100000:16384))throw Object.assign(Error('Sorğu çox böyükdür.'),{status:413});parts.push(b);}try{return JSON.parse(Buffer.concat(parts).toString()||'{}');}catch{throw Object.assign(Error('Sorğu düzgün deyil.'),{status:400});}}
async function supportStock(db,catalog){
 const [inventory,ready]=await Promise.all([options.inventory?.()??[],readyDeliverySnapshot(db,catalog)]);
 const decorated=options.sellerSupplierStock?.()?.decorate(catalog,inventory)??inventory;
 const ledger=new Map(decorated.map(row=>[row.productId,row]));
 return new Map(catalog.products.map(product=>{
  const state=inventoryAvailability(product,ledger.get(product.id));
  return [product.id,state.plans.map((plan,i)=>{
   if(!plan.active||state.salesDisabled||plan.supplierStock?.status==='out')return 'yoxdur';
   if(plan.supplierStock?.status==='unknown')return null;
   if(Number.isInteger(plan.available))return plan.available>0?'var':'yoxdur';
   const count=ready.get(product.id)?.[i]?.ready;
   return Number.isInteger(count)?(count>0?'var':'yoxdur'):plan.supplierStock?.status==='available'?'var':null;
  })];
 }));
}
return {async replaceProblemStock(security,actor,input){const r=await init();const result=await problemStock(r.pool,security,actor,input,input?.anchor&&actor.role==='owner'&&options.loadCatalog?await options.loadCatalog():null);if(result.sent&&!result.replayed){sellerStockChanged();void r.orderMailer?.wake();}return result;},async prepare(){if(enabled){const r=await init();await r.sellerNotifications?.prepare();}},async stop(){const r=runtime;if(!r)return;await Promise.allSettled(['welcome','newYearMail','codeDelivery','orderMailer','readyQueue','renewalQueue','exactRenewalQueue','sellers','supportPush','orderPush','sellerNotifications','reminders'].map(k=>Promise.resolve().then(()=>r[k]?.stop?.())));},async queueStockDigest(id,items,sampledAt){return (await init()).sellerNotifications?.queueStockDigest(id,items,sampledAt);},async queueSellerTest(id,ref){return (await init()).sellerNotifications?.enqueueTest(id,ref);},async sendSellerBalanceTopUp(input){const r=await init();return r.sellerNotifications?.sendSellerBalanceTopUp(input);},async sellerAccountsChanged(){const r=await init();await r.sellerNotifications?.sellerAccountsChanged();},async wakeOrderMail(){const r=await init();void r.orderMailer?.wake();},async netflixTable(security){const pool=(await init()).pool;return {...await netflixTableSecrets(pool,security),registry:await registryTable(pool,security).catch(()=>null)};},async netflixExtend(groupId,actor){return netflixExtendMonth((await init()).pool,groupId,actor);},async readyDeliverySnapshot(catalog){if(deliveryPending)return deliveryPending;const read=(async()=>readyDeliverySnapshot((await init()).pool,catalog))();deliveryPending=read;try{return await read;}finally{if(deliveryPending===read)deliveryPending=null;}},async searchReadyStock(security,input,options){return searchReadyStock((await init()).pool,security,input,options);},async saveReadyStockSales(input,actor){return saveNetflixSales((await init()).pool,input,actor);},async cancelFulfillment(...args){const r=await init(),result=await cancelFulfillment(r.pool,...args);if(result.ok)void r.orderMailer?.wake();return result;},async integrationPool(){return (await init()).pool;},async workerPool(){return (await init()).workerPool;},async approveCardWithReadyStock(security,id,duration,actor,employeeEnabled){const r=await init();const result=await approveCardWithReadyStock(r.pool,security,id,duration,actor,employeeEnabled);void r.orderMailer?.wake();void r.readyQueue?.wake();return result;},async readyStock(catalog,inventory,security,view){const r=await init();return {...await readyStockView(r.pool,catalog,inventory,security,view),fulfillment:r.readyQueue?.status()};},async saveProductMessage(security,catalog,input){return saveProductMessage((await init()).pool,security,catalog,input);},async saveReadyStock(security,secret,catalog,actor,input,reviewActor){const r=await init(),saved=await saveReadyStock(r.pool,security,secret,catalog,actor,input,reviewActor);if((saved.deleted||saved.assigned)&&!saved.replayed||saved.changedCount>0)sellerStockChanged();if(input?.netflixAccountRestock){if(input.netflixAccountRestock.action==='confirm'&&!saved.replayed){void r.orderMailer?.wake();void r.readyQueue?.wake();}return saved;}return input?.accountManage||input?.assignedStock?saved:{...saved,fulfillment:await r.readyQueue?.wake(saved.scope)};},async renewalProgress(ids){return renewalProgress((await init()).pool,ids);},async pendingDeliveries(ids,opts){return adminPendingDeliveries((await init()).pool,ids,opts);},async deliveryCompletions(filter){return adminDeliveryCompletions((await init()).pool,filter);},async orderCustomers(ids){return adminOrderCustomers((await init()).pool,ids);},async startWelcomeDelivery(signal){if(enabled&&publicEnabled){const r=await init();if(signal?.aborted)return;r.reminders??=startNetflixReminders(r.workerPool,r.orderSend);r.renewalQueue?.start();r.exactRenewalQueue?.start();r.supportPush?.start();r.orderPush?.start();r.welcome.start();r.codeDelivery?.start();r.newYearMail?.start();const mailReady=(await r.pool.query("select to_regclass('mirpanel_community.customer_order_mail') as available")).rows[0]?.available;if(signal?.aborted)return;if(mailReady)r.orderMailer.start();r.readyQueue?.start();r.sellers?.start();await r.sellerNotifications?.start();}},async adminDelivery(security,actor,id,input,telemetry={}){const r=await init();const result=await adminDelivery(r.pool,security,actor,id,input,{productMessage:true,roomStockSecret:env.PAYMENT_TOKEN_SECRET_B64,onTiming:telemetry.onTiming,...(!input&&options.loadCatalog?{sellerCatalog:await options.loadCatalog()}: {})});if(input){sellerStockChanged();void r.orderMailer?.wake();}return result;},async verifiedOwnerId(){const r=await init(),owner=(await r.pool.query('select u.* from owner_identity o join "user" u on u.id=o.user_id where o.id=true')).rows[0];return await isOwner(r.pool,owner)?owner.id:null;},async adminHandle(req,res,{json,body}){
  const r=await init(),u=new URL(req.url,origin),part=u.pathname.slice('/api/admin/community'.length);
  // Resolve the previously bound Google subject and verified owner, never request identity.
  const owner=(await r.pool.query('select u.* from owner_identity o join "user" u on u.id=o.user_id where o.id=true')).rows[0];
  if(!await isOwner(r.pool,owner))throw Object.assign(Error('Təsdiqlənmiş sahib hesabı tapılmadı.'),{status:403});
  if(part==='/generate-user-password'){
   res.setHeader('Cache-Control','private, no-store');
   if(req.adminSession?.team||req.adminSession?.staff)return json(res,403,{error:'Yalnız sahib üçün.'});
   if(req.method!=='POST')return json(res,405,{error:'Metod dəstəklənmir.'});
   if(!publicEnabled)return json(res,409,{error:'E-poçtla giriş aktiv deyil.'});
   return json(res,200,await generateCustomerPassword(r.pool,r.auth,owner,await body(req)));
  }
  if(part==='/renewals/repair'){
   if(req.adminSession?.team)return json(res,403,{error:'Yalnız sahib üçün.'});
   res.setHeader('Cache-Control','private, no-store');
   if(req.method==='GET')return json(res,200,{rows:await scanRenewalRepair(r.pool,null)});
   if(req.method!=='POST')return json(res,405,{error:'Metod dəstəklənmir.'});
   const result=await repairSelectedRenewals(r.pool,await (options.loadCheckoutCatalog||options.loadCatalog)(),
    ()=>createPaymentSecurity({encryptionKey:env.PAYMENT_ENCRYPTION_KEY_B64,tokenSecret:env.PAYMENT_TOKEN_SECRET_B64}),owner.id,await body(req));
   void r.orderMailer?.wake();
   return json(res,200,result);
  }
  if(part==='/support/avatar'&&req.method==='GET'){
   const avatar=await supportListAvatar(r.pool,u.searchParams.get('id'));
   if(!avatar)return json(res,404,{error:'Şəkil tapılmadı.'});
   res.writeHead(200,{'Content-Type':'image/webp','Content-Length':avatar.bytes.length,'Cache-Control':'private, no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff'});
   return res.end(avatar.bytes);
  }
  if(part==='/support/ai-stats'&&req.method==='GET'){if(req.adminSession?.team)return json(res,403,{error:'Bu bölmə yalnız sahibə açıqdır.'});res.setHeader('Cache-Control','private, no-store');return json(res,200,await supportAIStats(r.pool));}
  if(part==='/support/ai-knowledge'){
   if(req.adminSession?.team)return json(res,403,{error:'Bu bölmə yalnız sahibə açıqdır.'});
   if(!['GET','POST'].includes(req.method))return json(res,405,{error:'Əməliyyata icazə yoxdur.'});
   res.setHeader('Cache-Control','private, no-store');
   return json(res,200,await supportAISettings(r.pool,req.method==='POST'?await body(req):undefined));
  }
  if(part==='/support/faq'&&['GET','POST'].includes(req.method)){res.setHeader('Cache-Control','private, no-store');return json(res,200,await supportFaq(r.pool,{owner:true,input:req.method==='POST'?await body(req):undefined}));}
  if(part==='/support/topup'){
   res.setHeader('Cache-Control','private, no-store');
   if(req.adminSession?.team||req.adminSession?.staff)return json(res,403,{error:'Yalnız sahib üçün.'});
   if(req.method!=='POST')return json(res,405,{error:'POST tələb olunur.'});
   const input=await body(req);
   if(!['approve','reject','receipt'].includes(input.action))return json(res,400,{error:'Əməliyyat düzgün deyil.'});
   if(!/^[a-f0-9-]{36}$/i.test(input.id||''))return json(res,400,{error:'Müraciət düzgün deyil.'});
   const topup=(await r.pool.query(`select t.requested_cents from mirpanel_community.wallet_topups t join mirpanel_community.support_messages m on m.id=t.id and m.request_hash='wallet-topup-chat' where t.id=$1`,[input.id])).rows[0];
   if(!topup)return json(res,404,{error:'Müraciət tapılmadı.'});
   if(input.action==='approve')input.amount=(Number(topup.requested_cents)/100).toFixed(2);
   return json(res,200,await options.shopAdmin(r.pool,owner,input));
  }
  if(part.startsWith('/support/')){const action=part.slice('/support/'.length);if(['profile','balance','payments'].includes(action))res.setHeader('Cache-Control','private, no-store');if(action==='assist'&&req.method==='POST'){res.setHeader('Cache-Control','private, no-store');return json(res,200,await supportAssist(r.pool,owner.id,await body(req),{rateKey:req.adminSession?.team?.id||owner.id}));}if(action==='order'&&req.method==='GET'){res.setHeader('Cache-Control','private, no-store');return json(res,200,await supportOrderDetail(r.pool,owner.id,u.searchParams.get('id'),u.searchParams.get('order'),createPaymentSecurity({encryptionKey:env.PAYMENT_ENCRYPTION_KEY_B64,tokenSecret:env.PAYMENT_TOKEN_SECRET_B64}),{team:req.adminSession?.team,delivered:u.searchParams.get('delivered')==='1',loadCatalog:options.loadCatalog,problemAccount:u.searchParams.has('problemDelivery')?{id:u.searchParams.get('problemDelivery'),reveal:u.searchParams.get('reveal')==='1'}:undefined}));}if(action==='events'&&req.method==='GET')return r.supportEvents.open(req,res,async()=>(await privateStaff(r.pool,owner.id,'events')).viewer);if(!['GET','POST'].includes(req.method))return json(res,405,{error:'Yalnız GET və POST.'});if(req.method==='GET'&&!['summary','count','list','thread','config','orders','file','profile','balance','payments','linkcatalog'].includes(action))return json(res,405,{error:'POST tələb olunur.'});if(req.method==='POST'&&!['send','read','claim','transfer','redirect-owner','close','notify-email','return-ai','config','upload','typing','view','problem-account-works'].includes(action))return json(res,405,{error:'Əməliyyata icazə yoxdur.'});return supportReply(res,await privateStaff(r.pool,owner.id,action,req.method==='POST'?await body(req):{},{...Object.fromEntries(u.searchParams),ifNoneMatch:req.headers['if-none-match']},{adminTimeline:true,onPanelPush:options.onPanelPush,teamId:req.adminSession?.team?.id||null,loadCatalog:options.loadCatalog,replyMail:r.replyMail}));}
  if(req.method==='GET'){
   if(part==='/mail-monitor'){res.setHeader('Cache-Control','private, no-store');return json(res,200,{...await mailMonitor(r.pool,Object.fromEntries(u.searchParams)),worker:r.orderMailer.status()});}
   if(part==='/sellers')return json(res,200,await r.sellers.admin(null,owner.id));
   if(part==='/renewals/recovery'){res.setHeader('Cache-Control','private, no-store');return json(res,200,publicRecoveryReport(await renewalRecoveryReport(r.pool,await options.loadCatalog())));}
   if(part==='/renewals'){
    const {filter,page,range,countOnly}=Object.fromEntries(u.searchParams);
    return json(res,200,await adminScheduledRenewals(r.pool,await options.loadCatalog(),{filter,page,range,countOnly},owner.id));
   }
   if(part==='/tokens')return json(res,200,await tokenAdmin(r.pool,owner,Object.fromEntries(u.searchParams)));
   if(part==='/influencer-gifts')return json(res,200,await giftAdmin(r.repo,owner,Object.fromEntries(u.searchParams)));
   if(part==='/influencer-view'){const recipient=await influencerRecipient(r.pool,u.searchParams.get('userId'));return json(res,200,{recipient,...await r.repo.messages(Object.fromEntries(u.searchParams))});}
   if(part==='/staff-role')return json(res,200,await staffPermissions(r.pool,u.searchParams.get('userId')));
   if(part==='/staff-policy'){await ensureStaffReaders(r.pool);return json(res,200,await replacementPolicies(r.pool,await options.loadCatalog(),owner.id));}
   if(part==='/dashboard'||part==='/dashboard/notifications'){res.setHeader('Cache-Control','private, no-store');const security=createPaymentSecurity({encryptionKey:env.PAYMENT_ENCRYPTION_KEY_B64,tokenSecret:env.PAYMENT_TOKEN_SECRET_B64});if(part==='/dashboard/notifications')return json(res,200,await notificationConsents(r.pool,security));const data=await adminDashboard(r.pool,{security,loadCatalog:options.loadCatalog});data.readyQueue=r.readyQueue?.status?.()?{remaining:r.readyQueue.status().remaining??null,checkedAt:r.readyQueue.status().checkedAt??null}:null;return json(res,200,data);}
   if(part==='/user-replacements'){
    const id=u.searchParams.get('userId'),page=Number(u.searchParams.get('page')||1);
    if(!id||id.length>128||!Number.isSafeInteger(page)||page<1||page>10000)return json(res,400,{error:'Sorğu düzgün deyil.'});
    res.setHeader('Cache-Control','private, no-store');
    const {rows}=await r.pool.query(`select r.state,r.created_at,o.order_code::text,count(*) over()::int total
     from staff_replacements r join public.payment_orders o on o.id=r.order_id
     where r.user_id=$1 order by r.created_at desc,r.id desc limit 21 offset $2`,[id,(page-1)*20]);
    return json(res,200,{total:rows[0]?.total??0,more:rows.length>20,items:rows.slice(0,20).map(({total,...item})=>item)});
   }
   if(part==='/user-controls'){const controls=await userControls(r.pool,r.repo,u.searchParams.get('userId'),await options.loadCatalog());return json(res,200,{...controls,canGeneratePassword:publicEnabled&&!req.adminSession?.team&&!req.adminSession?.staff&&controls.identity.id!==owner.id});}
   if(part==='/user-statistics')return json(res,200,await userStatistics(r.pool,u.searchParams.get('userId'),Object.fromEntries(u.searchParams)));
   if(part==='/shop'){const only=u.searchParams.get('only');res.setHeader('Cache-Control','private, no-store');return json(res,200,await options.shopAdmin(r.pool,owner,{...Object.fromEntries(u.searchParams),action:only==='topup-drafts'?'topup-drafts':only==='topup-count'?'topup-count':only==='topups'?'topups':only==='receipt'?'receipt':'list',id:['topups','receipt'].includes(only)?u.searchParams.get('id'):null}));}
   if(part==='/wallet'){
    res.setHeader('Cache-Control','private, no-store');
    const history=await adminWalletHistory(r.pool,u.searchParams.get('userId'),u.searchParams);
    const {rows:[{available}]}=await r.pool.query("select coalesce(has_function_privilege(to_regprocedure('mirpanel_community.wallet_debit(text,text,bigint,text,uuid,bigint)'), 'EXECUTE'),false) available");
    return json(res,200,{...history,debitAvailable:available});
   }
   const userOrder=part.match(/^\/users\/([^/]+)\/orders\/([a-f0-9-]{36})$/i);
   if(userOrder){res.setHeader('Cache-Control','private, no-store');return json(res,200,await adminCustomerOrder(r.pool,createPaymentSecurity({encryptionKey:env.PAYMENT_ENCRYPTION_KEY_B64,tokenSecret:env.PAYMENT_TOKEN_SECRET_B64}),decodeURIComponent(userOrder[1]),userOrder[2]));}
   if(part==='/users'||part.startsWith('/users/')){res.setHeader('Cache-Control','private, no-store');return json(res,200,await adminDirectory(r.pool,r.repo,{...Object.fromEntries(u.searchParams),id:part.startsWith('/users/')?decodeURIComponent(part.slice(7)):null,loadCatalog:options.loadCatalog}));}
   if(part==='/influencer-preview')return json(res,200,await influencerPreview(r.pool,owner.id,undefined,await options.loadCatalog()));
   if(part==='/state')return json(res,200,{profile:await r.repo.profile(owner),settings:await r.group.settings()});
   if(part==='/messages')return json(res,200,await r.repo.messages(Object.fromEntries(u.searchParams)));
   if(part==='/manage')return json(res,200,await r.group.review(owner,Object.fromEntries(u.searchParams)));
   if(part==='/events'){r.live??=new CommunityLive(r.pool,r.repo,counts);return r.live.attach(req,res,null,u);}
  }
  if(req.method==='POST'){
   if(req.adminSession?.team&&['/wallet/credit','/wallet/debit'].includes(part))return json(res,403,{error:'Yalnız sahib üçün.'});
   const b=await body(req);
   if(part==='/mail-monitor/retry'){const result=await retryMail(r.pool,owner.id,b);void r.orderMailer.wake();return json(res,200,result);}
   if(part==='/sellers'){const result=await r.sellers.admin(b,owner.id);void r.sellers.wake();return json(res,200,result);}
   if(part==='/public-group')return json(res,200,await setPublicGroup(r.repo,owner,b));
   if(part==='/renewals'){
    if(req.adminSession?.team&&req.adminSession.team.role!=='owner')return json(res,403,{error:'Yalnız sahib üçün.'});
    const result=await adminScheduledRenewals(r.pool,await (options.loadCheckoutCatalog||options.loadCatalog)(),b,owner.id);
    if(result.moved)void r.orderMailer?.wake();
    return json(res,200,result);
   }
   if(part==='/support-invite')return json(res,200,await inviteSupport(r.pool,owner.id,b));
   if(part==='/staff-role')return json(res,200,await setStaffRole(r.pool,owner.id,b));
   if(part==='/staff-policy'){await ensureStaffReaders(r.pool);return json(res,200,await replacementPolicies(r.pool,await options.loadCatalog(),owner.id,b));}
   if(part==='/influencer')return json(res,200,await setInfluencer(r.repo,owner,b));
   if(part==='/tokens')return json(res,200,await tokenAdmin(r.pool,owner,Object.fromEntries(u.searchParams)));
   if(part==='/influencer-gifts')return json(res,200,await giftAdmin(r.repo,owner,b));
   if(part==='/influencer-view'){const recipient=await influencerRecipient(r.pool,b.userId),target=(await r.pool.query('select * from "user" where id=$1',[recipient.id])).rows[0];return json(res,201,await r.repo.send(target,b.body,b.clientId,{asActor:owner}));}
   if(part==='/influencer-preview')return json(res,200,await influencerPreview(r.pool,owner.id,b));
   if(part==='/shop')return json(res,200,await options.shopAdmin(r.pool,owner,b));
   if(part==='/user-controls')return json(res,200,await saveUserControls(r.pool,owner,b,await options.loadCatalog()));
   if(part==='/reset-user-password'){const user=(await r.pool.query('select id,email,"emailVerified" from "user" where id=$1',[b.userId])).rows[0];if(!user?.emailVerified)throw Object.assign(Error('Təsdiqlənmiş e-poçt tələb olunur.'),{status:400});const password=(await r.pool.query('select 1 from account where "userId"=$1 and "providerId"=\'credential\'',[user.id])).rowCount;if(!password)return json(res,200,{sent:false,message:'Bu hesab Google ilə daxil olur. Şifrə Google hesabında idarə edilir.'});await r.auth.api.requestPasswordReset({body:{email:user.email,redirectTo:origin+'/hesab?mode=new-password'}});return json(res,200,{sent:true});}
   if(part==='/wallet/credit')return json(res,200,await creditWallet(r.pool,owner,b));
   if(part==='/wallet/debit')return json(res,200,await debitWallet(r.pool,owner,b));
   if(part==='/messages')return json(res,201,await r.repo.send(owner,b.body,b.clientId));
   if(part==='/moderate')return json(res,200,await r.group.act(owner,b));
  }
  return json(res,404,{error:'Endpoint tapılmadı.'});
 },async supportWorkspace(req,path,query){
  const user=await this.checkoutAccount(req,{verified:true}),{pool}=await init();
  if(path==='/invite'&&req.method==='POST'&&req.headers.origin==='https://mirpanel.com')return acceptSupport(pool,user,(await body(req)).token);
  if(req.method!=='GET')throw Object.assign(Error('Əməliyyata icazə yoxdur.'),{status:405});
  return workspaceRead(pool,user,path,query);
 },async supportPreviewActor(req){
  const user=await this.checkoutAccount(req,{verified:true});
  if(!user)return null;
  return (await workspaceAccess((await init()).pool,user)).preview?user:null;
 },async staffRestricted(req){const user=await this.checkoutAccount(req,{verified:false});return user?staffRole((await init()).pool,user):false;
 },async staffRead(req,path,query){const user=await this.checkoutAccount(req,{verified:true}),r=await init(),data=await staffRead(r.pool,user,path,query);
  if(path==='/customer'&&(await staffPermissions(r.pool,user)).support){const security=createPaymentSecurity({encryptionKey:env.PAYMENT_ENCRYPTION_KEY_B64,tokenSecret:env.PAYMENT_TOKEN_SECRET_B64});Object.assign(data,await supportCustomer(r.pool,security,await options.loadCatalog(),user,query.get('id'),Number(query.get('page')||1)));}
  return data;
 },async staffWrite(req,path){const user=await this.checkoutAccount(req,{verified:true}),r=await init();await ensureStaffReaders(r.pool);const security=createPaymentSecurity({encryptionKey:env.PAYMENT_ENCRYPTION_KEY_B64,tokenSecret:env.PAYMENT_TOKEN_SECRET_B64});const result=await supportMutation(r.pool,security,await options.loadCatalog(),user,path,await body(req));if(result.state==='completed'){sellerStockChanged();void r.orderMailer?.wake();}return result;
 },async shopContext(req){const {pool}=await init();return{pool,user:await this.checkoutAccount(req,{verified:false}),managedCustomer:delegatedRequests.has(req),delegation:delegatedRequests.get(req)||null};
 },async accountReserve(req,a){const id=await this.checkoutAccount(req);if(!id)throw Object.assign(Error('Sifarişi tamamlamaq üçün hesabınıza daxil olun.'),{status:401,code:'CHECKOUT_LOGIN_REQUIRED'});const {pool}=await init();return(await pool.query('select reserve_user_price_v1($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) value',[id,a.methodId,a.productId,a.planId,a.planKey,a.signature,a.amount,a.idempotencyKey,a.checkoutKey,a.previousReservationId,a.minutes,a.requireStock])).rows[0].value;
 },async reservedPrice(req,id){const {pool}=await init();const p=(await pool.query('select user_id,effective_cents from user_reservation_prices where reservation_id=$1',[id])).rows[0];if(!p)return null;if(await this.checkoutAccount(req)!==p.user_id)throw Object.assign(Error('Rezerv hesabı uyğun deyil. Hesabınıza daxil olun.'),{status:403});return Number(p.effective_cents)/100;
 },async closeStreams(){await Promise.allSettled([runtime?.supportEvents?.close(),runtime?.live?.close()]);
 },async close(){runtime?.exactRenewalQueue?.stop();await runtime?.supportEvents?.close();runtime?.supportPush?.stop();await runtime?.orderPush?.stop();await runtime?.live?.close();await runtime?.readyQueue?.stop();await runtime?.sellers?.stop();if(runtime?.orderMailer)await runtime.orderMailer.stop();await runtime?.codeDelivery?.stop();await closeDatabasePool(env);},async checkoutAccount(req,{verified=true}={}){
  const delegated=delegatedRequests.get(req);if(delegated){const {pool}=await init();await requireAllowed(pool,delegated.userId);if(verified)await requireCheckoutAccount(pool,delegated.userId);return delegated.userId;}
  if(!publicEnabled||!/(?:__Secure-)?mirpanel_owner\.session_token=/.test(req.headers.cookie||''))return null;
  const {pool,auth}=await init(),session=await auth.api.getSession({headers:fromNodeHeaders(req.headers)});if(!session?.user)return null;await requireAllowed(pool,session.user.id);if(verified)await requireCheckoutAccount(pool,session.user.id);return session.user.id;
 },async withManagedCustomer(target,fn,delegation){const req={headers:{},method:'POST'};delegatedRequests.set(req,{userId:target,actorId:delegation.actorId,grantId:delegation.grantId});try{await requireAllowed((await init()).pool,target);return await fn(req);}finally{delegatedRequests.delete(req);}},async customerViewOpen(owner,target,mode='preview'){
  const {pool}=await init();
  const user=(await pool.query('select u.id,coalesce(p.display_name,u.name) as name,n.member_number::text from "user" u left join community_member_numbers n on n.user_id=u.id left join community_profiles p on p.user_id=u.id where u.id=$1',[target])).rows[0];
  if(!user)throw Object.assign(Error('Müştəri tapılmadı.'),{status:404});
  await pool.query('insert into community_audit(actor_id,action,target_id,reason,details) values($1,$2,$3,$4,$5)',[owner,mode==='manage'?'customer-management-opened':'customer-view',target,mode==='manage'?'Admin nümayəndəlik sessiyası açıldı':'İstifadəçi gözündən baxış açıldı',{readOnly:mode!=='manage',interactivePreview:mode!=='manage',delegation:mode==='manage',ttlSeconds:1800}]);
  return {name:user.name,memberNumber:user.member_number};
 },async customerViewGrant(action,id,value){return customerViewGrants((await init()).pool,action,id,value);
 },async customerViewEnd(owner,target,reason){await (await init()).pool.query('insert into community_audit(actor_id,action,target_id,reason,details) values($1,$2,$3,$4,$5)',[owner,'customer-view-ended',target,'Admin önbaxışı dayandırıldı',{reason}]);
 },async customerViewRead(userId,path,dependencies){
  return readCustomerView((await init()).pool,userId,path,{catalog:options.loadCatalog,...dependencies});
 },async orderHistory(req){
  if(!enabled)throw Object.assign(Error('Hesabınıza daxil olun.'),{status:401});
  const {pool,auth}=await init(),session=await auth.api.getSession({headers:fromNodeHeaders(req.headers)}),user=session?.user;
  if(!user)throw Object.assign(Error('Hesabınıza daxil olun.'),{status:401});
  if(publicEnabled){await requireAllowed(pool,user.id);}else if(!await isOwner(pool,user))throw Object.assign(Error('Bu hesaba giriş bağlıdır.'),{status:403});
  return orderScope(pool,user);
 },async handle(req,res){const u=new URL(req.url,origin),route=u.pathname;if(!['/qrup','/hesab','/profil','/owner-login','/sebet','/balans','/odenis','/satici','/canli-destek'].includes(route)&&!route.startsWith('/api/community/')&&!route.startsWith('/api/auth/')&&!route.startsWith('/community-assets/'))return false;
 try{
 if(route==='/community-assets/support-heic-decoder.js'){
  const source=fs.readFileSync(resolveDependency('libheif-js/libheif-wasm/libheif-bundle.mjs'));
  res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'public, max-age=86400','X-Content-Type-Options':'nosniff',
   Link:'<https://github.com/catdad-experiments/libheif-js>; rel="source"'});
  res.end(source);return true;
 }
 // The storefront launcher is content-hashed with the checkout. Route its
 // existing import to the current chat release without changing that bundle.
 if(route==='/community-assets/private-support-customer.js'&&u.searchParams.get('v')==='support-y-1'){
  res.writeHead(307,{'Location':route+'?v='+SUPPORT_CHAT_VERSION,'Cache-Control':'no-store'});
  res.end();return true;
 }
 if(route.startsWith('/community-assets/')){const n=route.slice(18);if(!/^[a-z.-]+$/.test(n)&&n!=='team-i18n.js'&&!/^vendor\/emoji\/(data\.json|NotoColorEmoji\.ttf|OFL\.txt|LICENSE|DATA-LICENSE|SVGMOJI-LICENSE|NOTO-GRAPHICS-LICENSE|svg\/[a-f0-9-]+\.svg)$/.test(n))return json(res,404,{error:'Tapılmadı.'}),true;const modal=['problem-stock-admin.js','problem-stock-modal.css','completed-order-refund.js','cancellation-message-form.js','refund-dialog.css','team-i18n.js'].includes(n);const shared={'account-kit.js':'../../account-kit.mjs','account-design.css':'../../account-design.css'}[n];const f=shared?path.join(dir,shared):path.join(dir,modal?'../public':'public',n);if(!fs.existsSync(f))return json(res,404,{error:'Tapılmadı.'}),true;if(n==='support-heic-worker.js')res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self' 'wasm-unsafe-eval'");if(n==='vendor/emoji/data.json')res.setHeader('ETag','"emoji-data-1.9.0"');res.writeHead(200,{'Content-Type':n.endsWith('.css')?'text/css':n.endsWith('.js')?'text/javascript':n.endsWith('.json')?'application/json':n.endsWith('.ttf')?'font/ttf':n.endsWith('.png')?'image/png':n.endsWith('.svg')?'image/svg+xml':n.endsWith('.webp')?'image/webp':'application/octet-stream','Cache-Control':n.endsWith('.js')||n.endsWith('.css')?'no-cache,must-revalidate':'public,max-age=300','X-Content-Type-Options':'nosniff'});res.end(n.endsWith('.js')?withModuleRecovery(fs.readFileSync(f,'utf8'),u.href):fs.readFileSync(f));return true;}
 if(!publicEnabled){if(route==='/hesab'){html(res,entry(true));return true;}if(route==='/owner-login'){html(res,entry(false,true));return true;}}
 if(!enabled){if(route==='/qrup'||route==='/profil')html(res,entry());else json(res,503,{error:'Qrup tezliklə açılacaq.'});return true;}
 if(route==='/api/community/order-mail-webhook'){
  if(!publicEnabled||env.ORDER_MAIL_PROVIDER!=='resend')return json(res,404,{ok:false}),true;
  if(req.method!=='POST')return json(res,405,{ok:false}),true;
  let event;
  try{event=await readOrderMailWebhook(req,env.ORDER_MAIL_RESEND_WEBHOOK_SECRET);}
  catch(error){return json(res,error.status||400,{ok:false}),true;}
  try{const handled=!event||(event.received?await receiveServiceMail((await init()).pool,event.received):await marketingNotice((await init()).pool,event)||(event.marketing?false:event.support||event.reason==='RESEND_COMPLAINED'?await ((await init()).replyMail?.notice(event)??true):event.seller?await (await init()).sellers.notice(event):await (await init()).orderMailer.notice(event)));return json(res,handled?200:503,{ok:handled}),true;}
  catch{console.warn('ORDER_MAIL_WEBHOOK_STORAGE_ERROR');return json(res,503,{ok:false}),true;}
 }
 // RFC8058 one-click requests are authenticated by an unguessable token,
 // not by a browser Origin or an account session. No other route is exempt.
 if(publicEnabled&&route==='/api/community/marketing/unsubscribe'){
  await handleMarketingUnsubscribe((await init()).pool,req,res,u);return true;
 }
 if(!['GET','HEAD','OPTIONS'].includes(req.method)&&req.headers.origin!==origin){json(res,403,{error:'Mənşə yoxlaması keçmədi.'});return true;}
 const {pool,repo,group,auth,supportPush,supportEvents,replyMail}=await init();
 if(publicEnabled&&route==='/api/community/marketing/preferences'){
  if(!['GET','POST'].includes(req.method))return json(res,405,{error:'Sorğu üsulu düzgün deyil.'}),true;
  const session=await auth.api.getSession({headers:fromNodeHeaders(req.headers)}),userId=session?.user?.id;
  if(!userId)return json(res,401,{error:'Hesabınıza daxil olun.'}),true;
  const security=createPaymentSecurity({encryptionKey:env.PAYMENT_ENCRYPTION_KEY_B64,tokenSecret:env.PAYMENT_TOKEN_SECRET_B64});
  try{return json(res,200,req.method==='POST'?await setMarketingPreference(pool,security,userId,await body(req)):await marketingEligibility(pool,security,userId)),true;}
  catch(e){if(e.code==='EMAIL_NOT_VERIFIED')return json(res,409,{error:e.message,code:e.code}),true;throw e;}
 }
 if(publicEnabled&&route==='/canli-destek'){html(res,'<!doctype html><html lang="az"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MirPanel canlı dəstək · Əməkdaş</title><link rel="stylesheet" href="/community-assets/private-support.css?v=cx-1"><body class="private-support-page"><main id="communityApp" class="private-support-staff"><h1>Canlı dəstək</h1><a href="/isci">İşçi panelinə qayıt</a><a href="/hesab">Öz hesabımla daxil ol</a><section id="privateSupportStaff"></section></main><script type="module" src="/community-assets/private-support-staff.js?v=cx-1"></script></body></html>');return true;}
 if(publicEnabled&&route==='/api/community/support/availability'&&req.method==='GET'){
  res.setHeader('Cache-Control','no-store');
  json(res,200,{online:supportEvents.operatorOnline});return true;
 }
 if(publicEnabled&&route.startsWith('/api/community/support/')){
  const session=await auth.api.getSession({headers:fromNodeHeaders(req.headers)}),user=session?.user,action=route.slice('/api/community/support/'.length),query=Object.fromEntries(u.searchParams);
  query.ifNoneMatch=req.headers['if-none-match'];
  if(!['GET','POST'].includes(req.method))return json(res,405,{error:'Yalnız GET və POST.'}),true;
  if(action==='linkcatalog'&&req.method==='GET'){res.setHeader('Cache-Control','private, no-store');return json(res,200,supportLinkDirectory(await options.loadCatalog())),true;}
  if(action==='faq'&&req.method==='GET'){res.setHeader('Cache-Control','no-store');return json(res,200,await supportFaq(pool)),true;}
  if(action.startsWith('staff/')){const part=action.slice(6);if(['profile','balance','payments'].includes(part))res.setHeader('Cache-Control','private, no-store');if(part==='assist'&&req.method==='POST'){res.setHeader('Cache-Control','private, no-store');return json(res,200,await supportAssist(pool,user?.id,await body(req),{rateKey:user?.id})),true;}if(part==='order'&&req.method==='GET'){res.setHeader('Cache-Control','private, no-store');return json(res,200,await supportOrderDetail(pool,user?.id,query.id,query.order,createPaymentSecurity({encryptionKey:env.PAYMENT_ENCRYPTION_KEY_B64,tokenSecret:env.PAYMENT_TOKEN_SECRET_B64}),{delivered:query.delivered==='1',loadCatalog:options.loadCatalog,problemAccount:query.problemDelivery===undefined?undefined:{id:query.problemDelivery,reveal:query.reveal==='1'}})),true;}if(part==='events'&&req.method==='GET'){await supportEvents.open(req,res,async()=>{const s=await auth.api.getSession({headers:fromNodeHeaders(req.headers)});return (await privateStaff(pool,s?.user?.id,'events')).viewer;});return true;}if(req.method==='GET'&&!['summary','count','list','thread','config','orders','file','profile','balance','payments','linkcatalog'].includes(part)||req.method==='POST'&&!['send','read','claim','transfer','redirect-owner','close','notify-email','return-ai','config','upload','typing','view','problem-account-works'].includes(part))return json(res,405,{error:'Əməliyyata icazə yoxdur.'}),true;return supportReply(res,await privateStaff(pool,user?.id,part,req.method==='POST'?await body(req):{},query,{loadCatalog:options.loadCatalog,replyMail})),true;}
  if(action==='events'&&req.method==='GET'){await supportEvents.open(req,res,async()=>{const s=await auth.api.getSession({headers:fromNodeHeaders(req.headers)}),i=supportIdentity(s?.user?.id,req.headers.cookie);if(!i.userId&&!i.guestHash)throw Object.assign(Error('Dəstək sessiyası tələb olunur.'),{status:401});return (await pool.query('select id::text from mirpanel_community.support_threads where user_id=$1 or (user_id is null and guest_hash=$2)',[i.userId,i.guestHash])).rows.map(x=>x.id);});return true;}
  if(action.startsWith('push/')){const part=action.slice(5);if(req.method==='GET'&&!['config','check'].includes(part)||req.method==='POST'&&!['subscribe','disable','state'].includes(part))return json(res,405,{error:'Əməliyyata icazə yoxdur.'}),true;return json(res,200,await supportPush.handle(supportIdentity(user?.id,req.headers.cookie),part,req.method==='POST'?await body(req):{},query)),true;}
  if(action==='adopt'&&req.method==='POST'){if(user?.id)await adoptSupportGuest(pool,user.id,supportIdentity(null,req.headers.cookie).guestHash);return json(res,200,{ok:true,authenticated:!!user?.id}),true;}
  if(req.method==='GET'&&!['session','thread','file'].includes(action)||req.method==='POST'&&!['start','send','read','upload','product-request','ping','typing','resume-ai'].includes(action))return json(res,405,{error:'Əməliyyata icazə yoxdur.'}),true;
  let identity=supportIdentity(user?.id,req.headers.cookie);
  if(req.method==='POST'){
   const now=Date.now();for(const [k,v]of supportLimits)if(v.until<now)supportLimits.delete(k);
   const key=identity.userId||identity.guestHash||req.headers['cf-connecting-ip']||req.socket.remoteAddress;const limit=supportLimits.get(key)||{n:0,until:now+60000};
   if(supportLimits.size>5000||++limit.n>90){res.setHeader('Retry-After','60');throw Object.assign(Error('Bir qədər gözləyib yenidən yazın.'),{status:429});}supportLimits.set(key,limit);
   if(action==='start'&&!identity.userId&&!identity.guestHash){const guest=newSupportGuest();res.setHeader('Set-Cookie',guest.cookie);identity=guest.identity;}
  }
  const response=await privateCustomer(pool,identity,action,req.method==='POST'?await body(req):{},query,{loadCatalog:options.loadCatalog,readStock:supportStock,onPanelPush:options.onPanelPush});
  return supportReply(res,query.typedLinks==='1'?response:await legacySupportTranscript(response,options.loadCatalog)),true;
 }
 if(publicEnabled&&(route==='/satici'||route.startsWith('/api/community/seller/'))){
  if(route==='/satici'){if(req.method!=='GET')return json(res,405,{error:'Method not allowed.'}),true;res.setHeader('Referrer-Policy','no-referrer');html(res,sellerPage());return true;}
  const session=await auth.api.getSession({headers:fromNodeHeaders(req.headers)}),user=session?.user;
  if(user)await requireAllowed(pool,user.id);
  if(!user)throw Object.assign(Error('Sign in with your seller account.'),{status:401});
  const now=Date.now();for(const [key,value] of sellerRequests)if(value.until<=now)sellerRequests.delete(key);
  const key=user.id+':'+(req.method==='GET'?'read':'write'),limit=sellerRequests.get(key)||{n:0,until:now+60000};
  if(sellerRequests.size>5000||++limit.n>(req.method==='GET'?90:30)){res.setHeader('Retry-After','60');throw Object.assign(Error('Too many requests. Please wait a minute.'),{status:429});}sellerRequests.set(key,limit);
  const action=route.slice('/api/community/seller/'.length);
  if(req.method==='GET'&&action==='workspace-orders')return json(res,200,await runtime.sellers.workspace.orders(user,Object.fromEntries(u.searchParams))),true;
  if(req.method==='POST'&&['order-details','order-deliver','order-cancel','order-chat','stock-edit'].includes(action)){const input=await body(req);const fn={'order-details':'details','order-deliver':'deliver','order-cancel':'cancel','order-chat':'chat','stock-edit':'stockEdit'}[action];return json(res,200,await runtime.sellers.workspace[fn](user,input)),true;}
  if(req.method==='GET'&&action==='products')return json(res,200,await runtime.sellers.products(user)),true;
  if(req.method==='GET'&&action==='stock')return json(res,200,await runtime.sellers.stock(user,u.searchParams.get('productId'))),true;
  if(req.method==='GET'&&action==='product-orders')return json(res,200,await runtime.sellers.productOrders(user,u.searchParams.get('productId'))),true;
  if(req.method==='GET'&&action==='orders')return json(res,200,await runtime.sellers.list(user)),true;
  if(req.method==='GET'&&action==='details')return json(res,200,await runtime.sellers.details(user,u.searchParams.get('id'))),true;
  if(req.method==='POST'){const input=await body(req);if(action==='stock-add')return json(res,200,await runtime.sellers.addStock(user,input)),true;if(action==='decline')return json(res,200,await runtime.sellers.decline(user,input.token)),true;if(action==='inspect')return json(res,200,await runtime.sellers.inspect(user,input.token)),true;if(action==='accept')return json(res,200,await runtime.sellers.accept(user,input.token)),true;if(action==='action')return json(res,200,await runtime.sellers.perform(user,input)),true;}
  return json(res,404,{error:'Not found.'}),true;
 }
 if(publicEnabled)return await handlePublicCommunity({req,res,u,origin,runtime,json,html,body,catalog:options.loadCatalog,inventory:options.inventory,
  overview:async user=>accountOverview(pool,user.id,{catalog:options.loadCatalog,tiers:(await runtime.repo.config()).tiers,
   orders:createAccountOrders({security:createPaymentSecurity({encryptionKey:env.PAYMENT_ENCRYPTION_KEY_B64,tokenSecret:env.PAYMENT_TOKEN_SECRET_B64}),resolve:async()=>orderScope(pool,user)})})});
 if(route.startsWith('/api/auth/')){const allow=['/api/auth/sign-in/social','/api/auth/callback/google','/api/auth/get-session','/api/auth/sign-out'];if(!allow.includes(route)){json(res,403,{error:'Qeydiyyat tezliklə açılacaq.'});return true;}if(route==='/api/auth/sign-in/social'){const b=await body(req);if(b.provider!=='google'){json(res,403,{error:'Giriş bağlıdır.'});return true;}const orders=b.callbackURL===origin+'/sifarislerim';req.body={provider:'google',callbackURL:origin+(orders?'/sifarislerim':'/profil'),errorCallbackURL:origin+'/owner-login'+(orders?'?next=%2Fsifarislerim':'')};const {Readable}=await import('node:stream');const replacement=Readable.from([Buffer.from(JSON.stringify(req.body))]);replacement.socket=req.socket;replacement.httpVersionMajor=req.httpVersionMajor;replacement.method=req.method;replacement.url=req.url;replacement.headers={...req.headers,'content-length':String(Buffer.byteLength(JSON.stringify(req.body)))};await toNodeHandler(auth)(replacement,res);}else await toNodeHandler(auth)(req,res);return true;}
 const session=await auth.api.getSession({headers:fromNodeHeaders(req.headers)}),user=session?.user;if(!await isOwner(pool,user)){if(route==='/qrup'||route==='/profil')html(res,entry());else json(res,user?403:401,{error:'Giriş yalnız sahib hesabına açıqdır.'});return true;}
 if(route==='/qrup'||route==='/profil'){html(res,`<!doctype html><html lang="az" class="${route==='/qrup'?'community-chat-screen':''}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>MirPanel</title><link rel="stylesheet" href="/community-assets/community.css"><link rel="stylesheet" href="/community-assets/chat-layout.css?v=chat-compose-1"><link rel="stylesheet" href="/site-header.css?v=page-navigation-20261031"><body class="community-page">${fs.readFileSync(path.resolve(dir,'../../customer-header.html'),'utf8')}<main id="communityApp" class="community-shell"></main><script type="module" src="/community-assets/community.js?v=ms-1"></script><script src="/site-header.js?v=kl-1&support=chat-human-1" defer></script></body></html>`);return true;}
 if(route==='/api/community/profile-avatar'&&req.method==='POST'){const value=await body(req);await repo.ensure(user);await saveProfileSticker(pool,user,value);json(res,200,await repo.profile(user));return true;}
 if(route==='/api/community/profile-media'&&req.method==='POST'){let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>5242880)throw Object.assign(Error('Şəkil maksimum 5 MB ola bilər.'),{status:413});chunks.push(chunk);}await repo.ensure(user);await uploadProfileMedia(pool,user,u.searchParams.get('kind'),Buffer.concat(chunks));json(res,200,await repo.profile(user));return true;}
 if(route.startsWith('/api/community/media/')&&req.method==='GET'){const id=route.slice('/api/community/media/'.length);if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.webp$/.test(id)){json(res,404,{error:'Şəkil tapılmadı.'});return true;}const media=(await pool.query('select bytes from profile_media where id=$1 and user_id=$2',[id.slice(0,-5),user.id])).rows[0];if(!media){json(res,404,{error:'Şəkil tapılmadı.'});return true;}res.writeHead(200,{'Content-Type':'image/webp','Content-Length':media.bytes.length,'Cache-Control':'private,no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex,nofollow'});res.end(media.bytes);return true;}
 const b=req.method==='POST'?await body(req):null;
 if(route==='/api/community/state'&&req.method==='GET')json(res,200,{profile:await repo.profile(user),unread:0,tiers:(await repo.config()).tiers,googleEnabled:true});
 else if(route==='/api/community/messages'&&req.method==='GET')json(res,200,{...await repo.messages({before:u.searchParams.get('before'),after:u.searchParams.get('after')}),settings:await group.settings()});
 else if(route==='/api/community/messages'&&b)json(res,201,await repo.send(user,b.body,b.clientId));
 else if(route==='/api/community/read'&&b)json(res,200,{ok:true});
 else if(route==='/api/community/moderate'&&b)json(res,200,await group.act(user,b));
 else if(['/api/community/manage','/api/community/audit'].includes(route)&&req.method==='GET')json(res,200,await group.review(user,{kind:u.searchParams.get('kind')||'audit',page:u.searchParams.get('page')||1}));
 else if(route==='/api/community/profile'&&b){await repo.ensure(user);await saveProfile(pool,user,b);json(res,200,await repo.profile(user));}
 else if(route==='/api/community/profile-summary'&&req.method==='GET')json(res,200,await customerOrderSummary(pool,user.id));
 else json(res,404,{error:'Tapılmadı.'});return true;
 }catch(e){console.error('OWNER_COMMUNITY_REQUEST_FAILED',/^\/api\/(?:admin\/)?community\/(?:support|orders|profile|inbox)(?:\/[a-z-]{1,38})?$/.test(route)?route:'/community',Number.isInteger(e.status)?e.status:/^(?:[0-9A-Z]{5}|ECONNRESET|ETIMEDOUT|[A-Z_]{4,60})$/.test(e.code)?e.code:'INTERNAL_SERVER_ERROR');if(!res.headersSent)json(res,ownerErrorStatus(e),{error:Number.isInteger(e.status)?e.message:'Xidmət cavab vermədi. Yenidən cəhd edin.',...(e.status&&e.code==='SUPPORT_LOGIN_REQUIRED'?{code:e.code}:{})});else res.end();return true;}}
 };
}
