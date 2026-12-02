# Email marketing preferences

- Account-only GET/POST `/api/community/marketing/preferences`; the session, not input IDs, determines the user. POST retains the existing same-origin requirement.
- Activation rereads the account's verified email inside a transaction. Stores user ID, keyed email hash, enabled state, copy version, exact consent copy, UTC timestamp and `welcome` / `profile` source. Audit transitions are immutable separate rows. Concurrent requests serialize on user and recipient locks.
- Records use the existing durable `mirpanel_community.verification` store (`marketing-consent`, `marketing-audit`, `marketing-suppression`). Email link unsubscribe and profile opt-out use the same suppression key as campaign sending. Eligibility is exported as `marketingEligibility`; registration is never consent. An email change invalidates an old email-bound opt-in.
- Profile resubscription explicitly requests consent; it can clear a recipient opt-out, not a provider bounce/suppression. Existing campaigns are never enqueued by preference changes.
- Welcome is gated on authenticated, verified account status and no existing consent/opt-out. Session-storage dismissal is per account and browser tab visit, surviving refresh and internal navigation. A new browser-tab session can prompt again. Other dialogs and pending email verification take priority.
- No Push permission or mail submission is called by the component. Native dialog provides an inert backdrop, keyboard focus containment, Escape and focus restoration.

## Verification

`scripts/test-marketing-preferences.mjs` uses a separate local PostgreSQL database and fixture-only accounts, never the production mail transport. Database cases cover unknown/unverified accounts, six concurrent activations, account separation, opt-out/resubscribe, email-link unsubscribe, repeat unsubscribe, provider suppression, changed email, invalid copy version and ignored foreign input ID.

The browser suite uses actual Chrome, Firefox and WebKit at 320/390/430/1440 px, testing layout, keyboard focus, X/refresh/navigation, new visit, delayed saves, failed saves/retry, duplicate activation, a second device, profile unsubscribe, unverified confirmation handoff, guests, Escape and pending signup confirmation. Screenshots are explicitly fixture data, not customer records.

Live verification must distinguish asset/deployment proof and read-only authenticated status from isolated state-changing tests. Do not opt a real account in or out solely to produce a test result. No campaign mail is sent in this task.

Production DOM testing identified hidden modal shells and an offscreen `aria-hidden` menu; neither should block the welcome prompt. Only a genuinely visible modal takes priority. Transient preference-read failures have at most three delayed retries (1/3/7 seconds); a failed read never grants consent. Opted-out accounts cannot resubscribe from a stale welcome dialog: only an explicit profile action may clear a recipient unsubscribe.
