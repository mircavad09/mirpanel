// One notice from the system when a seller sets the end date of the customer's own plan: a card in the chat,
// one letter and one phone notice. The seller is never named to the customer and never sees who the customer is.
import {randomUUID} from 'node:crypto';
import {ensureChatNotices,notifyCustomerThread} from '../community/chat-notices.mjs';
import {ensureNoticePush,queueNoticePush} from '../community/notice-push-store.mjs';
import {deliveryLines} from '../community/order-delivery.mjs';
import {liveDeliverySQL} from '../community/delivery-credentials.mjs';
import {bakuDate} from '../payment-order-lifecycle.mjs';
import {mailPage} from '../community/mail-page.mjs';
import {ensureSpotifyClaims,spotifyClaimRows,spotifyDateWaiting,spotifyOwnOrder} from './spotify-two-sellers.mjs';
import {waitMailIntro,waitMessage,waitTitle} from './spotify-wait-text.mjs';

const S='mirpanel_community.',prefix='spotify-wait:';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const isWaitMail=job=>job.event_key.startsWith(prefix);
export async function ensureSpotifyWait(pool){await ensureSpotifyClaims(pool);await ensureChatNotices(pool);await ensureNoticePush(pool);}

// Runs in the seller's transaction: the date and its notice are saved together or not at all.
export async function publishSpotifyWait(c,order,endsOn,today=bakuDate()){
 const owner=(await c.query(`select user_id from ${S}community_order_owners where order_id=$1`,[order.id])).rows[0]?.user_id;
 if(!owner)return null;
 const id=randomUUID(),index=deliveryLines(order).findIndex((line,i)=>spotifyOwnOrder(order,i)),line=deliveryLines(order)[index];
 await c.query(`insert into ${S}support_chat_notices(id,user_id,kind,card) values($1,$2,'wait',$3)`,[id,owner,
  {orderId:order.id,orderCode:String(order.order_code),product:line?.title||'Spotify Premium',endsOn,text:waitMessage(endsOn,today)}]);
 if((await c.query(`select to_regclass('${S}customer_order_mail') is not null ok`)).rows[0].ok)
  await c.query(`insert into ${S}customer_order_mail(event_key,order_id) values($1,$2) on conflict do nothing`,[prefix+id,order.id]);
 await queueNoticePush(c,{userId:owner,key:prefix+id,kind:'wait',orderCode:String(order.order_code),ref:{orderId:order.id,endsOn}});
 await notifyCustomerThread(c,owner);
 return id;
}
// Dates still ahead for the customer and the team. A cancelled, refunded or delivered order waits for nothing.
export async function activeWaits(c,orders,now=Date.now()){
 const own=orders.filter(order=>spotifyOwnOrder(order));
 if(!own.length)return new Map();
 const claims=await spotifyClaimRows(c,own.map(order=>order.id)),today=bakuDate(new Date(now)),waits=new Map();
 for(const order of own){const claim=claims.get(order.id);if(claim?.waitUntil&&!claim.delivered&&claim.waitUntil>=today&&(claim.waitUntil===today||spotifyDateWaiting(claim,now)))waits.set(order.id,claim.waitUntil);}
 return waits;
}
// Asked again right before a letter or a phone notice leaves: another date, a delivery or a cancellation stops it.
export async function waitStillTrue(c,orderId,endsOn,now=Date.now()){
 const order=(await c.query(`select id,status,created_at,completed_at,payment_confirmed,product_id,product_title,plan_name,quantity,checkout_snapshot,
  to_jsonb(o)->'fulfillment_cancellation' fulfillment_cancellation,to_jsonb(o)->>'fulfillment_hold' fulfillment_hold from public.payment_orders o where id=$1`,[orderId])).rows[0];
 if(!spotifyOwnOrder(order))return false;
 const claim=(await spotifyClaimRows(c,[orderId])).get(orderId);
 if(claim?.waitUntil!==endsOn||!spotifyDateWaiting(claim,now))return false;
 const given=new Map((await c.query(`select line_index,sum(quantity)::int n from ${S}customer_order_deliveries d where order_id=$1 and ${liveDeliverySQL('d')} group by 1`,[orderId])).rows.map(r=>[r.line_index,r.n]));
 return deliveryLines(order).some((line,i)=>spotifyOwnOrder(order,i)&&
  line.quantity-(order.fulfillment_cancellation?.lines?.find(x=>x.index===i)?.quantity||0)-(given.get(i)||0)>0);
}
export async function resolveWaitMail(db,job,now=Date.now()){
 const row=(await db.query(`select card,event_at from ${S}support_chat_notices where id=$1 and kind='wait'`,[job.event_key.slice(prefix.length)])).rows[0];
 return row&&await waitStillTrue(db,job.order_id,row.card.endsOn,now)?row:null;
}
export function spotifyWaitMail(job,{card,event_at},email,origin){
 const today=bakuDate(new Date(event_at)),title=waitTitle(card.endsOn),intro=waitMailIntro(card.endsOn,today);
 const url=new URL('/profil?tab=sifarislerim&order='+encodeURIComponent(card.orderCode),origin).href;
 return {user:{email},subject:title+' — Sifariş № '+card.orderCode,idempotencyKey:job.event_key,
  textBody:[title,'MirPanel · Sifariş № '+card.orderCode,'Salam!',intro,'Sizdən heç nə tələb olunmur.','Sifarişə bax: '+url,'MirPanel komandası'].join('\n\n'),
  htmlBody:mailPage(origin,`<h1 style="margin:0 0 6px;font-size:22px;line-height:1.3;color:#15171a">${esc(title)}</h1>
  <p style="margin:0 0 18px;color:#6b7280;font-size:14px">MirPanel · Sifariş № ${esc(card.orderCode)}</p>
  <p style="margin:0 0 12px">Salam!</p><p style="margin:0 0 12px">${esc(intro)}</p><p style="margin:0 0 20px">Sizdən heç nə tələb olunmur.</p>`,{label:'Sifarişə bax',url})};
}
