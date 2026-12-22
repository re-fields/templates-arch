const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { UpstreamClient } = require('../../dist/infrastructure/http/upstream.client');
const { ServiceTokens } = require('../../dist/infrastructure/http/service-token');
const { readConfig } = require('../helpers.cjs');

async function serve(t, handler) {
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    handler(req, res, body);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  });
  return 'http://127.0.0.1:' + server.address().port + '/';
}

const json = (res, body, status = 200) => res.writeHead(status).end(JSON.stringify(body));

async function setup(t, issue, { timeout = '1000' } = {}) {
  const identity = { requests: [] };
  const tokenUrl = await serve(t, (req, res, body) => {
    identity.requests.push({ authorization: req.headers.authorization, body });
    issue(res, identity.requests.length);
  });
  const origin = { requests: [], reply: (_req, res) => json(res, { ok: true }) };
  const originUrl = await serve(t, (req, res) => {
    origin.requests.push(req.headers.authorization);
    origin.reply(req, res);
  });
  const client = new UpstreamClient(
    readConfig({
      LOG_LEVEL: 'silent',
      ORDERS_API_URL: originUrl,
      ORDERS_API_TIMEOUT_MS: timeout,
      ORDERS_API_TOKEN_URL: tokenUrl + 'token',
      ORDERS_API_CLIENT_ID: 'bff client',
      ORDERS_API_CLIENT_SECRET: 's3cr:et',
      ORDERS_API_TOKEN_SCOPE: 'orders:read',
      ORDERS_API_TOKEN_AUDIENCE: 'orders-api',
      UPSTREAM_URL: originUrl,
    }),
  );
  return { identity, origin, client };
}

test('sends a cached client-credentials token to the configured origin only', async (t) => {
  const { identity, origin, client } = await setup(t, (res, n) =>
    json(res, { access_token: 'token-' + n, token_type: 'Bearer', expires_in: 300 }),
  );

  const results = await Promise.all([1, 2, 3].map(() => client.getJson('orders', 'orders')));
  assert.deepEqual(results, [{ ok: true }, { ok: true }, { ok: true }]);
  await client.getJson('orders', 'orders');
  await client.getJson('public');

  assert.equal(identity.requests.length, 1);
  const [{ authorization, body }] = identity.requests;
  assert.equal(
    Buffer.from(authorization.replace('Basic ', ''), 'base64').toString(),
    'bff%20client:s3cr%3Aet',
  );
  assert.deepEqual(Object.fromEntries(new URLSearchParams(body)), {
    grant_type: 'client_credentials',
    scope: 'orders:read',
    audience: 'orders-api',
  });
  assert.deepEqual(origin.requests, [
    'Bearer token-1',
    'Bearer token-1',
    'Bearer token-1',
    'Bearer token-1',
    undefined,
  ]);
});

test('renews the token once when the origin answers 401', async (t) => {
  const { identity, origin, client } = await setup(t, (res, n) =>
    json(res, { access_token: 'token-' + n, expires_in: 300 }),
  );
  origin.reply = (req, res) =>
    req.headers.authorization === 'Bearer token-1' ? res.writeHead(401).end() : json(res, { ok: 2 });
  assert.deepEqual(await client.request('POST', 'orders', { api: 'orders', body: {} }), { ok: 2 });
  assert.deepEqual(origin.requests, ['Bearer token-1', 'Bearer token-2']);

  origin.reply = (_req, res) => res.writeHead(401).end();
  await assert.rejects(client.getJson('orders', 'orders'), {
    name: 'BadGatewayException',
    message: 'Serviço de origem indisponível',
  });
  assert.equal(identity.requests.length, 3);
  assert.equal(origin.requests.length, 4);
});

test('maps token endpoint failures to 502 without calling the origin', async (t) => {
  const responses = [
    (res) => res.writeHead(500).end(),
    (res) => res.end('{'),
    (res) => json(res, { token_type: 'Bearer' }),
    (res) => json(res, { access_token: 'x', token_type: 'mac' }),
    (res) => json(res, { access_token: 'x', expires_in: -1 }),
  ];
  const { origin, client } = await setup(t, (res, n) => responses[n - 1](res));
  for (let i = 0; i < responses.length; i++) {
    await assert.rejects(client.getJson('orders', 'orders'), {
      name: 'BadGatewayException',
      message: 'Credencial de serviço indisponível',
    });
  }
  assert.equal(origin.requests.length, 0);
});

test('applies the origin deadline while waiting for the token', async (t) => {
  const { origin, client } = await setup(t, () => {}, { timeout: '150' });
  await assert.rejects(client.getJson('orders', 'orders'), { name: 'GatewayTimeoutException' });
  assert.equal(origin.requests.length, 0);
});

test('refreshes the token before it expires', async (t) => {
  let issued = 0;
  const url = await serve(t, (_req, res) =>
    json(res, { access_token: 'token-' + ++issued, expires_in: issued === 1 ? 100 : undefined }),
  );
  let now = 0;
  const tokens = new ServiceTokens(() => now);
  const credentials = { tokenUrl: new URL(url), clientId: 'id', clientSecret: 'secret' };
  assert.equal(await tokens.get('api', credentials, 1000), 'token-1');
  now = 89999;
  assert.equal(await tokens.get('api', credentials, 1000), 'token-1');
  now = 90000;
  assert.equal(await tokens.get('api', credentials, 1000), 'token-2');
  now += 53999;
  assert.equal(await tokens.get('api', credentials, 1000), 'token-2');
  now += 1;
  assert.equal(await tokens.get('api', credentials, 1000), 'token-3');
  tokens.invalidate('api', 'outro');
  assert.equal(await tokens.get('api', credentials, 1000), 'token-3');
  tokens.invalidate('api', 'token-3');
  assert.equal(await tokens.get('api', credentials, 1000), 'token-4');
  await assert.rejects(
    tokens.get('other', { ...credentials, tokenUrl: new URL('http://127.0.0.1:1/') }, 1000),
    { name: 'Error', message: 'Falha ao obter credencial de serviço' },
  );
});
