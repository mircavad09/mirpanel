# Epoint priority recovery — 30 November 2026

Phase 1: Apple Pay, Birbank, hosted card. No real payment, charge, refund, stock allocation or delivery was created by this investigation.

Read-only database and authenticated Epoint get-status audit retained in private outputs/epoint-methods. All identifiers/amounts matched for sampled card/Birbank/Apple product attempts. Existing payment pages returned 200: Apple bound widget te024523077, Birbank te024523112, card te024523103. These GET observations do not prove a wallet sheet, user authorization or capture on a physical device.

Confirmed defects:
- Apple top-ups used token/widget while purchases used token/payment. Four recent generic top-up references returned server_error/record not found. New Apple top-ups now use the official transaction-bound token/payment contract, with merchant_order_id and total validated; duplicate same-ref requests reuse it. Historical unknown attempts are retained, not recreated or credited.
- Hosted-card top-ups required EPOINT_CHECKOUT_ENABLED, absent in the live environment, despite EPOINT_PRODUCT_CARD_ENABLED=true and verified card product settlements. When the top-up override is absent, use the existing card merchant activation. Explicit false remains authoritative. No tariff or amount setting changes.
- Birbank has current success in both purposes and valid existing bank pages. No speculative provider fix or fallback is applied.

Evidence at audit: Apple product 64 committed, top-up 14; Birbank product 45/top-up 24; card product 86. Counts are observations, not fixed business totals. Apple newest unconfirmed attempts are new, not bank declines; card TIMEOUT and 3DS_AUTH_FAIL remain separate provider outcomes. Google Pay/m10 are investigated after this priority release.

Validation: card/Apple/Google/m10/Birbank exact request endpoint, AZN major-unit amount and signature tests; eight parallel callbacks, delayed lookup, owner mismatch, amount/currency mismatch, restart, one ledger credit; direct purchase suite including multi-product reservation/replenishment, no direct-purchase wallet credit; local reservation expiry vs provider link expiry; switch-family/excess-payment protections; Apple compact browser flow and capability checks. Browser emulation is not a physical iPhone or a real paid transaction.

Sources: https://developer.epoint.az/en/token-payment/payment ; https://developer.epoint.az/az/token-payment/apple-pay ; https://developer.epoint.az/az/wallet/wallet-payment ; https://developer.epoint.az/en/callbacks .
