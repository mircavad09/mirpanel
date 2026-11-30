# Interrupted Epoint openings and provider follow-up

Priority release 5a86d691 was deployed and checked before this phase. Public mirpanel.com methods: Apple Pay=true, Birbank=true, hosted card=true, Google Pay=true, m10=false. Card top-up enabled=true. No new live payment was created for these checks.

## Confirmed opening recovery defect

A provider-issued transaction could remain in state=creating if the redirect/widget URL was absent or invalid. The old reconciliation worker selected only ready attempts (or creating attempts explicitly abandoned by a customer), so these operations were not tracked while the UI remained open. The change saves a verified creation transaction before validating its opening URL and lets the worker query existing creating/transaction-bound attempts. No replacement request or synthesized https://epoint.az resume URL is produced. Pending opening errors remain visible and use bounded retry/backoff. Success must match user/purpose/transaction/order/amount/currency before a single ledger credit or order settlement is committed. A signed callback can recover a creation response lost before its transaction was persisted; callback data is still verified against get-status before settlement. An unbound lost response remains uncertain, not a failure or permission to create another payment.

## Google Pay

Fresh reads of all 21 existing attempts: 11 new; 10 server_error / record not found; zero paid/credited. The current bound provider widget still has googlePayKeepsPagePayment=false and no getPayment function. Replaying its reset/retry code throws ReferenceError. The existing MirPanel mitigation reloads the same bound widget; it remains intact. Credential check succeeds and the widget is PRODUCTION. These facts do not prove Google Pay merchant/acquirer approval, or explain all initial wallet failures. Epoint must provide activation/domain/gateway mapping and authorization/hold/capture evidence. No bank decline or absence of capture is inferred from new/not-found.

## m10

All three stored attempts remain creating/new, each with a transaction, no redirect URL and no wallet credit. Authenticated get-status: te024377501 / te024296307 / te024269587 all new. The wallet list has M10=9, but wallet discovery is not payment-opening evidence. The previously authorized unpaid 1 AZN creation already used string wallet_id=9; its HTTP200 response contained redirect_url:null. No new provider request was made. m10 remains disabled and legacy manual m10 remains disabled. The new worker tracks existing transactions without enabling payments or calling wallet/payment again.

The unsent provider request is outputs/epoint-methods/epoint-support-request.txt. It contains merchant order IDs, transaction references, safe trace IDs, statuses and exact requested decisions, without customer identity, keys, tokens or card data.

## Validation

164 isolated interrupted-opening assertions: five methods x top-up and multi-product purchase; null link, invalid/missing opening, wrong order, new->success, repeated signed callbacks, lost creation response, restart, single credit, no direct-purchase wallet credit and worker processing while m10 disabled. Existing checkout, four-method, 241 direct-purchase, 20 timeout, 67 switching/family, history, capability and browser retry checks retained. Chrome/WebKit wallet controls and back/switch/late-success were emulated; physical iPhone/Safari and genuine bank payment were not tested. No live financial/stock/delivery correction was applied by the investigation. Workers retain their normal authorized processing of genuine provider results.

Sources: https://developer.epoint.az/en/token-payment/payment ; https://developer.epoint.az/az/wallet/wallet-payment ; https://developer.epoint.az/az/status/get-status ; https://developer.epoint.az/en/check-credentials ; https://developer.epoint.az/en/callbacks .
