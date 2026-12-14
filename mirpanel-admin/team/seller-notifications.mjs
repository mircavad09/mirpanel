import {createHash,randomUUID} from 'node:crypto';
import {inventoryAvailability} from '../../inventory-availability.mjs';
import {epinbyPlan} from '../../epinby-product.mjs';
import {planKey} from '../payment-profit.mjs';
import {signature} from '../employee-security.mjs';
import {bakuDate} from '../payment-order-lifecycle.mjs';
import {ensureSchema} from '../community/schema-setup.mjs';
import {cleanSellerLabel,sellerEmailPattern,sellerImage,sellerNoticeMail} from './seller-notice-email.mjs';

const S='mirpanel_community.', table=S+'seller_notifications';
const schema=`create table if not exists ${table}(
 key text primary key, seller_id uuid,
 kind text not null, status text not null, created_at timestamptz not null default now(),
 sent_at timestamptz, payload jsonb not null default '{}', reason text,
 next_at timestamptz not null default now(), claimed_at timestamptz, attempts int not null default 0)`;
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const ownerAddress=`exists(select 1 from ${S}owner_identity o where lower(trim(o.verified_email))=lower(trim(a.gmail)))`;
const sellerSkip=a=>!a||a.role!=='seller'?'NOT_SELLER':a.blocked?'ACCOUNT_BLOCKED':
 !sellerEmailPattern.test(a.gmail||'')?'EMAIL_MISSING':a.owner_address?'OWNER_ADDRESS':a.shared_address?'EMAIL_NOT_UNIQUE':null;
const sellerFields=`a.id,a.role,a.blocked,a.gmail,a.login,${ownerAddress} owner_address,
 exists(select 1 from ${S}team_accounts other where other.id<>a.id and lower(trim(other.gmail))=lower(trim(a.gmail))) shared_address`;

export function sellerStockObservations(catalog,inventory,ready,netflixRooms){
 const ledger=new Map(inventory.map(row=>[row.productId,row]));
 return catalog.products.flatMap(p=>{
  if(p.active===false)return [];
  const row=ledger.get(p.id);
  const state=inventoryAvailability(p,row);
  if(state.salesDisabled)return [];
  const result=[];let sharedNetflix=false;
  for(const [i,plan] of (p.plans||[]).entries()){
   const availability=state.plans[i];
   if(!availability?.active)continue;
   const netflix=p.id==='netflix'&&!plan.durationDays&&[1,3,6].includes(Number(plan.durationMonths??plan.months));
   const supplier=epinbyPlan(p,plan)||p.supplier?.provider==='epinby'||plan.supplier?.provider==='epinby';
   const supplierStock=availability.supplierStock;
   let count=ready.get(p.id)?.[i]?.ready,stockKey=[planKey(plan,i),signature(plan)];
   if(netflix){
    if(sharedNetflix||netflixRooms===null)continue;
    sharedNetflix=true;count=netflixRooms;stockKey=['rooms'];
   }else if(supplier){
    if(!['available','out'].includes(supplierStock?.status))continue;
    count=supplierStock.status==='out'?0:supplierStock.count;
    if(Number.isInteger(availability.available)&&Number.isInteger(count))count=Math.min(count,availability.available);
   }else if(row&&availability.tracked){
    count=availability.available;
   }
   if(!Number.isSafeInteger(count)||count<0)continue;
   result.push({stockKey:hash([p.id,stockKey]),productId:p.id,product:cleanSellerLabel(netflix?'Netflix':p.title||p.name),plan:cleanSellerLabel(netflix?'Rooms':plan.label||plan.name),count});
  }
  return result;
 });
}

