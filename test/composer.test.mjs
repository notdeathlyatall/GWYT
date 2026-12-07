import test from 'node:test';
import assert from 'node:assert/strict';
import { createEnv, commentSection, composer, SCRIPTS } from './helpers.mjs';

function setup(boxInner = '') {
  const env = createEnv({
    html: `<html><body>${commentSection(composer().replace('<div id="footer"></div>', `<div id="footer">${boxInner}</div>`))}</body></html>`,
    scripts: SCRIPTS.composer
  });
  const tools = env.GWYT.createComposerTools({ document: env.document, window: env.window });
  tools.start();
  return { env, tools };
}

test('without a native GIF control, GWYT reports unsupported and draws no button', () => {
  const { env, tools } = setup();

  assert.equal(tools.read().nativeGifAffordance, false);
  assert.equal(tools.read().composerPresent, true);

  tools.sync({ enabled: true, showNotice: true, commentsOpen: true });

  assert.equal(env.document.querySelectorAll('.gwyt-notice').length, 1);
  /* The only interactive element GWYT adds is the dismiss button. */
  const buttons = env.document.querySelectorAll('ytd-commentbox button');
  assert.equal(buttons.length, 1);
  assert.equal(buttons[0].textContent, 'Hide');

  tools.destroy();
  assert.equal(env.document.querySelectorAll('.gwyt-notice').length, 0);
});

test('a real native control is detected, tagged, and never replaced', () => {
  const { env, tools } = setup('<button id="gif-button" aria-label="Add a GIF">GIF</button>');

  assert.equal(tools.read().nativeGifAffordance, true);
  tools.sync({ enabled: true, showNotice: true, commentsOpen: true });

  const box = env.document.querySelector('ytd-commentbox');
  assert.equal(box.getAttribute('data-gwyt-native-gif'), '1');
  assert.equal(env.document.querySelectorAll('.gwyt-notice').length, 0);
  assert.equal(env.document.querySelectorAll('#gif-button').length, 1);

  tools.destroy();
});

test('Alt+G opens the native picker when one exists', () => {
  const { env, tools } = setup('<button id="gif-button" aria-label="Add a GIF">GIF</button>');
  const control = env.document.getElementById('gif-button');
  let clicks = 0;
  control.addEventListener('click', () => {
    clicks += 1;
  });
  control.focus();

  const event = new env.window.KeyboardEvent('keydown', {
    key: 'g',
    code: 'KeyG',
    altKey: true,
    bubbles: true,
    cancelable: true
  });
  env.document.dispatchEvent(event);

  assert.equal(clicks, 1);
  assert.equal(event.defaultPrevented, true);

  tools.destroy();
});

test('Alt+G does nothing when there is no native picker', () => {
  const { env, tools } = setup();
  const editable = env.document.getElementById('contenteditable-root');
  editable.focus();

  const event = new env.window.KeyboardEvent('keydown', {
    key: 'g',
    code: 'KeyG',
    altKey: true,
    bubbles: true,
    cancelable: true
  });
  env.document.dispatchEvent(event);

  assert.equal(event.defaultPrevented, false);
  assert.equal(env.document.querySelectorAll('.gwyt-notice').length, 0);

  tools.destroy();
});

test('sync removes notices when the extension is disabled', () => {
  const { env, tools } = setup();
  tools.sync({ enabled: true, showNotice: true, commentsOpen: true });
  assert.equal(env.document.querySelectorAll('.gwyt-notice').length, 1);

  tools.sync({ enabled: false, showNotice: true, commentsOpen: true });
  assert.equal(env.document.querySelectorAll('.gwyt-notice').length, 0);

  tools.destroy();
});
