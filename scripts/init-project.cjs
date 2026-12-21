const { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } = require('node:fs');
const { resolve, join, basename } = require('node:path');
const { execFileSync } = require('node:child_process');
const root = resolve(__dirname, '..');
const [name, ...options] = process.argv.slice(2);
if (
  !/^[a-z][a-z0-9-]{0,99}$/.test(name ?? '') ||
  options.some((option) => option !== '--without-example')
) {
  throw new Error('Uso: npm run init:project -- nome-do-bff [--without-example]');
}
const destination = resolve(root, '..', name);
const skip = options.includes('--without-example') || !existsSync(join(root, 'src/features/example'));
mkdirSync(destination);
function edit(file, change) {
  const path = join(destination, file);
  writeFileSync(path, change(readFileSync(path, 'utf8')));
}
try {
  for (const file of [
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
  ]) {
    cpSync(join(root, file), join(destination, file), {
      recursive: true,
      filter: (path) => !skip || !['example', 'example.test.cjs'].includes(basename(path)),
    });
  }
  for (const file of ['package.json', 'package-lock.json']) {
    edit(file, (raw) => {
      const pkg = JSON.parse(raw);
      pkg.name = name;
      if (pkg.packages) pkg.packages[''].name = name;
      return JSON.stringify(pkg, null, 2) + '\n';
    });
  }
  edit('src/infrastructure/config.ts', (raw) =>
    raw.replace(/env\.SERVICE_NAME \?\? '[^']+'/, () => "env.SERVICE_NAME ?? '" + name + "'"),
  );
  edit('.env.example', (raw) => raw.replace(/^SERVICE_NAME=.*/m, 'SERVICE_NAME=' + name));
  cpSync(join(destination, '.env.example'), join(destination, '.env'));
  if (skip) {
    edit('src/infrastructure/app.module.ts', (raw) =>
      raw
        .split('\n')
        .filter((line) => !line.includes('ExampleModule'))
        .join('\n'),
    );
    edit('.env', (raw) => raw.replace('EXAMPLE_ENABLED=true', 'EXAMPLE_ENABLED=false'));
  }
} catch (error) {
  rmSync(destination, { recursive: true, force: true });
  throw error;
}
console.log('Projeto criado em ' + destination);
for (const args of [['ci'], ['run', 'verify']]) {
  execFileSync(process.execPath, [process.env.npm_execpath, ...args], {
    cwd: destination,
    stdio: 'inherit',
  });
}
