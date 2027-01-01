begin;
-- XO-1: when the services the site runs on have to be paid. Additive only.
create table if not exists mirpanel_community.service_payments(
 id text primary key check(id in('render','supabase','resend','cloudflare','domain')),
 due_on date,
 anchor_day smallint check(anchor_day between 1 and 31),
 receipt_at timestamptz,
 checked_at timestamptz,
 updated_at timestamptz not null default clock_timestamp()
);
insert into mirpanel_community.service_payments(id,due_on,anchor_day) values
 ('render','2027-02-01',1),('resend','2027-01-25',25),('supabase',null,null),('cloudflare',null,null),('domain',null,null)
 on conflict(id) do nothing;
-- One row for every accepted message: the same event never counts twice. The subject is kept only for a message
-- that was not recognised; the text of a message is never read.
create table if not exists mirpanel_community.service_payment_mails(
 id uuid primary key,
 kind text not null check(kind in('receipt','unknown','gmail')),
 service text references mirpanel_community.service_payments(id),
 sender_domain text,
 subject text,
 code text,
 received_at timestamptz not null,
 stored_at timestamptz not null default clock_timestamp()
);
create index if not exists service_payment_mails_kind on mirpanel_community.service_payment_mails(kind,stored_at desc);
create table if not exists mirpanel_community.service_payment_setup(
 id boolean primary key default true check(id),
 address text not null check(address ~ '^[a-f0-9]{32}$'),
 domain text
);
create table if not exists mirpanel_community.service_payment_pushes(
 service text not null references mirpanel_community.service_payments(id),
 due_on date not null,
 stage smallint not null check(stage in(1,2)),
 state text not null check(state in('sending','sent','retry','failed')),
 attempts smallint not null default 1,
 updated_at timestamptz not null default clock_timestamp(),
 primary key(service,due_on,stage)
);
alter table mirpanel_community.service_payments enable row level security;
alter table mirpanel_community.service_payment_mails enable row level security;
alter table mirpanel_community.service_payment_setup enable row level security;
alter table mirpanel_community.service_payment_pushes enable row level security;
revoke all on mirpanel_community.service_payments,mirpanel_community.service_payment_mails,mirpanel_community.service_payment_setup,mirpanel_community.service_payment_pushes from public,anon,authenticated;
commit;
