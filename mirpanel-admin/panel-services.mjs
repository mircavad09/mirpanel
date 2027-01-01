import {platforms,resolvePlatform,labels} from './panel-labels.mjs';
import fs from 'node:fs';import crypto from 'node:crypto';import {smmxRequest} from './smmx-request.mjs';import {paid,adminDelivery} from './community/order-delivery.mjs';
import {ensureSchema} from './community/schema-setup.mjs';
const S='mirpanel_community.',fail=(status,message)=>Object.assign(Error(message),{status});
export async function ensurePanel(pool){await ensureSchema(pool,'panel-services-v1',fs.readFileSync(new URL('./community/panel-services.sql',import.meta.url),'utf8'),{adopt:`
 select (select count(*) from pg_class where oid in (
  to_regclass('mirpanel_community.panel_services'),to_regclass('mirpanel_community.panel_jobs')) and relrowsecurity)=2 as installed`});
 await ensureSchema(pool,'panel-directory',`
  create table if not exists mirpanel_community.panel_directory(
    platform text not null, category text not null default '', enabled boolean not null default true,
    primary key(platform,category));
  alter table mirpanel_community.panel_directory enable row level security;
  revoke all on mirpanel_community.panel_directory from public,anon,authenticated;`);
 return ensureSchema(pool,'panel-pricing',`
  create table if not exists mirpanel_community.panel_pricing(
   singleton boolean primary key check(singleton),usd numeric(16,8) not null check(usd>0),unit integer not null check(unit in (1,100,1000)));
  alter table mirpanel_community.panel_pricing enable row level security;
  revoke all on mirpanel_community.panel_pricing from public,anon,authenticated;`);
}
const fields='id,provider,available,title,platform,category,description,currency,rate,rate_unit,fx,sale_cents,markup_percent,markup_fixed_cents,active,reviewed,review_note';
const platformSql=`case when s.platform='Digər' then case ${platforms.slice(0,-1).map(p=>"when s.category ilike '%"+p+"%' then '"+p+"'").join(' ')} else s.platform end else s.platform end`;
const enabled=`not exists (select 1 from mirpanel_community.panel_directory d where lower(d.platform)=lower(${platformSql})
 and (d.category='' or d.category=s.category) and not d.enabled)`;
