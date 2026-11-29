-- Additive accounting metadata, isolated from wallet, fulfillment and provider facts.
create table if not exists mirpanel_community.payment_fee_snapshots(
 operation_id uuid primary key,provider_transaction text not null unique,purpose text not null check(purpose in('purchase','topup')),
 method text not null,gross_cents bigint not null check(gross_cents>=0),basis_points integer check(basis_points between 0 and 10000),
 fee_cents bigint not null check(fee_cents>=0),version text not null,basis text not null,settled_at timestamptz not null,evidence jsonb not null,
 recorded_at timestamptz not null default clock_timestamp());
create or replace function mirpanel_community.payment_fee_immutable() returns trigger language plpgsql as $$begin raise exception 'PAYMENT_FEE_IMMUTABLE';end$$;
drop trigger if exists payment_fee_immutable on mirpanel_community.payment_fee_snapshots;
create trigger payment_fee_immutable before update or delete or truncate on mirpanel_community.payment_fee_snapshots for each statement execute function mirpanel_community.payment_fee_immutable();
alter table mirpanel_community.payment_fee_snapshots enable row level security;
revoke all on mirpanel_community.payment_fee_snapshots from public,anon,authenticated;
insert into mirpanel_community.topup_fee_tariffs(id,method,basis_points,effective_at,source)
 select 'owner-electronic-20261129-'||m,m,300,'2026-11-29T00:00:00+04:00','Sahibin təsdiqlədiyi 3% MirPanel xərci, versiya 20261129-v1' from unnest(array['card','apple-pay','google-pay','birbank']) m on conflict do nothing;

alter table if exists mirpanel_community.epoint_purchases drop constraint if exists epoint_purchase_fee_method;

alter table if exists mirpanel_community.epoint_purchases add constraint epoint_purchase_fee_method check(method in ('card','apple-pay','google-pay','birbank','m10') or fee_basis_points=0);
