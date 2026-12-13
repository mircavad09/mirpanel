import crypto from 'node:crypto';
import {signature} from '../employee-security.mjs';
import {saveReadyStock,readyStockOrderItems} from '../community/ready-stock.mjs';
import {adminDelivery,deliveryLines} from '../community/order-delivery.mjs';
import {orderAllowed} from './team-access.mjs';

const S='mirpanel_community.', bad=(status,message)=>Object.assign(Error(message),{status});
const id=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x);
const denied=()=>bad(403,'Bu məlumat sizə açıq deyil.');
const date=x=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Baku',year:'numeric',month:'2-digit',day:'2-digit'}).format(x);
const cents=v=>v==null?null:Math.round(Number(v)*100);
const amount=v=>v==null?null:v/100;
const cancelled="('cancelled','canceled','rejected','refunded','returned','expired','failed')";
export const sellerFinanceSchema=`
create table if not exists ${S}seller_plan_prices(
 account_id uuid not null, product_id text not null, plan_signature text not null,
 sell_usd numeric(12,2) check(sell_usd>0), cost_usd numeric(12,2) check(cost_usd>=0),
 sell_updated_at timestamptz, cost_updated_at timestamptz, primary key(account_id,product_id,plan_signature));
create table if not exists ${S}seller_sales(
 id uuid primary key, account_id uuid not null, product_id text not null, plan_signature text not null,
 source text not null check(source in ('stock','order')), ref_id text unique not null, target_id uuid not null,
 sell_usd numeric(12,2), cost_usd numeric(12,2), rate_inr numeric, rate_pkr numeric,
 status text not null default 'active' check(status in ('active','cancelled')), created_at timestamptz not null default clock_timestamp());
create table if not exists ${S}seller_exchange_rates(
 id boolean primary key check(id), attempted_on date not null, rate_inr numeric, rate_pkr numeric);
`;
export async function reconcileSellerSales(c,account){
  const relation=async name=>(await c.query('select to_regclass($1) present',[S+name])).rows[0].present;
  const netflix=await relation('netflix_room_units'),generic=await relation('ready_stock_management');
  await c.query(`update ${S}seller_sales s set status='cancelled' where account_id=$1 and status='active' and (
   source='order' and exists(select 1 from public.payment_orders o where o.id=s.target_id and
    (o.status in ${cancelled} or to_jsonb(o)->'fulfillment_cancellation'->>'full'='true'))
   ${netflix?`or source='stock' and product_id='netflix' and not exists(select 1 from ${S}netflix_room_units r where r.group_id=s.target_id and to_jsonb(r)->>'deleted_at' is null)`:''}
   ${generic?`or source='stock' and product_id<>'netflix' and exists(select 1 from ${S}ready_stock_management m where m.unit_id=s.target_id and m.deleted_at is not null)`:''}
   )`,[account]);
 }
