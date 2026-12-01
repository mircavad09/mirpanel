# Seller product permissions and ready stock — 2026-12-02

Extends routing_sellers, seller_invitations, seller_task_audit and the existing /satici panel. No second identity/role, payroll, seller wallet, earnings or funding model. A permission row is a product-scoped grant on the same seller identity.

Admin: invite to normalized email, revoke, suspend, remove (soft access closure), and edit orders-read / stock-read / stock-add. Product access does not grant existing claim/complete/pass workflow: those still require their separately configured legacy seller route. Revoking orders permission also removes legacy route membership for the removed product; claimed work is held for admin review. Stock, orders, ordinary customer identity, historic purchases and all audit rows remain.

Invitation: existing 48h hashed single-use token, encrypted queued mail, matching verified account, explicit POST only. Add declined_at, decline route and green Join/red Decline controls. Repeated acceptance returns replay without re-enabling a suspended/removed seller. Read/inspect cannot join. Existing registration/email verification and safe /hesab?next=/satici return remain. No real test invitation is sent; provider acceptance is not inbox delivery.

Each server read/write rechecks active seller and database email verification / matching invited address. Product and stock grants checked inside existing fulfillment advisory lock and database transaction, atomic with writer and audit. No browser-admin dependency. Existing private no-store responses, origin/CSRF rules and per-account rate limits retained.

Ready stock: fixed allowlist input; no settings, prices, legacy assignments, deletion or direct completion accepted. Generic account writer and Netflix room-card writer reused, never manufacture new stock statuses or reuse sold/reserved units. Generic duplicate email in product history is rejected; Netflix uses existing account/profile uniqueness. Preserve writer request fingerprints and own seller audit request ID, retain secrets encrypted and outside logs. Queue wakes on server after commit and keeps existing background poll. Scoped stock SQL filters before decrypting. Seller sees status/account email and package only, no customer financial data or passwords from other stock.

New permission matrix:
| Action | Admin | Accepted seller |
|---|---|---|
| Invite/permission/revoke/suspend/remove | yes | no |
| Assigned products | all | explicit product grants |
| Paid product order metadata | all | orders_read; no amount/cost/customer secrets |
| Ready stock metadata | all | stock_read |
| Add account/profile | existing admin mechanism | stock_add + stock_read, exact current package |
| Price/cost/commission/payment/finance/roles/refund/cancel | existing admin rules | no new permission |
| Manual order completion | existing admin rules | no new permission; pre-existing legacy routes unchanged |

Tests: isolated PostgreSQL 55530. 41 new DB assertions (wrong/unverified account, inspection no join, concurrent acceptance, replay after restart, duplicate 5-way stock, cross-product denial, multiple product paid order filtering, decline/expiry, revoke, disable, remove, identity/stock preservation, Netflix profile uniqueness). Existing invitation 29 and routing 102 assertions preserved. Ready-stock backlog 46; ready-stock management audit/identity/reservation/parallel bind suite; Netflix independent-sale reserve/cancel/final-unit race. Chrome/WebKit stock panel 64 assertions at 320/390/430/1440, form input retained across polling and errors, double click, revoked screen clearing; invitation accept/return/decline/scanner; admin grant dialog, persistence and existing route UI.

Public live verification uses guest denial and authorized admin read-only views. Seller screenshots use clearly labelled isolated test accounts and are not proof of authenticated live seller operation. No real stock, customer purchase, payment, supplier purchase or test email is created. Inbox delivery is not tested.
