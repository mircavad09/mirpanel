import {createHash} from 'node:crypto';
import {AsyncLocalStorage} from 'node:async_hooks';
import {setTimeout as wait} from 'node:timers/promises';
const startup=new AsyncLocalStorage();
const deferred=(name,cause)=>Object.assign(new Error('Schema is not ready',{cause}),{code:'SCHEMA_DEFERRED',schemaName:name,status:503});
// Sections of one server take turns: all of them need the same setup lock, and a section that lost the race
// used to refuse its requests for the whole cooldown. The turn is taken before a connection is, and is bounded.
const TURN_MS=8000;
let lastTurn=Promise.resolve();
async function inTurn(work,signal){
 const previous=lastTurn,timer=new AbortController();let finished;
 lastTurn=Promise.all([previous,new Promise(resolve=>{finished=resolve;})]);
 try{
  await Promise.race([previous,wait(TURN_MS,undefined,{signal:signal?AbortSignal.any([signal,timer.signal]):timer.signal})]);
  return await work();
 }finally{timer.abort();finished();}
}
export function startupSchema(work,signal){return startup.run({signal},work);}
// Version each exact schema body; one dedicated connection owns its transaction.
// Never return an aborted BEGIN to a pool. No immediate retry after a lock error.
const states=new WeakMap();
export function ensureSchema(pool,name,source,{seed,indexes=[],adopt,verify,now=Date.now,cooldownMs=30000}={}){
 // The name is a stable lookup key, including any legacy suffix. It is
 // never the version; the version comes only from SQL text.
 const fingerprint=[source,...indexes.map(([,sql])=>sql)].join('\n');
 const version=createHash('sha256').update(fingerprint).digest('hex');
 let entries=states.get(pool);if(!entries){entries=new Map();states.set(pool,entries);}
 let versions=entries.get(name);if(!versions){versions=new Map();entries.set(name,versions);}
 const old=versions.get(version);
 if(old?.promise)return old.promise;if(old?.retryAt>now())return Promise.reject(old.error);
 const entry={};versions.set(version,entry);
 const context=startup.getStore();
 entry.promise=(async()=>{
  const sql=source.replace(/^\s*begin\s*;/i,'').replace(/^\s*set local lock_timeout\s*=\s*'[^']*'\s*;/i,'').replace(/commit\s*;\s*$/i,'');
  const valid=async(db,relation)=>(await db.query('select indisvalid as valid from pg_index where indexrelid=to_regclass($1)',[relation])).rows[0]?.valid;
  const verified=async db=>!verify||(await db.query(verify)).rows[0]?.installed===true;
  const table=(await pool.query("select to_regclass('mirpanel_community.runtime_schema_versions') is not null as installed")).rows[0].installed;
  if(table){
   const current=await pool.query('select version from mirpanel_community.runtime_schema_versions where name=$1',[name]);
   if(current.rows[0]?.version===version&&await verified(pool)&&(await Promise.all(indexes.map(([relation])=>valid(pool,relation)))).every(Boolean))return;
  }
  async function apply(){
  const c=await pool.connect();let failed;
  try{await c.query('begin');await c.query("set local lock_timeout='2s';set local statement_timeout='12s';set local idle_in_transaction_session_timeout='15s'");
   // One bounded setup lock across processes, separate from financial locks.
   const lock=await c.query('select pg_try_advisory_xact_lock(92700991) acquired');
   if(!lock.rows[0].acquired)throw deferred(name);
   const installed=await c.query("select to_regclass('mirpanel_community.runtime_schema_versions') is not null as installed");
   if(!installed.rows[0].installed)await c.query('create table if not exists mirpanel_community.runtime_schema_versions(name text primary key,version text not null,applied_at timestamptz not null default clock_timestamp());revoke all on mirpanel_community.runtime_schema_versions from public,anon,authenticated');
   const row=(await c.query('select version from mirpanel_community.runtime_schema_versions where name=$1',[name])).rows[0];
   if(row?.version!==version||!await verified(c)){
    const alreadyInstalled=!row&&adopt&&(await c.query(adopt)).rows[0]?.installed===true&&await verified(c);
    if(!alreadyInstalled){
    // Queueing an exclusive DDL lock behind a reader also blocks later readers.
    // Preflight explicitly altered relations without ever entering that queue.
    const targets=new Set([...sql.matchAll(/\balter\s+table\s+(?:if\s+exists\s+)?((?:[a-z_][\w]*\.)?[a-z_][\w]*)(?=\s)/gi)].map(match=>match[1]));
    for(const trigger of sql.matchAll(/\bdrop\s+trigger\s+(?:if\s+exists\s+)?[a-z_][\w]*\s+on\s+((?:[a-z_][\w]*\.)?[a-z_][\w]*)/gi))targets.add(trigger[1]);
    if(context)for(const name of [...targets].sort()){
     if((await c.query('select to_regclass($1) as present',[name])).rows[0].present)
      await c.query('lock table '+name+' in access exclusive mode nowait');
    }
     await c.query(sql);if(seed)await seed(c);
     if(!await verified(c))throw deferred(name);
    }
    await c.query('insert into mirpanel_community.runtime_schema_versions(name,version) values($1,$2) on conflict(name) do update set version=excluded.version,applied_at=clock_timestamp()',[name,version]);
   }
   await c.query('commit');
  }catch(error){try{await c.query('rollback');}catch(rollbackError){failed=rollbackError;}throw error;}finally{c.release(failed);}
  }
  for(let i=0;;i++){
   context?.signal?.throwIfAborted();
   try{await inTurn(apply,context?.signal);break;}
   catch(error){
    const retry=['55P03','40P01','SCHEMA_DEFERRED'].includes(error.code);
    if(!retry||(!context&&error.code!=='SCHEMA_DEFERRED'))throw error;
    if(i===2)throw deferred(name,error);
    await wait(i===0?150:400,undefined,{signal:context?.signal});
   }
  }
  // PostgreSQL serializes concurrent index builds on a relation. Do not
  // leave a separate advisory transaction open: the build can wait on its
  // virtual transaction ID in the old-snapshot phase.
  for(const [relation,statement] of indexes){
   if(await valid(pool,relation))continue;
   await pool.query(statement);
   if(!await valid(pool,relation))throw deferred(name);
  }
 })().catch(error=>{if(context&&!error.schemaName)error.schemaName=name;entry.error=error;entry.retryAt=now()+cooldownMs;entry.promise=null;throw error;});return entry.promise;
}
