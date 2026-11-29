# Package viewport recovery

The requested viewport feature is already on main: 66fb8bba implements it; 0dfa9476 changes its test. Fresh live direct visits also showed its controls before this change. This investigation does not establish the exact cache/network state of the customer's historical tab.

Confirmed reproducible defect: product-page.js mounted scrolling only after both optional product-plan-utils and product-detail-display enhancements loaded. Aborting those imports leaves no indicator or More control. The new regression reproduces that failure against b786e8c9 and verifies the independent bootstrap. A failed viewport import gets one delayed retry with a distinct module URL, canceled on navigation. Native bounded scrolling remains the fallback.

The mount lifecycle now tracks live bindings, removes its own wrapper/observers on abort, and can mount the same DOM again. Resize/font completion updates indicators. Stock-display-fix can append an unavailable badge outside metadata; scoped CSS hides that badge on unselected rows while preserving stock state and click restrictions. Page assets and generated page URLs get a new version to avoid unchanged cached loader URLs. No product data, pricing, ordering, payment, or stock calculations change.

Current main's separate runtime-catalog recovery is preserved. Normal authorized admin catalog read returned HTTP 200, not GitHub 401. Homepage Chrome/WebKit checks confirmed one Categories menu, Apps, colored icons, opening panels, direct/reload/internal navigation and history; header code needed no additional edit.

Tests use fixtures or read-only live requests. The stock guard test dispatches a click to the actual disabled row rather than force-clicking a clipped coordinate that can hit an adjacent row. Physical phone behavior is not asserted from browser emulation.

Live geometry inspection found an additional concrete defect: Mobile Legends' Weekly and Twilight rows had hidden=true but were visibly painted by a stronger display:grid!important rule. The viewport counted six active rows while eight were painted. A narrowly scoped selector now honors the existing hidden state; the regression explicitly asserts no hidden row is visible. This does not change plan active flags, ordering, or availability.
