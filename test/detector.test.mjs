import test from 'node:test';
import assert from 'node:assert/strict';
import { createEnv, commentSection, thread, composer, tick } from './helpers.mjs';

function startDetector(env) {
  const states = [];
  const detector = env.GWYT.createCommentDetector({
    document: env.document,
    window: env.window,
    onChange: (state) => states.push(state)
  });
  detector.start();
  return { detector, states };
}

test('video page without comments reports an absent section', () => {
  const env = createEnv();
  const { detector } = startDetector(env);

  const state = detector.getState();
  assert.equal(state.pageType, 'watch');
  assert.equal(state.videoId, 'dQw4w9WgXcQ');
  assert.equal(state.commentsPresent, false);
  assert.equal(state.phase, 'absent');

  detector.stop();
  assert.equal(detector.getState().running, false);
});

test('comment section is detected, then upgraded to open when on screen', () => {
  const env = createEnv({
    html: `<html><body>${commentSection(thread('<div id="content-text">hello</div>'))}</body></html>`
  });
  const { detector } = startDetector(env);

  assert.equal(detector.getState().commentsPresent, true);
  /* Mounted but not yet intersecting. */
  assert.equal(detector.getState().phase, 'present');

  env.lastObserver().fire(true);
  assert.equal(detector.getState().phase, 'open');

  env.lastObserver().fire(false);
  assert.equal(detector.getState().phase, 'present');

  detector.stop();
});

test('focusing the composer marks the section as focused', () => {
  const env = createEnv({
    html: `<html><body>${commentSection(composer())}</body></html>`
  });
  const { detector } = startDetector(env);
  env.lastObserver().fire(true);
  assert.equal(detector.getState().phase, 'open');

  const editable = env.document.getElementById('contenteditable-root');
  editable.dispatchEvent(new env.window.FocusEvent('focusin', { bubbles: true }));

  assert.equal(detector.getState().phase, 'focused');
  assert.equal(detector.getState().composerPresent, true);

  editable.dispatchEvent(new env.window.FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
  assert.equal(detector.getState().phase, 'open');

  detector.stop();
});

test('SPA navigation to another video updates the video id', async () => {
  const env = createEnv({ html: `<html><body>${commentSection()}</body></html>` });
  const { detector, states } = startDetector(env);

  env.window.history.pushState({}, '', '/watch?v=BBBBBBBBBBB');
  env.document.dispatchEvent(new env.window.Event('yt-navigate-finish'));
  await tick(10);

  assert.equal(detector.getState().videoId, 'BBBBBBBBBBB');
  assert.ok(states.length >= 2);

  detector.stop();
});

test('a disabled comment section is flagged', () => {
  const env = createEnv({
    html: `<html><body>${commentSection('<yt-message-renderer>Comments are turned off.</yt-message-renderer>')}</body></html>`
  });
  const { detector } = startDetector(env);

  assert.equal(detector.getState().commentsDisabled, true);
  detector.stop();
});

test('dynamically added comments trigger the debounced comment scan', async () => {
  const env = createEnv({ html: `<html><body>${commentSection()}</body></html>` });
  const scans = [];
  const detector = env.GWYT.createCommentDetector({
    document: env.document,
    window: env.window,
    onChange: () => {},
    onCommentContent: () => scans.push(Date.now())
  });
  detector.start();

  const section = env.document.getElementById('comments');
  const extra = env.document.createElement('ytd-comment-thread-renderer');
  extra.textContent = 'new comment';
  section.append(extra);

  await tick(320);
  assert.ok(scans.length >= 1, 'comment scan should run after a mutation');

  detector.stop();
});

test('stopping disconnects observers so mutations no longer emit', async () => {
  const env = createEnv({ html: `<html><body>${commentSection()}</body></html>` });
  const { detector, states } = startDetector(env);
  const before = states.length;

  detector.stop();
  env.document.getElementById('comments').append(env.document.createElement('ytd-comment-thread-renderer'));
  await tick(320);

  assert.equal(states.length, before);
  assert.equal(detector.getState().phase, 'absent');
});
