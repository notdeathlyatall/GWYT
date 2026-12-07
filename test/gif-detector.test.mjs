import test from 'node:test';
import assert from 'node:assert/strict';
import { createEnv, commentSection, thread, SCRIPTS } from './helpers.mjs';

function scan(html) {
  const env = createEnv({ html: `<html><body>${html}</body></html>`, scripts: SCRIPTS.gif });
  const container = env.document.getElementById('comments');
  return { env, result: env.GWYT.gifDetector.scan(container) };
}

test('recognises a Tenor GIF inside comment text', () => {
  const { result } = scan(
    commentSection(thread('<div id="content-text">look at this<img src="https://media.tenor.com/abc/tenor.gif"></div>'))
  );
  assert.equal(result.count, 1);
  assert.equal(result.attachments[0].confidence, 'high');
  assert.equal(result.attachments[0].kind, 'gif');
});

test('ignores ordinary images rather than guessing', () => {
  const { result } = scan(
    commentSection(thread('<div id="content-text">photo<img src="https://example.com/cat.jpg"></div>'))
  );
  assert.equal(result.count, 0);
});

test('never counts author avatars', () => {
  const { result } = scan(
    commentSection(
      thread(
        '<div id="author-thumbnail"><img src="https://media.tenor.com/whoops/avatar.gif"></div><div id="content-text">avatar only</div>'
      )
    )
  );
  assert.equal(result.count, 0);
});

test('counts a nested thread once, not once per comment view model', () => {
  const { result } = scan(
    commentSection(thread('<div id="content-text"><img src="https://media.tenor.com/one/x.gif"></div>'))
  );
  assert.equal(result.threads.length, 1);
  assert.equal(result.count, 1);
});

test('treats a muted looping inline video as a probable animation', () => {
  const { result } = scan(
    commentSection(thread('<div id="content-text"><video loop muted src="https://example.com/clip.mp4"></video></div>'))
  );
  assert.equal(result.count, 1);
  assert.equal(result.attachments[0].confidence, 'medium');
  assert.equal(result.attachments[0].kind, 'animation');
});

test('finds a GIF exposed through a background-image', () => {
  const { result } = scan(
    commentSection(
      thread(
        '<div id="content-text"><yt-core-image style="background-image:url(https://media.tenor.com/bg/still.gif)"></yt-core-image></div>'
      )
    )
  );
  assert.equal(result.count, 1);
  assert.equal(result.attachments[0].confidence, 'high');
});

test('ignores content inside community-post dialogs', () => {
  const { result } = scan(
    commentSection(
      '<ytd-backstage-post-dialog-renderer><div id="content-text"><img src="https://media.tenor.com/post/x.gif"></div></ytd-backstage-post-dialog-renderer>'
    )
  );
  assert.equal(result.count, 0);
});

test("ignores inline comment emoji from YouTube's own asset path", () => {
  const { result } = scan(
    commentSection(
      thread(
        '<div id="content-text">nice<img src="https://www.youtube.com/s/gaming/emoji/7ff574f2/emoji_u1f602.png"></div>'
      )
    )
  );
  assert.equal(result.count, 0);
  assert.equal(result.scanned, 0, 'emoji do not consume the scan budget');
});

test('emoji-heavy comments cannot starve the scan budget before a GIF', () => {
  const emoji = Array.from(
    { length: 30 },
    (_, i) => `<img src="https://www.youtube.com/s/gaming/emoji/x/emoji_u1f${i}.png">`
  ).join('');
  const { env } = scan(
    commentSection(
      thread(`<div id="content-text">${emoji}<img src="https://media.tenor.com/deep/still.gif"></div>`)
    )
  );
  const container = env.document.getElementById('comments');
  const result = env.GWYT.gifDetector.scan(container, { limit: 1 });

  assert.equal(result.count, 1, 'the GIF is reached despite 30 emoji and a limit of 1');
  assert.equal(result.attachments[0].confidence, 'high');
});

test('an empty or missing container is safe', () => {
  const env = createEnv({ html: '<html><body></body></html>', scripts: SCRIPTS.gif });
  const result = env.GWYT.gifDetector.scan(null);
  assert.equal(result.count, 0);
  assert.equal(result.attachments.length, 0);
  assert.equal(result.threads.length, 0);
});
