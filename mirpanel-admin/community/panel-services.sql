begin;
select pg_advisory_xact_lock(714025205);
create table if not exists mirpanel_community.panel_services(
 id text primary key,provider jsonb not null,available boolean not null default true,
 title text not null,platform text not null default 'Digər',category text not null,description text not null default '',
 currency text,rate numeric(22,8) not null,rate_unit integer,fx numeric(16,8),sale_cents bigint,markup_percent numeric(12,4),markup_fixed_cents bigint,
 active boolean not null default false,reviewed boolean not null default false,review_note text not null default '',updated_at timestamptz not null default now());
create table if not exists mirpanel_community.panel_jobs(
 order_id uuid not null references public.payment_orders(id),line_index integer not null,
 state text not null default 'queued',external_id text,provider_status text,reason text,
 snapshot jsonb not null,started_at timestamptz,updated_at timestamptz not null default now(),next_at timestamptz not null default now(),
 refill_id text,refill_state text,cancel_state text,primary key(order_id,line_index));
alter table mirpanel_community.panel_services enable row level security;
alter table mirpanel_community.panel_jobs enable row level security;
revoke all on mirpanel_community.panel_services,mirpanel_community.panel_jobs from public,anon,authenticated;
commit;
