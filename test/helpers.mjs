/* Shared jsdom harness. Loads the real extension sources into a fake page. */
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import path from 'node:path';

export const ROOT = path.resolve(import.meta.dirname, '..');

export const WATCH = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';

export const SCRIPTS = {
  shared: ['extension/src/shared/config.js', 'extension/src/shared/util.js'],
  detector: [
    'extension/src/shared/config.js',
    'extension/src/shared/util.js',
    'extension/src/shared/errors.js',
    'extension/src/content/comment-detector.js'
  ],
  compatibility: [
    'extension/src/shared/config.js',
    'extension/src/shared/util.js',
    'extension/src/content/compatibility.js'
  ],
  gif: [
    'extension/src/shared/config.js',
    'extension/src/shared/util.js',
    'extension/src/content/gif-detector.js'
  ],
  overlay: [
    'extension/src/shared/config.js',
    'extension/src/shared/util.js',
    'extension/src/content/overlay.js'
  ],
  composer: [
    'extension/src/shared/config.js',
    'extension/src/shared/util.js',
    'extension/src/shared/errors.js',
    'extension/src/content/gif-composer.js'
  ]
};

export function createEnv(options = {}) {
  const {
    html = '<!doctype html><html><body></body></html>',
    url = WATCH,
    scripts = SCRIPTS.detector,
    chromeApi = null
  } = options;

  const dom = new JSDOM(html, { url, runScripts: 'outside-only', pretendToBeVisual: true });
  const { window } = dom;
  const observers = [];

  window.IntersectionObserver = class TestIntersectionObserver {
    constructor(callback) {
      this.callback = callback;
      this.targets = [];
      observers.push(this);
    }
    observe(target) {
      this.targets.push(target);
    }
    unobserve() {}
    disconnect() {
      this.targets = [];
    }
    fire(isIntersecting) {
      this.callback([{ isIntersecting, target: this.targets[0] }], this);
    }
  };

  if (chromeApi) window.chrome = chromeApi;

  for (const relative of scripts) {
    window.eval(readFileSync(path.join(ROOT, relative), 'utf8'));
  }

  return {
    dom,
    window,
    document: window.document,
    GWYT: window.GWYT,
    observers,
    lastObserver: () => observers[observers.length - 1]
  };
}

export const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

export function commentSection(inner = '') {
  return `<ytd-comments id="comments"><ytd-comments-header-renderer><div id="title">Comments</div></ytd-comments-header-renderer>${inner}</ytd-comments>`;
}

export function thread(inner, attributes = '') {
  return `<ytd-comment-thread-renderer ${attributes}><ytd-comment-view-model>${inner}</ytd-comment-view-model></ytd-comment-thread-renderer>`;
}

export function composer() {
  return `<ytd-commentbox><ytd-comment-simplebox-renderer><div id="contenteditable-root" contenteditable="true"></div></ytd-comment-simplebox-renderer><div id="footer"></div></ytd-commentbox>`;
}
