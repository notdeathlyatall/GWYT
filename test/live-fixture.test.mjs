/*
 * Regression tests against real YouTube markup (test/fixtures/live-comments.html),
 * captured from youtube.com on 2026-12-07. These pin the selectors, lifecycle and
 * GIF classification to the markup YouTube actually shipped, not to a guess.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT, createEnv } from './helpers.mjs';

const FIXTURE = readFileSync(path.join(ROOT, 'test/fixtures/live-comments.html'), 'utf8');
const LIVE_URL = 'https://www.youtube.com/watch?v=9bZkp7q19f0';
const SCRIPTS = [
  'extension/src/shared/config.js',
  'extension/src/shared/util.js',
  'extension/src/shared/errors.js',
  'extension/src/content/comment-detector.js',
  'extension/src/content/compatibility.js',
  'extension/src/content/gif-detector.js',
  'extension/src/content/gif-composer.js'
];

const env = () => createEnv({ html: FIXTURE, url: LIVE_URL, scripts: SCRIPTS });

function containerOf(GWYT, document) {
  const container = GWYT.util.firstMatch(document, GWYT.SELECTORS.commentsContainer);
  assert.ok(container, 'real markup must resolve through the container selector chain');
  return container;
}

test('container and comment selectors match real markup', () => {
  const { GWYT, document } = env();
  const container = containerOf(GWYT, document);

  assert.equal(container.tagName, 'YTD-COMMENTS');
  assert.equal(container.id, 'comments');

  const threads = GWYT.util.outermost(GWYT.util.allMatches(container, GWYT.SELECTORS.commentThread));
  assert.equal(threads.length, 4, 'four captured threads');
  threads.forEach((thread) => assert.equal(thread.tagName, 'YTD-COMMENT-THREAD-RENDERER'));

  assert.equal(container.querySelectorAll('ytd-comment-view-model#comment').length, 4);
  assert.equal(container.querySelectorAll('#content-text').length, 4);
  /* 4 comment avatars + the collapsed composer avatar. */
  assert.equal(container.querySelectorAll('#author-thumbnail').length, 5);
});

test('collapsed composer in real markup is recognised without ytd-commentbox', () => {
  const { GWYT, document } = env();
  const container = containerOf(GWYT, document);

  assert.equal(container.querySelectorAll('ytd-commentbox').length, 0, 'live markup has no expanded box');
  assert.equal(container.querySelectorAll('ytd-comment-simplebox-renderer').length, 1);

  const tools = GWYT.createComposerTools({ document, window: document.defaultView });
  const read = tools.read();
  assert.equal(read.composerPresent, true, 'the placeholder counts as a composer');
  assert.equal(read.nativeGifAffordance, false);
});

test('detector lifecycle works on real markup', () => {
  const { GWYT, document, window, lastObserver } = env();
  const states = [];
  const detector = GWYT.createCommentDetector({
    document,
    window,
    onChange: (state) => states.push(state)
  });
  detector.start();

  let state = detector.getState();
  assert.equal(state.pageType, 'watch');
  assert.equal(state.videoId, '9bZkp7q19f0');
  assert.equal(state.commentsPresent, true);
  assert.equal(state.commentsDisabled, false);
  assert.equal(state.composerPresent, true);
  assert.equal(state.phase, 'present');

  lastObserver().fire(true);
  assert.equal(detector.getState().phase, 'open');

  const placeholder = document.getElementById('simplebox-placeholder');
  placeholder.dispatchEvent(new window.FocusEvent('focusin', { bubbles: true }));
  assert.equal(detector.getState().phase, 'focused');

  detector.stop();
  assert.equal(detector.getState().phase, 'absent');
  assert.ok(states.length >= 3);
});

test('real emoji images are never counted as GIF comments', () => {
  const { GWYT, document } = env();
  const container = containerOf(GWYT, document);

  const emoji = container.querySelectorAll('img[src*="/emoji/"]');
  assert.equal(emoji.length, 2, 'fixture keeps two real inline emoji');

  const scan = GWYT.gifDetector.scan(container);
  assert.equal(scan.count, 0);
  assert.equal(scan.attachments.length, 0);
  /* Emoji and avatars are excluded before the scan budget is charged. */
  assert.equal(scan.scanned, 0);
});

test('a GIF inside real comment markup is found and attached to its thread', () => {
  const { GWYT, document } = env();
  const container = containerOf(GWYT, document);

  const content = container.querySelector('#content-text');
  const gif = document.createElement('img');
  gif.setAttribute('src', 'https://media.tenor.com/real-structure-test/tenor.gif');
  content.append(gif);

  const scan = GWYT.gifDetector.scan(container);
  assert.equal(scan.count, 1);
  assert.equal(scan.threads.length, 1);
  assert.equal(scan.attachments[0].confidence, 'high');
  assert.equal(scan.attachments[0].element, gif);
  assert.ok(scan.threads[0].thread.contains(gif));
});

test('compatibility verdict on real markup is the honest desktop answer', () => {
  const { GWYT, document } = env();
  const container = containerOf(GWYT, document);
  const tools = GWYT.createComposerTools({ document, window: document.defaultView });
  const scan = GWYT.gifDetector.scan(container);

  const result = GWYT.evaluateCompatibility({
    settings: Object.assign({}, GWYT.DEFAULTS),
    page: {
      pageType: 'watch',
      videoId: '9bZkp7q19f0',
      shorts: false,
      phase: 'open',
      commentsPresent: true,
      commentsDisabled: false,
      gifCount: scan.count
    },
    dom: tools.read(),
    pageInfo: {
      clientName: 'WEB',
      clientVersion: '2.20261203.03.00',
      loggedIn: false,
      region: 'US',
      language: 'en',
      experimentFlags: []
    },
    proof: null
  });

  assert.equal(result.verdict, GWYT.VERDICT.UNAVAILABLE);
  assert.equal(result.reasonId, 'client-gated');
  assert.equal(result.checks.length, 8);
  assert.equal(result.checks.find((check) => check.id === 'control').status, 'unknown');
  assert.equal(result.checks.find((check) => check.id === 'viewing').status, 'unknown');
});

test('the saved fixture contains no links, avatars or user text', () => {
  assert.equal(/ href=/.test(FIXTURE), false, 'href attributes were scrubbed');

  const { document } = env();
  const images = Array.from(document.querySelectorAll('img'));
  const sourced = images.filter((img) => img.hasAttribute('src'));
  assert.ok(sourced.length > 0);
  sourced.forEach((img) => assert.match(img.getAttribute('src'), /\/emoji\//));
  assert.match(document.body.textContent, /Author 1/);
  assert.match(document.body.textContent, /Test comment 1/);
});
