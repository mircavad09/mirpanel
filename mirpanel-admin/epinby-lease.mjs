import {randomUUID} from 'node:crypto';
import {ensureSchema} from './community/schema-setup.mjs';

const lease='mirpanel_community.epinby_worker_lease';
// The previous release holds this session lock for a whole pass and knows nothing about the lease row.
// Claim and fence therefore need both: the lock must be free at that moment and the lease must be ours.
const oldWorker=714025099;
export function ensureEpinbyLease(pool){
 return ensureSchema(pool,'epinby-worker-lease',`
 create table if not exists ${lease}(id boolean primary key check(id),holder uuid not null,until_at timestamptz not null);
 alter table ${lease} enable row level security;
 revoke all on ${lease} from public;`);
}
export const leaseLost=()=>Object.assign(Error('EPINBY_LEASE_LOST'),{code:'EPINBY_LEASE_LOST'});

// No connection is held between the statements: supplier calls run while the pool stays free.
export async function withEpinbyLease(pool,work,{seconds=60}={}){
 const holder=randomUUID();
 const claimed=await pool.query(`insert into ${lease} as l(id,holder,until_at)
  select true,$1,clock_timestamp()+$2::int*interval '1 second' where pg_try_advisory_xact_lock(${oldWorker})
  on conflict(id) do update set holder=excluded.holder,until_at=excluded.until_at
  where l.until_at<=clock_timestamp() returning id`,[holder,seconds]);
 if(!claimed.rowCount)return false;
 // Called immediately before anything that must not happen twice.
 const fence=async()=>{
  const free=(await pool.query(`with old as materialized(select pg_try_advisory_xact_lock(${oldWorker}) free)
   update ${lease} l set until_at=clock_timestamp()+$2::int*interval '1 second' from old
   where old.free and l.holder=$1 and l.until_at>clock_timestamp() returning l.id`,[holder,seconds])).rowCount;
  if(!free)throw leaseLost();
 };
 try{await work(fence);return true;}
 finally{await pool.query(`update ${lease} set until_at=clock_timestamp() where holder=$1`,[holder]);}
}
