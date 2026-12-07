/*
 * GWYT — GIF availability detector.
 *
 * Finds GIF attachments that YouTube itself renders inside comments. This is
 * read-only classification: nothing is replaced, re-requested or re-hosted.
 * Unknown images are ignored rather than guessed at, so the count shown to the
 * user is a floor ("at least this many"), never an invention.
 *
 * Real markup note (verified on live youtube.com, 2026-12-07): comment text is
 * full of inline emoji <img> elements from /s/gaming/emoji/. Those are noise,
 * not attachments, and they do not count against the scan budget — otherwise a
 * single emoji-heavy comment could starve the scan before it reaches a GIF.
 */
(function (root) {
  'use strict';

  const GWYT = root.GWYT;

  function styleUrl(el) {
    if (!el || typeof el.getAttribute !== 'function') return '';
    const style = el.getAttribute('style') || '';
    const match = /url\((['"]?)([^'")]+)\1\)/i.exec(style);
    return match ? match[2] : '';
  }

  function sourceOf(el) {
    if (!el) return '';
    if (el.currentSrc) return el.currentSrc;
    if (el.getAttribute) {
      const attr =
        el.getAttribute('src') ||
        el.getAttribute('data-src') ||
        el.getAttribute('data-thumb') ||
        styleUrl(el);
      if (attr) return attr;
    }
    const child = typeof el.querySelector === 'function' ? el.querySelector('source[src]') : null;
    return child ? child.getAttribute('src') : '';
  }

  /* Avatars, emoji, other surfaces and our own UI are not attachments. */
  function isNoise(el, selectors, patterns) {
    if (!el || el.nodeType !== 1) return true;
    try {
      if (el.closest(selectors.avatar)) return true;
      if (el.closest(selectors.excludedScopes)) return true;
      if (el.closest('ytd-commentbox')) return true;
      if (el.closest('.gwyt-root, .gwyt-notice')) return true;
    } catch (_) {
      return true;
    }
    const src = sourceOf(el);
    if (src && patterns.emojiImage.test(src)) return true;
    return false;
  }

  function classifyAttachment(el, selectors, patterns) {
    if (!el || el.nodeType !== 1) return null;
    const tag = (el.tagName || '').toLowerCase();
    if (!['img', 'video', 'source', 'yt-core-image', 'yt-img-shadow'].includes(tag)) return null;
    if (isNoise(el, selectors, patterns)) return null;

    let scope;
    try {
      scope = el.closest(selectors.attachmentHost);
    } catch (_) {
      return null;
    }

    const src = sourceOf(el);
    if (!src) return null;

    if (patterns.gifSource.test(src)) {
      return { element: el, src, kind: 'gif', confidence: 'high' };
    }

    /* A muted/looping inline video inside comment content is how many clients
     * render an animation; still only reported as a probable match. */
    if (tag === 'video' && scope) {
      const loop = el.hasAttribute('loop') || el.loop === true;
      const muted = el.hasAttribute('muted') || el.muted === true;
      if (loop || muted) {
        return { element: el, src, kind: 'animation', confidence: 'medium' };
      }
    }
    return null;
  }

  function attachmentElements(container) {
    if (!container) return [];
    const out = [];
    try {
      container.querySelectorAll('img, video, yt-core-image, yt-img-shadow').forEach((el) => out.push(el));
    } catch (_) {
      /* ignore */
    }
    return out;
  }

  function scan(container, options) {
    const selectors = GWYT.SELECTORS;
    const patterns = GWYT.PATTERNS;
    const limit = (options && options.limit) || GWYT.LIMITS.maxScanNodes;
    const empty = { threads: [], attachments: [], count: 0, scanned: 0 };

    if (!container) return empty;

    const threadNodes = GWYT.util.outermost(GWYT.util.allMatches(container, GWYT.SELECTORS.commentThread));
    const attachments = [];
    const threads = [];
    let scanned = 0;

    for (const thread of threadNodes) {
      const candidates = attachmentElements(thread);
      const found = [];
      for (const el of candidates) {
        /* Noise is filtered before the budget check: avatars and emoji are the
         * bulk of comment images, and must not crowd out real attachments. */
        if (isNoise(el, selectors, patterns)) continue;
        if (scanned >= limit) break;
        scanned += 1;
        const hit = classifyAttachment(el, selectors, patterns);
        if (hit && !found.some((item) => item.element === hit.element)) found.push(hit);
      }
      if (found.length) {
        threads.push({ thread, attachments: found });
        attachments.push.apply(attachments, found);
      }
      if (scanned >= limit) break;
    }

    return { threads, attachments, count: threads.length, scanned };
  }

  GWYT.gifDetector = { scan, classifyAttachment, sourceOf, isNoise };
})(globalThis);
