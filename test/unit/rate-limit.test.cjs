const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { rateLimitTracker } = require('../../dist/infrastructure/rate-limit');

test('tracks by IP by default and by hashed API key when configured', () => {
  const req = (headers = {}, ip = '10.0.0.1') => ({ ip, headers, socket: {} });
  const byIp = rateLimitTracker({ rateLimitKey: 'ip', rateLimitHeader: 'x-api-key' });
  assert.equal(byIp(req({ 'x-api-key': 'abc' })), '10.0.0.1');
  assert.equal(byIp({ headers: {}, socket: { remoteAddress: '10.0.0.2' } }), '10.0.0.2');
  assert.equal(byIp({ headers: {} }), 'unknown');

  const byKey = rateLimitTracker({ rateLimitKey: 'api-key', rateLimitHeader: 'x-client-key' });
  const hash = createHash('sha256').update('chave-sintetica').digest('hex');
  assert.equal(byKey(req({ 'x-client-key': 'chave-sintetica' })), 'key:' + hash);
  assert.equal(byKey(req({ 'x-api-key': 'chave-sintetica' })), 'anonymous:10.0.0.1');
  assert.equal(byKey(req({ 'x-client-key': '' })), 'anonymous:10.0.0.1');
});
