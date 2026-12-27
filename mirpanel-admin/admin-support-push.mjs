import {readFileSync} from 'node:fs';
import {ensureSchema} from './community/schema-setup.mjs';
export {supportPushContent} from './community/public/support-notice-content.js';

const S='mirpanel_community.';
const ddl=readFileSync(new URL('./community/admin-support-push.sql',import.meta.url),'utf8');
export const prepareAdminSupportPush=pool=>ensureSchema(pool,'admin-support-push',ddl,{indexes:[
 ['mirpanel_community.admin_push_recent_customer',"create index concurrently if not exists admin_push_recent_customer on mirpanel_community.support_messages(created_at,id) where sender='customer'"]
]});
// A durable cutover recorded once across all deploys; legacy queued alerts must not replay.
export const prepareInstantSupportPush=pool=>ensureSchema(pool,'admin-support-push-bd2',
 'alter table mirpanel_community.admin_support_push_views add column if not exists push_current boolean not null default false;');
export const PUSH_VIEW_MS=20000;
export const deviceExpiry=d=>`coalesce(${d}.expires_at,${d}.created_at+interval '90 days')>now()`;
export const staffAllowed=(d,a)=>`${a}.id=${d}.team_id and ${a}.role='staff' and not ${a}.blocked and ${a}.session_version=${d}.team_version`;
export async function recordAdminSupportPush(c,kind,{thread,viewer,tab,turn,idle,lastSeq,teamId}){
 if(!(await c.query("select to_regclass('mirpanel_community.admin_support_push_reads') is not null as ready")).rows[0].ready)return;
 if(kind==='view'){
  if(!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(tab||'')||!Number.isSafeInteger(turn)||turn<1||
    thread&&(!Number.isFinite(idle)||idle<0))return;
  await c.query(`insert into ${S}admin_support_push_views as v(viewer,tab,turn,thread_id,until_at,push_current)
    values($1,$2,$3,$4,now()+($5::int*interval '1 millisecond'),true)
    on conflict(viewer,tab) do update set turn=excluded.turn,thread_id=excluded.thread_id,until_at=excluded.until_at,push_current=true
    where excluded.turn>=v.turn`,[viewer,tab,turn,thread,thread?Math.max(0,PUSH_VIEW_MS-Math.trunc(idle)):0]);
 }else if(kind==='read'){
  await c.query(`insert into ${S}admin_support_push_reads as r(thread_id,viewer,last_seq)
    values($1,$2,least($3::bigint,coalesce((select max(seq) from ${S}support_messages where thread_id=$1),0)))
    on conflict(thread_id,viewer) do update set last_seq=greatest(r.last_seq,excluded.last_seq)`,[thread,viewer,lastSeq]);
 }else if(teamId){
  await c.query(`insert into ${S}admin_support_push_assignees(thread_id,team_id,assigned_at) values($1,$2,now())
    on conflict(thread_id) do update set team_id=excluded.team_id,assigned_at=excluded.assigned_at`,[thread,teamId]);
 }else await c.query(`delete from ${S}admin_support_push_assignees where thread_id=$1`,[thread]);
}
export const quietAt=(d,time)=>`(${d}.quiet and (${time} at time zone 'Asia/Baku')::time < time '10:00')`;
const viewer=d=>`coalesce(${d}.team_id::text,'owner')`;

export async function queueAdminSupportPush(pool,binding){
 return (await pool.query(`insert into ${S}admin_support_push_jobs(message_id,endpoint_hash,thread_id)
  select m.id,d.endpoint_hash,m.thread_id
  from ${S}support_messages m cross join ${S}admin_push_devices d
  left join ${S}team_accounts a on a.id=d.team_id
  where (m.sender='customer' or (d.team_id is null and m.sender='system' and m.request_hash='redirect-owner')) and m.deleted_at is null and m.created_at>now()-interval '1 hour'
    and m.created_at>=(select applied_at from ${S}runtime_schema_versions where name='admin-support-push-bd2')
    and m.created_at>=coalesce(d.support_since,d.created_at) and d.auth_binding=$1 and d.support_enabled and ${deviceExpiry('d')}
    and not ${quietAt('d','m.created_at')}
    and (d.team_id is null or (${staffAllowed('d','a')}))
    and not exists(select 1 from ${S}admin_support_push_jobs j where j.message_id=m.id and j.endpoint_hash=d.endpoint_hash)
  order by m.seq,d.endpoint_hash limit 150 on conflict do nothing`,[binding])).rowCount===150;
}

export function pushRetryMs(error,now=Date.now()){
 const header=error.headers?.['retry-after'];
 const value=header==null?NaN:/^\d+$/.test(String(header).trim())?Number(header)*1000:Date.parse(header)-now;
 return Number.isFinite(value)?Math.max(0,value):5000;
}

