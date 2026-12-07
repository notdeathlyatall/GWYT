/*
 * GWYT — content bootstrap.
 *
 * Wires the detectors together and is the only module that talks to the popup
 * or persistence. Everything is torn down completely when the extension is
 * disabled, so "off" means YouTube is byte-for-byte its normal self.
 */
(function (root) {
  'use strict';

  if (root.__gwytBooted) return;
  root.__gwytBooted = true;

  const GWYT = root.GWYT;
  if (!GWYT) return;

  const doc = root.document;
  const win = root.window;
  const M = GWYT.MESSAGE;
  const PHASE = GWYT.PHASE;
  const errors = GWYT.createErrorLog({ limit: GWYT.LIMITS.maxErrors });
  const chromeApi = root.chrome;

  let settings = Object.assign({}, GWYT.DEFAULTS);
  let pageInfo = null;
  let proof = null;
  let scanResult = GWYT.gifDetector.scan(null);
  let filterOn = false;
  let lastVideoId = null;
  let jumpIndex = 0;
  let started = false;
  let pendingSource = 'init';
  let compatibility = GWYT.evaluateCompatibility({ settings, page: {}, dom: {} });

  const detector = GWYT.createCommentDetector({
    document: doc,
    window: win,
    errors,
    onChange: onStateChange,
    onCommentContent: onCommentContent
  });

  const composer = GWYT.createComposerTools({
    document: doc,
    errors,
    onEvidence: () => recompute('evidence'),
    onDismissNotice: () => void saveSettings({ showComposerNotice: false })
  });

  const overlay = GWYT.createOverlay({
    document: doc,
    onFilterChange: (next) => {
      filterOn = next;
      applyFilter();
      recompute('filter');
    },
    onJump: () => jumpToNextGif(),
    onHide: () => void saveSettings({ showFloatingTools: false })
  });

  function isComposerActive(state) {
    return state.phase === PHASE.OPEN || state.phase === PHASE.FOCUSED;
  }

  function currentPage() {
    const state = detector.getState();
    return {
      pageType: state.pageType,
      videoId: state.videoId,
      shorts: state.shorts,
      phase: state.phase,
      commentsPresent: state.commentsPresent,
      commentsDisabled: state.commentsDisabled,
      gifCount: scanResult.count
    };
  }

  /* --------------------------------------------------------------- filter -- */

  function applyFilter() {
    const container = detector.getContainer();
    if (!container) return;
    const S = GWYT.SELECTORS;
    const gifThreads = new Set(scanResult.threads.map((entry) => entry.thread));

    GWYT.util.allMatches(container, S.commentThread).forEach((node) => {
      if (gifThreads.has(node)) node.classList.add('gwyt-has-gif');
      else node.classList.remove('gwyt-has-gif');
    });

    /* Never hide the whole section: an empty filter would look like a bug. */
    container.classList.toggle('gwyt-gifs-only', Boolean(filterOn && gifThreads.size > 0));
  }

  function jumpToNextGif() {
    const threads = scanResult.threads;
    if (!threads.length) return;
    const entry = threads[jumpIndex % threads.length];
    jumpIndex = (jumpIndex + 1) % threads.length;
    const target = entry.thread;
    try {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (_) {
      target.scrollIntoView();
    }
    target.classList.add('gwyt-flash');
    setTimeout(() => target.classList.remove('gwyt-flash'), 1000);
  }

  /* ------------------------------------------------------------- scanning -- */

  function rescan() {
    scanResult = GWYT.gifDetector.scan(detector.getContainer());
    if (filterOn && scanResult.count === 0) filterOn = false;
    applyFilter();
  }

  function onCommentContent() {
    rescan();
    recompute('comments');
  }

  function onStateChange(state) {
    try {
      if (state.videoId !== lastVideoId) {
        lastVideoId = state.videoId;
        filterOn = false;
        jumpIndex = 0;
        requestPageInfo();
        rescan();
      }
      recompute('state');
    } catch (error) {
      errors.report('main:state', error);
    }
  }

  /* -------------------------------------------------------------- verdict -- */

  const recomputeScheduled = GWYT.util.throttle(() => recomputeNow(pendingSource), 120);

  function recompute(source) {
    pendingSource = source || 'update';
    recomputeScheduled();
  }

  function recordInterfaceEvidence(dom) {
    if (!dom.nativeGifAffordance) return;
    const version = pageInfo && pageInfo.clientVersion ? pageInfo.clientVersion : null;
    if (!version) return;
    if (proof && proof.clientVersion === version) return;
    proof = { at: Date.now(), clientVersion: version };
    try {
      if (chromeApi && chromeApi.storage && chromeApi.storage.local) {
        chromeApi.storage.local.set({ [GWYT.PROOF_KEY]: proof });
      }
    } catch (_) {
      /* Persisting evidence is best-effort. */
    }
  }

  function recomputeNow() {
    try {
      const state = detector.getState();
      const dom = composer.read();

      compatibility = GWYT.evaluateCompatibility({
        settings,
        page: currentPage(),
        dom,
        pageInfo,
        proof
      });

      recordInterfaceEvidence(dom);

      overlay.update({
        visible:
          settings.enabled &&
          settings.showFloatingTools &&
          state.commentsPresent &&
          isComposerActive(state),
        count: scanResult.count,
        filter: filterOn,
        note: filterOn ? 'filtered' : ''
      });

      composer.sync({
        enabled: settings.enabled,
        showNotice: settings.showComposerNotice,
        commentsOpen: isComposerActive(state)
      });

      broadcast();
    } catch (error) {
      errors.report('main:recompute', error);
      compatibility = GWYT.failedCompatibility();
      broadcast();
    }
  }

  /* ------------------------------------------------------------ messaging -- */

  function buildStatus() {
    const state = detector.getState();
    return {
      ok: true,
      version: GWYT.VERSION,
      enabled: settings.enabled,
      pageUrl: String(win.location.href || ''),
      page: {
        pageType: state.pageType,
        videoId: state.videoId,
        shorts: state.shorts,
        phase: state.phase,
        commentsPresent: state.commentsPresent,
        commentsDisabled: state.commentsDisabled,
        gifCount: scanResult.count
      },
      compatibility,
      pageInfo: pageInfo
        ? {
            clientName: pageInfo.clientName,
            clientVersion: pageInfo.clientVersion,
            loggedIn: pageInfo.loggedIn,
            region: pageInfo.region,
            language: pageInfo.language,
            experimentFlags: pageInfo.experimentFlags || []
          }
        : null,
      proof: proof ? { at: proof.at, clientVersion: proof.clientVersion } : null,
      bridge: Boolean(pageInfo),
      knowledgeUpdated: GWYT.KNOWLEDGE_UPDATED,
      errors: errors.list().slice(-6)
    };
  }

  const broadcast = GWYT.util.throttle(function () {
    if (!chromeApi || !chromeApi.runtime || !chromeApi.runtime.sendMessage) return;
    try {
      chromeApi.runtime.sendMessage({ type: M.statusBroadcast, payload: buildStatus() }, () => {
        /* Reading lastError keeps Chromium from logging "no receiver". */
        void (chromeApi.runtime.lastError);
      });
    } catch (_) {
      /* Popup closed: nothing to do. */
    }
  }, 200);

  function sanitizePageInfo(payload) {
    const text = (value) => (typeof value === 'string' && value.length < 64 ? value : null);
    return {
      clientName: text(payload.clientName),
      clientVersion: text(payload.clientVersion),
      loggedIn: typeof payload.loggedIn === 'boolean' ? payload.loggedIn : null,
      region: text(payload.region),
      language: text(payload.language),
      experimentFlags: Array.isArray(payload.experimentFlags)
        ? payload.experimentFlags.filter((flag) => typeof flag === 'string').slice(0, 25)
        : []
    };
  }

  function requestPageInfo() {
    try {
      doc.dispatchEvent(new CustomEvent(M.requestPageInfo));
    } catch (_) {
      /* ignore */
    }
  }

  win.addEventListener('message', (event) => {
    if (event.source !== win) return;
    const data = event.data;
    if (!data || data.source !== M.pageInfo || !data.payload) return;
    pageInfo = sanitizePageInfo(data.payload);
    recompute('page-info');
  });

  if (chromeApi && chromeApi.runtime && chromeApi.runtime.onMessage) {
    chromeApi.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (!message || message.type !== M.popupStatus) return undefined;
      try {
        sendResponse(buildStatus());
      } catch (error) {
        errors.report('main:popup', error);
        sendResponse({ ok: false, error: String((error && error.message) || error) });
      }
      return undefined;
    });
  }

  /* ------------------------------------------------------------- settings -- */

  async function saveSettings(patch) {
    settings = await GWYT.settings.save(patch);
    applyEnabled(settings.enabled);
    recompute('settings');
  }

  function applyEnabled(enabled) {
    if (enabled && !started) {
      detector.start();
      composer.start();
      started = true;
      requestPageInfo();
      recompute('enabled');
      return;
    }
    if (!enabled && started) {
      detector.stop();
      composer.destroy();
      overlay.update({ visible: false, count: 0, filter: false });
      overlay.destroy();
      scanResult = GWYT.gifDetector.scan(null);
      filterOn = false;
      started = false;
      recompute('disabled');
    }
  }

  async function readProof() {
    try {
      if (!chromeApi || !chromeApi.storage || !chromeApi.storage.local) return null;
      const stored = await chromeApi.storage.local.get(GWYT.PROOF_KEY);
      const value = stored && stored[GWYT.PROOF_KEY];
      if (value && typeof value.at === 'number' && typeof value.clientVersion === 'string') return value;
      return null;
    } catch (_) {
      return null;
    }
  }

  async function boot() {
    try {
      settings = await GWYT.settings.load();
      proof = await readProof();

      GWYT.settings.subscribe((next) => {
        const changedEnabled = next.enabled !== settings.enabled;
        settings = next;
        if (changedEnabled) applyEnabled(next.enabled);
        else recompute('settings');
      });

      applyEnabled(settings.enabled);
      if (!settings.enabled) recompute('disabled');
    } catch (error) {
      errors.report('main:boot', error);
      applyEnabled(true);
    }
  }

  void boot();
})(globalThis);
