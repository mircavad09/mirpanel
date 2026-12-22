import {ensureSchema} from './schema-setup.mjs';

const preferences='mirpanel_community.storefront_purchase_preferences';
const prepare=pool=>ensureSchema(pool,'storefront-purchase-privacy-v1',`
 create table if not exists ${preferences}(user_id text primary key references mirpanel_community."user"(id),anonymous boolean not null);
 revoke all on ${preferences} from public,anon,authenticated;
`);
const paid=(join='')=>`
 from public.payment_orders o
 join mirpanel_community.community_order_owners own on own.order_id=o.id
 join mirpanel_community."user" u on u.id=own.user_id
 ${join}
 where (o.payment_confirmed is true or (coalesce(o.payment_source,'') not in ('epoint','wallet') and o.status in ('approved','completed')))
 and o.status not in ('rejected','expired','cancelled','canceled','refunded')
 and jsonb_typeof(o.fulfillment_cancellation) is distinct from 'object'
 and coalesce(o.checkout_snapshot->'epointPayment'->>'excessPayment','false')<>'true'
 and coalesce(o.checkout_snapshot->>'testMode','false')<>'true'
 and coalesce(o.checkout_snapshot->>'isTest','false')<>'true'
 and lower(split_part(u.email,'@',2)) !~ '(^|\\.)(test|invalid|localhost)$'
 and lower(split_part(u.email,'@',2)) not in ('example.com','example.net','example.org')
 and coalesce(u.name,'') !~* '^(synthetic|fixture|test)([[:space:]_-]|$)'
 and not exists(select 1 from mirpanel_community.community_refunds f where f.order_id=o.id and f.cents>0)
`;
const lines=`case when o.checkout_snapshot->>'cartVersion'='2' and jsonb_typeof(o.checkout_snapshot->'items')='array'
 then o.checkout_snapshot->'items' else jsonb_build_array(jsonb_build_object('productId',o.product_id)) end`;
const firstProduct=`cross join lateral (select x->>'productId' id from jsonb_array_elements(${lines}) x
 where x->>'productId'=any($1::text[]) limit 1) product`;
const cache=new WeakMap();
const ttl=60_000;

export function purchaseName(value){
 const text=String(value??'').normalize('NFC').trim();
 if(!text||/[@\d]/u.test(text))return 'M\u00fc\u015ft\u0259ri';
 const parts=text.split(/\s+/u);
 if(!parts.every(part=>/^[\p{L}\p{M}'’-]{1,40}$/u.test(part)))return 'M\u00fc\u015ft\u0259ri';
 return parts.length>1?parts[0]+' '+Array.from(parts.at(-1))[0]+'.':parts[0];
}
function publicProducts({products}){
 return new Map(products.filter(p=>p.active!==false&&p.hidden!==true).flatMap(p=>{
  const slug=String(p.seoSlug||p.id).replace(/-almaq$/,'');
  if(!/^[a-z0-9][a-z0-9_-]*$/i.test(slug)||!p.title)return [];
  const raw=typeof p.image==='string'?p.image.trim():'';
  const image=/^https:\/\//i.test(raw)||(!raw.startsWith('//')&&/^\/?(?:assets|uploads)\//.test(raw))?raw.replace(/^(?=assets\/|uploads\/)/,'/'):'';
  return [[p.id,{title:p.title,href:'/mehsul/'+slug,image}]];
 }));
}
export function clearRecentPurchases(pool){cache.delete(pool);}
export function storefrontPurchases(pool,loadCatalog,now=Date.now){
 const old=cache.get(pool);if(old&&(old.pending||now()-old.at<ttl))return old.value;
 const entry={pending:true};
 entry.value=(async()=>{
  await prepare(pool);
  const products=publicProducts(await loadCatalog());
  const {rows}=await pool.query(`select case when pref.anonymous then null else coalesce(profile.display_name,customer.name) end display_name,
    sale.product_id,sale.paid_at
   from (select own.user_id, product.id product_id,coalesce(o.approved_at,o.created_at) paid_at ${paid(firstProduct)}
    order by coalesce(o.approved_at,o.created_at) desc,o.id desc limit 50
   ) sale
   join mirpanel_community."user" customer on customer.id=sale.user_id
   left join mirpanel_community.community_profiles profile on profile.user_id=sale.user_id
   left join ${preferences} pref on pref.user_id=sale.user_id
   order by sale.paid_at desc`,[[...products.keys()]]);
  entry.at=now();return rows.map(row=>({name:purchaseName(row.display_name),...products.get(row.product_id),at:new Date(row.paid_at).toISOString()}));
 })().catch(e=>{if(cache.get(pool)===entry)cache.delete(pool);throw e;}).finally(()=>{entry.pending=false;});
 cache.set(pool,entry);return entry.value;
}
export async function purchasePrivacy(pool,userId,value){
 await prepare(pool);
 if(typeof value==='boolean'){
  await pool.query(`insert into ${preferences}(user_id,anonymous) values($1,$2) on conflict(user_id) do update set anonymous=excluded.anonymous`,[userId,value]);
  clearRecentPurchases(pool);return {anonymous:value};
 }
 const {rows}=await pool.query(`select anonymous from ${preferences} where user_id=$1`,[userId]);
 return {anonymous:rows[0]?.anonymous===true};
}
const popular=new WeakMap();
const allProducts=`cross join lateral (select distinct x->>'productId' id from jsonb_array_elements(${lines}) x
 where x->>'productId'=any($1::text[])) product`;
async function bestPurchased(pool,ids,userId){
 const {rows}=await pool.query(`select product.id,count(*)::int count ${paid(allProducts)}
  ${userId?'and own.user_id=$2':''}
  group by product.id order by count desc,product.id limit 1`,userId?[ids,userId]:[ids]);
 return rows[0]||null;
}
function popularPurchase(pool,ids){
 const old=popular.get(pool);
 if(old&&Date.now()-old.at<300000)return old.value;
 const entry={at:Date.now(),value:bestPurchased(pool,ids).catch(e=>{if(popular.get(pool)===entry)popular.delete(pool);throw e;})};
 popular.set(pool,entry);return entry.value;
}
export async function storefrontHighlights(pool,loadCatalog,userId){
 const catalog=await loadCatalog(),products=publicProducts(catalog);
 const plans=new Map(catalog.products.map(p=>[p.id,(p.plans||[]).filter(plan=>plan.active!==false&&Number(plan.price)>0)
  .sort((a,b)=>Number(a.price)-Number(b.price))]).filter(([,values])=>values.length));
 const ids=[...products.keys()].filter(id=>plans.has(id));
 const selected=catalog.products.filter(p=>ids.includes(p.id)&&p.bestSeller===true).sort((a,b)=>(a.order??Infinity)-(b.order??Infinity))[0]?.id
  ??ids.find(id=>plans.get(id).some(p=>Number(p.oldPrice)>Number(p.price)));
 const mine=userId?await bestPurchased(pool,ids,userId):null;
 const best=mine||await popularPurchase(pool,ids);
 function card(id){
  if(!id||!products.has(id)||!plans.has(id))return null;
  const plan=plans.get(id)[0],price=Number(plan.price),old=Number(plan.oldPrice);
  return {...products.get(id),price,...(old>price?{oldPrice:old}:{})};
 }
 const repeat=card(best?.id);
 return {featured:card(selected),repeat:repeat?{...repeat,...(mine?{times:mine.count}:{})}:null};
}
