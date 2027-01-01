import {hourOfDay} from '../baku-format.mjs';
import {createHash,randomUUID} from 'node:crypto';
import {inventoryAvailability} from '../../inventory-availability.mjs';
import {epinbyPlan} from '../../epinby-product.mjs';
import {planKey} from '../payment-profit.mjs';
import {signature} from '../employee-security.mjs';
import {bakuDate} from '../payment-order-lifecycle.mjs';
import {ensureSchema} from '../community/schema-setup.mjs';
import {subscribeSellerStock} from '../community/seller-stock-events.mjs';
import {readyDeliverySnapshot} from '../community/ready-stock-availability.mjs';
import {customerStatus,deliveryLines,deliveryRecords} from '../community/order-delivery.mjs';
import {cleanSellerLabel,sellerEmailPattern,sellerImage,sellerNoticeMail} from './seller-notice-email.mjs';
import {disabledNotice,notificationFlags,OWNER_NOTIFY_ID} from './team-settings.mjs';
import {ensureSpotifyClaims,openSpotifyPriority,spotifyDateWaiting,spotifyOwnLine,spotifyOwnOrder,spotifyPair,spotifyClaimRows,spotifyVisibility} from './spotify-two-sellers.mjs';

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

export function sellerStockInterval(value){
 const parsed=Number(value);
 return Number.isSafeInteger(parsed)&&parsed>0?Math.min(2147483647,Math.max(120000,parsed)):300000;
}
export async function readSellerStockSnapshot(db,relations,catalog,{supplierStock,now=()=>new Date()}={}){
 const observedAt=now().toISOString();
 const {rows:[snapshot]}=await db.query(`select public.inventory_snapshot() inventory,
  ${relations.netflix&&relations.independent_netflix?`case when exists(select 1 from mirpanel_community.ready_stock_sales_products where product_id='netflix')
   then (select count(*)::int from mirpanel_community.netflix_room_sellable) end`:'null'} netflix_count`);
 const inventory=snapshot.inventory;
 const ready=await readyDeliverySnapshot(db,catalog,{includeNetflix:false,notificationRelations:relations});
 const decorated=supplierStock?.decorate(catalog,inventory)??inventory;
 const rooms=relations.netflix?snapshot.netflix_count??inventory.find(row=>row.productId==='netflix')?.available??null:null;
 return {observedAt,items:sellerStockObservations(catalog,decorated,ready,rooms)};
}
export function createSellerNotifications({pool,send,loadCatalog,readStock,readRegistry,now=()=>new Date(),log=console.warn,
 stockCheckMs,clock={setTimeout,clearTimeout,setInterval,clearInterval}}){
 let started=false,observing,delivering,expiryRun,returnRun,initializing,metadata,hasSellers=false,expiryDay;
 let stockTimer,eventTimer,expiryTimer,dispatchTimer,dispatchAt=Infinity,unsubscribe,dirtyQueue=false;
 let databaseTail=Promise.resolve();
 const ready=()=>ensureSchema(pool,'seller-notifications-v1',schema);
 function withClient(work){
  const result=databaseTail.then(async()=>{
   let db=await pool.connect(),discard;
   const outside=async call=>{db.release();db=null;try{return await call();}finally{db=await pool.connect();}};
   try{return await work({query:(...args)=>db.query(...args)},()=>{discard=true;},outside);}
   catch(e){if(e.discardClient)discard=e;throw e;}
   finally{db?.release(discard);}
  });
  databaseTail=result.catch(()=>{});
  return result;
 }
 const refreshPresence=async db=>{
  hasSellers=metadata.accounts&&(await db.query(`select exists(select 1 from ${S}team_accounts where role='seller') present`)).rows[0].present;
 };
 const initialize=()=>initializing??=(async()=>{
  await ready();
  await withClient(async db=>{
   metadata??=(await db.query(`select to_regclass('${S}team_accounts') accounts,to_regclass('${S}team_profiles') profiles,
     to_regclass('${S}netflix_room_sellable') netflix,to_regclass('${S}ready_stock_plans') ready_plans,
     to_regclass('${S}ready_stock_management') management,to_regclass('${S}ready_stock_sales_products') independent_netflix`)).rows[0];
   await refreshPresence(db);
   const {rows:[queue]}=await db.query(`with stale as (
    update ${table} set status='uncertain',reason='STALE_SENDING',payload='{}'
    where status='sending' and claimed_at<now()-interval '2 minutes')
    select min(next_at) filter(where status='queued') due,
     min(claimed_at+interval '2 minutes') filter(where status='sending' and claimed_at>=now()-interval '2 minutes') recovery
    from ${table} where status in ('queued','sending')`);
   if(queue.due)requestDispatch(Math.max(0,Date.parse(queue.due)-Date.now()));
   if(queue.recovery){
    const handle=clock.setTimeout(()=>void recoverSending(),Math.max(0,Date.parse(queue.recovery)-Date.now()));
    handle?.unref?.();
   }
  });
 })().catch(e=>{initializing=null;throw e;});
 async function recoverSending(){
  if(!started)return;
  try{await withClient(db=>db.query(`update ${table} set status='uncertain',reason='STALE_SENDING',payload='{}'
   where status='sending' and claimed_at<=now()-interval '2 minutes'`));}
  catch{log('SELLER_NOTIFICATION_RECOVERY_FAILED');}
 }
 function requestDispatch(delay=0){
  dirtyQueue=true;
  if(!started)return;
  const at=now().getTime()+delay;
  if(at>=dispatchAt)return;
  if(dispatchTimer)clock.clearTimeout(dispatchTimer);
  dispatchAt=at;
  dispatchTimer=clock.setTimeout(()=>{
   dispatchAt=Infinity;dispatchTimer=null;
   if(delivering){void delivering.finally(()=>{if(dirtyQueue)requestDispatch();}).catch(()=>{});return;}
   return dispatch()?.catch(()=>{log('SELLER_NOTIFICATION_WORKER_FAILED');requestDispatch(30000);});
  },delay);
  dispatchTimer?.unref?.();
 }
 async function enqueue(db,seller,kind,key,payload,reason=sellerSkip(seller),nextAt=null){
  const result=await db.query(`insert into ${table}(seller_id,kind,key,status,reason,payload,next_at)
   values($1,$2,$3,$4,$5,$6,coalesce($7,now())) on conflict(key) do nothing`,[seller.id,kind,key,reason?'skipped':'queued',reason,reason?{}:payload,nextAt?new Date(nextAt):null]);
  if(result.rowCount&&reason&&(kind==='order'||kind==='test'))log('SELLER_NOTIFICATION_FAILED kind='+kind+' code='+reason);
  return !reason&&result.rowCount>0;
 }
 async function recipients(db,productId){
  return (await db.query(`select ${sellerFields} from ${S}team_accounts a
    join ${S}team_product_access p on p.account_id=a.id where a.role='seller' and p.product_id=$1`,[productId])).rows;
 }
 async function alertRecipient(db,seller,kind){
  if(!seller||seller.blocked||!['seller','staff','owner'].includes(seller.role))return {reason:'ACCOUNT_INELIGIBLE'};
  if(!(await db.query("select to_regclass('mirpanel_community.team_notify_settings') as name")).rows[0].name)return {reason:'EMAIL_NOT_VERIFIED'};
  const alert=(await db.query(`select coalesce(case when s.account_id=$2 then
    (select verified_email from ${S}owner_identity where id=true) end,s.email) as gmail,
    s.email_verified_at,s.notify_order,s.notify_stock,s.notify_expiry,s.stock_threshold,
   exists(select 1 from ${S}owner_identity o where lower(trim(o.verified_email))=lower(trim(s.email))) owner_address,
   (exists(select 1 from ${S}team_notify_settings n where n.account_id<>s.account_id and n.email_verified_at is not null and lower(trim(n.email))=lower(trim(s.email))) or
    exists(select 1 from ${S}team_accounts a where a.id<>s.account_id and lower(trim(a.gmail))=lower(trim(s.email)))) shared_address
   from ${S}team_notify_settings s where s.account_id=$1`,[seller.id,OWNER_NOTIFY_ID])).rows[0];
  if(notificationFlags[kind]&&!alert?.[notificationFlags[kind]]){
   log(disabledNotice(kind));return {reason:kind==='order'?'ORDER_ALERT_DISABLED':'NOTIFY_DISABLED'};
  }
  if((seller.role!=='owner'&&!alert?.email_verified_at)||!sellerEmailPattern.test(alert?.gmail||''))return {reason:'EMAIL_NOT_VERIFIED'};
  if(seller.role!=='owner'&&(alert.owner_address||seller.owner_address))return {reason:'OWNER_ADDRESS'};
  if(alert.shared_address)return {reason:'EMAIL_NOT_UNIQUE'};
  return {seller:{...seller,gmail:alert.gmail},threshold:alert.stock_threshold};
 }
 async function enqueueNewOrder({orderId,epointId}){
  await initialize();
  const hasSpotify=await withClient(async db=>(await db.query(`select product_id='spotify' or checkout_snapshot @> '{"items":[{"productId":"spotify"}]}'::jsonb present from public.payment_orders where id=${epointId?"(select order_id from mirpanel_community.epoint_purchases where id=$1 and paid_at is not null)":'$1'}`,[epointId||orderId])).rows[0]?.present);
  if(hasSpotify)await ensureSpotifyClaims(pool);
  await withClient(async db=>{
   if(!metadata.accounts)return;
   const team=(await db.query(`select ${sellerFields} from ${S}team_accounts a where a.role='staff' and not a.blocked`)).rows;
   team.push({id:OWNER_NOTIFY_ID,role:'owner',login:'Admin'});
   const order=(await db.query(`select o.id,o.order_code,o.created_at,o.status,o.payment_confirmed,o.product_id,
    o.product_title,o.plan_name,o.quantity,o.amount,o.checkout_snapshot,to_jsonb(o)->>'payment_source' payment_source,to_jsonb(o)->>'approved_at' approved_at,
    to_jsonb(o)->>'fulfillment_hold' fulfillment_hold,
    to_jsonb(o)->'fulfillment_cancellation' fulfillment_cancellation
    from public.payment_orders o where o.id=${epointId?
     "(select order_id from mirpanel_community.epoint_purchases where id=$1 and paid_at is not null)":'$1'}`,
   [epointId||orderId])).rows[0];
   if(!order||order.checkout_snapshot?.epointPayment?.fulfillmentHold)return;
   const records=await deliveryRecords(db,[order.id]);
   if(customerStatus(order,records)!=='preparing')return;
   const lines=deliveryLines(order);
   const paired=hasSpotify&&spotifyOwnOrder(order);
   if(paired)await openSpotifyPriority(db,order);
   const pair=paired?await spotifyPair(db):[],claim=paired?(await spotifyClaimRows(db,[order.id])).get(order.id):null;
   const primary=pair.find(p=>p.login==='hammad'),queuedAt=now().getTime();
   for(const [index,line] of lines.entries()){
    const delivered=records.filter(r=>r.line_index===index).reduce((total,r)=>total+Number(r.quantity),0);
    if(!line.productId||delivered>=line.quantity)continue;
    const payload={productId:line.productId,product:cleanSellerLabel(line.title),plan:cleanSellerLabel(line.planName),
     quantity:line.quantity,orderNo:order.order_code,createdAt:order.created_at};
    const shared=paired&&spotifyOwnOrder(order,index);
    for(const seller of [...await recipients(db,line.productId),...team]){
     const member=shared&&seller.role==='seller'?pair.find(p=>p.id===seller.id):null;
     if(shared&&seller.role==='seller'&&!member)continue;
     const meta=member?{spotifyOrder:order.id,spotifyLine:index}:null;
     const nextAt=member?.login==='sultan'&&primary?claim?.priorityUntil:null;
     const key='order:'+seller.id+':'+order.id+(member?':spotify-own':lines.length>1?':'+index:'');
     const {reason}=await alertRecipient(db,seller,'order');
     if(reason&&seller.role!=='seller')continue;
     if(await enqueue(db,seller,'order',key,{...payload,...meta},reason??null,nextAt))requestDispatch(nextAt?Math.max(0,nextAt-queuedAt):0);
    }
   }
  });
 }
 // The date of "Not expired yet" has come: the usual order notice, once per date. The mark is kept in the claim
 // itself, so a restart neither loses the notice nor repeats it.
 async function spotifyReturned(){
  await initialize();
  if(!metadata.accounts)return;
  await ensureSpotifyClaims(pool);
  const queued=await withClient(async(db,discard)=>{
   let count=0;
   try{
    await db.query('begin');
    const {rows}=await db.query(`select order_id,wait_until::text as day,permanent,only_seller from ${S}spotify_order_claims
     where wait_until is not null and not delivered and wait_until<=(clock_timestamp() at time zone 'Asia/Baku')::date and returned_on is distinct from wait_until
     order by wait_until limit 50 for update skip locked`);
    const pair=rows.length?await spotifyPair(db):[];
    for(const row of rows){
     const order=(await db.query(`select id,order_code,created_at,status,completed_at,payment_confirmed,product_id,product_title,plan_name,quantity,checkout_snapshot,
      to_jsonb(o)->'fulfillment_cancellation' fulfillment_cancellation,to_jsonb(o)->>'fulfillment_hold' fulfillment_hold from public.payment_orders o where id=$1`,[row.order_id])).rows[0];
     const index=spotifyOwnOrder(order)?deliveryLines(order).findIndex((line,i)=>spotifyOwnOrder(order,i)):-1;
     if(index>=0){
      const line=deliveryLines(order)[index],sellers=(await recipients(db,'spotify')).filter(seller=>pair.some(p=>p.id===seller.id)&&(!row.permanent||row.only_seller===seller.id));
      for(const seller of sellers){
       const base='order:'+seller.id+':'+order.id;
       // The first notice of this order is still on its way to this seller: it is enough.
       if((await db.query(`select 1 from ${table} where key=$1 and status in ('queued','sending')`,[base+':spotify-own'])).rowCount)continue;
       const {reason}=await alertRecipient(db,seller,'order');
       if(await enqueue(db,seller,'order',base+':spotify-return:'+row.day,{productId:line.productId,product:cleanSellerLabel(line.title),plan:cleanSellerLabel(line.planName),
        quantity:line.quantity,orderNo:order.order_code,createdAt:order.created_at,spotifyOrder:order.id,spotifyLine:index},reason??null))count++;
      }
     }
     await db.query(`update ${S}spotify_order_claims set returned_on=wait_until where order_id=$1`,[row.order_id]);
    }
    await db.query('commit');
   }catch(e){await db.query('rollback').catch(discard);throw e;}
   return count;
  });
  if(queued)requestDispatch();
  return queued;
 }
 const returned=()=>returnRun??=spotifyReturned().catch(()=>log('SELLER_NOTIFICATION_OBSERVE_FAILED','spotify')).finally(()=>{returnRun=null;});
 async function enqueueTest(sellerId,ref){
  await initialize();
  return withClient(async db=>{
   const seller=metadata.accounts&&(await db.query(`select ${sellerFields} from ${S}team_accounts a where a.id=$1`,[sellerId])).rows[0];
   const {reason}=await alertRecipient(db,seller,'test');
   const queued=await enqueue(db,seller||{id:sellerId},'test','test:'+ref,{},reason??null);
   if(queued)requestDispatch();
   return {ok:!reason};
  });
 }
 async function stockDigest(db,seller,items,sampledAt){
  const permission=await alertRecipient(db,seller,'stock');
  if(permission.reason)return false;
  const byProduct=new Map();
  for(const item of items){
   if(!item.productId||!Number.isSafeInteger(item.count)||item.count<0)continue;
   const rows=byProduct.get(item.productId)||[];rows.push({productId:item.productId,product:cleanSellerLabel(item.product),plan:cleanSellerLabel(item.plan),count:item.count});
   byProduct.set(item.productId,rows);
  }
  const keys=[...byProduct.keys()].map(id=>'stock-digest-state:'+hash([seller.id,id]));
  const prior=(await db.query(`select s.key,s.payload,j.status job_status,j.sent_at,j.created_at job_created
    from ${table} s left join ${table} j on j.key=s.payload->>'jobKey' where s.key=any($1::text[])`,[keys])).rows;
  const states=new Map(prior.map(r=>[r.key,r])),changes=[],eligible=[];
  const at=Date.parse(sampledAt);
  for(const [productId,rows] of byProduct){
   const key='stock-digest-state:'+hash([seller.id,productId]),old=states.get(key),low=rows.filter(r=>r.count<=permission.threshold);
   if(old?.payload.sampledAt>sampledAt)continue;
   let jobKey=old?.payload.jobKey??null;
   const pending=['queued','sending'].includes(old?.job_status);
   const recent= ['sent','uncertain'].includes(old?.job_status)&&at-Date.parse(old.sent_at||old.job_created)<86400000;
   const recovered=old?.payload.low===false;
   if(low.length&&!pending&&(recovered||!recent)){
    eligible.push(...low);jobKey=null;
   }
   changes.push({key,productId,low:low.length>0,sampledAt,jobKey});
  }
  let queued=false;
  if(eligible.length){
   const key='stock-digest:'+randomUUID();
   queued=await enqueue(db,seller,'stock',key,{items:eligible},null);
   const included=new Set(eligible.map(item=>item.productId));
   for(const state of changes)if(included.has(state.productId))state.jobKey=key;
  }
  if(changes.length)await db.query(`insert into ${table}(seller_id,kind,key,status,payload)
    select $2,'stock-state',x->>'key','observed',x-'key' from jsonb_array_elements($1::jsonb) x
    on conflict(key) do update set payload=excluded.payload`,[JSON.stringify(changes),seller.id]);
  return queued;
 }
 async function queueStockDigest(id,items,sampledAt=now().toISOString()){
  await initialize();
  return withClient(async db=>{
   try{
    await db.query('begin');
    await db.query('select pg_advisory_xact_lock(hashtextextended($1,0))',['stock-digest:'+id]);
    const seller=id===OWNER_NOTIFY_ID?{id,role:'owner',login:'Admin'}:(await db.query(`select ${sellerFields} from ${S}team_accounts a where a.id=$1`,[id])).rows[0];
    if(!seller||seller.role==='seller'){await db.query('commit');return false;}
    const queued=await stockDigest(db,seller,items,sampledAt);
    await db.query('commit');if(queued)requestDispatch();return queued;
   }catch(e){await db.query('rollback');throw e;}
  });
 }
 async function observeStock(){
  if(!hasSellers)return;
  const catalog=await loadCatalog?.();
  await withClient(async(db,discard)=>{
   if(!hasSellers)return;
   let queued=false;
   try{
    await db.query('begin');
    if(!(await db.query('select pg_try_advisory_xact_lock(715321,202612) locked')).rows[0].locked){await db.query('rollback');return;}
    const data=await readStock(db,metadata,catalog),groups=new Map(),byProduct=new Map();
    for(const item of data.items){
     const rows=byProduct.get(item.productId)||[];rows.push(item);byProduct.set(item.productId,rows);
    }
    const access=(await db.query(`select ${sellerFields},p.product_id from ${S}team_accounts a
     join ${S}team_product_access p on p.account_id=a.id where a.role='seller' and p.product_id=any($1::text[])
     order by a.id,p.product_id`,[[...byProduct.keys()]])).rows;
    for(const seller of access){
     const group=groups.get(seller.id)||{seller,items:[]};group.items.push(...byProduct.get(seller.product_id));groups.set(seller.id,group);
    }
    for(const {seller,items} of groups.values()){
     await db.query('select pg_advisory_xact_lock(hashtextextended($1,0))',['stock-digest:'+seller.id]);
     queued=await stockDigest(db,seller,items,data.observedAt||now().toISOString())||queued;
    }
    await db.query('commit');
    if(queued)requestDispatch();
   }catch(e){await db.query('rollback').catch(discard);throw e;}
  });
 }
 async function queueExpiring(){
  const date=now(),day=bakuDate(date);
  const hour=hourOfDay.format(date);
  if(!hasSellers||!metadata.netflix||hour!=='10'||expiryDay===day)return;
  let queued=false;
  await withClient(async db=>{
  const sellers=await recipients(db,'netflix');
  if(!sellers.length)return;
  const pending=await db.query(`select seller_id from ${table} where key=any($1::text[])`,[sellers.map(a=>'expiry:'+a.id+':'+day)]);
  const existing=new Set(pending.rows.map(row=>row.seller_id));
  if(sellers.every(s=>existing.has(s.id)))return;
  const {accounts}=await readRegistry(day,db);
  if(!accounts.some(a=>a.endsOn===day&&sellerEmailPattern.test(a.email||'')))return;
  for(const seller of sellers)if(!existing.has(seller.id)){
   const permission=await alertRecipient(db,seller,'expiry');
   if(!permission.reason)queued=await enqueue(db,seller,'expiry','expiry:'+seller.id+':'+day,{productId:'netflix',day},null)||queued;
  }
  });
  expiryDay=day;
  if(queued)requestDispatch();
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
  await initialize();
  const key='balance:'+randomUUID();
  return withClient(async db=>{
   const seller=metadata.accounts&&(await db.query(`select ${sellerFields} from ${S}team_accounts a where a.id=$1`,[sellerId])).rows[0];
   const reason=sellerSkip(seller);
   if(await enqueue(db,seller||{id:sellerId},'balance',key,{amount:added,newBalance:balance,receipt},reason))requestDispatch();
   return {key,status:reason?'skipped':'queued'};
  });
 }
 const close=(db,key,status,reason=null)=>db.query(`update ${table} set status=$2,reason=$3,
  sent_at=case when $2='sent' then now() else null end,payload='{}' where key=$1`,[key,status,reason]);
 async function spotifyMailState(db,event,sellerId){
  const order=(await db.query(`select id,status,created_at,completed_at,payment_confirmed,product_id,product_title,plan_name,quantity,
   checkout_snapshot,to_jsonb(o)->>'payment_source' payment_source,to_jsonb(o)->>'approved_at' approved_at,
   to_jsonb(o)->'fulfillment_cancellation' fulfillment_cancellation,to_jsonb(o)->>'fulfillment_hold' fulfillment_hold
   from public.payment_orders o where id=$1 for share of o`,[event.spotifyOrder])).rows[0];
  if(!spotifyOwnOrder(order,event.spotifyLine))return {stop:true};
  const records=await deliveryRecords(db,[order.id]);
  if(customerStatus(order,records)!=='preparing'||records.filter(r=>r.line_index===event.spotifyLine).reduce((n,r)=>n+Number(r.quantity),0)>=deliveryLines(order)[event.spotifyLine].quantity)return {stop:true};
  const pair=await spotifyPair(db),member=pair.find(p=>p.id===sellerId);
  if(!member)return {stop:true};
  const claim=(await spotifyClaimRows(db,[order.id])).get(order.id),at=now().getTime();
  const {state,visible}=spotifyVisibility(order,claim,pair,sellerId,at);
  if(state.delivered)return {stop:true};
  if(!visible||spotifyDateWaiting(state,at)||state.takenBy&&!(member.login==='hammad'&&state.takenBy===sellerId))return {retryAt:Math.max(at+15000,state.waiting?at+60000:0,state.deadlineAt||0,!state.onlySeller&&pair.some(p=>p.login==='hammad')?state.priorityUntil||0:0)};
  return {};
 }
 async function delivery(db,discard,outside){
  const profiles=metadata.profiles;
  let registry;
  for(let i=0;i<10;i++){
   const {rows:[{job,next}]}=await db.query(`with due as(select key from ${table} where status='queued' and next_at<=now()
    order by created_at,key for update skip locked limit 1)
    , claimed as (
    update ${table} q set status='sending',claimed_at=now(),attempts=attempts+1
    from due where due.key=q.key returning q.key,q.kind,q.seller_id,q.payload,q.attempts)
    select (select to_jsonb(c) from claimed c) job,
     (select min(next_at) from ${table} where status='queued' and key not in(select key from claimed)) next`);
   if(!job){if(next)requestDispatch(Math.max(250,Date.parse(next)-Date.now()));return;}
   try{
    const event=job.payload;
    let seller=metadata.accounts&&(await db.query(`select ${sellerFields},${profiles?'p.first_name,p.last_name,p.avatar':'null first_name,null last_name,null avatar'},
      ($2::text is null or exists(select 1 from ${S}team_product_access access where access.account_id=a.id and access.product_id=$2)) allowed
      from ${S}team_accounts a ${profiles?`left join ${S}team_profiles p on p.account_id=a.id`:''} where a.id=$1`,
     [job.seller_id,event.productId||null])).rows[0];
    if(['order','stock'].includes(job.kind)&&job.seller_id===OWNER_NOTIFY_ID)seller={id:OWNER_NOTIFY_ID,role:'owner',login:'Admin',allowed:true};
    let reason=!seller?.allowed&&!(job.kind==='order'&&seller?.role==='staff')?'PRODUCT_ACCESS_REVOKED':null;
    if(notificationFlags[job.kind]||job.kind==='test'){
     const account=await alertRecipient(db,seller,job.kind);reason??=account.reason;seller=account.seller;
     if(!reason&&job.kind==='stock'){
      if(event.items){
       const allowed=seller.role==='seller'?new Set((await db.query(`select product_id from ${S}team_product_access where account_id=$1`,[seller.id])).rows.map(row=>row.product_id)):null;
       event.items=event.items.filter(item=>(!allowed||allowed.has(item.productId))&&item.count<=account.threshold);
       if(!event.items.length)reason='PRODUCT_ACCESS_REVOKED';
      }else reason='LEGACY_STOCK_ALERT';
     }
    }else reason=sellerSkip(seller)||reason;
    if(reason){await close(db,job.key,'skipped',reason);log('SELLER_NOTIFICATION_FAILED kind='+job.kind+' code='+reason);if(!next)return;continue;}
    if(job.kind==='expiry'){
     if(bakuDate(now())!==event.day){await close(db,job.key,'skipped','EXPIRY_DAY_PASSED');if(!next)return;continue;}
     registry??=await readRegistry(event.day,db);
     const {accounts}=registry;
     event.accounts=accounts.filter(a=>a.endsOn===event.day&&sellerEmailPattern.test(a.email||'')).map(a=>({account:a.email,rooms:Number(a.rooms)||0}));
     if(!event.accounts.length){await close(db,job.key,'skipped','NO_EXPIRING_ACCOUNTS');if(!next)return;continue;}
     const fresh=await alertRecipient(db,seller,job.kind);
     if(fresh.reason){await close(db,job.key,'skipped',fresh.reason);if(!next)return;continue;}
     seller=fresh.seller;
    }
    const message=sellerNoticeMail(job.kind,event,seller);
    const mail={...message,idempotencyKey:'seller-notification:'+job.key};
    let result;
    if(event.spotifyOrder){
     const state=await spotifyMailState(db,event,job.seller_id);
     if(state.stop){await close(db,job.key,'skipped','SPOTIFY_ORDER_CLOSED');continue;}
     if(state.retryAt){
      await db.query(`update ${table} set status='queued',next_at=$2,attempts=attempts-1 where key=$1`,[job.key,new Date(state.retryAt)]);
      requestDispatch(Math.max(0,state.retryAt-now().getTime()));continue;
     }
     result=await outside(()=>send('order',mail,{releaseBeforeSend:true,beforeSend:async client=>{
      const latest=await spotifyMailState(client,event,job.seller_id);
      if(latest.stop||latest.retryAt)throw Object.assign(Error('SPOTIFY_ORDER_CHANGED'),{spotifyState:latest});
     }}));
    }else result=await send('order',mail,{client:db});
    if(!result?.id)throw Object.assign(Error('SELLER_NOTICE_NO_ACCEPTANCE'),{deliveryDisposition:'uncertain'});
    await close(db,job.key,'sent');
    log('SELLER_NOTIFICATION_SENT kind='+job.kind);
   }catch(e){
    if(e.spotifyState){
     if(e.spotifyState.stop)await close(db,job.key,'skipped','SPOTIFY_ORDER_CLOSED');
     else{
      await db.query(`update ${table} set status='queued',next_at=$2,attempts=attempts-1 where key=$1`,[job.key,new Date(e.spotifyState.retryAt)]);
      requestDispatch(Math.max(0,e.spotifyState.retryAt-now().getTime()));
     }
     continue;
    }
    const code=/^[A-Z_]{1,50}$/.test(e.deliveryCode||'')?e.deliveryCode:'SELLER_NOTICE_FAILED';
    log('SELLER_NOTIFICATION_FAILED kind='+job.kind+' code='+code);
    if(e.discardClient){
     const handle=clock.setTimeout(()=>void recoverSending(),121000);
     handle?.unref?.();
     throw e;
    }
    if(e.deliveryDisposition==='retry'&&job.attempts<6){
     const delay=Math.max(1000,Number(e.retryAfterMs)||2000);
     await db.query(`update ${table} set status='queued',reason=$2,next_at=now()+$3::bigint*interval '1 millisecond',
      attempts=attempts-case when $4 then 1 else 0 end where key=$1`,[job.key,code,delay,e.providerNotCalled===true]);
     requestDispatch(next?Math.min(delay,Math.max(0,Date.parse(next)-Date.now())):delay);
     return;
    }
    await close(db,job.key,e.deliveryDisposition==='uncertain'?'uncertain':'failed',code);
   }
   if(!next)return;
   if(Date.parse(next)>Date.now()){requestDispatch(Date.parse(next)-Date.now());return;}
  }
  requestDispatch();
 }
 function dispatch(){
  if(delivering)return delivering;
  if(!dirtyQueue)return;
  dirtyQueue=false;
  delivering=withClient(delivery).finally(()=>{delivering=null;});
  return delivering;
 }
 const observe=()=>observing??=initialize().then(observeStock).catch(()=>log('SELLER_NOTIFICATION_OBSERVE_FAILED','stock')).finally(()=>{observing=null;});
 const expiry=()=>expiryRun??=initialize().then(queueExpiring).catch(()=>log('SELLER_NOTIFICATION_OBSERVE_FAILED','expiry')).finally(()=>{expiryRun=null;});
 const notifyStockChanged=()=>{
  if(!hasSellers||!started)return;
  if(eventTimer)clock.clearTimeout(eventTimer);
  eventTimer=clock.setTimeout(()=>{
   eventTimer=null;
   return observing?observing.then(()=>observe()):observe();
  },10000);
  eventTimer?.unref?.();
 };
 return {initialize,prepare:ready,spotifyReturned,observe,expiry,dispatch,notifyStockChanged,sendSellerBalanceTopUp,enqueueNewOrder,enqueueTest,queueStockDigest,
  async spotifyChanged(ids){
   await initialize();
   if(ids.length)await withClient(db=>db.query(`update ${table} set next_at=clock_timestamp()
    where status='queued' and payload->>'spotifyOrder'=any($1::text[])`,[ids]));
   await returned();
   requestDispatch();
  },
  async sellerAccountsChanged(){
   await initialize();
   metadata.accounts=true;
   await withClient(async db=>{
    await refreshPresence(db);
    await db.query(`update ${table} set next_at=clock_timestamp()
     where status='queued' and payload ? 'spotifyOrder'`);
   });
   requestDispatch();
   expiryDay=undefined;
   notifyStockChanged();
   if(started)void expiry();
  },
  async start(){
   if(started)return;
   await initialize();
   if(started)return;
   started=true;unsubscribe=subscribeSellerStock(notifyStockChanged);
   stockTimer=clock.setInterval(observe,sellerStockInterval(stockCheckMs));
   expiryTimer=clock.setInterval(()=>{void returned();return expiry();},60000);
   stockTimer?.unref?.();expiryTimer?.unref?.();
   if(dirtyQueue)requestDispatch();
   void returned();void expiry();
  },
  stop(){
   started=false;unsubscribe?.();
   clock.clearInterval(stockTimer);clock.clearInterval(expiryTimer);
   clock.clearTimeout(eventTimer);clock.clearTimeout(dispatchTimer);
  }
 };
}
