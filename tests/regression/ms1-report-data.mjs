// MS-1 (20, 21): a synthetic order history with every money case, and a small REST stand-in that answers payment-store like Supabase does.
import http from 'node:http';
import {shopFixture} from '../../scripts/shop-test-fixture.mjs';
import {ensureEpointCheckout} from '../../mirpanel-admin/epoint-checkout.mjs';
import {adminPendingDeliveries,adminDeliveryCompletions} from '../../mirpanel-admin/community/order-delivery.mjs';
import {renewalProgress} from '../../mirpanel-admin/community/renewal-contract.mjs';
import {readOrderFeeFacts} from '../../mirpanel-admin/payment-fees.mjs';
import {readEpinbyOrderCosts} from '../../mirpanel-admin/epinby-finance.mjs';
import {createEpinbyPackageCosts} from '../../mirpanel-admin/epinby-package-costs.mjs';

const uuid=(kind,n)=>`0000000${kind}-0000-4000-9000-${String(n).padStart(12,'0')}`;
export const catalog={products:[['netflix','Netflix Ümumi',360],['capcut','CapCut Pro',599],['spotify','Spotify Premium',500],['yeni','Mayasız məhsul',680]].map(([id,title,cents])=>({id,title,active:true,image:'/assets/'+id+'.png',
 plans:[{id:'one',label:'1 aylıq',months:1,price:cents/100},{id:'three',label:'3 aylıq',months:3,price:cents*3/100}]}))};
export const costs=[['netflix','one',70],['netflix','three',210],['capcut','one',300],['capcut','three',900],['spotify','one',85],['spotify','three',255]];

// Always the same history: a fixed generator, never the clock.
export function history(count=1400,from=Date.parse('2026-10-01T06:00:00Z'),to=Date.parse('2026-12-29T17:00:00Z')){
 let seed=20261229;const rnd=n=>{seed=seed+0x6d2b79f5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)%n;};
 const orders=[],deliveries=[],refunds=[];
 for(let n=1;n<=count;n++){
  const at=from+Math.floor((to-from)*n/(count+1)),iso=ms=>new Date(ms).toISOString(),lines=[];
  for(let k=rnd(9)?1:2;k>0;k--){const p=catalog.products[rnd(4)],i=rnd(4)?0:1,plan=p.plans[i];lines.push({productId:p.id,title:p.title,planName:plan.label,planIndex:i,sourcePlanKey:plan.id,durationMonths:plan.months,quantity:rnd(11)?1:2,unitCents:Math.round(plan.price*100),image:p.image});}
  const cents=lines.reduce((s,l)=>s+l.unitCents*l.quantity,0),cost=l=>costs.find(c=>c[0]===l.productId&&c[1]===l.sourcePlanKey)?.[2],source=['epoint','epoint','wallet','card'][rnd(4)],kind=rnd(40);
  const row={id:uuid(1,n),order_code:String(20000+n),product_id:lines[0].productId,product_title:lines[0].title,plan_id:String(lines[0].planIndex),plan_name:lines[0].planName,quantity:lines.length>1?1:lines[0].quantity,amount:cents/100,status:'reviewing',payment_source:source,payment_confirmed:true,created_at:iso(at),approved_at:iso(at),completed_at:null,duration_months:lines[0].durationMonths,sale_price_snapshot:cents/100,cost_price_snapshot:null,cost_source:null,cost_lines_snapshot:null,fulfillment_cancellation:null,
   checkout_snapshot:{cartVersion:2,items:lines,...(source==='epoint'?{epointPayment:{paid:true,state:'paid',method:['card','birbank','m10'][rnd(3)],feeCents:Math.round(cents*.03),feeBasisPoints:300,feeSource:'provider'}}:{})}};
  if(rnd(5)&&lines.every(cost)){row.cost_lines_snapshot=lines.map(l=>({quantity:l.quantity,unitCost:cost(l)/100,source:'order'}));row.cost_price_snapshot=lines.reduce((s,l)=>s+cost(l)*l.quantity,0)/100;}
  const deliver=(ms,only)=>lines.forEach((l,i)=>{if(only===undefined||i===only)deliveries.push({id:uuid(2,deliveries.length+1),order_id:row.id,line_index:i,quantity:l.quantity,delivered_at:iso(ms)});});
  const cancel=(ms,full,back,extra={})=>{row.fulfillment_cancellation={at:iso(ms),full,source:'admin',reason:'Sınaq',refundStatus:back?'wallet_refunded':'none',refundCents:back,...extra};if(back)refunds.push({order_id:row.id,cents:back});};
  if(kind<24)deliver(at+rnd(7200)*1000);
  else if(kind<28){row.status='approved';row.completed_at=iso(at+6e4);if(source!=='card')deliver(at+9e4);} // the old manual approval
  else if(kind<30)deliver(at+(3+rnd(20))*864e5); // delivered days later, often in the next month
  else if(kind<31){row.status='approved';row.completed_at=iso(at);deliver(at+(3+rnd(20))*864e5);}
  else if(kind<32); // paid, still waiting
  else if(kind<33)row.payment_confirmed=false;
  else if(kind<35){row.status='cancelled';cancel(at+rnd(40)*864e5,true,cents);}
  else if(kind<36){row.status='cancelled';row.completed_at=iso(at+3e5);deliver(at+3e5);cancel(at+(5+rnd(30))*864e5,true,cents,{retainDeliveredCost:true,mode:'completed_refund',lines:lines.map((l,index)=>({index,quantity:l.quantity,cents:l.unitCents*l.quantity}))});}
  else if(kind<37){row.status='cancelled';cancel(at+36e5,true,Math.floor(cents/2));}
  else if(kind<38){deliver(at+3e5);cancel(at+(2+rnd(30))*864e5,false,Math.floor(cents/3),{mode:'completed_refund',lines:[]});}
  else if(kind<39){row.status='cancelled';row.completed_at=iso(at+50*864e5);cancel(at+864e5,true,cents);} // closed long after the cancellation
  else deliver(at+1e6,0); // two-line orders stay partly delivered
  orders.push(row);
 }
 return {orders,deliveries,refunds};
}

