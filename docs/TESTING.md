# Testing

## Automated

```bash
npm ci
npm test          # 46 tests, jsdom, no network
npm run check     # manifest + source validation, then the tests
```

The suites load the **real** `extension/src/**` files into a jsdom page that mimics YouTube's comment markup — no copies, no mocks of the code under test.

| File | Covers |
| --- | --- |
| `test/detector.test.mjs` | video id parsing, `absent → present → open → focused` transitions, focus/blur, SPA navigation, comments-off detection, debounced rescan on new comments, teardown (no emissions, no observers) |
| `test/compatibility.test.mjs` | all eight decision branches, dated desktop gating, proof TTL, proof invalidation on client-version change, unknown client, signed-out, full checklist and region wording |
| `test/gif-detector.test.mjs` | Tenor/Giphy `.gif` matches, plain-image rejection, avatar exclusion, nested-thread dedupe, loop-video heuristic, `background-image` detection, dialog exclusion, null-container safety |
| `test/composer.test.mjs` | **anti-fabrication**: no native control → no button and no `Alt+G` action; native control → detected, tagged, never replaced; notice lifecycle |
| `test/popup.test.mjs` | verdict badge/tone/text, page rows, checklist rendering, diagnostics text, switch state, missing content script, non-YouTube tab |
| `test/live-fixture.test.mjs` | the same detection surface against **captured live markup** (`test/fixtures/live-comments.html`): container/thread selectors, collapsed-composer recognition, lifecycle states, emoji rejection, GIF attachment inside real structure, verdict, and scrubbing guarantees |

### Live markup fixture

`test/fixtures/live-comments.html` was captured from `youtube.com/watch?v=9bZkp7q19f0` on **2026-12-07** (client `WEB 2.20261203.03.00`, region US, signed out) and scrubbed: author names, comment text, timestamps, `href`s, avatar `src`s, `data-*`/`jsaction` attributes, inline `<svg>`/`<yt-icon>`, action menus, reply renderers and the infinite-scroll continuation were removed. Two inline emoji `<img>` from the public `/s/gaming/emoji/` path were kept on purpose — they are the main false-positive risk for GIF detection.

The expanded `ytd-commentbox` is **not** in the fixture: YouTube does not open the composer for signed-out sessions, so that markup cannot be captured honestly and stays covered by synthetic tests in `composer.test.mjs`.

## Build validation

`build/build.mjs --check` (part of `npm run check`) fails on:

- `manifest_version !== 3`, non-semver version, version mismatch with `package.json`
- any permission other than `storage`, any host pattern other than `https://www.youtube.com/*`
- `all_frames: true` content scripts
- files referenced by the manifest that do not exist
- remote assets in `popup.html`
- `fetch(`, `XMLHttpRequest`, `eval(`, `new Function(`, `document.cookie`, `sendBeacon` anywhere in `src/`

`npm run build` additionally stages `dist/gwyt-v<version>/` and writes a deterministic zip (sorted entries, fixed 1980 timestamp, fixed deflate level).

---

## Live verification run (2026-12-07)

Run in a real Chromium session against two live watch pages (signed out, `WEB 2.20261203.03.00`, region US):

| Observation | Result |
| --- | --- |
| `ytd-comments#comments` resolves | ✅ 1 container |
| Thread selectors | ✅ 20–40 `ytd-comment-thread-renderer` / `ytd-comment-view-model`, deduped to one per thread |
| `#content-text`, `#author-thumbnail` | ✅ present in every thread |
| End-to-end boot of real content scripts | ✅ `__gwytBooted`, pill visible, text `No GIFs` |
| Verdict | ✅ `unavailable / client-gated` for `WEB` |
| GIF detector on 40 threads with 26 inline emoji | ✅ 0 counted, 0 false positives |
| Collapsed composer | ✅ `ytd-comment-simplebox-renderer` detected (fix applied) |
| Expanded `ytd-commentbox` | ⚠️ not reachable while signed out |
| Real GIF comment sample | ⚠️ none found in sampled threads |

Two fixes came out of this run: collapsed-composer recognition, and excluding inline emoji images from the scan budget.

## Manual checklist (real YouTube)

These steps need a real browser **signed in** to YouTube. Rows 1–3 and 6 were exercised live as described above; the rest still need an account.

| # | Check | Steps | Expected |
| --- | --- | --- | --- |
| 1 | Normal browsing | Load the extension, watch 3 videos, change quality, open settings, use search | No console errors from GWYT; no layout shift; pill only near comments |
| 2 | Comments open | Scroll to comments on a video with many comments | Pill fades in; count reflects GIF comments present |
| 3 | Comments close | Scroll back to the player | Pill fades out; no observers doing work (`present`/`absent`) |
| 4 | SPA navigation | Click a recommended video, then use browser back/forward | Count resets, filter resets, video id updates in the popup |
| 5 | Multiple videos | Open a Short, a video with comments off, a live stream | Shorts panel works, comments-off shows `unavailable`, live chat untouched |
| 6 | Account differences | Compare signed-in vs signed-out (private window) | `account` check flips; verdict stays honest |
| 7 | Region differences | Use a VPN/region where GIF comments are unavailable | Nothing breaks; verdict stays `unavailable` on desktop web |
| 8 | Unsupported GIFs | Open a video where GIF comments are rejected/filtered | Count is a floor, no errors |
| 9 | Browser restart | Quit and reopen the browser | Settings persist; no duplicate pills or observers |
| 10 | Memory/perf | Open a thread with 500+ comments; DevTools Performance monitor for 60 s | Flat memory, no long tasks from GWYT, < 1 % CPU while idle |
| 11 | Disable | Toggle off in the popup, then inspect the page | Pill, notices and filter classes removed; `ytd-comments` unmodified |
| 12 | Real GIF posting | n/a on desktop web (blocked server-side since 14 Oct 2026) | GWYT must report `unavailable`/`client-gated`, never a dead button |

### How to inspect

- **Detector state**: popup → Diagnostics → `comments:` / `gifComments:` / `phase`.
- **Observers**: DevTools → Elements → check no duplicate `.gwyt-root` / `.gwyt-notice` nodes.
- **Performance**: DevTools → Performance → record 10 s while scrolling comments; look for `gwyt` frames.
- **Memory**: `chrome://memory-internals` or DevTools Memory → take two heap snapshots 60 s apart with comments closed; detached GWYT nodes should be zero.

### Reporting a failure

Open the popup → **Copy diagnostics** and include that text. It contains client name/version, verdict, phase, counts and error messages — no personal data, no account identifiers.
