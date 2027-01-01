// Central role policy for team accounts. Default deny: a team session reaches an admin API only
// when (role, method, path[, body]) matches a rule below. Owner (existing admin) is never routed here.
const ID='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const ORDER=new RegExp(`^/api/admin/payment-orders/(${ID})(?:/(details|delivered-accounts|delivery|delivery-recheck|receipt|contacted|status-share|share-image|approve|reject|completed-refund))?$`,'i');
// Team order list: only the pending (paid, waiting for delivery) queue. No reports, archive, summaries or other tabs.
function pendingListOnly(query={}){
 if(['reportOnly','summaryOnly'].some(k=>query[k]==='true'))return false;
 if(['month','archive','scope','financeScope','period','dateFrom','dateTo'].some(k=>query[k]&&!(k==='period'&&query[k]==='all')))return false;
 return (query.tab||'pending')==='pending';
}
// Seller stock writes: only the plain "add ready accounts to a plan" shape of saveReadyStock.
const SELLER_STOCK_KEYS=new Set(['productId','index','planSignature','requestId','messages','accounts','autoWallet']);
// staff topup actions: view, receipt, decide. 'topups' (finance report) is not included.
const STAFF_SHOP_ACTIONS=['list','receipt','approve','reject','topup-count'];

// Admin shell views (cms-admin.js ids) per role. Adding a view here + its route rules puts it in the menu.
export const VIEWS={
 staff:[['communityUsers','İstifadəçilər'],['liveSupport','Canlı dəstək'],['paymentOrders','Sifarişlər'],['communityShop','Balans müraciətləri'],['readyStock','Hazır hesab stoku']],
 seller:[['paymentOrders','Sifarişlər'],['readyStock','Hazır hesab stoku'],['sellerFinance','Maya dəyəri və qazanc']]
};
export const NETFLIX_REGISTRY_PATH='/api/team/netflix-registry';
export const teamViewsFor=member=>[...(VIEWS[member.role]||[]),
 ...(teamRule(member.role,'GET',NETFLIX_REGISTRY_PATH,{},member.products).allow?[['netflixAccounts','Netflix hesabları']]:[])];

// Client copy of the route rules (methods, pathname regex). The admin shell skips calls outside
// this list instead of letting them fail; the server rules below stay the authority.
const S='^/api/admin/community/support/';
export const CLIENT_ROUTES={
 staff:[
  ['GET','^/api/session$'],['POST','^/api/session/activity$'],
  ['GET','^/api/admin/users(/[^/]+)?$'],['GET','^/api/admin/community/users(/[^/]+)?$'],['GET','^/api/admin/community/(user-controls|user-statistics|wallet)$'],['GET','^/api/admin/community/users/[^/]+/orders/'+ID+'$'],
  ['POST','^/api/admin/community/(user-controls|reset-user-password|moderate)$'],
  ['GET',S+'(avatar|events|summary|count|list|thread|config|orders|order|file|profile|balance|payments|linkcatalog)$'],['POST',S+'(send|read|claim|transfer|redirect-owner|close|notify-email|typing|view|upload|assist|problem-account-works)$'],
  ['GET','^/api/admin/payment-orders$'],['GET','^/api/admin/payment-orders/'+ID+'(/(details|delivered-accounts|receipt|status-share|share-image|delivery|delivery-recheck|completed-refund))?$'],['POST','^/api/admin/payment-orders/'+ID+'/(contacted|delivery|delivery-recheck|completed-refund)$'],
  ['GET','^/api/admin/community/shop$'],['POST','^/api/admin/community/shop$'],
  ['GET','^/api/admin/payment-ready-stock$'],['POST','^/api/admin/payment-ready-stock$'],['POST','^/api/admin/payment-ready-stock/(netflix-extend|problem|review|search)$']
 ],
 seller:[
  ['GET','^/api/session$'],['POST','^/api/session/activity$'],
  ['GET','^/api/admin/payment-orders$'],['GET','^/api/admin/payment-orders/'+ID+'(/(details|delivered-accounts|delivery|delivery-recheck))?$'],['POST','^/api/admin/payment-orders/'+ID+'/(delivery|delivery-recheck)$'],
  ['GET','^/api/admin/payment-ready-stock$'],['POST','^/api/admin/payment-ready-stock(/(problem|review|search))?$']
 ]
};

