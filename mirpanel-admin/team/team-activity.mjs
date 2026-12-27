import {ensureSchema} from '../community/schema-setup.mjs';
import {ensureTeamOnline,readTeamOnline,IDLE_MS} from './team-online.mjs';

const schema = `create table if not exists mirpanel_community.team_activity(
 account_id uuid not null references mirpanel_community.team_accounts(id) on delete cascade,
 day date not null, first_seen_at timestamptz not null, last_seen_at timestamptz,
 active_seconds int not null default 0, login_count int not null default 0,
 primary key(account_id, day))`;
const activity = 'mirpanel_community.team_activity';
const samples = 'mirpanel_community.staff_activity_sessions';
const logins = 'mirpanel_community.staff_activity_logins';
const sessionSchema=`create table if not exists ${samples}(
 account_id uuid not null references mirpanel_community.team_accounts(id) on delete cascade,
 seen_at timestamptz not null, active_seconds int not null check(active_seconds between 0 and 60),
 page text not null, primary key(account_id,seen_at));
create table if not exists ${logins}(
 account_id uuid not null references mirpanel_community.team_accounts(id) on delete cascade,
 seen_at timestamptz not null, primary key(account_id,seen_at));
revoke all on ${samples},${logins} from public;`;
const bakuDay = "($2::timestamptz at time zone 'Asia/Baku')::date";
const activityWindows=new WeakMap();
export async function ensureTeamActivity(pool){
 await ensureSchema(pool,'team-activity-v1',schema);
 await ensureSchema(pool,'staff-activity-sessions-v1',sessionSchema);
 await ensureTeamOnline(pool);
}

function heartbeat(pool,id,now,write){
 let window=activityWindows.get(pool);
 if(!window){window=new Map();activityWindows.set(pool,window);}
 // This map is ordered by the last admitted heartbeat, not by followers.
 for(const [key,value] of window){if(now-value.at<60000)break;if(!value.pending)window.delete(key);}
 const previous=window.get(id);
 if(previous&&(previous.pending||now-previous.at<60000))return previous.pending??Promise.resolve(true);
 const current={at:now,pending:null};window.set(id,current);
 current.pending=write().then(ok=>{current.pending=null;return ok;},error=>{window.delete(id);throw error;});
 return current.pending;
}

// Logins, and minute samples from panels opened before the interval counter was released.
export async function recordTeamActivity(pool, id, now, visibleSeconds, page='') {
 const timestamp = new Date(now).toISOString();
 if(visibleSeconds===undefined){
  await ensureTeamActivity(pool);
  await pool.query(`with entry as (insert into ${activity}(account_id,day,first_seen_at,login_count)
   values($1,${bakuDay},$2,1) on conflict(account_id,day)
   do update set login_count=${activity}.login_count+1,
     first_seen_at=case when ${activity}.login_count=0 then excluded.first_seen_at else ${activity}.first_seen_at end
   returning account_id) insert into ${logins}(account_id,seen_at) select account_id,$2 from entry on conflict do nothing`,[id,timestamp]);
  return true;
 }
 return heartbeat(pool,id,now,async()=>{
 await ensureTeamActivity(pool);
 const result=await pool.query(`with pulse as (insert into ${activity}(account_id,day,first_seen_at,last_seen_at)
  values($1,${bakuDay},$2,$2) on conflict(account_id,day)
  do update set last_seen_at=excluded.last_seen_at,
    active_seconds=${activity}.active_seconds+
      case when excluded.last_seen_at-${activity}.last_seen_at<=interval '120 seconds'
       then least($3::int,floor(extract(epoch from excluded.last_seen_at-${activity}.last_seen_at))::int)
       else 0 end
  where ${activity}.last_seen_at is null or excluded.last_seen_at>=${activity}.last_seen_at+interval '60 seconds'
  returning account_id)
  insert into ${samples}(account_id,seen_at,active_seconds,page)
  select account_id,$2,least($3::int,60),$4 from pulse on conflict do nothing`,
  [id,timestamp,visibleSeconds,page]);
 return result.rowCount===1;
 });
}

