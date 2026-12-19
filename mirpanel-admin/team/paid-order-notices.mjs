// In the existing presence response, send only identities of recently eligible
// orders. No order contents, customer names, or amounts leave the database.
export async function paidOrderNotices(pool,products=null){
 if(Array.isArray(products)&&!products.length)return [];
 const {rows}=await pool.query(`select o.id::text from public.payment_orders o
  where o.payment_confirmed is true and o.status in ('approved','completed','reviewing','new_receipt_requested')
    and o.updated_at>=clock_timestamp()-interval '1 hour'
    and coalesce(to_jsonb(o)->>'fulfillment_hold','')<>'renewal_scheduled'
    and jsonb_typeof(to_jsonb(o)->'fulfillment_cancellation') is distinct from 'object'
    and coalesce(o.checkout_snapshot#>>'{epointPayment,state}','')<>'awaiting_payment'
    and greatest(o.created_at,o.approved_at,(to_jsonb(o)->>'release_at')::timestamptz,
     nullif(o.checkout_snapshot#>>'{epointPayment,confirmedAt}','')::timestamptz)>=clock_timestamp()-interval '1 hour'
    and ($1::text[] is null or o.product_id=any($1) or exists(
     select 1 from jsonb_array_elements(case when jsonb_typeof(o.checkout_snapshot->'items')='array'
      then o.checkout_snapshot->'items' else '[]'::jsonb end) item where item->>'productId'=any($1)))
  order by o.updated_at desc,o.id desc limit 50`,[products]);
 return rows.map(row=>row.id);
}
