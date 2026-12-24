import {AsyncLocalStorage} from 'node:async_hooks';
import {setTimeout as wait} from 'node:timers/promises';
import pg from 'pg';
import {guardPoolErrors} from './pool-recovery.mjs';
import {instrumentPg} from './egress-stats.mjs';

// One pool per process. The session-mode pooler grants 15 connections to the whole project and a deploy runs
// the old and the new server together for one to two minutes, so one process may hold at most 6: 6 + 6 = 12,
// which leaves 3 free. PG_WEB_POOL_MAX / MIRPANEL_PG_POOL_MAX can lower this, never raise it.
// Background work (runInBackground, workerDatabasePool) shares the pool but holds only a few of its connections
// (PG_WORKER_POOL_MAX, default 2), so a busy worker cannot make /quote, /wallet or a payment wait.
// Advisory locks are database-wide, so locking is the same for both.
export const POOL_LIMIT=6;
const BACKGROUND_LIMIT=2,RELIEF_MS=2000,BACKGROUND_WAIT_MS=10000,RETRY_MS=[150,300,600,1000,1500];
const pools=new WeakMap(),background=new AsyncLocalStorage();
export const runInBackground=work=>background.run(true,work);
const size=(value,fallback,limit)=>{const n=Number(value??fallback);return Math.min(limit,Number.isInteger(n)&&n>=1&&n<=50?n:fallback);};
function options(env,max,extra={}){
 return {connectionString:env.COMMUNITY_DATABASE_URL,max,
  options:'-c search_path=mirpanel_community,public'+(extra.statementTimeoutMs?' -c statement_timeout='+extra.statementTimeoutMs:''),
  ssl:env.COMMUNITY_TEST==='true'?false:{rejectUnauthorized:true,ca:env.COMMUNITY_DATABASE_CA},
  connectionTimeoutMillis:5000,idleTimeoutMillis:10000,keepAlive:true,keepAliveInitialDelayMillis:4000};
}
// The pooler refused the login: no connection exists, so no SQL can have been sent.
const noFreeConnection=error=>error?.code==='53300'||/EMAXCONN|max clients reached/i.test(error?.message||'');
const counts=entry=>({active:entry.pool.totalCount-entry.pool.idleCount,idle:entry.pool.idleCount,waiting:entry.pool.waitingCount+entry.waiters.length,max:entry.max});
// Only fixed internal labels leave this process. Never emit a stack, SQL or arguments.
function observeHold(entry,limited){
 const stack=new Error().stack||'';
 const name=stack.match(/[\\/](shop|team-store|private-support|admin-support-push|support-events|netflix-room-sheet-sync|netflix-renewal-sheet|netflix-sheet-customer-id|ready-stock-queue|epoint-checkout|epoint-reconcile|epoint-purchase|scheduled-renewals|subscription-reminders|renewal-timing|admin-order-page|admin-dashboard|order-delivery|netflix-room-state|seller-orders|team-v2|admin-directory|service|server|admin-sessions|payment-api|payment-store|ready-stock|team-http|netflix-registry|netflix-room-stock|team-seller-finance|admin-order-list|balance-chat)\.mjs:/)?.[1]??(limited?'worker':'web');
 return start=>{
  const ms=Math.round(performance.now()-start);
  if(ms<=1000)return;
  const minute=Math.floor(Date.now()/60000);
  if(entry.holdMinute!==minute){entry.holdMinute=minute;entry.holdLogs=0;}
  if(entry.holdLogs++<8)entry.log.warn('DATABASE_HOLD',JSON.stringify({name,ms,waiting:counts(entry).waiting}));
 };
}
// Background callers queue here, in order. A caller that still waits after 2 s may take one connection more:
// two jobs that each hold one connection and need a second must not block each other.
function backgroundTurn(entry){
 const next=()=>{
  const now=Date.now();
  while(entry.waiters.length&&(entry.background<entry.backgroundMax||entry.background===entry.backgroundMax&&now-entry.waiters[0].at>=RELIEF_MS)){
   const waiter=entry.waiters.shift();waiter.clear();entry.background++;waiter.resolve();
  }
 };
 entry.next=next;
 return new Promise((resolve,reject)=>{
  const waiter={at:Date.now(),resolve,clear(){clearTimeout(relief);clearTimeout(limit);}};
  const relief=setTimeout(next,RELIEF_MS+5),limit=setTimeout(()=>{
   const at=entry.waiters.indexOf(waiter);if(at>=0)entry.waiters.splice(at,1);waiter.clear();
   reject(Error('timeout exceeded when trying to connect'));
  },BACKGROUND_WAIT_MS);
  entry.waiters.push(waiter);next();
 });
}
async function acquire(entry,connect){
 const limited=background.getStore()===true;
 const observe=observeHold(entry,limited);
 let held=false;
 const free=()=>{if(!held)return;held=false;entry.background--;entry.next();};
 try{
  if(limited){await backgroundTurn(entry);held=true;}
  for(let attempt=0;;attempt++){
   try{
    const client=await connect();
    const acquiredAt=performance.now();
    // pg only listens for idle-client errors. A socket loss between two
    // statements on a checked-out client must not terminate the HTTP process.
    const release=client.release;
    let broken;
    const disconnected=error=>{broken=error;};
    client.on('error',disconnected);
    client.release=error=>{
     client.off('error',disconnected);
     try{release(error||broken);}finally{free();observe(acquiredAt);}
    };
    return client;
   }catch(error){
    // Only the login is repeated, never a statement: work starts after connect() has returned a client.
    if(!noFreeConnection(error)||attempt>=RETRY_MS.length||entry.pool.ending)throw error;
    await wait(RETRY_MS[attempt]+Math.floor(Math.random()*100));
   }
  }
 }catch(error){
  free();
  if(!entry.pool.ending)entry.log.warn('DATABASE_CONNECTION_UNAVAILABLE',JSON.stringify({...counts(entry),background:entry.background}));
  throw error;
 }
}
function open(env,{log=console,create=options=>new pg.Pool(options)}={}){
 if(pools.has(env))return pools.get(env);
 const max=size(env.PG_WEB_POOL_MAX??env.MIRPANEL_PG_POOL_MAX,POOL_LIMIT,POOL_LIMIT);
 // statement_timeout is off unless PG_WEB_STATEMENT_TIMEOUT_MS is set: payment transactions on this pool wait
 // on pg_advisory_xact_lock(714025001), which a worker may hold for longer than 8 s; a timeout there would
 // abort a payment mid-way. Read-only paths are bounded by the client (8 s) and connectionTimeoutMillis.
 const t=Number(env.PG_WEB_STATEMENT_TIMEOUT_MS),timeout=Number.isInteger(t)&&t>=1000&&t<=600000?t:0;
 const pool=create(options(env,max,{statementTimeoutMs:timeout>0?timeout:0}));
 instrumentPg(pool);
 guardPoolErrors(pool,'COMMUNITY_DATABASE',(event,code)=>log.warn(event,code));
 const entry={pool,log,max,background:0,backgroundMax:size(env.PG_WORKER_POOL_MAX,BACKGROUND_LIMIT,Math.max(1,max-1)),waiters:[],next(){}};
 // pool.query() takes its client through pool.connect(callback), so both paths share the limit and the retry.
 const connect=pool.connect.bind(pool);
 pool.connect=callback=>{
  const result=acquire(entry,connect);
  if(typeof callback!=='function')return result;
  result.then(client=>process.nextTick(callback,undefined,client,client.release),error=>process.nextTick(callback,error,undefined,()=>{}));
 };
 entry.worker={
  options:{...pool.options,max:entry.backgroundMax},
  connect:(...args)=>runInBackground(()=>pool.connect(...args)),
  query:(...args)=>runInBackground(()=>pool.query(...args))
 };
 entry.stats=setInterval(()=>{const now=counts(entry);log[now.waiting>0?'warn':'info']('POSTGRES_POOL',now,'background',entry.background);},60000);
 entry.stats.unref?.();
 pools.set(env,entry);
 return entry;
}
export function databasePool(env=process.env,settings){return env.COMMUNITY_DATABASE_URL?open(env,settings).pool:null;}
// Background queues (ready-stock, Netflix sheet, reminders, mailers ...): the same pool with the background limit.
// Never pass it to a request path that shares a transaction with a client taken from databasePool().
export function workerDatabasePool(env=process.env,settings){return env.COMMUNITY_DATABASE_URL?open(env,settings).worker:null;}
export function poolStats(env=process.env){const entry=pools.get(env);return entry?{...counts(entry),background:entry.background}:null;}
export async function closeDatabasePool(env=process.env){
 const entry=pools.get(env);if(!entry)return;
 clearInterval(entry.stats);
 try{await entry.pool.end();}finally{if(pools.get(env)===entry)pools.delete(env);}
}

export async function withDatabaseTransaction(pool,work,{settings,readOnly=false}={}){
 const client=await pool.connect();let broken;
 try{
  await client.query(readOnly?'begin read only':'begin');
  if(settings)await client.query(settings);
  const result=await work(client);
  await client.query('commit');return result;
 }catch(error){
  try{await client.query('rollback');}catch(e){broken=e;}
  throw error;
 }finally{client.release(broken);}
}
