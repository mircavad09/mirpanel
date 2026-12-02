# Assigned ready-account correction and swap

Two distinct actions in the existing ready-stock admin: correct credentials, or
move the existing entitlement/delivery to an actual free stock unit. No payment,
order, delivery, supplier purchase, financial cost or sales event is created.

Owner authorization is enforced in payment-api, in addition to the pre-existing
ready-stock gate. Seller stock input remains explicitly whitelisted; staff
replacement policies are unchanged. The new actions do not wake the fulfillment
queue. Read previews never mutate business records.

All operations serialize on the same checkout advisory transaction lock and lock
the source/target rows. A request UUID plus payload fingerprint returns the prior
result on retry. Encrypted before-images and stock IDs, actor, reason, time and
old-unit disposition preserve history. Credentials are absent from ordinary
audit metadata and notices. Notices are per event/customer and contain only
“Hesab məlumatlarınız yeniləndi”.

Netflix corrections update the shared account password and only the selected
room's name/PIN; customer reads project the current mapped group/room rather
than stale saved credentials. A swap preserves the original delivery/legacy
assignment ID, purchase, paid date, duration and warranty. Targets must be
sellable, unreserved and cover the existing paid term. Generic ready accounts
require exact product/plan/signature compatibility. Unknown target expiration
is not treated as infinite: the owner must supply and explicitly attest its
verified date. Unknown source paid term blocks swaps. Returning old stock also
requires explicit access-security confirmation; review is the default.

Validation: scripts/test-assigned-stock.mjs (37 assertions, disposable database),
existing ready-stock management, Netflix sale, renewal/password and legacy tests;
scripts/test-assigned-stock-browser.mjs (12 Chrome/Firefox/WebKit viewports,
320/390/430/1440, including 320x568, same-ID retry after 503, selection, Escape,
focus, masking and bounds). Browser examples use synthetic data, not real swaps.
Live proof script only opens previews, reads current customer data using the
existing owner customer-view grant, masks credentials before screenshots and
asserts the source assignment and paid term are unchanged. No real swap is used
as a test.
