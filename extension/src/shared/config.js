/*
 * GWYT — GIF Web YouTube
 * Shared configuration, selectors and the compatibility knowledge base.
 *
 * Classic (non-module) script on purpose: the same file is loaded by the
 * service worker, the content scripts and the popup, so there is exactly one
 * source of truth for version, storage keys and page selectors.
 */
(function (root) {
  'use strict';

  const GWYT = (root.GWYT = root.GWYT || {});

  GWYT.VERSION = '1.0.0';

  /* Date the compatibility knowledge base below was last checked against
   * public reports. Surfaced in the popup so the claim stays falsifiable. */
  GWYT.KNOWLEDGE_UPDATED = '2026-12-07';

  /* Primary public evidence for the desktop restriction. */
  GWYT.SOURCES = Object.freeze({
    desktopBlock: 'https://github.com/rayytor/desktop_gifs/issues/93',
    apiImageUrl: 'https://developers.google.com/youtube/v3/docs/comments'
  });

  /* Verdict vocabulary. Kept deliberately small so the UI cannot overclaim. */
  GWYT.VERDICT = Object.freeze({
    DISABLED: 'disabled',
    AVAILABLE: 'available',
    PROBABLE: 'probable',
    UNAVAILABLE: 'unavailable',
    UNKNOWN: 'unknown',
    ERROR: 'error'
  });

  /* Lifecycle of the comment section. The compatibility layer only ever acts
   * in OPEN or FOCUSED; everything else is plain, untouched YouTube. */
  GWYT.PHASE = Object.freeze({
    ABSENT: 'absent',
    PRESENT: 'present',
    OPEN: 'open',
    FOCUSED: 'focused'
  });

  /*
   * One entry per outcome. `tone` drives colour only; `title`/`detail` are the
   * user-visible explanation and are intentionally specific, so a user can
   * tell "YouTube does not support this" apart from "GWYT broke".
   */
  GWYT.REASONS = Object.freeze({
    disabled: {
      title: 'GWYT is off',
      detail: 'Turn GWYT on to inspect this page. Nothing is injected while it is off.',
      tone: 'neutral'
    },
    'not-youtube': {
      title: 'Not a YouTube video page',
      detail: 'Open a video or Short on youtube.com to check compatibility.',
      tone: 'neutral'
    },
    'comments-disabled': {
      title: 'Comments are turned off',
      detail: 'This video has comments disabled, so no comment interface — GIF or text — is available.',
      tone: 'warn'
    },
    'signed-out': {
      title: 'Not signed in',
      detail: 'GIF comments are tied to your account. Sign in to YouTube to check account-level access.',
      tone: 'warn'
    },
    'native-affordance': {
      title: 'GIF interface detected',
      detail: 'This YouTube interface exposes its own GIF control. GWYT stays out of the way and only adds conveniences around it.',
      tone: 'good'
    },
    'runtime-proof': {
      title: 'GIF control seen earlier',
      detail: 'GWYT observed a native GIF control on this interface version before. No composer with that control is open right now.',
      tone: 'good'
    },
    'client-gated': {
      title: 'Not available on desktop web',
      detail:
        'YouTube enables the GIF picker in its mobile apps only. Since 14 October 2026 it also rejects GIF attachments sent by youtube.com, ' +
        'so GWYT does not add a GIF button it could not submit.',
      tone: 'warn'
    },
    'unknown-interface': {
      title: 'Interface not confirmed',
      detail:
        'No GIF control was found and this client is not in the knowledge base. GWYT will not invent one; it keeps watching for a real control.',
      tone: 'unknown'
    },
    error: {
      title: 'Detection error',
      detail: 'GWYT hit an unexpected page structure. Normal YouTube behaviour is unaffected; see diagnostics.',
      tone: 'warn'
    }
  });

  /*
   * Client knowledge base.
   *
   * `posting` describes whether that client can be expected to submit a GIF
   * comment. This is intentionally conservative: 'no' is recorded only where
   * there is public evidence, everything else stays 'unknown' and is resolved
   * from the live interface instead of being assumed.
   */
  GWYT.CLIENT_KNOWLEDGE = Object.freeze([
    { match: /^WEB$/, label: 'Desktop web', posting: 'no', since: '2026-10-14' },
    { match: /^MWEB$/, label: 'Mobile web', posting: 'no', since: '2026-10-14' },
    { match: /^WEB_MOBILE$/, label: 'Mobile web', posting: 'no', since: '2026-10-14' },
    { match: /^WEB_KIDS$/, label: 'YouTube Kids web', posting: 'no', since: '2026-10-14' },
    { match: /^(ANDROID|IOS|IOS_MESSAGES_EXTENSION)$/, label: 'Native mobile app', posting: 'yes', since: '2026-09-23' },
    { match: /^(TVHTML5|TVHTML5_SIMPLY_EMBEDDED_PLAYER)$/, label: 'TV client', posting: 'unknown', since: null }
  ]);

  /* Page selectors. Every entry is a fallback chain: YouTube renames things,
   * so code always asks for "the first of these that exists". */
  GWYT.SELECTORS = Object.freeze({
    commentsContainer: [
      'ytd-comments#comments',
      'ytd-comments',
      'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-comments-section"] ytd-comments',
      '#comments'
    ],
    commentThread: ['ytd-comment-thread-renderer', 'ytd-comment-renderer', 'ytd-comment-view-model'],
    commentBox: ['ytd-commentbox'],
    /* Collapsed composer: YouTube renders ytd-commentbox only after the user
     * opens it, so the placeholder is the only composer marker on page load. */
    composerPlaceholder: ['ytd-comment-simplebox-renderer', '#simplebox-placeholder'],
    composerFooter: '#footer',
    composerEditable: '#contenteditable-root, #contenteditable',
    nativeGifAffordance: [
      '#gif-button',
      'ytd-commentbox button[aria-label*="GIF"]',
      'ytd-commentbox [role="button"][aria-label*="GIF"]',
      'ytd-commentbox [title*="GIF"]'
    ],
    avatar: [
      '#author-thumbnail',
      'yt-img-shadow#author-thumbnail',
      '#avatar',
      '#author-thumbnail img',
      'ytd-comment-renderer #author-thumbnail'
    ].join(', '),
    attachmentHost: '#content-text, yt-attributed-string, #expander-contents, #content',
    /* Surfaces that look like comment boxes but are not video comments. */
    excludedScopes: 'ytd-backstage-post-dialog-renderer, ytd-post-dialog, yt-live-chat-renderer, #chat'
  });

  GWYT.PATTERNS = Object.freeze({
    watch: /^\/watch\b/,
    shorts: /^\/shorts\//,
    videoId: /(?:^|[?&])v=([A-Za-z0-9_-]{6,})/,
    shortsId: /^\/shorts\/([A-Za-z0-9_-]{6,})/,
    gifSource: /(?:^|[/.])(?:media\.)?tenor\.com|giphy\.com|\.gif(?:$|[?#])/i,
    /* Inline comment emoji are <img> elements on YouTube's own asset path.
     * They are never attachments and must not consume the scan budget. */
    emojiImage: /\/s\/(?:gaming\/)?emoji\/|emoji_u[0-9a-f]{2,}/i,
    commentsOffText: /comments are (?:turned )?off|comments are disabled|comments are paused/i
  });

  GWYT.LIMITS = Object.freeze({
    mutationDebounceMs: 160,
    commentScanDebounceMs: 260,
    probeThrottleMs: 750,
    maxErrors: 20,
    maxScanNodes: 400
  });

  GWYT.DEFAULTS = Object.freeze({
    enabled: true,
    showFloatingTools: true,
    showComposerNotice: true
  });

  GWYT.STORAGE_KEY = 'gwyt:settings';
  GWYT.PROOF_KEY = 'gwyt:proof';

  GWYT.MESSAGE = Object.freeze({
    popupStatus: 'gwyt:popup-status',
    statusBroadcast: 'gwyt:status',
    settingsChanged: 'gwyt:settings-changed',
    pageInfo: 'gwyt-page-bridge',
    requestPageInfo: 'gwyt-request-page-info'
  });
})(globalThis);
