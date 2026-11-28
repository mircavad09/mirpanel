# Desktop header category disclosure

Only the desktop second row is restyled. The original brand/search/account/cart
construction and mobile drawer/bottom navigation remain in their existing owners.

The category panel reads the published `/mehsul` document: category labels and URLs
come from `data-catalog-category`, and counts come from the same public
`catalogCartProducts` payload used by the catalog. It never reads admin content.
A shared in-memory promise/result avoids repeated catalog fetches on menu toggles
or internal route changes. On a catalog page its existing embedded data is reused.
Transport errors offer a retry; no page overlay or body scroll lock is introduced.

Apps discloses the real non-game application/subscription categories. Oyunlar uses
the existing games catalog filter. This does not create a separate category strip.
Canlı dəstək opens the current private support widget, rather than WhatsApp or the
public group. Sifarişlərim keeps its profile order URL and yellow icon.

`browser-nav` owns header active state when installed. The router no longer
immediately overwrites it after dispatching route-change. Profile and orders are
matched by the actual selected tab, and the games catalog filter selects only the
games link. Unselected Məhsullar has an anthracite pill without `aria-current`.
Existing matching header links are reused to avoid duplicates.

Verification: Chrome and WebKit, desktop 1024/1280/1440/1920 and mobile 320/390/430;
keyboard/Tab/Escape/outside click, panel position without layout displacement,
menu state, category counts/URLs, cache reuse, loading/error/retry, private support,
one current section, direct/reload/back/forward navigation and no horizontal overflow.
Public live catalog counts are independently compared by
`scripts/check-desktop-category-live.mjs`; it rejects all non-GET network requests.
No payment, order, stock, price, role or catalog content is mutated by these tests.
