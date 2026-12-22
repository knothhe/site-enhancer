import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detailFrameRule } from '../utils/x-detail-rule.ts';
const token = ['a'.repeat(8), 'b'.repeat(4), 'c'.repeat(4), 'd'.repeat(4), 'e'.repeat(12)].join('-');
test('frame exception matches only the exact marked request in its originating X tab', () => {
  const { rule, url } = detailFrameRule(42, 'https://x.com/home', 'https://x.com/alice/status/123', token);
  assert.equal(url, `https://x.com/alice/status/123?__se_detail=${token}&lang=en`);
  assert.deepEqual(rule.condition, { urlFilter: `|${url}|`, initiatorDomains: ['x.com'], tabIds: [42], resourceTypes: ['sub_frame'] });
  assert.deepEqual(rule.action.responseHeaders, [{ header: 'x-frame-options', operation: 'set', value: 'SAMEORIGIN' }]);
});
test('frame exception supports same-origin detail routes including profiles and query parameters', () => {
  const profile = detailFrameRule(42, 'https://x.com/home', 'https://x.com/alice', token);
  assert.equal(profile.url, `https://x.com/alice?__se_detail=${token}&lang=en`);
  assert.deepEqual(profile.rule.condition, { urlFilter: `|${profile.url}|`, initiatorDomains: ['x.com'], tabIds: [42], resourceTypes: ['sub_frame'] });

  const tabRoute = detailFrameRule(42, 'https://x.com/home', 'https://x.com/alice/with_replies?tab=posts', token, 'zh');
  assert.equal(tabRoute.url, `https://x.com/alice/with_replies?tab=posts&__se_detail=${token}&lang=zh`);
});
test('rejects external origins, excluded routes, reserved token injection and malformed senders', () => {
  for (const href of [
    'https://evil.test/alice/status/123',
    'https://twitter.com/alice/status/123',
    'https://x.com/',
    'https://x.com/home',
    'https://x.com/settings/profile',
    'https://x.com/messages',
    'https://x.com/i/grok',
    'https://x.com/alice/status/123?__se_detail=other',
    'https://x.com/alice/status/123#foo',
  ]) {
    assert.throws(() => detailFrameRule(42, 'https://x.com/home', href, token));
  }
  for (const origin of ['https://notx.com/home', 'https://x.com.evil.test/home', 'http://x.com/home']) {
    assert.throws(() => detailFrameRule(42, origin, 'https://x.com/alice/status/123', token));
  }
  assert.throws(() => detailFrameRule(-1, 'https://x.com/home', 'https://x.com/alice/status/123', token));
  assert.throws(() => detailFrameRule(42, 'https://x.com/home', 'https://x.com/alice/status/123', '*'));
});
test('preserves the page language while bypassing the cached X service-worker shell', () => {
  assert.ok(detailFrameRule(42, 'https://x.com/home', 'https://x.com/alice/status/123', token, 'zh').url.endsWith('&lang=zh'));
  assert.throws(() => detailFrameRule(42, 'https://x.com/home', 'https://x.com/alice/status/123', token, 'zh&other=1'));
});
