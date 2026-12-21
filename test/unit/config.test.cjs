const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readConfig: rawConfig } = require('../../dist/infrastructure/config');
const { readConfig } = require('../helpers.cjs');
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
test('reads and validates circuit breaker options per API', () => {
  const config = readConfig({
    UPSTREAM_URL: 'https://example.test/',
    UPSTREAM_CIRCUIT_ENABLED: 'true',
    ORDERS_API_URL: 'https://example.test/orders',
    ORDERS_API_CIRCUIT_ENABLED: 'true',
    ORDERS_API_CIRCUIT_VOLUME_THRESHOLD: '20',
    ORDERS_API_CIRCUIT_ERROR_PERCENTAGE: '25',
    ORDERS_API_CIRCUIT_WINDOW_MS: '30000',
    ORDERS_API_CIRCUIT_RESET_TIMEOUT_MS: '5000',
    CUSTOMERS_API_URL: 'https://example.test/customers',
    CUSTOMERS_API_CIRCUIT_VOLUME_THRESHOLD: 'invalid',
  });
  assert.deepEqual(config.apis.get('default').circuit, {
    volumeThreshold: 5,
    errorThresholdPercentage: 50,
    windowMs: 10000,
    resetTimeoutMs: 10000,
  });
  assert.deepEqual(config.apis.get('orders').circuit, {
    volumeThreshold: 20,
    errorThresholdPercentage: 25,
    windowMs: 30000,
    resetTimeoutMs: 5000,
  });
  assert.equal(config.apis.get('customers').circuit, undefined);
  for (const [key, value] of [
    ['UPSTREAM_CIRCUIT_ENABLED', 'yes'],
    ['UPSTREAM_CIRCUIT_VOLUME_THRESHOLD', '0'],
    ['UPSTREAM_CIRCUIT_VOLUME_THRESHOLD', '10001'],
    ['UPSTREAM_CIRCUIT_ERROR_PERCENTAGE', '0'],
    ['UPSTREAM_CIRCUIT_ERROR_PERCENTAGE', '101'],
    ['UPSTREAM_CIRCUIT_WINDOW_MS', '99'],
    ['UPSTREAM_CIRCUIT_WINDOW_MS', '3600001'],
    ['UPSTREAM_CIRCUIT_RESET_TIMEOUT_MS', '99'],
    ['UPSTREAM_CIRCUIT_RESET_TIMEOUT_MS', '1.5'],
  ]) {
    assert.throws(
      () =>
        readConfig({
          UPSTREAM_URL: 'https://example.test/',
          UPSTREAM_CIRCUIT_ENABLED: 'true',
          [key]: value,
        }),
      new RegExp(key),
    );
  }
});
test('requires explicit authentication and keeps Swagger off in production', () => {
  const jwt = {
    AUTH_ISSUER: 'https://issuer.test/',
    AUTH_AUDIENCE: 'bff',
    AUTH_JWKS_URI: 'https://issuer.test/keys',
  };
  const production = rawConfig(jwt);
  assert.equal(production.environment, 'production');
  assert.equal(production.swaggerEnabled, false);
  assert.equal(production.auth.audience, 'bff');
  assert.equal(rawConfig({ ...jwt, APP_ENV: 'staging' }).swaggerEnabled, true);
  assert.equal(
    rawConfig({ ...jwt, APP_ENV: 'staging', SWAGGER_ENABLED: 'false' }).swaggerEnabled,
    false,
  );
  const local = rawConfig({ APP_ENV: 'local', AUTH_DISABLED: 'true' });
  assert.equal(local.auth, undefined);
  assert.equal(local.swaggerEnabled, true);
  for (const [env, message] of [
    [{ APP_ENV: 'local' }, /ou AUTH_DISABLED=true/],
    [{}, /ou AUTH_DISABLED=true/],
    [{ AUTH_DISABLED: 'true' }, /AUTH_DISABLED=true não é permitido com APP_ENV=production/],
    [{ ...jwt, SWAGGER_ENABLED: 'true' }, /SWAGGER_ENABLED=true não é permitido/],
    [{ ...jwt, APP_ENV: 'local', AUTH_DISABLED: 'true' }, /não pode ser usado com AUTH_ISSUER/],
    [{ ...jwt, AUTH_ISSUER: 'http://issuer.test' }, /AUTH_ISSUER exige HTTPS/],
    [{ ...jwt, APP_ENV: 'Prod' }, /APP_ENV/],
  ]) {
    assert.throws(() => rawConfig(env), message);
  }
});

test('reads client credentials per API', () => {
  const config = readConfig({
    ORDERS_API_URL: 'https://orders.test/',
    ORDERS_API_TOKEN_URL: 'https://identity.test/token',
    ORDERS_API_CLIENT_ID: 'bff',
    ORDERS_API_CLIENT_SECRET: 'synthetic-secret',
    ORDERS_API_TOKEN_SCOPE: 'orders:read',
    UPSTREAM_URL: 'https://default.test/',
  });
  const credentials = config.apis.get('orders').credentials;
  assert.equal(credentials.tokenUrl.href, 'https://identity.test/token');
  assert.equal(credentials.clientId, 'bff');
  assert.equal(credentials.clientSecret, 'synthetic-secret');
  assert.equal(credentials.scope, 'orders:read');
  assert.equal(credentials.audience, undefined);
  assert.equal(config.apis.get('default').credentials, undefined);
  const base = {
    UPSTREAM_URL: 'https://default.test/',
    UPSTREAM_TOKEN_URL: 'https://identity.test/token',
    UPSTREAM_CLIENT_ID: 'bff',
    UPSTREAM_CLIENT_SECRET: 'synthetic-secret',
  };
  assert.throws(() => readConfig({ ...base, UPSTREAM_CLIENT_SECRET: '' }), /UPSTREAM_CLIENT_SECRET/);
  assert.throws(
    () => readConfig({ ...base, UPSTREAM_TOKEN_URL: 'http://identity.test/token' }),
    /UPSTREAM_TOKEN_URL exige HTTPS/,
  );
  assert.ok(readConfig({ ...base, UPSTREAM_TOKEN_URL: 'http://127.0.0.1:9/token' }));
});

test('reads rate limit and runtime metrics options', () => {
  const defaults = readConfig({});
  assert.equal(defaults.rateLimit, 0);
  assert.equal(defaults.rateLimitKey, 'ip');
  assert.equal(defaults.rateLimitHeader, 'x-api-key');
  assert.equal(defaults.runtimeMetrics, false);
  const custom = readConfig({
    RATE_LIMIT_KEY: 'api-key',
    RATE_LIMIT_API_KEY_HEADER: 'X-Client-Key',
    OTEL_RUNTIME_METRICS_ENABLED: 'true',
  });
  assert.equal(custom.rateLimitKey, 'api-key');
  assert.equal(custom.rateLimitHeader, 'x-client-key');
  assert.equal(custom.runtimeMetrics, true);
  assert.throws(() => readConfig({ RATE_LIMIT_KEY: 'user' }), /RATE_LIMIT_KEY/);
  assert.throws(() => readConfig({ RATE_LIMIT_API_KEY_HEADER: 'x key' }), /RATE_LIMIT_API_KEY_HEADER/);
});
