const { cpSync, mkdirSync, readFileSync, writeFileSync, rmSync } = require('node:fs');
const { resolve, join, dirname, basename } = require('node:path');
const { execFileSync } = require('node:child_process');

const USAGE = 'Uso: npm run init:project -- nome-do-bff [--without-example]';
const COPIED = [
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
const ARCHETYPE_FILES = [
  join('scripts', 'init-project.cjs'),
  join('test', 'integration', 'init-project.test.cjs'),
];
const EXAMPLE_FILES = [
  join('src', 'features', 'example'),
  join('test', 'e2e', 'example.test.cjs'),
  join('test', 'unit', 'example.test.cjs'),
];

function parseArgs(args) {
  const [name, ...options] = args;
  if (
    !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(name ?? '') ||
    name.length > 100 ||
    options.some((option) => option !== '--without-example')
  ) {
    throw new Error(USAGE);
  }
  if (/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])$/.test(name)) {
    throw new Error('Escolha um nome de projeto válido no Windows.');
  }
  return { name, withoutExample: options.includes('--without-example') };
}

function npmInvocation(args, env = process.env, platform = process.platform) {
  const cli = env.npm_execpath;
  if (cli && /npm-cli\.c?js$/.test(cli)) return [process.execPath, [cli, ...args], {}];
  if (platform === 'win32') {
    return [env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', ['npm', ...args].join(' ')], {}];
  }
  return ['npm', args, {}];
}

function runNpm(args, cwd) {
  const [command, commandArgs, options] = npmInvocation(args);
  execFileSync(command, commandArgs, { ...options, cwd, stdio: 'inherit' });
}

const dropLines = (raw, text) =>
  raw
    .split('\n')
    .filter((line) => !line.includes(text))
    .join('\n');
const remove = (destination, files) => {
  for (const file of files) rmSync(join(destination, file), { recursive: true, force: true });
};

function removeArchetypeTools(destination, name, edit) {
  remove(destination, ARCHETYPE_FILES);
  edit('package.json', (raw) => {
    const pkg = JSON.parse(raw);
    delete pkg.scripts['init:project'];
    return JSON.stringify(pkg, null, 2) + '\n';
  });
  edit('README.md', (raw) =>
    raw
      .replace(/^# .*$/m, () => '# ' + name)
      .replace(
        /^## Criar um projeto independente\r?\n[\s\S]*?(?=^Para executar o próprio)/m,
        '## Executar\n\n',
      )
      .replace('Para executar o próprio arquétipo, rode', 'Rode')
      .replace('No projeto escolhido, use', 'Use'),
  );
}

function removeExample(destination, edit) {
  remove(destination, EXAMPLE_FILES);
  edit('src/infrastructure/app.module.ts', (raw) => dropLines(raw, 'ExampleModule'));
  edit('src/infrastructure/config.ts', (raw) => dropLines(raw, 'EXAMPLE_ENABLED'));
  edit('.env.example', (raw) => dropLines(raw, 'EXAMPLE_ENABLED'));
  edit('README.md', (raw) =>
    dropLines(
      raw.replace(
        /^\| `EXAMPLE_ENABLED`, `SWAGGER_ENABLED` \|.*$/m,
        '| `SWAGGER_ENABLED` | Swagger começa desligado. |',
      ),
      '/api/v1/example',
    ),
  );
}

function initProject(args, { root = resolve(__dirname, '..'), run = runNpm, log = console.log } = {}) {
  const { name, withoutExample } = parseArgs(args);
  const parent = dirname(root);
  const destination = resolve(parent, name);
  if (dirname(destination) !== parent || basename(destination) !== name) throw new Error(USAGE);
  try {
    mkdirSync(destination);
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error('O destino já existe: ' + destination);
    throw error;
  }
  const edit = (file, change) => {
    const path = join(destination, file);
    writeFileSync(path, change(readFileSync(path, 'utf8')));
  };
  try {
    for (const file of COPIED) {
      cpSync(join(root, file), join(destination, file), { recursive: true });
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
    removeArchetypeTools(destination, name, edit);
    if (withoutExample) removeExample(destination, edit);
    cpSync(join(destination, '.env.example'), join(destination, '.env'));
  } catch (error) {
    rmSync(destination, { recursive: true, force: true });
    throw error;
  }
  log('Projeto criado em ' + destination);
  for (const npmArgs of [['ci'], ['run', 'verify']]) {
    try {
      run(npmArgs, destination);
    } catch (error) {
      throw new Error(
        `"npm ${npmArgs.join(' ')}" falhou. O diretório ${destination} foi mantido para diagnóstico.`,
        { cause: error },
      );
    }
  }
  return destination;
}

module.exports = { initProject, parseArgs, npmInvocation };

if (require.main === module) {
  try {
    initProject(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
