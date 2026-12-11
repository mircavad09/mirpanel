begin;
set local lock_timeout='5s';
create table if not exists mirpanel_community.netflix_room_legacy (
 id uuid primary key,
 room_id uuid not null unique references mirpanel_community.netflix_room_units(id),
 user_id text not null references mirpanel_community."user"(id),
 paid_until date not null,
 product_title text not null,
 image text not null default '',
 message_cipher text not null,
 actor_id text not null references mirpanel_community."user"(id),
 created_at timestamptz not null default clock_timestamp()
);
create index if not exists netflix_room_legacy_user on mirpanel_community.netflix_room_legacy(user_id,created_at desc,id);
alter table mirpanel_community.netflix_room_units add column if not exists legacy_assignment_id uuid unique references mirpanel_community.netflix_room_legacy(id);
alter table mirpanel_community.netflix_room_units drop constraint if exists netflix_room_single_assignment;
alter table mirpanel_community.netflix_room_units add constraint netflix_room_single_assignment check(delivery_id is null or legacy_assignment_id is null);
alter table mirpanel_community.netflix_room_legacy enable row level security;
revoke all on mirpanel_community.netflix_room_legacy from public,anon,authenticated;
-- Customer-facing order data: a numeric order number from the shared order
-- counter, the chosen package and its price. Still not a payment_order.
alter table mirpanel_community.netflix_room_legacy add column if not exists order_number bigint unique;
alter table mirpanel_community.netflix_room_legacy add column if not exists plan_index integer;
alter table mirpanel_community.netflix_room_legacy add column if not exists plan_key text;
alter table mirpanel_community.netflix_room_legacy add column if not exists plan_name text;
alter table mirpanel_community.netflix_room_legacy add column if not exists duration_months integer;
alter table mirpanel_community.netflix_room_legacy add column if not exists amount numeric(12,2);
do $$
declare r record; n bigint;
begin
 if to_regclass('public.payment_order_number_counter') is not null then
  for r in select id from mirpanel_community.netflix_room_legacy where order_number is null order by created_at,id for update loop
   update public.payment_order_number_counter set last_number=last_number+1 where id=true returning last_number into n;
   update mirpanel_community.netflix_room_legacy set order_number=n where id=r.id;
  end loop;
 end if;
 if to_regclass('mirpanel_community.customer_order_mail') is not null then
  alter table mirpanel_community.customer_order_mail add column if not exists legacy_id uuid references mirpanel_community.netflix_room_legacy(id);
  alter table mirpanel_community.customer_order_mail alter column order_id drop not null;
  if exists(select 1 from pg_constraint where conname='customer_mail_subject_reference') then
   alter table mirpanel_community.customer_order_mail drop constraint customer_mail_subject_reference;
   alter table mirpanel_community.customer_order_mail add constraint customer_mail_subject_reference check(num_nonnulls(order_id,topup_id,legacy_id)=1);
  elsif not exists(select 1 from pg_constraint where conname='customer_mail_order_or_legacy') then
   alter table mirpanel_community.customer_order_mail add constraint customer_mail_order_or_legacy check(num_nonnulls(order_id,legacy_id)=1);
  end if;
 end if;
end $$;
commit;
