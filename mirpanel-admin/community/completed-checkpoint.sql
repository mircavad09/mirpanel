-- Owner confirmed 14390 total, including 10000 pre-site sales. Metadata only.
create table if not exists mirpanel_community.completed_counter_checkpoint(
 id boolean primary key default true check(id), total bigint not null, pre_site bigint not null,
 confirmed_by text not null, installed_at timestamptz not null default clock_timestamp());
create table if not exists mirpanel_community.completed_counter_seen(
 order_id uuid primary key, baseline boolean not null, first_completed_at timestamptz not null default clock_timestamp());
alter table mirpanel_community.completed_counter_checkpoint enable row level security;
alter table mirpanel_community.completed_counter_seen enable row level security;
revoke all on mirpanel_community.completed_counter_checkpoint,mirpanel_community.completed_counter_seen from public,anon,authenticated;
create or replace function mirpanel_community.counter_order_complete(p_id uuid) returns boolean
language sql volatile security definer set search_path=pg_catalog,public,mirpanel_community as $$
select coalesce((select o.status not in ('rejected','cancelled','canceled','expired')
 and (o.payment_confirmed or o.status in ('approved','completed'))
 and coalesce(o.checkout_snapshot->'epointPayment'->>'state','') not in ('awaiting_payment','awaiting_stock')
 and o.fulfillment_cancellation is null
 and (coalesce((o.checkout_snapshot->>'tokenPurchaseCount')::int,0)>0 or not exists(
 select 1 from jsonb_array_elements(case when o.checkout_snapshot->>'cartVersion'='2' and jsonb_typeof(o.checkout_snapshot->'items')='array'
 then o.checkout_snapshot->'items' else jsonb_build_array(jsonb_build_object('quantity',coalesce(o.quantity,1))) end) with ordinality x(item,n)
 where coalesce((select sum(d.quantity) from mirpanel_community.customer_order_deliveries d where d.order_id=o.id and d.line_index=x.n-1),0)<greatest(1,(x.item->>'quantity')::bigint)
 )) from public.payment_orders o where o.id=p_id),false)
$$;
revoke all on function mirpanel_community.counter_order_complete(uuid) from public,anon,authenticated;
-- Atomic cutover: no completion can fall between the snapshot and trigger setup.
lock table public.payment_orders in share row exclusive mode;
lock table mirpanel_community.customer_order_deliveries in share row exclusive mode;
insert into mirpanel_community.completed_counter_seen(order_id,baseline)
select id,true from public.payment_orders where mirpanel_community.counter_order_complete(id)
and not exists(select 1 from mirpanel_community.completed_counter_checkpoint)
on conflict do nothing;
insert into mirpanel_community.completed_counter_checkpoint(id,total,pre_site,confirmed_by)
values(true,14390,10000,'owner-confirmed-20261129') on conflict do nothing;
create or replace function mirpanel_community.counter_track_completion() returns trigger
language plpgsql security definer set search_path=pg_catalog,public,mirpanel_community as $$
declare target uuid;begin
 if tg_table_name='payment_orders' then target:=new.id;else target:=new.order_id;end if;
 perform pg_advisory_xact_lock(hashtextextended('completion-counter:'||target::text,0));
 if mirpanel_community.counter_order_complete(target) then
 insert into mirpanel_community.completed_counter_seen(order_id,baseline) values(target,false) on conflict do nothing;
 end if;return new;end $$;
revoke all on function mirpanel_community.counter_track_completion() from public,anon,authenticated;
drop trigger if exists counter_order_completion on public.payment_orders;
create trigger counter_order_completion after insert or update on public.payment_orders for each row execute function mirpanel_community.counter_track_completion();
drop trigger if exists counter_delivery_completion on mirpanel_community.customer_order_deliveries;
create trigger counter_delivery_completion after insert or update on mirpanel_community.customer_order_deliveries for each row execute function mirpanel_community.counter_track_completion();
