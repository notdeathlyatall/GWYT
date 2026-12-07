# GWYT — GIF Web YouTube

A Chromium extension (Manifest V3) that treats YouTube GIF comments as a **compatibility problem**, not a button-injection problem.

GWYT watches the comment section, works out whether the interface you are actually on can submit a GIF comment, explains the answer in the popup, and never invents a control that cannot submit.

```
YouTube normal ──▶ comments closed ──▶ GWYT idle, page untouched
                                   └─▶ comments open ──▶ capability check ──▶ tools (only if real)
```

---

## Status: read this first

YouTube's GIF comments are a **mobile-app feature**. The desktop website has no GIF picker, and since **14 October 2026** YouTube rejects GIF attachments sent from desktop and mobile-web clients with `400 INVALID_ARGUMENT` — with or without text, for comments and replies, with real and made-up GIF ids. Only the native phone app still posts GIF comments.

That means:

| Capability | Desktop web today | GWYT's answer |
| --- | --- | --- |
| **See** GIF comments posted from a phone | ✅ works natively | Counts them, jumps between them, filters the thread to GIF comments |
| **Post** a GIF comment from youtube.com | ❌ rejected by YouTube | Not implemented, and **not faked** — GWYT reports why |
| Detection of the comment section / SPA navigation | — | Implemented and tested |
| Interface capability verdict | — | Implemented, with a visible checklist |

GWYT deliberately does **not** ship the usual workaround (hooking `fetch` to inject a `tenorId` into `create_comment`). That approach stopped working in October 2026 and it manipulates a private API request, which this project rules out.

