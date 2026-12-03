# Epinby availability recovery — 2026-12-03

## Evidence and scope

The initial read-only live audit returned Valorant EU SKU 2366, game 12 / category 159, VOUCHER with no input fields, stock 2000. Epinby's scoped catalogue answered in 850 ms. Chrome, Firefox and WebKit had no page errors and Buy was enabled in that normal run. The screenshot's transient outage was not reproduced against the healthy provider.

The confirmed failure path was a successful inventory HTTP response containing unknown stock being rendered as indefinitely pending *delivery information*. The public projection did not prioritize the selected package, and provider snapshots existed only in process memory. Isolated unknown/timeout/429 tests reproduce the blocked state and now terminate with an explicit stock error and Retry, without inventing availability.

## Changes

- Provider scope refresh remains nominally 60 seconds; the independent server scheduler checks due work every second. One serialized queue shares scope reads across clients, prioritizes selected scopes, and spaces queued requests/pages by 500 ms. A complete validated scope is required; stock errors never become zero.
- Successful stock/contract snapshots persist in a private RLS table keyed by scope and credential version. No prices, secrets, customer information or business ledger entries are stored there. Restart loads matching snapshots, with the same 90-second freshness ceiling; old counts are only labelled historical.
- Provider reads have a 9-second outer deadline; the existing transport has an 8-second deadline. Public inventory work has a 7-second response deadline. Client attempts are bounded to three 8-second attempts with 750/1500 ms gaps. Ordinary failures back off 60/120/240/300 seconds; 429 honors Retry-After up to 600 seconds. Selected connection retries have a minimum 5-second interval and cannot bypass authorization/429 backoff.
- Fulfillment text uses the mapped delivery contract independently of transient stock. Mapping mismatches stay explicit. Stock failure still blocks purchase; active packages remain selectable so another SKU can be checked. Late responses are selection/revision guarded.
- Home and catalogue cards continue to omit stock UI. Selected package shows its own exact count, zero-stock state, or an explicit nonnumeric availability label.
- Existing transactional checkout/preflight, supplier order idempotency, local ledger quantities, prices, costs, fees and activation are unchanged.

## Verification

- test-epinby-availability-recovery.mjs: 32 checks (durable cache reload model, 20 clients coalesced, stock decrease/increase/zero/nonnumeric, stale/error/429, bounded hung request, mismatch and credential rotation).
- test-epinby-availability-cache.mjs: isolated actual PostgreSQL reload/upsert/version separation, RLS and denied public access.
- test-epinby-stock.mjs and test-epinby-stock-api.mjs: full pagination/partial rejection, background work independent of admin, public focused reads and invalid selections, no API key exposure or business writes.
- test-epinby-availability-browser.mjs with TIMEOUT_TEST=1: Chrome, Firefox and WebKit, 390/1440 px, 6 cases; unknown response, recovery, priority query, rapid package switch, zero, 429, 503, real client timeout, nonnumeric availability, no stock on cards, no page errors or commerce writes.
- test-epinby-execution.mjs and test-epinby-paid-queue.mjs: isolated supplier and payment guards, insufficient balance, stale/changed stock, duplicate callback/concurrent worker, lost response/restart, private voucher delivery and no real supplier purchase.

Official reference: https://epinby.com/docs (scoped/paginated products and order idempotency). No stock-change webhook or numeric general catalogue rate limit was found in the reviewed documentation; periodic shared polling is not instantaneous synchronization. The documented price-change webhook is not treated as a stock webhook.
