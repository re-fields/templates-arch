const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter, once } = require('node:events');
const { createServer } = require('node:http');
const { setTimeout: delay } = require('node:timers/promises');
const { UpstreamClient } = require('../../dist/infrastructure/http/upstream.client');
const { readConfig } = require('../helpers.cjs');
const { Observability } = require('../../dist/infrastructure/observability');

async function origin(t) {
  const state = { calls: 0, reply: (_req, res) => res.end('{}') };
  const server = createServer((req, res) => {
    state.calls++;
    state.reply(req, res);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  });
  state.url = 'http://127.0.0.1:' + server.address().port + '/';
  return state;
}

function client(t, env) {
  const config = readConfig({ LOG_LEVEL: 'silent', ...env });
  const monitoring = new Observability(config);
  const upstream = new UpstreamClient(config, monitoring);
  t.after(() => upstream.onModuleDestroy());
  return { upstream, monitoring };
}

const fail = (status) => (_req, res) => res.writeHead(status).end();

test('opens after the configured volume, rejects without calling the origin and recovers', async (t) => {
  const state = await origin(t);
  const { upstream } = client(t, {
    UPSTREAM_URL: state.url,
    UPSTREAM_CIRCUIT_ENABLED: 'true',
    UPSTREAM_CIRCUIT_VOLUME_THRESHOLD: '3',
    UPSTREAM_CIRCUIT_ERROR_PERCENTAGE: '60',
    UPSTREAM_CIRCUIT_RESET_TIMEOUT_MS: '200',
  });

  state.reply = fail(503);
  for (let i = 0; i < 2; i++)
    await assert.rejects(upstream.getJson('item'), { name: 'BadGatewayException' });
  state.reply = (_req, res) => res.end('{"ok":true}');
  assert.deepEqual(await upstream.getJson('item'), { ok: true });
  assert.equal(state.calls, 3);

  state.reply = fail(500);
  await assert.rejects(upstream.getJson('item'), { name: 'BadGatewayException' });
  assert.equal(state.calls, 4);
  await assert.rejects(upstream.getJson('item'), { name: 'ServiceUnavailableException' });
  assert.equal(state.calls, 4);

  await delay(250);
  state.reply = (_req, res) => res.end('{"ok":true}');
  assert.deepEqual(await upstream.getJson('item'), { ok: true });
  assert.deepEqual(await upstream.getJson('item'), { ok: true });
  assert.equal(state.calls, 6);
});

test('reopens when the half-open attempt fails', async (t) => {
  const state = await origin(t);
  const { upstream } = client(t, {
    UPSTREAM_URL: state.url,
    UPSTREAM_CIRCUIT_ENABLED: 'true',
    UPSTREAM_CIRCUIT_VOLUME_THRESHOLD: '1',
    UPSTREAM_CIRCUIT_RESET_TIMEOUT_MS: '150',
  });
  state.reply = fail(502);
  await assert.rejects(upstream.getJson('item'), { name: 'BadGatewayException' });
  await assert.rejects(upstream.getJson('item'), { name: 'ServiceUnavailableException' });
  await delay(200);
  await assert.rejects(upstream.getJson('item'), { name: 'BadGatewayException' });
  await assert.rejects(upstream.getJson('item'), { name: 'ServiceUnavailableException' });
  assert.equal(state.calls, 2);
});

test('forgets failures outside the configured window', async (t) => {
  const state = await origin(t);
  const { upstream } = client(t, {
    UPSTREAM_URL: state.url,
    UPSTREAM_CIRCUIT_ENABLED: 'true',
    UPSTREAM_CIRCUIT_VOLUME_THRESHOLD: '2',
    UPSTREAM_CIRCUIT_WINDOW_MS: '200',
  });
  state.reply = fail(503);
  await assert.rejects(upstream.getJson('item'), { name: 'BadGatewayException' });
  await delay(300);
  await assert.rejects(upstream.getJson('item'), { name: 'BadGatewayException' });
  await assert.rejects(upstream.getJson('item'), { name: 'BadGatewayException' });
  await assert.rejects(upstream.getJson('item'), { name: 'ServiceUnavailableException' });
  assert.equal(state.calls, 3);
});

test('counts timeouts but ignores client errors and consumer disconnects', async (t) => {
  const state = await origin(t);
  const { upstream, monitoring } = client(t, {
    UPSTREAM_URL: state.url,
    UPSTREAM_TIMEOUT_MS: '100',
    UPSTREAM_CIRCUIT_ENABLED: 'true',
    UPSTREAM_CIRCUIT_VOLUME_THRESHOLD: '1',
    UPSTREAM_CIRCUIT_ERROR_PERCENTAGE: '1',
    UPSTREAM_CIRCUIT_RESET_TIMEOUT_MS: '60000',
  });

  state.reply = fail(404);
  for (let i = 0; i < 3; i++)
    await assert.rejects(upstream.getJson('item'), { name: 'BadGatewayException' });

  state.reply = () => {};
  const res = Object.assign(new EventEmitter(), {
    statusCode: 200,
    writableFinished: false,
    setHeader() {},
  });
  let pending;
  monitoring.middleware({ method: 'GET', get: () => undefined }, res, () => {
    pending = upstream.getJson('item');
  });
  await delay(30);
  res.emit('close');
  await assert.rejects(pending, { name: 'BadGatewayException' });

  state.reply = (_req, res) => res.end('{"ok":true}');
  assert.deepEqual(await upstream.getJson('item'), { ok: true });

  state.reply = () => {};
  await assert.rejects(upstream.getJson('item'), { name: 'GatewayTimeoutException' });
  await assert.rejects(upstream.getJson('item'), { name: 'ServiceUnavailableException' });
  assert.equal(state.calls, 6);
});

test('counts a timeout that expires during the retry backoff', async (t) => {
  const state = await origin(t);
  const { upstream } = client(t, {
    UPSTREAM_URL: state.url,
    UPSTREAM_TIMEOUT_MS: '100',
    UPSTREAM_RETRIES: '3',
    UPSTREAM_CIRCUIT_ENABLED: 'true',
    UPSTREAM_CIRCUIT_VOLUME_THRESHOLD: '1',
    UPSTREAM_CIRCUIT_RESET_TIMEOUT_MS: '60000',
  });
  state.reply = fail(503);
  await assert.rejects(upstream.getJson('item'), { name: 'GatewayTimeoutException' });
  const calls = state.calls;
  await assert.rejects(upstream.getJson('item'), { name: 'ServiceUnavailableException' });
  assert.equal(state.calls, calls);
});
