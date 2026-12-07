import test from 'node:test';
import assert from 'node:assert/strict';
import { createEnv, SCRIPTS } from './helpers.mjs';

const env = createEnv({ scripts: SCRIPTS.compatibility });
const GWYT = env.GWYT;

const page = {
  pageType: 'watch',
  videoId: 'dQw4w9WgXcQ',
  shorts: false,
  phase: 'open',
  commentsPresent: true,
  commentsDisabled: false,
  gifCount: 0
};

const pageInfo = {
  clientName: 'WEB',
  clientVersion: '2.20261201.00.00',
  loggedIn: true,
  region: 'DE',
  language: 'en',
  experimentFlags: []
};

function evaluate(overrides = {}) {
  return GWYT.evaluateCompatibility(
    Object.assign(
      {
        settings: Object.assign({}, GWYT.DEFAULTS),
        page: Object.assign({}, page),
        dom: { nativeGifAffordance: false, composerPresent: true },
        pageInfo: Object.assign({}, pageInfo),
        proof: null
      },
      overrides
    )
  );
}

test('disabled extension wins over everything else', () => {
  const result = evaluate({ settings: Object.assign({}, GWYT.DEFAULTS, { enabled: false }) });
  assert.equal(result.verdict, GWYT.VERDICT.DISABLED);
  assert.equal(result.reasonId, 'disabled');
});

test('a page that is not a video is unknown, not unavailable', () => {
  const result = evaluate({ page: Object.assign({}, page, { pageType: 'other' }) });
  assert.equal(result.verdict, GWYT.VERDICT.UNKNOWN);
  assert.equal(result.reasonId, 'not-youtube');
});

test('disabled comments are reported as unavailable', () => {
  const result = evaluate({ page: Object.assign({}, page, { commentsDisabled: true }) });
  assert.equal(result.verdict, GWYT.VERDICT.UNAVAILABLE);
  assert.equal(result.reasonId, 'comments-disabled');
});

test('a real native GIF control makes the feature available', () => {
  const result = evaluate({ dom: { nativeGifAffordance: true, composerPresent: true } });
  assert.equal(result.verdict, GWYT.VERDICT.AVAILABLE);
  assert.equal(result.reasonId, 'native-affordance');
});

test('desktop web client is unavailable, with the dated reason', () => {
  const result = evaluate();
  assert.equal(result.verdict, GWYT.VERDICT.UNAVAILABLE);
  assert.equal(result.reasonId, 'client-gated');
  assert.match(result.detail, /14 October 2026/);
  assert.equal(result.client.label, 'Desktop web');
});

test('mobile web is also gated', () => {
  const result = evaluate({
    pageInfo: Object.assign({}, pageInfo, { clientName: 'MWEB' })
  });
  assert.equal(result.verdict, GWYT.VERDICT.UNAVAILABLE);
  assert.equal(result.reasonId, 'client-gated');
});

test('a native mobile app client is not assumed to work, but is not blocked', () => {
  const result = evaluate({
    pageInfo: Object.assign({}, pageInfo, { clientName: 'ANDROID' })
  });
  assert.equal(result.verdict, GWYT.VERDICT.UNKNOWN);
  assert.equal(result.reasonId, 'unknown-interface');
});

test('recent interface evidence gives a probable verdict', () => {
  const result = evaluate({
    proof: { at: Date.now() - 1000, clientVersion: pageInfo.clientVersion }
  });
  assert.equal(result.verdict, GWYT.VERDICT.PROBABLE);
  assert.equal(result.reasonId, 'runtime-proof');
});

test('stale evidence or a new client version is ignored', () => {
  const stale = evaluate({
    proof: { at: Date.now() - 40 * 24 * 60 * 60 * 1000, clientVersion: pageInfo.clientVersion }
  });
  assert.equal(stale.verdict, GWYT.VERDICT.UNAVAILABLE);

  const otherVersion = evaluate({
    proof: { at: Date.now(), clientVersion: '2.20250101.00.00' }
  });
  assert.equal(otherVersion.verdict, GWYT.VERDICT.UNAVAILABLE);
});

test('unknown clients stay unknown instead of being guessed', () => {
  const result = evaluate({
    pageInfo: Object.assign({}, pageInfo, { clientName: 'SOMETHING_NEW' })
  });
  assert.equal(result.verdict, GWYT.VERDICT.UNKNOWN);
  assert.equal(result.reasonId, 'unknown-interface');
});

test('signed-out accounts are called out explicitly', () => {
  const result = evaluate({
    pageInfo: Object.assign({}, pageInfo, { clientName: 'SOMETHING_NEW', loggedIn: false })
  });
  assert.equal(result.verdict, GWYT.VERDICT.UNKNOWN);
  assert.equal(result.reasonId, 'signed-out');
});

test('a detection failure reports an error verdict, not a guessed one', () => {
  const result = GWYT.failedCompatibility();
  assert.equal(result.verdict, GWYT.VERDICT.ERROR);
  assert.equal(result.reasonId, 'error');
  assert.equal(result.tone, 'warn');
  assert.match(result.detail, /normal YouTube behaviour is unaffected/i);
  assert.equal(result.checks.length, 0);
});

test('every verdict carries a full, explainable checklist', () => {
  const result = evaluate({ page: Object.assign({}, page, { gifCount: 2 }) });
  const ids = Array.from(result.checks, (check) => check.id);
  assert.deepEqual(ids, ['enabled', 'page', 'comments', 'account', 'interface', 'control', 'region', 'viewing']);

  const region = result.checks.find((check) => check.id === 'region');
  assert.equal(region.status, 'unknown');
  assert.match(region.detail, /DE/);
  assert.match(region.detail, /cannot be verified/);

  const viewing = result.checks.find((check) => check.id === 'viewing');
  assert.equal(viewing.status, 'ok');
  assert.match(viewing.detail, /2 GIF comments/);

  assert.equal(result.knowledgeUpdated, GWYT.KNOWLEDGE_UPDATED);
});
