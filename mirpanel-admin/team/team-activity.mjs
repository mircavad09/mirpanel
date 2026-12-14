import {ensureSchema} from '../community/schema-setup.mjs';

const schema = `create table if not exists mirpanel_community.team_activity(
 account_id uuid not null references mirpanel_community.team_accounts(id) on delete cascade,
 day date not null, first_seen_at timestamptz not null, last_seen_at timestamptz,
 active_seconds int not null default 0, login_count int not null default 0,
 primary key(account_id, day))`;
const activity = 'mirpanel_community.team_activity';
const bakuDay = "($2::timestamptz at time zone 'Asia/Baku')::date";
const activityWindows=new WeakMap();
export const ensureTeamActivity=pool=>ensureSchema(pool,'team-activity-v1',schema);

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

export async function recordTeamActivity(pool, id, now, visibleSeconds) {
 const timestamp = new Date(now).toISOString();
 if(visibleSeconds===undefined){
  await ensureTeamActivity(pool);
  await pool.query(`insert into ${activity}(account_id,day,first_seen_at,login_count)
   values($1,${bakuDay},$2,1) on conflict(account_id,day)
   do update set login_count=${activity}.login_count+1,
     first_seen_at=case when ${activity}.login_count=0 then excluded.first_seen_at else ${activity}.first_seen_at end`,[id,timestamp]);
  return true;
 }
 return heartbeat(pool,id,now,async()=>{
 await ensureTeamActivity(pool);
 const result=await pool.query(`insert into ${activity}(account_id,day,first_seen_at,last_seen_at)
  values($1,${bakuDay},$2,$2) on conflict(account_id,day)
  do update set last_seen_at=excluded.last_seen_at,
    active_seconds=${activity}.active_seconds+
      case when excluded.last_seen_at-${activity}.last_seen_at<=interval '120 seconds'
       then least($3::int,floor(extract(epoch from excluded.last_seen_at-${activity}.last_seen_at))::int)
       else 0 end
  where ${activity}.last_seen_at is null or excluded.last_seen_at>=${activity}.last_seen_at+interval '60 seconds'`,
  [id,timestamp,visibleSeconds]);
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
 const [profiles,logs,sales] = await Promise.all([
  pool.query(`select a.id,a.blocked,t.first_seen_at,t.active_seconds,t.login_count,l.last_seen_at,
    ${relations.profiles?"nullif(trim(concat_ws(' ',p.first_name,p.last_name)),'') name, (p.avatar is not null) has_avatar,p.avatar_version,p.lang":"null name,false has_avatar,null avatar_version,null lang"}
    from mirpanel_community.team_accounts a
    left join ${activity} t on t.account_id=a.id and t.day=${day}
    left join lateral(select last_seen_at from ${activity} where account_id=a.id and last_seen_at is not null order by day desc limit 1) l on true
    ${relations.profiles?'left join mirpanel_community.team_profiles p on p.account_id=a.id':''}`,[timestamp]),
  pool.query(`select actor_id,count(*) filter(where action='support.send')::int replies,
    count(distinct target) filter(where action='order.delivery'
      and coalesce(detail->>'path','') not like '%/delivery-recheck')::int deliveries
    from mirpanel_community.team_audit_log cross join ${bounds} b
    where created_at>=b.start_at and created_at<=$1 and action in ('support.send','order.delivery') group by actor_id`,[timestamp]),
  relations.sales?pool.query(`select account_id,count(distinct target_id)::int deliveries,
    case when count(*)=count(sell_usd-cost_usd) then sum(sell_usd-cost_usd) end profit
    from mirpanel_community.seller_sales cross join ${bounds} b
    where source='order' and status='active' and created_at>=b.start_at and created_at<=$1 group by account_id`,[timestamp]):{rows:[]}
 ]);
 const byActor=new Map(logs.rows.map(r=>[r.actor_id,r]));
 const bySeller=new Map(sales.rows.map(r=>[r.account_id,r]));
 return {asOf:timestamp, members:Object.fromEntries(profiles.rows.map(row=>{
  const log=byActor.get(row.id),sale=bySeller.get(row.id);
  return [row.id,{name:row.name,avatar:row.has_avatar?'/api/team/avatar/'+row.id+'?v='+row.avatar_version:null,lang:row.lang,
    firstSeen:row.login_count?row.first_seen_at:null,lastSeen:row.last_seen_at,activeSeconds:row.active_seconds??0,loginCount:row.login_count??0,
    online:!row.blocked&&row.last_seen_at!=null&&now-Date.parse(row.last_seen_at)<=120000,
    replies:log?.replies??0,deliveries:log?.deliveries??0,sellerDeliveries:sale?.deliveries??0,profit:sale?.profit??null}];
 }))};
}
