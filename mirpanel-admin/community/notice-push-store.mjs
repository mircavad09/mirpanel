// Phone notices that are neither "ready" nor "cancelled". A table of its own: a server of the previous version
// would read an unknown kind in customer_push_jobs as a cancelled order.
import {ensureSchema} from './schema-setup.mjs';

const S='mirpanel_community.';
export const NOTICE_JOBS=S+'customer_notice_push_jobs';
export const noticePushSchema=`create table if not exists ${NOTICE_JOBS}(
 id uuid primary key,event_key text not null,endpoint_hash text not null,user_id text not null,kind text not null,order_code text not null,
 ref jsonb not null,state text not null default 'queued',attempts integer not null default 0,
 next_at timestamptz not null default now(),created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(event_key,endpoint_hash));
create index if not exists customer_notice_push_jobs_queue on ${NOTICE_JOBS}(next_at) where state='queued';
alter table ${NOTICE_JOBS} enable row level security;
revoke all on ${NOTICE_JOBS} from public,anon,authenticated;`;
export const ensureNoticePush=pool=>ensureSchema(pool,'customer-notice-push',noticePushSchema);
// One row per event and device that the customer switched on in the profile. Carries no login and no name.
export async function queueNoticePush(c,{userId,key,kind,orderCode,ref}){
 if(!(await c.query(`select to_regclass('${S}customer_push_devices') is not null ok`)).rows[0].ok)return 0;
 return (await c.query(`insert into ${NOTICE_JOBS}(id,event_key,endpoint_hash,user_id,kind,order_code,ref)
  select gen_random_uuid(),$1,d.endpoint_hash,d.user_id,$3,$4,$5 from ${S}customer_push_devices d where d.user_id=$2 on conflict(event_key,endpoint_hash) do nothing`,[key,userId,kind,orderCode,ref])).rowCount;
}