export function createSellerNotifications({pool,send,readStock,readRegistry,now=()=>new Date(),log=console.warn}){
 let timer,running,delivering,observing;
 const ready=()=>ensureSchema(pool,'seller-notifications-v1',schema);
 async function enqueue(db,seller,kind,key,payload,reason=sellerSkip(seller)){
  await db.query(`insert into ${table}(seller_id,kind,key,status,reason,payload)
   values($1,$2,$3,$4,$5,$6) on conflict(key) do nothing`,[seller.id,kind,key,reason?'skipped':'queued',reason,reason?{}:payload]);
 }
 async function recipients(db,productId){
  return (await db.query(`select ${sellerFields} from ${S}team_accounts a
    join ${S}team_product_access p on p.account_id=a.id where a.role='seller' and p.product_id=$1`,[productId])).rows;
 }
 async function observeStock(){
  const data=await readStock();
  const db=await pool.connect();
  try{
   await db.query('begin');
   if(!(await db.query('select pg_try_advisory_xact_lock(715321,202612) locked')).rows[0].locked){await db.query('rollback');return;}
   const sampledAt=data.observedAt||now().toISOString();
   const items=new Map(data.items.map(item=>['stock-state:'+item.stockKey,item]));
   const rows=(await db.query(`select key,payload from ${table} where key=any($1::text[])`,[[...items.keys()]])).rows;
   const previous=new Map(rows.map(row=>[row.key,row.payload]));
   const changes=[];
   for(const [key,item] of items){
    const prior=previous.get(key);
    if(prior?.sampledAt>=sampledAt)continue;
    changes.push({key,count:item.count,sampledAt});
    if(!(prior?.count>0&&item.count===0))continue;
    const event={productId:item.productId,product:item.product,plan:item.plan};
    for(const seller of await recipients(db,item.productId)){
     await enqueue(db,seller,'stock','stock:'+hash([seller.id,item.stockKey,sampledAt]),event);
    }
   }
   if(changes.length)await db.query(`insert into ${table}(kind,key,status,payload)
     select 'stock-state',x->>'key','observed',x-'key' from jsonb_array_elements($1::jsonb) x
     on conflict(key) do update set payload=excluded.payload`,[JSON.stringify(changes)]);
   await db.query('commit');
  }catch(e){await db.query('rollback').catch(()=>{});throw e;}
  finally{db.release();}
 }
 async function queueExpiring(){
  const date=now(),day=bakuDate(date);
  const hour=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Baku',hour:'2-digit',hourCycle:'h23'}).format(date);
  if(hour!=='10')return;
  const sellers=await recipients(pool,'netflix');
  if(!sellers.length)return;
  const pending=await pool.query(`select seller_id from ${table} where key=any($1::text[])`,[sellers.map(a=>'expiry:'+a.id+':'+day)]);
  const existing=new Set(pending.rows.map(row=>row.seller_id));
  if(sellers.every(s=>existing.has(s.id)))return;
  const {accounts}=await readRegistry(day);
  if(!accounts.some(a=>a.endsOn===day&&sellerEmailPattern.test(a.email||'')))return;
  for(const seller of sellers)if(!existing.has(seller.id))await enqueue(pool,seller,'expiry','expiry:'+seller.id+':'+day,{productId:'netflix',day});
 }
 async function sendSellerBalanceTopUp({sellerId,amount,newBalance,receiptImage}){
  if(!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(sellerId||''))throw Error('SELLER_NOTICE_ACCOUNT');
  const money=value=>{
   const raw=String(value??'');
   if(!/^-?\d{1,9}(?:\.\d{1,2})?$/.test(raw))throw Error('SELLER_NOTICE_AMOUNT');
   return Number(raw).toFixed(2);
  };
  const added=money(amount),balance=money(newBalance);
  if(Number(added)<=0)throw Error('SELLER_NOTICE_AMOUNT');
  // The future caller supplies an already-redacted receipt, never a bank URL.
  const receipt=receiptImage==null?null:sellerImage(receiptImage,'seller-receipt',3*1024*1024);
  if(receiptImage!=null&&!receipt)throw Error('SELLER_NOTICE_RECEIPT');
  await ready();
  const seller=(await pool.query(`select ${sellerFields} from ${S}team_accounts a where a.id=$1`,[sellerId])).rows[0];
  const key='balance:'+randomUUID();
  const reason=sellerSkip(seller);
  await enqueue(pool,seller||{id:sellerId},'balance',key,{amount:added,newBalance:balance,receipt},reason);
  return {key,status:reason?'skipped':'queued'};
 }
 const close=(key,status,reason=null)=>pool.query(`update ${table} set status=$2,reason=$3,
  sent_at=case when $2='sent' then now() else null end,payload='{}' where key=$1`,[key,status,reason]);
 async function delivery(){
  await pool.query(`update ${table} set status='uncertain',reason='STALE_SENDING',payload='{}'
    where status='sending' and claimed_at<now()-interval '2 minutes'`);
  const profiles=(await pool.query(`select to_regclass('${S}team_profiles') present`)).rows[0].present;
  let registry;
  for(let i=0;i<10;i++){
   const job=(await pool.query(`with due as(select key from ${table} where status='queued' and next_at<=now()
    order by created_at,key for update skip locked limit 1)
    update ${table} q set status='sending',claimed_at=now(),attempts=attempts+1
    from due where due.key=q.key returning q.*`)).rows[0];
   if(!job)return;
   try{
    const event=job.payload;
    const seller=(await pool.query(`select ${sellerFields},${profiles?'p.first_name,p.last_name,p.avatar':'null first_name,null last_name,null avatar'},
      ($2::text is null or exists(select 1 from ${S}team_product_access access where access.account_id=a.id and access.product_id=$2)) allowed
      from ${S}team_accounts a ${profiles?`left join ${S}team_profiles p on p.account_id=a.id`:''} where a.id=$1`,
     [job.seller_id,event.productId||null])).rows[0];
    const reason=sellerSkip(seller)||(!seller?.allowed?'PRODUCT_ACCESS_REVOKED':null);
    if(reason){await close(job.key,'skipped',reason);continue;}
    if(job.kind==='expiry'){
     if(bakuDate(now())!==event.day){await close(job.key,'skipped','EXPIRY_DAY_PASSED');continue;}
     registry??=await readRegistry(event.day);
     const {accounts}=registry;
     event.accounts=accounts.filter(a=>a.endsOn===event.day&&sellerEmailPattern.test(a.email||'')).map(a=>({account:a.email,rooms:Number(a.rooms)||0}));
     if(!event.accounts.length){await close(job.key,'skipped','NO_EXPIRING_ACCOUNTS');continue;}
    }
    const message=sellerNoticeMail(job.kind,event,seller);
    const result=await send('order',{...message,idempotencyKey:'seller-notification:'+job.key});
    if(!result?.id)throw Object.assign(Error('SELLER_NOTICE_NO_ACCEPTANCE'),{deliveryDisposition:'uncertain'});
    await close(job.key,'sent');
   }catch(e){
    const code=/^[A-Z_]{1,50}$/.test(e.deliveryCode||'')?e.deliveryCode:'SELLER_NOTICE_FAILED';
    log('SELLER_NOTIFICATION_SEND_FAILED',job.kind,code);
    if(e.deliveryDisposition==='retry'&&job.attempts<6){
     const delay=Math.max(1000,Number(e.retryAfterMs)||2000);
     await pool.query(`update ${table} set status='queued',reason=$2,next_at=now()+$3::bigint*interval '1 millisecond',
      attempts=attempts-case when $4 then 1 else 0 end where key=$1`,[job.key,code,delay,e.providerNotCalled===true]);
     return;
    }
    await close(job.key,e.deliveryDisposition==='uncertain'?'uncertain':'failed',code);
   }
  }
 }
 const dispatch=()=>delivering??=ready().then(delivery).finally(()=>{delivering=null;});
 const observe=()=>observing??=ready().then(async()=>{
  const {rows:[enabled]}=await pool.query(`select to_regclass('${S}team_accounts') accounts,to_regclass('${S}team_product_access') access`);
  if(!enabled.accounts||!enabled.access)return;
  for(const [kind,work] of [['stock',observeStock],['expiry',queueExpiring]]){
   try{await work();}catch{log('SELLER_NOTIFICATION_OBSERVE_FAILED',kind);}
  }
 }).finally(()=>{observing=null;});
 const wake=()=>running??=observe().then(dispatch).catch(()=>log('SELLER_NOTIFICATION_WORKER_FAILED')).finally(()=>{running=null;});
 return {observe,dispatch,wake,sendSellerBalanceTopUp,start(){if(timer)return;timer=setInterval(wake,30000);timer.unref?.();void wake();}};
}
