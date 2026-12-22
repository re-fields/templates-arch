const assert = require('node:assert/strict');
const {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { initProject, parseArgs, npmInvocation } = require('../../scripts/init-project.cjs');

const source = join(__dirname, '..', '..');
const entries = [
  '.github',
  '.dockerignore',
  '.env.example',
  '.gitignore',
  '.prettierrc.json',
  'AGENTS.md',
  'Dockerfile',
  'README.md',
  'docs',
  'load',
  'src',
  'scripts',
  'test',
  'tsconfig.json',
  'package.json',
  'package-lock.json',
  'eslint.config.cjs',
  'stryker.config.json',
];

function workspace(t) {
  const parent = mkdtempSync(join(source, 'node_modules', '.template-bff-init-'));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const root = join(parent, 'archetype');
  mkdirSync(root);
  for (const entry of entries) cpSync(join(source, entry), join(root, entry), { recursive: true });
  return { parent, root };
}

function recorder() {
  const calls = [];
  return { calls, run: (args, cwd) => calls.push([args.join(' '), cwd]) };
}

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

const read = (...path) => readFileSync(join(...path), 'utf8');
const silent = () => {};

test('validates the project name and options', () => {
  for (const args of [
    [],
    ['../fora'],
    ['Meu-Bff'],
    ['meu--bff'],
    ['meu-bff-'],
    ['meu_bff'],
    ['a'.repeat(101)],
    ['meu-bff', '--outro'],
  ]) {
    assert.throws(() => parseArgs(args), /Uso: npm run init:project/);
  }
  for (const name of ['con', 'nul', 'com1', 'lpt9']) {
    assert.throws(() => parseArgs([name]), /nome de projeto válido/);
  }
  assert.deepEqual(parseArgs(['meu-bff', '--without-example']), {
    name: 'meu-bff',
    withoutExample: true,
  });
});

test('invokes npm portably', () => {
  const cli = join('npm', 'bin', 'npm-cli.js');
  assert.deepEqual(npmInvocation(['ci'], { npm_execpath: cli }, 'win32'), [
    process.execPath,
    [cli, 'ci'],
    {},
  ]);
  assert.deepEqual(npmInvocation(['run', 'verify'], { ComSpec: 'C:\\cmd.exe' }, 'win32'), [
    'C:\\cmd.exe',
    ['/d', '/s', '/c', 'npm run verify'],
    {},
  ]);
  assert.deepEqual(npmInvocation(['ci'], { npm_execpath: '/usr/lib/pnpm.cjs' }, 'linux'), [
    'npm',
    ['ci'],
    {},
  ]);
});

test('creates a project with the example, then installs and verifies it', (t) => {
  const { parent, root } = workspace(t);
  const { calls, run } = recorder();

  const destination = initProject(['meu-bff'], { root, run, log: silent });

  assert.equal(destination, join(parent, 'meu-bff'));
  assert.deepEqual(calls, [
    ['ci', destination],
    ['run verify', destination],
  ]);
  assert.equal(JSON.parse(read(destination, 'package.json')).name, 'meu-bff');
  const lock = JSON.parse(read(destination, 'package-lock.json'));
  assert.equal(lock.name, 'meu-bff');
  assert.equal(lock.packages[''].name, 'meu-bff');
  assert.match(read(destination, 'src/infrastructure/config.ts'), /SERVICE_NAME \?\? 'meu-bff'/);
  assert.match(read(destination, '.env'), /^SERVICE_NAME=meu-bff$/m);
  assert.match(read(destination, '.env'), /^EXAMPLE_ENABLED=true$/m);
  assert.ok(existsSync(join(destination, 'src/features/example/example.module.ts')));
  assert.ok(existsSync(join(destination, 'test/e2e/example.test.cjs')));
  assert.ok(!existsSync(join(destination, 'node_modules')));
  for (const file of ['scripts/init-project.cjs', 'test/integration/init-project.test.cjs'])
    assert.ok(!existsSync(join(destination, file)), file);
  assert.equal(JSON.parse(read(destination, 'package.json')).scripts['init:project'], undefined);
  const readme = read(destination, 'README.md');
  assert.doesNotMatch(readme, /init:project|arquétipo/i);
  assert.match(readme, /^# meu-bff$/m);
  assert.match(readme, /^## Executar$/m);
  assert.ok(existsSync(join(destination, 'scripts/generate-feature.cjs')));
});

test('removes every reference to the example with --without-example', (t) => {
  const { root } = workspace(t);
  const { calls, run } = recorder();

  const destination = initProject(['sem-exemplo', '--without-example'], { root, run, log: silent });

  assert.equal(calls.length, 2);
  assert.ok(!existsSync(join(destination, 'src/features/example')));
  for (const file of [...files(join(destination, 'src')), ...files(join(destination, 'test'))]) {
    assert.doesNotMatch(
      readFileSync(file, 'utf8'),
      /features\/example|ExampleModule|EXAMPLE_ENABLED/,
      file,
    );
  }
  assert.doesNotMatch(read(destination, '.env.example'), /EXAMPLE_ENABLED/);
  assert.doesNotMatch(read(destination, '.env'), /EXAMPLE_ENABLED/);
  assert.doesNotMatch(read(destination, 'README.md'), /\/api\/v1\/example|EXAMPLE_ENABLED/);
  assert.match(read(destination, 'README.md'), /^\| `SWAGGER_ENABLED` \|/m);
  assert.ok(existsSync(join(destination, 'test/e2e/health.test.cjs')));
});

test('refuses an existing destination without touching it', (t) => {
  const { parent, root } = workspace(t);
  const existing = join(parent, 'ocupado');
  mkdirSync(existing);
  writeFileSync(join(existing, 'arquivo.txt'), 'do usuário');
  const { calls, run } = recorder();

  assert.throws(() => initProject(['ocupado'], { root, run, log: silent }), /destino já existe/);
  assert.throws(() => initProject(['archetype'], { root, run, log: silent }), /destino já existe/);

  assert.deepEqual(readdirSync(existing), ['arquivo.txt']);
  assert.equal(read(existing, 'arquivo.txt'), 'do usuário');
  assert.ok(existsSync(join(root, 'package.json')));
  assert.equal(calls.length, 0);
});

test('removes only the directory it created when preparation fails', (t) => {
  const { parent, root } = workspace(t);
  rmSync(join(root, 'stryker.config.json'));
  const { calls, run } = recorder();

  assert.throws(() => initProject(['quebrado'], { root, run, log: silent }), /ENOENT/);

  assert.ok(!existsSync(join(parent, 'quebrado')));
  assert.ok(existsSync(join(root, 'package.json')));
  assert.equal(calls.length, 0);
});

test('keeps the project for diagnosis when installation or verification fails', (t) => {
  const { parent, root } = workspace(t);
  for (const [name, failing] of [
    ['falha-ci', 'ci'],
    ['falha-verify', 'run verify'],
  ]) {
    const calls = [];
    const run = (args) => {
      calls.push(args.join(' '));
      if (args.join(' ') === failing) throw new Error('exit 1');
    };

    assert.throws(
      () => initProject([name], { root, run, log: silent }),
      (error) => error.message.includes(`"npm ${failing}" falhou`) && error.cause.message === 'exit 1',
    );

    assert.equal(calls.at(-1), failing);
    assert.ok(existsSync(join(parent, name, 'package.json')));
  }
});
