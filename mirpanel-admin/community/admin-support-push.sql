alter table mirpanel_community.admin_push_devices add column if not exists team_id uuid;
alter table mirpanel_community.admin_push_devices add column if not exists team_version integer;
alter table mirpanel_community.admin_push_devices add column if not exists expires_at timestamptz;
alter table mirpanel_community.admin_push_devices add column if not exists support_enabled boolean not null default false;
alter table mirpanel_community.admin_push_devices add column if not exists support_since timestamptz;
alter table mirpanel_community.admin_push_devices add column if not exists topup_enabled boolean not null default true;
alter table mirpanel_community.admin_push_devices add column if not exists quiet boolean not null default false;
alter table mirpanel_community.admin_push_devices add column if not exists test_times timestamptz[] not null default '{}';
create index if not exists admin_push_session on mirpanel_community.admin_push_devices(session_hash);
create index if not exists admin_push_recent_customer on mirpanel_community.support_messages(created_at,id) where sender='customer';
create table if not exists mirpanel_community.admin_support_push_jobs(
 message_id uuid not null,endpoint_hash text not null references mirpanel_community.admin_push_devices(endpoint_hash) on delete cascade,
 thread_id uuid not null,state text not null default 'queued', attempts int not null default 0,next_at timestamptz not null default now(),
 primary key(message_id,endpoint_hash)
);
create index if not exists admin_support_push_due on mirpanel_community.admin_support_push_jobs(next_at) where state='queued';
create index if not exists admin_support_push_batch on mirpanel_community.admin_support_push_jobs(endpoint_hash,thread_id,next_at) where state='queued';
create table if not exists mirpanel_community.admin_support_push_gate(
 endpoint_hash text not null references mirpanel_community.admin_push_devices(endpoint_hash) on delete cascade,
 thread_id uuid not null,next_at timestamptz not null,last_seq bigint not null default 0,primary key(endpoint_hash,thread_id)
);
create table if not exists mirpanel_community.admin_support_push_reads(
 thread_id uuid not null,viewer text not null,last_seq bigint not null,primary key(thread_id,viewer)
);
create table if not exists mirpanel_community.admin_support_push_views(
 viewer text not null,tab uuid not null,turn bigint not null,thread_id uuid,until_at timestamptz not null,primary key(viewer,tab)
);
create index if not exists admin_support_push_view_thread on mirpanel_community.admin_support_push_views(viewer,thread_id,until_at);
create table if not exists mirpanel_community.admin_support_push_assignees(
 thread_id uuid primary key,team_id uuid not null,assigned_at timestamptz not null
);
alter table mirpanel_community.admin_support_push_jobs enable row level security;
alter table mirpanel_community.admin_support_push_gate enable row level security;
alter table mirpanel_community.admin_support_push_reads enable row level security;
alter table mirpanel_community.admin_support_push_views enable row level security;
alter table mirpanel_community.admin_support_push_assignees enable row level security;
revoke all on mirpanel_community.admin_support_push_jobs,mirpanel_community.admin_support_push_gate,
 mirpanel_community.admin_support_push_reads,mirpanel_community.admin_support_push_views,
 mirpanel_community.admin_support_push_assignees from public,anon,authenticated;
