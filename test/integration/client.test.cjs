const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { UpstreamClient } = require('../../dist/infrastructure/http/upstream.client');
const { readConfig } = require('../../dist/infrastructure/config');

test('rejects calls when the upstream URL is missing', async () => {
  const client = new UpstreamClient(readConfig({}));

  await assert.rejects(client.getJson('example'), {
    name: 'BadGatewayException',
    message: 'Serviço de origem não configurado',
  });
});

test('uses the correct origin, query, JSON body and method', async (t) => {
  let attempts = 0;
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    if (req.url === '/orders/empty') return res.writeHead(204).end();
    if (req.url === '/orders/bad') return res.end('{');
    if (req.url === '/orders/unavailable') {
      attempts++;
      return res.writeHead(503).end();
    }
    res.end(JSON.stringify({ method: req.method, url: req.url, body }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port;
  const client = new UpstreamClient(
    readConfig({
      ORDERS_API_URL: base + '/orders',
      ORDERS_API_RETRIES: '1',
      UPSTREAM_URL: base,
      LOG_LEVEL: 'silent',
    }),
  );
  assert.equal((await client.getJson('test')).url, '/test');
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    const result = await client.request(method, 'item', {
      api: 'orders',
      query: { a: 'x y' },
      body: { id: 5 },
    });
    assert.deepEqual(result, { method, url: '/orders/item?a=x+y', body: '{"id":5}' });
  }
  assert.equal(await client.getJson('empty', 'orders'), undefined);
  for (const path of ['bad', '../bad', '/bad', 'https://example.test']) {
    await assert.rejects(client.getJson(path, 'orders'), { name: 'BadGatewayException' });
  }
  await assert.rejects(client.getJson('unavailable', 'orders'), { name: 'BadGatewayException' });
  assert.equal(attempts, 2);
  await assert.rejects(client.request('POST', 'unavailable', { api: 'orders' }));
  assert.equal(attempts, 3);
  const guarded = new UpstreamClient(
    readConfig({
      UPSTREAM_URL: base + '/orders',
      UPSTREAM_CIRCUIT_ENABLED: 'true',
      LOG_LEVEL: 'silent',
    }),
  );
  t.after(() => guarded.onModuleDestroy());
  for (let i = 0; i < 5; i++)
    await assert.rejects(guarded.getJson('unavailable'), { name: 'BadGatewayException' });
  await assert.rejects(guarded.getJson('unavailable'), { name: 'ServiceUnavailableException' });
  assert.equal(attempts, 8);
});
