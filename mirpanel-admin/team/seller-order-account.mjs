import {adminOrderFields} from '../admin-order-fields.mjs';
import {spotifyDeliveryPrefill} from '../community/spotify-delivery-prefill.mjs';
import {readProductMessages} from '../community/ready-stock-product-messages.mjs';

const email=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const maskedSellerAccount=()=>({email:'••••',password:'••••'});
export const closedSellerOrder=o=>!!(o?.completed_at||o?.completedAt||o?.fulfillment_cancellation||o?.cancellation?.full||
 [o?.status,o?.customerStatus,o?.rawStatus].some(s=>['completed','cancelled','canceled','refunded','returned','rejected','expired','failed'].includes(s)));
export const sellerDeliveryText=(message,netflixStock=false)=>message||(netflixStock?'Netflix giriş məlumatlarınız hazırdır.':'Təhvil məlumatları sifarişə əlavə edildi.');
export async function sellerDeliveryMessage(db,security,productId){
 return sellerDeliveryText((await readProductMessages(db,security,[productId])).get(productId));
}
export function sellerOrderSnapshot(o,index){const s=o.checkout_snapshot;return s?.cartVersion===2?s.items?.[index]:index===0?s:null;}
export function sellerAccountFields(o,line,index,catalog,security,updated){
 const snapshot=sellerOrderSnapshot(o,index);
 if(!security||!snapshot?.detailsCipher)return {email:null,password:null};
 const fields=adminOrderFields({...o,checkout_snapshot:{...snapshot,cartVersion:0}},catalog,security)[0]?.fields??[];
 const key=s=>String(s).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replaceAll('ə','e').replaceAll('ı','i');
 const known=spotifyDeliveryPrefill(o,line,index,security);
 const originalEmail=known?.email||fields.find(x=>/gmail|mail|poct/i.test(key(x.label))&&email.test(x.value))?.value||null;
 const originalPassword=known?.password||fields.find(x=>x.sensitive&&/password|sifre|parola|passwd/i.test(key(x.label))&&!/confirm|tekrar/i.test(key(x.label)))?.value||null;
 // Feedback is order-scoped, not line-scoped. Do not copy it onto mixed orders.
 const update=o.checkout_snapshot?.cartVersion!==2||o.checkout_snapshot.items?.length===1?updated:null;
 return {email:originalEmail&&email.test(update?.email??'')?update.email:originalEmail,
  password:originalPassword&&typeof update?.password==='string'&&update.password?update.password:originalPassword};
}
export async function updatedSellerAccount(q,id,security,available){
 if(!security)return null;
 if(available==null)available=(await q.query("select to_regclass('mirpanel_community.order_info_requests') rel")).rows[0]?.rel;
 if(!available)return null;
 const r=(await q.query("select update_cipher from mirpanel_community.order_info_requests where order_id=$1 and status='customer_updated' order by updated_at desc limit 1",[id])).rows[0];
 if(!r?.update_cipher)return null;
 return JSON.parse(security.decryptSecret(r.update_cipher));
}
