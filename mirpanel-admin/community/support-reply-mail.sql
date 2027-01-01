begin;
-- One row per staff answer the customer was told about by e-mail. Rows are never removed.
create table if not exists mirpanel_community.support_reply_mails(
 id uuid primary key,
 thread_id uuid not null references mirpanel_community.support_threads(id),
 staff_seq bigint not null,
 user_id text not null references mirpanel_community."user"(id),
 recipient_hash text not null,
 state text not null check(state in('sending','accepted','failed','uncertain')),
 reason text,
 provider_id text,
 provider_event text,
 presses jsonb not null default '[]',
 requested_at timestamptz not null default clock_timestamp(),
 finished_at timestamptz,
 unique(thread_id,staff_seq));
create index if not exists support_reply_mails_provider on mirpanel_community.support_reply_mails(provider_id) where provider_id is not null;
create index if not exists support_reply_mails_recipient on mirpanel_community.support_reply_mails(recipient_hash);
alter table mirpanel_community.support_reply_mails enable row level security;
revoke all on mirpanel_community.support_reply_mails from public;
commit;
