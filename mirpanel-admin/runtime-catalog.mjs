import {createHash} from 'node:crypto';
export const gitBlob=source=>createHash('sha1').update('blob '+Buffer.byteLength(source)+'\0').update(source).digest('hex');
const unavailable=()=>Object.assign(Error('Məhsulun cari qiyməti və şərtləri hazırda təsdiqlənmir. Bir qədər sonra yenidən cəhd edin.'),{status:503,code:'CATALOG_UNVERIFIED'});
export async function editorCatalogDisplay(readCurrent,readSnapshot,{timeoutMs=2500}={}){
 let timer;
 try{
  const file=await Promise.race([Promise.resolve().then(readCurrent),new Promise((_,reject)=>{
   timer=setTimeout(()=>reject(unavailable()),timeoutMs);
  })]);
  return {file,readOnly:false};
 }catch{
  return {file:await readSnapshot(),readOnly:true};
 }finally{clearTimeout(timer);}
}
// Display may use a validated historical snapshot. Checkout NEVER does.
export function createRuntimeCatalog({fetchCurrent,extract,bootstrap,persistence,now=Date.now,intervalMs=30000,verifiedMs=2000}){
 let value,loading,refreshing,nextCheck=0,retryAt=0,failures=0,lastVerified=0,upstream='unchecked',persisted=false,persistError=false,timer,revision=0;
 function validate(file){if(!file||typeof file.source!=='string'||Buffer.byteLength(file.source)>12e6||gitBlob(file.source)!==file.sha)throw Error('CATALOG_INTEGRITY');const data=extract(file.source);if(!Array.isArray(data.products)||!data.products.length||new Set(data.products.map(p=>p.id)).size!==data.products.length)throw Error('CATALOG_SHAPE');return {...file};}
 async function init(){if(loading)return loading;loading=(async()=>{value=validate(bootstrap);try{const saved=await persistence?.load();if(saved){value=validate(saved);persisted=true;}}catch{persistError=true;}})();return loading;}
 async function refresh({force=false}={}){
  await init();if(refreshing)return refreshing;if(!force&&upstream==='ok'&&lastVerified&&now()-lastVerified<verifiedMs)return {...value};if(now()<retryAt)throw unavailable();
  const turn=revision;
  refreshing=(async()=>{try{const file=validate(await fetchCurrent());if(turn!==revision)throw unavailable();lastVerified=now();value={...file,verifiedAt:new Date(lastVerified).toISOString()};upstream='ok';failures=0;retryAt=0;nextCheck=now()+intervalMs;
    try{if(persistence){await persistence.save(value);persisted=true;persistError=false;}}catch{persistError=true;}
    return {...value};
   }catch(e){if(turn===revision){failures++;upstream=e.upstreamStatus===401||e.upstreamStatus===403?'access_denied':e.name==='TimeoutError'||e.name==='AbortError'?'timeout':'unavailable';retryAt=now()+(upstream==='access_denied'?300000:Math.min(60000,5000*2**Math.min(failures-1,4)));nextCheck=retryAt;}throw unavailable();}
   finally{refreshing=null;}})();return refreshing;
 }
 return {
  async read({fresh=false}={}){await init();if(fresh)return refresh({force:true});if(now()>=nextCheck&&!refreshing)void refresh().catch(()=>{});return {...value};},
  refresh,
  invalidate(){revision++;lastVerified=0;nextCheck=0;},
  async accept(file){await init();const valid=validate(file);revision++;value=valid;lastVerified=now();value.verifiedAt=new Date(lastVerified).toISOString();upstream='ok';retryAt=0;nextCheck=now()+intervalMs;try{await persistence?.save(value);persisted=true;persistError=false;}catch{persistError=true;}},
  status(){return {available:!!value,version:value?.sha||null,verifiedAt:lastVerified?new Date(lastVerified).toISOString():value?.verifiedAt||null,upstream,displayStale:upstream!=='ok',checkoutReady:upstream==='ok'&&lastVerified>0&&now()-lastVerified<intervalMs,backoffSeconds:Math.max(0,Math.ceil((retryAt-now())/1000)),durable: persisted,persistence: persistError?'unavailable':'ok'};},
  async start(){await init();void refresh().catch(()=>{});timer=setInterval(()=>{if(now()>=nextCheck)void refresh().catch(()=>{});},intervalMs);timer.unref?.();},
  stop(){clearInterval(timer);}
 };
}
