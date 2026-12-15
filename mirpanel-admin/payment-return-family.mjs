// Call the write guards while holding the same transaction lock as settlement.
export function previousPaymentPending(id){
 return Object.assign(Error('Əvvəlki kart ödənişiniz hələ açıqdır. Bank ləğvi təsdiqlədikdən sonra balansla ödəyə bilərsiniz.'),{status:409,code:'PAYMENT_PREVIOUS_PENDING',paymentRef:id});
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
 const providerFields=tables.requests?'q.id bank_request_id,q.state bank_state,q.result_status,q.result_code,q.candidate_transaction':'null bank_request_id,null bank_state,null result_status,null result_code,null candidate_transaction';
 const possiblyOpen=tables.requests?"(q.result_status is null or q.result_status not in ('failed','error','returned'))":'true';
 return (await c.query(`select g.*,p.paid_at,p.reservation_released_at,g.input->'items'=$2::jsonb matches_items,${providerFields}
  from mirpanel_community.shop_checkouts g join mirpanel_community.epoint_purchases p on p.id=g.id
  ${tables.requests?'left join mirpanel_community.epoint_checkout_requests q on q.id=g.id':''}
  where g.user_id=$1 and (g.input->>'separateFrom') is not distinct from $4::text
  and ($4 is not null or g.input->'items'=$2::jsonb)
  and ($4 is not null or g.id=$3 or p.paid_at>now()-interval '10 minutes'
   or p.paid_at is null and ${possiblyOpen}
   or g.created_at>now()-interval '10 minutes')
  order by (g.id=$3) desc nulls last,g.created_at desc`,[user,JSON.stringify(items),previous||null,separateFrom])).rows;
}

export const bankAttemptTerminal=row=>['failed','error','returned'].includes(row.result_status)||
 row.bank_state==='declined'&&!row.candidate_transaction;

export async function recentWalletWinner(c,user,items,separateFrom=null){
 return (await c.query(`select w.* from mirpanel_community.shop_checkouts w join public.payment_orders o on o.id=w.order_id
  where w.user_id=$1 and (w.input->>'separateFrom') is not distinct from $3::text
  and ($3 is not null or w.input->'items'=$2::jsonb) and w.mode='wallet' and w.state='submitted'
  and not (w.input ? 'giftRecipient' or w.input ? 'tokenCount') and o.payment_confirmed is true
  and ($3 is not null or w.submitted_at>clock_timestamp()-interval '10 seconds') order by w.submitted_at desc limit 1`,[user,JSON.stringify(items),separateFrom])).rows[0];
}
