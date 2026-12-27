// Online time of the owner, staff and sellers. The browser reports measured intervals, never key values,
// pointer positions or screen contents. Totals come from the UNION of intervals, so a second tab or a phone
// never counts twice and a repeated signal changes nothing.
import {ensureSchema} from '../community/schema-setup.mjs';

const spans='mirpanel_community.team_online_spans';
const tabs='mirpanel_community.team_online_tabs';
const samples='mirpanel_community.staff_activity_sessions';
const schema=`create table if not exists ${spans}(
 member_key text not null, id uuid not null,
 start_at timestamptz not null, end_at timestamptz not null,
 first_action_at timestamptz, last_action_at timestamptz not null,
 page text not null default '', primary key(member_key,id),
 check(end_at>=start_at and end_at<=start_at+interval '11 minutes'));
create index if not exists team_online_spans_member_time on ${spans}(member_key,start_at);
create table if not exists ${tabs}(
 member_key text not null, tab_id uuid not null, seen_at timestamptz not null,
 closed boolean not null default false, primary key(member_key,tab_id));
create index if not exists team_online_tabs_seen on ${tabs}(seen_at);
revoke all on ${spans},${tabs} from public,anon,authenticated;`;
export const IDLE_MS=300000;
const OPEN_MS=180000,LONGEST_MS=660000,OLDEST_MS=86400000,AHEAD_MS=30000,SLACK_MS=2000;
const MAX_SPANS=60,MAX_SIGNALS=60;
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const fail=(status,code,extra)=>Object.assign(Error(code),{status,code,...extra});
export const ensureTeamOnline=pool=>ensureSchema(pool,'team-online-time-v1',schema);

function checked(span,now){
 if(!span||!UUID.test(span.id||''))return null;
 const {start,last}=span,first=span.first??null;
 if(![start,span.end,last,first??0].every(Number.isSafeInteger)||span.end>now+AHEAD_MS)return null;
 const end=Math.min(span.end,now);
 if(start>end||end-start>LONGEST_MS||start<now-OLDEST_MS)return null;
 // Time after the last real action is limited here too, whatever the browser claims.
 if(last>span.end||end-last>IDLE_MS+SLACK_MS)return null;
 if(first!==null&&(first<start||first>last))return null;
 return {id:span.id.toLowerCase(),start,end,first:first===null?null:Math.min(first,end),last:Math.min(last,end),
  page:typeof span.page==='string'&&/^[a-z][a-z0-9-]{0,39}$/i.test(span.page)?span.page:''};
}

const signals=new WeakMap();
function admitted(pool,member,now){
 let windows=signals.get(pool);if(!windows){windows=new Map();signals.set(pool,windows);}
 for(const [key,value] of windows)if(Math.abs(now-value.at)>=60000)windows.delete(key);
 const window=windows.get(member)||{at:now,count:0};
 windows.set(member,window);
 return ++window.count<=MAX_SIGNALS;
}

/** member comes from the session ('owner' or the account id), never from the request body. */
export async function recordTeamOnline(pool,member,now,{tab,spans:input=[],leave=false}={}){
 if(!UUID.test(tab||'')||!Array.isArray(input)||input.length>MAX_SPANS)throw fail(400,'TEAM_ACTIVITY_INPUT');
 if(!admitted(pool,member,now))throw fail(429,'TEAM_ACTIVITY_RATE');
 const good=new Map(),rejected=[];
 for(const span of input){const value=checked(span,now);if(value)good.set(value.id,value);else if(UUID.test(span?.id||''))rejected.push(span.id);}
 if(input.length&&!good.size)throw fail(400,'TEAM_ACTIVITY_INPUT',{rejected});
 await ensureTeamOnline(pool);
 await pool.query(`with seen as (insert into ${tabs}(member_key,tab_id,seen_at,closed)
   values($1,$2,to_timestamp($3::float8/1000),$4)
   on conflict(member_key,tab_id) do update set seen_at=greatest(${tabs}.seen_at,excluded.seen_at),closed=excluded.closed)
  insert into ${spans} as s(member_key,id,start_at,end_at,first_action_at,last_action_at,page)
  select $1,x.id,to_timestamp(x.start/1000),to_timestamp(x."end"/1000),to_timestamp(x.first/1000),to_timestamp(x.last/1000),x.page
  from jsonb_to_recordset($5::jsonb) x(id uuid,start float8,"end" float8,first float8,last float8,page text)
  on conflict(member_key,id) do update set
   end_at=least(greatest(s.end_at,excluded.end_at),s.start_at+interval '11 minutes'),
   first_action_at=least(s.first_action_at,excluded.first_action_at),
   last_action_at=greatest(s.last_action_at,excluded.last_action_at),page=excluded.page
  where excluded.end_at>s.end_at or excluded.last_action_at>s.last_action_at`,
  [member,tab,now,leave===true,JSON.stringify([...good.values()])]);
 return {ok:true,serverTime:now,rejected};
}

