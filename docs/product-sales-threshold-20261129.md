# Per-product sales display threshold · 2026-11-29

A shared presentation-only module renders an exact integer count followed by `dəfə satılıb` only above 100. Counts 0–100, missing, non-integer or invalid values stay hidden; no plus sign is appended. Home, catalogue and product detail consume the existing stable product-ID API and share this rule. Similar-product cards currently contain no sales counter and continue to render their existing content without introducing one.

All generated placeholders are hidden and empty before requests/hydration. Re-rendered cards, filters and internal navigation therefore cannot flash a low count. CSS removes the hidden line's box rather than preserving an invisible sales row. The product detail's global completed-order panel and its data source are untouched. Database, counting rules, persisted totals, prices and order logic are unchanged. Existing static, runtime and edge script/style versions are advanced together.

Checks: 0, 1, 93, 100, 101, 102 and unknown counts in home, catalogue and product detail on mobile/desktop in Chrome/WebKit; invalid formatter values; low-count mutation observation; no hidden-line height; no horizontal overflow; global fixture order count unchanged; render/filter/route transitions. Live screenshots use actual mirpanel.com without substituted counts and block all writes.
