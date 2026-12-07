/*
 * GWYT — background service worker.
 *
 * Intentionally tiny and stateless: install/upgrade housekeeping plus a health
 * ping. There are no alarms, no intervals, no network requests and no timers,
 * so Chromium is free to terminate this worker immediately after each event.
 *
 * All page work happens in the content script that is already running on the
 * tab; the popup reads state directly from that tab.
 */
'use strict';

importScripts('../shared/config.js', '../shared/settings.js');

chrome.runtime.onInstalled.addListener((details) => {
  GWYT.settings.ensure().catch(() => {});
  if (details && details.reason === 'update') {
    /* Settings are additive: unknown keys are dropped, missing keys get
     * their defaults, so an upgrade never needs a destructive migration. */
    GWYT.settings.ensure().catch(() => {});
  }
});

chrome.runtime.onStartup.addListener(() => {
  GWYT.settings.ensure().catch(() => {});
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== 'object') return undefined;
  if (message.type === 'gwyt:ping') {
    sendResponse({ ok: true, version: GWYT.VERSION });
    return undefined;
  }
  return undefined;
});
