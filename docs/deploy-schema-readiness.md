# Deploy schema readiness

Logs show SQLSTATE 55P03 during overlap, not which backend held the lock. The strongest code-level candidate is the original direct-purchase/fee setup: every new process ran constraint and trigger DDL on existing checkout and order tables, even when the schema was current. A waiting exclusive lock can also queue subsequent traffic. Identifying the specific live blocker would require PostgreSQL lock/PID evidence captured during a rollout.

| Startup entry / SQL | Lock on existing relations |
| --- | --- |
| `community/service.mjs:80–100`: influencers and stock/delivery/settings/checkpoint/support/mail setup; see the ensure functions called there | Non-concurrent indexes: Share; ALTER and constraint replacement: typically AccessExclusive; trigger creation: ShareRowExclusive; seed writes: RowExclusive |
| `community/tokens.sql`, `public-group.sql`, `scheduled-renewals.sql:3,21–53` | ALTER/trigger removal: typically AccessExclusive; trigger creation: ShareRowExclusive; scheduled setup previously also took advisory lock 714025001 |
| `community/staff-support-migration.sql:3–30`, `staff-readonly.mjs:7–15`, `netflix-room-legacy.sql:14–27`, `panel-services.sql:2–15` | AccessExclusive on affected relations for relevant ALTER/constraint statements; plain index Share; panel setup also takes its pre-existing advisory lock |
| `team/team-store.mjs:13–80`, `team/team-activity.mjs:3–11`, `team/team-v2.mjs:224–232`, `team/team-settings.mjs:9–51` | DDL on tables and indexes; default seed inserts: RowExclusive |
| `epoint-checkout.mjs:19–63`, `community/epoint-purchase.sql:2–53`, `community/fulfillment-holds.sql:6–19`, `community/topup-finance.sql:24–31`, `community/payment-fees.sql:7–17`, `epoint-result.mjs:25–42` | Existing checkout/order/delivery relations: AccessExclusive on constraint and trigger replacement, ShareRowExclusive on trigger creation, plain index Share, fee seeds RowExclusive |
| `balance-operation-numbers.mjs:14–31` | Existing catalog/backup/trigger checks; historical provisioning path creates tables and takes the pre-existing locks. Its financial logic is unchanged. |
| `team/seller-balance.mjs:11–26`, `team/seller-notifications.mjs:14–30,78`, `admin-push.mjs:25–38` | Versioned ledger/notifications setup; concurrent ledger index: ShareUpdateExclusive; push key seed RowExclusive only if missing |
| `server.mjs:2000+` worker bootstrap; banner bootstrap and dependency probes | Deferred until ready; provider warm-up and pre-existing seeds are not schema version checks |

`CREATE TABLE` locks the created relation; foreign keys can also lock existing referenced relations. Functions, views, grants and comments can access catalog or object locks; a plain catalog lookup for an already-applied version does not request write or exclusive locks on the application tables. The PR adds no ALTER/DROP migration; existing historical scripts are unchanged and their normal installation is bypassed when version markers or adoption checks match.

Render: set **mirpanel-frankfurt → Settings → Health Check Path → /healthz**. There is no Render YAML in this checkout. This PR does not modify the live service. If an existing concurrent index is invalid, inspect it in PostgreSQL before a rollout; the application will not silently drop or recreate that index.

The schema name is a stable lookup key; `version` is SHA-256 of the SQL text. Initial adoption only applies when the key has no row. Epoint rechecks enabled protective triggers and validated check constraints during startup, even if the fingerprint matches. A missing or disabled guard is repaired with the existing SQL before readiness. The purchase and result paths share one fee schema key and fingerprint. Payment API requests, including Epoint callbacks, get a retryable 503 while startup is incomplete, before either handler runs.

`node scripts/test-deploy-schema-processes.mjs` exercises independent Node processes using a local synthetic PostgreSQL database. Trigger disabling is deliberately injected only into that disposable fixture.
