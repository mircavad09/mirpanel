import {accountOverview} from './account-overview.mjs';
import {readOrderRefundEvidence} from '../order-refund-view.mjs';
import {customerOrderConfirmedSql,customerOrderSummary} from '../customer-order-eligibility.mjs';
import {cancellationEvidence} from '../order-cancellation-info.mjs';
import {expenseReport} from './expense-report.mjs';
import {topupConfirmation} from '../topup-confirmation.mjs';
import {customerPrices} from './customer-pricing.mjs';
import {inventoryAvailability} from '../../inventory-availability.mjs';
import {productSeoSlug} from '../product-pages.mjs';
import {walletHistory} from './wallet.mjs';
import {Repository} from './repository.mjs';
import {accountPanel,paymentHistory} from './account-panel.mjs';
import {customerSubscriptions} from './subscriptions.mjs';
import {createAccountOrders,orderListOptions} from '../account-orders.mjs';
import {deliveryRecords,ownerCodes} from './order-delivery.mjs';
import {withLegacyHistory} from './netflix-room-legacy.mjs';
import {termsInfo,acceptsTerms} from '../cart-drafts.mjs';
import {renewalTerms,renewalAccountEmail} from './renewal-contract.mjs';
import {verifyRenewal} from './subscriptions.mjs';
import {validateDetails} from './public/checkout-fields.js';
import {checkoutConsentVersion} from './public/checkout-consent.js';
const fail=(status,message)=>Object.assign(Error(message),{status});

