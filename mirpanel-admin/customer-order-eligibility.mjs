// Server-owned confirmation is durable across fulfillment cancellation/refunds.
// Legacy manually approved sales predate payment_confirmed; provider and wallet
// attempts must never qualify from a fulfillment/status label alone.
export function customerOrderConfirmed(o){
 return o?.payment_confirmed===true||!['epoint','wallet'].includes(o?.payment_source)&&['approved','completed'].includes(o?.status);
}
export function customerOrderConfirmedSql(alias='o'){
 if(!/^[a-z][a-z0-9_]*$/i.test(alias))throw Error('Invalid order alias');
 return `((to_jsonb(${alias})->>'payment_confirmed')::boolean is true or (coalesce(to_jsonb(${alias})->>'payment_source','') not in ('epoint','wallet') and ${alias}.status in ('approved','completed')))`;
}
export async function customerOrderSummary(pool,userId){
 const base=`from mirpanel_community.community_order_owners l join public.payment_orders o on o.id=l.order_id where l.user_id=$1 and ${customerOrderConfirmedSql()}`;
 const latest=(await pool.query('select o.order_code,o.product_title,o.plan_name,o.amount,o.currency,o.status,o.created_at '+base+' order by o.created_at desc,o.id desc limit 1',[userId])).rows[0]||null;
 const count=(await pool.query('select count(distinct o.id)::int n '+base,[userId])).rows[0].n;
 return {latestOrder:latest,subscription:null,orderCount:count,savingsCents:null};
}
