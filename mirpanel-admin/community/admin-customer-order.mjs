import {epointDisplay} from '../epoint-identifiers.mjs';
import {latestProblemDelivery,previousReplacementEmail} from './problem-stock.mjs';
import {activeDeliveryRecords} from './completed-refund-units.mjs';
import {adminOrderFields} from '../admin-order-fields.mjs';
import {deliveryContent} from './voucher-content.mjs';
import {orderPlayer} from '../order-player.mjs';
import {deliveryLines,deliveryRecords,customerStatus,paid} from './order-delivery.mjs';
import {avatarSource} from './public/avatar-stickers.js';
import {legacyOrders,withLegacyHistory} from './netflix-room-legacy.mjs';
import {readyAssignments} from './ready-stock-management.mjs';
import {publicOrderCode} from './support-customer-orders.mjs';
import {roomCredentialData,projectRoomCredentials} from './netflix-room-password.mjs';
import {safeCalendarDate} from '../payment-order-lifecycle.mjs';
import {orderPresentation} from '../../order-card-presentation.mjs';
import {customerOrderConfirmed} from '../customer-order-eligibility.mjs';
import {orderSubscriptionExpired} from './subscription-expiry.mjs';
import {orderWarrantyEnd} from '../order-warranty.mjs';
import {supportExpiryDetails,supportCurrentTerms} from './support-order-facts.mjs';
const fail=(status,message)=>Object.assign(Error(message),{status});
const uuid=id=>typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id);
export const statusLabels={completed:'Tamamlandı',preparing:'Təhvil gözlənilir',reviewing:'Ödəniş yoxlanılır',cancelled:'Ləğv edildi',canceled:'Ləğv edildi',rejected:'Rədd edildi',expired:'Vaxtı bitdi',new_receipt_requested:'Yeni çek gözlənilir',pending:'Ödəniş gözlənilir',approved:'Ödəniş təsdiqləndi'};
export function historicalLines(o){
 const s=o.checkout_snapshot||{};
 return s.cartVersion===2&&Array.isArray(s.items)?s.items.map((x,index)=>({index,product:x.title||null,image:x.image||null,package:x.planName||null,quantity:x.quantity??null,unitCents:x.unitCents??null})):
 [{index:0,product:s.productName||o.product_title||null,image:s.image||null,package:s.planName||o.plan_name||null,quantity:o.quantity??s.quantity??null,unitCents:s.unitPrice!=null?Math.round(Number(s.unitPrice)*100):o.quantity&&o.amount!=null?Math.round(Number(o.amount)*100/Number(o.quantity)):null}];
}
export function adminOrderSummary(o,records=[]){
 const items=historicalLines(o),cancel=o.fulfillment_cancellation;
 const removed=(cancel?.lines||[]).reduce((sum,line)=>sum+line.quantity,0);
 const active=items.reduce((sum,item)=>sum+Number(item.quantity||0),0)-removed;
 const expiresOn=safeCalendarDate(o.saved_expiry??o.service_expires_on);
 const status=paid(o)&&!o.payment_confirmed&&!records.length&&o.completed_at?'completed':customerStatus(o,records);
 return {id:o.id,order_code:String(o.order_code),product_title:o.product_title,plan_name:o.plan_name,amount:o.amount==null?null:Number(o.amount),currency:o.currency,created_at:o.created_at,
  ...(o.legacy?{legacy:true}:{}),...(items.length===1&&expiresOn?{expiresOn}:{}),
 status,statusLabel:cancel&&!cancel.full&&removed?active+' aktiv · '+removed+' ləğv edildi':statusLabels[status]||'Vəziyyət qeydə alınmayıb',items,
 quantity:items.every(x=>Number.isFinite(Number(x.quantity))&&x.quantity!=null)?items.reduce((n,x)=>n+Number(x.quantity),0):null};
}
export function supportOrderSummary(o,records=[]){
 const summary=adminOrderSummary(o,records),cancellation=o.fulfillment_cancellation;
 const items=summary.items.map((line,i)=>({...line,delivered:records.filter(d=>d.line_index===i).reduce((n,d)=>n+Number(d.quantity),0)}));
 const oldManual=summary.status==='preparing'&&customerOrderConfirmed(o)&&!cancellation
  &&o.product_id!=='netflix'&&!o.checkout_snapshot?.deliveryCredentialRecovery&&!o.checkout_snapshot?.epointPayment?.fulfillmentHold
  &&!o.checkout_snapshot?.items?.some(x=>x.productId==='netflix'||x.readyStock||x.roomStock||x.deliveryType==='ready_account')
  &&(o.status==='completed'||o.status==='approved'&&!o.payment_confirmed&&!o.checkout_snapshot?.epointPayment&&!records.length&&!!o.completed_at);
 const presentation=orderPresentation({status:oldManual?'completed':summary.status,cancellation,
  paymentConfirmed:customerOrderConfirmed(o),subscriptionEnded:orderSubscriptionExpired(o,summary.status==='completed'),
  fulfillmentHold:o.checkout_snapshot?.epointPayment?.fulfillmentHold===true,deliveries:records.map(d=>({line:d.line_index,quantity:d.quantity}))},items);
 return {...summary,items,presentation,epointEvidence:epointDisplay(o)};
}
export async function supportReplacementHistory(c,security,userId,orderId){
 if(!(await c.query("select to_regclass('mirpanel_community.problem_stock_deliveries') present")).rows[0]?.present)return [];
 const team=(await c.query("select to_regclass('mirpanel_community.team_accounts') present")).rows[0]?.present;
 const {rows}=await c.query(`select r.id,r.delivery_id,r.actor,r.cipher,r.created_at,
  coalesce(${team?"to_jsonb(t)->>'display_name',to_jsonb(t)->>'login',":''}
   nullif(trim(concat_ws(' ',p.first_name,p.last_name)),''),u.name) actor_name
  from mirpanel_community.problem_stock_deliveries r
  left join mirpanel_community."user" u on u.id=split_part(r.actor,':',2)
  left join mirpanel_community.community_profiles p on p.user_id=u.id
  ${team?"left join mirpanel_community.team_accounts t on t.id::text=split_part(r.actor,':',2)":''}
  where r.user_id=$1 and r.order_id=$2 order by r.created_at desc,r.id desc`,[userId,orderId]);
 return rows.map(r=>{
  let data;try{data=JSON.parse(security.decryptSecret(r.cipher));}catch{return null;}
  if(data.id!==r.id||data.orderId!==orderId||data.userId!==userId||data.deliveryId!==r.delivery_id)return null;
  // Retired passwords and PINs are not read permissions of the support view.
  return {at:r.created_at,deliveryId:r.delivery_id,actor:r.actor_name||(/^owner:/.test(r.actor)?'Admin':'Əməkdaş'),
   reason:data.reason,previousEmail:previousReplacementEmail(data),newEmail:data.credentials?.email||null,durationChanged:false};
 }).filter(Boolean);
}
const fieldsForDelivery=[['email','E-poçt',false],['password','Şifrə',true],['roomName','Otaq adı',false],['roomCode','Otaq kodu (PIN)',true]];
const stockFields=(value,limited=false)=>fieldsForDelivery.filter(([key])=>(!limited||['email','password'].includes(key))&&typeof value[key]==='string'&&value[key]).map(([key,label,sensitive])=>({label,sensitive,value:value[key]}));
// An account bound from the stock: its own saved login, never a payment order.
async function adminAssignedOrder(c,security,userId,orderId){
 const [o]=await readyAssignments(c,userId,{ids:[orderId]});
 if(!o)return null;
 const saved=(await c.query('select message_cipher,unit_id from mirpanel_community.ready_stock_management where assignment_id=$1 and user_id=$2',[orderId,userId])).rows[0];
 let fields=[],message=null,unavailable=true;
 try{const value=JSON.parse(security.decryptSecret(saved.message_cipher));if(value.id===orderId){fields=stockFields(value);message=typeof value.message==='string'?value.message:null;unavailable=false;}}catch{}
 const customer=(await c.query(`select u.name,n.member_number::text as "memberNumber" from mirpanel_community."user" u
  left join mirpanel_community.community_member_numbers n on n.user_id=u.id where u.id=$1`,[userId])).rows[0];
 const summary=adminOrderSummary(o,[{id:o.id,order_id:o.id,line_index:0,quantity:1}]);
 return {...summary,order_code:null,adminAssigned:true,customer,items:summary.items.map(x=>({...x,delivered:1})),
  payment:{confirmed:false,status:'Admin bağlayıb · yeni ödəniş yoxdur'},dates:{created:o.created_at},customerFields:[],
  deliveries:[{id:o.id,line:0,quantity:1,at:o.created_at,message,fields,...(unavailable?{unavailable:true}:{})}],cancellation:null,refundedCents:null};
}
async function adminLegacyOrder(c,security,userId,orderId){
 const [o]=await legacyOrders(c,userId,{ids:[orderId]});
 if(!o)return adminAssignedOrder(c,security,userId,orderId);
 const [r]=await withLegacyHistory(c,userId,{codes:async()=>[]}).codes(orderId);
 const customer=(await c.query(`select u.name,n.member_number::text as "memberNumber" from mirpanel_community."user" u
  left join mirpanel_community.community_member_numbers n on n.user_id=u.id where u.id=$1`,[userId])).rows[0];
 const records=[{id:o.id,order_id:o.id,line_index:0,quantity:1}];
 const summary=adminOrderSummary(o,records);
 let deliveries=[];
 if(r){
  const value=JSON.parse(security.decryptSecret(r.message_cipher));
  if(value.id!==r.id||value.order!==o.id||value.line!==0)throw Error('DELIVERY_REFERENCE_MISMATCH');
  const live=projectRoomCredentials(security,{room_access_ended:r.room_access_ended,room_current_cipher:r.account_cipher,
   room_group_id:r.group_id,room_pin_cipher:r.pin_cipher,room_id:r.room_id,room_name:r.room_name},value);
  deliveries=[{id:r.id,line:0,quantity:1,message:live.message,fields:stockFields(live)}];
 }
 return {...summary,order_code:publicOrderCode(o.order_code),adminAssigned:true,customer,items:summary.items.map(x=>({...x,delivered:1})),
  payment:{confirmed:false,status:'Əvvəlki satış · yeni ödəniş yoxdur'},dates:{created:o.created_at},
  customerFields:[],deliveries,cancellation:null,refundedCents:null};
}
// Ordinary fulfillment snapshots remain immutable; only project the current
// room credentials where the existing owner and active assignment agree.
export async function adminCustomerOrder(pool,security,userId,orderId,{client=null,limitedCredentials=false,supportView=false}={}){
 if(typeof userId!=='string'||!userId||userId.length>128||!uuid(orderId))throw fail(400,'Müştəri və sifariş düzgün seçilməyib.');
 const c=client||await pool.connect();
 try{
  if(!client)await c.query('begin isolation level repeatable read read only');
  const o=(await c.query(`select o.*,to_jsonb(o)->>'service_expires_on' saved_expiry,coalesce(nullif(trim(concat_ws(' ',p.first_name,p.last_name)),''),nullif(p.display_name,''),nullif(trim(ct.name),''),nullif(trim(o.customer_name),''),u.name) as order_customer_name,case when p.blocked=false then p.avatar_path end as customer_avatar_path,n.member_number::text as member_number
   from public.payment_orders o join mirpanel_community.community_order_owners l on l.order_id=o.id
   join mirpanel_community."user" u on u.id=l.user_id left join mirpanel_community.community_member_numbers n on n.user_id=u.id
   left join mirpanel_community.community_profiles p on p.user_id=u.id
   left join mirpanel_community.customer_order_contacts ct on ct.order_id=o.id
   where l.user_id=$1 and o.id=$2`,[userId,orderId])).rows[0];
  if(!o){
   const legacy=!limitedCredentials&&await adminLegacyOrder(c,security,userId,orderId);
   if(!legacy)throw fail(404,'Bu müştəriyə aid sifariş tapılmadı.');
   if(!client)await c.query('commit');
   return legacy;
  }
  // Keep uploaded avatars behind the same authorized order read; the public
  // customer-media URL intentionally cannot expose another customer's photo.
  let avatarUrl=o.customer_avatar_path?.startsWith('sticker:')?avatarSource({avatar_path:o.customer_avatar_path}):null;
  if(o.customer_avatar_path&&!avatarUrl){const image=(await c.query("select bytes from mirpanel_community.profile_media where user_id=$1 and id::text||'.webp'=$2 and kind='avatar'",[userId,o.customer_avatar_path])).rows[0];if(image?.bytes)avatarUrl='data:image/webp;base64,'+image.bytes.toString('base64');}
  const records=await deliveryRecords(c,[o.id]);
  const summary=supportView?supportOrderSummary(o,records):adminOrderSummary(o,records),snap=o.checkout_snapshot||{};
  if(limitedCredentials&&!paid(o))throw fail(403,'Bu sifarişin təhvil məlumatına baxış icazəniz yoxdur.');
  const customerFields=limitedCredentials?[]:adminOrderFields(o,{products:[]},security);
  const snapshots=snap.cartVersion===2&&Array.isArray(snap.items)?snap.items:[snap];
  for(const [index,line] of (limitedCredentials?[]:snapshots).entries()){
   const player=orderPlayer(security,line,line.productId||o.product_id);
   if(player?.verified)customerFields[index]?.fields.push({label:'Təsdiqlənmiş oyunçu adı',value:player.name,sensitive:false});
  }
  const deliveries=[];
  const saved=(await c.query('select id,order_id,line_index,quantity,delivered_at,message_cipher from mirpanel_community.customer_order_deliveries where order_id=$1 order by delivered_at,id',[o.id])).rows;
  for(const row of activeDeliveryRecords(deliveryLines(o),saved,o.fulfillment_cancellation)){
   let value;try{value=JSON.parse(security.decryptSecret(row.message_cipher));if(value.id!==row.id||value.order!==o.id||value.line!==row.line_index)throw Error();}catch{deliveries.push({id:row.id,line:row.line_index,quantity:row.quantity,at:row.delivered_at,unavailable:true});continue;}
   const voucher=!limitedCredentials?await deliveryContent(c,security,row,value):null;
   if(!limitedCredentials&&deliveryLines(o)[row.line_index]?.productId==='netflix')
    value=projectRoomCredentials(security,await roomCredentialData(c,row.id,userId),value);
   const replacement=!limitedCredentials?await latestProblemDelivery(c,security,row.id,o.id,userId):null;
   if(replacement)Object.assign(value,replacement.credentials,typeof replacement.message==='string'?{message:replacement.message}:{});
   deliveries.push({id:row.id,line:row.line_index,quantity:row.quantity,at:row.delivered_at,message:!limitedCredentials?(voucher?.codes?.length?voucher.instructions:typeof value.message==='string'?value.message:null):null,
    fields:voucher?.codes?.length?voucher.codes.map(code=>({label:'Kod',sensitive:false,value:code})):stockFields(value,limitedCredentials)});
  }
  const refund=(await c.query('select cents::text from mirpanel_community.community_refunds where order_id=$1',[o.id])).rows[0];
  const cancellation=o.fulfillment_cancellation;
  let confirmedAt=o.approved_at||null;
  if(o.payment_source==='wallet'&&snap.cartGroupId){confirmedAt=(await c.query("select created_at from mirpanel_community.wallet_ledger where request_id::text=$1 and kind='purchase_debit' and user_id=$2",[snap.cartGroupId,userId])).rows[0]?.created_at||null;}
  const lastDelivery=records.at(-1)?.delivered_at||null;
  const completionEvents=[lastDelivery,cancellation?.at].filter(v=>Number.isFinite(Date.parse(v)));
  const completedAt=completionEvents.length?completionEvents.sort((a,b)=>Date.parse(b)-Date.parse(a))[0]:o.completed_at||null;
  const result={...summary,customer:{name:o.order_customer_name,memberNumber:o.member_number,avatarUrl},
   epointEvidence:epointDisplay(o),
   payment:{method:o.payment_source==='wallet'?'MirPanel balansı':o.method_name_snapshot||null,last4:limitedCredentials||o.payment_source==='wallet'?null:o.method_last4_snapshot||null,confirmed:paid(o)||o.payment_confirmed===true,status:o.payment_confirmed||paid(o)?'Ödəniş təsdiqlənib':o.status==='rejected'?'Ödəniş rədd edilib':'Ödəniş təsdiqlənməyib'},
   dates:{created:o.created_at,confirmed:confirmedAt,delivered:lastDelivery,completed:summary.status==='completed'?completedAt:null,cancelled:cancellation?.at||o.rejected_at||null},
   items:summary.items.map((x,index)=>({...x,delivered:activeDeliveryRecords(deliveryLines(o),records,cancellation).filter(d=>d.line_index===index).reduce((n,d)=>n+d.quantity,0),cancelled:cancellation?.lines?.find(l=>l.index===index)?.quantity??null})),
   customerFields,customerFieldsRestricted:limitedCredentials,deliveries,cancellation:cancellation||o.rejection_reason?{reason:cancellation?.reason||o.rejection_reason,lines:cancellation?.lines?.map(x=>({index:x.index,quantity:x.quantity})),requestedCents:cancellation?.refundCents??null,refundStatus:cancellation?.refundStatus||null}:null,
   refundedCents:refund?Number(refund.cents):0};
  if(supportView){
   const {terms}=await supportCurrentTerms(c,userId);
   const expiries=supportExpiryDetails(o,terms);
   result.items=result.items.map((item,i)=>{
    const saved=snapshots[i]||{},last=records.filter(r=>r.line_index===i).at(-1)?.delivered_at;
    return {...item,warrantyUntil:last?orderWarrantyEnd({...saved,label:item.package},last):null,
     ...(expiries[i]!==undefined?{supportExpiresOn:expiries[i]}:{})};
   });
  }
  if(!limitedCredentials)result.replacements=await supportReplacementHistory(c,security,userId,orderId);
  if(!client)await c.query('commit');return result;
 }catch(e){if(!client)await c.query('rollback');throw e;}finally{if(!client)c.release();}
}
