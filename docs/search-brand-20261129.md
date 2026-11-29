# Search brand — 29 November 2026

Started from origin/main 5999243d in fix/search-brand, separate worktree. Original assets/logo.png is unchanged. The favicon is a crop of its existing gold crown; background pixels outside the gold artwork are masked and a dark square background is used for small-size clarity. No generated/replacement logo, letters or unrelated mark. The full original logo remains in Organization metadata and page headers.

Assets: /assets/favicon-96.png (96²), /assets/favicon-192.png (192²), /apple-touch-icon.png (180²), /favicon.ico (16/32/48/96/192, conventional 32-bit DIB). Stable public URLs, no authentication. Removed the old ICO-to-logo-PNG redirect. Explicit MIME headers. storefront-head normalizes all public/auth/cart generated shells to the same set, with no icon duplicates. Public static HTML/pages also carry links without JavaScript.

Home title: MirPanel — Rəqəmsal məhsullar və abunəliklər. Short factual description; one existing WebSite updated to MirPanel / alternateName Mirpanel / canonical root. Existing Organization normalized via site-identity; other graph nodes preserved. og:site_name added without duplicates. CMS hydration keeps the initial home metadata rather than restoring its stale default; no new noindex rules. Other page titles, canonical URLs, sitemap and private-route protection remain intact.

Test: scripts/test-search-brand.mjs exercises actual middleware and initial HTML for main routes, valid JSON-LD, retained Product schema, duplicate prevention, icon bytes/dimensions/ICO, Googlebot and Googlebot-Image HTTP access, robots public allow rules, homepage sitemap inclusion, Chrome 1440 and WebKit 390 icon decoding and title after reload. --live repeats against the published domain. User-Agent tests prove the observed HTTP paths, not verified Google infrastructure or every Cloudflare rule; actual Google fetch requires Search Console URL Inspection.

Native browser control could not confidently determine the current URL and was stopped by its security check. Search Console access was therefore not confirmed and no reindex request is claimed. Owner action: Search Console → inspect https://mirpanel.com/ → Request indexing. Physical mobile browser chrome/tab screenshot was not tested; WebKit mobile viewport and asset decoding were.

Google result refresh, selected title/name, rank and sitelinks are not guaranteed by deployment. No live purchase or customer-data write is involved.
