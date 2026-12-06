# Seller workspace — 2026-12-06

Extends routing_sellers, hashed seller invitations, seller_product_permissions,
seller_task_audit, the existing customer identity, ready-stock writers and order
delivery/cancellation implementations. No separate seller password, wallet,
pricing, balance, finance or order engine is introduced.

Entry: https://mirpanel.com/satici. Admin: /admin.html#sellers → Satıcılar →
Məhsul və səlahiyyətlər. Existing permissions are retained. New stock_edit,
delivery, cancellation and messaging flags default to false; no real seller is
assigned products during deployment. Existing package-routing controls remain.

The current workspace has only Orders and Ready account stock. Every server
operation rechecks verified identity, active seller, matching invited address,
and product grant under the existing fulfillment transaction lock. Private
responses use explicit projections, not hidden finance fields. Disabling a
seller invalidates their existing auth sessions; customer data/history remains.

Paid order list: ID search, compact status filters, per-line product scoping,
stored renewal source references, and five-second polling independent of the
owner browser. Fulfillment reuses adminDelivery and the existing transaction,
one unit per confirmation, stable request IDs and the task/stock/supplier guards.
Renewal confirmation requires renewalApplied and completeRenewal; it never takes
a new ready-stock account. A recovered/uncertain old renewal remains subject to
the existing administrator review guard.

Seller cancellation is restricted to a single-product, never-delivered order,
with separate cancellation permission. The server chooses the existing refund
preview/token/destination and accepts one reason only; no amounts are exposed
or accepted. Multi-product partial cancellations and completed-order refunds
remain administrator-only. Credit, cancellation, outbox and audit share the
existing transaction; repeat requests cannot create a second credit.

Order messages use existing support_threads/support_messages, with a unique
seller_order_threads link per order. The seller endpoint accepts an order ID,
not an arbitrary thread ID. Only that dedicated conversation is readable; no
general customer transcript or customer finance is returned. Actor identity and
order link are durable, messages are text-only and client-ID deduplicated;
existing support live notifications are emitted. Opening does not auto-send a
greeting. Customer access continues through the existing support thread history.

Stock uses existing generic/Netflix writers. No delete, restock, bind or swap
authority is added. Generic edits retain the existing customer/delivery link,
revision check and message; duplicate account emails are rejected under lock.
Netflix room/PIN edits use existing room validation; assigned-room changes use
assignedStock, and shared-password changes use the existing group-password
mechanism. The optional Netflix stock expiration uses its existing dated batch
writer. Generic accounts retain their existing paid service dates (not a newly
invented stock expiration model). Adding stock wakes the existing server queue;
the owner's automatic-delivery enable/disable setting is not changed.

Validation uses isolated PostgreSQL, two accepted synthetic sellers, synthetic
customer orders and three browser engines at 320/390/430/1440px. No live invite,
customer message, delivery, cancellation, refund, stock or balance test is made.
Live verification is restricted to authenticated admin read-only permission UI,
published files and guest API denial. It is not an authenticated live seller test.
