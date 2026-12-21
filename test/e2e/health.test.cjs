const assert = require('node:assert/strict');

const { test } = require('node:test');
const { createApp } = require('../../dist/infrastructure/app');
const { readConfig } = require('../../dist/infrastructure/config');

async function startApp(t, env) {
  const app = await createApp(readConfig(env));
  t.after(() => app.close());
  await app.listen(0, '127.0.0.1');
  return app.getUrl();
}

test('starts without an upstream and exposes only the configured routes', async (t) => {
  const url = await startApp(t, { LOG_LEVEL: 'silent' });
  assert.equal((await fetch(url + '/api/v1/ready')).status, 200);
  const health = await fetch(url + '/api/v1/health-check');
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { message: 'OK' });
  assert.equal((await fetch(url + '/api/v1/example')).status, 404);
  assert.equal((await fetch(url + '/docs-json')).status, 404);
});
