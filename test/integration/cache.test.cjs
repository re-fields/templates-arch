const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Redis } = require('ioredis');
const { ReadCache } = require('../../dist/infrastructure/cache');
const { readConfig } = require('../helpers.cjs');
const { Observability } = require('../../dist/infrastructure/observability');

test('isolates cache entries, invalidates and degrades on Redis failures', async (t) => {
  const data = new Map();
  const writes = [];
  const config = readConfig({ LOG_LEVEL: 'silent', REDIS_URL: 'redis://localhost:6379' });
  const log = new Observability(config);
  t.mock.method(Redis.prototype, 'connect', async () => {});
  t.mock.method(Redis.prototype, 'get', async (key) => data.get(key) ?? null);
  t.mock.method(Redis.prototype, 'set', async (key, value, unit, ttl) => {
    data.set(key, value);
    writes.push([unit, ttl]);
  });
  t.mock.method(Redis.prototype, 'del', async (key) => data.delete(key));
  const cache = new ReadCache(config, log);
  t.after(() => cache.onModuleDestroy());
  let calls = 0;
  const load = async () => ++calls;
  const valid = (n) => typeof n === 'number';
  const scope = { operation: 'orders.v1', tenant: 'tenant', subject: 'user', params: 'page=1' };
  const read = (params = {}) => cache.read({ ...scope, ...params }, 30, load, valid);
  assert.equal(await read(), 1);
  assert.equal(await read(), 1);
  assert.deepEqual(writes, [['EX', 30]]);
  assert.equal(await read({ subject: 'second' }), 2);
  assert.equal(await read({ tenant: 'other' }), 3);
  await cache.invalidate(scope);
  assert.equal(await read(), 4);
  await assert.rejects(read({ tenant: '' }), /Escopo/);
  await assert.rejects(cache.read(scope, 0, load, valid), /TTL/);
  for (const key of data.keys()) data.set(key, '{');
  assert.equal(await read(), 5);
  t.mock.method(Redis.prototype, 'get', async () => {
    throw Error('offline');
  });
  t.mock.method(Redis.prototype, 'set', async () => {
    throw Error('offline');
  });
  assert.equal(await read(), 6);
  t.mock.method(Redis.prototype, 'del', async () => {
    throw Error('offline');
  });
  await assert.rejects(cache.invalidate(scope), /offline/);
  const disabled = new ReadCache(readConfig({}), log);
  assert.equal(await disabled.read(scope, 30, load, valid), 7);
});
