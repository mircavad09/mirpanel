import {epinbyPlan} from '../epinby-product.mjs';
import {epinbyProduct} from '../epinby-product.mjs';
import {supplierRequest} from './supplier-request.mjs';
const intervalMs=60000;
const integer=value=>(typeof value==='number'||typeof value==='string'&&value.trim()!=='')&&Number.isSafeInteger(Number(value))?Number(value):NaN;
const scope=s=>JSON.stringify([s.gameId||null,s.categoryId||null]);
export function epinbyStockState(product){
 if(!product||product.active===false||product.is_active===false)return {status:'out',count:0};
 const status=String(product.stock_status||'').toUpperCase();
 if(['INFINITE','UNLIMITED'].includes(status))return {status:'available',count:null,reason:'unlimited_no_exact_count'};
 if(status==='FINITE'&&Number.isSafeInteger(integer(product.stock_count))&&Number(product.stock_count)>=0)
  return {status:Number(product.stock_count)>0?'available':'out',count:Number(product.stock_count)};
 if(['OUT_OF_STOCK','UNAVAILABLE'].includes(status))return {status:'out',count:0};
 return {status:'unknown',count:null,reason:'invalid_stock'};
}
// Public availability cache only. Never writes product flags or inventory counts.
export function createEpinbyStock({pool,security,catalog,transport=supplierRequest,now=Date.now,cache=null,pause=ms=>new Promise(r=>setTimeout(r,ms)),requestTimeoutMs=9000}){
 const groups=new Map(),inflight=new Map(),queue=[];let pending,timer,version,pauseUntil=0,hydrateFlight,hydrated=false,running=false,lastRow,credentialReadAt=-Infinity;
 async function hydrate(){
  if(lastRow&&now()-credentialReadAt<5000)return lastRow;
  if(hydrateFlight)return hydrateFlight;
  hydrateFlight=(async()=>{
   const row=(await(await pool()).query('select api_key_cipher,last_status,credential_version from mirpanel_community.epinby_connection where id=true')).rows[0];
   lastRow=row;credentialReadAt=now();
   if(row?.credential_version!==version){groups.clear();version=row?.credential_version;hydrated=false;}
   if(row?.last_status!=='confirmed'){groups.clear();hydrated=false;}
   if(cache&&!hydrated&&row?.last_status==='confirmed'){
    try{for(const r of await cache.load(version)){const at=new Date(r.checked_at).getTime();if(!Number.isFinite(at)||at>now()+1000||!Array.isArray(r.products))continue;
     const products=new Map(r.products.map(p=>[Number(p.id),p]));if(!groups.has(r.scope)||(groups.get(r.scope).attemptedAt||0)<at)groups.set(r.scope,{products,checkedAt:at,attemptedAt:at,nextAt:at+intervalMs,failures:0,ok:true});}hydrated=true;}catch{/* Memory checks still work; a failed disk read never fabricates stock. */}
   }return row;
  })().finally(()=>hydrateFlight=null);return hydrateFlight;
 }
 function enqueue(task,priority){return new Promise((resolve,reject)=>{const job={task,resolve,reject};if(priority)queue.unshift(job);else queue.push(job);void pump();});}
 async function pump(){if(running)return;running=true;try{while(queue.length){const j=queue.shift();try{j.resolve(await j.task());}catch(e){j.reject(e);}if(queue.length)await pause(500);}}finally{running=false;}}
 function selections(data){
  const all=new Map();for(const p of data.products||[])for(const plan of p.plans||[]){
   if(p.active===false||plan.active===false||!(Number(plan.price)>0))continue;
   const s=epinbyPlan(p,plan);if(!s||s.type==='TELEGRAM_STARS')continue;
   all.set(scope(s),s);
  }return all;
 }
 async function fetchGroup(row,s){
  const products=new Map();let last,total;const started=now();
  for(let page=1;;page++){
   if(page>100||now()-started>20000)throw Error('CATALOG_TIMEOUT');
   let timeout;const request=transport({base:'https://epinby.com',path:'/api/v1/products',key:security.decryptSecret(row.api_key_cipher),
    authHeader:'X-API-Key',allowlist:new Set(['https://epinby.com']),jsonResponse:true,includeErrorCode:true,maxResponseBytes:524288,
    query:{page,per_page:100,...(s.gameId?{game_id:s.gameId}:{}),...(s.categoryId?{category_id:s.categoryId}:{})}});request.catch(()=>{});
   const r=await Promise.race([request,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('CATALOG_TIMEOUT')),requestTimeoutMs);})]).finally(()=>clearTimeout(timeout));
   const l=integer(r?.meta?.last_page),t=integer(r?.meta?.total);
   if(r?.success!==true||!Array.isArray(r.data)||integer(r.meta?.current_page)!==page||!Number.isSafeInteger(l)||l<0||l>10000||!Number.isSafeInteger(t)||t<0||l===0&&t!==0||page>1&&(l!==last||t!==total))throw Error('INCOMPLETE_CATALOG');
   last=l;total=t;
   for(const p of r.data){
    const id=Number(p?.id);
    if(!Number.isSafeInteger(id)||id<1||products.has(id)||s.gameId&&Number(p.game_id)!==s.gameId||s.categoryId&&Number(p.category_id)!==s.categoryId)throw Error('INCOMPLETE_CATALOG');
    products.set(id,{id:p.id,type:p.type,game_id:p.game_id,category_id:p.category_id,fields:p.fields,active:p.active,is_active:p.is_active,stock_status:p.stock_status,stock_count:p.stock_count});
   }
   if(page>=last)break;await pause(500);
  }
  if(products.size!==total)throw Error('INCOMPLETE_CATALOG');
  return products;
 }
 async function refresh({items}={}){
  const focused=Array.isArray(items);
  if(!focused&&pending)return pending;
  const request=(async()=>{
   if(now()<pauseUntil)return;
   const data=await catalog(),all=selections(data),selected=focused?new Map():all;let row;
   if(focused)for(const item of items){const p=data.products?.find(p=>p.id===item.productId),s=p&&epinbyPlan(p,p.plans?.[item.planIndex]);if(s&&s.type!=='TELEGRAM_STARS')selected.set(scope(s),s);}
   for(const key of groups.keys())if(!all.has(key))groups.delete(key);
   // A cart read may recover a failed/stale group independently of the broad
   // background sweep. Never bypass 429/auth backoff or hammer a failed scope.
   const due=g=>!g||now()>=g.nextAt||focused&&g.ok&&now()-g.checkedAt>intervalMs||focused&&!g.ok&&g.reason==='connection'&&now()-g.attemptedAt>=5000;
   if(![...selected.keys()].some(key=>due(groups.get(key))||inflight.has(key)))return;
   try{row=await hydrate();}
   catch{row=null;}
   if(row?.credential_version!==version){groups.clear();version=row?.credential_version;}
   for(const [key,s]of selected){
    if(now()<pauseUntil)break;
    if(inflight.has(key)){await inflight.get(key);continue;}
    const old=groups.get(key);if(!due(old))continue;
    const work=enqueue(async()=>{
    try{
     if(now()<pauseUntil)return;
     if(row?.last_status!=='confirmed'||!row.api_key_cipher)throw Error('CONNECTION_UNAVAILABLE');
     const products=await fetchGroup(row,s),at=now();
     if(row.credential_version!==version)return;
     groups.set(key,{products,checkedAt:at,attemptedAt:at,nextAt:at+intervalMs,failures:0,ok:true});
     if(cache)try{await cache.save(key,row.credential_version,at,[...products.values()]);}catch{/* Availability persistence is isolated from business data. */}
    }catch(error){
     const at=now(),failures=(old?.failures||0)+1;
     groups.set(key,{products:old?.products,checkedAt:old?.checkedAt||null,attemptedAt:at,ok:false,failures,
      reason:error.supplierStatus===429?'rate_limit':[401,403].includes(error.supplierStatus)?'authorization':error.message==='INCOMPLETE_CATALOG'?'incomplete_catalog':'connection',
      nextAt:at+Math.max(Math.min(300000,intervalMs*2**Math.min(failures-1,3)),Math.min(600000,error.retryAfterMs||0))});
     if(error.supplierStatus===429)pauseUntil=groups.get(key).nextAt;
    }
    },focused).finally(()=>inflight.delete(key));inflight.set(key,work);await work;
   }
  })();
  if(focused)return request;
  pending=request.finally(()=>pending=null);return pending;
 }
 function state(s){
  const g=groups.get(scope(s));
  if(!g?.ok||now()-g.checkedAt>90000){const prior=g?.products?.get(s.productId),known=prior?epinbyStockState(prior):null;return {provider:'epinby',status:'unknown',count:null,checkedAt:g?.checkedAt?new Date(g.checkedAt).toISOString():null,...(Number.isSafeInteger(known?.count)?{lastKnownCount:known.count}:{}),reason:g?.reason||(g?.checkedAt?'stale':'not_checked'),intervalMs};}
  const product=g.products.get(s.productId);
  if(!product)return {provider:'epinby',status:'unknown',count:null,checkedAt:new Date(g.checkedAt).toISOString(),reason:'sku_not_in_catalog',intervalMs};
  if(s.gameId&&Number(product.game_id)!==s.gameId||s.categoryId&&Number(product.category_id)!==s.categoryId)return {provider:'epinby',status:'unknown',count:null,reason:'mapping_mismatch',intervalMs};
  if(product?.type&&String(product.type).toUpperCase()!==s.type)return {provider:'epinby',status:'unknown',count:null,checkedAt:new Date(g.checkedAt).toISOString(),reason:'mapping_mismatch',intervalMs};
  if(product?.type){const live=epinbyProduct({provider:'epinby',productId:product.id,type:String(product.type).toUpperCase(),fields:product.fields||[]});if(!live||JSON.stringify(live.fields)!==JSON.stringify(s.fields))return {provider:'epinby',status:'unknown',count:null,checkedAt:new Date(g.checkedAt).toISOString(),reason:'mapping_mismatch',intervalMs};}
  return {provider:'epinby',...epinbyStockState(product),checkedAt:new Date(g.checkedAt).toISOString(),intervalMs};
 }
 function decorate(data,rows){
  const result=structuredClone(rows);
  for(const p of data.products||[]){
   const bound=(p.plans||[]).map((plan,i)=>({s:epinbyPlan(p,plan),i})).filter(x=>x.s&&x.s.type!=='TELEGRAM_STARS');if(!bound.length)continue;
   let row=result.find(r=>r.productId===p.id);if(!row){row={productId:p.id,plans:[]};result.push(row);}row.plans??=[];
   for(const {s,i}of bound){let plan=row.plans.find(x=>x.planKey===String(i));if(!plan){plan={planKey:String(i)};row.plans.push(plan);}plan.supplierStock=state(s);}
  }return result;
 }
 function report(data){
  const items=[];for(const p of data.products||[])for(const [index,plan]of (p.plans||[]).entries()){
   const s=epinbyPlan(p,plan);if(!s)continue;
   const result=s.type==='TELEGRAM_STARS'?{status:'unknown',count:null,reason:'no_catalog_stock_endpoint'}:state(s);
   items.push({productId:p.id,product:p.title,planId:plan.id||null,planIndex:index,package:plan.label||plan.name||'',sku:s.productId,gameId:s.gameId||null,categoryId:s.categoryId||null,...result});
  }return {checkedAt:new Date(now()).toISOString(),total:items.length,exact:items.filter(x=>Number.isSafeInteger(x.count)).length,unresolved:items.filter(x=>!Number.isSafeInteger(x.count)),items};
 }
 // A confirmed sale requests a fresh provider snapshot, never a local decrement.
 // Coalesce callbacks and preserve failure backoff / a minimum read interval.
 function invalidate(productId){for(const g of groups.values())if(g.ok&&g.products?.has(Number(productId)))g.nextAt=Math.min(g.nextAt,Math.max(now(),g.checkedAt+5000));}
 return {refresh,hydrate,decorate,report,invalidate,intervalMs,start(){if(timer)return;void refresh().catch(()=>{});timer=setInterval(()=>void refresh().catch(()=>{}),1000);timer.unref?.();},stop(){clearInterval(timer);timer=null;}};
}
