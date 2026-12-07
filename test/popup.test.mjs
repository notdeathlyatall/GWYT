import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { tick } from './helpers.mjs';
import path from 'node:path';
import { ROOT } from './helpers.mjs';

const POPUP_HTML = readFileSync(path.join(ROOT, 'extension/src/popup/popup.html'), 'utf8');

const SCRIPTS = [
  'extension/src/shared/config.js',
  'extension/src/shared/settings.js',
  'extension/src/popup/popup.js'
];

const PAYLOAD = {
  ok: true,
  version: '1.0.0',
  enabled: true,
  pageUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  page: {
    pageType: 'watch',
    videoId: 'dQw4w9WgXcQ',
    shorts: false,
    phase: 'open',
    commentsPresent: true,
    commentsDisabled: false,
    gifCount: 3
  },
  compatibility: {
    verdict: 'unavailable',
    reasonId: 'client-gated',
    title: 'Not available on desktop web',
    detail: 'YouTube enables the GIF picker in its mobile apps only.',
    tone: 'warn',
    checks: [
      { id: 'interface', label: 'Interface', status: 'fail', detail: 'WEB · Desktop web' },
      { id: 'control', label: 'GIF control', status: 'unknown', detail: 'No GIF control in the composer.' }
    ]
  },
  pageInfo: {
    clientName: 'WEB',
    clientVersion: '2.20261201.00.00',
    loggedIn: true,
    region: 'DE',
    language: 'en',
    experimentFlags: []
  },
  proof: null,
  bridge: true,
  knowledgeUpdated: '2026-12-07',
  errors: []
};

function chromeMock({ tab = { id: 1, url: PAYLOAD.pageUrl }, payload = PAYLOAD, fail = false } = {}) {
  return {
    storage: {
      local: { get: async () => ({}), set: async () => {} },
      onChanged: { addListener() {}, removeListener() {} }
    },
    tabs: {
      query: async () => (tab ? [tab] : []),
      sendMessage: async () => {
        if (fail) throw new Error('Could not establish connection.');
        return payload;
      }
    },
    runtime: {
      onMessage: { addListener() {} },
      lastError: null
    }
  };
}

async function open(options) {
  const dom = new JSDOM(POPUP_HTML, { url: 'https://localhost/popup.html', runScripts: 'outside-only' });
  dom.window.chrome = chromeMock(options);
  for (const relative of SCRIPTS) {
    dom.window.eval(readFileSync(path.join(ROOT, relative), 'utf8'));
  }
  await tick(40);
  return dom.window;
}

test('renders the compatibility verdict and page rows', async () => {
  const window = await open();
  const doc = window.document;

  assert.equal(doc.getElementById('version').textContent, 'v1.0.0');
  assert.equal(doc.getElementById('verdict-badge').textContent, 'Unavailable');
  assert.equal(doc.getElementById('verdict-badge').dataset.tone, 'warn');
  assert.match(doc.getElementById('verdict-text').textContent, /mobile apps only/);

  const rows = doc.querySelectorAll('#page-rows .row');
  assert.equal(rows.length, 6);
  assert.match(doc.getElementById('page-rows').textContent, /dQw4w9WgXcQ/);
  assert.match(doc.getElementById('page-rows').textContent, /3/);

  const checks = doc.querySelectorAll('#checks .check');
  assert.equal(checks.length, 2);
  assert.equal(checks[0].dataset.status, 'fail');

  assert.match(doc.getElementById('diag-pre').textContent, /verdict: unavailable \(client-gated\)/);
});

test('reflects the stored enabled state on the switch', async () => {
  const window = await open();
  assert.equal(window.document.getElementById('enable-switch').getAttribute('aria-checked'), 'true');
  assert.match(window.document.getElementById('toggle-hint').textContent, /Active/);
});

test('explains a tab without the content script instead of failing silently', async () => {
  const window = await open({ fail: true });
  assert.match(window.document.getElementById('verdict-text').textContent, /Reload the YouTube page/);
});

test('explains tabs outside youtube.com', async () => {
  const window = await open({ tab: { id: 2, url: 'https://example.com/' } });
  assert.match(window.document.getElementById('verdict-text').textContent, /Open a video or Short on youtube\.com/);
});