/** Seven Baku days per member plus who has the panel open. Days without new intervals keep their old total. */
export async function readTeamOnline(pool,now){
 await ensureTeamOnline(pool);
 const at=new Date(now).toISOString();
 const [days,open]=await Promise.all([
  pool.query(`with days as (select d::date as day,tstzrange(d at time zone 'Asia/Baku',(d+interval '1 day') at time zone 'Asia/Baku') as span
    from generate_series(($1::timestamptz at time zone 'Asia/Baku')::date::timestamp-interval '6 days',
     ($1::timestamptz at time zone 'Asia/Baku')::date::timestamp,interval '1 day') d),
   bounds as (select min(lower(span)) lo,max(upper(span)) hi from days),
   fresh as (select s.* from ${spans} s,bounds b where s.start_at<b.hi and s.start_at>=b.lo-interval '11 minutes' and s.end_at>=b.lo),
   old as (select o.account_id::text member_key,o.seen_at-make_interval(secs=>o.active_seconds) start_at,o.seen_at end_at,o.active_seconds,o.page
    from ${samples} o,bounds b where o.active_seconds>0 and o.seen_at>=b.lo and o.seen_at<b.hi),
   pieces as (select member_key,start_at,end_at,true fresh from fresh union all select member_key,start_at,end_at,false from old),
   merged as (select p.member_key,d.day,bool_or(p.fresh) fresh,range_agg(tstzrange(p.start_at,p.end_at)*d.span) ranges
    from pieces p join days d on tstzrange(p.start_at,p.end_at)&&d.span group by 1,2),
   old_total as (select member_key,(end_at at time zone 'Asia/Baku')::date as day,sum(active_seconds)::int seconds from old group by 1,2),
   actions as (select member_key,(at at time zone 'Asia/Baku')::date as day,min(at) first_active,max(at) last_active from (
     select member_key,first_action_at at from fresh where first_action_at is not null
     union all select member_key,last_action_at from fresh
     union all select member_key,start_at from old union all select member_key,end_at from old) x group by 1,2),
   page as (select distinct on(member_key) member_key,page from (select member_key,end_at,page from fresh union all select member_key,end_at,page from old) x order by member_key,end_at desc),
   keys as (select member_key,day from merged union select member_key,day from actions)
   select k.member_key,k.day::text,a.first_active,a.last_active,g.page,
    case when m.fresh then (select floor(coalesce(sum(extract(epoch from upper(r)-lower(r))),0))::int from unnest(m.ranges) r)
     else coalesce(o.seconds,0) end seconds,
    case when k.day=($1::timestamptz at time zone 'Asia/Baku')::date then (select jsonb_agg(jsonb_build_array(upper(r),round(extract(epoch from upper(r)-lower(r)),1)) order by r) from unnest(m.ranges) r) end timeline
   from keys k join days d on d.day=k.day left join merged m on m.member_key=k.member_key and m.day=k.day
    left join old_total o on o.member_key=k.member_key and o.day=k.day
    left join actions a on a.member_key=k.member_key and a.day=k.day left join page g on g.member_key=k.member_key`,[at]),
  pool.query(`select distinct member_key from ${tabs} where not closed and seen_at>$1::timestamptz-make_interval(secs=>$2) and seen_at<=$1::timestamptz+interval '1 minute'`,[at,OPEN_MS/1000])
 ]);
 const members=new Map();
 for(const row of days.rows){if(!members.has(row.member_key))members.set(row.member_key,[]);members.get(row.member_key).push(row);}
 return {days:members,open:new Set(open.rows.map(row=>row.member_key))};
}
