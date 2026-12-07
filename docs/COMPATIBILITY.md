# Compatibility

How GWYT decides what is possible, what it refuses to pretend, and what happens when YouTube changes.

Knowledge base last checked: **2026-12-07**.

---

## 1. The platform reality

| Surface | Sees GIF comments | Posts GIF comments | Evidence |
| --- | --- | --- | --- |
| YouTube app on Android / iOS | ✅ | ✅ account-by-account rollout since Oct 2026 | YouTube announcement (Made On YouTube, 23 Sep 2026); 9to5Google, 14 Oct 2026 |
| `m.youtube.com` (mobile web) | ✅ | ❌ no picker | Desktop GIFs #93 |
| `youtube.com` (desktop web) | ✅ | ❌ rejected since 14 Oct 2026 | Desktop GIFs #93, #106 |
| TV clients | ✅ | text only (voice) | YouTube announcement |

The rejection is server-side. A plain HTTP script using a real session, valid one-shot comment parameters and valid cookies still receives `400 INVALID_ARGUMENT` the moment a GIF field is added; the same request without it posts normally. Client-hint spoofing (`Android` UA + `sec-ch-ua-mobile: ?1`) also failed, logging `identities: ["WEB:blocked","MWEB:blocked","WEB_MOBILE:blocked"]`.

GIF comments posted from a phone **do** render on desktop, which is why GWYT's delivered value is read-side.

Primary sources:

- <https://github.com/rayytor/desktop_gifs/issues/93> — "YouTube is blocking GIF comments from desktop (since 14 October 2026)"
- <https://github.com/rayytor/desktop_gifs/issues/106> — follow-up analysis of the desktop bundle
- <https://developers.google.com/youtube/v3/docs/comments> — `snippet.imageUrl` is **output only**

---

## 2. Verdict engine

`src/content/compatibility.js` is pure: facts in, verdict + checklist out. No DOM access, no storage, no network.

**Inputs**

```js
{
  settings,  // { enabled, ... }
  page,      // { pageType, videoId, shorts, phase, commentsPresent, commentsDisabled, gifCount }
  dom,       // { nativeGifAffordance, composerPresent }
  pageInfo,  // { clientName, clientVersion, loggedIn, region, experimentFlags }
  proof,     // { at, clientVersion } | null
  now
}
```

**Decision order** (first match wins):

| # | Condition | Verdict | Reason |
| --- | --- | --- | --- |
| 1 | `settings.enabled === false` | `disabled` | `disabled` |
| 2 | Not a video/Short page | `unknown` | `not-youtube` |
| 3 | Comments turned off | `unavailable` | `comments-disabled` |
| 4 | A native GIF control exists in the composer | `available` | `native-affordance` |
| 5 | Native control seen before, same client version, < 30 days | `probable` | `runtime-proof` |
| 6 | Client is known-gated (`WEB`, `MWEB`, `WEB_MOBILE`, `WEB_KIDS`) | `unavailable` | `client-gated` |
| 7 | Signed out | `unknown` | `signed-out` |
| 8 | Anything else | `unknown` | `unknown-interface` |

Only condition 4 can produce `available`, and it is impossible to reach without a control that is really in the DOM. There is no code path that adds one to reach it.

**Checklist** surfaced in the popup — `enabled`, `page`, `comments`, `account`, `interface`, `control`, `region`, `viewing` — each with `ok | warn | fail | unknown` and a sentence of evidence.

---

## 3. Signals, and what they can prove

