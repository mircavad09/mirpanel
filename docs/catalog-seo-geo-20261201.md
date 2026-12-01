# Product URL / SEO / GEO audit — 2026-12-01

Live baseline 3f659473: 64 products, 22 public and 42 inactive. Two GTA drafts had empty slugs; no duplicate slugs. All 22 public pages already had one H1, unique title/description, correct canonical, Product/Breadcrumb JSON-LD and OG image. 82 offers match active positive-priced plans. No static InStock is invented when exact SKU inventory is unknown.

Repair: explicit GTA URLs, 20 missing title/description sets, meaningful existing title-based H1/alt fallback. Eleven inactive products referenced ten broken image URLs, mostly stale OG references. Reuse their own working product image where present; clear nonexistent paths otherwise, no substitute product art. Thirty-two products change in total, including refreshed PUBG voucher guidance and a stale Telegram Stars warning. Active supplier mappings and form fields, not product names, establish the delivery distinction. Six remain without original images: gta6_xbox, age_of_empires_mobile, semrush_premium, blink_starter, lightroom_photo, gemini_ai_pro. Do not activate them or invent platform/region/release/edition facts.

Preserve all product IDs, supplier bindings, pricing IDs, plan arrays, stock, active flags, finance and commission. Existing nonempty product slugs do not change. Existing 301 generator is tested for necessary future slug changes.

Write-time URL validation is separate from tolerant legacy reads so blank historical drafts cannot break admin startup. Preview, draft save and publish reject blank, malformed and duplicate slugs with product ID / seoSlug field. New-product URL suggestion is unique and editable. Existing immutable product IDs remain immutable.

Add explicit PlayStation games category metadata and /kateqoriya/playstation-oyunlari. Only PS5 GTA draft belongs; Xbox stays games; PS Store code products stay games. Empty category is a public informational page with noindex, no offers and no sitemap entry. GTA pages remain unpublished under existing inactive-product policy; their URLs are reserved, not public sales pages. Category becomes indexable/sitemap eligible only with public members. Technical .page and trailing slash URLs canonicalize via 301; filter/query variants use the same canonical.

Tests: 64-product slug/metadata/financial-invariance audit; 22 generated public pages/82 offer amounts; sitemap inclusion/exclusion; bad/duplicate/blank slug; 301 slug change; category routing/404/noindex; Chrome/WebKit admin at 320/390/430/1440 and existing product core smoke. Legacy test-seo.mjs also demands >90 characters of SEO filler on every active product; it fails on pre-existing empty metadata and is not evidence that short factual copy is invalid. No filler is added to satisfy it.

References: https://developers.google.com/search/docs/appearance/structured-data/product/ and https://developers.google.com/search/docs/appearance/structured-data/sd-policies . No indexing or generative visibility guarantee; robots policy unchanged.
