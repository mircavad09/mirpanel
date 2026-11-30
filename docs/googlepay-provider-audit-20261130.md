# Google Pay investigation, 30 November 2026

Read-only audit of every Google Pay checkout request at 14:59 UTC: 21 attempts, zero confirmed successes, eight customer-abandoned attempts shown as failed, thirteen shown as pending. All stored provider results were `new`, with no paid/credited timestamp. Fresh authenticated provider status requests returned eleven `new` and ten `server_error / record not found`. No orphan Google Pay purchases or credited wallet intents were found. These results do not prove that no bank hold or capture occurred; the provider must confirm acquirer records.

Samples 1751, 1730, 1721, 1711, 1710 and 1708 all returned `new`, no final code and no RRN. Operation 1711/order 13697 remains unconfirmed and undelivered. No financial state was forced. Eleven exact transaction/order/amount-bound status observations were retained as technical audit evidence only. No live charge, purchase, refund, ledger credit, stock allocation or delivery was created by this investigation. The available 30 November callback log search contained no callback for these Google Pay transactions.

## Proven defect and scope

The live provider-owned payment-bound widget sets `googlePayKeepsPagePayment=false`. Its error/completion path clears `window.payment`; the next button click invokes `getPayment()`, which is absent from the served widget. Offline replay of the actual non-secret functions reproduces `ReferenceError: getPayment is not defined` without a wallet or provider call. This proves a retry defect, not the cause of every initial authorization failure.

MirPanel now offers reloading the same bound widget/ref after its trusted frame reports an error. Retry does not call payment creation. Server status remains authoritative; browser messages cannot approve or reject bank settlement. Owner-scoped, origin-checked diagnostics retain only allowlisted wallet error codes, never raw wallet tokens/card fields. Admin technical details distinguish browser hints from bank evidence. Opening failures retain a safe provider trace/HTTP code; explicit rejected openings without a provider transaction are distinguished from transport uncertainty.

The merchant credential check returned success and the widget is PRODUCTION with the Google Pay control present. This does not establish Google Pay merchant/domain approval or correct acquirer mapping. Historical browser wallet error codes were not recorded. Initial Google Pay failure across all attempts remains unproven until Epoint supplies activation and authorization evidence. Do not describe this release as verified successful live Google Pay processing.

## Validation

Isolated database/provider fixtures cover signed success, purchase vs top-up, failure/cancellation, pending, record-not-found and network uncertainty, late/duplicate/concurrent callbacks, retry families, excess-payment review, single credit/delivery and restart. Chrome and WebKit fixtures at 320/390/430/1440 px cover trusted/foreign frame messages, sanitized diagnostics, same-widget retry without creation, back navigation, method changes and late server success. Tests use synthetic responses, not actual Google Pay or provider sandbox authorization. No test credentials for a real provider authorization were available.

## Provider follow-up (not sent)

Confirm LIVE Google Pay activation, Google merchant/domain approvals, CyberSource merchant mapping and authorization/hold/capture/refund evidence for the existing transaction references. Fix the bound widget's missing `getPayment` retry path. A private evidence file contains six transaction and trace references without customer names, credentials or card data.

Official sources: [Epoint Google Pay](https://developer.epoint.az/en/token-payment/google-pay), [bound payment](https://developer.epoint.az/en/token-payment/payment), [credential check](https://developer.epoint.az/en/check-credentials), [callback statuses](https://developer.epoint.az/en/callbacks), [Google Pay troubleshooting](https://developers.google.com/pay/api/web/support/troubleshooting).