// Returns {allow:false,status,reason} or {allow:true,kind,audit?,order?,productBody?,filter?}
export function teamRule(role,method,path,query,products){
 const get=method==='GET',post=method==='POST';
 if(path===NETFLIX_REGISTRY_PATH)return get&&(role==='owner'||role==='staff'||role==='seller'&&products?.includes('netflix'))?{allow:true,kind:'netflix.registry.read'}:deny();
 // Shell bootstrap: this team session's csrf token, idle touch.
 if((role==='staff'||role==='seller')&&((get&&path==='/api/session')||(post&&path==='/api/session/activity')))return {allow:true,kind:'session'};
 if(role==='staff'){
  if(get&&(path==='/api/admin/users'||/^\/api\/admin\/users\/[^/]+$/.test(path)))return {allow:true,kind:'users.read'};
  // Admin shell users view reads the community directory directly.
  if(get&&(path==='/api/admin/community/users'||/^\/api\/admin\/community\/users\/[^/]+$/.test(path)))return {allow:true,kind:'users.read'};
  if(get&&['/api/admin/community/user-controls','/api/admin/community/user-statistics','/api/admin/community/wallet'].includes(path))return {allow:true,kind:'users.read'};
  if(get&&new RegExp(`^/api/admin/community/users/[^/]+/orders/${ID}$`,'i').test(path))return {allow:true,kind:'users.read'};
  if(post&&path==='/api/admin/community/user-controls')return {allow:true,kind:'users.controls',audit:'user.controls'};
  if(post&&path==='/api/admin/community/moderate')return {allow:true,kind:'users.moderate',shopActions:['ban','unban','mute','unmute'],audit:'user.moderate'};
  if(post&&path==='/api/admin/community/reset-user-password')return {allow:true,kind:'users.reset',audit:'user.password-reset'};
  if(post&&path==='/api/admin/community/support/problem-account-works')return {allow:true,kind:'support'};
  const sup=path.match(/^\/api\/admin\/community\/support\/([a-z-]+)$/)?.[1];
  // Same action lists as the existing support handler.
  if(sup&&get&&['avatar','events','summary','count','list','thread','config','orders','order','file','profile','balance','payments','linkcatalog'].includes(sup))return {allow:true,kind:'support'};
  // Bot answers (POST config) stay owner-only: not in this list.
  if(sup&&post&&['send','read','claim','transfer','redirect-owner','close','notify-email','typing','view','upload','assist'].includes(sup))return {allow:true,kind:'support',audit:['send','close','transfer','claim','redirect-owner','notify-email'].includes(sup)?'support.'+sup:null};
  if(get&&path==='/api/admin/payment-orders'){if(!pendingListOnly(query))return deny('Komanda yalnız gözləyən sifarişləri görür.');return {allow:true,kind:'orders.read',filter:'orders'};}
  const o=path.match(ORDER);
  if(o?.[2]==='completed-refund'&&(get||post))return {allow:true,kind:'orders.completed-refund'};
  if(o){const action=o[2]||'';if(get&&action==='delivered-accounts')return {allow:true,kind:'orders.delivered-accounts'};if(get&&['','details','receipt','status-share','share-image'].includes(action))return {allow:true,kind:'orders.read',filter:action?null:'orderOne'};if(post&&action==='contacted')return {allow:true,kind:'orders.status',audit:'order.contacted',target:o[1]};if(get&&['delivery','delivery-recheck'].includes(action))return {allow:true,kind:'orders.delivery',filter:'delivery'};if(post&&['delivery','delivery-recheck'].includes(action))return {allow:true,kind:'orders.delivery',audit:'order.delivery',target:o[1]};}
  // The balance requests list is the topup report; staff get it without fee / net / totals.
  if(get&&path==='/api/admin/community/shop'){const only=query?.only||'';if(only==='topups')return {allow:true,kind:'topups.read',filter:'topupFinance'};return ['', 'topup-count','topup-drafts'].includes(only)?{allow:true,kind:'topups.read'}:deny();}
  if(post&&path==='/api/admin/community/shop')return {allow:true,kind:'topups',shopActions:STAFF_SHOP_ACTIONS,audit:'topup'};
  // Ready-account stock: read only (no POST), response passes the staff whitelist (no cost / profit / purchase price).
  if(get&&path==='/api/admin/payment-ready-stock')return {allow:true,kind:'stock.read',filter:'staffStock'};
  if(post&&path==='/api/admin/payment-ready-stock/search')return {allow:true,kind:'stock.history-search'};
  if(post&&path==='/api/admin/payment-ready-stock/review')return {allow:true,kind:'stock.review'};
  if(post&&path==='/api/admin/payment-ready-stock/problem')return {allow:true,kind:'stock.problem'};
  if(post&&path==='/api/admin/payment-ready-stock/netflix-extend')return {allow:true,kind:'stock.extend',audit:'stock.netflix-extend'};
  // Owner decision: staff may save ready-account stock (add / edit accounts, delivery setting). Same keys as the
  // seller save; money fields (price, cost, profit, sales limit ...) are removed on the server before the save runs.
  if(post&&path==='/api/admin/payment-ready-stock')return {allow:true,kind:'stock.write',staffStockBody:true,audit:'stock.add'};
  return deny();
 }
 if(role==='seller'){
  if(get&&path==='/api/admin/payment-orders'){if(!pendingListOnly(query))return deny('Komanda yalnız gözləyən sifarişləri görür.');return {allow:true,kind:'orders.read',filter:'orders'};}
  const o=path.match(ORDER);
  if(o){const action=o[2]||'';if(get&&action==='delivered-accounts')return {allow:true,kind:'orders.delivered-accounts'};if(get&&['','details'].includes(action))return {allow:true,kind:'orders.read',order:o[1],filter:action?'mask':'orderOne'};if((get||post)&&['delivery','delivery-recheck'].includes(action))return {allow:true,kind:'orders.delivery',order:o[1],filter:get?'delivery':'mask',audit:post?'order.delivery':null,target:o[1]};return deny();}
  if(get&&path==='/api/admin/payment-ready-stock')return {allow:true,kind:'stock.read',filter:'stock'};
  if(post&&path==='/api/admin/payment-ready-stock/search')return {allow:true,kind:'stock.history-search'};
  if(post&&path==='/api/admin/payment-ready-stock/review')return {allow:true,kind:'stock.review'};
  if(post&&path==='/api/admin/payment-ready-stock/problem')return {allow:true,kind:'stock.problem'};
  if(post&&path==='/api/admin/payment-ready-stock')return {allow:true,kind:'stock.write',productBody:true,audit:'stock.add'};
  return deny();
 }
 return deny();
}
function deny(reason='Bu bölmə sizin rolunuz üçün bağlıdır.'){return {allow:false,status:403,reason};}

