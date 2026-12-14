import {randomUUID} from 'node:crypto';
import {signature} from '../employee-security.mjs';
import {orderLines} from '../order-lines.mjs';
import {recordSellerBalanceDebits} from './seller-balance.mjs';

const S='mirpanel_community.';
const table=name=>S+name;
export function sellerPlanSignature(order,line,index,catalog){
 const snap=order.checkout_snapshot?.items?.[index]??order.checkout_snapshot;
 const exact=snap?.signature??snap?.planSignature??snap?.stockSignature;
 if(typeof exact==='string'&&exact)return exact;
 const plans=catalog?.products.find(p=>p.id===line.productId)?.plans?.filter(p=>(p.label||p.name)===line.planName);
 return plans?.length===1?signature(plans[0]):null;
}

// Called only for a newly delivered order, after the stock unit is linked.
// PostgreSQL errors abort a transaction unless rolled back to a savepoint.
export async function recordCompletedSellerSale(c,order,records,catalog){
 if(!records.length||order.fulfillment_cancellation||['cancelled','rejected','expired','refunded','returned'].includes(order.status))return;
 const lines=orderLines(order.checkout_snapshot);
 if(!lines.length)lines.push({productId:order.product_id,planName:order.plan_name,quantity:Number(order.quantity||1)});
 if(!lines.every((line,i)=>records.filter(r=>r.line_index===i).reduce((n,r)=>n+Number(r.quantity),0)>=line.quantity))return;
 await c.query('savepoint seller_sale_record');
 try{
  const {rows:[rel]}=await c.query(`select to_regclass('${table('seller_sales')}') sales,
   to_regclass('${table('ready_stock_units')}') generic,to_regclass('${table('netflix_room_units')}') netflix,
   to_regclass('${table('shop_lines')}') shop`);
  if(rel.sales){
   await recordSellerBalanceDebits(c,order,lines,rel,async(line,index)=>{
    const snap=order.checkout_snapshot?.items?.[index]??order.checkout_snapshot;
    const saved=rel.shop?(await c.query(`select distinct snapshot->>'signature' signature from ${table('shop_lines')}
      where order_id=$1 and product_id=$2 and ($3::text is null or snapshot->>'lineId'=$3)`,[order.id,line.productId,snap?.lineId??null])).rows:[];
    return (saved.length===1?saved[0].signature:null)??sellerPlanSignature(order,line,index,catalog);
   });
   const {rows:[source]}=await c.query(`select d.line_index,${rel.generic?'u.plan_signature':'null'} stock_signature,
    substring(a.actor from '^(?:team-seller|seller):([0-9a-f-]{36})$') account
    from ${table('customer_order_deliveries')} d
    ${rel.generic?`left join ${table('ready_stock_units')} u on u.delivery_id=d.id left join ${table('ready_stock_batches')} b on b.id=u.batch_id`:''}
    ${rel.netflix?`left join ${table('netflix_room_units')} r on r.delivery_id=d.id left join ${table('netflix_room_groups')} g on g.id=r.group_id`:''}
    cross join lateral (select coalesce(${rel.generic?"substring(b.actor from '^((?:team-seller|seller):[0-9a-f-]{36})$'),":''}${rel.netflix?"substring(g.created_by from '^((?:team-seller|seller):[0-9a-f-]{36})$'),":''}d.actor) actor) a
    join ${table('team_accounts')} t on t.id::text=substring(a.actor from '^(?:team-seller|seller):([0-9a-f-]{36})$') and t.role='seller'
    where d.order_id=$1
    order by (a.actor<>d.actor) desc,d.delivered_at,d.id limit 1`,[order.id]);
   if(source){
    const line=lines[source.line_index];
    if(line?.productId){
     const snap=order.checkout_snapshot?.items?.[source.line_index]??order.checkout_snapshot;
     const saved=rel.shop?(await c.query(`select distinct snapshot->>'signature' signature from ${table('shop_lines')}
      where order_id=$1 and product_id=$2 and ($3::text is null or snapshot->>'lineId'=$3)`,[order.id,line.productId,snap?.lineId??null])).rows:[];
     const key=source.stock_signature??(saved.length===1?saved[0].signature:null)??sellerPlanSignature(order,line,source.line_index,catalog)??'unpriced';
     await c.query(`update ${table('seller_sales')} set status='cancelled' where target_id=$1 and source='order' and ref_id<>('completed-order:'||$1::text) and status='active'`,[order.id]);
     await c.query(`insert into ${table('seller_sales')}(id,account_id,product_id,plan_signature,source,ref_id,target_id,sell_usd,cost_usd,rate_inr,rate_pkr)
      select $1,$2,$3,$4,'order','completed-order:'||$5::text,$5::uuid,p.sell_usd,p.cost_usd,f.rate_inr,f.rate_pkr
      from (values(1)) x(n) left join ${table('seller_plan_prices')} p on (p.account_id,p.product_id,p.plan_signature)=($2,$3,$4)
      left join ${table('seller_exchange_rates')} f on f.id
      on conflict(ref_id) do nothing`,[randomUUID(),source.account,line.productId,key,order.id]);
    }
   }
  }
 }catch(error){
  await c.query('rollback to savepoint seller_sale_record');
  console.warn('seller_sale_record_failed',error.code||error.name);
 }finally{await c.query('release savepoint seller_sale_record');}
}
