-- Additive seller-only extension. Do not reinstall fulfillment triggers on the
-- hot customer delivery / supplier tables when adding workspace permissions.
alter table mirpanel_community.seller_product_permissions add column if not exists stock_edit boolean not null default false;
alter table mirpanel_community.seller_product_permissions add column if not exists delivery boolean not null default false;
alter table mirpanel_community.seller_product_permissions add column if not exists cancellation boolean not null default false;
alter table mirpanel_community.seller_product_permissions add column if not exists messaging boolean not null default false;
create table if not exists mirpanel_community.seller_order_threads(
 order_id uuid primary key references public.payment_orders(id),thread_id uuid not null unique,
 created_at timestamptz not null default now());
alter table mirpanel_community.seller_order_threads enable row level security;
revoke all on mirpanel_community.seller_order_threads from public,anon,authenticated;