// Body checks run after the body is buffered.
export function teamBodyRule(rule,body,products){
 if(rule.shopActions&&!rule.shopActions.includes(body?.action))return deny('Bu əməliyyat işçiyə bağlıdır.');
 if(rule.staffStockBody){
  if(!body||typeof body!=='object'||Array.isArray(body))return deny();
  if(Object.keys(body).some(k=>!SELLER_STOCK_KEYS.has(k)))return deny('Bu stok əməliyyatı yalnız sahibə açıqdır.');
  stripMoneyInPlace(body);
 }
 if(rule.productBody){
  if(!body||typeof body!=='object'||Array.isArray(body))return deny();
  if(body.productId==='netflix'&&Array.isArray(body.netflixRoomCards)&&products.includes('netflix')&&
     Object.keys(body).every(k=>['productId','index','planSignature','netflixRoomCards'].includes(k)))return {allow:true};
  if(Object.keys(body).some(k=>!SELLER_STOCK_KEYS.has(k)))return deny('Bu stok əməliyyatı yalnız sahibə açıqdır.');
  if(typeof body.productId!=='string'||!products.includes(body.productId))return deny('Bu məhsul sizə təyin edilməyib.');
 }
 return {allow:true};
}

// Seller may only touch orders whose every line belongs to an assigned product.
// Cart orders carry product_id '__cart__'; the real products are the snapshot lines.
const realProduct=id=>typeof id==='string'&&id&&!id.startsWith('__');
export function orderProducts(order){
 const ids=new Set();if(realProduct(order?.product_id))ids.add(order.product_id);
 for(const x of order?.checkout_snapshot?.items||[])if(x?.productId)ids.add(x.productId);
 return [...ids];
}
export const orderAllowed=(order,products)=>{const ids=orderProducts(order);return ids.length>0&&ids.every(id=>products.includes(id));};

