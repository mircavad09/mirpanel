import {readFileSync} from 'node:fs';
import {ensureSchema} from './community/schema-setup.mjs';

const S='mirpanel_community.';
const ddl=readFileSync(new URL('./community/admin-support-push.sql',import.meta.url),'utf8');
export const prepareAdminSupportPush=pool=>ensureSchema(pool,'admin-support-push',ddl,{indexes:[
 ['mirpanel_community.admin_push_recent_customer',"create index concurrently if not exists admin_push_recent_customer on mirpanel_community.support_messages(created_at,id) where sender='customer'"]
]});
export const deviceExpiry=d=>`coalesce(${d}.expires_at,${d}.created_at+interval '90 days')>now()`;
export const staffAllowed=(d,a)=>`${a}.id=${d}.team_id and ${a}.role='staff' and not ${a}.blocked and ${a}.session_version=${d}.team_version`;
export async function recordAdminSupportPush(c,kind,{thread,viewer,tab,turn,idle,lastSeq,teamId}){
 if(!(await c.query("select to_regclass('mirpanel_community.admin_support_push_reads') is not null as ready")).rows[0].ready)return;
 if(kind==='view'){
  if(!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(tab||'')||!Number.isSafeInteger(turn)||turn<1||
    thread&&(!Number.isFinite(idle)||idle<0||idle>=120000))return;
  await c.query(`insert into ${S}admin_support_push_views as v(viewer,tab,turn,thread_id,until_at)
    values($1,$2,$3,$4,now()+($5::int*interval '1 millisecond'))
    on conflict(viewer,tab) do update set turn=excluded.turn,thread_id=excluded.thread_id,until_at=excluded.until_at
    where excluded.turn>=v.turn`,[viewer,tab,turn,thread,thread?120000-Math.trunc(idle):0]);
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
const contact=/[\p{L}\p{N}_.%+\-]+@[\p{L}\p{N}.\-]+|(?:\+?\d[ ().-]*){7,}\d/gu;
const clean=(value,max)=>Array.from(String(value??'').replace(contact,'…').replace(/[\p{Cc}\p{Cf}]/gu,' ').replace(/\s+/g,' ').trim()).slice(0,max).join('');
export function supportPushContent(data){
 const [first,last]=clean(data.name,100).split(' ');
 const name=first&&first!=='…'?first+(last&&last!=='…'?' '+Array.from(last)[0]+'.':''):'Qonaq';
 const order=/^\d{1,12}$/.test(data.order_code||'')?' · №'+data.order_code:'';
 const body=data.problem?'Problem bildirdi'+order:data.mime?.startsWith('image/')?'Şəkil göndərdi':
  data.attachment_id?'Fayl göndərdi':clean(data.body,120)||'Yeni mesaj';
 return {title:data.unread>1?name+' · '+data.unread+' yeni mesaj':name,body};
}

export async function queueAdminSupportPush(pool,binding){
 await pool.query(`insert into ${S}admin_support_push_jobs(message_id,endpoint_hash,thread_id)
  select m.id,d.endpoint_hash,m.thread_id
  from ${S}support_messages m cross join ${S}admin_push_devices d
  left join ${S}team_accounts a on a.id=d.team_id
  where m.sender='customer' and m.deleted_at is null and m.created_at>now()-interval '1 hour'
    and m.created_at>=coalesce(d.support_since,d.created_at) and d.auth_binding=$1 and d.support_enabled and ${deviceExpiry('d')}
    and not ${quietAt('d','m.created_at')}
    and (d.team_id is null or (${staffAllowed('d','a')}))
    and not exists(select 1 from ${S}admin_support_push_jobs j where j.message_id=m.id and j.endpoint_hash=d.endpoint_hash)
  order by m.created_at,m.id,d.endpoint_hash limit 150 on conflict do nothing`,[binding]);
}

export async function drainAdminSupportPush(pool,binding,deliver,report){
 await queueAdminSupportPush(pool,binding);
 await pool.query(`update ${S}admin_support_push_jobs set state='uncertain' where state='sending' and next_at<now()-interval '2 minutes'`);
 for(let n=0;n<12;n++){
  const {rows:[job]}=await pool.query(`with candidate as (
   select j.message_id,j.endpoint_hash,j.thread_id from ${S}admin_support_push_jobs j
   where j.state='queued' and j.next_at<=now()
   order by j.next_at,j.message_id limit 1 for update skip locked
  ), gate as (
   insert into ${S}admin_support_push_gate(endpoint_hash,thread_id,next_at)
   select endpoint_hash,thread_id,now()+interval '30 seconds' from candidate
   on conflict(endpoint_hash,thread_id) do update set next_at=excluded.next_at
   where ${S}admin_support_push_gate.next_at<=now() returning endpoint_hash,thread_id
  )
  update ${S}admin_support_push_jobs j set state=case when g.endpoint_hash is null then 'queued' else 'sending' end,
   attempts=j.attempts+case when g.endpoint_hash is null then 0 else 1 end,
   next_at=case when g.endpoint_hash is null then now()+interval '30 seconds' else now() end
  from candidate c left join gate g using(endpoint_hash,thread_id)
  where j.message_id=c.message_id and j.endpoint_hash=c.endpoint_hash
  returning j.message_id,j.thread_id,j.endpoint_hash,j.state,j.attempts`);
  if(!job)return;
  if(job.state!=='sending')continue;
  const args=[job.endpoint_hash,job.thread_id,job.message_id,binding];
  const {rows:[data]}=await pool.query(`select d.subscription_cipher,d.team_id,m.id,m.seq,gate.last_seq as previous_seq,m.attachment_id,
   f.mime,left(m.body,480) body,m.problem_payload->>'kind'='report' problem,
   m.problem_payload->>'orderCode' order_code,u.name,
   (select count(*)::int from ${S}support_messages unread
    where unread.thread_id=t.id and unread.sender='customer' and unread.deleted_at is null
    and unread.seq>coalesce(r.last_seq,0)) unread
   from ${S}admin_push_devices d
   join ${S}owner_identity o on o.id and o.user_id=d.owner_id
   join ${S}"user" owner on owner.id=o.user_id and owner."emailVerified"
   join ${S}support_threads t on t.id=$2 and t.status<>'closed'
   join ${S}admin_support_push_gate gate on gate.endpoint_hash=d.endpoint_hash and gate.thread_id=t.id
   join ${S}support_messages anchor on anchor.id=$3 and anchor.thread_id=t.id and anchor.sender='customer'
   join lateral(select m.id,m.seq,m.attachment_id,m.body,m.problem_payload,m.created_at,m.deleted_at
    from ${S}support_messages m where m.thread_id=t.id and m.sender='customer' and m.deleted_at is null
     and m.seq>=anchor.seq and not ${quietAt('d','m.created_at')}
    order by m.seq desc limit 1) m on true
   left join ${S}team_accounts a on a.id=d.team_id
   left join ${S}admin_support_push_assignees assigned on assigned.thread_id=t.id
   left join ${S}admin_support_push_reads r on r.thread_id=t.id and r.viewer=${viewer('d')}
   left join ${S}"user" u on u.id=t.user_id
   left join ${S}support_files f on f.id=m.attachment_id and f.thread_id=t.id
   where d.endpoint_hash=$1 and d.auth_binding=$4 and d.support_enabled and ${deviceExpiry('d')}
    and m.deleted_at is null and m.created_at>=coalesce(d.support_since,d.created_at) and m.created_at>now()-interval '1 hour'
    and anchor.seq>gate.last_seq
    and m.seq>coalesce(r.last_seq,0)
    and (d.team_id is null or (${staffAllowed('d','a')} and
      (t.assigned_to is null or (t.assigned_to=d.owner_id and assigned.team_id=a.id))))
    and not ${quietAt('d','now()')} and not ${quietAt('d','m.created_at')}
    and not exists(select 1 from ${S}admin_support_push_views v
      where v.viewer=${viewer('d')} and v.thread_id=t.id and v.until_at>now())`,args);
  let state='skipped';
  if(data){
   // Record the covered range before the network call. On restart, ambiguous
   // acceptance is not replayed through a second queued message.
   await pool.query(`update ${S}admin_support_push_gate set last_seq=greatest(last_seq,$3) where endpoint_hash=$1 and thread_id=$2`,
    [job.endpoint_hash,job.thread_id,data.seq]);
   try{
    await deliver(pool,data.subscription_cipher,{kind:'support',id:data.id,threadId:job.thread_id,
     panel:data.team_id?'team':'admin',...supportPushContent(data)},3600);
    state='sent';
    await pool.query(`update ${S}admin_support_push_jobs j set state='sent'
     from ${S}support_messages m where j.endpoint_hash=$1 and j.thread_id=$2 and j.state='queued'
      and m.id=j.message_id and m.seq<=$3`,[job.endpoint_hash,job.thread_id,data.seq]);
   }catch(error){
    report(error);
    if([404,410].includes(error.statusCode)){
     await pool.query(`delete from ${S}admin_push_devices where endpoint_hash=$1 and subscription_cipher=$2`,[job.endpoint_hash,data.subscription_cipher]);
     state='expired';
    }else if((error.statusCode===429||error.statusCode>=500&&error.statusCode<=599)&&job.attempts<3){
     state='queued';
     await pool.query(`update ${S}admin_support_push_gate set last_seq=$4 where endpoint_hash=$1 and thread_id=$2 and last_seq=$3`,
      [job.endpoint_hash,job.thread_id,data.seq,data.previous_seq]);
    }
    else state='uncertain';
   }
  }
  await pool.query(`update ${S}admin_support_push_jobs set state=$3,next_at=now()+interval '30 seconds'
   where endpoint_hash=$1 and message_id=$2 and state='sending'`,[job.endpoint_hash,job.message_id,state]);
 }
}
