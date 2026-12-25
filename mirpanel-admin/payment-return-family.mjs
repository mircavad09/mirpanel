import {createHash} from 'node:crypto';
import {CONFIRMING_MESSAGE,CUSTOMER_CLOSED} from './epoint-late-payment.mjs';
// Deterministic ledger key: one late credit per closed attempt, ever.
export const lateCreditKey=id=>{const h=createHash('md5').update('late-epoint:'+id).digest('hex');return h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-8'+h.slice(17,20)+'-'+h.slice(20,32);};
// Money of an attempt that was written to the balance instead of its order.
// The ledger entry is the proof; the attempt is finished and blocks nothing.
export async function lateCreditedCents(c,user,id){
 const row=(await c.query("select cents from mirpanel_community.wallet_ledger where user_id=$1 and request_id=$2 and kind='purchase_refund'",[user,lateCreditKey(id)])).rows[0];
 return row?Number(row.cents):null;
}
// Call the write guards while holding the same transaction lock as settlement.
export function previousPaymentPending(id){
 return Object.assign(Error(CONFIRMING_MESSAGE),{status:409,code:'PAYMENT_PREVIOUS_PENDING',paymentRef:id});
}

export async function walletWinner(c,user,id){
 return (await c.query(`select w.* from mirpanel_community.shop_checkouts w
  join mirpanel_community.epoint_checkout_requests previous on previous.id::text=w.input->>'previousPayment'
  join mirpanel_community.epoint_checkout_requests current on coalesce(current.attempt_family,current.id)=coalesce(previous.attempt_family,previous.id)
  join public.payment_orders o on o.id=w.order_id and o.payment_confirmed is true
  where current.id=$2 and previous.user_id=$1 and current.user_id=$1 and w.user_id=$1 and w.mode='wallet' and w.state='submitted'
  order by w.created_at limit 1`,[user,id])).rows[0];
}

export async function bankAttempts(c,user,items,previous,separateFrom=null){
 const tables=(await c.query("select to_regclass('mirpanel_community.epoint_purchases') purchases,to_regclass('mirpanel_community.epoint_checkout_requests') requests")).rows[0];
 if(!tables.purchases)return [];
 const providerFields=tables.requests?'q.id bank_request_id,q.state bank_state,q.result_status,q.candidate_transaction,q.abandon_reason':'null bank_request_id,null bank_state,null result_status,null candidate_transaction,null abandon_reason';
 const possiblyOpen=tables.requests?"(q.result_status is null or q.result_status not in ('failed','error','returned'))":'true';
 const rows=(await c.query(`select g.*,p.paid_at,g.created_at>now()-interval '10 minutes' recent,g.input->'items'=$2::jsonb matches_items,${providerFields}
  from mirpanel_community.shop_checkouts g join mirpanel_community.epoint_purchases p on p.id=g.id
  ${tables.requests?'left join mirpanel_community.epoint_checkout_requests q on q.id=g.id':''}
  where g.user_id=$1 and (g.input->>'separateFrom') is not distinct from $4::text
  and ($4 is not null or g.input->'items'=$2::jsonb)
  and ($4 is not null or g.id=$3 or p.paid_at>now()-interval '10 minutes'
   or p.paid_at is null and ${possiblyOpen}
   or g.created_at>now()-interval '10 minutes')
  order by (g.id=$3) desc nulls last,g.created_at desc`,[user,JSON.stringify(items),previous||null,separateFrom])).rows;
 for(const row of rows)row.late_credited=!row.paid_at&&row.result_status==='success'&&await lateCreditedCents(c,user,row.id)!==null;
 // Like any other finished attempt, a credited one matters only while recent.
 // A closed one links the next purchase to it; once that purchase is paid, it must
 // not return the earlier order for a later identical basket.
 for(const row of rows)if(row.abandon_reason===CUSTOMER_CLOSED&&!row.paid_at&&!separateFrom&&!row.recent&&row.id!==previous&&(await walletWinner(c,user,row.id)||(await c.query(`select 1 from mirpanel_community.epoint_checkout_requests a
  join mirpanel_community.epoint_checkout_requests b on coalesce(b.attempt_family,b.id)=coalesce(a.attempt_family,a.id) join mirpanel_community.epoint_purchases p on p.id=b.id
  where a.id=$1 and p.paid_at is not null limit 1`,[row.id])).rowCount))row.replaced=true;
 return rows.filter(row=>!row.replaced&&(!row.late_credited||separateFrom||row.recent||row.id===previous));
}

// A reference kept by another tab or by Back. Once its own payment is finished
// it says nothing about a different basket and must not stop that purchase.
export async function finishedAttempt(pool,user,id){
 const row=(await pool.query(`select p.paid_at,q.state bank_state,q.result_status,q.candidate_transaction,q.abandon_reason
  from mirpanel_community.epoint_purchases p join mirpanel_community.epoint_checkout_requests q on q.id=p.id
  where p.id=$1 and p.user_id=$2`,[id,user])).rows[0];
 return !!row&&(!!row.paid_at||bankAttemptTerminal(row)||await lateCreditedCents(pool,user,id)!==null);
}

export const bankAttemptTerminal=row=>row.late_credited===true||row.abandon_reason===CUSTOMER_CLOSED||['failed','error','returned'].includes(row.result_status)||
 row.bank_state==='declined'&&!row.candidate_transaction;

export async function recentWalletWinner(c,user,items,separateFrom=null){
 return (await c.query(`select w.* from mirpanel_community.shop_checkouts w join public.payment_orders o on o.id=w.order_id
  where w.user_id=$1 and (w.input->>'separateFrom') is not distinct from $3::text
  and ($3 is not null or w.input->'items'=$2::jsonb) and w.mode='wallet' and w.state='submitted'
  and not (w.input ? 'giftRecipient' or w.input ? 'tokenCount') and o.payment_confirmed is true
  and ($3 is not null or w.submitted_at>clock_timestamp()-interval '10 seconds') order by w.submitted_at desc limit 1`,[user,JSON.stringify(items),separateFrom])).rows[0];
}
