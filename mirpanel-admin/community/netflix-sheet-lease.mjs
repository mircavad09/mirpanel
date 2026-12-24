import {randomUUID} from 'node:crypto';
import {ensureSchema} from './schema-setup.mjs';

const lease='mirpanel_community.netflix_sheet_worker_lease';
export function ensureSheetLease(pool){
 return ensureSchema(pool,'netflix-sheet-worker-lease',`
 create table if not exists ${lease}(id boolean primary key check(id),holder uuid not null,until_at timestamptz not null);
 alter table ${lease} enable row level security;
 revoke all on ${lease} from public,anon,authenticated;`);
}

// A short DB transaction claims the worker across instances. Never keep a
// socket checked out during Google quota waits, reads, writes or verification.
export async function withSheetLease(pool,busy,work){
 const holder=randomUUID();
 const claimed=await pool.query(`insert into ${lease} as l(id,holder,until_at)
  select true,$1,clock_timestamp()+interval '5 minutes' where pg_try_advisory_xact_lock(926110213)
  on conflict(id) do update set holder=excluded.holder,until_at=excluded.until_at
  where l.until_at<=clock_timestamp() returning id`,[holder]);
 if(!claimed.rowCount)return busy;
 const renew=async()=>{
  if(!(await pool.query(`update ${lease} set until_at=clock_timestamp()+interval '5 minutes' where holder=$1 and until_at>clock_timestamp() returning id`,[holder])).rowCount)
   throw Error('ROOM_SHEET_LEASE_LOST');
 };
 try{return await work(renew);}
 finally{await pool.query(`update ${lease} set until_at=clock_timestamp() where holder=$1`,[holder]);}
}

export function sheetTransaction(pool,renew){
 let client;
 const start=async()=>{
  client=await pool.connect();
  await client.query('begin');
 };
 const finish=async command=>{
  if(!client)return;
  const held=client;client=null;
  try{await held.query(command);}catch(error){held.release(error);throw error;}
  held.release();
 };
 return {
  start,query:(...args)=>client.query(...args),
  rollback:()=>finish('rollback'),commit:()=>finish('commit'),
  async remote(work){
   if(!renew)return work();
   await finish('commit');
   let result,error;
   try{await renew();result=await work();}catch(e){error=e;}
   await renew();
   await start();
   if(!(await client.query('select pg_try_advisory_xact_lock(926110213) locked')).rows[0].locked)
    throw Error('ROOM_SHEET_LEASE_LOST');
   if(error)throw error;
   return result;
  }
 };
}
