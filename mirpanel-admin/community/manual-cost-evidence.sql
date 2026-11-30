alter table mirpanel_community.customer_order_deliveries add column if not exists cost_evidence jsonb;
comment on column mirpanel_community.customer_order_deliveries.cost_evidence is 'Admin-confirmed actual unit procurement cost, immutable delivery identity; never a live catalogue quote.';
