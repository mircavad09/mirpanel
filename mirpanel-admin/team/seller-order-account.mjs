import {adminOrderFields} from '../admin-order-fields.mjs';
import {spotifyDeliveryPrefill} from '../community/spotify-delivery-prefill.mjs';
import {readProductMessages} from '../community/ready-stock-product-messages.mjs';

const email=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const maskedSellerAccount=()=>({email:'••••',password:'••••'});
export const ownSellerDelivery=(actor,account)=>actor==='team-seller:'+account||actor==='seller:'+account;
export function deliveredSellerAccount(record,security){
 try{
  const value=JSON.parse(security.decryptSecret(record.message_cipher));
  return {email:email.test(value.email??'')?value.email:null,password:typeof value.password==='string'?value.password:null};
 }catch{return {email:null,password:null};}
}
// A completed password correction is allowed only on the same delivered
// credential unit, never on a stock room, mixed cart or cancelled order.
export async function sellerCorrectionDelivery(q,order,account,security){
 if(!account||!security||order.fulfillment_cancellation||['cancelled','canceled','rejected','refunded','returned','expired','failed'].includes(order.status)||
  order.checkout_snapshot?.cartVersion===2&&order.checkout_snapshot.items?.length!==1)return null;
 if(!(await q.query("select to_regclass('mirpanel_community.customer_order_deliveries') present")).rows[0]?.present)return null;
 const rows=(await q.query(`select id,line_index,quantity,actor,message_cipher,delivered_at,to_jsonb(d)->>'replacement_at' replaced_at
  from mirpanel_community.customer_order_deliveries d where order_id=$1 order by delivered_at desc,id desc limit 2`,[order.id])).rows;
 if(rows.length!==1||rows[0].quantity!==1||Number(order.quantity??1)!==1||!ownSellerDelivery(rows[0].actor,account))return null;
 const d=rows[0],saved=deliveredSellerAccount(d,security);
 let payload;try{payload=JSON.parse(security.decryptSecret(d.message_cipher));}catch{return null;}
 return saved.email&&saved.password&&!payload.roomName&&!payload.roomCode&&!payload.codes?d:null;
}
export async function correctionRequestSeller(q,orderId){
 return (await q.query(`select case when actor_role='seller' then actor_id end actor_id from mirpanel_community.team_audit_log
  where target=$1 and action='order.problem' order by created_at desc,id desc limit 1`,[orderId])).rows[0]?.actor_id;
}
export async function sellerAssignedElsewhere(q,orderId,account,line=null,{ignoreReporter=false,productId=null}={}){
 const {rows:[rels]}=await q.query(`select to_regclass('mirpanel_community.seller_tasks') tasks,
  to_regclass('mirpanel_community.seller_sales') sales,to_regclass('mirpanel_community.customer_order_deliveries') deliveries`);
 if(rels.tasks&&(await q.query(`select 1 from mirpanel_community.seller_tasks where order_id=$1
  and ($3::int is null or line_index=$3) and seller_id<>$2 and state in ('claimed','needs_review','completed') limit 1`,[orderId,account,line])).rowCount)return true;
 if(rels.sales&&(await q.query(`select 1 from mirpanel_community.seller_sales where target_id=$1 and account_id<>$2 and source='order' and status='active' and ($3::text is null or product_id=$3) limit 1`,[orderId,account,productId])).rowCount)return true;
 if(rels.deliveries&&(await q.query(`select 1 from mirpanel_community.customer_order_deliveries where order_id=$1
  and ($3::int is null or line_index=$3) and actor not in ('team-seller:'||$2,'seller:'||$2) limit 1`,[orderId,account,line])).rowCount)return true;
 if(ignoreReporter)return false;
 const reporter=await correctionRequestSeller(q,orderId);
 return !!reporter&&reporter!==account;
}
export async function replaceSellerDelivery(q,security,order,delivery,request,input,account){
 const payload=JSON.parse(security.decryptSecret(delivery.message_cipher));
 const update=JSON.parse(security.decryptSecret(request.update_cipher));
 const emailValue=input.email??update.email??payload.email,password=input.password??update.password??payload.password;
 const productId=sellerOrderSnapshot(order,delivery.line_index)?.productId||order.product_id;
 if(productId==='spotify'&&typeof password==='string'&&!password.trim())throw Object.assign(Error('Spotify üçün şifrə lazımdır'),{status:400});
 if(typeof emailValue!=='string'||emailValue.length>254||!email.test(emailValue)||typeof password!=='string'||!password.trim()&&!(password===''&&productId!=='netflix')||password.length>512||/[\r\n\0]/.test(password))
  throw Object.assign(Error('E-poçt və ya şifrə düzgün deyil.'),{status:400});
 const actor='team-seller:'+account;
 const fields=Object.fromEntries(Object.entries({email:emailValue,password}).filter(([k,v])=>v!==payload[k]).map(([k])=>[k,{previous:payload[k]}]));
 const audit={actor,fields,...(payload.credentialAudit?{prior:payload.credentialAudit}:{})};
 const cipher=security.encryptSecret(JSON.stringify({...payload,email:emailValue,password,credentialAudit:audit,correctionRequestId:input.requestId}));
 await q.query(`update mirpanel_community.customer_order_deliveries set message_cipher=$2,replacement_at=clock_timestamp() where id=$1`,[delivery.id,cipher]);
 await q.query(`update mirpanel_community.order_info_requests set status='resolved',updated_at=clock_timestamp() where id=$1`,[request.id]);
 await q.query(`insert into mirpanel_community.customer_order_mail(event_key,order_id,delivery_id) values($1,$2,$3) on conflict do nothing`,['seller-correction:'+input.requestId,order.id,delivery.id]);
 return {status:'completed'};
}
export const closedSellerOrder=o=>!!(o?.completed_at||o?.completedAt||o?.fulfillment_cancellation||o?.cancellation?.full||
 [o?.status,o?.customerStatus,o?.rawStatus].some(s=>['completed','cancelled','canceled','refunded','returned','rejected','expired','failed'].includes(s)));
