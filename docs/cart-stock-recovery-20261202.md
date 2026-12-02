# Cart stock recovery — 2026-12-02

## Confirmed live evidence

The 968-qəpik cart matches `playstation_tl`, plan `epinby_854`, PSN 250 TL, Epinby game 8 / category 30 / VOUCHER. Two live `/api/payments/shop/quote` reads returned HTTP 200 with `supplierStock.status=unknown`, `reason=connection`, and an old `checkedAt=2026-12-02T10:17:26.260Z`. Local inventory and price reads were healthy. An authenticated GET to the exact Epinby catalogue scope returned SKU 854, `FINITE`, count 105, USD 4.7500, in 806 ms (100-row page) and 696 ms (10-row page). No order endpoint was called.

The original external connection failure's precise trigger is not retained in the cache; it is not asserted to be a bank rejection, wrong SKU or zero stock. The confirmed application defect is that the shop's “fresh” snapshot refreshed only the local ledger. Supplier decoration merely read the background cache; retrying the quote never requested its failed scope. The cache subsequently recovered naturally during live Chrome/Firefox observation. That natural recovery is not claimed as proof of the patch.

## Changes

- Quote validates cart input first, passes selected product/plan identities into the inventory reader, and awaits selected supplier-scope refresh before decoration.
- Per-scope in-flight sharing prevents duplicate catalogue requests. A focused read does not wait behind an unrelated full-catalogue sweep. Successful shared data retains its 60-second interval. Focused transient recovery has a 5-second minimum interval; 429 global pause and authorization backoff are not bypassed.
- Unknown, out-of-stock, and confirmed availability without an exact count remain distinct. No artificial unlimited inventory is created. Final provider preflight, local atomic reservations, prices, consent and login checks remain unchanged.
- Cart quote has at most two transport attempts for transient network/502/503/504 failures inside its existing 12-second deadline. Non-JSON responses fail closed.
- Compact checking indicator does not change drawer geometry. Unknown results name the product/package and stop background retry storms until explicit retry/online recovery.
- Route abort is not reported as stock shortage. Closing clears aborted in-flight quote entries; old generations cannot populate the reopened drawer or replace changed-cart data.
- Payment UI already invalidates consent on total/policy changes and sends `expectedTotalCents`; this protection is preserved.

## Verification

`test-cart-stock-refresh.mjs`: failed scope recovery, only selected SKU scope, single-flight, minimum interval, confirmed INFINITE availability, zero blocking, 429 pause, independent background sweep.

`test-cart-stock-shop.mjs`: real disposable local PostgreSQL quote path; 968-qəpik exact package, unknown→105, zero, INFINITE, mixed local/supplier cart; zero new payment orders, shop checkouts or wallet entries.

`test-cart-stock-browser.mjs`: Chromium, Firefox, WebKit at 390/1440; unknown/retry/loading, numeric/non-numeric availability, 503 retry, delayed response, quantity and package change, mixed cart, close/reopen, reload, checkout choices. Apple capability is a declared synthetic fixture, not a real supported-device transaction.

Shared stock cache/API and paid Epinby queue regressions are run separately. The old stock-API test incorrectly expected an absent SKU to mean out-of-stock; corrected to unknown. The broad legacy cart-v2 test still expects a customer-supplied Netflix PIN, which the current shared field contract deliberately removes; that obsolete assertion is not represented as a passing test.

No live purchase, provider order, reservation, balance, price, cost, activity or inventory write is authorized or performed. Existing customer browser drafts are preserved. An old accepted-terms version must be reconfirmed by the customer, not silently upgraded by the repair.

## Second blocker found in the existing signed-in browser

After the stock repair was deployed, the real retained cart still required terms/details. Clicking its existing “Şərtləri təsdiqlə” returned “Sifariş qaralaması tapılmadı.” A missing/expired/inaccessible draft is intentionally indistinguishable as HTTP 404; the precise reason is not guessed and ownership protection is not relaxed.

The cart editor now recovers only 404/410 by reading the same product/plan's current public quote and reopening explicit consent/input. It does not import any old private values, automatically accept terms, or save on open. The old line stays until the new draft save succeeds; replacement targets its stable line ID, retaining quantity and all unrelated lines. Failed save retains the old cart and retries with the same new draft ID. 401/403/network/server errors do not become recovery permission. Six cross-browser dimension cases cover cancellation, no automatic save, failed save, retry and exactly one replacement. Live signed-in Card and Birbank choices were inspected without final submission. Apple Pay was not shown on the Windows device, as expected; its capability-enabled UI was tested only in fixtures.