Evidence: [Desktop GIFs issue #93](https://github.com/rayytor/desktop_gifs/issues/93) (the open-source predecessor whose GIF submission was blocked), and YouTube Data API's [`snippet.imageUrl`](https://developers.google.com/youtube/v3/docs/comments) (read-only, output only).

**If / when YouTube exposes a GIF control on the web, GWYT switches to "available" on its own** — the verdict is driven by the presence of a real control in the composer, not by a hardcoded "no".

---

## Features

- **Comment-section detection** — one `MutationObserver` plus one `IntersectionObserver`. No polling, no intervals, no `requestAnimationFrame` loop.
- **Lifecycle states** — `absent → present → open → focused`, so "comments closed" is a real state that tears the tools down.
- **SPA aware** — `yt-navigate-start/finish`, `yt-page-data-updated`, `yt-player-updated` and `popstate`; a new video resets filters and rescans.
- **Capability manager** — combines the live DOM, the page's public client config (read-only bridge), a dated client knowledge base and previously observed interface evidence.
- **GIF comment tools** — a small floating pill shows how many GIF comments are on the page, jumps to the next one, and can filter the thread to GIF comments only.
- **Popup** — dark UI, purple accents, enable switch, verdict, per-check explanation, page status, diagnostics and a copy button.
- **Honest composer behaviour** — with no native GIF control GWYT shows a one-line, dismissible notice and nothing else. With a native control it adds `Alt+G` and gets out of the way.
- **No network. No telemetry. No remote code.** Only permission requested: `storage`. Only host: `https://www.youtube.com/*`.

---

## Install

Unpacked (developer) install, ~30 seconds:

1. Open `chrome://extensions` (Edge: `edge://extensions`, Brave: `brave://extensions`).
2. Turn on **Developer mode**.
3. **Load unpacked** → select the `extension/` folder (or `dist/gwyt-v1.0.0/` after a build).
4. Open any YouTube video and scroll to the comments.

Full details, updating, Firefox notes and troubleshooting: [docs/INSTALL.md](docs/INSTALL.md).

---

## Architecture

```
extension/
├── manifest.json                  MV3: storage only, youtube.com only, two content scripts
├── icons/                         generated deterministically (build/make-icons.mjs)
└── src/
    ├── background/
    │   └── service-worker.js      stateless install/upgrade + ping. No alarms, no timers
    ├── shared/
    │   ├── config.js              version, selectors, verdicts, reasons, client knowledge base
    │   ├── util.js                debounce/throttle, selector fallbacks, DOM helpers
    │   ├── settings.js            chrome.storage.local, sanitised schema, live subscription
    │   └── errors.js              in-memory ring buffer for diagnostics (never persisted, never sent)
    ├── content/
    │   ├── page-bridge.js         MAIN world, read-only: client name/version, sign-in, region, flag names
    │   ├── comment-detector.js    lifecycle state machine (observers only)
    │   ├── compatibility.js       pure verdict engine (page facts in → verdict + checklist out)
    │   ├── gif-detector.js        classifies GIF attachments YouTube already rendered
    │   ├── gif-composer.js        native-control discovery, Alt+G, notice. Never fabricates a submit path
    │   ├── overlay.js             floating pill (DOM APIs only, Trusted-Types safe)
    │   ├── styles.css             namespaced; nothing YouTube owns is restyled
    │   └── main.js                orchestration, popup messaging, teardown
    └── popup/
        ├── popup.html             semantic markup, no inline script
        ├── popup.css              dark surface, purple accents, reduced-motion aware
        └── popup.js               reads the active tab once, then renders pushed updates
```

Data flow when comments open:

```
page-bridge (MAIN, read-only ytcfg)
        │  postMessage (validated)
        ▼
comment-detector ──▶ main.js ──▶ compatibility.js ──▶ popup
        ▲                │
        │                ├──▶ gif-detector  (count / filter / jump)
   MutationObserver      ├──▶ gif-composer  (native control or notice)
   IntersectionObserver  └──▶ overlay       (pill)
```

`compatibility.js` is pure, which is why the popup can explain every verdict and why the rules are unit-tested without a browser.

---

## Compatibility verdicts

| Verdict | Meaning |
| --- | --- |
| `available` | A GIF control exists in the composer **right now**. Only reachable from the live DOM. |
| `probable` | A GIF control was seen on this exact client version in the last 30 days, but no composer is open. |
| `unavailable` | Known-gated client (desktop/mobile web), or comments are off. |
| `unknown` | No evidence either way (unknown client, no control yet, signed out). |
| `disabled` | You turned GWYT off. Nothing is running. |
| `error` | Detection failed; normal YouTube is unaffected. |

The popup never upgrades an `unknown` to an `available`, and the extension never adds a button to reach `available`.

Details, evidence and the rules: [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md).

---

## Privacy

- No network requests of any kind, no telemetry, no analytics, no remote code, no third parties.
- Reads only the page you have open: comment DOM, and the page's public client config (client name/version, sign-in flag, region, experiment **names**).
- Never reads cookies, passwords, session tokens, `localStorage`, or request bodies.
- Stores three booleans plus one interface-evidence record in `chrome.storage.local`. Clear it by removing the extension or `chrome.storage.local.clear()`.
- Error log lives in memory for the session only and appears in the popup.

Full statement: [docs/PRIVACY.md](docs/PRIVACY.md).

---

## Build (reproducible)

Requirements: Node.js 22.22.2+ or 24.15+ (only because the test runner uses jsdom 31; the shipped extension itself has no runtime dependencies). No network access needed.

```bash
npm ci                 # dev dependency: jsdom (tests only; the shipped extension has zero deps)
npm run icons          # regenerate extension/icons/*.png deterministically
npm run check          # manifest + source validation + full test suite
npm run build          # validate, stage dist/gwyt-v<version>/, write dist/gwyt-v<version>.zip
```

`build/build.mjs` fails the build on: wrong manifest version, unexpected permission or host pattern, missing manifest-referenced files, remote assets in the popup, `fetch`, `XMLHttpRequest`, `eval`, `new Function`, `document.cookie`, `sendBeacon`, or all-frames content scripts.

The zip is byte-for-byte reproducible: entries are sorted, timestamped `1980-01-01 00:00`, and deflated at a fixed level. The build prints a content hash:

```
packaged 21 files
  dist/gwyt-v1.0.0.zip (33.9 KiB)
  content sha256 1f57bfa1…
```

Load `dist/gwyt-v1.0.0/` (or `extension/`) in the browser; nothing is minified, bundled or transpiled, so the shipped code is the source you read.

### Releases

`.github/workflows/release.yml` runs on every push to `main`: it validates, tests, builds the zip, and publishes a GitHub Release tagged `v<manifest version>` the first time that version appears. Bumping `version` in `extension/manifest.json` and `package.json` is all a release needs; the job is idempotent because it skips publishing once the tag exists.

The published `gwyt-v1.0.0.zip` was verified byte-identical to the local deterministic build (`sha256 e4d91b4a…`).

---

## Test

```bash
npm test
```

46 tests across six areas, running the **real** extension sources inside jsdom:

- `test/detector.test.mjs` — absent/present/open/focused transitions, focus handling, SPA navigation, comments-off, debounced comment rescans, clean teardown.
- `test/compatibility.test.mjs` — every verdict branch, dated desktop gating, proof staleness and client-version invalidation, unknown clients, signed-out state, checklist contents.
- `test/gif-detector.test.mjs` — Tenor/Giphy/`.gif` matches, avatar and dialog exclusions, loop-video heuristics, background-image attachments, nested-thread dedupe.
- `test/composer.test.mjs` — the anti-fabrication rule: no native control → no submit path, and `Alt+G` does nothing.
- `test/popup.test.mjs` — verdict/row/check rendering, switch state, missing content script, non-YouTube tab.
- `test/live-fixture.test.mjs` — the same assertions against **captured live markup** in `test/fixtures/live-comments.html` (selectors, lifecycle, emoji rejection, verdict).

---

## Verification status

Being explicit, because it matters for a project about honest compatibility:

**Verified against live youtube.com (2026-12-07, Chromium, signed out)**

Two real watch pages were driven end to end (`dQw4w9WgXcQ`, `9bZkp7q19f0`), client `WEB 2.20261203.03.00`, region US:

- Container selector resolves to `ytd-comments#comments`; the thread selector chain finds 20–40 `ytd-comment-thread-renderer` / `ytd-comment-view-model` nodes and dedupes to one entry per thread.
- `#content-text` and `#author-thumbnail` are where the code expects them; the collapsed composer is `ytd-comment-simplebox-renderer` (see the fix below).
- Booted the real content scripts on the live page: pill mounted and visible (`No GIFs`), verdict computed as `unavailable / client-gated`.
- Ran the GIF detector over 40 live threads containing 26 inline emoji images: **0 GIFs counted, 0 false positives**.
- Saved the scrubbed markup as `test/fixtures/live-comments.html`; `test/live-fixture.test.mjs` asserts against it.

Two real mismatches were found and fixed from this run:

1. **Collapsed composer was invisible to GWYT.** YouTube only creates `ytd-commentbox` after the user opens the composer, so on page load `composerPresent` was `false`. GWYT now recognises `ytd-comment-simplebox-renderer` / `#simplebox-placeholder` as the composer, while still attaching notices only to the expanded box.
2. **Emoji images could starve the GIF scan.** Comment text is full of inline emoji `<img>` from `/s/gaming/emoji/`. They are now classified as noise and no longer consume the scan budget, so an emoji-heavy comment cannot hide a real attachment.

**Verified in the repo**
- `npm run check` passes (manifest + source validation, 46 tests).
- `npm run build` produces the deterministic 21-file zip listed above.
- Icons render as intended (inspected at 128 px).

**Still not verified**
- **Actual GIF posting.** Not implemented, and rejected by YouTube from desktop web since 14 October 2026.
- **A real positive GIF-comment sample.** None of the sampled live threads contained one; positive counting is covered by attaching a plausible Tenor image inside the captured real markup, plus synthetic tests.
- **Expanded-composer notice on live markup.** YouTube does not open the composer for signed-out sessions, so that placement is covered only by synthetic markup.
- **Memory/perf profile** on a heavy thread (design targets it: two observers, debounced scans, 400-node budget).
- **Popup pixel rendering** in a real browser (DOM assertions only).

The manual checklist to close those gaps is in [docs/TESTING.md](docs/TESTING.md#manual-checklist-real-youtube).

---

## Limitations

- Selectors are heuristic chains; YouTube renames elements regularly. The detector fails safe (reports `unknown`, changes nothing).
- GIF detection only counts attachments YouTube actually renders in the DOM. A signed, extension-less image URL may be a GIF that GWYT cannot classify — the count is a floor, never an invention.
- The "GIFs only" filter hides threads visually; turning it off restores them. YouTube's virtualised list can re-render while filtered.
- Firefox: the architecture is modular and the DOM modules are portable, but `world: "MAIN"` content scripts and the `chrome.*` surface differ. Firefox support is a later port, not claimed now.

---

## License

GPL-3.0-or-later. See [LICENSE](LICENSE).

GWYT is an independent compatibility helper. It is not affiliated with, endorsed by, or supported by YouTube or Google. It does not claim to make an account immune to enforcement, and it follows YouTube's platform rules: no automated posting, no rate abuse, no restriction bypass.
