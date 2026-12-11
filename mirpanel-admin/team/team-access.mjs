// Central role policy for team accounts. Default deny: a team session reaches an admin API only
// when (role, method, path[, body]) matches a rule below. Owner (existing admin) is never routed here.
const ID='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const ORDER=new RegExp(`^/api/admin/payment-orders/(${ID})(?:/(details|delivery|delivery-recheck|receipt|contacted|approve|reject))?$`,'i');
// Seller stock writes: only the plain "add ready accounts to a plan" shape of saveReadyStock.
const SELLER_STOCK_KEYS=new Set(['productId','index','planSignature','requestId','messages','accounts','autoWallet']);
// staff topup actions: view, receipt, decide. 'topups' (finance report) is not included.
const STAFF_SHOP_ACTIONS=['list','receipt','approve','reject','topup-count'];

export const VIEWS={
 staff:[['users','İstifadəçilər'],['support','Canlı dəstək'],['orders','Sifarişlər'],['topups','Balans müraciətləri']],
 seller:[['orders','Sifarişlər'],['stock','Hazır hesab stoku']]
};

// Returns {allow:false,status,reason} or {allow:true,kind,audit?,order?,productBody?,filter?}
export function teamRule(role,method,path,query){
 const get=method==='GET',post=method==='POST';
 if(role==='staff'){
  if(get&&(path==='/api/admin/users'||/^\/api\/admin\/users\/[^/]+$/.test(path)))return {allow:true,kind:'users.read'};
  if(get&&['/api/admin/community/user-controls','/api/admin/community/user-statistics','/api/admin/community/wallet'].includes(path))return {allow:true,kind:'users.read'};
  if(get&&new RegExp(`^/api/admin/community/users/[^/]+/orders/${ID}$`,'i').test(path))return {allow:true,kind:'users.read'};
  if(post&&path==='/api/admin/community/user-controls')return {allow:true,kind:'users.controls',audit:'user.controls'};
  if(post&&path==='/api/admin/community/moderate')return {allow:true,kind:'users.moderate',shopActions:['ban','unban','mute','unmute'],audit:'user.moderate'};
  if(post&&path==='/api/admin/community/reset-user-password')return {allow:true,kind:'users.reset',audit:'user.password-reset'};
  if(post&&path==='/api/admin/community/wallet/credit')return {allow:true,kind:'wallet',audit:'balance.credit'};
  if(post&&path==='/api/admin/community/wallet/debit')return {allow:true,kind:'wallet',audit:'balance.debit'};
  const sup=path.match(/^\/api\/admin\/community\/support\/([a-z]+)$/)?.[1];
  // Same action lists as the existing support handler.
  if(sup&&get&&['avatar','events','summary','count','list','thread','config','orders','file'].includes(sup))return {allow:true,kind:'support'};
  if(sup&&post&&['send','read','claim','transfer','close','config','upload'].includes(sup))return {allow:true,kind:'support',audit:['send','close','transfer','claim'].includes(sup)?'support.'+sup:null};
  if(get&&path==='/api/admin/payment-orders'){if(query?.reportOnly==='true')return deny('Maliyyə hesabatı işçiyə bağlıdır.');return {allow:true,kind:'orders.read'};}
  const o=path.match(ORDER);
  if(o){const action=o[2]||'';if(get&&['','details','receipt'].includes(action))return {allow:true,kind:'orders.read'};if(post&&['contacted','approve','reject'].includes(action))return {allow:true,kind:'orders.status',audit:'order.'+action,target:o[1]};if(post&&['delivery','delivery-recheck'].includes(action))return {allow:true,kind:'orders.delivery',audit:'order.delivery',target:o[1]};}
  if(get&&path==='/api/admin/community/shop'){const only=query?.only||'';return ['', 'topup-count','topup-drafts'].includes(only)?{allow:true,kind:'topups.read'}:deny();}
  if(post&&path==='/api/admin/community/shop')return {allow:true,kind:'topups',shopActions:STAFF_SHOP_ACTIONS,audit:'topup'};
  return deny();
 }
 if(role==='seller'){
  if(get&&path==='/api/admin/payment-orders'){if(query?.reportOnly==='true')return deny();return {allow:true,kind:'orders.read',filter:'orders'};}
  const o=path.match(ORDER);
  if(o){const action=o[2]||'';if(get&&['','details'].includes(action))return {allow:true,kind:'orders.read',order:o[1],filter:'mask'};if((get||post)&&['delivery','delivery-recheck'].includes(action))return {allow:true,kind:'orders.delivery',order:o[1],filter:'mask',audit:post?'order.delivery':null,target:o[1]};return deny();}
  if(get&&path==='/api/admin/payment-ready-stock')return {allow:true,kind:'stock.read',filter:'stock'};
  if(post&&path==='/api/admin/payment-ready-stock')return {allow:true,kind:'stock.write',productBody:true,audit:'stock.add'};
  return deny();
 }
 return deny();
}
function deny(reason='Bu bölmə sizin rolunuz üçün bağlıdır.'){return {allow:false,status:403,reason};}

// Body checks run after the body is buffered.
export function teamBodyRule(rule,body,products){
 if(rule.shopActions&&!rule.shopActions.includes(body?.action))return deny('Bu əməliyyat işçiyə bağlıdır.');
 if(rule.productBody){
  if(!body||typeof body!=='object'||Array.isArray(body))return deny();
  if(Object.keys(body).some(k=>!SELLER_STOCK_KEYS.has(k)))return deny('Bu stok əməliyyatı yalnız sahibə açıqdır.');
  if(typeof body.productId!=='string'||!products.includes(body.productId))return deny('Bu məhsul sizə təyin edilməyib.');
 }
 return {allow:true};
}

// Seller may only touch orders whose every line belongs to an assigned product.
export function orderProducts(order){
 const ids=new Set();if(order?.product_id)ids.add(order.product_id);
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
 if(key==='fieldLines')return value;
 if(Array.isArray(value))return value.map(v=>maskContacts(v));
 if(value&&typeof value==='object'){const out={};for(const [k,v] of Object.entries(value))out[k]=maskContacts(v,k);return out;}
 if(typeof value==='string'){if(CONTACT_KEY.test(key))return EMAIL.test(value)?maskEmail(value):maskPhone(value);if(EMAIL.test(value)&&/mail|customer|user|buyer/i.test(key))return maskEmail(value);}
 return value;
}
// Seller stock view: only assigned products, nothing else from the owner view.
export function filterStock(data,products){return {products:(data?.products||[]).filter(p=>products.includes(p?.id)).map(p=>maskContacts(p))};}
// Drop array entries that name a product outside the seller's list.
export function filterProducts(value,products){
 if(Array.isArray(value))return value.filter(v=>!(v&&typeof v==='object'&&typeof v.productId==='string'&&!products.includes(v.productId))).map(v=>filterProducts(v,products));
 if(value&&typeof value==='object'){const out={};for(const [k,v] of Object.entries(value))out[k]=filterProducts(v,products);return out;}
 return value;
}
export function filterOrders(data,products){
 const orders=(data?.orders||[]).filter(o=>{const ids=new Set([o.productId,...(o.items||[]).map(x=>x?.productId),...(o.artwork||[]).map(x=>x?.productId)].filter(Boolean));return ids.size>0&&[...ids].every(id=>products.includes(id));});
 const out=maskContacts({...data,orders});
 delete out.statistics;delete out.missingCosts;delete out.costReview;
 if(out.filters?.products)out.filters.products=out.filters.products.filter(p=>products.includes(p.id));
 return out;
}
