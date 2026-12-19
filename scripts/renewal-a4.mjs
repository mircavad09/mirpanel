import {createHash} from 'node:crypto';
import {readFile,writeFile,realpath} from 'node:fs/promises';
import {dirname,isAbsolute,relative,resolve,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {addCalendarMonthsMinusDay,bakuDate,shiftCalendarDays} from '../mirpanel-admin/payment-order-lifecycle.mjs';

const DAY='T00:00:00+04:00';
export function renewalDates(row){
 const {paid_at:paid,due_at:due,delivered_at:delivered,period_unit:unit,period_count:count}=row;
 if([paid,due,delivered].some(v=>v==null||!Number.isFinite(+new Date(v)))||
  !['months','days'].includes(unit)||!Number.isInteger(count)||count<1||count>3650)return null;
 const early=+new Date(paid)<+new Date(due);
 const start=bakuDate(early?due:delivered);
 // Match Postgres date + make_interval(months=>count), including short months.
 const calculated=unit==='months'?shiftCalendarDays(addCalendarMonthsMinusDay(start,count),1):shiftCalendarDays(start,count);
 // An intraday historical expiry means that date was already paid for.
 // A stored midnight is already exclusive; never advance it a second time.
 const old=row.expires_at==null?NaN:+new Date(row.expires_at);
 const oldDay=Number.isFinite(old)?bakuDate(old):null;
 const floor=oldDay&&(old===+new Date(oldDay+DAY)?oldDay:shiftCalendarDays(oldDay,1));
 const ends=floor&&floor>calculated?floor:calculated;
 return {ends,lastPaid:shiftCalendarDays(ends,-1),instant:new Date(ends+DAY).toISOString(),reason:early?'early: previous expiry':'late: activation'};
}
export function reportCsv(rows){
 const csv=v=>'"'+String(v??'').replaceAll('"','""')+'"';
 return 'order_no,product,old_date,new_date,reason\n'+rows.map(r=>[r.code,r.product,r.oldDate,r.ends,r.reason].map(csv).join(',')+'\n').join('');
}
const signature=changes=>createHash('sha256').update(JSON.stringify(changes)).digest('hex');
const scanSQL=`
select 'scheduled' as kind,r.id as key,o.id as order_id,0 as line,o.order_code::text as code,r.product_id as product,
 r.paid_at,r.due_at,r.delivered_at,r.period_unit,r.period_count,r.expires_at,
 o.service_expires_on::text as old_paid, l.expires_on::text as linked_paid
from mirpanel_community.scheduled_renewals r join public.payment_orders o on o.id=r.new_order_id
left join mirpanel_community.subscription_renewals l on l.order_id=o.id and l.line_index=0 and l.expires_on is not null
where r.state='delivered' and o.status not in ('cancelled','rejected','expired') and o.payment_confirmed
 and jsonb_typeof(to_jsonb(o)->'fulfillment_cancellation') is distinct from 'object'
 and to_jsonb(o)->>'plan_stopped_at' is null
union all
select 'legacy',r.checkout_id,o.id,r.line_index,o.order_code::text,
 coalesce(o.checkout_snapshot->'items'->r.line_index->>'productId',o.product_id),
 case when c.mode='wallet' then c.submitted_at when c.mode='epoint' then bank.paid_at end,
 ((r.base_expires_on+1)::timestamp at time zone 'Asia/Baku'),
 d.delivered_at,r.period_unit,r.period_count,
 ((r.expires_on+1)::timestamp at time zone 'Asia/Baku'),r.expires_on::text,null::text
from mirpanel_community.subscription_renewals r join public.payment_orders o on o.id=r.order_id
join mirpanel_community.shop_checkouts c on c.id=r.checkout_id
left join lateral(select min(paid_at) paid_at from mirpanel_community.epoint_purchases where order_id=o.id) bank on true
cross join lateral(select min(delivered_at) delivered_at from mirpanel_community.customer_order_deliveries
 where order_id=o.id and line_index=r.line_index and coalesce(actor,'') not like 'credentials-invalid:%') d
where r.expires_on is not null and o.status not in ('cancelled','rejected','expired') and o.payment_confirmed
 and jsonb_typeof(to_jsonb(o)->'fulfillment_cancellation') is distinct from 'object'
 and to_jsonb(o)->>'plan_stopped_at' is null
 and not exists(select 1 from mirpanel_community.scheduled_renewals s where s.new_order_id=o.id)
order by kind,order_id,line,key`;

export async function backfill(db,{apply=false,reviewed,save=async()=>{}}={}){
 await db.query('begin isolation level serializable');
 try{
  await db.query("set local lock_timeout='3s'; set local statement_timeout='60s'");
  const {rows}=await db.query(scanSQL),changes=[],report=[],missing=[];
  for(const row of rows){
   const dates=renewalDates(row),oldDate=row.expires_at?bakuDate(row.expires_at):null;
   if(!dates){missing.push(row.code);report.push({code:row.code,product:row.product,oldDate,reason:'insufficient evidence'});continue;}
   if(row.expires_at!=null&&+new Date(row.expires_at)===+new Date(dates.instant)&&row.old_paid===dates.lastPaid&&
     (row.linked_paid==null||row.linked_paid===dates.lastPaid))continue;
   changes.push({...row,...dates});report.push({code:row.code,product:row.product,oldDate,...dates});
  }
  const digest=signature(changes);
  if(!apply){await save(reportCsv(report));await db.query('rollback');return {digest,scanned:rows.length,changes:changes.length,missing};}
  if(reviewed!==signature(changes))throw Error('PREVIEW_DRIFT');
  if(missing.length)throw Error('UNRESOLVED_RENEWALS');
  const totals=new Map();
  for(const row of changes){
   // Serialize against order cancellation/plan stop; serializable also
   // protects against concurrent changes to the evidence read above.
   await db.query('select id from public.payment_orders where id=$1 for update',[row.order_id]);
   if(row.kind==='scheduled'){
    await db.query("update mirpanel_community.scheduled_renewals set expires_at=$2 where id=$1 and state='delivered' and expires_at is distinct from $2",[row.key,row.instant]);
    await db.query('update public.payment_orders set service_expires_on=$2 where id=$1 and service_expires_on is distinct from $2',[row.order_id,row.lastPaid]);
    if(row.linked_paid!=null)await db.query('update mirpanel_community.subscription_renewals set expires_on=$2 where order_id=$1 and line_index=0 and expires_on is not null and expires_on is distinct from $2',[row.order_id,row.lastPaid]);
   }else{
    await db.query('update mirpanel_community.subscription_renewals set expires_on=$3 where order_id=$1 and line_index=$2 and expires_on is distinct from $3',[row.order_id,row.line,row.lastPaid]);
   }
   totals.set(row.product,(totals.get(row.product)||0)+1);
  }
  await db.query('commit');return {changed:changes.length,byProduct:Object.fromEntries(totals)};
 }catch(e){await db.query('rollback').catch(()=>{});throw e;}
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 let client;
 try{
  const [mode,backup,csv,reviewed]=process.argv.slice(2);
  if(!['preview','apply'].includes(mode)||!process.env.DATABASE_URL||
    !isAbsolute(backup||'')||!isAbsolute(csv||''))throw Error('A4_ARGUMENTS_REQUIRED');
  const repo=await realpath(fileURLToPath(new URL('../',import.meta.url)));
  for(const input of [await realpath(backup),resolve(await realpath(dirname(csv)),csv.split(/[\\/]/).at(-1))]){
   const path=relative(repo,input);
   if(!isAbsolute(path)&&!path.startsWith('..'+sep))throw Error('PRIVATE_PATH_REQUIRED');
  }
  if(!/\.dump$/i.test(backup)||!(await readFile(backup.replace(/\.dump$/i,'.verified'),'utf8')).trim())throw Error('VERIFIED_BACKUP_REQUIRED');
  const pg=(await import('../mirpanel-admin/node_modules/pg/lib/index.js')).default;
  client=new pg.Client({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:15000});
  await client.connect();
  const result=await backfill(client,{apply:mode==='apply',reviewed,save:text=>writeFile(csv,text,{flag:'wx'})});
  console.log(JSON.stringify(result));
 }catch(e){console.error(/^[A-Z_]+$/.test(e.message)?e.message:'A4_FAILED '+(e.code||e.name));process.exitCode=1;}
 finally{await client?.end();}
}
