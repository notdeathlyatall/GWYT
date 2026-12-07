/*
 * GWYT — comment-section detector.
 *
 * Answers three questions cheaply and without polling:
 *   - is this a video page, and which video?
 *   - is the comment section absent, present, on screen, or focused?
 *   - has the comment content changed (new comments, replies, SPA re-render)?
 *
 * One MutationObserver on the document plus one IntersectionObserver on the
 * comment container. No intervals, no rAF loop.
 */
(function (root) {
  'use strict';

  const GWYT = root.GWYT;

  function createCommentDetector(options) {
    const opts = options || {};
    const doc = opts.document || root.document;
    const win = opts.window || root.window;
    const errors = opts.errors || GWYT.createErrorLog();
    const onChange = typeof opts.onChange === 'function' ? opts.onChange : function () {};
    const onCommentContent =
      typeof opts.onCommentContent === 'function' ? opts.onCommentContent : function () {};

    const S = GWYT.SELECTORS;
    const P = GWYT.PATTERNS;
    const L = GWYT.LIMITS;

    let running = false;
    let container = null;
    let domObserver = null;
    let intersection = null;
    let onScreen = false;
    let focused = false;
    let lastEmitted = '';

    const state = {
      running: false,
      pageType: 'other',
      videoId: null,
      shorts: false,
      commentsPresent: false,
      commentsDisabled: false,
      composerPresent: false,
      phase: GWYT.PHASE.ABSENT
    };

    const scanComments = GWYT.util.debounce(function () {
      if (!running) return;
      errors.wrap('detector:comments', onCommentContent, 'comment content changed')();
    }, L.commentScanDebounceMs);

    const refreshSoon = GWYT.util.debounce(function () {
      update('mutation');
    }, L.mutationDebounceMs);

    function readUrl() {
      const url = GWYT.util.normalizeUrl(win.location.href);
      if (!url) return { pageType: 'other', videoId: null, shorts: false };
      const shortsMatch = P.shortsId.exec(url.pathname);
      if (shortsMatch) return { pageType: 'shorts', videoId: shortsMatch[1], shorts: true };
      if (P.watch.test(url.pathname)) {
        const idMatch = /[?&]v=([A-Za-z0-9_-]{6,})/.exec(url.search) || P.videoId.exec(win.location.href);
        return { pageType: 'watch', videoId: idMatch ? idMatch[1] : null, shorts: false };
      }
      return { pageType: 'other', videoId: null, shorts: false };
    }

    function isCommentSurface(node) {
      if (!node || node.nodeType !== 1) return false;
      try {
        return Boolean(node.closest('ytd-comments, #comments, ytd-comment-thread-renderer, ytd-commentbox'));
      } catch (_) {
        return false;
      }
    }

    function isOwnNode(node) {
      if (!node || node.nodeType !== 1) return false;
      try {
        if (node.classList && (node.classList.contains('gwyt-root') || node.classList.contains('gwyt-notice'))) {
          return true;
        }
        return Boolean(node.closest && node.closest('.gwyt-root, .gwyt-notice'));
      } catch (_) {
        return false;
      }
    }

    function detectCommentsDisabled(node) {
      if (!node) return false;
      const message = GWYT.util.firstMatch(node, ['yt-message-renderer', '#message', 'ytd-comments-header-renderer #message']);
      if (!message) return false;
      return P.commentsOffText.test(GWYT.util.elementText(message));
    }

    function bindContainer(next) {
      if (intersection) {
        intersection.disconnect();
        intersection = null;
      }
      container = next;
      onScreen = false;
      if (!container) return;

      const IO = opts.IntersectionObserver || root.IntersectionObserver;
      if (typeof IO !== 'function') {
        /* Without IntersectionObserver, treat "in the DOM" as "open". */
        onScreen = true;
        return;
      }
      try {
        intersection = new IO(
          function (entries) {
            const entry = entries[entries.length - 1];
            const nextOnScreen = Boolean(entry && entry.isIntersecting);
            if (nextOnScreen === onScreen) return;
            onScreen = nextOnScreen;
            update('intersection');
          },
          { root: null, rootMargin: '200px 0px', threshold: 0.01 }
        );
        intersection.observe(container);
      } catch (error) {
        errors.report('detector:intersection', error);
        onScreen = true;
      }
    }

    function computePhase() {
      if (!container) return GWYT.PHASE.ABSENT;
      if (focused) return GWYT.PHASE.FOCUSED;
      if (onScreen) return GWYT.PHASE.OPEN;
      return GWYT.PHASE.PRESENT;
    }

    function update(source) {
      if (!running) return;
      try {
        const url = readUrl();
        state.pageType = url.pageType;
        state.videoId = url.videoId;
        state.shorts = url.shorts;

        const found = GWYT.util.firstMatch(doc, S.commentsContainer);
        if (found !== container) bindContainer(found);

        state.commentsPresent = Boolean(container);
        state.commentsDisabled = detectCommentsDisabled(container);
        state.composerPresent = container
          ? Boolean(
              GWYT.util.firstMatch(container, S.commentBox) ||
                GWYT.util.firstMatch(container, S.composerPlaceholder)
            )
          : false;

        if (!container) focused = false;
        state.phase = computePhase();
        state.running = true;

        const key = [state.pageType, state.videoId, state.phase, state.commentsDisabled, state.composerPresent].join('|');
        if (key === lastEmitted) return;
        lastEmitted = key;
        onChange(Object.assign({ source }, state));
      } catch (error) {
        errors.report('detector:update', error);
      }
    }

    function onMutations(mutations) {
      let relevant = false;
      let touchesComments = false;
      for (const mutation of mutations) {
        if (isOwnNode(mutation.target)) continue;
        relevant = true;
        if (isCommentSurface(mutation.target)) {
          touchesComments = true;
        } else {
          for (const node of mutation.addedNodes || []) {
            if (node.nodeType === 1 && isCommentSurface(node)) {
              touchesComments = true;
              break;
            }
          }
        }
        if (touchesComments) break;
      }
      if (!relevant) return;
      refreshSoon();
      if (touchesComments) scanComments();
    }

    function onFocusIn(event) {
      if (!container) return;
      const target = event.target;
      if (target && container.contains(target)) {
        if (!focused) {
          focused = true;
          update('focus');
        }
      }
    }

    function onFocusOut(event) {
      if (!container || !focused) return;
      const next = event.relatedTarget;
      if (!next || !container.contains(next)) {
        focused = false;
        update('blur');
      }
    }

    function onNavigate() {
      /* A new video means the comment container is rebuilt; give the SPA a
       * frame to swap it in, then refresh. */
      onScreen = false;
      focused = false;
      setTimeout(function () {
        update('navigation');
      }, 0);
    }

    function start() {
      if (running) return;
      running = true;
      state.running = true;

      try {
        const MO = opts.MutationObserver || root.MutationObserver;
        domObserver = new MO(onMutations);
        domObserver.observe(doc.documentElement, { childList: true, subtree: true });
      } catch (error) {
        errors.report('detector:observer', error);
      }

      doc.addEventListener('focusin', onFocusIn, true);
      doc.addEventListener('focusout', onFocusOut, true);
      ['yt-navigate-finish', 'yt-navigate-start', 'yt-page-data-updated', 'yt-player-updated'].forEach(
        (name) => doc.addEventListener(name, onNavigate)
      );
      if (win.addEventListener) win.addEventListener('popstate', onNavigate);

      update('start');
    }

    function stop() {
      if (!running) return;
      running = false;
      state.running = false;
      state.phase = GWYT.PHASE.ABSENT;
      lastEmitted = '';

      if (domObserver) {
        domObserver.disconnect();
        domObserver = null;
      }
      if (intersection) {
        intersection.disconnect();
        intersection = null;
      }
      scanComments.cancel();
      refreshSoon.cancel();

      doc.removeEventListener('focusin', onFocusIn, true);
      doc.removeEventListener('focusout', onFocusOut, true);
      ['yt-navigate-finish', 'yt-navigate-start', 'yt-page-data-updated', 'yt-player-updated'].forEach(
        (name) => doc.removeEventListener(name, onNavigate)
      );
      if (win.removeEventListener) win.removeEventListener('popstate', onNavigate);

      container = null;
      onScreen = false;
      focused = false;
    }

    return {
      start,
      stop,
      refresh: () => update('manual'),
      getContainer: () => container,
      getState: () => Object.assign({}, state)
    };
  }

  GWYT.createCommentDetector = createCommentDetector;
})(globalThis);
