/*
 * GWYT — compatibility manager.
 *
 * Pure evaluation: page facts in, verdict out. Keeping it pure is what lets
 * the popup explain *why* something is unavailable, and what makes the rules
 * testable without a browser.
 *
 * Rule of the project: a verdict of AVAILABLE requires a control that really
 * exists in the interface. Everything else is reported honestly.
 */
(function (root) {
  'use strict';

  const GWYT = root.GWYT;

  const PROOF_TTL_MS = 30 * 24 * 60 * 60 * 1000;

  function clientKnowledge(clientName) {
    if (!clientName) return { label: 'Unknown client', posting: 'unknown', since: null, match: null };
    for (const entry of GWYT.CLIENT_KNOWLEDGE) {
      if (entry.match.test(clientName)) {
        return { label: entry.label, posting: entry.posting, since: entry.since, match: clientName };
      }
    }
    return { label: clientName, posting: 'unknown', since: null, match: clientName };
  }

  function proofIsUsable(proof, pageInfo, now) {
    if (!proof || typeof proof !== 'object') return false;
    if (!proof.at || typeof proof.at !== 'number') return false;
    if (now - proof.at > PROOF_TTL_MS) return false;
    /* A YouTube client update can change everything, so an old observation is
     * only trusted for the same interface version. */
    return Boolean(pageInfo && pageInfo.clientVersion && proof.clientVersion === pageInfo.clientVersion);
  }

  function evaluateCompatibility(input) {
    const settings = (input && input.settings) || GWYT.DEFAULTS;
    const page = (input && input.page) || {};
    const dom = (input && input.dom) || {};
    const info = (input && input.pageInfo) || null;
    const proof = (input && input.proof) || null;
    const now = (input && input.now) || Date.now();
    const knowledge = clientKnowledge(info && info.clientName);
    const checks = [];

    function check(id, label, status, detail) {
      checks.push({ id, label, status, detail: detail || '' });
    }

    check(
      'enabled',
      'Extension',
      settings.enabled ? 'ok' : 'warn',
      settings.enabled ? 'GWYT is active on this page.' : 'GWYT is turned off.'
    );

    const isVideoPage = page.pageType === 'watch' || page.pageType === 'shorts';
    check(
      'page',
      'Page',
      isVideoPage ? 'ok' : 'unknown',
      isVideoPage ? (page.shorts ? 'Short' : 'Video') + (page.videoId ? ' · ' + page.videoId : '') : 'Not a video or Short.'
    );

    check(
      'comments',
      'Comment section',
      page.commentsDisabled ? 'fail' : page.commentsPresent ? 'ok' : 'warn',
      page.commentsDisabled
        ? 'Comments are turned off for this video.'
        : page.commentsPresent
          ? 'Present · ' + page.phase + '.'
          : 'Not on the page yet.'
    );

    check(
      'account',
      'Account',
      info && info.loggedIn === true ? 'ok' : info && info.loggedIn === false ? 'warn' : 'unknown',
      info && info.loggedIn === true
        ? 'Signed in.'
        : info && info.loggedIn === false
          ? 'Signed out — account-level GIF access cannot be checked.'
          : 'Sign-in state not readable yet.'
    );

    check(
      'interface',
      'Interface',
      dom.nativeGifAffordance ? 'ok' : knowledge.posting === 'no' ? 'fail' : 'unknown',
      (info && info.clientName ? info.clientName : 'Unknown client') +
        (info && info.clientVersion ? ' ' + info.clientVersion : '') +
        ' · ' +
        knowledge.label
    );

    check(
      'control',
      'GIF control',
      dom.nativeGifAffordance ? 'ok' : 'unknown',
      dom.nativeGifAffordance
        ? 'A GIF control exists in the comment composer.'
        : 'No GIF control in the composer. GWYT does not add a replacement.'
    );

    check(
      'region',
      'Region',
      'unknown',
      info && info.region
        ? 'Reported as ' + info.region + '. YouTube publishes no region allowlist, so this cannot be verified locally.'
        : 'Region not readable yet.'
    );

    check(
      'viewing',
      'GIF comments visible',
      page.gifCount > 0 ? 'ok' : 'unknown',
      page.gifCount > 0
        ? page.gifCount + ' GIF comment' + (page.gifCount === 1 ? '' : 's') + ' detected on this page.'
        : 'None detected — either there are none, or their attachment is not exposed in the DOM.'
    );

    function result(verdict, reasonId) {
      const reason = GWYT.REASONS[reasonId] || GWYT.REASONS['unknown-interface'];
      return {
        verdict,
        reasonId,
        title: reason.title,
        detail: reason.detail,
        tone: reason.tone,
        checks,
        client: { name: info && info.clientName ? info.clientName : null, label: knowledge.label },
        knowledgeUpdated: GWYT.KNOWLEDGE_UPDATED
      };
    }

    if (!settings.enabled) return result(GWYT.VERDICT.DISABLED, 'disabled');
    if (!isVideoPage) return result(GWYT.VERDICT.UNKNOWN, 'not-youtube');
    if (page.commentsDisabled) return result(GWYT.VERDICT.UNAVAILABLE, 'comments-disabled');
    if (dom.nativeGifAffordance) return result(GWYT.VERDICT.AVAILABLE, 'native-affordance');
    if (proofIsUsable(proof, info, now)) return result(GWYT.VERDICT.PROBABLE, 'runtime-proof');
    if (knowledge.posting === 'no') return result(GWYT.VERDICT.UNAVAILABLE, 'client-gated');
    if (info && info.loggedIn === false) return result(GWYT.VERDICT.UNKNOWN, 'signed-out');
    return result(GWYT.VERDICT.UNKNOWN, 'unknown-interface');
  }

  /* Used when detection itself throws: the page is untouched, but the popup
   * must say the answer is unknown rather than invent one. */
  function failedCompatibility() {
    const reason = GWYT.REASONS.error;
    return {
      verdict: GWYT.VERDICT.ERROR,
      reasonId: 'error',
      title: reason.title,
      detail: reason.detail,
      tone: reason.tone,
      checks: [],
      client: { name: null, label: 'Unknown client' },
      knowledgeUpdated: GWYT.KNOWLEDGE_UPDATED
    };
  }

  GWYT.evaluateCompatibility = evaluateCompatibility;
  GWYT.failedCompatibility = failedCompatibility;
  GWYT.compatibility = { evaluate: evaluateCompatibility, failed: failedCompatibility, clientKnowledge, proofIsUsable };
})(globalThis);
