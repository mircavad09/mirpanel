import {isoDay} from '../baku-format.mjs';
import crypto from 'node:crypto';
import {poolOperation} from '../database-pool.mjs';
import {ensureSellerBalance,appendSellerBalance} from './seller-balance.mjs';
import {sellerPlanSignature} from './seller-sale-hook.mjs';
import {signature} from '../employee-security.mjs';
import {saveReadyStock} from '../community/ready-stock.mjs';
import {adminUnifiedDelivery,customerStatus,deliveryLines} from '../community/order-delivery.mjs';
import {orderAllowed} from './team-access.mjs';
import {readSellerOrders} from './seller-orders.mjs';
import {liveDeliverySQL} from '../community/delivery-credentials.mjs';
import {closedSellerOrder,sellerDeliveryMessage,sellerOrderSnapshot,sellerAccountFields,updatedSellerAccount,sellerCorrectionDelivery,correctionRequestSeller,replaceSellerDelivery,sellerAssignedElsewhere} from './seller-order-account.mjs';
import {spotifyOwnOrder,spotifyPair,ensureSpotifyClaims,spotifyClaimRows,spotifyVisibility,changeSpotifyClaim,expireSpotifyClaims} from './spotify-two-sellers.mjs';
import {spotifyOrdersChanged} from './seller-order-event.mjs';
import {ensureSpotifyWait,publishSpotifyWait} from './spotify-wait.mjs';

const S='mirpanel_community.', bad=(status,message)=>Object.assign(Error(message),{status});
const id=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x);
const denied=()=>bad(403,'Bu məlumat sizə açıq deyil.');
const date=x=>isoDay.format(x);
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
  await c.query(`update ${S}seller_sales s set status='cancelled' where account_id=$1 and status='active' and (
   source='order' and exists(select 1 from public.payment_orders o where o.id=s.target_id and
    (o.status in ${cancelled} or to_jsonb(o)->'fulfillment_cancellation'->>'full'='true'))
   or source='stock'
   )`,[account]);
 }
