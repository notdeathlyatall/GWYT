/*
 * GWYT — small DOM / timing helpers.
 * No dependencies, no globals beyond the GWYT namespace.
 */
(function (root) {
  'use strict';

  const GWYT = root.GWYT;

  function debounce(fn, ms) {
    let timer = 0;
    const wrapped = function () {
      clearTimeout(timer);
      timer = setTimeout(fn, ms);
    };
    wrapped.cancel = () => clearTimeout(timer);
    return wrapped;
  }

  function throttle(fn, ms) {
    let last = 0;
    let timer = 0;
    return function () {
      const now = Date.now();
      const wait = ms - (now - last);
      if (wait <= 0) {
        last = now;
        fn();
      } else if (!timer) {
        timer = setTimeout(() => {
          timer = 0;
          last = Date.now();
          fn();
        }, wait);
      }
    };
  }

  function firstMatch(scope, selectors) {
    if (!scope || !selectors) return null;
    for (const selector of selectors) {
      try {
        const found = scope.querySelector(selector);
        if (found) return found;
      } catch (_) {
        /* An unsupported selector must never break detection. */
      }
    }
    return null;
  }

  function allMatches(scope, selectors) {
    const out = [];
    if (!scope) return out;
    for (const selector of selectors) {
      try {
        scope.querySelectorAll(selector).forEach((el) => {
          if (!out.includes(el)) out.push(el);
        });
      } catch (_) {
        /* ignore */
      }
    }
    return out;
  }

  function elementText(el) {
    if (!el) return '';
    return (el.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function hasLayout(el) {
    if (!el || typeof el.getClientRects !== 'function') return false;
    if (el.hidden) return false;
    return el.getClientRects().length > 0;
  }

  /* Drops descendants that already sit inside another matched node, so a
   * thread and its replies are counted once. */
  function outermost(nodes) {
    const set = new Set(nodes);
    return nodes.filter((node) => {
      let parent = node.parentElement;
      while (parent) {
        if (set.has(parent)) return false;
        parent = parent.parentElement;
      }
      return true;
    });
  }

  function normalizeUrl(href) {
    try {
      return new URL(href);
    } catch (_) {
      return null;
    }
  }

  function safeCall(fn, fallback) {
    try {
      return fn();
    } catch (_) {
      return fallback;
    }
  }

  GWYT.util = {
    debounce,
    throttle,
    firstMatch,
    allMatches,
    elementText,
    hasLayout,
    outermost,
    normalizeUrl,
    safeCall
  };
})(globalThis);