| Signal | Source | Strength | Notes |
| --- | --- | --- | --- |
| Native GIF control | DOM scan of each `ytd-commentbox` | **Authoritative positive** | `#gif-button`, `button[aria-label*="GIF"]`, `[role=button]`, `[title*="GIF"]` |
| Client name + version | `ytcfg` via MAIN-world bridge | **Authoritative negative** for the four gated clients | Read-only; no writes to the page |
| Experiment flag **names** containing `gif`/`tenor` | `ytcfg.EXPERIMENT_FLAGS` keys | Weak hint, never decisive | Flags can be present without the UI, or absent while it ships |
| Comments present / disabled | DOM | Context | Drives `comments-disabled` |
| Sign-in boolean | `ytcfg.LOGGED_IN` | Context | Account-level access cannot be read |
| Region (`GL`) | `ytcfg.GL` | Context only | YouTube publishes no region allowlist |

If the bridge has not answered yet, client fields are `null` — that produces `unknown`, never a guess.

---

## 4. Why there is no User-Agent switch

The brief's "Android compatibility mode" is the part most implementations get wrong, so here is the reasoning GWYT is built on.

1. **A User-Agent does not change which interface YouTube renders for a signed-in desktop session.** The Android *app* is not the Android *web page*; `m.youtube.com` has no GIF picker either.
2. **The block is server-side and client-class based.** Spoofing to mobile web hits an interface that also cannot post GIFs, and was explicitly logged as blocked.
3. **It would break normal browsing.** Rewriting identity mid-session makes YouTube serve a different HTML/JS bundle and feature-flag set from the one already running — the exact opposite of "preserve the normal desktop experience".
4. **It has no documented, permitted mechanism behind it.** Switching UA to obtain an app-only feature is guesswork, and GWYT does not forge tokens, replay requests or bypass account restrictions.

So GWYT performs **no identity modification at all**. "Compatibility mode" here means a scoped interface layer:

- It activates only while the comment section is `open` or `focused`.
- It probes capability read-only and renders tools only around a real interface.
- It tears everything down when comments close, the video changes, or you disable the extension.
- Nothing about the browser identity or account is persisted or changed, ever.

---

## 5. Comment detection contract

`src/content/comment-detector.js` exposes `start()`, `stop()`, `refresh()`, `getContainer()`, `getState()`.

**States**

| Phase | Meaning | GWYT behaviour |
| --- | --- | --- |
| `absent` | No comment container in the DOM | idle; overlay hidden |
| `present` | Container exists, off-screen | overlay hidden, work paused visually |
| `open` | Container intersecting the viewport (+200 px margin) | tools visible |
| `focused` | A composer inside the container has focus | tools visible, notice evaluated |

**Triggers**

- `MutationObserver` on `documentElement` (`childList`, `subtree`, no attributes) → debounced refresh (160 ms) + debounced comment rescan (260 ms) when comment content changed.
- `IntersectionObserver` on the container, `rootMargin: 200px 0px` → `present` ↔ `open`.
- `focusin` / `focusout` (capture) → `focused`.
- `yt-navigate-start`, `yt-navigate-finish`, `yt-page-data-updated`, `yt-player-updated`, `popstate` → re-read URL and container.
- GWYT's own nodes are excluded from mutation handling, so opening a notice cannot feed back into detection.

**Composer detection (live-verified 2026-12-07)**

YouTube renders the expanded `ytd-commentbox` only after the user opens the composer. On page load the only composer marker is the collapsed `ytd-comment-simplebox-renderer` with `#simplebox-placeholder`, so both are treated as "a composer is present". The informational notice is still attached only inside the expanded box, because that is the only place it can survive and be useful.

**Resilience**

- Every selector is a fallback chain (`ytd-comments#comments` → `ytd-comments` → panel-scoped → `#comments`).
- A replaced container rebinds observers automatically.
- Any exception is caught, logged to the in-memory diagnostics and downgrades the verdict to `error` — YouTube is never left in a modified state.
- No timers except debounce timeouts; nothing runs when the phase is `absent`.

---

## 6. GIF attachment detection

`src/content/gif-detector.js` classifies only what YouTube already rendered, and reports confidence:

