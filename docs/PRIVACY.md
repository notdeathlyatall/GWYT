# GWYT privacy statement

GWYT is built so that "does this extension see my account?" has a boring answer: it sees a comment section and public page configuration, and nothing else.

## The short version

- **No network requests.** The extension contains no `fetch`, no `XMLHttpRequest`, no `WebSocket`, no `sendBeacon`, no remote scripts. `npm run build` fails if any of these appear in `src/`.
- **No telemetry, no analytics, no crash reporting, no "anonymous usage data".**
- **No account data.** No cookies, passwords, session tokens, OAuth tokens, visitor data, `localStorage`, or YouTube request bodies are read or stored.
- **No third-party services.** GIFs are whatever YouTube already rendered; GWYT never calls Tenor, Giphy or anyone else.

## Permissions, and nothing more

| Declared | Purpose | Not used for |
| --- | --- | --- |
| `storage` | Persist three booleans and one interface-evidence record locally | Syncing anything anywhere |
| `https://www.youtube.com/*` | Run the comment detector and read the page's public client config | Any other site, any subframe, any request |

The build script enforces this allow-list and rejects extra permissions or host patterns.

## What is read from the page

Only on `https://www.youtube.com/*`:

1. **Comment DOM** — comment threads, comment boxes, and images/videos inside comment text, to count and filter GIF comments.
2. **Public page configuration** through a read-only MAIN-world bridge:
   - `INNERTUBE_CLIENT_NAME` / `INNERTUBE_CLIENT_VERSION` (e.g. `WEB`, `2.2026…`) — to tell desktop web apart from any other client.
   - `LOGGED_IN` (a boolean) — to explain "signed out" honestly.
   - `GL` / `HL` — the page's region and language codes, shown so you can see what GWYT sees. GWYT has no region allowlist and does not use them to gate anything.
   - **Names only** of experiment flags matching `gif` or `tenor`.

The bridge does not write to the page. It posts a small object to the isolated content script, which validates the message origin and message shape before using it.

## What is stored

In `chrome.storage.local` (device-local, not synced):

| Key | Contents |
| --- | --- |
| `gwyt:settings` | `{ enabled, showFloatingTools, showComposerNotice }` — booleans |
| `gwyt:proof` | `{ at: <timestamp>, clientVersion: <string> }` — "a native GIF control was seen on this YouTube client version" |

The proof record exists only so the popup can say "likely" instead of "unknown" when the composer is closed. It contains no identifiers beyond a public YouTube client version string, and is invalidated after 30 days or on any client version change.

To erase: remove the extension, or run `chrome.storage.local.clear()` from the extension's service worker console.

## Error log

`shared/errors.js` keeps at most 20 entries **in memory for the current page session**. They are shown in the popup's Diagnostics panel with a copy button so you can paste them into a bug report yourself.

They are never persisted, never transmitted, and are discarded when the tab or extension context goes away.

## What GWYT explicitly does not do

- It does not read, modify or replay authentication, context, attestation or comment-submission requests.
- It does not hook `fetch` or `XMLHttpRequest`.
- It does not automate comments, reactions or subscriptions, and never posts anything on your behalf.
- It does not bypass account restrictions, age gates, region limits or moderation.
- It does not touch YouTube functionality outside the comment section; with GWYT disabled, no observers, listeners or nodes remain.

## Data sharing

None. There is no server component, so there is nothing to share data with.

## Changes

Any future feature that would need network access would break the promises above and is out of scope for this project. If that ever changes, this document changes first.
