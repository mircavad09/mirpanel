import pg from 'pg';
import {guardPoolErrors} from './pool-recovery.mjs';

const pools=new WeakMap();
export function databasePool(env=process.env,{log=console,create=options=>new pg.Pool(options)}={}){
 if(!env.COMMUNITY_DATABASE_URL)return null;
 if(pools.has(env))return pools.get(env).pool;
 const configured=Number(env.MIRPANEL_PG_POOL_MAX||5);
 const max=Number.isInteger(configured)&&configured>=2&&configured<=50?configured:5;
 const pool=create({connectionString:env.COMMUNITY_DATABASE_URL,max,
  options:'-c search_path=mirpanel_community,public',
  ssl:env.COMMUNITY_TEST==='true'?false:{rejectUnauthorized:true,ca:env.COMMUNITY_DATABASE_CA},
  connectionTimeoutMillis:5000,idleTimeoutMillis:10000,keepAlive:true,keepAliveInitialDelayMillis:4000});
 guardPoolErrors(pool,'COMMUNITY_DATABASE',(event,code)=>log.warn(event,code));
 const stats=setInterval(()=>{
  const info={total:pool.totalCount,idle:pool.idleCount,waiting:pool.waitingCount,max};
  if(info.waiting>0)log.warn('POSTGRES_POOL',info);else log.info('POSTGRES_POOL',info);
 },60000);
 stats.unref?.();
 pools.set(env,{pool,stats});
 return pool;
}
export async function closeDatabasePool(env=process.env){
 const current=pools.get(env);if(!current)return;
 clearInterval(current.stats);
 try{await current.pool.end();}finally{if(pools.get(env)===current)pools.delete(env);}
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
