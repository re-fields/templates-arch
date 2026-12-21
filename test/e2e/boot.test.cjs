const assert = require('node:assert/strict');
const { createServer } = require('node:net');
const { once } = require('node:events');
const { test } = require('node:test');
const { bootstrap } = require('../../dist/main');
const { readConfig } = require('../helpers.cjs');

test('fails cleanly when the configured port is taken', async (t) => {
  const blocker = createServer().listen(0, '127.0.0.1');
  await once(blocker, 'listening');
  t.after(() => blocker.close());
  const port = String(blocker.address().port);
  await assert.rejects(bootstrap(readConfig({ PORT: port, LOG_LEVEL: 'silent' }), '127.0.0.1'), {
    code: 'EADDRINUSE',
  });
});
