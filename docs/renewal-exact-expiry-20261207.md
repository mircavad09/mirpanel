# Exact-expiry paid renewal queue

Replaces the previous 24-hour window. Shared server presentation and delivery authorization require a trusted timestamp and `now >= expiry`. Date-only and legacy synthesized-midnight values are held for review. The queue never creates orders, deliveries, stock assignments, financial entries, emails, or extensions.

`renewal_execution_timing` persists per-order/line scheduling metadata. Startup recovers it. A server timer targets the nearest known expiry; discovery/reconciliation runs at most every 5 seconds. An advisory transaction lock and unique order/line key prevent duplicate transition records across workers. Actual transition lag is recorded. Timer tests are not production latency guarantees.

Expiry resolution accepts a saved full service timestamp, or actual delivery time plus the historical saved period only when its Baku date agrees with the existing expiry date. Unknown/conflicting times are not manufactured. Historical inclusive-date display semantics are unchanged.

Customer orders show “Yenilənəcək”; subscriptions retain expiry/day count and link to the already-paid request. Renewals are excluded from the ordinary delivery queue before expiry and cannot be completed early by a direct request. Admin displays unknown time explicitly. Existing-account renewals never enter new-account stock fulfillment.

## Owner-authorized repair

Order 14247 / member 1317 was confirmed by the owner to renew order 12764. Read-only checks confirmed same owner/product, paid wallet purchase, one unit, and no new delivery. `repair-renewal-14247-20261207.mjs --apply-owner-link` only links/audits that record, verifies a repeat is a no-op, and compares hashes of original money/status/duration/delivery data.

The source currently displays 11.12.2026. Its delivery instant is 12.11.2026 23:50:09.525 Baku. A saved one-month period does not yield that displayed expiry date when preserving the delivery clock. No authoritative exact expiry instant was found. Do not replace the date or guess an hour; confirmed service expiry time is still required.

## Verification

- `test-renewal-exact-20261207.mjs`: boundary -1 ms / exact / +1 ms, unknown/legacy time, date conflict, idempotent owner linkage, direct early delivery denial, parallel reconciliation, repeated/restarted reconciliation, cancellation hold, unchanged money/order/delivery counts, measured timer wake.
- `test-renewal-recovery-20261206.mjs`: saved evidence only, ordinary repeat purchase not reclassified, historical delivery retained, ready stock not allocated to renewal.
- `test-existing-renewal-admin-20261206.mjs`: exact-expiry stages and no early completion button; Chrome/Firefox/WebKit × 320/390/430/1440.
- `test-renewal-waiting-browser-20261207.mjs`: unchanged customer date/days, waiting badge/explanation, existing-request navigation, no payment; same browser/size matrix.
- `test-renewal-order-links-browser-20261207.mjs`: waiting order has no repeat-purchase button; the original order links to its owned, paid renewal instead. Chrome/Firefox/WebKit at 390/1440 px. Server linkage is owner-scoped; the other fixture user gets no link.
- Older `test-subscriptions-browser.mjs` still targets a removed “Yenilənməni planlaşdır” dialog and is not a passing test for the current cart-based flow. It was not counted as passed.

Live proof must be performed after deployment, read-only through an authorized admin preview, with customer credentials masked. A known expiry has not yet occurred on live data; do not claim a measured production queue-transition latency.

Initial live deployment and owner repair were verified: order 14247 is “Yenilənəcək”, appears in paid/waiting renewals, and is absent from the ordinary delivery queue. The persisted timing record is `review`, with no execution timestamp or queued event. Repeated server reconciliation did not duplicate its audit. Original financial/status/delivery fingerprints match. Masked live screenshots and proof JSON are in the workspace `outputs/renewal-exact-20261207` folder. The subsequent live-observed repeat-purchase button was removed from waiting renewals, and source orders now link to the existing paid request.
