# Actual procurement cost and unified order finance · 2026-11-30

## Verified causes

1. Manual delivery had no actual-cost field and always audited `costKnown:false`. Failed/queued Epinby units were not evidence of an actual manual purchase. An execution quote must not become an actual supplier charge.
2. A supplier line with no delivered expense could suppress an already saved order/line cost. The report now preserves that immutable snapshot while still requiring complete unit evidence when actual supplier units exist.
3. The live catalogue grew to 1,085,300 bytes. GitHub Contents returned `encoding:none`, `content:""`; both admin state and the runtime loader decoded it as an empty catalogue. The server now reads the immutable Git blob by SHA and verifies the blob hash before parsing. See https://docs.github.com/en/rest/repos/contents#get-repository-content (1–100 MB object response).
4. The complete cost list did not follow deferred catalogue reads after the bounded supplier request budget. It now continues bounded reads while visible, preserving unsaved drafts and pausing while an input or dialog is active. Selected product views already had a bounded continuation and retain it.

## Data model / safeguards

Actual manual unit cost is optional and explicitly confirmed in the existing admin delivery dialog: purchase source, amount, currency, historical FX, purchase time and note. `customer_order_deliveries.cost_evidence` is tied to the existing unique delivery ID and written in the same transaction, with actor/time in `payment_audit_log`. Different cost data on a replay is rejected. Zero is known only when explicitly confirmed; absence stays unknown. Existing confirmed snapshots cannot be silently overwritten. Customer credentials, order status, wallet, stock and provider execution are untouched by cost-only reconciliation.

The existing order-cost reader includes these manual records and exact provider-unit/delivery-ID links. Auto and manual costs reuse the same per-unit kopek rounding, line/refund rules and payment-fee snapshots. Reports expose the source as admin-confirmed actual procurement, never as an Epinby bank/supplier confirmation. Read-only employees gain no permissions; delivery writes still require admin and CSRF. The supplier/catalogue quote is not a historical expense.

## Read-only audit and applied recovery

All 62 products (20 active), 491 packages: 474 known costs, 17 missing. Of 444 Epinby-linked package rows, 442 have current supplier evidence. Both references to deleted/missing SKU 3436 remain unknown; no guessed replacement SKU is selected. Other 15 missing rows lack saved manual costs. Full and missing-only CSVs are local review artifacts.

Four fulfilled orders had missing scalar snapshots. Three have actual, immutable supplier charges, correct line identity and quantity. Missing-only, row-locked reconciliation restored:
- 12919: 6.54 AZN (raw historical USD/FX evidence retained).
- 13653: 8.08 AZN.
- 13166: 7.65 AZN.

Each has a before/after audit event and source `backfilled_historical_cost`, with `supplier_actual` line provenance. Repeating the repair changes zero rows. No prior known cost, payment, stock or delivery was changed.

13699 (PUBG Mobile) has manual fulfillment but only an execution quote (14.96 AZN), no actual supplier charge. It remains unknown. At the before-audit instant, today's Baku report had 15 completions, 91.05 AZN net sales after 5.99 refund, 35.17 known cost and 2.60 payment fees; full net profit is intentionally null because 13699 is missing cost. Live final totals must be reread, since actual customer activity continues during the repair.

## Validation

- 53 isolated fulfillment/finance assertions: manual/auto, actual zero, unknown, quantity, partial and mixed delivery, duplicate/parallel requests, changed replay rejection, durable reread, provider callbacks, restart, recovery and recovery replay. No real purchase.
- Eight Chrome/WebKit dialog cases (320/390/430/1440), confirmed source/currency/FX fields and identical retry payload.
- 68 fee snapshot/rounding/refund/method checks; cent reconciliation checks; provider execution/restart tests; existing historical cost recovery and monthly reports.
- Admin/readonly/anonymous/CSRF delivery permission tests passed. 28 actual GitHub gateway + 32 runtime cache/restart/integrity checks, and >1 MB blob fallback tests.
- 72 catalogue evidence checks and 20 cost-save/report-refresh browser checks.

Live proof must compare the logged-in daily report and manual 13699 vs automatic 13653, verify source fields and the large catalogue response, reread audit records and take screenshots with customer data masked. No real test order, provider purchase, balance movement or stock write is authorized or performed.
