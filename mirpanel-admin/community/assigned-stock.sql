begin;
set local lock_timeout='5s';
create table if not exists mirpanel_community.assigned_stock_events(
 id uuid primary key, fingerprint text not null, kind text not null,
 old_unit_id uuid not null,new_unit_id uuid not null,assignment_id uuid not null,
 user_id text not null references mirpanel_community."user"(id),
 order_id uuid references public.payment_orders(id),order_code text not null,
 actor_ref text not null,reason text not null,disposition text,
 previous_cipher text not null,created_at timestamptz not null default clock_timestamp()
);
create table if not exists mirpanel_community.assigned_stock_notices(
 event_id uuid not null references mirpanel_community.assigned_stock_events(id),
 user_id text not null references mirpanel_community."user"(id),order_code text not null,
 created_at timestamptz not null default clock_timestamp(),read_at timestamptz,
 primary key(event_id,user_id)
);
alter table mirpanel_community.assigned_stock_events enable row level security;
alter table mirpanel_community.assigned_stock_notices enable row level security;
revoke all on mirpanel_community.assigned_stock_events,mirpanel_community.assigned_stock_notices from public,anon,authenticated;
commit;