const normalizePlatform=value=>{
 const name=String(value||'').trim();
 return /^(x|twitter|x \(twitter\))$/i.test(name)?'Twitter':[...platforms,'SEO'].find(p=>p.toLowerCase()===name.toLowerCase())||name;
};
const display=s=>({
 recommended:s.provider.presentation?.recommended===true,
 sortOrder:s.provider.presentation?.sortOrder??0,
 startTime:s.provider.presentation?.startTime||'',
 refillTime:s.provider.refill?s.provider.presentation?.refillTime||'':''
});
const engagement=/followers?|likes?|views?|subscribers?|comments?|poll|votes?|watch.?time|listeners?|streams?|members?|reactions?|izləyici|bəyənmə|baxış/i;
export function panelBlock(s){if(engagement.test(s.provider.name+' '+s.provider.category))return 'Süni auditoriya və ya saxta qarşılıqlı əlaqə xidməti satışa açılmır.';if(!['Default','SEO'].includes(s.provider.type))return 'Bu xidmət əlavə məlumat tələb edir. Sifariş forması həmin məlumatı hələ qəbul etmir.';return null;}
const decimal=v=>typeof v==='number'||typeof v==='string'?/^\d+(?:\.\d{1,8})?$/.test(String(v))&&Number.isFinite(Number(v)):false;
const scaled=v=>BigInt(String(v).split('.')[0])*100000000n+BigInt((String(v).split('.')[1]||'').padEnd(8,'0'));
export function panelAmount(rate,fx,unit,quantity){if(!decimal(rate)||!decimal(fx)||!Number.isSafeInteger(unit)||unit<1||!Number.isSafeInteger(quantity)||quantity<1)throw fail(400,'Qiymət vahidi, məzənnə və miqdar düzgün deyil.');const den=100000000n*100000000n*BigInt(unit),n=scaled(rate)*scaled(fx)*BigInt(quantity)*100n;const result=Number((n+den-1n)/den);if(!Number.isSafeInteger(result))throw fail(400,'Məbləğ həddi aşılıb.');return result;}
export function panelSelection(s,values){if(!s?.active||s.enabled===false||!s.available||!s.reviewed||panelBlock(s)||!s.rate_unit||!s.fx||!s.sale_cents)throw fail(409,'Xidmət hazırda satışda deyil.');const quantity=Number(values.quantity);if(!/^\d+$/.test(String(values.quantity||''))||!Number.isSafeInteger(quantity)||quantity<Number(s.provider.min)||quantity>Number(s.provider.max))throw fail(400,'Miqdar '+s.provider.min+'–'+s.provider.max+' aralığında olmalıdır.');if(s.provider.type==='SEO'&&(typeof values.keywords!=='string'||!values.keywords.trim()||values.keywords.length>400))throw fail(400,'Açar sözləri daxil edin.');let link;try{link=new URL(values.link);}catch{throw fail(400,'Linki düzgün daxil edin.');}if(!['https:','http:'].includes(link.protocol)||link.username||link.password||!link.hostname.includes('.'))throw fail(400,'Link düzgün deyil.');const cents=Number((BigInt(s.sale_cents)*BigInt(quantity)+BigInt(s.rate_unit)-1n)/BigInt(s.rate_unit));return {capturedAt:new Date().toISOString(),serviceId:s.id,type:s.provider.type,quantity,cents,rate:String(s.rate),currency:s.currency,fx:String(s.fx),rateUnit:s.rate_unit,saleRateCents:Number(s.sale_cents),costCents:panelAmount(s.rate,s.fx,s.rate_unit,quantity),refill:s.provider.refill===true,cancel:s.provider.cancel===true};}
const publicKey=id=>'s'+crypto.createHash('sha256').update('panel:'+id).digest('hex').slice(0,24);
const publicService=s=>({...display(s),id:s.id,type:s.provider.type,...labels(s),description:s.description,min:Number(s.provider.min),max:Number(s.provider.max),rateUnit:s.rate_unit,saleRateCents:Number(s.sale_cents),refill:s.provider.refill===true,cancel:s.provider.cancel===true});
const metadataFields={description:'Description',desc:'Description',location:'Location',quality:'Quality',starttime:'Start Time',start:'Start Time',speed:'Speed',refill:'Refill',refilltime:'Refill Time',droprate:'Drop Rate',drop:'Drop Rate',cancel:'Cancel',unit:'Unit',rateunit:'Unit',per:'Unit',dripfeed:'Drip Feed'};
function metadata(service){
 const data={};
 for(const [key,value] of Object.entries(service)){
  const name=metadataFields[key.toLowerCase().replace(/[^a-z]/g,'')];
  if(typeof name==='string'&&['string','boolean','number'].includes(typeof value)&&String(value).trim())data[name]=value;
 }
 return data;
}
export function createPanelServices({pool,security,env=process.env,transport=smmxRequest}){
 let timer,running;
 const db=async()=>{const p=await pool();await ensurePanel(p);return p;};
 const send=async params=>{const key=env.SMMXSERVER_API_KEY?.trim();if(!key)throw fail(503,'API bağlantısı qurulmayıb');return transport(key,params);};
 async function get(id){return (await(await db()).query(`select ${fields},${enabled} as enabled from ${S}panel_services s where id=$1`,[String(id)])).rows[0];}
 async function catalog(){return (await(await db()).query(`select ${fields} from ${S}panel_services s where active and available and reviewed and ${enabled} order by platform,category,id`)).rows.filter(s=>!panelBlock(s)&&!labels(s).needsEdit&&s.rate_unit&&s.fx&&s.sale_cents).map(publicService).sort((a,b)=>a.sortOrder-b.sortOrder);}
 async function enrich(data){let services;try{services=await catalog();}catch{return data;}return {...data,products:[...data.products,...services.flatMap(s=>[s.id,publicKey(s.id)].map(id=>{const fields=[{key:'link',label:'Link',type:'text',required:true},{key:'quantity',label:'Miqdar ('+s.min+'–'+s.max+')',type:'text',required:true},...(s.type==='SEO'?[{key:'keywords',label:'Açar sözlər — hərəsi ayrıca sətirdə',type:'textarea',required:true}]:[])];return {id:'panel_'+id,title:s.title,active:true,image:'/assets/logo.png',formFields:fields,plans:[{id,label:s.category,price:s.saleRateCents/100,formFields:fields}]};}))]};}
 async function selection(id,values){
  if(/^s[a-f0-9]{24}$/.test(id)){
   const result=await(await db()).query(`select id from ${S}panel_services where active and
    left(encode(sha256(convert_to('panel:'||id,'UTF8')),'hex'),24)=$1 limit 1`,[id.slice(1)]);
   id=result.rows[0]?.id;
  }
  return panelSelection(await get(id),values);
 }
 async function priceDefaults(c){
  return (await c.query(`select usd,unit from ${S}panel_pricing where singleton`)).rows[0]||{};
 }
 const matches=`($1='' or strpos(lower(provider->>'name'),lower($1))>0 or strpos(id,$1)>0
    or strpos(lower(provider->>'category'),lower($1))>0)`;
 async function index(c,term=''){
  const groups=await c.query(`select coalesce(provider->>'sourcePlatform',platform) as platform,
    provider->>'category' as category,count(*)::int as count
   from ${S}panel_services where ${matches}
   group by 1,2
   order by max(provider->>'categorySeen') desc nulls last,
    min((provider->>'position')::int) nulls last`,[term]);
  return groups.rows.map(g=>({...g,platform:resolvePlatform(g.platform,g.category)}));
 }
 function adminService(s,pricing){
  const p=s.provider,fx=s.fx||(s.currency==='USD'?pricing.usd:s.currency==='AZN'?'1':null);
  const customerTitle=p.presentation?.publicTitle||(!p.presentation?.autoTitle&&s.reviewed&&s.title!==p.name?s.title:'');
  const customerCategory=p.presentation?.customCategory?s.category:s.reviewed?labels(s).category:'';
  return {...s,...display(s),platform:resolvePlatform(p.sourcePlatform||s.platform,p.category),
   customerPlatform:s.platform,category:p.category,customerCategory,title:customerTitle,serviceName:p.name,
   needsEdit:!customerTitle||!customerCategory,fx,rate_unit:s.rate_unit||pricing.unit,
   costCents:fx?panelAmount(s.rate,fx,1,1):null,
   blockReason:panelBlock(s)||(!s.available?'Təchizatçı bu xidməti artıq təqdim etmir.':null)};
 }
 async function browse(c,input){
  const pricing=await priceDefaults(c);
  const term=String(input.term||'').trim().slice(0,100);
  const offset=Math.max(0,Math.min(20000,Number(input.offset)||0));
  const rows=(await c.query(`select ${fields},${enabled} as enabled,count(*) over()::int as total
    from ${S}panel_services s where ${matches} and provider->>'category'=$2
    and coalesce(provider->>'sourcePlatform',${platformSql})=$3
    order by (provider->>'position')::int nulls last limit 50 offset $4`,[term,input.category,input.platform,offset])).rows;
  return {services:rows.map(s=>adminService(s,pricing)),total:rows[0]?.total||0};
 }
 async function admin(input){
  const c=await db();
  if(input?.action==='browse')return browse(c,input);
  if(input?.action==='lookup'){
   const s=await get(input.id);
   return s?adminService(s,await priceDefaults(c)):null;
  }
  if(input?.action==='find')return {categories:await index(c,String(input.term||'').trim().slice(0,100))};
  if(input?.action==='pricing'){
   if(!decimal(input.usd)||Number(input.usd)<=0||Number(input.usd)>=100000000||![1,100,1000].includes(Number(input.unit)))throw fail(400,'Məzənnə və qiymət vahidini yoxlayın.');
   await c.query(`insert into ${S}panel_pricing(singleton,usd,unit) values(true,$1,$2)
    on conflict(singleton) do update set usd=excluded.usd,unit=excluded.unit`,[input.usd,input.unit]);
   return {saved:true};
  }
 if(input?.action==='test'||input?.action==='sync'){
  const balance=await send({action:'balance'});if(balance.error||!decimal(String(balance.balance).replace(/^-/,''))||!['USD','AZN','EUR','GBP','TRY'].includes(balance.currency))throw fail(502,'Balansı yoxlamaq alınmadı.');
  if(input.action==='test')return {confirmed:true,balance:String(balance.balance),currency:balance.currency};
  const services=await send({action:'services'});if(!Array.isArray(services)||services.length>20000)throw fail(502,'Kataloq cavabı düzgün deyil.');let imported=0;
  const t=await c.connect();try{await t.query('begin');await t.query('select pg_advisory_xact_lock(714025204)');const ids=[],batch=[];
   const previous=await t.query(`select provider->>'category' as category,max(provider->>'categorySeen') as seen
    from ${S}panel_services group by 1`);
   const seen=new Map(previous.rows.map(g=>[g.category,g.seen])),now=new Date().toISOString();
   for(const [position,x] of services.entries()){if(!/^\d+$/.test(String(x.service))||!decimal(x.rate)||!/^\d+$/.test(String(x.min))||!/^\d+$/.test(String(x.max))||!x.name||!x.category)throw fail(502,'Xidmət məlumatı tam deyil; sinxronizasiya saxlanılmadı.');const id=String(x.service),provider={name:String(x.name),category:String(x.category),position,metadata:metadata(x),type:String(x.type),min:String(x.min),max:String(x.max),refill:x.refill===true,cancel:x.cancel===true};ids.push(id);const platform=[...platforms.filter(p=>p!=='Digər'),'SEO'].find(p=>(provider.category+' '+provider.name).toLowerCase().includes(p.toLowerCase()))||(/\bX\b/.test(provider.category)?'Twitter':'Digər');
    provider.sourcePlatform=resolvePlatform('Digər',provider.category);
    if(provider.sourcePlatform==='Digər')provider.sourcePlatform=platform;
    provider.categorySeen=seen.has(provider.category)?seen.get(provider.category):seen.size?now:null;
    batch.push({id,provider,platform:provider.sourcePlatform,rate:String(x.rate)});
   }
   if(!batch.length||new Set(ids).size!==ids.length)throw fail(502,'Kataloq boşdur və ya təkrar ID var. Mövcud xidmətlər saxlanıldı.');
   let verified=0;
   for(let offset=0;offset<batch.length;offset+=500){
    const r=await t.query(`insert into ${S}panel_services(id,provider,title,category,platform,rate,currency)
     select id,provider,provider->>'name',provider->>'category',platform,rate,$2
     from jsonb_to_recordset($1::jsonb) as x(id text,provider jsonb,platform text,rate numeric)
     on conflict(id) do update set provider=excluded.provider||jsonb_build_object('presentation',panel_services.provider->'presentation'),
      rate=excluded.rate,available=true,reviewed=case when panel_services.currency is distinct from excluded.currency
       or panel_services.provider->>'type' is distinct from excluded.provider->>'type' then false else panel_services.reviewed end,
      currency=excluded.currency,updated_at=now() returning (xmax=0) inserted`,[JSON.stringify(batch.slice(offset,offset+500)),balance.currency]);
    imported+=r.rows.filter(row=>row.inserted).length;
    const check=await t.query(`select count(*)::int as n from ${S}panel_services s
     join jsonb_to_recordset($1::jsonb) as x(id text,provider jsonb) on s.id=x.id
     where s.provider-'presentation'=x.provider`,[JSON.stringify(batch.slice(offset,offset+500))]);
    verified+=check.rows[0].n;
   }
   if(verified!==services.length)throw fail(502,'Kataloq təsdiqlənmədi. Yenidən cəhd edin.');
   await t.query(`update ${S}panel_services set available=false where available and not(id=any($1::text[]))`,[ids]);await t.query('commit');return {imported,verified,total:ids.length,newServicesActive:false,currency:balance.currency,balance:String(balance.balance)};
  }catch(e){await t.query('rollback');throw e;}finally{t.release();}
 }
 if(input?.action==='statuses'){
  // Only poll existing supplier orders; never dispatch purchases from the dashboard.
  const batch=(await c.query(`select distinct external_id from ${S}panel_jobs
   where state='tracking' and external_id>$1 order by external_id limit 100`,[String(input.after||'')])).rows;
  if(!batch.length)return {updated:0};
  const ids=batch.map(j=>j.external_id);
  const result=await send({action:'status',orders:ids.join(',')});
  const changes=[];
  for(const id of ids){
   const status=result?.[id]?.status;
   if(typeof status!=='string'||!status||status.length>80)continue;
   changes.push({id,status,state:jobState(status)});
  }
  const updated=await c.query(`update ${S}panel_jobs j set state=x.state,provider_status=x.status,reason=null,
   updated_at=now(),next_at=case when x.state='completed' then now() else now()+interval '30 seconds' end
   from jsonb_to_recordset($1::jsonb) as x(id text,status text,state text)
   where j.external_id=x.id and j.state='tracking'`,[JSON.stringify(changes)]);
  return {updated:updated.rowCount,missing:ids.length-changes.length,after:ids.length===100?ids.at(-1):null};
 }
 if(input?.action==='toggle'){
  const s=await get(input.id);
  if(!s||typeof input.active!=='boolean')throw fail(400,'Xidməti yoxlayın.');
  if(input.active&&labels(s).needsEdit)throw fail(400,'Müştəri üçün Azərbaycan dilində ad yazın.');
  if(input.active&&(!s.reviewed||!s.review_note.trim()||!s.available||!s.rate_unit||!s.fx||!s.sale_cents||panelBlock(s)))throw fail(400,'Əvvəlcə xidməti və qiyməti təsdiqləyin.');
  const saved=await c.query(`update ${S}panel_services set active=$2,updated_at=now()
   where id=$1 and (not $2 or (available and reviewed and provider=$3::jsonb))`,[s.id,input.active,s.provider]);
  if(!saved.rowCount)throw fail(409,'Xidmət dəyişib. Siyahını yeniləyin.');
  return {saved:true};
 }
 if(input?.action==='group'){
  const platform=normalizePlatform(input.platform),category=String(input.category||'').trim();
  if(!platform||platform.length>80||category.length>300||typeof input.enabled!=='boolean')throw fail(400,'Platforma və kateqoriyanı yoxlayın.');
  await c.query(`insert into ${S}panel_directory(platform,category,enabled) values($1,$2,$3)
   on conflict(platform,category) do update set enabled=excluded.enabled`,[platform,category,input.enabled]);
  return {saved:true};
 }
  if(input?.action==='save'){const s=await get(input.id);if(!s)throw fail(404,'Xidmət tapılmadı.');const defaults=await priceDefaults(c);
 const info=labels(s);
 const title=String(input.title||'').trim().slice(0,500);
 if(!title||(title===s.provider.name&&info.needsEdit))throw fail(400,'Müştəri üçün Azərbaycan dilində ad yazın.');
 const category=String(input.category??'').trim().slice(0,300);
 if(!category)throw fail(400,'Müştəriyə görünəcək kateqoriyanı yazın.');
 const customCategory=true;
 const unit=Number(input.rateUnit||s.rate_unit||defaults.unit),fx=String(input.fx||s.fx||(s.currency==='USD'?defaults.usd:s.currency==='AZN'?'1':'')||''),pct=String(input.markupPercent||'0'),fixed=Number(input.markupFixedCents||0);if(![1,100,1000].includes(unit)||!decimal(fx)||Number(fx)<=0||!decimal(pct)||Number(pct)>10000||!Number.isSafeInteger(fixed)||fixed<0)throw fail(400,'Qiymət vahidi və qazanc əlavəsi düzgün deyil.');const cost=panelAmount(s.rate,fx,1,1),sale=input.saleCents?Number(input.saleCents):Number((BigInt(cost)*(10000000000n+scaled(pct))+9999999999n)/10000000000n)+fixed;const next={...s,rate_unit:unit,fx,sale_cents:sale,reviewed:input.reviewed===true};const reason=panelBlock(next);if(input.active===true&&(!next.reviewed||!String(input.reviewNote||'').trim()||!sale||!s.available||reason))throw fail(400,reason||'Xidməti yoxlayıb qiyməti təsdiqləyin.');if(!Number.isSafeInteger(sale)||sale<1)throw fail(400,'Satış qiymətini qəpiklə daxil edin.');
 const presentation={serviceName:s.provider.presentation?.serviceName,publicTitle:title,customCategory,recommended:input.recommended===true,sortOrder:Number(input.sortOrder||0),startTime:String(input.startTime||'').trim().slice(0,100),refillTime:String(input.refillTime||'').trim().slice(0,100)};
 if(!Number.isSafeInteger(presentation.sortOrder)||presentation.sortOrder<0)throw fail(400,'Sıra müsbət tam ədəd olmalıdır.');
 await c.query(`update ${S}panel_services set provider=jsonb_set(provider,'{presentation}',$14::jsonb),title=$2,platform=$3,category=$4,description=$5,rate_unit=$6,fx=$7,sale_cents=$8,markup_percent=$9,markup_fixed_cents=$10,reviewed=$11,review_note=$12,active=$13,updated_at=now() where id=$1`,[s.id,title,normalizePlatform(input.platform||info.platform).slice(0,80),customCategory?category:s.category,String(input.description||'').slice(0,5000),unit,fx,sale,pct,fixed,next.reviewed,String(input.reviewNote||'').slice(0,500),input.active===true,presentation]);}
 if(input?.action==='save')return {saved:true};
 const categories=await index(c);
 const pricing=await priceDefaults(c);
 const active=(await c.query(`select count(*)::int as n from ${S}panel_services s
  where active and available and reviewed and rate_unit is not null and fx is not null and sale_cents>0 and ${enabled}
  and provider->>'type' in ('Default','SEO') and concat_ws(' ',provider->>'name',provider->>'category') !~* $1`,[engagement.source])).rows[0].n;
 const groups=(await c.query(`select platform,category,enabled from ${S}panel_directory order by platform,category`)).rows;
 const jobs=(await c.query(`select o.order_code,j.snapshot->>'title' title,j.state,j.external_id,j.provider_status,j.reason,j.updated_at
  from ${S}panel_jobs j join public.payment_orders o on o.id=j.order_id order by j.updated_at desc limit 100`)).rows;
 const totals=(await c.query(`select (select count(distinct order_id)::int from ${S}panel_jobs) orders,count(*)::int delivered,
  coalesce(sum((j.snapshot#>>'{panelService,cents}')::bigint),0)::bigint sales,
  coalesce(sum((j.snapshot#>>'{panelService,cents}')::bigint-(j.snapshot#>>'{panelService,costCents}')::bigint),0)::bigint profit
  from ${S}panel_jobs j join public.payment_orders o on o.id=j.order_id
  where j.state='delivered' and o.payment_confirmed and o.status not in ('rejected','cancelled','expired')
  and jsonb_typeof(to_jsonb(o)->'fulfillment_cancellation') is distinct from 'object'`)).rows[0];
 return {configured:!!env.SMMXSERVER_API_KEY?.trim(),groups,jobs,
    pricing,categories,totals:{active,orders:totals.orders,delivered:totals.delivered,sales:Number(totals.sales),profit:Number(totals.profit)}};}
 function jobState(status){return status==='Completed'?'completed':['Canceled','Cancelled','Partial'].includes(status)?'review':'tracking';}
 async function orders(user){if(!user)throw fail(401,'Hesabınıza daxil olun.');const rows=(await(await db()).query(`select j.order_id,o.order_code,j.line_index,j.state,j.snapshot,j.refill_state,j.cancel_state from ${S}panel_jobs j join ${S}community_order_owners u on u.order_id=j.order_id join public.payment_orders o on o.id=j.order_id where u.user_id=$1 order by j.updated_at desc limit 100`,[user])).rows;return rows.map(({snapshot,...x})=>({...x,title:snapshot.title,quantity:snapshot.panelService.quantity,refill:snapshot.panelService.refill,cancel:snapshot.panelService.cancel}));}
 async function drain(){const c=await db();if(!env.SMMXSERVER_API_KEY)return;
  // Discover only paid orders; immutable commercial terms come from checkout.
  await c.query(`insert into ${S}panel_jobs(order_id,line_index,snapshot) select o.id,(i.n-1)::int,i.item from public.payment_orders o cross join lateral jsonb_array_elements(coalesce(o.checkout_snapshot->'items',case when o.checkout_snapshot ? 'panelService' then jsonb_build_array(o.checkout_snapshot||jsonb_build_object('title',o.product_title)) else '[]'::jsonb end)) with ordinality i(item,n) where o.payment_confirmed and o.status not in('rejected','cancelled','expired') and i.item ? 'panelService' on conflict do nothing`);
  await c.query(`update ${S}panel_jobs set state='uncertain',reason='Restart sonrası nəticə dəqiqləşdirilməlidir',updated_at=now() where state='sending' and started_at<now()-interval '2 minutes'`);
  for(const j of (await c.query(`select order_id,line_index,state,external_id,snapshot from ${S}panel_jobs where state in('queued','tracking','completed') and next_at<=now() order by next_at limit 15`)).rows){
   if(j.state==='queued'){const o=(await c.query('select status,payment_confirmed,to_jsonb(payment_orders)->\'fulfillment_cancellation\' as fulfillment_cancellation,checkout_snapshot->\'epointPayment\' as payment_details from public.payment_orders where id=$1',[j.order_id])).rows[0];if(!o||!o.payment_confirmed||!paid({...o,checkout_snapshot:{epointPayment:o.payment_details}})||o.fulfillment_cancellation||o.payment_details?.fulfillmentHold||o.payment_details?.excessPayment)continue;if((await c.query('select 1 from mirpanel_community.customer_order_deliveries where order_id=$1 and line_index=$2',[j.order_id,j.line_index])).rowCount){await c.query(`update ${S}panel_jobs set state='delivered',reason='Mövcud təhvil qorundu' where order_id=$1 and line_index=$2`,[j.order_id,j.line_index]);continue;}const policy=await get(j.snapshot.panelService.serviceId);if(!policy?.active||!policy.reviewed||!policy.available||panelBlock(policy))continue;
    const claimed=await c.query(`update ${S}panel_jobs set state='sending',started_at=now(),updated_at=now() where order_id=$1 and line_index=$2 and state='queued' and exists (
      select 1 from public.payment_orders o where o.id=$1 and o.payment_confirmed and o.status not in ('rejected','cancelled','expired')
       and jsonb_typeof(to_jsonb(o)->'fulfillment_cancellation') is distinct from 'object') returning order_id`,[j.order_id,j.line_index]);if(!claimed.rowCount)continue;
    try{const v=JSON.parse(security.decryptSecret(j.snapshot.detailsCipher)),result=await send({action:'add',service:j.snapshot.panelService.serviceId,link:v.link,quantity:j.snapshot.panelService.quantity,...(j.snapshot.panelService.type==='SEO'?{keywords:v.keywords}:{})});if(result.error){await c.query(`update ${S}panel_jobs set state='failed',reason='Provayder sifarişi rədd etdi',updated_at=now() where order_id=$1 and line_index=$2`,[j.order_id,j.line_index]);continue;}if(!/^\d+$/.test(String(result.order)))throw Error('UNKNOWN');await c.query(`update ${S}panel_jobs set state='tracking',external_id=$3,reason=null,next_at=now()+interval '20 seconds',updated_at=now() where order_id=$1 and line_index=$2`,[j.order_id,j.line_index,String(result.order)]);}catch{await c.query(`update ${S}panel_jobs set state='uncertain',reason='Nəticə məlum deyil; avtomatik təkrar alış dayandırılıb',updated_at=now() where order_id=$1 and line_index=$2`,[j.order_id,j.line_index]);}
   }else if(j.external_id&&j.state==='tracking'){
    try{const r=await send({action:'status',order:j.external_id});if(r.error)throw Error('STATUS');const status=String(r.status);const state=jobState(status);await c.query(`update ${S}panel_jobs set state=$3,provider_status=$4,reason=null,next_at=case when $3='completed' then now() else now()+interval '30 seconds' end,updated_at=now() where order_id=$1 and line_index=$2 and state='tracking'`,[j.order_id,j.line_index,state,status]);}catch{await c.query(`update ${S}panel_jobs set reason='Status müvəqqəti alınmır; əvvəlki vəziyyət saxlanılır',next_at=now()+interval '60 seconds' where order_id=$1 and line_index=$2`,[j.order_id,j.line_index]);}
   }else if(j.state==='completed'){
    const uuid=crypto.createHash('sha256').update('panel:'+j.order_id+':'+j.line_index).digest('hex').slice(0,32).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5');try{await adminDelivery(c,security,'supplier:auto',j.order_id,{requestId:uuid,line:j.line_index,quantity:j.snapshot.quantity,message:'Panel xidməti provayder tərəfindən tamamlandı.'});await c.query(`update ${S}panel_jobs set state='delivered',updated_at=now() where order_id=$1 and line_index=$2`,[j.order_id,j.line_index]);}catch{}
   }
  }
 }
 function wake(){if(!running)running=drain().catch(()=>console.warn('PANEL_WORKER_UNAVAILABLE')).finally(()=>running=null);return running;}
 async function operation(user,input){if(!['refill','cancel','refill_status'].includes(input.action))throw fail(400,'Əməliyyat düzgün deyil.');const c=await db(),j=(await c.query(`select j.order_id,j.line_index,j.external_id,j.refill_id,j.refill_state,j.cancel_state,j.state,j.snapshot from ${S}panel_jobs j join ${S}community_order_owners u on u.order_id=j.order_id where j.order_id=$1 and j.line_index=$2 and u.user_id=$3`,[input.orderId,input.lineIndex,user])).rows[0];if(!j?.external_id)throw fail(404,'Provayder sifarişi tapılmadı.');const a=input.action;if(a==='refill_status'){if(!j.refill_id)throw fail(409,'Bərpa müraciəti yoxdur.');const r=await send({action:a,refill:j.refill_id});if(r.error||typeof r.status!=='string')throw fail(502,'Bərpa vəziyyəti alınmadı.');return {status:r.status.slice(0,120)};}if(a==='refill'&&!['completed','delivered'].includes(j.state))throw fail(409,'Bərpa yalnız tamamlanmış xidmət üçün istənilə bilər.');if(a==='cancel'&&!['tracking','review'].includes(j.state))throw fail(409,'Bu vəziyyətdə ləğv istəyi uyğun deyil.');if(!j.snapshot.panelService[a])throw fail(400,'Bu əməliyyat dəstəklənmir.');const field=a==='cancel'?'cancel_state':'refill_state';const claimed=await c.query(`update ${S}panel_jobs set ${field}='sending' where order_id=$1 and line_index=$2 and ${field} is null returning order_id`,[j.order_id,j.line_index]);if(!claimed.rowCount)return {status:j[field]||'Sorğu artıq qeydə alınıb'};try{const r=await send({action:a,...(a==='cancel'?{orders:j.external_id}:{order:j.external_id})});if(r.error||a==='refill'&&!/^\d+$/.test(String(r.refill))||a==='cancel'&&(!Array.isArray(r)||!r.some(x=>String(x.order)===j.external_id&&x.cancel===1)))throw Error('REJECTED');await c.query(`update ${S}panel_jobs set ${field}='requested',refill_id=coalesce($3,refill_id) where order_id=$1 and line_index=$2`,[j.order_id,j.line_index,a==='refill'&&r.refill?String(r.refill):null]);return {status:'Sorğu provayderə təqdim edildi; nəticə ayrıca yoxlanılacaq.'};}catch{await c.query(`update ${S}panel_jobs set ${field}='uncertain' where order_id=$1 and line_index=$2`,[j.order_id,j.line_index]);throw fail(502,'Nəticə təsdiqlənmədi; təkrar sorğu göndərilməyəcək.');}}
 async function directory(){
  const c=await db();
  const [services,groups]=await Promise.all([catalog(),c.query(`select platform,enabled from ${S}panel_directory where category='' order by platform`)]);
  const disabled=groups.rows.filter(g=>!g.enabled&&['Instagram','TikTok','YouTube','Facebook','Telegram','Twitter','Kick'].includes(g.platform));
  return {services:services.map(({id,needsEdit,...item})=>({...item,id:publicKey(id)})),platforms:groups.rows.filter(g=>g.enabled).map(g=>g.platform),disabled:disabled.map(g=>g.platform)};
 }
 return {admin,directory,catalog,enrich,selection,orders,operation,wake,start(){if(!timer){timer=setInterval(wake,15000);timer.unref?.();}void wake();},stop(){clearInterval(timer);return running;}};
}