export const sellerDeliveryText=(message,netflixStock=false)=>message||(netflixStock?'Netflix giriş məlumatlarınız hazırdır.':'Təhvil məlumatları sifarişə əlavə edildi.');
export async function sellerDeliveryMessage(db,security,productId){
 return sellerDeliveryText((await readProductMessages(db,security,[productId])).get(productId));
}
export function sellerOrderSnapshot(o,index){const s=o.checkout_snapshot;return s?.cartVersion===2?s.items?.[index]:index===0?s:null;}
export function sellerAccountFields(o,line,index,catalog,security,updated){
 const snapshot=sellerOrderSnapshot(o,index);
 if(!security||snapshot?.readyStock||snapshot?.roomStock||snapshot?.netflixPurchase||snapshot?.deliveryType==='ready_account'||snapshot?.accountType==='ready_account')return {email:null,password:null};
 if(!updated?.productLineId&&o.checkout_snapshot?.cartVersion===2&&o.checkout_snapshot.items?.length!==1)updated=null;
 if(updated?.productLineId&&(updated.productLineId!==o.id+':'+index+':0'||Number(o.checkout_snapshot?.items?.[index]?.quantity??o.quantity??1)!==1))updated=null;
 if(!snapshot?.detailsCipher)return {email:email.test(updated?.email??'')?updated.email:null,password:typeof updated?.password==='string'?updated.password:null};
 let fields;
 try{fields=adminOrderFields({...o,checkout_snapshot:{...snapshot,cartVersion:0}},catalog,security,undefined,{definitions:true})[0]?.fields??[];}
 catch{throw Object.assign(Error('Sifarişin hesab məlumatları açıla bilmədi.'),{status:503});}
 const key=s=>String(s).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replaceAll('ə','e').replaceAll('ı','i');
 const known=spotifyDeliveryPrefill(o,line,index,security);
 const accountField=x=>!x.privateConfirmation&&![x.label,x.key].some(v=>/profile|profil|contact|elaqe|login|giris|confirm|tekrar|repeat/i.test(key(v||'')));
 const originalEmail=known?.email||fields.find(x=>accountField(x)&&(x.type==='email'||/gmail|mail|poct/i.test(key(x.label)))&&email.test(x.value))?.value||null;
 const originalPassword=known?.password||fields.find(x=>accountField(x)&&x.sensitive&&(x.type==='password'||/password|sifre|parola|passwd/i.test(key(x.label))))?.value||null;
 // Scoped updates may only prefill a single account on the matching line.
 const scoped=updated?.productLineId;
 const count=Number(o.checkout_snapshot?.items?.[index]?.quantity??o.quantity??1);
 const update=scoped?(scoped===o.id+':'+index+':0'&&count===1?updated:null):
  (o.checkout_snapshot?.cartVersion!==2||o.checkout_snapshot.items?.length===1?updated:null);
 return {email:email.test(update?.email??'')?update.email:originalEmail,
  password:typeof update?.password==='string'&&update.password?update.password:originalPassword};
}
export async function updatedSellerAccount(q,id,security,available,linePattern=null){
 if(!security)return null;
 if(available==null)available=(await q.query("select to_regclass('mirpanel_community.order_info_requests') rel")).rows[0]?.rel;
 if(!available)return null;
 const r=(await q.query(`select update_cipher from mirpanel_community.order_info_requests where order_id=$1 and status='customer_updated'${linePattern?' and product_line_id like $2':''} order by updated_at desc limit 1`,linePattern?[id,linePattern]:[id])).rows[0];
 if(!r?.update_cipher)return null;
 return JSON.parse(security.decryptSecret(r.update_cipher));
}
