alter table public.payment_orders add column if not exists fulfillment_hold text;
alter table public.payment_orders add column if not exists release_at timestamptz;
alter table public.payment_orders add column if not exists renewal_of uuid;

create or replace function mirpanel_community.guard_renewal_scheduled_delivery() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin
 if exists(select 1 from public.payment_orders where id=new.order_id and fulfillment_hold='renewal_scheduled') then
  raise exception 'RENEWAL_SCHEDULED_DELIVERY_BLOCKED';
 end if;
 return new;
end $$;
revoke all on function mirpanel_community.guard_renewal_scheduled_delivery() from public,anon,authenticated;
create or replace function mirpanel_community.cancel_scheduled_renewal_order() returns trigger language plpgsql security definer set search_path=pg_catalog,public,mirpanel_community as $$
begin
 if new.status in ('cancelled','rejected','expired') and old.status not in ('cancelled','rejected','expired') then
  update scheduled_renewals set state='cancelled',reason='Sifariş mövcud ləğv və geri ödəmə qaydası ilə bağlanıb' where new_order_id=new.id and state in ('paid_waiting','awaiting_delivery');
  if new.fulfillment_hold='renewal_scheduled' then
   update public.payment_orders set fulfillment_hold=null,checkout_snapshot=checkout_snapshot||'{"scheduledRenewalQueueState":"cancelled"}'::jsonb where id=new.id;
  end if;
 end if;
 return new;
end;$$;
do $$begin
 if not exists(select 1 from pg_trigger where tgrelid='mirpanel_community.customer_order_deliveries'::regclass and tgname='guard_renewal_scheduled_delivery') then
  create trigger guard_renewal_scheduled_delivery before insert on mirpanel_community.customer_order_deliveries for each row execute function mirpanel_community.guard_renewal_scheduled_delivery();
 end if;
 if to_regclass('mirpanel_community.api_dispatches') is not null and not exists(select 1 from pg_trigger where tgrelid=to_regclass('mirpanel_community.api_dispatches') and tgname='guard_renewal_scheduled_delivery') then
  execute 'create trigger guard_renewal_scheduled_delivery before insert or update on mirpanel_community.api_dispatches for each row execute function mirpanel_community.guard_renewal_scheduled_delivery()';
 end if;
end $$;
