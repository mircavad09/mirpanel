import { epinbyPlan } from '../epinby-product.mjs';

const schema='mirpanel_community.';
const decimal=/^\d{1,15}(?:\.\d{1,8})?$/;
const digits=16, scale=10n**BigInt(digits);
export function exactMoney(value){
 const [whole,fraction='']=String(value??'0').split('.');
 return BigInt(whole)*scale+BigInt((fraction+'0'.repeat(digits)).slice(0,digits))*(whole.startsWith('-')?-1n:1n);
}
export function exactDecimal(value){
 const magnitude=value<0n?-value:value;
 const fraction=String(magnitude%scale).padStart(digits,'0').replace(/0+$/,'');
 return (value<0n?'-':'')+String(magnitude/scale)+(fraction?'.'+fraction:'');
}
export function displayMoney(value){
 const centsPer=scale/100n;
 const magnitude=value<0n?-value:value;
 const cents=(magnitude+centsPer/2n)/centsPer;
 return (value<0n&&cents?'-':'')+(cents/100n)+'.'+String(cents%100n).padStart(2,'0');
}
export function epinbyRate(env=process.env){
 const rate=String(env.EPINBY_USD_AZN_RATE??'1.70').trim();
 return decimal.test(rate)&&Number(rate)>0?rate:null;
}
export function supplierCost(data,{source,productId,rate=epinbyRate(),checkedAt=new Date().toISOString()}){
 const raw=String(data?.price??'').trim(),currency=String(data?.currency??'').trim().toUpperCase();
 const amount=decimal.test(raw)?raw:null;
 const exchangeRate=currency==='AZN'?'1':currency==='USD'?rate:null;
 const reason=amount===null?'Təchizatçı qiymət göndərməyib və ya qiymət formatı yanlışdır.'
  :!currency?'Təchizatçı valyutanı göstərməyib.'
  :!exchangeRate?(currency==='USD'?'USD → AZN məzənnəsi düzgün sazlanmayıb.':'Dəstəklənməyən valyuta: '+currency):null;
 return {provider:'epinby',productId,amount,currency:currency||null,exchangeRate,
  azn:reason?null:exactDecimal(exactMoney(amount)*exactMoney(exchangeRate)/scale),source,checkedAt,reason};
}
export function supplierCharge(data,unit,quote,rate=epinbyRate()){
 const currency=String(data?.currency||quote?.currency||'').toUpperCase();
 // A historical USD charge must use its execution-time FX, never today's rate.
 if(currency==='USD'&&(!decimal.test(String(quote?.exchangeRate||''))||Number(quote.exchangeRate)<=0)||quote?.currency&&currency!==quote.currency)return null;
 const latest=supplierCost({...data,currency},{source:'supplier_charge',productId:unit.product_id,rate:currency==='USD'?quote.exchangeRate:rate});
 if(latest.azn==null)return null;
 const differenceAzn=quote?.azn!=null?exactDecimal(exactMoney(latest.azn)-exactMoney(quote.azn)):null;
 return {...latest,externalId:String(data.order_id),differenceAzn};
}
export async function findEpinbyCostProduct(send,supplier){
 let page=1;
 for(;;page++){
  const result=await send({page,per_page:50,...(supplier.gameId?{game_id:supplier.gameId}:{}),...(supplier.categoryId?{category_id:supplier.categoryId}:{})});
  const last=Number(result?.meta?.last_page);
  if(result?.success!==true||!Array.isArray(result.data)||Number(result.meta?.current_page)!==page||
    !Number.isSafeInteger(last)||last<0||last>10000)throw Error('Epinby kataloq səhifəsi təsdiqlənmədi.');
  const product=result.data.find(item=>Number(item.id)===supplier.productId);
  if(product||page>=last)return product;
 }
}
export async function saveCatalogCost(db,cost){
 await db.query(`insert into ${schema}epinby_catalog_costs as c(supplier_product_id,cost) values($1,$2)
  on conflict(supplier_product_id) do update set cost=excluded.cost
  where c.cost->>'checkedAt' <= excluded.cost->>'checkedAt'`,[cost.productId,cost]);
}
export async function readCatalogCosts(db,catalog){
 const ids=[...new Set((catalog?.products||[]).flatMap(p=>(p.plans||[]).map(plan=>epinbyPlan(p,plan)?.productId).filter(Boolean)))];
 if(!ids.length||!(await db.query("select to_regclass('mirpanel_community.epinby_catalog_costs') n")).rows[0].n)return new Map();
 return new Map((await db.query(`select supplier_product_id,cost from ${schema}epinby_catalog_costs where supplier_product_id=any($1::bigint[])`,[ids])).rows.map(r=>[Number(r.supplier_product_id),r.cost]));
}
export async function readEpinbyOrderCosts(db,ids){
 const orders=new Map();if(!ids.length)return orders;
 const flags=(await db.query("select exists(select 1 from pg_attribute where attrelid=to_regclass('mirpanel_community.epinby_order_units') and attname='supplier_charge' and not attisdropped) supplier,to_regclass('mirpanel_community.customer_order_deliveries') is not null deliveries,exists(select 1 from pg_attribute where attrelid=to_regclass('mirpanel_community.customer_order_deliveries') and attname='cost_evidence' and not attisdropped) evidence")).rows[0];
 const add=row=>{if(!orders.has(row.order_id))orders.set(row.order_id,new Map());const lines=orders.get(row.order_id);if(!lines.has(row.line_index))lines.set(row.line_index,[]);if(row.unit_index!=null)lines.get(row.line_index).push(row);};
 if(flags.supplier){
  const rows=(await db.query(`select d.order_id,d.line_index,u.id unit_id,d.settings->>'productId' supplier_product_id,u.unit_index,u.state,u.execution_quote,u.supplier_charge,
   ${flags.deliveries?"exists(select 1 from mirpanel_community.customer_order_deliveries delivered where delivered.id=u.id and delivered.order_id=d.order_id and delivered.line_index=d.line_index)":"false"} linked_delivery
   from ${schema}api_dispatches d left join ${schema}epinby_order_units u on u.dispatch_id=d.id
   where d.order_id=any($1::uuid[]) and d.supplier_id='e91bb000-0000-4000-8000-000000000001' order by d.line_index,u.unit_index`,[ids])).rows;
  for(const row of rows)add({...row,...(row.linked_delivery?{state:'delivered',linkedBy:'delivery_identity'}:{})});
 }
 if(flags.evidence){
  const rows=(await db.query(`select d.order_id,d.line_index,d.id,d.quantity,d.cost_evidence cost from ${schema}customer_order_deliveries d where d.order_id=any($1::uuid[]) and jsonb_typeof(to_jsonb(d.cost_evidence))='object' order by d.delivered_at,d.id`,[ids])).rows;
  for(const row of rows){const line=orders.get(row.order_id)?.get(row.line_index);if(line){const index=line.findIndex(u=>u.unit_id===row.id);if(index>=0)line.splice(index,1);}for(let i=0;i<row.quantity;i++)add({order_id:row.order_id,line_index:row.line_index,unit_index:row.id+':'+i,state:'delivered',supplier_charge:row.cost,manual:true});}
 }
 // A correction applies to one delivery, not its untouched siblings. Reuse
 // their historical order snapshots when a corrected line enters this reader.
 const corrected=[...orders].filter(([,lines])=>[...lines.values()].some(units=>units.some(u=>u.manual))).map(([id])=>id);
 if(flags.evidence&&corrected.length){
  const siblings=(await db.query(`select d.order_id,d.line_index,d.id,d.quantity,o.quantity order_quantity,o.cost_price_snapshot,o.cost_source,to_jsonb(o)->'cost_lines_snapshot' cost_lines,o.checkout_snapshot->'items' items from ${schema}customer_order_deliveries d join public.payment_orders o on o.id=d.order_id where d.order_id=any($1::uuid[]) and jsonb_typeof(to_jsonb(d.cost_evidence)) is distinct from 'object'`,[corrected])).rows;
  for(const r of siblings){const line=orders.get(r.order_id)?.get(r.line_index);if(!line?.some(u=>u.manual)||line.some(u=>u.unit_id===r.id))continue;
   const saved=r.cost_lines?.[r.line_index],amount=saved?.unitCost!=null?String(saved.unitCost):(!r.items||r.items.length<=1)&&r.cost_price_snapshot!=null?exactDecimal(exactMoney(r.cost_price_snapshot)/BigInt(r.items?.[0]?.quantity||r.order_quantity||1)):null;
   if(amount!=null)for(let i=0;i<r.quantity;i++)add({order_id:r.order_id,line_index:r.line_index,unit_index:r.id+':'+i,state:'delivered',supplier_charge:{amount,currency:'AZN',exchangeRate:'1',azn:amount,source:saved?.source||r.cost_source||'order_snapshot'},historicalSnapshot:true});
  }
 }
 return orders;
}
