# Apple Pay and card opening incident — 2 December 2026

## Attribution boundary

The report mentions 20:06–20:10 but supplies neither a date nor a customer/order identifier. The user was asked for only those missing identifiers. The records below are recent observations, NOT attributed to that customer.

## Read-only evidence

- Apple Pay purchase `te024589312`, MirPanel `86a681a9-8c77-442e-b4bd-87c07113a068`, order 13928, 5.49 AZN: issued widget; current authenticated get-status returns `new`. No confirmed purchase/credit. Creation trace `16b1041416c488457577c921a062cb16`.
- Apple Pay purchase `te024589131`, order 13926, 5.49 AZN: `new`; no verified payment.
- Card purchase `te024589340`, MirPanel `c2a26fb2-a115-4080-8f5c-640b4238319c`, order 13929, 5.49 AZN: authenticated get-status returns `error`, `3DS_AUTH_FAIL`, `3D Secure Authentication Fail`. Lookup trace `1-6b1043be-04dfcdce7caf46134c13ce00`. The stored result had discarded the nonnumeric code.
- Card purchase `te024589233`, order 13927, 5.49 AZN: `new`. Card topup `te024589279`, 5.50 AZN: `new`. Neither result proves absence of a bank debit.
- Unrelated historical successful Apple Pay purchase `te024587773` and topup `te024586005` are verified `success/000`; card purchase `te024584698` has committed successful payment. These show the methods are not globally disabled, not that the reported customer succeeded.

## Confirmed application defects and changes

1. Reconciliation retained only numeric / limited symbolic provider codes; `3DS_AUTH_FAIL` was lost. Preserve this verified code and expose only a safe `authentication_failed` UI reason, never raw provider data.
2. The opening screen redirected immediately to selection for terminal outcomes, hiding the 3DS reason. Keep the existing reference visible with a short precise message and explicit status/retry/back links. This creates no payment and declares no refund.
3. Apple Pay had only an embedded path. Safari 17 introduced cross-origin Apple Pay frame support. Retain the correctly delegated frame for compatible devices, plus an explicit official Epoint new-window link using the same stored widget. Older iPhone OS versions use that link without attempting the incompatible frame. No invented provider URL or new provider request.
4. BFCache restoration previously sent the customer back to selection; now it rereads the same reference. A pagehide pauses polling and never sends leave/abandon. Explicit back behavior and financial settlement rules remain unchanged.
5. Apple opening-issue retry was hidden again in finally; retain the actionable retry. The result/status link remains available when the official window is separate.

## Provider escalation draft (not sent)

Subject: MirPanel Apple Pay widget repeat-opening failure and card 3DS diagnostics

Please investigate Apple Pay payment `te024589312` / merchant order `mp_ep_86a681a9-8c77-442e-b4bd-87c07113a068` (5.49 AZN; creation trace `16b1041416c488457577c921a062cb16`). Your issued widget loads with `window.payment.id` populated. In its Apple `onpaymentauthorized` finally block it sets `window.payment = {}`. The next click attempts `getPayment()`, but no such function is defined or loaded by the issued page. Please preserve/reload the original payment on retries without creating another transaction, and review merchant-validation / cancellation diagnostics for this reference. Current get-status remains `new`; please confirm any authorization/debit separately.

For card `te024589340` / merchant order `mp_ep_c2a26fb2-a115-4080-8f5c-640b4238319c` (5.49 AZN), get-status returns `3DS_AUTH_FAIL`. Lookup trace: `1-6b1043be-04dfcdce7caf46134c13ce00`. Please identify the exact 3DS failure stage and whether any authorization/debit/reversal occurred. No PAN/CVV/OTP is needed. These references are not yet attributed to the reported customer; customer-specific followup requires their order ID/date.

## Tests and limits

- Isolated browser opening/retry/BFCache/503/3DS cases in Chrome, Firefox and WebKit, 390/1440, purchase and topup, plus iOS16 capability simulation. Capability simulation is NOT a real iPhone Apple Pay test.
- 164 database interrupted-opening/restart/late callback cases; one credit, no direct-purchase wallet credit or duplicate delivery.
- 22 timeout/evidence cases, including preserved 3DS reason, late verified success and stale-failure protection.
- Existing 696 purchase-selection/browser checks at 320/390/430/1440 (Chrome/WebKit) passed before the parallel notification merge; merged payment-notification tests are separately rerun.
- Existing legacy `test-epoint-return-browser.mjs` waits for outdated pending copy and did not pass; not counted as passed.
- No new real payment, charge, refund, stock or customer balance mutation. No real card entry or 3DS authorization was performed. No claim of full bank-payment repair or customer money reconciliation without those missing facts.

Official references: https://developer.epoint.az/en/token-payment/payment ; https://developer.epoint.az/az/checkout/request ; https://developer.apple.com/documentation/safari-release-notes/safari-17-release-notes
