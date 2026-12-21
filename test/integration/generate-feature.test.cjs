const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');

const { join } = require('node:path');
const { test } = require('node:test');

test('generates the feature, DTOs and a runnable NestJS test and refuses to overwrite existing code', (t) => {
  const root = mkdtempSync(join(__dirname, '..', '..', 'node_modules', '.template-bff-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  mkdirSync(join(root, 'scripts'));
  const script = join(root, 'scripts', 'generate-feature.cjs');
  cpSync(join(__dirname, '..', '..', 'scripts', 'generate-feature.cjs'), script);
  const run = (name) => spawnSync(process.execPath, [script, name], { encoding: 'utf8' });

  assert.equal(run('../invalid').status, 1);
  assert.equal(run('con').status, 1);

  const first = run('resumo-pedidos');
  assert.equal(first.status, 0, first.stderr);
  const feature = join(root, 'src', 'features', 'resumo-pedidos');
  const controller = join(feature, 'resumo-pedidos.controller.ts');
  assert.match(readFileSync(controller, 'utf8'), /@Controller\(['"]resumo-pedidos['"]\)/);
  assert.match(
    readFileSync(join(feature, 'resumo-pedidos.service.ts'), 'utf8'),
    /class ResumoPedidosService/,
  );
  assert.match(
    readFileSync(join(feature, 'resumo-pedidos.module.ts'), 'utf8'),
    /class ResumoPedidosModule/,
  );

  assert.match(
    readFileSync(join(feature, 'resumo-pedidos.provider.ts'), 'utf8'),
    /upstream: UpstreamClient/,
  );
  assert.match(
    readFileSync(join(feature, 'dto', 'resumo-pedidos-response.dto.ts'), 'utf8'),
    /class ResumoPedidosResponseDto/,
  );
  assert.match(
    readFileSync(join(root, 'test', 'integration', 'resumo-pedidos.test.cjs'), 'utf8'),
    /createApplicationContext/,
  );

  assert.match(
    readFileSync(join(feature, 'resumo-pedidos.service.ts'), 'utf8'),
    /provider: ResumoPedidosProvider/,
  );

  writeFileSync(controller, '// alteração do usuário');
  const duplicate = run('resumo-pedidos');
  assert.equal(duplicate.status, 1);
  assert.match(duplicate.stderr, /Já existe código/);
  assert.equal(readFileSync(controller, 'utf8'), '// alteração do usuário');
});
