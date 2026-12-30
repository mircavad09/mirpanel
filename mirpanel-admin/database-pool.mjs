import {AsyncLocalStorage} from 'node:async_hooks';
import {setTimeout as wait} from 'node:timers/promises';
import pg from 'pg';
import {guardPoolErrors} from './pool-recovery.mjs';
import {instrumentPg} from './egress-stats.mjs';
import {routeTemplate,countRoute,countWait} from './route-stats.mjs';

// One pool per process. The session-mode pooler grants 15 connections to the whole project and a deploy runs
// the old and the new server together for one to two minutes, so one process may hold at most 6: 6 + 6 = 12,
// which leaves 3 free. PG_WEB_POOL_MAX / MIRPANEL_PG_POOL_MAX can lower this, never raise it.
// Background work (runInBackground, workerDatabasePool) shares the pool but holds only a few of its connections
// (PG_WORKER_POOL_MAX, default 2), so a busy worker cannot make /quote, /wallet or a payment wait.
// Advisory locks are database-wide, so locking is the same for both.
export const POOL_LIMIT=6;
const BACKGROUND_LIMIT=2,RETRY_MS=[150,300,600,1000,1500];
const pools=new WeakMap(),background=new AsyncLocalStorage();
export const runInBackground=(work,name)=>background.run({kind:'background',name:name??background.getStore()?.name},work);
export function runForRoute(path,work){
 const customer=/^\/api\/(?:auth\/|payments\/(?:shop\/|epoint\/|(?:my-orders|panel|inventory|storefront|orders|receipts)(?:\/|$))|community\/(?!staff\/|support-workspace\/|order-mail-webhook)|webhooks\/epinby$)/.test(path);
 const name=path==='/api/team/seller-orders'?'seller-orders':undefined;
 const route=routeTemplate(path);countRoute(route);
 return background.run({kind:customer?'customer':'panel',name,route,waited:{ms:0}},work);
}
// How long the queries of this request have waited for a connection so far, added together.
export const poolWaitedMs=()=>background.getStore()?.waited?.ms??0;
export function poolOperation(name,work){
 const scope=background.getStore();
 return background.run({...scope,kind:scope?.kind??'panel',name},work);
}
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
 const scope=background.getStore();
 const module=stack.match(/[\\/](seller-finance|seller-orders|seller-balance|shop|team-store|private-support|admin-support-push|support-events|netflix-room-sheet-sync|netflix-renewal-sheet|netflix-sheet-customer-id|ready-stock-queue|epoint-checkout|epoint-reconcile|epoint-purchase|scheduled-renewals|subscription-reminders|renewal-timing|admin-order-page|admin-dashboard|order-delivery|netflix-room-state|team-v2|admin-directory|service|server|admin-sessions|payment-api|payment-store|ready-stock|netflix-registry|netflix-room-stock|admin-order-list|balance-chat|order-mailer|order-mail|customer-order-mail|seller-notifications|support-push|support-ai|ready-stock-worker|order-mail-worker|ready-stock-management|ready-stock-view|support-workspace)\.mjs:/)?.[1];
 const name=scope?.name==='seller-orders'?'seller-orders':module??scope?.name??(limited?'background-task':'web');
 return start=>{
  const ms=Math.round(performance.now()-start);
  if(ms<=1000)return;
  const minute=Math.floor(Date.now()/60000);
  if(entry.holdMinute!==minute){entry.holdMinute=minute;entry.holdLogs=0;}
 if(ms>3000||entry.holdLogs++<8)entry.log.warn('DATABASE_HOLD',JSON.stringify({name,ms,waiting:counts(entry).waiting,...(scope?{class:scope.kind}:{})}));
 };
}
// Admission happens before pg.connect: a panel backlog never fills pg's FIFO.
function turn(entry,kind){
 const next=()=>{
  while(entry.borrowed<entry.max){
   const index=entry.waiters.findIndex(w=>w.kind==='customer');
   const other=entry.borrowed-entry.customers;
   const i=index>=0?index:other>=Math.max(1,entry.max-2)?-1:entry.waiters.findIndex(w=>w.kind!=='background'||entry.background<entry.backgroundMax||
    (entry.background===entry.backgroundMax&&w.relief&&entry.waiters.every(v=>v.kind==='background')));
   if(i<0)break;
   const w=entry.waiters.splice(i,1)[0];
   clearTimeout(w.timer);
   clearTimeout(w.grace);
   entry.borrowed++;
   if(w.kind==='customer')entry.customers++;
   if(w.kind==='background')entry.background++;
   w.resolve();
  }
 };
 entry.next=next;
 return new Promise((resolve,reject)=>{
  const waiter={kind,resolve};
  if(kind==='background')waiter.grace=setTimeout(()=>{waiter.relief=true;next();},2000);
  waiter.timer=setTimeout(()=>{
   const i=entry.waiters.indexOf(waiter);
   if(i<0)return;
   entry.waiters.splice(i,1);
   clearTimeout(waiter.grace);
   reject(Object.assign(Error('Database admission busy'),{status:503,code:'POOL_BUSY'}));
  },5000);
  entry.waiters.push(waiter);next();
  entry.peakWaiting=Math.max(entry.peakWaiting||0,entry.waiters.length);
 });
}
async function acquire(entry,connect){
 const scope=background.getStore(),kind=scope?.kind??'panel';
 const limited=kind==='background';
 if(!background.getStore()&&!entry.unknown){entry.unknown=true;entry.log.warn('DATABASE_UNCLASSIFIED','panel');}
 const observe=observeHold(entry,limited);
 let held=false;
 const free=()=>{if(!held)return;held=false;entry.borrowed--;if(limited)entry.background--;if(kind==='customer')entry.customers--;entry.next();};
 try{
  const waitingSince=performance.now(),label=scope?.route??(limited?'(background)':'(other)');
  try{await turn(entry,kind);}catch(error){countWait(label,performance.now()-waitingSince,true);throw error;}
  held=true;countWait(label,performance.now()-waitingSince);if(scope?.waited)scope.waited.ms+=performance.now()-waitingSince;
  if(kind==='customer')entry.customerWait?.(performance.now()-waitingSince);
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
  if(!entry.pool.ending&&error.code!=='POOL_BUSY')entry.log.warn('DATABASE_CONNECTION_UNAVAILABLE',JSON.stringify({...counts(entry),background:entry.background}));
  throw error;
 }
}
function open(env,{log=console,customerWait,create=options=>new pg.Pool(options)}={}){
 if(pools.has(env))return pools.get(env);
 const max=size(env.PG_WEB_POOL_MAX??env.MIRPANEL_PG_POOL_MAX,POOL_LIMIT,POOL_LIMIT);
 // statement_timeout is off unless PG_WEB_STATEMENT_TIMEOUT_MS is set: payment transactions on this pool wait
 // on pg_advisory_xact_lock(714025001), which a worker may hold for longer than 8 s; a timeout there would
 // abort a payment mid-way. Read-only paths are bounded by the client (8 s) and connectionTimeoutMillis.
 const t=Number(env.PG_WEB_STATEMENT_TIMEOUT_MS),timeout=Number.isInteger(t)&&t>=1000&&t<=600000?t:0;
 const pool=create(options(env,max,{statementTimeoutMs:timeout>0?timeout:0}));
 instrumentPg(pool);
 guardPoolErrors(pool,'COMMUNITY_DATABASE',(event,code)=>log.warn(event,code));
 const entry={pool,log,max,customerWait,borrowed:0,customers:0,background:0,backgroundMax:size(env.PG_WORKER_POOL_MAX,BACKGROUND_LIMIT,Math.min(2,Math.max(1,max-1))),waiters:[],next(){}};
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
 entry.stats=setInterval(()=>{const now=counts(entry);log[now.waiting>0?'warn':'info']('POSTGRES_POOL',now,'background',entry.background,'peakWaiting:',entry.peakWaiting||0);entry.peakWaiting=now.waiting;},60000);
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
