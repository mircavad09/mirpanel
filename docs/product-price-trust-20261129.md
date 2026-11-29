# Product package colours and trust panel · 2026-11-29

Only current package-row prices use #60A5FA, including the selected discounted package. The summary total remains gold. Old prices, savings, selectors, actions and compact package scrolling retain their existing rules. Shared initial HTML and client rendering use the same shield/completion/truck/percent SVGs and the exact founding text. CSS/JS cache versions change together in both generated pages and the runtime HTML normalizer.

## Counter evidence (read-only production audit, 13:29 UTC)

`product_sales_snapshot`, counting rule `confirmed-paid-units-v2`:
- Existing `realTotal`/public `completedTotal`: 4,291 product units, **not completed orders**. Of these, 767 are payment-confirmed units and 3,524 are preserved inferred legacy units.
- Separately persisted historical baseline: 10,001. Initialized October 14 by weighted allocation; subsequent edits exist. The covered-through date and overlap with historical orders are not recorded. Existence of an allocation is not proof of 10,000 additional completed orders. Existing siteTotal is 14,292; it is not a defensible completed-order count.
- `verifiedDeliveredUnits`: 765. This is the existing delivery projection's capped quantities from the delivery ledger, excluding the legacy inferred component. The panel now explicitly says **765+ təhvil verilmiş məhsul**; it does not call units orders. No stored count or sales accounting was changed.

The public API exposes this already computed, cached aggregate as an additive optional field. Missing/invalid data is null; the browser never substitutes zero or the historical total. Existing productTotal/siteTotal/completedTotal remain compatible. The existing revision and 10-second snapshot cache updates after delivery; there is no new database query, timer, RPC, migration, or per-view count.

Delivery wording continues to use the exact selected package's existing inventory/fulfillment evidence through ready-delivery.mjs. No instant-delivery claim is added. No order, stock, price, balance or fulfillment write was made.

## Verification

- 56 isolated Chrome/WebKit cases at 320/390/430/1440: 1,642 assertions, zero writes. Covers 1/4/5/14 packages, long text, blue current prices, gold summary, selected-only metadata, compact scrolling and native touch emulation.
- Four JavaScript-disabled first-render checks in Chrome/WebKit at 390/1440: package prices already blue before hydration.
- Repository unit checks: verified quantities, explicit zero, absent/invalid aggregate, unchanged legacy public counters.
- Public PlayStation and CapCut presentation checks cover direct entry, selection, reload and viewport overflow. All non-GET/HEAD requests are blocked; no purchase button is used. Live screenshots must be taken without preview substitutions after both deployments match the release.

Historical evidence still missing: a dated, independently supported baseline with its covered order/unit set. No +10,000 was added.