export async function drainAdminSupportPush(pool,binding,deliver,report,{interrupt}={}){
 // Serialize database operations, not device transports. No checked-out
 // client is retained when Web Push is waiting on the network.
 let tail=Promise.resolve();
 const raw=pool,db={query(...args){const work=tail.then(()=>raw.query(...args));tail=work.catch(()=>{});return work;}};
 pool=db;
 let more=await queueAdminSupportPush(pool,binding);
 await pool.query(`update ${S}admin_support_push_jobs set state='uncertain' where state='sending' and next_at<now()-interval '2 minutes'`);
 const claim=limit=>pool.query(`with candidate as (
   select d.endpoint_hash,x.message_id from ${S}admin_push_devices d
   cross join lateral(
    select j.message_id,m.seq from ${S}admin_support_push_jobs j
    join ${S}support_messages m on m.id=j.message_id
    where j.endpoint_hash=d.endpoint_hash and j.state='queued' and j.next_at<=now()
    and m.created_at>=(select applied_at from ${S}runtime_schema_versions where name='admin-support-push-bd2')
    order by m.seq limit 1
   ) x where d.auth_binding=$2 and not exists(
    select 1 from ${S}admin_support_push_jobs busy where busy.endpoint_hash=d.endpoint_hash and busy.state='sending')
   order by x.seq,d.endpoint_hash limit $1 for update of d skip locked
  )
  update ${S}admin_support_push_jobs j set state='sending',attempts=j.attempts+1,next_at=now()
  from candidate c where j.message_id=c.message_id and j.endpoint_hash=c.endpoint_hash and j.state='queued'
  returning j.message_id,j.thread_id,j.endpoint_hash,j.attempts`,[limit,binding]);
 async function sendJob(job){
  const args=[job.endpoint_hash,job.thread_id,job.message_id,binding];
  const {rows:[data]}=await pool.query(`select d.subscription_cipher,d.team_id,m.id,m.created_at,m.attachment_id,
   f.mime,m.sender='system' redirected,left(m.body,480) body,m.problem_payload->>'kind'='report' problem,
   m.problem_payload->>'orderCode' order_code,
   coalesce(nullif(trim(concat_ws(' ',p.first_name,p.last_name)),''),nullif(p.display_name,''),u.name) name,
   exists(select 1 from ${S}profile_media pm where pm.user_id=p.user_id and pm.kind='avatar' and pm.id::text||'.webp'=p.avatar_path) has_avatar
   from ${S}admin_push_devices d
   join ${S}owner_identity o on o.id and o.user_id=d.owner_id
   join ${S}"user" owner on owner.id=o.user_id and owner."emailVerified"
   join ${S}support_threads t on t.id=$2 and t.status<>'closed'
   join ${S}support_messages m on m.id=$3 and m.thread_id=t.id and (m.sender='customer' or (d.team_id is null and m.sender='system' and m.request_hash='redirect-owner' and t.assigned_to=d.owner_id and not exists(select 1 from ${S}support_actions r where r.thread_id=t.id and r.kind='resolve-redirect' and r.created_at>=m.created_at)))
   left join ${S}team_accounts a on a.id=d.team_id
   left join ${S}admin_support_push_assignees assigned on assigned.thread_id=t.id
   left join ${S}admin_support_push_reads r on r.thread_id=t.id and r.viewer=${viewer('d')}
   left join ${S}"user" u on u.id=t.user_id
   left join ${S}community_profiles p on p.user_id=u.id and not p.blocked
   left join ${S}support_files f on f.id=m.attachment_id and f.thread_id=t.id
   where d.endpoint_hash=$1 and d.auth_binding=$4 and d.support_enabled and ${deviceExpiry('d')}
    and m.deleted_at is null and m.created_at>=coalesce(d.support_since,d.created_at) and m.created_at>now()-interval '1 hour'
    and m.seq>coalesce(r.last_seq,0)
    and (d.team_id is null or (${staffAllowed('d','a')} and
      (t.assigned_to is null or (t.assigned_to=d.owner_id and assigned.team_id=a.id))))
    and not ${quietAt('d','now()')} and not ${quietAt('d','m.created_at')}
    and not exists(select 1 from ${S}admin_support_push_views v
      where v.viewer=${viewer('d')} and v.thread_id=t.id and v.until_at>now()
       and v.push_current)`,args);
  let state='skipped',retry=0;
  if(data){
   try{
    await deliver(pool,data.subscription_cipher,{kind:'support',id:data.id,threadId:job.thread_id,
     panel:data.team_id?'team':'admin'},3600,{...data,icon:data.has_avatar?
      (data.team_id?'/api/team/panel/admin':'/api/admin')+'/community/support/avatar?id='+job.thread_id:null});
    state='sent';
   }catch(error){
    report(error);
    if([404,410].includes(error.statusCode)){
     await pool.query(`delete from ${S}admin_push_devices where endpoint_hash=$1 and subscription_cipher=$2`,[job.endpoint_hash,data.subscription_cipher]);
     state='expired';
    }else if((error.statusCode===429||error.statusCode>=500&&error.statusCode<=599)&&job.attempts<3){
     state='queued';
     retry=pushRetryMs(error);
    }
    else state='uncertain';
   }
  }
  await pool.query(`update ${S}admin_support_push_jobs set state=$3,next_at=now()+($4::double precision*interval '1 millisecond')
   where endpoint_hash=$1 and message_id=$2 and state='sending'`,[job.endpoint_hash,job.message_id,state,retry]);
 }
 const active=new Set();
 for(let rounds=0;rounds<300;rounds++){
  const jobs=active.size<12?(await claim(12-active.size)).rows:[];
  for(const job of jobs){
   const pending=sendJob(job).catch(report).finally(()=>active.delete(pending));active.add(pending);
  }
  if(jobs.length)continue;
  if(!active.size){
   if(!more)return;
   more=await queueAdminSupportPush(pool,binding);
   continue;
  }
  const alert=interrupt?.();
  try{if(await Promise.race([...active,...(alert?[alert.promise]:[])])==='wake')more=await queueAdminSupportPush(pool,binding);}
  finally{alert?.cancel();}
 }
 await Promise.all(active);
 return true;
}
