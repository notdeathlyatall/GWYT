/*
 * GWYT — settings manager.
 *
 * Stored in chrome.storage.local (device-local on purpose: settings are not
 * sensitive but a sync round-trip is unnecessary network traffic).
 * Unknown keys are dropped and every value is coerced to a boolean, so a
 * corrupted store can never turn on an unexpected behaviour.
 */
(function (root) {
  'use strict';

  const GWYT = root.GWYT;

  function hasStorage() {
    return Boolean(root.chrome && root.chrome.storage && root.chrome.storage.local);
  }

  function sanitize(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const out = {};
    for (const key of Object.keys(GWYT.DEFAULTS)) {
      out[key] = typeof source[key] === 'boolean' ? source[key] : GWYT.DEFAULTS[key];
    }
    return out;
  }

  async function load() {
    if (!hasStorage()) return sanitize(null);
    try {
      const stored = await root.chrome.storage.local.get(GWYT.STORAGE_KEY);
      return sanitize(stored && stored[GWYT.STORAGE_KEY]);
    } catch (_) {
      return sanitize(null);
    }
  }

  async function save(patch) {
    const next = sanitize(Object.assign({}, await load(), patch));
    if (hasStorage()) {
      try {
        await root.chrome.storage.local.set({ [GWYT.STORAGE_KEY]: next });
      } catch (_) {
        /* Storage failures are non-fatal: the session keeps its in-memory copy. */
      }
    }
    return next;
  }

  async function ensure() {
    if (!hasStorage()) return sanitize(null);
    try {
      const stored = await root.chrome.storage.local.get(GWYT.STORAGE_KEY);
      if (!stored || !stored[GWYT.STORAGE_KEY]) {
        await root.chrome.storage.local.set({ [GWYT.STORAGE_KEY]: sanitize(null) });
      }
    } catch (_) {
      /* ignore */
    }
    return load();
  }

  function subscribe(callback) {
    if (!hasStorage() || !root.chrome.storage.onChanged) return () => {};
    const listener = (changes, area) => {
      if (area !== 'local' || !changes[GWYT.STORAGE_KEY]) return;
      callback(sanitize(changes[GWYT.STORAGE_KEY].newValue));
    };
    root.chrome.storage.onChanged.addListener(listener);
    return () => root.chrome.storage.onChanged.removeListener(listener);
  }

  GWYT.settings = { load, save, ensure, subscribe, sanitize, hasStorage };
})(globalThis);