// Never creates a customer session. Even accidental writes in a reused reader
// fail at the database boundary; presence and authentication hooks are not run.
export async function readCustomerView(pool,userId,path,{catalog,security,store,input,purchaseMethods={},staff=false}){
 const c=await pool.connect();
 try{
  await c.query('begin isolation level repeatable read read only');
  await c.query("set local statement_timeout='10s'");
  const user=(await c.query('select id,name,email,"emailVerified" from "user" where id=$1',[userId])).rows[0];
  if(!user)throw fail(404,'Müştəri tapılmadı.');
  const u=new URL(path,'http://view.invalid'),p=u.pathname;
  if(staff&&!['/api/community/state','/api/community/account-overview','/api/community/profile-summary','/api/community/account-panel','/api/community/expenses','/api/community/payment-history','/api/payments/shop/wallet','/api/payments/shop/prices','/api/payments/shop/subscriptions','/api/payments/storefront','/api/payments/my-orders','/api/payments/my-orders/codes'].includes(p)&&!/^\/api\/community\/media\/[a-f0-9-]{36}\.webp$/.test(p))throw fail(403,'Bu məlumat dəstək önbaxışında bağlıdır.');
  const fields="to_jsonb(o)->>'payment_source' as payment_source,to_jsonb(o)->>'rejection_reason' as rejection_reason,to_jsonb(o)->>'rejected_at' as rejected_at,to_jsonb(o)->>'product_id' as product_id,to_jsonb(o)->>'plan_id' as plan_id,(to_jsonb(o)->>'duration_months')::integer as duration_months,to_jsonb(o)->>'service_expires_on' as service_expires_on,to_jsonb(o)->'plan_stop_snapshot' as plan_stop_snapshot,o.id,o.checkout_snapshot,o.order_code,o.product_title,o.plan_name,o.amount,o.currency,o.created_at,o.completed_at,o.status,to_jsonb(o)->'fulfillment_cancellation' as fulfillment_cancellation,(to_jsonb(o)->>'payment_confirmed')::boolean as payment_confirmed,(to_jsonb(o)->>'quantity')::integer as quantity,o.receipt_path,o.receipt_mime,o.receipt_deleted_at";
  const base=`select ${fields} from community_order_owners l join public.payment_orders o on o.id=l.order_id where l.user_id=$1 and coalesce(to_jsonb(o)->>'fulfillment_hold','')<>'renewal_scheduled'`;
  const scope={userId,catalog,cancellationEvidence:ids=>cancellationEvidence(c,ids),refundEvidence:ids=>readOrderRefundEvidence(c,userId,ids),
   page:async(before,id,limit=21)=>(await c.query((limit>21?base.replace('o.checkout_snapshot,',"o.checkout_snapshot#-'{orderConsent,policy}' as checkout_snapshot,"):base)+' and '+customerOrderConfirmedSql()+' and ($2::timestamptz is null or (o.created_at,o.id)<($2::timestamptz,$3::uuid)) order by o.created_at desc,o.id desc limit '+Math.trunc(limit),[userId,before,id])).rows,
   owned:async id=>(await c.query(base+' and o.id=$2::uuid',[userId,id])).rows[0]||null,
   byCode:async code=>(await c.query(base+' and o.order_code::text=$2',[userId,code])).rows[0]||null,
   deliveries:ids=>deliveryRecords(c,ids),codes:staff?async()=>[]:id=>ownerCodes(c,userId,id)};
  scope.deliveryDatabase=c;
  const orders=createAccountOrders({security,store,resolve:async()=>withLegacyHistory(c,userId,scope)});
  let result;
  if(input!==undefined){
   // All preview form operations share the customer field/term/ownership contracts,
   // inside a read-only transaction. No drafts or credentials are persisted.
   const data=await catalog();
   async function quote(x){
    const product=data.products.find(p=>p.id===x.productId&&p.active!==false),plan=product?.plans?.[x.planIndex];if(!plan||plan.active===false)throw fail(409,'Paket hazırda aktiv deyil.');
    let source;if(x.sourceId)source=await verifyRenewal(c,userId,x.sourceId,product.id,x.expiresOn,{existing:true});
    const standard=termsInfo(product,plan,x.planIndex),terms=source?renewalTerms(product,plan,standard):standard;
    const email=source&&product.id==='spotify'?await renewalAccountEmail(c,security,source,userId):null,values=email?{email}:{};
    const price=(await customerPrices(c,userId,data)).prices.find(p=>p.productId===product.id&&p.planIndex===x.planIndex)?.cents;if(!Number.isSafeInteger(price)||price<=0)throw fail(409,'Paketin qiyməti əlçatan deyil.');
    const stock=inventoryAvailability(product,(await store.inventorySnapshot()).find(s=>s.productId===product.id)),availability=stock.plans[x.planIndex];if(stock.salesDisabled||availability?.active!==true)throw fail(409,'Paket hazırda satışda deyil.');
    return {productId:product.id,planIndex:x.planIndex,title:product.title,planName:plan.label||plan.name||'Paket',image:product.image,unitCents:price,cents:price,quantity:1,...terms,values,accountCheck:false,available:source?null:availability.available,...(source?{source,renewalKind:'existing',renewalSourceId:source.id,renewalExpiresOn:source.expiresOn}:{}),preview:true};
   }
   const items=async()=>{if(!Array.isArray(input.items)||!input.items.length||input.items.length>40)throw fail(400,'Səbət boşdur və ya düzgün deyil.');const values=[];for(const x of input.items){if(!Number.isInteger(x.quantity)||x.quantity<1||x.quantity>100||x.sourceId&&x.quantity!==1)throw fail(400,'Miqdar düzgün deyil.');const q=await quote(x);if(!x.sourceId&&q.available!=null&&q.available<x.quantity)throw fail(409,q.title+' — stok kifayət etmir.');values.push({...q,quantity:x.quantity});}return values;};
   if(p==='/api/payments/shop/renewal'){
    if(input.action==='options'){const all=await customerSubscriptions(c,userId,catalog,()=>store.inventorySnapshot());const row=all.subscriptions.find(r=>r.id===input.sourceId);if(!row)throw fail(404,'Abunəlik tapılmadı.');result={...row,options:row.options.map(o=>({...o,instant:false}))};}
    else if(['existing-quote','cart-select'].includes(input.action))result=await quote(input);
    else throw fail(403,'Önbaxış yeniləmə müraciəti yaratmır.');
   }else if(p==='/api/payments/shop/quote'){const rows=await items();result={items:rows,totalCents:rows.reduce((s,x)=>s+x.unitCents*x.quantity,0),preview:true};}
   else if(p==='/api/payments/shop/draft'){const q=await quote({...input,sourceId:input.renewalId,expiresOn:input.renewalExpiresOn});if(!acceptsTerms(q,input.termsVersion))throw fail(409,'Paket şərtlərini yenidən təsdiqləyin.');validateDetails(q.fields,input.values);if(q.values.email&&String(input.values.email||'').trim().toLowerCase()!==q.values.email.trim().toLowerCase())throw fail(409,'Mövcud Spotify hesabının e-poçtunu təsdiqləyin.');result={draftId:input.id,lineId:input.id,termsVersion:q.termsVersion,preview:true};}
   else if(p==='/api/preview/confirm'){const rows=await items();for(const [i,q]of rows.entries()){if(!acceptsTerms(q,input.items[i].termsVersion))throw fail(409,'Paket şərtlərini yenidən təsdiqləyin.');validateDetails(q.fields,input.items[i].values);if(q.values.email&&String(input.items[i].values.email||'').trim().toLowerCase()!==q.values.email.trim().toLowerCase())throw fail(409,'Mövcud Spotify hesabının e-poçtunu təsdiqləyin.');}
    if(input.method!=='wallet'&&purchaseMethods[input.method]!==true)throw fail(409,'Ödəniş üsulu aktiv deyil.');
    const total=rows.reduce((s,x)=>s+x.unitCents*x.quantity,0);if(total!==input.expectedTotalCents||input.consentAccepted!==true||input.checkoutConsentVersion!==checkoutConsentVersion)throw fail(409,'Cari məbləği və şərtləri təsdiqləyin.');
    if(input.method==='wallet'&&Number((await c.query('select cents from wallet_accounts where user_id=$1',[userId])).rows[0]?.cents||0)<total)throw fail(409,'Balans kifayət etmir.');
    result={preview:true,realOrderCreated:false,realPaymentCreated:false,message:'Önbaxış tamamlandı. Real sifariş və ödəniş yaradılmadı.'};
   }else throw fail(403,'Önbaxış real əməliyyat yarada bilməz.');
  }
  else if(p==='/api/payments/epoint/status')result={purchaseMethods,preview:true};
  else if(p==='/api/community/state'){
   const profile=await new Repository(c).profile(user,{readOnly:true});
   // Staff saw none of the new private text before and still do not.
   if(staff)delete profile.about;
   result={profile,unread:0,readOnly:true};
  }
  else if(p==='/api/community/account-overview')result=await accountOverview(c,userId,{orders,catalog,staff,tiers:(await new Repository(c).config()).tiers});
  else if(p==='/api/community/profile-summary'){
   result=await customerOrderSummary(c,userId);
  }else if(p==='/api/community/expenses')result=await expenseReport(c,userId,catalog);
  else if(p==='/api/community/account-panel')result=await accountPanel(c,userId,catalog);
  else if(p==='/api/payments/shop/wallet'){
   const history=await walletHistory(c,userId,{page:u.searchParams.get('page')||'1'});
   result={...history,items:history.items.map(({cents,reason,created_at})=>({cents,...(staff?{}:{reason}),created_at}))};
  }
  else if(p==='/api/community/payment-history'){
   result=await paymentHistory(c,userId,u.searchParams,{readOnly:true});
   if(staff)result={...result,items:result.items.map(({id,number,kind,method,title,cents,status,submitted_at,operation_at,purpose})=>({id,number,kind,method,title,cents,status,submitted_at,operation_at,purpose}))};
  }
  else if(p==='/api/payments/shop/prices')result=await customerPrices(c,userId,await catalog());
  else if(p==='/api/payments/shop/subscriptions')result=await customerSubscriptions(c,userId,catalog,()=>store.inventorySnapshot());
  else if(p==='/api/payments/storefront'){
   const [data,stock]=await Promise.all([catalog(),store.inventorySnapshot()]);
   const inventory=new Map(stock.map(row=>[row.productId,row]));
   result={products:data.products.filter(p=>p.active!==false).map(p=>{
    const availability=inventoryAvailability(p,inventory.get(p.id));
    return {id:p.id,title:p.title,image:p.image,description:p.desc,slug:productSeoSlug(p),category:p.category,currency:p.currency||'₼',
     plans:(p.plans||[]).flatMap((plan,index)=>plan.active===false?[]:[{index,label:plan.label||plan.name||'Paket',price:plan.price,
      regularPrice:plan.regularPrice,...availability.plans[index]}])};
   })};
  }
  else if(staff&&p==='/api/payments/my-orders'){
   const view=await orders.list(null,u.searchParams.get('cursor'),u.searchParams.get('order'),orderListOptions(u.searchParams));
   result={accountId:userId,orders:view.orders.map(o=>({id:o.id,orderCode:o.orderCode,product:o.product,plan:o.plan,amount:o.amount,currency:o.currency,
    createdAt:o.createdAt,status:o.status,quantity:o.quantity,image:o.image,items:o.items.map(i=>({title:i.title,planName:i.planName,quantity:i.quantity,deliveredQuantity:i.deliveredQuantity})),deliveries:[],receiptAvailable:false})),nextCursor:view.nextCursor,...(view.counts?{counts:view.counts}:{}),...(view.filter?{filter:view.filter}:{})};
  }
  else if(staff&&p==='/api/payments/my-orders/codes')result={accountId:userId,codes:[],closed:true};
  else if(staff&&(p.startsWith('/api/payments/my-orders')||p==='/api/payments/shop/topup/receipt'))throw fail(403,'Məxfi təhvil və ödəniş sənədləri dəstək önbaxışında bağlıdır.');
  else if(p==='/api/payments/my-orders')result=await orders.list(null,u.searchParams.get('cursor'),u.searchParams.get('order'),orderListOptions(u.searchParams));
  else if(/^\/api\/payments\/my-orders\/[a-f0-9-]{36}\/inputs$/.test(p))throw fail(403,'Sifarişdə təqdim edilmiş məlumatı yalnız sifariş sahibi görə bilər.');
  else if(p==='/api/payments/my-orders/codes')result=await orders.codes(null);
  else if(/^\/api\/payments\/my-orders\/codes\/[a-f0-9-]{36}$/.test(p))result=await orders.codes(null,p.split('/').at(-1));
  else if(/^\/api\/payments\/my-orders\/[a-f0-9-]{36}\/guide(?:\/\d+)?$/.test(p)){
   const parts=p.split('/'),guide=parts.indexOf('guide');
   result=await orders.guide(null,parts[guide-1],parts[guide+1]??u.searchParams.get('line'));
  }
  else if(/^\/api\/payments\/my-orders\/[a-f0-9-]{36}\/receipt$/.test(p))result=await orders.receipt(null,p.split('/').at(-2));
  else if(p==='/api/payments/shop/topup/receipt'){
   const row=(await c.query('select receipt,receipt_deleted_at from wallet_topups where id=$1::uuid and user_id=$2 and status<>\'draft\'',[u.searchParams.get('id'),userId])).rows[0];
   if(!row)result=await topupConfirmation(c,u.searchParams.get('id'),{userId,readOnly:true});
   else {if(!row.receipt?.path||row.receipt_deleted_at)throw fail(404,'Qəbz tapılmadı.');
   result={url:await store.signedReceipt(row.receipt.path,60,'owner-view',u.searchParams.get('id')),mime:row.receipt.mimeType};}
  }else if(/^\/api\/community\/media\/[a-f0-9-]{36}\.webp$/.test(p)){
   const media=(await c.query('select bytes from profile_media where id=$1::uuid and user_id=$2',[p.split('/').at(-1).slice(0,-5),userId])).rows[0];
   if(!media)throw fail(404,'Şəkil tapılmadı.');result={media:media.bytes};
  }else throw fail(403,'Bu rejim yalnız müştəri hesabına baxış üçündür.');
  await c.query('commit');return result;
 }catch(e){await c.query('rollback');if(input!==undefined&&!e.status&&!e.code)e.status=400;throw e;}finally{c.release();}
}
