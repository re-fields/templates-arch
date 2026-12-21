const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readConfig } = require('../../dist/infrastructure/config');
test('validates optional integrations before startup', () => {
  for (const [key, value] of Object.entries({
    PORT: '0',
    UPSTREAM_TIMEOUT_MS: '-1',
    UPSTREAM_URL: 'ftp://localhost',
    SWAGGER_ENABLED: 'yes',
    AUTH_ISSUER: 'missing',
    REDIS_URL: 'invalid',
    ORDERS_API_URL: 'http://user@localhost',
    LOG_LEVEL: 'invalid',
    CORS_ORIGINS: 'http://localhost/path',
    SERVICE_NAME: 'bad name',
    RATE_LIMIT_PER_MINUTE: '0.2',
    DEFAULT_API_URL: 'http://localhost',
  })) {
    assert.throws(
      () => readConfig({ [key]: value }),
      new RegExp(key === 'DEFAULT_API_URL' ? 'UPSTREAM_URL' : key),
    );
  }
  assert.throws(
    () => readConfig({ UPSTREAM_URL: 'http://localhost', UPSTREAM_RETRIES: '4' }),
    /RETRIES/,
  );
  assert.throws(
    () =>
      readConfig({
        AUTH_ISSUER: 'http://example.test',
        AUTH_AUDIENCE: 'bff',
        AUTH_JWKS_URI: 'https://example.test/keys',
      }),
    /HTTPS/,
  );
});
test('isolates per-API options', () => {
  const config = readConfig({
    ORDERS_API_URL: 'https://example.test/abc',
    ORDERS_API_TIMEOUT_MS: '999',
    CUSTOMERS_API_URL: 'https://example.test/',
    ORDERS_API_RETRIES: '1',
  });
  assert.equal(config.apis.get('orders').url.pathname, '/abc/');
  assert.equal(config.apis.get('orders').timeoutMs, 999);
  assert.equal(config.apis.get('customers').timeoutMs, 3000);
  assert.equal(config.apis.get('orders').retries, 1);
  assert.equal(config.apis.get('customers').retries, 0);
  assert.equal(config.port, 3000);
});