| Match | Confidence |
| --- | --- |
| `img`/`video`/`source`/`yt-core-image`/`yt-img-shadow` whose URL matches `media.tenor.com`, `giphy.com` or `.gif` | `high` |
| A background-image URL with the same patterns (how `yt-core-image` often exposes it) | `high` |
| A muted or looping `<video>` inside comment content | `medium` (probable animation) |
| Inline emoji images (`/s/gaming/emoji/`, live-verified) | ignored as noise, and they do not consume the scan budget |
| Any other image | **ignored, not guessed** |

Excluded: author avatars (`#author-thumbnail`, `yt-img-shadow#author-thumbnail`, `#avatar`), any node inside a comment box, community-post dialogs, live chat. Nested thread elements are deduplicated so a GIF is counted once.

Known false negatives: a signed `googleusercontent`/`googlevideo` URL with no `.gif` extension and no detectable animation attributes. The count is therefore a floor.

The scan is bounded by `LIMITS.maxScanNodes = 400` elements per pass, so a thread with thousands of comments cannot stall the page.

---

## 7. When YouTube ships web GIF comments

Nothing needs to change for basic support:

1. A GIF control appears in a composer → `nativeGifAffordance: true` → verdict becomes `available`.
2. The composer notice is removed (it is only shown when there is no native control).
3. `Alt+G` opens the native picker when a composer has focus.
4. GWYT writes the proof record, so later pages show `probable` until a control is seen again.

GWYT never intercepts the submit path, so a future official flow keeps working even if GWYT is wrong about a detail.

If YouTube's rollout changes the *client gating* (for example desktop becomes capable without a visible control), update the knowledge base.

---

## 8. Maintaining the knowledge base

In `src/shared/config.js`:

```js
GWYT.KNOWLEDGE_UPDATED = '2026-12-07';

GWYT.CLIENT_KNOWLEDGE = [
  { match: /^WEB$/, label: 'Desktop web', posting: 'no', since: '2026-10-14' },
  …
];
```

Rules:

- Set `posting: 'no'` **only** with public evidence, and record the `since` date.
- Use `'yes'` only for a client observed posting; use `'unknown'` when unsure. `unknown` is a valid, safe answer.
- `match` is tested against the string YouTube reports in `INNERTUBE_CLIENT_NAME`.
- Add or adjust a test in `test/compatibility.test.mjs`, then run `npm run check`.

---

## 9. Troubleshooting

| Symptom | Likely cause | Check |
| --- | --- | --- |
| Verdict `unknown`, "No GIF control" | Desktop web today | Expected. Not a bug. |
| Verdict `unknown`, interface "Unknown client" | Bridge has not reported yet, or a new client string | Diagnostics → `bridge:` / `client:` |
| Verdict `unknown`, `signed-out` | Not signed in | Sign in and reopen the popup |
| Verdict `unavailable`, comments off | Video has comments disabled | Open another video |
| No pill | Comments not on screen / extension off | Scroll to comments, check the switch |

---

## 10. Live verification (2026-12-07)

Run against two real watch pages in Chromium, signed out, client `WEB 2.20261203.03.00`, region US.

| Check | Result |
| --- | --- |
| `ytd-comments#comments` | found (1) |
| Thread selectors | 20–40 matches, deduped to exactly one entry per thread |
| `#content-text` / `#author-thumbnail` | present in every thread |
| Real content scripts booted on the live page | pill visible, text `No GIFs` |
| Verdict | `unavailable` / `client-gated` |
| GIF detector over 40 threads, 26 inline emoji | 0 GIFs, 0 false positives |
| Collapsed composer | detected via `ytd-comment-simplebox-renderer` (fix) |
| Expanded composer | not reachable signed out |
| Real GIF comment | none present in the sampled threads |

The captured markup is saved, scrubbed, in `test/fixtures/live-comments.html` and asserted by `test/live-fixture.test.mjs`.
| `error` verdict | Detection exception | Diagnostics lists the scope and message; YouTube is unaffected |
