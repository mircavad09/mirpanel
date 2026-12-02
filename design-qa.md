# MirPanel email consent — design verification

## Latest revision: compact dialog

The user's subsequent compact-dialog instruction supersedes the large desktop target below. Latest rendered evidence is in `../../outputs/marketing-compact-20261202/sample-chromium-390.png`, `sample-chromium-1440.png` and `sample-chromium-390x400.png`. These were opened and visually inspected. The 460 px content-sized frame, 20 px phone inset, small unchanged bell-plus icon, yellow/gold/orange heading and action, brighter copy, lighter visible backdrop and subtle gold focus meet the new written requirements. The repeated brand and dialog-only unsubscribe note are removed. A 390 × 400 short-screen capture keeps X and action in view. Historical large-frame comparison below is no longer the acceptance target. No new raster art or second component is introduced.

See `docs/marketing-compact-20261202.md` for the expanded browser matrix and unchanged consent behavior.

Source: `C:/Users/user/AppData/Local/Temp/codex-clipboard-ee99b71f-a0f1-41ff-adcc-33a1a3658324.png` (1448 × 1086 pixels).

Rendered implementation: `../../outputs/marketing-consent-20261202/sample-chromium-1440.png` (1440 × 900 CSS/pixel viewport, device scale 1) and `sample-chromium-390.png` (390 × 900, scale 1). State: consent dialog open, fixture-only account, yellow action keyboard-focused. Combined comparison: `design-comparison.png` in the same output directory. Both source and implementation are displayed at 790 px width for full-view comparison, with the original viewport-height difference retained rather than falsely claiming identical captures.

## Findings and iteration history

- Earlier desktop capture used a 760 px frame, making the text and composition visibly smaller than the supplied design. Fixed: desktop frame up to 1040 px, 192 px emblem, 64 px heading, 34 px copy, 108 px action, and larger vertical rhythm. Recaptured and compared with source in the combined image.
- Earlier button emblem had a dark circle obscuring the dark plus. Fixed with a yellow circle fill on the yellow action, leaving the upper emblem yellow-on-dark. The SVG bell-plus is explicitly required by the user; no raster screenshot is used as UI.
- Production page inspection found hidden modal shells and an off-screen `aria-hidden` side menu incorrectly blocking the prompt. Fixed by checking ancestor visibility/opacity/hidden state and viewport intersection. Functional regression tests include those shells.

## Required fidelity surfaces

- Typography: white heavy heading, uppercase MIRPANEL, softer gray explanatory copy and note. Existing site font inherited; isolated screenshot uses Arial, so this is not a claim of identical source font metrics. Mobile heading intentionally wraps.
- Spacing/layout: centered desktop dialog, rounded thin yellow frame, centered emblem/brand, full-width yellow action, one top-right X. Mobile margins remain 14 px with scrollable dialog height; no clipped action at tested widths. The keyboard focus outline is intentional accessibility UI, not part of the un-focused reference.
- Colors: near-black panel, yellow/gold outline and action, subdued gray copy, dark blurred backdrop. Contrast remains readable.
- Assets: sharp vector bell-plus in both requested locations, vector X. Supplied screenshot is comparison evidence only; not embedded in production.
- Copy: requested heading, explanation, action and note preserved. No cancel text/button and no Push permission request.
- Interactions/accessibility: native modal dialog, title/description associations, 44 px close control, focus containment, Escape and prior-focus restoration. Chrome, Firefox and WebKit tests cover mobile and desktop.

No additional focused crop was needed: the single component, all copy and both icons are legible in the full captures and were separately viewed at native screenshot size. P3: source and inherited production font rendering may differ slightly; this does not change hierarchy or legibility.

## Remaining verification boundary

Visual/browser results with fixture consent responses do not prove an authenticated production preference write. Real customer consent was not changed to obtain screenshots. Authenticated live interaction remains separately limited by unavailable access to the user's browser session. No email was sent.

final result: passed