const scoped=c=>({connect:async()=>({query:(sql,args)=>/^(begin|commit|rollback)\b/i.test(sql.trim())?Promise.resolve({rows:[],rowCount:0}):c.query(sql,args),release(){}}),query:(...args)=>c.query(...args)});
export function createSellerFinance({getPool,loadCatalog,security,secret,wake=()=>{},fetchRates=fetch,now=()=>new Date()}){
 let initialized,pendingRates;
 async function tx(pool,fn,stock=false){
  const c=await pool.connect();try{await c.query('begin');if(stock)await c.query('select pg_advisory_xact_lock(714025001)');
   const value=await fn(c);await c.query('commit');return value;
  }catch(e){await c.query('rollback');throw e;}finally{c.release();}
 }
 async function ready(){
  const pool=await getPool();
  initialized??=tx(pool,async c=>{await c.query("set local lock_timeout='3s'");await c.query('select pg_advisory_xact_lock(92760713)');await c.query(sellerFinanceSchema);}).catch(e=>{initialized=null;throw e;});
  await initialized;return pool;
 }
 const rowRates=r=>r?.rate_inr!=null&&r?.rate_pkr!=null?{INR:Number(r.rate_inr),PKR:Number(r.rate_pkr)}:null;
 async function rates(pool){
  if(pendingRates)return pendingRates;
  pendingRates=tx(pool,async c=>{
   await c.query('select pg_advisory_xact_lock(92760714)');
   const day=date(now()),old=(await c.query(`select attempted_on::text,rate_inr,rate_pkr from ${S}seller_exchange_rates where id`)).rows[0];
   if(old?.attempted_on===day)return rowRates(old);
   let next=null;
   try{const r=await fetchRates('https://open.er-api.com/v6/latest/USD',{signal:AbortSignal.timeout(2500),redirect:'error'}),d=await r.json();
    if(r.ok&&d.result==='success'&&d.base_code==='USD'&&['INR','PKR'].every(k=>Number.isFinite(d.rates?.[k])&&d.rates[k]>0))next={INR:d.rates.INR,PKR:d.rates.PKR};
   }catch{}
   await c.query(`insert into ${S}seller_exchange_rates values(true,$1,$2,$3) on conflict(id) do update set attempted_on=excluded.attempted_on,
    rate_inr=coalesce(excluded.rate_inr,seller_exchange_rates.rate_inr),rate_pkr=coalesce(excluded.rate_pkr,seller_exchange_rates.rate_pkr)`,[day,next?.INR??null,next?.PKR??null]);
   return next??rowRates(old);
  }).finally(()=>{pendingRates=null;});
  return pendingRates;
 }
 async function access(c,actor,target){
  if(!actor||!['owner','seller'].includes(actor.role)||actor.role==='seller'&&target&&target!==actor.id)throw denied();
  const account=actor.role==='owner'?target:actor.id;if(!id(account))throw denied();
  const a=(await c.query(`select role,blocked,session_version from ${S}team_accounts where id=$1 for share`,[account])).rows[0];
  if(a?.role!=='seller'||actor.role==='seller'&&(a.blocked||actor.version!=null&&actor.version!==a.session_version))throw denied();
  const grants=(await c.query(`select product_id from ${S}team_product_access where account_id=$1 for share`,[account])).rows.map(r=>r.product_id);
  return {account,grants};
 }
 async function record(c,account,product,plan,source,ref,target,fx){
  await c.query(`insert into ${S}seller_sales(id,account_id,product_id,plan_signature,source,ref_id,target_id,sell_usd,cost_usd,rate_inr,rate_pkr)
   select $1,$2,$3,$4,$5,$6,$7,p.sell_usd,p.cost_usd,$8,$9 from (values(1)) x(n)
   left join ${S}seller_plan_prices p on (p.account_id,p.product_id,p.plan_signature)=($2,$3,$4)
   on conflict(ref_id) do nothing`,[crypto.randomUUID(),account,product,plan,source,ref,target,fx?.INR??null,fx?.PKR??null]);
 }
 async function view(actor,target,month){
  if(!['owner','seller'].includes(actor?.role)||actor.role==='seller'&&target&&target!==actor.id)throw denied();
  const today=date(now());month=month||today.slice(0,7);if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||month.startsWith('0000'))throw bad(400,'Ayı seçin.');
  const pool=await ready(),catalog=await loadCatalog();
  const result=await tx(pool,async c=>{
   const {account,grants}=await access(c,actor,target);
   const prices=(await c.query(`select product_id,plan_signature,sell_usd,cost_usd,sell_updated_at,cost_updated_at from ${S}seller_plan_prices where account_id=$1`,[account])).rows;
   const products=catalog.products.filter(p=>grants.includes(p.id)).map(p=>({id:p.id,title:p.title,image:typeof p.image==='string'?p.image:'',category:p.category||'',active:p.active!==false,
    plans:(p.plans||[]).map(pl=>{const key=signature(pl),v=prices.find(x=>x.product_id===p.id&&x.plan_signature===key);
     return {signature:key,name:pl.label||pl.name||'Paket',active:pl.active!==false,sellUsd:amount(cents(v?.sell_usd)),costUsd:amount(cents(v?.cost_usd)),updatedAt:[v?.sell_updated_at,v?.cost_updated_at].filter(Boolean).sort((a,b)=>b-a)[0]??null};})}));
   await reconcileSellerSales(c,account);
   const sales=(await c.query(`select product_id,sell_usd,cost_usd,rate_inr,rate_pkr,(created_at at time zone 'Asia/Baku')::date::text as sale_day from ${S}seller_sales
    where account_id=$1 and status='active' and product_id=any($4::text[]) and ((created_at at time zone 'Asia/Baku')::date=$2::date or (created_at at time zone 'Asia/Baku')::date >= $3::date and (created_at at time zone 'Asia/Baku')::date < ($3::date+interval '1 month'))`,[account,today,month+'-01',grants])).rows;
   const lang=(await c.query("select to_regclass('mirpanel_community.team_chat_lang_choice') present")).rows[0].present?(await c.query(`select lang from ${S}team_chat_lang_choice where account_id=$1`,[account])).rows[0]?.lang:null;
   return {products,month,today:summarize(sales.filter(s=>s.sale_day===today)),monthly:summarize(sales.filter(s=>s.sale_day.startsWith(month))),currencies:lang==='hi'?['INR']:lang==='ur'?['PKR']:['INR','PKR']};
  });
  return {...result,exchange:await rates(pool)};
 }
 async function save(actor,target,input){
  if(!['owner','seller'].includes(actor?.role)||actor.role==='seller'&&target&&target!==actor.id)throw denied();
  if(input&&Object.keys(input).some(k=>k!=='items'))throw denied();
  const field=actor.role==='owner'?'sellUsd':'costUsd',col=actor.role==='owner'?'sell':'cost';
  const items=input?.items;if(!Array.isArray(items)||!items.length||items.length>400)throw bad(400,'Paket qiymətlərini seçin.');
  if(items.some(x=>x&&Object.keys(x).some(k=>!['productId','signature',field].includes(k))))throw denied();
  const pool=await ready(),catalog=await loadCatalog();
  return tx(pool,async c=>{
   const {account,grants}=await access(c,actor,target);
   for(const x of items){
    if(!grants.includes(x?.productId))throw denied();
    if(!catalog.products.find(p=>p.id===x.productId)?.plans?.some(p=>signature(p)===x.signature))throw bad(409,'Paket dəyişib.');
    const v=x[field];if(v==null&&col==='sell'||v!=null&&(typeof v!=='number'||!Number.isFinite(v)||v<(col==='sell'?0.01:0)||v>99999999||Number(v.toFixed(2))!==v))throw bad(400,'USD dəyərini iki onluq rəqəmədək yazın.');
    if(!Object.hasOwn(x,field))throw bad(400,'Məbləğ yazın.');
    await c.query(`insert into ${S}seller_plan_prices(account_id,product_id,plan_signature,${col}_usd,${col}_updated_at)
     values($1,$2,$3,$4,clock_timestamp()) on conflict(account_id,product_id,plan_signature)
     do update set ${col}_usd=excluded.${col}_usd,${col}_updated_at=excluded.${col}_updated_at`,[account,x.productId,x.signature,v]);
   }
   return {ok:true};
  });
 }
 async function stock(actor,input){
  const pool=await ready(),fx=await rates(pool),catalog=await loadCatalog();
  const result=await tx(pool,async c=>{
   const {account,grants}=await access(c,actor),p=catalog.products.find(x=>x.id===input.productId),pl=p?.plans?.[input.index];
   if(!grants.includes(input.productId))throw denied();
   if(!pl||pl.active===false||p.active===false||signature(pl)!==input.planSignature)throw bad(409,'Paketi yenidən seçin.');
   const label='team-seller:'+account;
   if(p.id==='netflix'){
    if(!Array.isArray(input.netflixRoomCards)||!input.netflixRoomCards.length)throw bad(400,'Netflix hesabı və otağı seçin.');
    const safe=input.netflixRoomCards.map(({requestId,email,password,name,pin})=>({requestId,email,password,name,pin}));
    if(safe.some(r=>!id(r.requestId)||typeof r.email!=='string'))throw bad(400,'Hesab məlumatları düzgün deyil.');
    const keys=safe.map(r=>crypto.createHmac('sha256',secret).update(JSON.stringify(['netflix-room-account',r.email.trim().toLowerCase()])).digest('hex'));
    const old=(await c.query(`select id,account_key,created_by from ${S}netflix_room_groups where account_key=any($1::text[])`,[keys])).rows;
    if(old.some(g=>g.created_by!==label))throw denied();
    const saved=await saveReadyStock(scoped(c),security,secret,catalog,label,{netflixRoomCards:safe});
    for(const group of saved.netflixBatch?.groupIds||[]){
     const g=(await c.query(`select account_key,created_by from ${S}netflix_room_groups where id=$1`,[group])).rows[0];
     if(g?.created_by===label)await record(c,account,p.id,input.planSignature,'stock','netflix:'+g.account_key,group,fx);
    }
    return saved;
   }
   const saved=await saveReadyStock(scoped(c),security,secret,catalog,label,input);
   const {rows}=await c.query(`select u.id from ${S}ready_stock_units u join ${S}ready_stock_batches b on b.id=u.batch_id where b.id=$1 and b.actor=$2`,[input.requestId,label]);
   for(const unit of rows)await record(c,account,p.id,input.planSignature,'stock','stock:'+unit.id,unit.id,fx);
   return saved;
  },true);
  void Promise.resolve().then(wake).catch(()=>{});return result;
 }
 async function deliver(actor,orderId,input){
  const pool=await ready(),fx=await rates(pool),catalog=await loadCatalog();
  const result=await tx(pool,async c=>{
   const {account,grants}=await access(c,actor);
   const order=(await c.query('select * from public.payment_orders where id=$1 for update',[orderId])).rows[0];
   if(!order||!orderAllowed(order,grants))throw denied();
   const line=deliveryLines(order)[input.line],items=await readyStockOrderItems(c,order),snapshot=items[input.line]??order.checkout_snapshot?.items?.[input.line]??order.checkout_snapshot;
   const product=catalog.products.find(x=>x.id===line?.productId);
   const plan=snapshot?.signature??snapshot?.planSignature;
   const match=product?.plans?.filter(p=>(p.label||p.name)===line?.planName);
   const planKey=typeof plan==='string'?plan:match?.length===1?signature(match[0]):'unpriced';
   const result=await adminDelivery(pool,security,'team-seller:'+account,orderId,input,{productMessage:true,roomStockSecret:secret,transaction:c});
   if(!result.replayed&&line){
    const stock=(await c.query(`select 1 from ${S}ready_stock_units where delivery_id=$1 union all select 1 from ${S}netflix_room_units where delivery_id=$1 limit 1`,[input.requestId])).rowCount;
    if(!stock)await record(c,account,line.productId,planKey,'order','order:'+orderId,orderId,fx);
   }
   return result;
  },true);
  void Promise.resolve().then(wake).catch(()=>{});return result;
 }
 async function orders(actor,tab){
  if(actor?.role!=='seller')throw denied();
  const pool=await getPool();
  return tx(pool,async c=>{
   const {grants}=await access(c,actor),today=date(now());
   const {rows}=await c.query(`select id,order_code,status,completed_at,created_at,product_id,product_title,plan_name,quantity,payment_confirmed,checkout_snapshot,
    to_jsonb(o)->'fulfillment_cancellation' cancellation from public.payment_orders o where
    (o.product_id=any($1::text[]) or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(o.checkout_snapshot->'items')='array'
     then o.checkout_snapshot->'items' else '[]'::jsonb end) x where x->>'productId'=any($1::text[])))
    and (payment_confirmed or status in ('completed','cancelled','canceled','refunded','returned')) order by created_at desc`,[grants]);
   const all=rows.filter(o=>orderAllowed(o,grants)).map(o=>{
    const state=o.cancellation?.full||['cancelled','canceled','refunded','returned','rejected','expired','failed'].includes(o.status)?'cancelled':o.completed_at||o.status==='completed'?'completed':'pending';
    return {id:o.id,code:o.order_code,state,today:state==='completed'&&o.completed_at&&date(o.completed_at)===today,
     lines:deliveryLines(o).map(l=>({title:l.title,plan:l.planName,quantity:l.quantity}))};
   });
   const filters={pending:o=>o.state==='pending',today:o=>o.today,all:()=>true,cancelled:o=>o.state==='cancelled'};
   if(!Object.hasOwn(filters,tab))throw bad(400,'Sifariş bölməsini seçin.');
   return {counts:Object.fromEntries(Object.entries(filters).map(([k,f])=>[k,all.filter(f).length])),items:all.filter(filters[tab]).slice(0,200)};
  });
 }
 return {view,save,stock,deliver,orders};
}

function summarize(rows){
 const result={count:rows.length,unpriced:0,missingRates:0,USD:[0,0,0],INR:[0,0,0],PKR:[0,0,0]};
 for(const r of rows){
  const sell=cents(r.sell_usd),cost=cents(r.cost_usd);
  if(sell===null||cost===null)result.unpriced++;
  if(r.rate_inr==null||r.rate_pkr==null)result.missingRates++;
  const add=(code,rate)=>[sell,cost,sell===null||cost===null?null:sell-cost].forEach((v,i)=>{if(v!==null)result[code][i]+=Math.round(v*rate);});
  add('USD',1);if(r.rate_inr!=null)add('INR',Number(r.rate_inr));if(r.rate_pkr!=null)add('PKR',Number(r.rate_pkr));
 }
 for(const code of ['USD','INR','PKR'])result[code]=result[code].map(amount);
 return result;
}
