/*
 * GWYT — error handling.
 *
 * Errors are kept in a small in-memory ring buffer and surfaced in the popup's
 * diagnostics panel. Nothing is ever sent anywhere: that is a privacy promise
 * of the project, not a configuration option.
 */
(function (root) {
  'use strict';

  const GWYT = root.GWYT;

  function describe(error) {
    if (!error) return 'Unknown error';
    if (typeof error === 'string') return error;
    return error.message || String(error);
  }

  function createErrorLog(options) {
    const limit = (options && options.limit) || GWYT.LIMITS.maxErrors;
    const entries = [];

    function report(scope, error, context) {
      const entry = {
        at: new Date().toISOString(),
        scope: String(scope || 'unknown'),
        message: describe(error),
        context: context == null ? '' : String(context).slice(0, 200)
      };
      entries.push(entry);
      while (entries.length > limit) entries.shift();
      /* Local console only, so a developer can see it in DevTools. */
      if (typeof console !== 'undefined' && console.debug) {
        console.debug('[GWYT]', entry.scope + ':', entry.message);
      }
      return entry;
    }

    function wrap(scope, fn, context) {
      return function () {
        try {
          return fn.apply(this, arguments);
        } catch (error) {
          report(scope, error, context);
          return undefined;
        }
      };
    }

    return {
      report,
      wrap,
      list: () => entries.slice(),
      clear: () => {
        entries.length = 0;
      }
    };
  }

  GWYT.createErrorLog = createErrorLog;
})(globalThis);
