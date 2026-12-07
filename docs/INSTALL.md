# Installing GWYT

GWYT is a Manifest V3 extension for Chromium browsers. It is distributed as source: load it unpacked, or build the zip and load the built folder.

Supported: **Chrome 111+**, **Microsoft Edge 111+**, **Brave** (Chromium 111+), and other Chromium-based browsers that support `world: "MAIN"` content scripts.

---

## 1. Get the files

Either use the source folder:

```
extension/
```

or build the distributable (recommended, it is validated first):

```bash
npm ci
npm run build
# → dist/gwyt-v1.0.0/  and  dist/gwyt-v1.0.0.zip
```

Unzip the zip if you downloaded it; the folder must contain `manifest.json` at its root.

## 2. Load unpacked

### Chrome
1. Open `chrome://extensions`.
2. Toggle **Developer mode** (top right).
3. Click **Load unpacked**.
4. Select the `extension/` folder or `dist/gwyt-v1.0.0/`.
5. Pin GWYT to the toolbar (puzzle-piece icon → pin).

### Microsoft Edge
1. Open `edge://extensions`.
2. Turn on **Developer mode** (left sidebar).
3. **Load unpacked** → select the folder.

### Brave
1. Open `brave://extensions`.
2. Enable **Developer mode**.
3. **Load unpacked** → select the folder.

## 3. Check the permission prompt

GWYT requests exactly:

| Permission | Why |
| --- | --- |
| `storage` | Save the enable switch and two display preferences. |
| Host access to `https://www.youtube.com/*` | Run the comment detector on YouTube pages only. |

No `tabs`, no `cookies`, no `webRequest`, no `<all_urls>`, no remote code. If your browser shows anything else, you are loading a different build.

## 4. Confirm it is running

1. Open a video: `https://www.youtube.com/watch?v=…`
2. Scroll to the comments.
3. A small dark pill appears bottom-right: `G · No GIFs` with **GIFs only** and a hide button.
4. Open the popup: you should see a verdict, a per-check list, and page details.

If the pill never appears, see Troubleshooting below or open the popup's **Diagnostics** panel.

---

## Updating

1. Replace the folder contents with the new build (or rebuild).
2. `chrome://extensions` → GWYT → **Reload**.
3. Reload any open YouTube tabs. Content scripts are not retro-injected into tabs that were already open.

Settings survive updates: they are additive, unknown keys are dropped, missing keys fall back to defaults.

## Removing

Remove the extension from the extensions page. Nothing is left behind: no injected nodes (the overlay and notices are removed on teardown), no service worker, no stored data.

---

## Firefox

Firefox is **not supported yet**, by design rather than oversight:

- `content_scripts[].world: "MAIN"` (used by the read-only page bridge) is Chromium-specific. Firefox needs a different bridge mechanism.
- The extension uses the `chrome.*` callback/promise surface; Firefox's `browser.*` differs in places.

The DOM modules (`comment-detector.js`, `gif-detector.js`, `compatibility.js`) have no browser-specific code, so a port only needs a manifest variant and a bridge shim.

---

## Troubleshooting

**The pill does not appear**
- Comments must be visible on screen; the pill hides while the section is off-screen.
- Check the popup switch is on.
- Check you are on `www.youtube.com` (not a different YouTube domain or an embedded player).

**Popup says "GWYT is not running on this tab yet"**
- The tab was open before install/update. Reload it.

**Popup says "Open a video or Short on youtube.com…"**
- The active tab is not a YouTube page.

**The composer notice keeps coming back**
- Click **Hide** in the notice; that persists `showComposerNotice: false`. Re-enable it only by clearing extension storage.

**Everything looks wrong after a YouTube redesign**
- The detector fails safe: it reports `unknown` and changes nothing. Open an issue with the content of the popup's Diagnostics panel (it contains no personal data).