// The part of PostgREST that payment-store uses: columns, filters, or=(), order, range and the exact count.
export function rest(pool,{delay=0,onRequest}={}){
 const column=c=>{const [,alias,body]=/^(?:([a-z_]+):)?(.+)$/.exec(c),path=body.split(/->>?/);if(path.length===1)return `o."${path[0]}"`;
  return `(o."${path[0]}"${body.includes('->>')?'->>':'->'}'${path[1]}') as "${alias||path[1]}"`;};
 const split=text=>{const out=[];let level=0,from=0;for(let i=0;i<text.length;i++){if(text[i]==='(')level++;else if(text[i]===')')level--;else if(text[i]===','&&!level){out.push(text.slice(from,i));from=i+1;}}out.push(text.slice(from));return out.filter(Boolean);};
 const term=(text,args)=>{
  if(text.startsWith('and('))return '('+split(text.slice(4,-1)).map(x=>term(x,args)).join(' and ')+')';
  const [,name,not,op,value]=/^([a-z_0-9]+)\.(not\.)?(eq|in|gte|gt|lt|lte|is|ilike)\.([\s\S]*)$/.exec(text),q=not?'not ':'';
  if(op==='is')return `${q}(o."${name}" is ${value==='null'?'null':value==='true'?'true':'false'})`;
  if(op==='in'){args.push(value.slice(1,-1).split(',').map(x=>x.replace(/"/g,'')));return `${q}(o."${name}"::text=any($${args.length}))`;}
  args.push(value);const type=/_at$/.test(name)?'::timestamptz':/_on$/.test(name)?'::date':'::text',left=type==='::text'?`o."${name}"::text`:`o."${name}"`;
  return `${q}(${left} ${{eq:'=',gte:'>=',gt:'>',lt:'<',lte:'<=',ilike:'ilike'}[op]} $${args.length}${type})`;
 };
 const known=new Map();
 return http.createServer(async(req,res)=>{
  let raw='';for await(const part of req)raw+=part;const u=new URL(req.url,'http://local'),name=u.pathname.split('/').at(-1);onRequest?.(name,u);
  const json=(status,value,headers={})=>setTimeout(()=>{res.writeHead(status,{'Content-Type':'application/json',...headers});res.end(value===undefined?'':JSON.stringify(value));},delay);
  try{
   if(u.pathname.includes('/rpc/'))return json(200,null);
   if(name==='payment_methods')return json(200,[]);
   if(name==='payment_plan_costs')return json(200,costs.map(([product_id,plan_id,cents])=>({product_id,plan_id,cost_amount:cents/100,updated_at:'2026-10-01T00:00:00Z'})));
   if(name!=='payment_orders')return json(200,[]);
   if(!known.size)for(const r of (await pool.query("select column_name from information_schema.columns where table_schema='public' and table_name='payment_orders'")).rows)known.set(r.column_name,true);
   const args=[],where=['true'];let order='',limit='';
   for(const [k,v] of u.searchParams){
    if(['select','offset','limit'].includes(k))continue;
    if(k==='order')order=' order by '+v.split(',').map(x=>{const [c,d]=x.split('.');return `o."${c}" ${d==='desc'?'desc nulls first':'asc nulls last'}`;}).join(',');
    else if(k==='or')where.push('('+split(v.slice(1,-1)).map(x=>term(x,args)).join(' or ')+')');
    else where.push(term(k+'.'+v,args));
   }
   const offset=Number(u.searchParams.get('offset')||0),size=Math.min(1000,Number(u.searchParams.get('limit')||1000));limit=` offset ${offset} limit ${size}`;
   const count=/count=exact/.test(req.headers.prefer||'')?Number((await pool.query('select count(*) n from public.payment_orders o where '+where.join(' and '),args)).rows[0].n):null;
   if(req.method==='HEAD')return json(200,undefined,{'Content-Range':'*/'+count});
   const columns=split(u.searchParams.get('select')).filter(c=>!c.includes('(')).filter(c=>c.includes(':')||known.has(c.split('->')[0])).map(column).join(',');
   const {rows}=await pool.query(`select ${columns} from public.payment_orders o where ${where.join(' and ')}${order}${limit}`,args);
   if(count&&offset>=count)return json(416,{message:'range'});
   return json(200,rows,{'Content-Range':`${offset}-${offset+rows.length-1}/${count??'*'}`});
  }catch(e){json(500,{message:e.message});}
 });
}

// The production wiring of the report, on the throwaway database. createPaymentStore may come from an older checkout to compare results.
// BR-1 (C10): `live` adds what the live base has and the small fixture had not: the accepted terms inside every order
// (about 7.5 KB) and a catalogue with fourteen supplier groups whose site answers after `delay`.
const terms={format:1,acceptedAt:'2026-10-01T06:00:00Z',sections:Array.from({length:14},(_,i)=>({id:i+1,title:'Sintetik şərt '+(i+1),text:'Sintetik şərt mətni. '.repeat(25)}))};
export const supplierProducts=Array.from({length:14},(_,i)=>({id:'epinby-'+i,title:'Sintetik paket '+i,active:true,plans:[{id:'epinby_'+(9001+i),label:'1 ədəd',price:9,supplier:{provider:'epinby',productId:9001+i,type:'VOUCHER',gameId:900+i,categoryId:1,fields:[]}}]}));
export async function reportFixture({count,from,to,delay=0,databaseDelay=0,live=false}={}){
 const f=await shopFixture(),{pool}=f;
 await pool.query(f.db.read('supabase/migrations/202611090911_fulfillment_cancellation.sql'));
 const data=history(count,from,to);
 try{await saveHistory(pool,data,{live});}catch(e){await f.close();throw e;}
 const seen=[],server=rest(pool,{delay,onRequest:name=>seen.push('rest '+name)});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let busy=0;const peak={connections:0};
 const slow={query:async(sql,args)=>{seen.push('db');peak.connections=Math.max(peak.connections,++busy);try{const answer=await pool.query(sql,args);if(databaseDelay)await new Promise(r=>setTimeout(r,databaseDelay));return answer;}finally{busy--;}}};
 const supplier=createEpinbyPackageCosts({pool:async()=>slow,security:{decryptSecret:()=>'synthetic'},transport:async()=>{seen.push('supplier');await new Promise(r=>setTimeout(r,delay));return {success:true,data:[],meta:{current_page:1,last_page:1,total:0}};}});
 if(live){await pool.query("create table if not exists mirpanel_community.epinby_catalog_costs(supplier_product_id bigint primary key,cost jsonb not null)");
  await pool.query("create table if not exists mirpanel_community.epinby_connection(id boolean primary key,api_key_cipher text,last_status text,credential_version int,currency text)");
  await pool.query("insert into mirpanel_community.epinby_connection(id,api_key_cipher,last_status,credential_version,currency) values(true,'x','confirmed',1,'USD') on conflict(id) do update set api_key_cipher='x',last_status='confirmed'");}
 const {reportOrderRows}=await import('../../mirpanel-admin/order-report-rows.mjs').catch(()=>({})); // older code has no such reader
 const facts={...(reportOrderRows?{reportRows:filters=>reportOrderRows(slow,filters)}:{}),planStopFacts:async()=>new Map(),renewalProgress:ids=>renewalProgress(slow,ids),pendingDeliveries:ids=>adminPendingDeliveries(slow,ids,{allPending:true}),deliveryCompletions:x=>adminDeliveryCompletions(slow,x),orderRefunds:ids=>readOrderFeeFacts(slow,ids),pendingDeliveryProgress:(ids,o)=>adminPendingDeliveries(slow,ids,{progress:true,...o})};
 return {...f,data,seen,peak,facts,supplier,store:create=>create({supabaseUrl:'http://127.0.0.1:'+server.address().port,supabaseSecretKey:'synthetic'},{epinbyOrderCosts:ids=>readEpinbyOrderCosts(slow,ids),...(live?{epinbyCatalogCosts:products=>supplier.read(products),epinbySavedCosts:products=>supplier.known(products)}:{})}),
  report:async(store,query,helpers=facts)=>{const r=await store.listOrders({tab:'all',reportOnly:'true',period:'custom',...query},live?[...catalog.products,...supplierProducts]:catalog.products,helpers);return {statistics:r.statistics,missingCosts:r.missingCosts,costReview:r.costReview,reportScope:r.reportScope,durations:r.filters.durations};},
  async close(){server.closeAllConnections?.();await new Promise(r=>server.close(r));await f.close();}};
}

// One report as plain rows: name, count, sales, cost, fee, refund, profit.
export const figures=r=>{const row=(name,x)=>[name,x.count,x.revenue,x.cost,x.paymentFee,x.refund,x.profit,x.missingCostCount,x.estimatedCostCount];const s=r.statistics;
 return {total:row('',s),scope:[r.reportScope.listedCount,r.reportScope.completedCount,r.reportScope.cancelledCount,r.reportScope.pendingCount],products:s.products.map(x=>row(x.productId,x)),plans:s.plans.map(x=>row(x.productId+' '+x.planId,x)),days:s.days.map(x=>row(x.date,x)),methods:s.paymentMethods.map(x=>row(x.label,x)),
  review:r.costReview?.map(x=>x.orderCode).join(' '),missing:r.missingCosts.map(x=>x.orderCode).join(' ')};};
export const ranges={oktyabr:{dateFrom:'2026-10-01',dateTo:'2026-10-31'},noyabr:{dateFrom:'2026-11-01',dateTo:'2026-11-30'},dekabr:{dateFrom:'2026-12-01',dateTo:'2026-12-29'},gun:{dateFrom:'2026-11-12',dateTo:'2026-11-12'},mehsul:{dateFrom:'2026-11-01',dateTo:'2026-11-30',productId:'capcut'},hamisi:{period:'all'}};

// Writes a history() into a prepared test database.
export async function saveHistory(pool,data,{live=false}={}){
 await pool.query('alter table public.payment_orders add column if not exists cost_lines_snapshot jsonb,add column if not exists canonical_plan_id text,add column if not exists cost_source text,drop constraint if exists payment_orders_payment_source_check');
 const {ensureEpointResults}=await import('../../mirpanel-admin/epoint-result.mjs'),{ensureEpointIdentifiers}=await import('../../mirpanel-admin/epoint-identifiers.mjs');
 for(const ensure of [ensureEpointCheckout,ensureEpointResults,ensureEpointIdentifiers])try{await ensure(pool);}catch{}
 const c=await pool.connect();
 if(live)for(const row of data.orders)row.checkout_snapshot.orderConsent=terms;
 try{
  await c.query('begin');await c.query('set local session_replication_role=replica');
  await c.query(`insert into public.payment_orders(id,order_code,product_id,product_title,plan_id,plan_name,quantity,amount,currency,status,payment_source,payment_confirmed,created_at,approved_at,completed_at,duration_months,sale_price_snapshot,cost_price_snapshot,cost_source,cost_lines_snapshot,fulfillment_cancellation,checkout_snapshot,receipt_bucket,receipt_path,receipt_mime,receipt_size,receipt_sha256,consent_accepted,reservation_id,method_id)
   select r.id,r.order_code,r.product_id,r.product_title,r.plan_id,r.plan_name,r.quantity,r.amount,'AZN',r.status,r.payment_source,r.payment_confirmed,r.created_at,r.approved_at,r.completed_at,r.duration_months,r.sale_price_snapshot,r.cost_price_snapshot,r.cost_source,r.cost_lines_snapshot,r.fulfillment_cancellation,r.checkout_snapshot,'synthetic',r.id||'.png','image/png',3,repeat('a',64),true,gen_random_uuid(),(select id from public.payment_methods limit 1)
   from jsonb_populate_recordset(null::public.payment_orders,$1::jsonb) r`,[JSON.stringify(data.orders)]);
  await c.query(`insert into mirpanel_community.community_order_owners(order_id,user_id) select id,'a' from public.payment_orders on conflict do nothing`);
  await c.query(`insert into mirpanel_community.customer_order_deliveries(id,order_id,line_index,quantity,message_cipher,actor,delivered_at) select id,order_id,line_index,quantity,'x','synthetic',delivered_at from jsonb_to_recordset($1::jsonb) x(id uuid,order_id uuid,line_index int,quantity int,delivered_at timestamptz)`,[JSON.stringify(data.deliveries)]);
  await c.query(`insert into mirpanel_community.community_refunds select (jsonb_populate_record(null::mirpanel_community.community_refunds,to_jsonb(x)||jsonb_build_object('user_id','a','actor_id','owner','request_id',gen_random_uuid(),'reason','Sınaq','created_at',now(),'id',gen_random_uuid()))).* from jsonb_to_recordset($1::jsonb) x(order_id uuid,cents int)`,[JSON.stringify(data.refunds)]);
  await c.query('commit');await c.query('analyze');
 }catch(e){await c.query('rollback').catch(()=>{});c.release();throw e;}
 c.release();
}
