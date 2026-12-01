# PUBG package separation — 2026-12-02

Authenticated, read-only Epinby `/games`, `/categories`, `/products` and MirPanel admin catalogue/cost reads confirmed the mappings below. API documentation: https://epinby.com/docs . No supplier order was submitted during the live audit.

All 15 packages already existed under `pubg_mobile`, with blank sale prices and `active:false`. They are moved verbatim, keeping `epinby_<SKU>`, pricing IDs, stock signatures/contracts, fields, price and activity. The UC product and all its remaining packages are unchanged. Total packages remain 495; products increase from 64 to 66. Historical orders and dispatch snapshots are not rewritten.

New product pages are informational while all their packages remain inactive/unpriced. No checkout is enabled. Existing cost previews resolve by unchanged supplier SKU; a current catalogue estimate is not a historical actual purchase expense.

| Destination | Epinby package | SKU |
|---|---|---|
| PUBG Mobile Prime | Prime (1 Week) | 8052 |
| PUBG Mobile Prime | Prime (1 Month) | 888 |
| PUBG Mobile Prime | Prime (3 Months) | 890 |
| PUBG Mobile Prime | Prime (6 Months) | 891 |
| PUBG Mobile Prime | Prime (12 Months) | 889 |
| PUBG Mobile Prime | Prime Plus (1 Month) | 892 |
| PUBG Mobile Prime | Prime Plus (3 Months) | 894 |
| PUBG Mobile Prime | Prime Plus (6 Months) | 895 |
| PUBG Mobile Prime | Prime Plus (12 Months) | 893 |
| PUBG Mobile Elite Pass | Elite Pass LV1-50 | 884 |
| PUBG Mobile Elite Pass | Elite Pass LV1-100 | 883 |
| PUBG Mobile Elite Pass | Elite Pass Plus LV1-100 | 885 |
| PUBG Mobile Elite Pass | Weekly Mythic Emblem Value Pack | 899 |
| PUBG Mobile Elite Pass | Weekly Deal Pack 1 | 897 |
| PUBG Mobile Elite Pass | Weekly Deal Pack 2 | 898 |

Every mapping is Epinby game 4 / category 32 (`PUBG AUTO TOPUP`), `TOPUP`, required string `player_id` (`User ID`). The provider supplies no region value, ID digit pattern or server/zone field. No password/email is requested, no region is invented. Stock is `INFINITE`, not an exact count.

Not confirmed: a standalone “Elite Pass Plus Level 1”. “Elite Pass Level 1” is not silently equated with LV1-50. The three weekly offers keep their actual provider names; they are not converted into recurring/monthly subscriptions.

The shared Epinby worker remains unchanged: server-paid gating, captured dispatch contracts, unit idempotency key, durable balance waiting (normal 10s due interval), stock/price/schema recheck, unknown-result reconciliation, and completion only on provider `COMPLETED`. Generic warning wording now calls these offers a package, not UC/game currency. Existing UC wording is unchanged.

Tests: exact before/after and normalized admin republish comparison; all 15 field contracts; append-only supplier import after split; idempotent migration; wrong ID; 15 isolated paid fulfillment flows; parallel/repeated checkout; lost reply/restart; old paid UC-container order after removal of its plan. Shared execution/paid-queue regressions cover insufficient balance/replenishment, stock waiting, manual takeover, signed duplicate webhook and owner-only delivery. Local test prices/activation exist only in disposable fixtures.

Live acceptance must separately verify authenticated admin groups/cost previews, public source and both URLs. Publishing files is not evidence of a real successful Prime/Pass purchase; none is authorized for this task.