const scoped=c=>({connect:async()=>({query:(sql,args)=>/^(begin|commit|rollback)\b/i.test(sql.trim())?Promise.resolve({rows:[],rowCount:0}):c.query(sql,args),release(){}}),query:(...args)=>c.query(...args)});
const sellerOrderRow=`select id,order_code,status,created_at,completed_at,payment_confirmed,product_id,product_title,plan_id,plan_name,quantity,amount,checkout_snapshot,to_jsonb(o)->>'payment_source' payment_source,to_jsonb(o)->>'approved_at' approved_at,to_jsonb(o)->'fulfillment_cancellation' fulfillment_cancellation,to_jsonb(o)->>'fulfillment_hold' fulfillment_hold from public.payment_orders o where id=$1`;
export function createSellerFinance({getPool,loadCatalog,security,secret,wake=()=>{},onDelivered=()=>{},fetchRates=fetch,now=()=>new Date()}){
 let initialized,pendingRates;
 async function tx(pool,fn,stock=false){
  const c=await pool.connect();let released=false;
  const finish=async()=>{await c.query('commit');released=true;c.release();};
  try{await c.query('begin');if(stock)await c.query('select pg_advisory_xact_lock(714025001)');
   const value=await fn(c,finish);if(!released)await finish();return value;
  }catch(e){if(!released)await c.query('rollback');throw e;}finally{if(!released)c.release();}
 }
 async function ready(){
  const pool=await getPool();
  initialized??=tx(pool,async c=>{await c.query("set local lock_timeout='3s'");await c.query('select pg_advisory_xact_lock(92760713)');await c.query(sellerFinanceSchema);await c.query(`update ${S}seller_sales set status='cancelled' where source='stock' and status='active'`);}).catch(e=>{initialized=null;throw e;});
  await initialized;await ensureSpotifyClaims(pool);return pool;
 }
 const rowRates=r=>r?.rate_inr!=null&&r?.rate_pkr!=null?{INR:Number(r.rate_inr),PKR:Number(r.rate_pkr)}:null;
 async function rates(pool){
  if(pendingRates)return pendingRates;
  pendingRates=(async()=>{
   const day=date(now()),snapshot=`select attempted_on::text,rate_inr,rate_pkr from ${S}seller_exchange_rates where id`;
   const old=(await pool.query(snapshot)).rows[0];
   if(old?.attempted_on===day)return rowRates(old);
   let next=null;
   try{const r=await fetchRates('https://open.er-api.com/v6/latest/USD',{signal:AbortSignal.timeout(2500),redirect:'error'}),d=await r.json();
    if(r.ok&&d.result==='success'&&d.base_code==='USD'&&['INR','PKR'].every(k=>Number.isFinite(d.rates?.[k])&&d.rates[k]>0))next={INR:d.rates.INR,PKR:d.rates.PKR};
   }catch{}
   return tx(pool,async c=>{
   await c.query('select pg_advisory_xact_lock(92760714)');
   const latest=(await c.query(snapshot)).rows[0];
   if(latest?.attempted_on>=day)return rowRates(latest);
   await c.query(`insert into ${S}seller_exchange_rates values(true,$1,$2,$3) on conflict(id) do update set attempted_on=excluded.attempted_on,
    rate_inr=coalesce(excluded.rate_inr,seller_exchange_rates.rate_inr),rate_pkr=coalesce(excluded.rate_pkr,seller_exchange_rates.rate_pkr)`,[day,next?.INR??null,next?.PKR??null]);
   return next??rowRates(latest);
   });
  })().finally(()=>{pendingRates=null;});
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
    where account_id=$1 and source='order' and status='active' and product_id=any($4::text[]) and ((created_at at time zone 'Asia/Baku')::date=$2::date or (created_at at time zone 'Asia/Baku')::date >= $3::date and (created_at at time zone 'Asia/Baku')::date < ($3::date+interval '1 month'))`,[account,today,month+'-01',grants])).rows;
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
  const pool=await ready(),catalog=await loadCatalog();
  const result=await tx(pool,async c=>{
   const {account,grants}=await access(c,actor),p=catalog.products.find(x=>x.id===input.productId),pl=p?.plans?.[input.index];
   if(!grants.includes(input.productId))throw denied();
   if(!pl||pl.active===false||p.active===false||signature(pl)!==input.planSignature)throw Object.assign(bad(409,'Paketi yenidən seçin.'),{code:'READY_STOCK_PLAN_CHANGED'});
   const label='team-seller:'+account;
   if(p.id==='netflix'){
    if(!Array.isArray(input.netflixRoomCards)||!input.netflixRoomCards.length)throw bad(400,'Netflix hesabı və otağı seçin.');
    const safe=input.netflixRoomCards.map(({requestId,email,password,name,pin})=>({requestId,email,password,name,pin}));
    if(safe.some(r=>!id(r.requestId)||typeof r.email!=='string'))throw bad(400,'Hesab məlumatları düzgün deyil.');
    return saveReadyStock(scoped(c),security,secret,catalog,label,{netflixRoomCards:safe});
   }
   return saveReadyStock(scoped(c),security,secret,catalog,label,input);
  },true);
  void Promise.resolve().then(wake).catch(()=>{});return result;
 }
 async function deliver(actor,orderId,input){
  if(actor?.role!=='seller')throw denied();
  const pool=await ready(),catalog=await loadCatalog();await ensureSellerBalance(pool);await rates(pool).catch(()=>null);
  const result=await tx(pool,async c=>{
   const {account,grants}=await access(c,actor);
   const order=(await c.query(sellerOrderRow+' for update',[orderId])).rows[0];
   if(!order||!orderAllowed(order,grants)&&!spotifyOwnOrder(order))throw bad(403,'Bu sifariş sizə təyin edilmiş məhsula aid deyil.');
   const info=(await c.query("select to_regclass('mirpanel_community.order_info_requests') rel")).rows[0].rel;
   const line=Number.isInteger(input?.line)?deliveryLines(order)[input.line]:null,snap=sellerOrderSnapshot(order,input?.line);
   if(!line||!grants.includes(line.productId)||!id(input?.requestId)||input.quantity!==1)throw denied();
   const extension=snap?.renewalKind==='existing';
   if(extension&&(input.completeRenewal!==true||input.renewalApplied!==true||['email','password'].some(key=>Object.hasOwn(input,key))))throw denied();
   const records=(await c.query(`select line_index,quantity,actor from ${S}customer_order_deliveries d where order_id=$1 and ${liveDeliverySQL('d')}`,[orderId])).rows;
   const orderStatus=customerStatus(order,records);
   const replay=(await c.query(`select id,message_cipher from ${S}customer_order_deliveries
    where id=$1 and order_id=$2 and line_index=$3 and actor=$4 and quantity=1`,[input.requestId,orderId,input.line,'team-seller:'+account])).rows[0];
   if(replay&&!extension){
    const saved=JSON.parse(security.decryptSecret(replay.message_cipher));
    if(['email','password'].some(key=>Object.hasOwn(input,key)&&(saved[key]??'')!==input[key]))throw bad(409,'Əvvəlki sorğunun məlumatı fərqlidir.');
    return {status:orderStatus,replayed:true};
   }
   if(closedSellerOrder(order)||orderStatus==='completed'){
    if(extension)throw bad(403,'Bu yeniləmə artıq bağlanıb.');
    const d=info&&await sellerCorrectionDelivery(c,order,account,security);
    if(!d||d.line_index!==input.line)throw bad(403,'Bu sifariş artıq bağlanıb.');
    const old=JSON.parse(security.decryptSecret(d.message_cipher));
    if(old.correctionRequestId===input.requestId){
     if(['email','password'].some(key=>Object.hasOwn(input,key)&&old[key]!==input[key]))throw bad(409,'Əvvəlki sorğunun məlumatı fərqlidir.');
     return {status:'completed',replayed:true};
    }
    const request=(await c.query(`select id,update_cipher,updated_at from ${S}order_info_requests where order_id=$1
     and reason='password' and status='customer_updated' and requested_role='seller' order by updated_at desc limit 1 for update`,[orderId])).rows[0];
    if(!request||await correctionRequestSeller(c,orderId)!==account||+new Date(request.updated_at)<=Math.max(+new Date(d.delivered_at),+(new Date(d.replaced_at??0))))throw bad(403,'Bu sifariş artıq bağlanıb.');
    return replaceSellerDelivery(c,security,order,d,request,input,account);
   }
   if(orderStatus!=='preparing')throw bad(403,'Sifariş təhvil gözləmir.');
   const shared=spotifyOwnOrder(order,input.line),mixed=deliveryLines(order).length>1&&spotifyOwnOrder(order);
   const pair=shared?await spotifyPair(c):[];
   if(shared){
    if(!pair.some(member=>member.id===account))throw denied();
    const remaining=deliveryLines(order).reduce((n,l,i)=>n+(spotifyOwnOrder(order,i)?Math.max(0,l.quantity-records.filter(r=>r.line_index===i).reduce((total,row)=>total+Number(row.quantity),0)):0),0);
    await changeSpotifyClaim(c,order,pair,account,remaining>1?'deliver-unit':'deliver');
   }
   const linePattern=mixed?orderId+':'+input.line+':%':null;
   if(await sellerAssignedElsewhere(c,orderId,account,input.line,{ignoreReporter:shared||mixed,productId:mixed?line.productId:null}))throw denied();
   if(info&&(await c.query(`select 1 from ${S}order_info_requests where order_id=$1 and status='waiting_customer' and ($2::text is null or product_line_id like $2 or product_line_id is null)`,[orderId,linePattern])).rowCount)throw bad(403,'Müştərinin cavabı gözlənilir.');
   const stock=snap?.netflixPurchase===true&&line.productId==='netflix';
   if(records.filter(r=>r.line_index===input.line).reduce((n,r)=>n+Number(r.quantity),0)>=line.quantity)throw denied();
   const editedCredentials=['email','password'].filter(key=>Object.hasOwn(input,key));
   if(stock&&editedCredentials.length)throw bad(400,'Hazır stok hesabının giriş məlumatları dəyişdirilə bilməz.');
   const accountFields=stock?{}:sellerAccountFields(order,line,input.line,catalog,security,await updatedSellerAccount(c,orderId,security,info||false,linePattern));
   const credentials=Object.fromEntries(['email','password'].flatMap(key=>editedCredentials.includes(key)?[[key,input[key]]]:accountFields[key]?[[key,accountFields[key]]]:[]));
   const mapped=extension?{requestId:input.requestId,line:input.line,quantity:1,completeRenewal:true,renewalApplied:true}:{requestId:input.requestId,line:input.line,quantity:1,mode:stock?'netflix-stock':'credentials',
    ...(stock?{}:{message:await sellerDeliveryMessage(c,security,line.productId),...credentials,editedCredentials})};
   const delivered=await adminUnifiedDelivery(pool,security,'team-seller:'+account,orderId,mapped,{productMessage:true,roomStockSecret:secret,transaction:c,sellerCatalog:catalog});
   if(!delivered.replayed){
    const hasShop=(await c.query("select to_regclass('mirpanel_community.shop_lines') present")).rows[0].present;
    const saved=hasShop?(await c.query(`select distinct snapshot->>'signature' signature from ${S}shop_lines
     where order_id=$1 and product_id=$2 and ($3::text is null or snapshot->>'lineId'=$3)`,[orderId,line.productId,snap?.lineId??null])).rows:[];
    const plan=(saved.length===1?saved[0].signature:null)??sellerPlanSignature(order,line,input.line,catalog);
    const price=(await c.query(`select (sell_usd*100)::bigint::text cents from ${S}seller_plan_prices
     where account_id=$1 and product_id=$2 and plan_signature=$3`,[account,line.productId,plan])).rows[0]?.cents;
    if(price&&BigInt(price)>0n){
     const credit=await appendSellerBalance(c,{sellerId:account,kind:'order',refKey:'seller-delivery-credit:'+input.requestId,orderId,
      productId:line.productId,planId:plan,quantity:input.quantity,unitCents:price,cents:String(BigInt(price)*BigInt(input.quantity)),
      description:'№ '+order.order_code+' · '+line.title+' · '+line.planName});
     delivered.deliveryCreditCents=credit.replayed?0:Number(price)*input.quantity;
     delivered.sellerBalanceCents=credit.balanceCents;
    }else console.warn('SELLER_PRICE_MISSING');
   }
   if(info&&!delivered.replayed)await c.query(`update ${S}order_info_requests set status='resolved',updated_at=clock_timestamp() where order_id=$1 and status<>'resolved' and ($2::text is null or product_line_id like $2 or product_line_id is null)`,[orderId,linePattern]);
   return delivered;
  },true);
  void Promise.resolve().then(onDelivered).catch(()=>{});return result;
 }
 const pendingOrders=new Map();
 async function orders(actor,tab,filters={}){
  if(actor?.role!=='seller')throw denied();
  if(!['pending','waiting','today','all','cancelled'].includes(tab))throw bad(400,'Sifariş bölməsini seçin.');
  const scope=crypto.createHash('sha256').update(JSON.stringify([actor.id,actor.version,actor.token,tab,filters])).digest('hex');
  if(pendingOrders.has(scope))return pendingOrders.get(scope);
  const task=poolOperation('seller-orders',()=>loadOrders(actor,tab,filters)).finally(()=>pendingOrders.delete(scope));
  pendingOrders.set(scope,task);
  return task;
 }
 async function loadOrders(actor,tab,filters){
  const pool=await ready();
  // Both helpers can acquire a pool client. Do not retain a client while
  // waiting for either: concurrent seller requests can otherwise fill the pool.
  const catalog=await loadCatalog(),exchange=await rates(pool);
  return tx(pool,async(c,releaseSummary)=>{
   const accessScope=await access(c,actor);
   const today=date(now());
   let revision;
   if(filters.probe==='1'){
    // A fresh permission check always precedes the conditional response.
    // Include row changes, removals and time-based Spotify claim expiry.
    const tables=['payment_orders','community_order_owners','community_member_numbers','customer_order_deliveries','order_info_requests','seller_sales','seller_plan_prices','seller_tasks','team_audit_log','team_profiles','team_accounts','team_product_access','team_chat_lang_choice','shop_lines','ready_stock_product_messages','spotify_order_claims'];
    const present=(await c.query(`select relname from pg_class where relnamespace in ('public'::regnamespace,'mirpanel_community'::regnamespace) and relname=any($1::text[]) and relkind='r'`,[tables])).rows;
    const parts=tables.filter(t=>present.some(r=>r.relname===t)).map(t=>`select '${t}' relation,count(*) n,bit_xor(hashtextextended(xmin::text||ctid::text,0)) fingerprint from ${t==='payment_orders'?'public.':S}${t}`);
    if(present.some(r=>r.relname==='spotify_order_claims'))parts.push(`select 'expired',count(*),null::bigint from ${S}spotify_order_claims where deadline_at<=clock_timestamp() or priority_until<=clock_timestamp()`);
    const fingerprint=(await c.query(parts.join(' union all '))).rows;
    const {revision:prior,...query}=filters;
    revision=crypto.createHash('sha256').update(JSON.stringify([actor.id,actor.version,accessScope.grants,tab,query,today,exchange,catalog.products.filter(p=>accessScope.grants.includes(p.id)),fingerprint])).digest('hex');
    if(prior===revision)return {unchanged:true,revision};
   }
   await reconcileSellerSales(c,accessScope.account);
   // Only the authenticated seller HTTP session can receive checkout secrets.
   // Reports and the notification worker use in-process actors without a session token.
   const mayReadAccount=actor.role==='seller'&&typeof actor.token==='string'&&Number.isSafeInteger(actor.version);
   const result=await readSellerOrders(c,{...accessScope,catalog,exchange,today,tab,filters,security:mayReadAccount?security:null,
    releaseSummary,readPage:work=>tx(pool,async client=>{
     const fresh=await access(client,actor);
     if(fresh.grants.length!==accessScope.grants.length||fresh.grants.some(p=>!accessScope.grants.includes(p)))throw denied();
     return work(client);
    })});
   return revision?{...result,revision}:result;
  });
 }
 async function spotifyAction(actor,orderId,action,options={}){
  if(actor?.role!=='seller'||!id(orderId)||!['take','pass','free','wait'].includes(action))throw denied();
  const pool=await ready();
  if(action==='wait')await ensureSpotifyWait(pool);
  const result=await tx(pool,async c=>{
   const {account,grants}=await access(c,actor);
   const order=(await c.query(sellerOrderRow+' for update',[orderId])).rows[0];
   if(!grants.includes('spotify')||!spotifyOwnOrder(order))throw denied();
   const pair=await spotifyPair(c);if(!pair.some(p=>p.id===account))throw denied();
   const lines=deliveryLines(order),indexes=lines.flatMap((line,i)=>spotifyOwnOrder(order,i)?[i]:[]);
   if((await c.query(`select 1 from ${S}customer_order_deliveries where order_id=$1 and line_index=any($4::int[]) and ($2 not in ('take','wait') or actor<>$3) limit 1`,[orderId,action,'team-seller:'+account,indexes])).rowCount)throw denied();
   for(const index of indexes)if(await sellerAssignedElsewhere(c,orderId,account,index,{ignoreReporter:true,productId:lines.length>1?'spotify':null}))throw denied();
   const changed=await changeSpotifyClaim(c,order,pair,account,action,{endsOn:options.endsOn});
   // One date, one notice: the card, the letter and the phone notice are saved together with the date itself.
   if(action==='wait'&&changed.changed)await publishSpotifyWait(c,order,changed.waitUntil);
   return changed;
  });
  if(action!=='take')void spotifyOrdersChanged(pool,[orderId]);
  return result;
 }
 async function expireSpotify(){const pool=await getPool();await ensureSpotifyClaims(pool);const result=await expireSpotifyClaims(pool);void spotifyOrdersChanged(pool,result.rows.map(r=>r.order_id));return result;}
 async function visibleOrderIds(actor,ids,{permitOther=false}={}){
  if(!ids.length)return new Set();
  const pool=await ready();
  return tx(pool,async c=>{
   const {account,grants}=await access(c,actor);
   const {rows}=await c.query(sellerOrderRow.replace('id=$1','id=any($1::uuid[])'),[ids.filter(id)]);
   const own=rows.filter(o=>spotifyOwnOrder(o)),pair=own.length?await spotifyPair(c):[];
   const claims=await spotifyClaimRows(c,own.map(o=>o.id)),at=Date.now();
   return new Set(rows.filter(o=>{
    if(!spotifyOwnOrder(o))return orderAllowed(o,grants);
    const spotify=grants.includes('spotify')&&spotifyVisibility(o,claims.get(o.id),pair,account,at).visible;
    return spotify||permitOther&&deliveryLines(o).some((line,i)=>grants.includes(line.productId)&&!spotifyOwnOrder(o,i));
   }).map(o=>o.id));
  });
 }
 async function spotifyVisible(actor,id){return (await visibleOrderIds(actor,[id])).has(id);}
 return {view,save,stock,deliver,orders,spotifyAction,spotifyVisible,visibleOrderIds,expireSpotify};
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