export function maskEmail(v){const [u,d]=String(v).split('@');return d?`${u.slice(0,1)}***@${d}`:'***';}
export function maskPhone(v){const s=String(v).replace(/\D/g,'');return s.length<4?'***':`***${s.slice(-2)}`;}
const EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONTACT_KEY=/^(customer)?(email|e-?mail|phone|whatsapp|contact|telefon|customerPhone|customerEmail)$/i;
// Recursively mask customer contacts; delivery field lines (fieldLines) stay readable for delivery.
export function maskContacts(value,key=''){
 // Delivery inputs the customer typed for this order stay readable: they are needed to deliver.
 if(key==='fieldLines'||key==='customerAccount')return value;
 if(Array.isArray(value))return value.map(v=>maskContacts(v));
 if(value&&typeof value==='object'){const out={};for(const [k,v] of Object.entries(value))out[k]=maskContacts(v,k);return out;}
 if(typeof value==='string'){if(CONTACT_KEY.test(key))return EMAIL.test(value)?maskEmail(value):maskPhone(value);if(EMAIL.test(value)&&/mail|customer|user|buyer/i.test(key))return maskEmail(value);}
 return value;
}
// Staff topup list: drop finance (fees, net, report totals); keep request, amount, status, receipt.
const FINANCE_KEY=/fee|gross|profit|tariff|commission|^net$|^net_|_net_|_net$|netCents|NetCents|refund_cents|refundCents/i;
export function filterTopupFinance(data){
 const strip=v=>Array.isArray(v)?v.map(strip):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).filter(([k])=>!FINANCE_KEY.test(k)).map(([k,x])=>[k,strip(x)])):v;
 const out=strip(data);delete out.report;return out;
}
// Audit action names shown to the owner (Komanda -> Jurnal). Unknown ids fall back to the raw id.
export const AUDIT_LABELS={
 'team.login_unlocked':'Giriş cəhdi bloku açıldı',
 'team.account_login_locked':'Hesab üzrə giriş limiti doldu',
 'stock.netflix-extend':'Netflix hesabını +1 ay uzatdı',
 'topup.approve':'Çek təsdiqlədi','topup.reject':'Çeki rədd etdi',
 'balance.credit':'Balans artırdı','balance.debit':'Balans azaltdı',
 'user.ban':'İstifadəçini blokladı','user.unban':'Bloku açdı','user.mute':'Səsini bağladı','user.unmute':'Səsini açdı',
 'user.controls':'İstifadəçi ayarlarını dəyişdi','user.password-reset':'İstifadəçi şifrəsini sıfırladı',
 'order.delivery':'Sifarişi təhvil verdi','order.delivery-recheck':'Təhvili yenidən yoxladı','order.contacted':'Müştəri ilə əlaqə qeyd etdi','order.approve':'Sifarişi təsdiqlədi','order.reject':'Sifarişi rədd etdi',
 'stock.add':'Stok əlavə etdi',
 'order.problem':'Problem bildirdi','order.customer-update':'Müştəri məlumatı yenilədi','order.info-resolved':'Məlumat sorğusunu bağladı','reset-link.create':'Şifrə sıfırlama linki əlavə etdi','reset-link.update':'Şifrə sıfırlama linkini dəyişdi','reset-link.delete':'Şifrə sıfırlama linkini sildi','hours.update':'Dəstək iş saatını dəyişdi',
 'template.create':'Hazır mesaj əlavə etdi','template.update':'Hazır mesajı dəyişdi','template.delete':'Hazır mesajı sildi',
 'question.create':'Sürətli sual əlavə etdi','question.update':'Sürətli sualı dəyişdi','question.delete':'Sürətli sualı sildi',
 'support.redirect-owner':'Söhbəti adminə yönləndirdi','support.order-view':'Dəstəkdə sifarişə baxdı',
 'support.send':'Dəstəkdə cavab yazdı','support.notify-email':'Müştəriyə e-poçtla xəbər verdi','support.close':'Söhbəti bağladı','support.transfer':'Söhbəti ötürdü','support.claim':'Söhbəti götürdü',
 'team.create':'Komanda hesabı yaratdı','team.password':'Komanda şifrəsini dəyişdi','team.gmail':'Gmail dəyişdi','team.products':'Məhsul təyinatını dəyişdi','team.delete':'Komanda hesabını sildi',
 'team.block':'Komanda hesabını blokladı','team.unblock':'Komanda hesabının blokunu açdı','team.locked':'Hesab 15 dəqiqəlik kilidləndi',
 'login':'Daxil oldu','logout':'Çıxış etdi','login.failed':'Uğursuz giriş'
};
// Seller stock view: only assigned products, nothing else from the owner view.
export function filterStock(data,products,sellerId){
 const allowed=new Set(products||[]);
 const {products:catalog,accounts,netflixRooms,soldHistory}=filterStaffStock(data);
 const mine=new Set((data?.accounts||[]).filter(r=>sellerId&&['team-seller:'+sellerId,'seller:'+sellerId].includes(r.stockActor)).map(r=>r.id));
 return {
  products:catalog.filter(p=>allowed.has(p.id)).map(p=>maskContacts(p)),
  soldHistory:soldHistory.filter(row=>allowed.has(row.productId)).map(({customer,memberNumber,pendingDeliveryId,destination,chain,oldAccount,customerId,...row})=>({...row,email:row.email?maskEmail(row.email):'',destination:destination?'•••':null})),
  accounts:accounts.filter(row=>allowed.has(row.productId)).map(({customer,...row})=>({...maskContacts(row),canBulkDelete:mine.has(row.id)})),
  ...(allowed.has('netflix')?{netflixRooms:netflixRooms?.map(({id,name,accountEmail,createdAt,planName,deliveryId,legacyAssignmentId,sellable,status,replacement,orderCode,assignedAt})=>({
   id,name,accountEmail:accountEmail?maskEmail(accountEmail):'',createdAt,planName,deliveryId:!!deliveryId,legacyAssignmentId:!!legacyAssignmentId,sellable,status,replacement,orderCode,assignedAt
  }))??null}:{})
 };
}
// Drop array entries that name a product outside the seller's list.
export function filterProducts(value,products){
 if(Array.isArray(value))return value.filter(v=>!(v&&typeof v==='object'&&typeof v.productId==='string'&&!products.includes(v.productId))).map(v=>filterProducts(v,products));
 if(value&&typeof value==='object'){const out={};for(const [k,v] of Object.entries(value))out[k]=filterProducts(v,products);return out;}
 return value;
}
// Allowlist of order fields a team session receives (staff and seller). Anything not named here is dropped:
// cost, fee/commission, profit/net, gross, refund amounts, report fields, statistics, archives.
const PICK=spec=>v=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(spec).filter(([k])=>k in v).map(([k,f])=>[k,f===true?v[k]:f(v[k])])):undefined;
const LIST=f=>v=>Array.isArray(v)?v.map(f):undefined;
const ANY=true;
const ORDER_SPEC={
 id:ANY,orderCode:ANY,waitingSince:ANY,rawStatus:ANY,historySection:ANY,status:ANY,reservationStatus:ANY,customerStatus:ANY,
 productId:ANY,productTitle:ANY,planId:ANY,planName:ANY,quantity:ANY,durationMonths:ANY,
 amount:ANY,currency:ANY,paymentSource:ANY,paymentConfirmed:ANY,paymentMethodLabel:ANY,
 createdAt:ANY,paymentConfirmedAtBaku:ANY,completedAt:ANY,expiresOn:ANY,expiryNotificationOn:ANY,contactedAt:ANY,
 customerName:ANY,customerNumber:ANY,customerEmail:ANY,customerPhone:ANY,userId:ANY,
 receiptAvailable:ANY,deliveryPending:ANY,remainingDelivery:ANY,fieldLines:ANY,renewalQueueReason:ANY,renewalSourceDate:ANY,
 deliveryAccess:PICK({reason:ANY,allowed:ANY}),
 items:LIST(PICK({productId:ANY,title:ANY,planName:ANY,quantity:ANY,unitCents:ANY,renewalKind:ANY})),
 artwork:LIST(PICK({productId:ANY,title:ANY,planName:ANY,quantity:ANY,image:ANY})),
 expiry:PICK({due:ANY,code:ANY,label:ANY}),
 renewal:PICK({title:ANY,line:ANY,completed:ANY,historicalDelivery:ANY,due:ANY,needsReview:ANY}),
 renewals:LIST(PICK({title:ANY,line:ANY,completed:ANY,historicalDelivery:ANY,due:ANY,needsReview:ANY})),
 externalPayment:PICK({providerStatus:ANY,hold:ANY}),
 cancellation:PICK({mode:ANY,full:ANY,lines:LIST(PICK({index:ANY,quantity:ANY}))}),
 workforce:PICK({state:ANY,ownerRole:ANY,acceptedAt:ANY,deliveredAt:ANY,employeeName:ANY,paymentVerifiedAt:ANY})
};
export const pickOrder=PICK(ORDER_SPEC);
// Seller cards: drop payment method, electronic payment and payment confirmation (owner and staff keep them).
// paymentConfirmed stays as a plain flag: the client needs it to enable "Təhvil et"; an on-hold electronic
// payment turns it off, so a held order still cannot be delivered.
const SELLER_DROP=['customerName','customerEmail','paymentSource','paymentMethodLabel','paymentConfirmedAtBaku','externalPayment','receiptAvailable','amount','currency','unitCents','totalCents','paidCents','profit','cost'];
export function sellerOrder(o){if(!o||typeof o!=='object')return o;const out={...o};if(out.externalPayment?.hold){out.paymentConfirmed=false;out.deliveryHold=true;}return sellerStrip(out);}
const PAYMENT_TEXT=/epoint|birbank|elektron ödəniş|ödəniş təsdiq|mirpanel-də ödəniş/i;
// Deep strip for detail responses: payment keys and payment-confirmation lines.
export function sellerStrip(value,key=''){
 if(Array.isArray(value))return value.filter(v=>!(typeof v==='string'&&PAYMENT_TEXT.test(v))&&!(v&&typeof v==='object'&&typeof v.label==='string'&&(PAYMENT_TEXT.test(v.label+' '+(v.value||''))||/qiymət|məbləğ|mənfəət|qazanc|maya/i.test(v.label)))).map(v=>sellerStrip(v));
 if(value&&typeof value==='object'){const out={};for(const [k,v] of Object.entries(value)){if(SELLER_DROP.includes(k)||k!=='paymentConfirmed'&&/^payment(Method|Source|Provider|Label|Confirmed|Verified)/i.test(k)||k==='paymentVerifiedAt')continue;out[k]=k==='customer'&&v&&typeof v==='object'?sellerStrip(Object.fromEntries(Object.entries(v).filter(([field])=>!['name','email'].includes(field)))):sellerStrip(v,k);}return out;}
 return value;
}
const LIST_SPEC={
 liveWindow:ANY,pagination:ANY,selection:ANY,permissions:PICK({fields:ANY,manage:ANY}),
 appliedFilters:PICK({tab:ANY,search:ANY,exactSearch:ANY,productId:ANY,durationMonths:ANY,methodId:ANY,sort:ANY,page:ANY,pageSize:ANY}),
 filters:PICK({products:ANY,durations:ANY,methods:ANY})
};
const PENDING_COUNTS=['pending','delivery','waiting','pendingTotal'];
// Delivery preview: what the Təhvil dialog needs, no cost policy.
// customerAccount: the e-mail / password the customer entered at checkout, needed to fill the Təhvil dialog (as for the owner).
export const pickDelivery=PICK({status:ANY,lines:LIST(PICK({index:ANY,title:ANY,plan:ANY,deliveryAllowed:ANY,mode:ANY,supplier:ANY,serviceAllowed:ANY,remaining:ANY,message:ANY,customerAccount:PICK({email:ANY,password:ANY})}))});
// products: seller's product ids, or null for staff (no product filter).
export function filterOrders(data,products,{staff=false}={}){
 const own=o=>{if(!products)return true;const ids=new Set([o.productId,...(o.items||[]).map(x=>x?.productId),...(o.artwork||[]).map(x=>x?.productId)].filter(realProduct));return ids.size>0&&[...ids].every(id=>products.includes(id));};
 const out=PICK(LIST_SPEC)(data||{})||{};
 // Only the pending queue: paid and waiting for delivery, or payment still under review (ID search reaches history).
 const pending=o=>o.deliveryPending===true||o.historySection==='pending';
 out.orders=(data?.orders||[]).filter(o=>o&&typeof o==='object'&&own(o)&&(pending(o)||staff&&data.appliedFilters?.exactSearch===true)).map(pickOrder).map(o=>products?sellerOrder(o):o);
 // The client needs these keys: empty statistics renders no report; only pending-queue counts are kept.
 out.statistics={};
 if(data?.counts)out.counts=Object.fromEntries(Object.keys(data.counts).map(k=>[k,PENDING_COUNTS.includes(k)&&!products?data.counts[k]:null]));
 if(products&&out.filters?.products)out.filters.products=out.filters.products.filter(p=>products.includes(p.id));
 return products?maskContacts(out):out;
}
// Staff stock view (read only): whitelist of fields per level. Cost (maya), profit (qazanc), purchase price
// (alış qiyməti) and anything else not named here never leave the server.
const STAFF_STOCK_PLAN=PICK({index:ANY,title:ANY,signature:ANY,sales:ANY,tracked:ANY,active:ANY,ready:ANY,readyManaged:ANY,waiting:ANY,autoWallet:ANY,allowWaiting:ANY});
const STAFF_STOCK_PRODUCT=PICK({id:ANY,title:ANY,message:ANY,image:ANY,readyTotal:ANY,unmatchedReady:ANY,scope:ANY,version:ANY,plans:LIST(STAFF_STOCK_PLAN)});
const STAFF_STOCK_ACCOUNT=PICK({id:ANY,productId:ANY,planKey:ANY,planSignature:ANY,productName:ANY,planName:ANY,planIndex:ANY,createdAt:ANY,orderCode:ANY,deliveryId:ANY,email:ANY,structured:ANY,status:ANY,revision:ANY,
 customer:PICK({name:ANY,id:ANY,assignedAt:ANY}),paidUntil:ANY,assigned:ANY,reserved:ANY,reviewRequired:ANY,reviewNote:ANY,packageAvailable:ANY,replacement:PICK({at:ANY,orders:ANY})});
