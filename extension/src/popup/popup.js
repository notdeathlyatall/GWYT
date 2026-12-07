/*
 * GWYT — popup controller.
 *
 * The popup is a read-only window onto the content script of the active tab.
 * It asks that tab once, then re-renders from push updates; it never polls and
 * never talks to the network.
 */
(function (root) {
  'use strict';

  const GWYT = root.GWYT;
  const chromeApi = root.chrome;

  const els = {
    app: root.document.getElementById('app'),
    version: root.document.getElementById('version'),
    toggle: root.document.getElementById('enable-switch'),
    toggleHint: root.document.getElementById('toggle-hint'),
    badge: root.document.getElementById('verdict-badge'),
    text: root.document.getElementById('verdict-text'),
    rows: root.document.getElementById('page-rows'),
    checks: root.document.getElementById('checks'),
    diagPre: root.document.getElementById('diag-pre'),
    copyBtn: root.document.getElementById('copy-diag'),
    copyNote: root.document.getElementById('copy-note'),
    errors: root.document.getElementById('errors')
  };

  const VERDICT_LABEL = {
    available: 'Available',
    probable: 'Likely',
    unavailable: 'Unavailable',
    unknown: 'Unknown',
    disabled: 'Off',
    error: 'Error'
  };

  const TONE_TO_BADGE = {
    good: 'good',
    warn: 'warn',
    neutral: 'neutral',
    unknown: 'unknown'
  };

  let settings = Object.assign({}, GWYT.DEFAULTS);
  let activeUrl = '';
  let lastPayload = null;
  let diagText = '';

  function clear(node) {
    while (node && node.firstChild) node.removeChild(node.firstChild);
  }

  function el(tag, className, text) {
    const node = root.document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = String(text);
    return node;
  }

  function reflectToggle(enabled) {
    els.toggle.setAttribute('aria-checked', String(Boolean(enabled)));
    els.toggleHint.textContent = enabled ? 'Active on youtube.com' : 'Paused — YouTube untouched';
    els.app.dataset.state = enabled ? 'live' : 'off';
  }

  function setBadge(label, tone) {
    els.badge.textContent = label;
    els.badge.dataset.tone = TONE_TO_BADGE[tone] || 'neutral';
  }

  function renderRows(rows) {
    clear(els.rows);
    for (const [key, value] of rows) {
      const row = el('div', 'row');
      row.append(el('span', 'row__k', key), el('span', 'row__v', value));
      els.rows.append(row);
    }
  }

  function renderChecks(checks) {
    clear(els.checks);
    for (const check of checks || []) {
      const item = el('li', 'check');
      item.dataset.status = check.status || 'unknown';
      const body = el('div');
      body.append(el('span', 'check__label', check.label));
      if (check.detail) body.append(el('div', 'check__detail', check.detail));
      item.append(el('span', 'check__dot'), body);
      els.checks.append(item);
    }
  }

  function renderErrors(errors) {
    clear(els.errors);
    if (!errors || !errors.length) {
      els.errors.append(el('li', 'error', 'No errors recorded this session.'));
      return;
    }
    for (const error of errors.slice(-6)) {
      els.errors.append(el('li', 'error', (error.scope || 'error') + ': ' + (error.message || '')));
    }
  }

  function phaseLabel(page) {
    if (!page) return '—';
    if (page.commentsDisabled) return 'Turned off';
    if (!page.commentsPresent) return 'Not loaded';
    if (page.phase === 'open') return 'Open';
    if (page.phase === 'focused') return 'Composing';
    return 'Below the fold';
  }

  function accountLabel(pageInfo) {
    if (!pageInfo) return 'Unknown';
    if (pageInfo.loggedIn === true) return 'Signed in';
    if (pageInfo.loggedIn === false) return 'Signed out';
    return 'Unknown';
  }

  function buildDiagnostics(payload) {
    const info = payload.pageInfo || {};
    const lines = [
      'GWYT ' + payload.version,
      'verdict: ' + payload.compatibility.verdict + ' (' + payload.compatibility.reasonId + ')',
      'client: ' + (info.clientName || 'n/a') + ' ' + (info.clientVersion || ''),
      'signedIn: ' + String(info.loggedIn),
      'region: ' + (info.region || 'n/a') + ' / ' + (info.language || 'n/a'),
      'bridge: ' + (payload.bridge ? 'receiving' : 'waiting'),
      'proof: ' + (payload.proof ? 'seen ' + new Date(payload.proof.at).toISOString() : 'none'),
      'page: ' + payload.page.pageType + ' · ' + (payload.page.videoId || 'n/a'),
      'comments: ' + payload.page.phase + (payload.page.commentsDisabled ? ' (disabled)' : ''),
      'gifComments: ' + payload.page.gifCount,
      'interfaceFlags: ' + ((info.experimentFlags && info.experimentFlags.length) || 0),
      'knowledge: ' + payload.knowledgeUpdated,
      'errors: ' + ((payload.errors && payload.errors.length) || 0)
    ];
    if (info.experimentFlags && info.experimentFlags.length) {
      lines.push('flags: ' + info.experimentFlags.join(', '));
    }
    for (const check of payload.compatibility.checks || []) {
      lines.push('· ' + check.label + ': ' + check.status + (check.detail ? ' — ' + check.detail : ''));
    }
    return lines.join('\n');
  }

  function render(payload) {
    if (!payload || !payload.ok) {
      renderUnavailable('GWYT could not read this tab. Reload YouTube and open the popup again.');
      return;
    }
    lastPayload = payload;
    reflectToggle(payload.enabled);

    const compatibility = payload.compatibility;
    setBadge(VERDICT_LABEL[compatibility.verdict] || 'Unknown', compatibility.tone);
    els.text.textContent = compatibility.detail;

    renderRows([
      ['Interface', (payload.pageInfo && payload.pageInfo.clientName) || 'Detecting'],
      ['Video', payload.page.videoId || '—'],
      ['Comments', phaseLabel(payload.page)],
      ['GIF comments', String(payload.page.gifCount)],
      ['Account', accountLabel(payload.pageInfo)],
      ['Region', (payload.pageInfo && payload.pageInfo.region) || '—']
    ]);

    renderChecks(compatibility.checks);
    renderErrors(payload.errors);
    diagText = buildDiagnostics(payload);
    els.diagPre.textContent = diagText;
  }

  function renderUnavailable(message) {
    setBadge('Idle', 'neutral');
    els.text.textContent = message;
    renderRows([
      ['Interface', '—'],
      ['Video', '—'],
      ['Comments', '—'],
      ['GIF comments', '—']
    ]);
    clear(els.checks);
    clear(els.errors);
    els.diagPre.textContent = 'GWYT ' + GWYT.VERSION + '\nno page data';
    diagText = els.diagPre.textContent;
  }

  async function loadStatus() {
    if (!chromeApi || !chromeApi.tabs) {
      renderUnavailable('Extension APIs are unavailable in this context.');
      return;
    }
    let tab;
    try {
      const tabs = await chromeApi.tabs.query({ active: true, currentWindow: true });
      tab = tabs && tabs[0];
    } catch (_) {
      renderUnavailable('Could not inspect the active tab.');
      return;
    }
    const url = (tab && tab.url) || '';
    if (!/^https:\/\/www\.youtube\.com\//.test(url)) {
      renderUnavailable('Open a video or Short on youtube.com to check GIF comment compatibility.');
      return;
    }
    activeUrl = url;
    try {
      const payload = await chromeApi.tabs.sendMessage(tab.id, {
        type: GWYT.MESSAGE.popupStatus
      });
      render(payload);
    } catch (_) {
      renderUnavailable(
        'GWYT is not running on this tab yet. Reload the YouTube page after installing or updating the extension.'
      );
    }
  }

  async function toggleEnabled() {
    const next = !(els.toggle.getAttribute('aria-checked') === 'true');
    settings = await GWYT.settings.save({ enabled: next });
    reflectToggle(settings.enabled);
    if (lastPayload) {
      lastPayload = Object.assign({}, lastPayload, { enabled: settings.enabled });
    }
    /* The content script reacts to the storage change and pushes a new state. */
  }

  async function copyDiagnostics() {
    const text = diagText || 'GWYT ' + GWYT.VERSION;
    try {
      await navigator.clipboard.writeText(text);
      els.copyNote.textContent = 'Copied';
    } catch (_) {
      els.copyNote.textContent = 'Copy failed';
    }
    setTimeout(() => {
      els.copyNote.textContent = '';
    }, 1600);
  }

  els.toggle.addEventListener('click', () => {
    toggleEnabled().catch(() => {});
  });
  els.copyBtn.addEventListener('click', () => {
    copyDiagnostics();
  });

  if (chromeApi && chromeApi.runtime && chromeApi.runtime.onMessage) {
    chromeApi.runtime.onMessage.addListener((message) => {
      if (!message || message.type !== GWYT.MESSAGE.statusBroadcast) return undefined;
      const payload = message.payload;
      if (!payload || !payload.pageUrl) return undefined;
      if (activeUrl && payload.pageUrl !== activeUrl) return undefined;
      render(payload);
      return undefined;
    });
  }

  if (root.document && root.document.addEventListener) {
    root.document.addEventListener('visibilitychange', () => {
      if (root.document.visibilityState === 'visible') loadStatus().catch(() => {});
    });
  }

  async function init() {
    els.version.textContent = 'v' + GWYT.VERSION;
    try {
      settings = await GWYT.settings.load();
    } catch (_) {
      settings = Object.assign({}, GWYT.DEFAULTS);
    }
    reflectToggle(settings.enabled);
    await loadStatus();
  }

  init().catch(() => {
    renderUnavailable('GWYT failed to start in the popup.');
  });
})(globalThis);
