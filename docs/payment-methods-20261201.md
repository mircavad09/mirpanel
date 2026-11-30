# Payment method verification — 1 December 2026 (Baku)

Read-only Epoint get-status and persisted ledger/order evidence: Apple Pay
64 product purchases / 14 top-ups; Birbank 45 / 24; hosted card 88 purchases,
no Epoint card top-ups yet. Apple includes one confirmed multi-product purchase;
card includes three. These are historical customer payments, not agent tests.
Samples match merchant order, transaction and AZN amount. They do not establish
physical-device wallet-sheet availability for every customer.

The existing priority fixes in 5a86d691/054f7c56 bind Apple top-ups to
token/payment, retain issued transactions during interrupted openings, and use
the existing hosted-card merchant flag when the top-up override is absent.
Explicit disabling remains authoritative.

Confirmed additional Apple retry defect: both CSS and the refresh finally block
unconditionally hid retry, including frame errors and transport failures.
Retry now appears only after an error/timeout and reloads the SAME persisted
widget after a server status check. Normal compact Apple presentation remains
unchanged. A provider/browser failure hint does not settle or fail a payment.
After bounded polling ends, a neutral unresolved-result message and same-attempt
check are available. No second creation call is made by the retry button.

Chrome/WebKit 320/390/430/1440 cover normal Apple view, trusted frame errors,
temporary API failure, same-widget retry, Back, late server success and terminal
failure. Existing Google retry tests remain intact. Isolated database suites
cover all five methods, purchase/top-up separation, multi-product carts,
signature/amount/owner/currency mismatch, parallel callbacks, restart and one
credit/delivery. No real test charge, refund, stock or balance mutation occurred.

Google Pay: all 21 historical attempts re-read, none confirmed. Provider returns
new for bound attempts and server_error/record not found for unbound attempts;
neither proves no charge. The provider-hosted widget still clears window.payment
on failure while getPayment is undefined; the existing same-widget reload
mitigation is retained. Initial merchant/acquirer failure remains unproven.

m10: wallet discovery returns ID "9". Existing te024377501, te024296307 and
te024269587 remain new with no redirect. The one previously authorized creation
used string wallet_id "9", amount 1, AZN and a unique order reference; HTTP200
returned redirect_url:null. No documented alternative opening is present.
Automatic m10 and legacy manual m10 stay disabled. No additional issuance made.

Official references: https://developer.epoint.az/en/token-payment/payment ;
https://epointbucket.s3.eu-central-1.amazonaws.com/files/instructions/API%20Epoint%20en.pdf
(v1.0.3, status and wallet sections). Private audit references are in local
outputs/payment-methods-20261201; keys and payment links must not be published.
