const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { readConfig } = require('../helpers.cjs');
const { startTelemetry } = require('../../dist/infrastructure/telemetry');
const { bootstrap } = require('../../dist/main');

test('exports telemetry to a local OTLP receiver at shutdown', async (t) => {
  const paths = new Set();
  let metrics = '';
  const server = createServer(async (req, res) => {
    paths.add(req.url);
    for await (const chunk of req) if (req.url === '/v1/metrics') metrics += chunk;
    res.end('{}');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  assert.equal(await startTelemetry(readConfig({})), undefined);
  const config = readConfig({
    OTEL_EXPORTER_OTLP_ENDPOINT: 'http://127.0.0.1:' + server.address().port,
    OTEL_RUNTIME_METRICS_ENABLED: 'true',
  });
  const app = await bootstrap({ ...config, port: 0 }, '127.0.0.1');
  try {
    const response = await fetch((await app.getUrl()) + '/api/v1/health-check');
    assert.equal(response.status, 200);
  } finally {
    await app.close();
  }
  assert.ok(paths.has('/v1/traces'));
  assert.ok(paths.has('/v1/metrics'));
  assert.match(metrics, /bff\.http\.duration/);
  assert.match(metrics, /nodejs\.eventloop|v8js\./);
});
