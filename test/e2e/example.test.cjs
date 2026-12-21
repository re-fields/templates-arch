const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { test } = require('node:test');
const { createApp } = require('../../dist/infrastructure/app');
const { readConfig } = require('../helpers.cjs');

async function startApp(t, env) {
  const app = await createApp(readConfig(env));
  t.after(() => app.close());
  await app.listen(0, '127.0.0.1');
  return app.getUrl();
}

test('adapts upstream responses and handles upstream failures', async (t) => {
  let reply;
  const upstream = createServer((req, res) => reply(req, res));
  t.after(() => {
    upstream.closeAllConnections();
    return new Promise((resolve) => upstream.close(resolve));
  });
  upstream.listen(0, '127.0.0.1');
  await once(upstream, 'listening');

  const url = await startApp(t, {
    UPSTREAM_URL: 'http://127.0.0.1:' + upstream.address().port + '/internal',
    UPSTREAM_TIMEOUT_MS: '500',
    SWAGGER_ENABLED: 'true',
    LOG_LEVEL: 'silent',
    CORS_ORIGINS: 'https://app.test',
  });
  const docs = await (await fetch(url + '/docs-json')).json();
  assert.ok(docs.paths['/api/v1/example']);

  reply = (req, res) => {
    if (req.url !== '/internal/example') {
      res.writeHead(404).end();
      return;
    }
    res.end(JSON.stringify({ name: 'Exemplo', extra: 'origem' }));
  };
  const route = url + '/api/v1/example';
  const success = await fetch(route);
  assert.equal(success.status, 200);
  assert.deepEqual(await success.json(), { title: 'Exemplo' });

  reply = (req, res) => res.end(JSON.stringify({ name: req.url }));
  const another = await fetch(route + '?search=um%20dois', {
    headers: { 'x-request-id': 'id-42', origin: 'https://app.test' },
  });
  assert.equal(another.headers.get('x-request-id'), 'id-42');
  assert.equal(another.headers.get('access-control-allow-origin'), 'https://app.test');
  assert.deepEqual(await another.json(), { title: '/internal/example?search=um+dois' });
  reply = (req, res) => res.end(JSON.stringify({ name: req.headers['x-request-id'] }));
  const ids = await Promise.all(
    ['request-a', 'request-b', 'invalid id'].map(async (id) => {
      const response = await fetch(route, { headers: { 'x-request-id': id } });
      const received = response.headers.get('x-request-id');
      assert.deepEqual(await response.json(), { title: received });
      return received;
    }),
  );
  assert.deepEqual(ids.slice(0, 2), ['request-a', 'request-b']);
  assert.match(ids[2], /^[a-f0-9-]{36}$/);

  const invalid = await fetch(route + '?search=' + 'a'.repeat(81));
  assert.equal(invalid.status, 400);
  assert.equal((await invalid.json()).code, 'BAD_REQUEST');
  reply = (_req, res) => res.writeHead(503).end('internal details');
  const unavailable = await fetch(route);
  assert.equal(unavailable.status, 502);
  assert.doesNotMatch(await unavailable.text(), /internal details/);

  reply = (_req, res) => res.end('{');
  assert.equal((await fetch(route)).status, 502);

  reply = (_req, res) => res.end(JSON.stringify({ name: 123 }));
  assert.equal((await fetch(route)).status, 502);

  reply = () => {};
  assert.equal((await fetch(route)).status, 504);
});
test('protects the route with authentication and a per-minute limit', async (t) => {
  const url = await startApp(t, {
    UPSTREAM_URL: 'http://127.0.0.1:1/',
    AUTH_ISSUER: 'https://issuer.test',
    AUTH_AUDIENCE: 'test',
    AUTH_JWKS_URI: 'https://issuer.test/keys',
    RATE_LIMIT_PER_MINUTE: '1',
    LOG_LEVEL: 'silent',
  });
  const first = await fetch(url + '/api/v1/example');
  assert.equal(first.status, 401);
  assert.equal(first.headers.get('www-authenticate'), 'Bearer');
  const next = await fetch(url + '/api/v1/example');
  assert.equal(next.status, 429);
  assert.ok(next.headers.get('retry-after'));
});

test('limits each API key separately when configured', async (t) => {
  const url = await startApp(t, {
    UPSTREAM_URL: 'http://127.0.0.1:1/',
    RATE_LIMIT_PER_MINUTE: '1',
    RATE_LIMIT_KEY: 'api-key',
    LOG_LEVEL: 'silent',
  });
  const call = (key) => fetch(url + '/api/v1/example', { headers: { 'x-api-key': key } });
  assert.notEqual((await call('chave-a')).status, 429);
  assert.equal((await call('chave-a')).status, 429);
  assert.notEqual((await call('chave-b')).status, 429);
});
