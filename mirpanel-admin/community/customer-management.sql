create table if not exists mirpanel_community.customer_management_ops(
 id uuid primary key,grant_id uuid not null references mirpanel_community.customer_view_grants(id),
 actor_id text not null,user_id text not null,action text not null,request_hash text not null,
 summary jsonb not null,created_at timestamptz not null default clock_timestamp(),expires_at timestamptz not null,
 status text not null default 'prepared',result jsonb,finished_at timestamptz,
 unique(grant_id,action,request_hash)
);
alter table mirpanel_community.customer_management_ops enable row level security;
revoke all on mirpanel_community.customer_management_ops from public,anon,authenticated;
