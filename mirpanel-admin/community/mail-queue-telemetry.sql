-- No historical dates are invented. Existing rows remain NULL; only new
-- events and newly accepted submissions receive their actual timestamps.
alter table if exists mirpanel_community.customer_order_mail add column if not exists created_at timestamptz;
alter table if exists mirpanel_community.customer_order_mail alter column created_at set default now();
alter table if exists mirpanel_community.customer_order_mail add column if not exists accepted_at timestamptz;
alter table if exists mirpanel_community.seller_mail add column if not exists created_at timestamptz;
alter table if exists mirpanel_community.seller_mail alter column created_at set default now();
alter table if exists mirpanel_community.seller_mail add column if not exists accepted_at timestamptz;
alter table if exists mirpanel_community.customer_order_mail add column if not exists reviewed_at timestamptz;
create table if not exists mirpanel_community.auth_mail_attempts(
 id uuid primary key,user_id text not null,requested_at timestamptz not null default now(),
 finished_at timestamptz,state text not null,reason text,provider_id text,provider_status integer);
alter table mirpanel_community.auth_mail_attempts enable row level security;
revoke all on mirpanel_community.auth_mail_attempts from public,anon,authenticated;
