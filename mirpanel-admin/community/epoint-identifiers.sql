-- Merchant-only payment evidence, separate from payment state.
alter table public.payment_orders
 add column if not exists epoint_rrn text,
 add column if not exists epoint_transaction text,
 add column if not exists epoint_bank_transaction text,
 add column if not exists epoint_card_mask text,
 add column if not exists epoint_payment_method text,
 add column if not exists epoint_card_last4 text,
 add column if not exists epoint_status text,
 add column if not exists epoint_message text,
 add column if not exists epoint_code text,
 add column if not exists epoint_paid_at timestamptz,
 add column if not exists epoint_raw jsonb;
create index if not exists payment_orders_epoint_rrn_idx on public.payment_orders(epoint_rrn);
create index if not exists payment_orders_epoint_transaction_idx on public.payment_orders(epoint_transaction);
create index if not exists payment_orders_epoint_last4_idx on public.payment_orders(epoint_card_last4);
create table if not exists mirpanel_community.epoint_identifiers(
 id uuid primary key,
 evidence jsonb not null,
 backfill_checked_at timestamptz
);
create table if not exists mirpanel_community.epoint_identifier_backfill_lease(id boolean primary key, owner uuid not null, expires_at timestamptz not null);
alter table mirpanel_community.epoint_identifier_backfill_lease enable row level security;
revoke all on mirpanel_community.epoint_identifier_backfill_lease from public,anon,authenticated;
alter table mirpanel_community.epoint_identifiers enable row level security;
revoke all on mirpanel_community.epoint_identifiers from public,anon,authenticated;
