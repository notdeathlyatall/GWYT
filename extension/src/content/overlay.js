/*
 * GWYT — floating comment tools.
 *
 * A single fixed-position pill, mounted to <body>, never inside YouTube's
 * layout. It shows how many GIF comments are on the page, can jump between
 * them, and can filter the thread to GIF comments only.
 *
 * Built with DOM APIs (no innerHTML) so it works under a Trusted Types policy.
 */
(function (root) {
  'use strict';

  const GWYT = root.GWYT;

  function createOverlay(options) {
    const opts = options || {};
    const doc = opts.document || root.document;
    const onFilterChange = typeof opts.onFilterChange === 'function' ? opts.onFilterChange : function () {};
    const onJump = typeof opts.onJump === 'function' ? opts.onJump : function () {};
    const onHide = typeof opts.onHide === 'function' ? opts.onHide : function () {};

    let rootEl = null;
    let countEl = null;
    let jumpBtn = null;
    let filterBtn = null;
    let noteEl = null;

    function build() {
      rootEl = doc.createElement('div');
      rootEl.className = 'gwyt-root gwyt-pill';
      rootEl.setAttribute('role', 'group');
      rootEl.setAttribute('aria-label', 'GWYT GIF tools');

      const mark = doc.createElement('span');
      mark.className = 'gwyt-pill__mark';
      mark.setAttribute('aria-hidden', 'true');
      mark.textContent = 'G';

      const text = doc.createElement('span');
      text.className = 'gwyt-pill__text';

      countEl = doc.createElement('span');
      countEl.className = 'gwyt-pill__count';
      countEl.textContent = '0 GIFs';

      noteEl = doc.createElement('span');
      noteEl.className = 'gwyt-pill__note';
      noteEl.textContent = '';

      text.append(countEl, noteEl);

      jumpBtn = doc.createElement('button');
      jumpBtn.type = 'button';
      jumpBtn.className = 'gwyt-pill__btn gwyt-pill__btn--icon';
      jumpBtn.textContent = 'Next';
      jumpBtn.title = 'Jump to the next GIF comment';
      jumpBtn.setAttribute('aria-label', 'Jump to the next GIF comment');
      jumpBtn.addEventListener('click', () => onJump());

      filterBtn = doc.createElement('button');
      filterBtn.type = 'button';
      filterBtn.className = 'gwyt-pill__btn';
      filterBtn.setAttribute('role', 'switch');
      filterBtn.setAttribute('aria-checked', 'false');
      filterBtn.textContent = 'GIFs only';
      filterBtn.addEventListener('click', () => {
        const next = filterBtn.getAttribute('aria-checked') !== 'true';
        filterBtn.setAttribute('aria-checked', String(next));
        onFilterChange(next);
      });

      const hideBtn = doc.createElement('button');
      hideBtn.type = 'button';
      hideBtn.className = 'gwyt-pill__btn gwyt-pill__btn--quiet';
      hideBtn.textContent = '×';
      hideBtn.title = 'Hide GWYT tools';
      hideBtn.setAttribute('aria-label', 'Hide GWYT tools');
      hideBtn.addEventListener('click', () => onHide());

      rootEl.append(mark, text, jumpBtn, filterBtn, hideBtn);
      return rootEl;
    }

    function mount() {
      if (rootEl && rootEl.isConnected) return;
      const host = doc.body || doc.documentElement;
      if (!host) return;
      build();
      host.appendChild(rootEl);
    }

    function update(state) {
      const config = state || {};
      if (!config.visible) {
        if (rootEl) {
          rootEl.classList.remove('gwyt-pill--visible');
          rootEl.setAttribute('aria-hidden', 'true');
        }
        return;
      }
      mount();
      if (!rootEl) return;

      const count = Number(config.count) || 0;
      countEl.textContent = count === 0 ? 'No GIFs' : count + (count === 1 ? ' GIF' : ' GIFs');
      noteEl.textContent = config.note || '';

      jumpBtn.hidden = count === 0;
      jumpBtn.disabled = count === 0;
      filterBtn.disabled = count === 0;
      filterBtn.setAttribute('aria-checked', String(Boolean(config.filter)));

      rootEl.setAttribute('aria-hidden', 'false');
      rootEl.classList.add('gwyt-pill--visible');
    }

    function destroy() {
      if (rootEl) rootEl.remove();
      rootEl = null;
      countEl = null;
      jumpBtn = null;
      filterBtn = null;
      noteEl = null;
    }

    return { update, destroy, mount };
  }

  GWYT.createOverlay = createOverlay;
})(globalThis);
