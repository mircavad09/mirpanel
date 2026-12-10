import {ensurePaymentNumbers} from '../topup-confirmation.mjs';
import {customerPaymentHistory} from '../customer-payment-history.mjs';
const fail=(status,message)=>Object.assign(Error(message),{status});
export async function paymentHistory(pool,userId,query,{readOnly=false}={}){
 if(!readOnly)await ensurePaymentNumbers(pool);
 const numbered=(await pool.query("select to_regclass('mirpanel_community.balance_operation_numbers') n")).rows[0].n;
 return customerPaymentHistory(pool,userId,query,{numbered,finalOnly:query.get('view')==='final'});
}
export async function accountPanel(pool,userId,catalog,body){
 const data=await catalog(),products=(data.products||[]).filter(p=>p.active!==false).map(p=>({id:p.id,title:p.title||p.name,image:p.image||p.img||'',price:p.plans?.map(x=>Number(String(x.price).replace(',','.'))).filter(x=>Number.isFinite(x)&&x>=0).sort((a,b)=>a-b)[0]??null}));
 if(body){if(Object.keys(body).some(k=>!['productId','saved'].includes(k))||typeof body.saved!=='boolean'||!products.some(p=>p.id===body.productId))throw fail(400,'Məhsul seçimi düzgün deyil.');if(body.saved)await pool.query('insert into account_wishlist(user_id,product_id) values($1,$2) on conflict do nothing',[userId,body.productId]);else await pool.query('delete from account_wishlist where user_id=$1 and product_id=$2',[userId,body.productId]);}
 const [wishlist,total,payments]=await Promise.all([pool.query('select product_id from account_wishlist where user_id=$1 order by created_at desc,product_id',[userId]),pool.query("select coalesce(sum(greatest(0,round(o.amount*100)::bigint-coalesce(r.cents,0))),0)::text cents,count(*)::int orders from community_order_owners l join public.payment_orders o on o.id=l.order_id left join community_refunds r on r.order_id=o.id where l.user_id=$1 and (o.status in ('approved','completed') or (o.payment_confirmed and o.status not in ('rejected','expired','cancelled','canceled'))) and o.currency='AZN'",[userId]),pool.query("select o.order_code,o.product_title,o.plan_name,o.amount::text,o.currency,o.created_at,greatest(0,round(o.amount*100)::bigint-coalesce(r.cents,0))::text as cents from community_order_owners l join public.payment_orders o on o.id=l.order_id left join community_refunds r on r.order_id=o.id where l.user_id=$1 and (o.status in ('approved','completed') or (o.payment_confirmed and o.status not in ('rejected','expired','cancelled','canceled'))) and o.currency='AZN' order by o.created_at desc,o.id desc limit 30",[userId])]);
 return {products,payments:payments.rows,wishlist:wishlist.rows.map(x=>x.product_id),expensesCents:Number(total.rows[0].cents),completedOrders:total.rows[0].orders,codes:[],subscriptions:[]};
}