const STOCK_MONEY_KEY=/cost|maya|profit|qazanc|purchase|alis|alış|margin|price|cents|amount|fee|supplier/i;
const dropMoney=v=>Array.isArray(v)?v.map(dropMoney):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).filter(([k])=>!STOCK_MONEY_KEY.test(k)).map(([k,x])=>[k,dropMoney(x)])):v;
// In place: the team gate replays the cleaned body to the existing save handler.
const STAFF_STOCK_LIMIT_KEY=/limit/i;
function stripMoneyInPlace(v){
 if(Array.isArray(v)){for(const x of v)stripMoneyInPlace(x);return v;}
 if(v&&typeof v==='object')for(const k of Object.keys(v)){if(STOCK_MONEY_KEY.test(k)||STAFF_STOCK_LIMIT_KEY.test(k))delete v[k];else stripMoneyInPlace(v[k]);}
 return v;
}
const STOCK_HISTORY=PICK({kind:ANY,id:ANY,saleKey:ANY,productId:ANY,email:ANY,room:ANY,orderCode:ANY,plan:ANY,soldAt:ANY,
 replacementEventId:ANY,active:ANY,customer:ANY,memberNumber:ANY,problemPending:ANY,pendingDeliveryId:ANY,destination:ANY,type:ANY,shared:PICK({occupied:ANY,limit:ANY}),replacement:PICK({at:ANY,orders:ANY})});
export function filterStaffStock(data){
 const out={products:(data?.products||[]).map(STAFF_STOCK_PRODUCT).filter(Boolean),accounts:(data?.accounts||[]).map(STAFF_STOCK_ACCOUNT).filter(Boolean),soldHistory:(data?.soldHistory||[]).map(STOCK_HISTORY).filter(Boolean)};
 // Netflix room structures have no fixed schema here: same money-key drop, never passed raw.
 for(const k of ['netflixRooms','netflixSheetQueue','netflixSheetManual'])if(k in (data||{}))out[k]=data[k]==null?null:dropMoney(data[k]);
 return out;
}
