begin;
set local lock_timeout='5s';
select pg_advisory_xact_lock(714025001);
alter table mirpanel_community.wallet_topups
 add column if not exists reservation_closed_at timestamptz,
 add column if not exists reservation_closed_by text,
 add column if not exists reservation_close_reason text;
-- Change only the manual topup branch of the shared capacity reader.
-- Product reservation expiry, daily accounting and external payments stay intact.
do $migration$
declare definition text; old text:=$old$t.status='draft' and (t.reserved_until>statement_timestamp()
      or (t.receipt is not null and t.receipt_deleted_at is null))$old$;
 replacement text:=$new$t.status='draft' and t.reservation_closed_at is null$new$;
begin
 definition:=pg_get_functiondef('public.payment_card_usage(uuid,date,uuid)'::regprocedure);
 old:=replace(old,E'\r','');
 if strpos(definition,old)=0 then old:=replace(old,E'\n',E'\r\n');end if;
 if strpos(definition,old)>0 then execute replace(definition,old,replacement);
 elsif strpos(definition,replacement)=0 then raise exception 'MANUAL_TOPUP_CAPACITY_SCHEMA_MISMATCH';
 end if;
end;$migration$;
commit;
