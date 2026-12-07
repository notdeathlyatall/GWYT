/*
 * GWYT — GIF composer tools.
 *
 * This module is deliberately small, and deliberately conditional.
 *
 * It looks for YouTube's *own* GIF control inside the comment composer. If one
 * exists, it adds a keyboard shortcut and remembers that the interface is
 * capable. If one does not exist, it never draws a replacement button: on the
 * desktop web client there is no way to submit a GIF attachment, so a button
 * would be a lie (and, since 14 Oct 2026, a guaranteed rejection).
 *
 * It does not hook fetch/XHR, does not edit request bodies, and does not touch
 * authentication, context or attestation data.
 */
(function (root) {
  'use strict';

  const GWYT = root.GWYT;

  function createComposerTools(options) {
    const opts = options || {};
    const doc = opts.document || root.document;
    const errors = opts.errors || GWYT.createErrorLog();
    const onEvidence = typeof opts.onEvidence === 'function' ? opts.onEvidence : function () {};
    const onDismissNotice = typeof opts.onDismissNotice === 'function' ? opts.onDismissNotice : function () {};

    const S = GWYT.SELECTORS;
    let running = false;
    let keyHandler = null;
    let lastEvidence = '';

    function eligibleBoxes() {
      const boxes = GWYT.util.allMatches(doc, S.commentBox);
      return boxes.filter((box) => {
        try {
          /* Video comments and replies only: never community posts, live chat
           * or anything else that merely reuses a comment box. */
          return !box.closest(S.excludedScopes);
        } catch (_) {
          return false;
        }
      });
    }

    function nativeControlIn(box) {
      const control = GWYT.util.firstMatch(box, S.nativeGifAffordance);
      if (!control) return null;
      /* Never treat GWYT's own UI as YouTube's control. */
      if (control.closest('.gwyt-notice, .gwyt-root')) return null;
      if (control === box) return null;
      return control;
    }

    /* The collapsed composer is ytd-comment-simplebox-renderer; YouTube only
     * creates ytd-commentbox once the user opens it. Both count as "a composer
     * is on the page", but only the expanded box can host a notice. */
    function placeholderPresent() {
      return Boolean(GWYT.util.firstMatch(doc, S.composerPlaceholder));
    }

    function read() {
      let nativeGifAffordance = false;
      let composerPresent = false;
      try {
        const boxes = eligibleBoxes();
        composerPresent = boxes.length > 0 || placeholderPresent();
        for (const box of boxes) {
          if (nativeControlIn(box)) {
            nativeGifAffordance = true;
            break;
          }
        }
      } catch (error) {
        errors.report('composer:read', error);
      }
      return { nativeGifAffordance, composerPresent };
    }

    function emitEvidence(force) {
      const evidence = read();
      const key = evidence.nativeGifAffordance + '|' + evidence.composerPresent;
      if (!force && key === lastEvidence) return;
      lastEvidence = key;
      onEvidence(evidence);
    }

    function removeNotice(box) {
      const existing = box.querySelector(':scope > .gwyt-notice, .gwyt-notice');
      if (existing) existing.remove();
    }

    function removeAllNotices() {
      doc.querySelectorAll('.gwyt-notice').forEach((node) => node.remove());
    }

    function buildNotice(box) {
      const notice = doc.createElement('div');
      notice.className = 'gwyt-notice';
      notice.setAttribute('role', 'note');

      const dot = doc.createElement('span');
      dot.className = 'gwyt-notice__dot';
      dot.setAttribute('aria-hidden', 'true');

      const text = doc.createElement('span');
      text.className = 'gwyt-notice__text';
      text.textContent = 'GWYT · desktop YouTube has no GIF picker';
      text.title =
        'YouTube enables GIF comments in its mobile apps, and rejects GIF attachments sent from youtube.com. ' +
        'GWYT will not add a button that cannot submit.';

      const hide = doc.createElement('button');
      hide.type = 'button';
      hide.className = 'gwyt-notice__btn';
      hide.textContent = 'Hide';
      hide.setAttribute('aria-label', 'Hide the GWYT notice');
      const stop = (event) => {
        event.preventDefault();
        event.stopPropagation();
      };
      hide.addEventListener('mousedown', stop);
      hide.addEventListener('click', (event) => {
        stop(event);
        removeAllNotices();
        onDismissNotice();
      });

      notice.append(dot, text, hide);
      return notice;
    }

    function placeNotice(box) {
      if (box.querySelector('.gwyt-notice')) return;
      const footer = box.querySelector(S.composerFooter);
      try {
        /* Sit under the button row rather than inside it: YouTube's footer is a
         * flex row of buttons and a full-width notice would squeeze them. */
        const notice = buildNotice(box);
        if (footer && footer.parentElement) footer.parentElement.insertBefore(notice, footer.nextSibling);
        else box.appendChild(notice);
      } catch (error) {
        errors.report('composer:notice', error);
      }
    }

    function sync(state) {
      const config = state || {};
      const boxes = eligibleBoxes();

      if (!config.enabled || !config.commentsOpen) {
        removeAllNotices();
        return;
      }

      for (const box of boxes) {
        if (nativeControlIn(box)) {
          box.setAttribute('data-gwyt-native-gif', '1');
          removeNotice(box);
          continue;
        }
        box.removeAttribute('data-gwyt-native-gif');
        if (config.showNotice) placeNotice(box);
        else removeNotice(box);
      }

      /* YouTube re-renders boxes; drop notices that no longer sit in one. */
      doc.querySelectorAll('.gwyt-notice').forEach((node) => {
        if (!node.closest('ytd-commentbox')) node.remove();
      });
    }

    function onKeyDown(event) {
      if (!event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.code !== 'KeyG' && event.key !== 'g' && event.key !== 'G') return;
      const active = doc.activeElement;
      const box = active && active.closest ? active.closest('ytd-commentbox') : null;
      if (!box) return;
      const control = nativeControlIn(box);
      /* No native control, no shortcut: GWYT never fakes a submission path. */
      if (!control) return;
      event.preventDefault();
      try {
        control.click();
      } catch (error) {
        errors.report('composer:shortcut', error);
      }
    }

    function start() {
      if (running) return;
      running = true;
      keyHandler = onKeyDown;
      doc.addEventListener('keydown', keyHandler, true);
    }

    function destroy() {
      running = false;
      if (keyHandler) doc.removeEventListener('keydown', keyHandler, true);
      keyHandler = null;
      removeAllNotices();
      doc.querySelectorAll('[data-gwyt-native-gif]').forEach((node) =>
        node.removeAttribute('data-gwyt-native-gif')
      );
      lastEvidence = '';
    }

    function refresh() {
      emitEvidence(true);
    }

    return { start, destroy, read, sync, refresh, isRunning: () => running };
  }

  GWYT.createComposerTools = createComposerTools;
})(globalThis);