export async function readTeamActivity(pool, now) {
 await ensureTeamActivity(pool);
 const timestamp = new Date(now).toISOString();
 const day = "($1::timestamptz at time zone 'Asia/Baku')::date";
 const bounds = `(select (${day}::timestamp at time zone 'Asia/Baku') start_at)`;
 const relations = (await pool.query(`select to_regclass('mirpanel_community.team_profiles') profiles,
   to_regclass('mirpanel_community.seller_sales') sales`)).rows[0];
 const [profiles,logs,sales,logins,onlineTime] = await Promise.all([
  pool.query(`select a.id,a.blocked,l.last_seen_at,
    ${relations.profiles?"nullif(trim(concat_ws(' ',p.first_name,p.last_name)),'') name, (p.avatar is not null) has_avatar,p.avatar_version,p.lang":"null name,false has_avatar,null avatar_version,null lang"}
    from mirpanel_community.team_accounts a
    left join lateral(select last_seen_at from ${activity} where account_id=a.id and last_seen_at is not null order by day desc limit 1) l on true
    ${relations.profiles?'left join mirpanel_community.team_profiles p on p.account_id=a.id':''}`),
  pool.query(`select actor_id,count(distinct target) filter(where action='support.send')::int replies,
    count(distinct target) filter(where action='order.delivery'
      and coalesce(detail->>'path','') not like '%/delivery-recheck')::int deliveries
    ,count(distinct target) filter(where action='team.chat.problem.resolve')::int resolved
    from mirpanel_community.team_audit_log cross join ${bounds} b
    where created_at>=b.start_at and created_at<=$1 and action in ('support.send','order.delivery','team.chat.problem.resolve') group by actor_id`,[timestamp]),
  relations.sales?pool.query(`select account_id,count(distinct target_id)::int deliveries,
    case when count(*)=count(sell_usd-cost_usd) then sum(sell_usd-cost_usd) end profit
    from mirpanel_community.seller_sales cross join ${bounds} b
    where source='order' and status='active' and created_at>=b.start_at and created_at<=$1 group by account_id`,[timestamp]):{rows:[]},
  pool.query(`select account_id,day::text,login_count from ${activity} where day between ${day}-6 and ${day}`,[timestamp]),
  readTeamOnline(pool,now)
 ]);
 const byActor=new Map(logs.rows.map(r=>[r.actor_id,r]));
 const bySeller=new Map(sales.rows.map(r=>[r.account_id,r]));
 const loginsOf=new Map(logins.rows.map(r=>[r.account_id+r.day,r.login_count]));
 const dayKey=offset=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Baku',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now-offset*864e5));
 // Status, today's total, the bar, the week and first/last action all come from the same merged intervals.
 const timeOf=(key,{blocked=false,oldSeenAt=null}={})=>{
  const days=onlineTime.days.get(key)||[],find=day=>days.find(x=>x.day===day);
  const today=find(dayKey(0)),before=find(dayKey(1)),timeline=today?.timeline||[];
  const lastAction=days.reduce((last,x)=>x.last_active&&(!last||x.last_active>last)?x.last_active:last,null);
  const present=!blocked&&(onlineTime.open.has(key)||oldSeenAt!=null&&now-Date.parse(oldSeenAt)<=120000);
  const online=present&&lastAction!==null&&now-Date.parse(lastAction)<=IDLE_MS;
  const current=timeline.at(-1);
  return {firstActive:today?.first_active||null,lastActive:today?.last_active||null,lastSeen:lastAction||oldSeenAt,
   activeSeconds:today?.seconds??0,loginCount:loginsOf.get(key+dayKey(0))??0,
   yesterday:{seconds:before?.seconds??0,login_count:loginsOf.get(key+dayKey(1))??0,first_active:before?.first_active||null,last_active:before?.last_active||null},
   week:Array.from({length:7},(_,index)=>{const day=dayKey(6-index);return {day,seconds:find(day)?.seconds??0};}),
   timeline,sessionSeconds:online&&current?Math.floor((now-Date.parse(current[0]))/1000+Number(current[1])):null,
   page:today?.page||null,online,presence:online?'online':present?'idle':'offline'};
 };
 return {asOf:timestamp, members:{owner:timeOf('owner'),...Object.fromEntries(profiles.rows.map(row=>{
  const log=byActor.get(row.id),sale=bySeller.get(row.id);
  return [row.id,{name:row.name,avatar:row.has_avatar?'/api/team/avatar/'+row.id+'?v='+row.avatar_version:null,lang:row.lang,
    ...timeOf(row.id,{blocked:row.blocked,oldSeenAt:row.last_seen_at}),
    replies:log?.replies??0,resolved:log?.resolved??0,deliveries:log?.deliveries??0,sellerDeliveries:sale?.deliveries??0,profit:sale?.profit??null}];
 }))}};
}
