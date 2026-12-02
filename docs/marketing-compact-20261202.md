# Compact email consent dialog

This revision intentionally supersedes the earlier large reference-scale presentation. It modifies the existing dialog, not the consent backend or a second prompt.

- Maximum width 460 px; viewport width minus 40 px on phones. Content-driven height, limited to viewport height minus 40 px, with internal overflow protection.
- 56 px emblem, 28 px heading, clear medium-weight 16 px copy, 48 px minimum action. Short-screen adjustments retain reachable close and action controls.
- Light-yellow/gold/orange heading and button gradients, subtle static glow, 2 px gold keyboard focus, 28% dark backdrop and 1 px blur.
- Removed the repeated MIRPANEL label and unsubscribe note only from this dialog. Profile preference and email unsubscribe behavior remain intact. Bell-plus SVG geometry is unchanged.
- Consent copy/version, session identity, verified-email requirement, dismissal storage, opt-out exclusions, server transaction/idempotency and audit are unchanged. No campaign or mail send is triggered.

Tests use isolated PostgreSQL fixture accounts and the existing 14 server scenarios plus 9 unsubscribe/mail checks. Browser matrix: Chrome, Firefox and WebKit at 320/390/430/1440 × 900, plus 320 × 480, 390 × 400, 430 × 320 and 1440 × 400. Checks assert a 20 px viewport inset, width no more than 480 px, contained height, lighter backdrop, missing removed labels, X/Escape/focus, save failure/retry, repeated clicks, second device, opt-out and guest/unverified guards.

Outputs: `../../outputs/marketing-compact-20261202/`. Live-domain screenshots explicitly use intercepted fixture account/consent responses; actual live preference writes are blocked. No real customer consent is changed and no email is sent.
