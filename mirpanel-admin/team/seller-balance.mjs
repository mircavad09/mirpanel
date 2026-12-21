import {createHash,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {ensureSchema} from '../community/schema-setup.mjs';
import {withDatabaseTransaction} from '../database-pool.mjs';

const S='mirpanel_community.',L=S+'seller_balance_ledger',R=S+'seller_balance_receipts';
const MAX=5*1024*1024;
const DEBIT_REF='adjustment_debit:';
const invalid=(status,message)=>Object.assign(Error(message),{status});
export const balanceId=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x);
const schema=`
create table if not exists ${R}(path text primary key, bytes bytea not null);
create table if not exists ${L}(
 id bigint generated always as identity primary key,
 seller_id uuid not null references ${S}team_accounts(id),
 kind text not null check(kind in ('topup','order','netflix','adjust')),
 amount_cents bigint not null check(amount_cents<>0), balance_after_cents bigint not null,
 ref_key text not null unique, order_id uuid, product_id text, plan_id text,
 quantity int, unit_cents bigint, note text, receipt_path text references ${R}(path),
 actor_id uuid, created_at timestamptz not null default now(),
 description text, request_hash text
);
revoke all on ${L},${R} from public,anon,authenticated;`;
export const ensureSellerBalance=pool=>ensureSchema(pool,'seller-balance-v1',schema,{indexes:[
 [S+'seller_balance_ledger_seller_latest',`create index concurrently if not exists seller_balance_ledger_seller_latest on ${L}(seller_id,id desc)`]
]});
export async function sellerBalanceLock(c,id){
 // PostgreSQL's two-key lock uses int,int. UUIDs use a stable hash within this namespace.
 await c.query('select pg_advisory_xact_lock(715400,hashtext($1::uuid::text))',[id]);
}
export async function appendSellerBalance(c,a){
 await sellerBalanceLock(c,a.sellerId);
 const old=(await c.query(`select seller_id,request_hash,balance_after_cents from ${L} where ref_key=$1`,[a.refKey])).rows[0];
 if(old){
  if(old.seller_id!==a.sellerId||(a.requestHash&&old.request_hash!==a.requestHash&&old.request_hash!==a.legacyRequestHash))throw invalid(409,'Bu təsdiq başqa məlumatla istifadə olunub.');
  return {balanceCents:old.balance_after_cents,replayed:true};
 }
 if(a.kind==='adjust'&&a.refKey.startsWith(DEBIT_REF)){
  // Use the existing adjustment kind and distinguish debits by reference without changing the table.
  const {rows:[current]}=await c.query(`select balance_after_cents from ${L} where seller_id=$1 order by id desc limit 1`,[a.sellerId]);
  if(BigInt(current?.balance_after_cents??0)+BigInt(a.cents)<0n)throw invalid(400,'Balansdan çox silmək olmaz');
 }
 const path=a.receipt?'seller-balance/'+randomUUID()+'.webp':null;
 if(path)await c.query(`insert into ${R}(path,bytes) values($1,$2)`,[path,a.receipt]);
 const {rows:[r]}=await c.query(`insert into ${L}(seller_id,kind,amount_cents,balance_after_cents,ref_key,order_id,product_id,plan_id,quantity,unit_cents,note,receipt_path,actor_id,description,request_hash)
 values($1,$2,$3,coalesce((select balance_after_cents from ${L} where seller_id=$1 order by id desc limit 1),0)+$3::bigint,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
 returning id::text,balance_after_cents`,[a.sellerId,a.kind,a.cents,a.refKey,a.orderId??null,a.productId??null,a.planId??null,a.quantity??null,a.unitCents??null,a.note??null,path,a.actorId??null,a.description??null,a.requestHash??null]);
 return {id:r.id,balanceCents:r.balance_after_cents,replayed:false};
}
export async function recordSellerBalanceDebits(c,order,lines,rel,resolvePlan){
 await c.query('savepoint seller_balance_debits');
 try{
  if(!(await c.query("select to_regclass('mirpanel_community.seller_balance_ledger') present")).rows[0].present)throw Error('SELLER_BALANCE_NOT_READY');
  const {rows}=await c.query(`select d.line_index,
   case when ${rel.netflix?'g.id is not null':'false'} then 'netflix' else 'order' end kind,
   ${rel.netflix?'g.id':'null'} group_id,${rel.generic?'u.plan_signature':'null'} stock_signature,
   t.id seller_id,sum(d.quantity)::int quantity
   from ${S}customer_order_deliveries d
   ${rel.generic?`left join ${S}ready_stock_units u on u.delivery_id=d.id left join ${S}ready_stock_batches b on b.id=u.batch_id`:''}
   ${rel.netflix?`left join ${S}netflix_room_units r on r.delivery_id=d.id left join ${S}netflix_room_groups g on g.id=r.group_id`:''}
   join ${S}team_accounts t on t.id::text=substring(coalesce(
   ${rel.netflix?"case when r.id is not null then g.created_by end,":""}
   ${rel.generic?"substring(b.actor from '^((?:team-seller|seller):[0-9a-f-]{36})$'),":""}
   d.actor) from '^(?:team-seller|seller):([0-9a-f-]{36})$') and t.role='seller'
   where d.order_id=$1 and d.actor !~ '^team-seller:[0-9a-f-]{36}$' group by 1,2,3,4,5 order by 5,1,2,3,4`,[order.id]);
  const charges=new Map(),conflicts=new Set();
  for(const r of rows){
   const line=lines[r.line_index];if(!line)continue;
   const snap=order.checkout_snapshot?.items?.[r.line_index]??order.checkout_snapshot;
   const plan=r.stock_signature??await resolvePlan(line,r.line_index);
   const refKey=r.kind==='netflix'?'netflix:'+order.id+':'+r.group_id:'order:'+order.id+':'+(snap?.lineId??r.line_index);
   const prior=charges.get(refKey);
   if(prior&&(prior.sellerId!==r.seller_id||prior.planId!==plan||prior.productId!==line.productId)){conflicts.add(refKey);continue;}
   if(prior){prior.quantity+=r.quantity;continue;}
   charges.set(refKey,{refKey,sellerId:r.seller_id,kind:r.kind,orderId:order.id,productId:line.productId,planId:plan,quantity:r.quantity,
    description:r.kind==='order'?'№ '+String(order.order_code??'—')+' · '+String(line.productTitle??line.title??order.product_title??line.productId)+' · '+String(line.planName??'—'):null});
  }
  for(const a of [...charges.values()].sort((x,y)=>x.sellerId.localeCompare(y.sellerId))){
   if(conflicts.has(a.refKey)){console.warn('SELLER_BALANCE_SOURCE_AMBIGUOUS');continue;}
   const p=(await c.query(`select (sell_usd*100)::bigint::text cents from ${S}seller_plan_prices where (account_id,product_id,plan_signature)=($1,$2,$3)`,[a.sellerId,a.productId,a.planId])).rows[0];
   if(!p?.cents||BigInt(p.cents)<=0n){console.warn('SELLER_PRICE_MISSING');continue;}
   if(a.kind==='netflix')a.description=a.quantity+' otaq satıldı · '+a.quantity+' × $'+(Number(p.cents)/100).toFixed(2);
   await appendSellerBalance(c,{...a,unitCents:p.cents,cents:String(-BigInt(p.cents)*BigInt(a.quantity))});
  }
 }catch(error){await c.query('rollback to savepoint seller_balance_debits');console.warn('SELLER_BALANCE_DEBIT_FAILED',error.code||error.name);}
 finally{await c.query('release savepoint seller_balance_debits');}
}
export async function encodeSellerReceipt(input,mime){
 if(typeof input!=='string'||input.length>Math.ceil(MAX/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(input))throw invalid(400,'Qəbz JPG, PNG və ya WebP olmalı və 5 MB-ı keçməməlidir.');
 const bytes=Buffer.from(input,'base64');if(bytes.length>MAX)throw invalid(413,'Qəbz maksimum 5 MB ola bilər.');
 try{
  const sharp=createRequire(import.meta.url)('../../receipt-worker/node_modules/sharp');
  const image=sharp(bytes,{limitInputPixels:16000000,failOn:'warning'}),meta=await image.metadata();
  if(({jpeg:'image/jpeg',png:'image/png',webp:'image/webp'})[meta.format]!==mime||!['image/jpeg','image/png','image/webp'].includes(mime)||meta.pages>1)throw Error();
  return await image.rotate().resize({width:1600,height:1600,fit:'inside',withoutEnlargement:true}).webp({quality:80}).toBuffer();
 }catch{throw invalid(400,'Qəbz etibarlı JPG, PNG və ya WebP şəkli deyil.');}
}
export function createSellerBalance({getPool,enqueueTopUp,encode=encodeSellerReceipt,log=console.warn}){
 const ready=async()=>{const pool=await getPool();await ensureSellerBalance(pool);return pool;};
 async function seller(c,id){
  if(!balanceId(id))throw invalid(400,'Satıcını seçin.');
  const a=(await c.query(`select id,gmail from ${S}team_accounts where id=$1 and role='seller'`,[id])).rows[0];
  if(!a)throw invalid(404,'Satıcı tapılmadı.');return a;
 }
 return {ready,async topup(id,input,actorName='Admin'){
  const amount=String(input?.amount??''),note=String(input?.note??'').trim();
  if(!balanceId(input?.requestId)||!/^\d{1,5}(?:\.\d{1,2})?$/.test(amount)||Number(amount)<=0||Number(amount)>10000||note.length>300)throw invalid(400,'Məbləği (maksimum $10000) və qeydi yoxlayın.');
  const cents=Math.round(Number(amount)*100),refKey='topup:'+input.requestId.toLowerCase();
  const receipt=await encode(input.receipt,input.mime);
  const hash=mail=>createHash('sha256').update(JSON.stringify([id,cents,note,mail,input.mime])).update(input.receipt).digest('hex');
  const {movement,hasAddress}=await withDatabaseTransaction(await ready(),async c=>{
   const account=await seller(c,id),saved=await appendSellerBalance(c,{sellerId:account.id,cents,kind:'topup',refKey,note,receipt,requestHash:hash(true),legacyRequestHash:hash(false)});
   if(!saved.replayed)await c.query(`insert into ${S}team_audit_log(actor_login,actor_role,action,target,detail,idempotency_key)
    values('owner','owner','seller.balance_topup',$1,$2,$3)`,[account.id,{cents,ledgerId:saved.id,actorName,reason:note||'Qeyd verilməyib'},refKey]);
   return {movement:saved,hasAddress:!!account.gmail?.trim()};
  });
  const emailStatus=hasAddress&&!movement.replayed?'pending':'not_requested';
  if(emailStatus==='pending')void Promise.resolve().then(()=>enqueueTopUp?.({
   sellerId:id,amount:(cents/100).toFixed(2),newBalance:(Number(movement.balanceCents)/100).toFixed(2),receiptImage:receipt
  })).catch(()=>log('SELLER_BALANCE_NOTIFICATION_FAILED'));
  return {...movement,emailStatus};
 },async debit(id,input,actorName='Admin'){
  const amount=String(input?.amount??''),description=String(input?.reason??'').trim();
  if(!balanceId(input?.requestId)||!/^\d{1,13}(?:\.\d{1,2})?$/.test(amount)||description.length>300)throw invalid(400,'Məbləği və səbəbi yoxlayın.');
  const [whole,fraction='']=amount.split('.');
  const cents=BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0'));
  if(cents<=0n)throw invalid(400,'Məbləği və səbəbi yoxlayın.');
  const refKey=DEBIT_REF+input.requestId.toLowerCase();
  const requestHash=createHash('sha256').update(JSON.stringify([id,String(cents),description])).digest('hex');
  return withDatabaseTransaction(await ready(),async c=>{
   const account=await seller(c,id);
   const saved=await appendSellerBalance(c,{sellerId:account.id,cents:String(-cents),kind:'adjust',refKey,description,requestHash});
   if(!saved.replayed)await c.query(`insert into ${S}team_audit_log(actor_login,actor_role,action,target,detail,idempotency_key)
    values('owner','owner','seller.balance_debit',$1,$2,$3)`,[account.id,{cents:String(-cents),ledgerId:saved.id,actorName,reason:description||'Qeyd verilməyib'},refKey]);
   return saved;
  });
 },async ownerSummary(){
  const pool=await ready();
  const {rows}=await pool.query(`select a.id,coalesce(l.balance_after_cents,0) balance from ${S}team_accounts a
   left join lateral(select balance_after_cents from ${L} where seller_id=a.id order by id desc limit 1) l on true where a.role='seller'`);
  return {balances:Object.fromEntries(rows.map(r=>[r.id,r.balance]))};
 },async history(id,{page=1,kind='all'}={}){
  page=Number(page);if(!Number.isSafeInteger(page)||page<1||page>10000||!['all','topup','order','netflix','adjustment_debit'].includes(kind))throw invalid(400,'Süzgəc düzgün deyil.');
  const pool=await ready();await seller(pool,id);
  const [summary,list]=await Promise.all([
   pool.query(`select coalesce((select balance_after_cents from ${L} where seller_id=$1 order by id desc limit 1),0) balance,
     coalesce(sum(amount_cents) filter(where amount_cents>0),0) added,
     coalesce(-sum(amount_cents) filter(where amount_cents<0),0) deducted
    from ${L} where seller_id=$1 and created_at>=date_trunc('month',now() at time zone 'Asia/Baku') at time zone 'Asia/Baku'`,[id]),
   pool.query(`select id::text,case when kind='adjust' and starts_with(ref_key,$4) then 'adjustment_debit' else kind end kind,
    amount_cents,balance_after_cents,description,note,(receipt_path is not null) has_receipt,created_at
    from ${L} l where seller_id=$1 and ($2='all' or kind=$2 or ($2='adjustment_debit' and kind='adjust' and starts_with(ref_key,$4)))
    order by l.id desc limit 51 offset $3`,[id,kind,(page-1)*50,DEBIT_REF])
  ]);
  return {...summary.rows[0],rows:list.rows.slice(0,50),more:list.rows.length>50,page};
 },async receipt(id,actor){
  if(!/^\d{1,18}$/.test(id||''))throw invalid(404,'Qəbz tapılmadı.');
  const pool=await ready();
  const r=(await pool.query(`select r.bytes from ${L} l join ${R} r on r.path=l.receipt_path
   where l.id=$1 and ($2::boolean or l.seller_id=$3::uuid)`,[id,actor.role==='owner',actor.id??null])).rows[0];
  if(!r)throw invalid(actor.role==='owner'?404:403,'Qəbz sizə açıq deyil.');
  return r.bytes;
 }};
}
