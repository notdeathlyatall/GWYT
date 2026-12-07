/*
 * GWYT — page bridge (MAIN world, read-only).
 *
 * Runs in YouTube's own JavaScript world only to *read* the public page
 * configuration (client name/version, sign-in flag, region, experiment flag
 * names) that an isolated content script cannot see. It never writes to the
 * page, never touches cookies, storage or tokens, and never makes a request.
 *
 * The findings are posted to the isolated world, which validates the message
 * shape and origin before using anything.
 */
(function () {
  'use strict';

  const MARKER = 'gwyt-page-bridge';
  const PROBE_EVENTS = ['yt-page-data-updated', 'yt-navigate-finish', 'yt-player-updated'];
  let lastPost = 0;

  function readConfig(key) {
    try {
      const cfg = window.ytcfg;
      if (!cfg || typeof cfg.get !== 'function') return undefined;
      return cfg.get(key);
    } catch (_) {
      return undefined;
    }
  }

  function readExperimentFlags() {
    const flags = readConfig('EXPERIMENT_FLAGS');
    if (!flags || typeof flags !== 'object') return [];
    return Object.keys(flags)
      .filter((key) => /gif|tenor/i.test(key))
      .slice(0, 25);
  }

  function read() {
    const clientName =
      readConfig('INNERTUBE_CLIENT_NAME') || readConfig('INNERTUBE_CONTEXT_CLIENT_NAME') || null;
    const clientVersion =
      readConfig('INNERTUBE_CLIENT_VERSION') || readConfig('INNERTUBE_CONTEXT_CLIENT_VERSION') || null;
    const loggedInRaw = readConfig('LOGGED_IN');

    return {
      clientName: clientName == null ? null : String(clientName),
      clientVersion: clientVersion == null ? null : String(clientVersion),
      loggedIn: typeof loggedInRaw === 'boolean' ? loggedInRaw : null,
      region: readConfig('GL') ? String(readConfig('GL')) : null,
      language: readConfig('HL') ? String(readConfig('HL')) : null,
      experimentFlags: readExperimentFlags(),
      hasInitialData: Boolean(window.ytInitialData),
      href: location.href,
      detectedAt: Date.now()
    };
  }

  function post() {
    try {
      window.postMessage({ source: MARKER, payload: read() }, location.origin);
    } catch (_) {
      /* A page that refuses postMessage simply gets no bridge data. */
    }
  }

  function postSoon() {
    const now = Date.now();
    if (now - lastPost < 250) return;
    lastPost = now;
    setTimeout(post, 0);
  }

  document.addEventListener('gwyt-request-page-info', postSoon);
  PROBE_EVENTS.forEach((name) => document.addEventListener(name, postSoon));
  window.addEventListener('load', post, { once: true });

  /* At document_start the config does not exist yet; this first post reports
   * nulls on purpose so the isolated world knows a probe is pending rather
   * than treating the page as unsupported. */
  post();
})();
