import pg from 'pg';
import {guardPoolErrors} from './pool-recovery.mjs';
import {instrumentPg} from './egress-stats.mjs';

// Two pools on the same database: "web" for customer/admin HTTP requests and "worker" for background
// queues (ready-stock queue, Netflix sheet, reminders, mailers ...), so a busy worker cannot make /quote or
// /wallet wait. Defaults 8 + 2 = 10 connections; PG_WEB_POOL_MAX / PG_WORKER_POOL_MAX are only read here.
// Advisory locks are database-wide, so locking is the same whichever pool a transaction uses.
const pools=new WeakMap(),workers=new WeakMap();
const size=(value,fallback)=>{const n=Number(value??fallback);return Number.isInteger(n)&&n>=1&&n<=50?n:fallback;};
const info=(pool,max)=>pool?{total:pool.totalCount,idle:pool.idleCount,waiting:pool.waitingCount,max}:null;
function options(env,max,extra={}){
 return {connectionString:env.COMMUNITY_DATABASE_URL,max,
  options:'-c search_path=mirpanel_community,public'+(extra.statementTimeoutMs?' -c statement_timeout='+extra.statementTimeoutMs:''),
  ssl:env.COMMUNITY_TEST==='true'?false:{rejectUnauthorized:true,ca:env.COMMUNITY_DATABASE_CA},
  connectionTimeoutMillis:5000,idleTimeoutMillis:10000,keepAlive:true,keepAliveInitialDelayMillis:4000};
}
export function databasePool(env=process.env,{log=console,create=options=>new pg.Pool(options)}={}){
 if(!env.COMMUNITY_DATABASE_URL)return null;
 if(pools.has(env))return pools.get(env).pool;
 // PG_WEB_POOL_MAX; the older MIRPANEL_PG_POOL_MAX is still honoured when it is the only one set.
 const max=size(env.PG_WEB_POOL_MAX??env.MIRPANEL_PG_POOL_MAX,8);
 // statement_timeout is off unless PG_WEB_STATEMENT_TIMEOUT_MS is set: payment transactions on this pool wait
 // on pg_advisory_xact_lock(714025001), which a worker may hold for longer than 8 s; a timeout there would
 // abort a payment mid-way. Read-only paths are bounded by the client (8 s) and connectionTimeoutMillis.
 const t=Number(env.PG_WEB_STATEMENT_TIMEOUT_MS),timeout=Number.isInteger(t)&&t>=1000&&t<=600000?t:0;
 const pool=create(options(env,max,{statementTimeoutMs:timeout>0?timeout:0}));
 instrumentPg(pool);
 guardPoolErrors(pool,'COMMUNITY_DATABASE',(event,code)=>log.warn(event,code));
 const stats=setInterval(()=>{
  const worker=workers.get(env);const web=info(pool,max),back=worker?info(worker.pool,worker.max):null;
  if(web.waiting>0||back?.waiting>0)log.warn('POSTGRES_POOL web',web,'worker',back);else log.info('POSTGRES_POOL web',web,'worker',back);
 },60000);
 stats.unref?.();
 pools.set(env,{pool,stats,max});
 return pool;
}
// Background workers only. Never pass it to a request path that shares a transaction with a web-pool client.
export function workerDatabasePool(env=process.env,{log=console,create=options=>new pg.Pool(options)}={}){
 if(!env.COMMUNITY_DATABASE_URL)return null;
 if(workers.has(env))return workers.get(env).pool;
 const max=size(env.PG_WORKER_POOL_MAX,2);
 const pool=create(options(env,max));
 instrumentPg(pool);
 guardPoolErrors(pool,'COMMUNITY_DATABASE_WORKER',(event,code)=>log.warn(event,code));
 workers.set(env,{pool,max});
 return pool;
}
export function poolStats(env=process.env){const web=pools.get(env),worker=workers.get(env);return {web:web?info(web.pool,web.max):null,worker:worker?info(worker.pool,worker.max):null};}
export async function closeDatabasePool(env=process.env){
 const current=pools.get(env),worker=workers.get(env);
 if(current)clearInterval(current.stats);
 try{await Promise.all([current?.pool.end(),worker?.pool.end()]);}
 finally{if(current&&pools.get(env)===current)pools.delete(env);if(worker&&workers.get(env)===worker)workers.delete(env);}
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
